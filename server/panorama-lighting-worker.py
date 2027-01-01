"""Local-only pure-CPU 360° panorama lighting asset generator (depth + sky mask + 3D normals).

JSON input on stdin: {"sourcePath": "...", "output": "..."}
Outputs in <output>/:
  - depth.png   (1024x512 L, 0=far, 255=near, 360 wrap-padded Depth Anything V2 Small)
  - sky.png     (1440x720 L, 255=sky, 0=solid, 360 wrap-padded SegFormer-B0 ADE20K + guided edge snap)
  - normal.jpg  (1440x720 RGB, 1-pass 360 wrap-padded MoGe-2 ViT-S + DeepBump micro-normal RNM fusion)
  - report.json (atomic write: dimensions, underRoof, skyRatio, zenithSkyRatio, models, seconds)

No network downloads, zero external paid APIs, runs strictly on CPU ONNXRuntime (~4-5s once per panorama).
"""
from __future__ import annotations

import json
import os
from pathlib import Path
import sys
import time

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, os.environ.get("MAP_DEPTH_PACKAGES") or str(ROOT / ".local/depth-parallax/python"))

import numpy as np  # noqa: E402
from PIL import Image  # noqa: E402

try:
    from scipy.ndimage import uniform_filter as _scipy_uniform_filter
except Exception:
    _scipy_uniform_filter = None


DEPTH_MODEL = Path(
    os.environ.get("PANORAMA_DEPTH_MODEL")
    or os.environ.get("MAP_DEPTH_MODEL")
    or str(ROOT / ".local/depth-parallax/models/depth-anything-v2-small.onnx")
)
SKY_MODEL = Path(
    os.environ.get("PANORAMA_SKY_MODEL")
    or str(ROOT / ".local/open-lighting-exp/segformer_b0_ade20k.onnx")
)
MOGE_MODEL = Path(
    os.environ.get("PANORAMA_NORMAL_MODEL")
    or str(ROOT / ".local/anyimage-experiment/models/moge-2-vits-normal-onnx/model.onnx")
)
BUMP_MODEL = Path(
    os.environ.get("PANORAMA_BUMP_MODEL")
    or str(ROOT / ".local/open-lighting-exp/deepbump256.onnx")
)


def make_cpu_session(model_path: Path):
    import onnxruntime as ort

    opts = ort.SessionOptions()
    opts.intra_op_num_threads = min(8, os.cpu_count() or 4)
    opts.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
    return ort.InferenceSession(str(model_path), opts, providers=["CPUExecutionProvider"])


def box_filter_wrap_x(arr: np.ndarray, radius: int) -> np.ndarray:
    """Fast 2D box filter with circular 360° horizontal wrap and edge-clamped vertical borders."""
    if _scipy_uniform_filter is not None:
        return _scipy_uniform_filter(arr, size=2 * radius + 1, mode=("nearest", "wrap"))
    k = 2 * radius + 1
    pad_x = np.concatenate([arr[:, -radius:], arr, arr[:, :radius]], axis=1)
    pad_xy = np.pad(pad_x, ((radius, radius), (0, 0)), mode="edge")
    cs = np.cumsum(pad_xy, axis=0, dtype=np.float64)
    cs = np.vstack([np.zeros((1, cs.shape[1]), dtype=np.float64), cs])
    v = (cs[k:, :] - cs[:-k, :]) / k
    cs2 = np.cumsum(v, axis=1, dtype=np.float64)
    cs2 = np.hstack([np.zeros((cs2.shape[0], 1), dtype=np.float64), cs2])
    return ((cs2[:, k:] - cs2[:, :-k]) / k).astype(np.float32)


def guided_filter_360(guide: np.ndarray, src: np.ndarray, r: int = 8, eps: float = 4e-4) -> np.ndarray:
    """O(N) 360°-wrapping guided filter snapping sky mask crisply to foliage and roofs."""
    mean_i = box_filter_wrap_x(guide, r)
    mean_p = box_filter_wrap_x(src, r)
    corr_i = box_filter_wrap_x(guide * guide, r)
    corr_ip = box_filter_wrap_x(guide * src, r)
    var_i = corr_i - mean_i * mean_i
    cov_ip = corr_ip - mean_i * mean_p
    a = cov_ip / (var_i + eps)
    b = mean_p - a * mean_i
    mean_a = box_filter_wrap_x(a, r)
    mean_b = box_filter_wrap_x(b, r)
    return np.clip(mean_a * guide + mean_b, 0.0, 1.0).astype(np.float32)


def run_depth_360(im: Image.Image) -> tuple[np.ndarray, float, str]:
    """360° wrap-padded Depth Anything V2 Small -> normalized [0..1] (1=near, 0=far)."""
    t0 = time.perf_counter()
    if not DEPTH_MODEL.is_file():
        # Graceful flat depth fallback if ONNX file is unavailable.
        return np.full((512, 1024), 0.35, dtype=np.float32), 0.0, "fallback-flat"
    sess = make_cpu_session(DEPTH_MODEL)
    w, _ = im.size
    pad = max(16, int(w * 0.10))
    arr = np.asarray(im, dtype=np.uint8)
    wrapped = np.concatenate([arr[:, -pad:], arr, arr[:, :pad]], axis=1)
    inp_im = Image.fromarray(wrapped).resize((518, 518), Image.Resampling.BILINEAR)
    x = np.asarray(inp_im, dtype=np.float32) / 255.0
    mean = np.array([0.485, 0.456, 0.406], dtype=np.float32)
    std = np.array([0.229, 0.224, 0.225], dtype=np.float32)
    x = np.ascontiguousarray(((x - mean) / std).transpose(2, 0, 1)[None, ...], dtype=np.float32)
    out = np.asarray(sess.run(None, {sess.get_inputs()[0].name: x})[0]).squeeze()
    ow = out.shape[1]
    p_out = int(round(ow * (pad / (w + 2 * pad))))
    out = out[:, p_out : ow - p_out]
    lo, hi = np.percentile(out, [2.0, 99.0])
    norm = np.clip((out - lo) / max(float(hi - lo), 1e-5), 0.0, 1.0).astype(np.float32)
    dep = (
        np.asarray(
            Image.fromarray(np.round(norm * 255.0).astype(np.uint8)).resize((1024, 512), Image.Resampling.BICUBIC),
            dtype=np.float32,
        )
        / 255.0
    )
    return dep, time.perf_counter() - t0, "depth-anything-v2-small"


def run_segformer_sky_360(im: Image.Image, out_w: int, out_h: int) -> tuple[np.ndarray | None, float, str]:
    """360° wrap-padded SegFormer-B0 ADE20K sky-only segmentation (class 2) with guided edge refinement."""
    t0 = time.perf_counter()
    if not SKY_MODEL.is_file():
        return None, 0.0, "missing"
    sess = make_cpu_session(SKY_MODEL)
    w, _ = im.size
    pad = max(16, int(w * 0.10))
    arr = np.asarray(im, dtype=np.uint8)
    wrapped = np.concatenate([arr[:, -pad:], arr, arr[:, :pad]], axis=1)
    inp = Image.fromarray(wrapped).resize((1024, 512), Image.Resampling.BILINEAR)
    x = np.asarray(inp, dtype=np.float32) / 255.0
    mean = np.array([0.485, 0.456, 0.406], dtype=np.float32)
    std = np.array([0.229, 0.224, 0.225], dtype=np.float32)
    x = np.ascontiguousarray(((x - mean) / std).transpose(2, 0, 1)[None, ...], dtype=np.float32)
    logits = sess.run(None, {sess.get_inputs()[0].name: x})[0][0]  # (150, H, W)
    l_max = np.max(logits, axis=0, keepdims=True)
    ex = np.exp(logits - l_max)
    probs = ex / np.sum(ex, axis=0, keepdims=True)
    sky_p = probs[2]
    ow = sky_p.shape[1]
    p_out = int(round(ow * (pad / (w + 2 * pad))))
    sky_p = sky_p[:, p_out : ow - p_out]
    sky_full = (
        np.asarray(
            Image.fromarray(np.clip(sky_p * 255.0, 0, 255).astype(np.uint8)).resize(
                (out_w, out_h), Image.Resampling.BICUBIC
            ),
            dtype=np.float32,
        )
        / 255.0
    )
    guide_rgb = np.asarray(im.resize((out_w, out_h), Image.Resampling.LANCZOS), dtype=np.float32) / 255.0
    guide = np.clip(guide_rgb[..., 2] * 0.65 + guide_rgb[..., 0] * 0.15 + guide_rgb[..., 1] * 0.20, 0.0, 1.0)
    sky_ref = guided_filter_360(guide, sky_full, r=8, eps=4e-4)
    sky_ref = np.clip((sky_ref - 0.08) / 0.80, 0.0, 1.0).astype(np.float32)
    # Never classify lower ground pixels below horizon band as sky.
    sky_ref[int(out_h * 0.62) :, :] = 0.0
    return sky_ref, time.perf_counter() - t0, "segformer-b0-ade20k"


def run_moge_1pass_360(im: Image.Image, out_w: int, out_h: int) -> tuple[np.ndarray | None, np.ndarray | None, float, str]:
    """Fast 1-pass 360° wrap-padded MoGe-2 ViT-S macro 3D normals (~1.7s CPU, zero seam)."""
    t0 = time.perf_counter()
    if not MOGE_MODEL.is_file():
        return None, None, 0.0, "missing"
    sess = make_cpu_session(MOGE_MODEL)
    arr = np.asarray(im.resize((640, 320), Image.Resampling.LANCZOS), dtype=np.uint8)
    pad = 64
    wrapped = np.concatenate([arr[:, -pad:], arr, arr[:, :pad]], axis=1)
    x = np.ascontiguousarray((wrapped.astype(np.float32) / 255.0).transpose(2, 0, 1)[None])
    _, normal, mask, _ = sess.run(None, {"image": x, "num_tokens": np.array(1100, dtype=np.int64)})
    n_cv = normal[0]
    if n_cv.shape[0] == 3:
        n_cv = n_cv.transpose(1, 2, 0)
    n_cv = n_cv[:, pad:-pad].astype(np.float32)
    valid_m = mask[0][:, pad:-pad].astype(np.float32)
    # MoGe-2 OpenCV camera normal -> 360° spherical tangent frame (R=+Left, G=+Up, B=+TowardViewer) is -n_cv.
    n_local = -n_cv
    n_local /= np.maximum(np.linalg.norm(n_local, axis=-1, keepdims=True), 1e-5)

    n_up = (
        np.asarray(
            Image.fromarray(np.clip((n_local * 0.5 + 0.5) * 255.0, 0, 255).astype(np.uint8)).resize(
                (out_w, out_h), Image.Resampling.BICUBIC
            ),
            dtype=np.float32,
        )
        / 127.5
        - 1.0
    )
    n_up /= np.maximum(np.linalg.norm(n_up, axis=-1, keepdims=True), 1e-5)
    sky_fallback = (
        np.asarray(
            Image.fromarray(np.clip((1.0 - valid_m) * 255.0, 0, 255).astype(np.uint8)).resize(
                (out_w, out_h), Image.Resampling.BICUBIC
            ),
            dtype=np.float32,
        )
        / 255.0
    )
    sky_fallback[int(out_h * 0.58) :, :] = 0.0
    return n_up, sky_fallback, time.perf_counter() - t0, "moge-2-vits"


def depth_to_macro_normal(depth: np.ndarray, out_w: int, out_h: int) -> np.ndarray:
    """Fallback smooth spherical tangent normal derived from depth gradients if MoGe-2 is unavailable."""
    d_up = (
        np.asarray(
            Image.fromarray(np.round(depth * 255.0).astype(np.uint8)).resize((out_w, out_h), Image.Resampling.BICUBIC),
            dtype=np.float32,
        )
        / 255.0
    )
    gx = 0.5 * (np.roll(d_up, -1, axis=1) - np.roll(d_up, 1, axis=1))
    gy = 0.5 * (np.vstack([d_up[1:, :], d_up[-1:, :]]) - np.vstack([d_up[:1, :], d_up[:-1, :]]))
    # Convention: R=+Left, G=+Up, B=+TowardViewer
    n = np.stack([gx * 6.0, gy * 6.0, np.ones_like(d_up, dtype=np.float32)], axis=-1)
    n /= np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-5)
    return n.astype(np.float32)


def run_deepbump_tiled_360(im: Image.Image, target_w: int, target_h: int) -> tuple[np.ndarray | None, float, str]:
    """Tiled DeepBump 256 micro-normals with 360° circular horizontal wrap and Hanning overlap."""
    t0 = time.perf_counter()
    if not BUMP_MODEL.is_file():
        return None, 0.0, "missing"
    sess = make_cpu_session(BUMP_MODEL)
    gray = np.asarray(im.convert("L").resize((target_w, target_h), Image.Resampling.LANCZOS), dtype=np.float32) / 255.0
    tile = 256
    stride = 192
    # Circular horizontal wrap eliminates any micro-bump discontinuity at u=0/1.
    wrap_pad = tile
    gray_wrap_x = np.concatenate([gray[:, -wrap_pad:], gray, gray[:, :wrap_pad]], axis=1)
    pad_y = max(0, tile - target_h) + tile
    padded = np.pad(gray_wrap_x, ((0, pad_y), (0, 0)), mode="reflect")
    h_pad, w_pad = padded.shape

    wy = np.hanning(tile + 2)[1:-1].astype(np.float32)
    wx = np.hanning(tile + 2)[1:-1].astype(np.float32)
    win = np.outer(wy, wx) + 1e-3

    acc = np.zeros((h_pad, w_pad, 3), dtype=np.float32)
    wsum = np.zeros((h_pad, w_pad, 1), dtype=np.float32)
    in_name = sess.get_inputs()[0].name

    x_start = wrap_pad - stride
    x_end = wrap_pad + target_w
    xs = list(range(max(0, x_start), max(1, x_end - tile + 1), stride))
    if not xs or xs[-1] + tile < x_end:
        xs.append(max(0, min(w_pad - tile, x_end - tile)))

    ys = list(range(0, max(1, target_h - tile + 1), stride))
    if not ys or ys[-1] + tile < target_h:
        ys.append(max(0, target_h - tile))

    for y in ys:
        for x in xs:
            patch = padded[y : y + tile, x : x + tile][None, None, :, :]
            out = sess.run(None, {in_name: np.ascontiguousarray(patch, dtype=np.float32)})[0][0]
            out_hwc = out.transpose(1, 2, 0) * 2.0 - 1.0
            acc[y : y + tile, x : x + tile] += out_hwc * win[:, :, None]
            wsum[y : y + tile, x : x + tile] += win[:, :, None]

    cropped_acc = acc[:target_h, wrap_pad : wrap_pad + target_w]
    cropped_w = wsum[:target_h, wrap_pad : wrap_pad + target_w]
    nrm = cropped_acc / np.maximum(cropped_w, 1e-5)
    nrm /= np.maximum(np.linalg.norm(nrm, axis=2, keepdims=True), 1e-5)
    # DeepBump outputs (+X right, +Y up, +Z out); flip X to match spherical tangent (+Left, +Up, +TowardViewer).
    nrm_tangent = np.stack([-nrm[..., 0], nrm[..., 1], nrm[..., 2]], axis=-1)
    return nrm_tangent.astype(np.float32), time.perf_counter() - t0, "deepbump-256"


def rnm_blend(base_n: np.ndarray, detail_n: np.ndarray, detail_strength: float = 0.30) -> np.ndarray:
    dx = detail_n[..., 0] * detail_strength
    dy = detail_n[..., 1] * detail_strength
    out = np.stack([base_n[..., 0] + dx, base_n[..., 1] + dy, base_n[..., 2]], axis=-1)
    out[..., 2] = np.maximum(out[..., 2], 0.08)
    out /= np.maximum(np.linalg.norm(out, axis=-1, keepdims=True), 1e-5)
    return out.astype(np.float32)


def main():
    request = json.load(sys.stdin)
    source_path = Path(request["sourcePath"])
    output = Path(request["output"])
    output.mkdir(parents=True, exist_ok=True)
    out_w = int(request.get("width") or 1440)
    out_h = int(request.get("height") or 720)

    started = time.perf_counter()
    im = Image.open(source_path).convert("RGB")

    # 1) Depth map (1024x512)
    depth, dt_depth, depth_model = run_depth_360(im)
    Image.fromarray(np.round(np.clip(depth, 0.0, 1.0) * 255.0).astype(np.uint8), mode="L").save(
        output / "depth.png", optimize=True
    )

    # 2) Sky mask (1440x720)
    sky_mask, dt_sky, sky_model = run_segformer_sky_360(im, out_w, out_h)

    # 3) Macro 3D normals (1440x720)
    macro_n, moge_sky, dt_moge, normal_model = run_moge_1pass_360(im, out_w, out_h)
    if sky_mask is None:
        if moge_sky is not None:
            sky_mask = moge_sky
            sky_model = "moge-2-valid-mask"
        else:
            sky_mask = np.zeros((out_h, out_w), dtype=np.float32)
            sky_model = "none"

    if macro_n is None:
        macro_n = depth_to_macro_normal(depth, out_w, out_h)
        normal_model = "depth-gradient-fallback"

    # 4) Micro detail bump normals (1440x720)
    micro_n, dt_bump, bump_model = run_deepbump_tiled_360(im, out_w, out_h)
    if micro_n is not None:
        solid_w = (1.0 - sky_mask)[..., None]
        fused = rnm_blend(macro_n, micro_n * solid_w, detail_strength=0.30)
    else:
        fused = macro_n

    # Sky pixels carry neutral forward normal (0, 0, +1) so edges never pick up sky artifacts.
    sky_w = sky_mask[..., None]
    fused = fused * (1.0 - sky_w) + np.array([0.0, 0.0, 1.0], dtype=np.float32) * sky_w
    fused /= np.maximum(np.linalg.norm(fused, axis=-1, keepdims=True), 1e-5)

    Image.fromarray(np.round(np.clip(sky_mask, 0.0, 1.0) * 255.0).astype(np.uint8), mode="L").save(
        output / "sky.png", optimize=True
    )
    normal_rgb = np.clip((fused * 0.5 + 0.5) * 255.0, 0, 255).astype(np.uint8)
    Image.fromarray(normal_rgb, mode="RGB").save(output / "normal.jpg", quality=92)

    zenith_sky_ratio = float(np.mean(sky_mask[: max(1, out_h // 4), :]))
    sky_ratio = float(np.mean(sky_mask > 0.35))
    under_roof = bool(zenith_sky_ratio < 0.12)

    report = {
        "width": out_w,
        "height": out_h,
        "underRoof": under_roof,
        "skyRatio": round(sky_ratio, 4),
        "zenithSkyRatio": round(zenith_sky_ratio, 4),
        "models": {
            "depth": depth_model,
            "sky": sky_model,
            "normal": normal_model,
            "bump": bump_model,
        },
        "timings": {
            "depth": round(dt_depth, 3),
            "sky": round(dt_sky, 3),
            "normal": round(dt_moge, 3),
            "bump": round(dt_bump, 3),
        },
        "seconds": round(time.perf_counter() - started, 3),
    }
    tmp = output / "report.tmp"
    tmp.write_text(json.dumps(report, ensure_ascii=False), encoding="utf-8")
    tmp.replace(output / "report.json")
    print(json.dumps(report, ensure_ascii=False), flush=True)


if __name__ == "__main__":
    main()
