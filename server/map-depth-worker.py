"""Bounded, local-only map depth preparation. JSON input/output; no downloads."""
import json
import math
import os
from pathlib import Path
import sys
import time

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, os.environ.get("MAP_DEPTH_PACKAGES") or str(ROOT / ".local/depth-parallax/python"))
import numpy as np
from PIL import Image, ImageFilter

SESSION = None


def infer(image):
    global SESSION
    import onnxruntime as ort
    if SESSION is None:
        options = ort.SessionOptions()
        options.intra_op_num_threads = min(8, os.cpu_count() or 4)
        SESSION = ort.InferenceSession(os.environ["MAP_DEPTH_MODEL"], options, providers=["CPUExecutionProvider"])
    # The tile is square; the low-frequency map guide is capped for sparse/wide layouts.
    scale = min(518 / min(image.size), 1036 / max(image.size))
    size = tuple(max(14, round(v * scale / 14) * 14) for v in image.size)
    pixels = np.asarray(image.resize(size, Image.Resampling.BICUBIC), dtype=np.float32) / 255
    pixels = (pixels - [0.485, 0.456, 0.406]) / [0.229, 0.224, 0.225]
    tensor = np.ascontiguousarray(pixels.transpose(2, 0, 1)[None], dtype=np.float32)
    depth = np.asarray(SESSION.run(None, {SESSION.get_inputs()[0].name: tensor})[0]).squeeze()
    if depth.ndim != 2 or not np.isfinite(depth).all():
        raise ValueError("Invalid model depth.")
    return depth


def relative(depth, valid=None):
    low, high = np.percentile(depth[valid] if valid is not None else depth, [1, 99])
    if high - low < 1e-6:
        return np.full_like(depth, 0.5)
    return np.clip((depth - low) / (high - low), 0, 1).astype(np.float32)


def sample(array, u, v):
    x, y = np.clip(u, 0, 1) * (array.shape[1] - 1), np.clip(v, 0, 1) * (array.shape[0] - 1)
    x0, y0 = x.astype(int), y.astype(int)
    x1, y1 = np.minimum(x0 + 1, array.shape[1] - 1), np.minimum(y0 + 1, array.shape[0] - 1)
    fx, fy = x - x0, y - y0
    return (array[y0, x0] * (1 - fx) + array[y0, x1] * fx) * (1 - fy) + (array[y1, x0] * (1 - fx) + array[y1, x1] * fx) * fy


def align(depths, sources, rects, guide):
    if len(depths) == 1:
        return np.array([[1.0, 0.0]])
    count = len(depths)
    matrices, targets, weights, priors = [], [], [], []
    u, v = np.meshgrid(np.linspace(0.05, 0.95, 22), np.linspace(0.05, 0.95, 22))
    for i, (depth, (x, y, w, h)) in enumerate(zip(depths, rects)):
        local = sample(depth, u, v).ravel()
        global_values = sample(guide, x + u * w, y + v * h).ravel()
        scale = np.clip(np.std(global_values) / max(np.std(local), 0.01), 0.15, 1)
        priors.extend([float(scale), float(np.median(global_values - scale * local))])
        matrix = np.zeros((local.size, 2 * count))
        matrix[:, 2 * i], matrix[:, 2 * i + 1] = local, 1
        matrices.append(matrix); targets.append(global_values); weights.append(np.full(local.size, 0.12))
    for i, a in enumerate(sources):
        for j in range(i + 1, count):
            b = sources[j]
            if sum(abs(x - y) for x, y in zip(a["grid"], b["grid"])) != 1:
                continue
            ar, br = rects[i], rects[j]
            x0, y0 = max(ar[0], br[0]), max(ar[1], br[1])
            x1, y1 = min(ar[0] + ar[2], br[0] + br[2]), min(ar[1] + ar[3], br[1] + br[3])
            if x1 <= x0 or y1 <= y0:
                continue
            gx, gy = np.meshgrid(np.linspace(x0, x1, 16), np.linspace(y0, y1, 24))
            da = sample(depths[i], (gx - ar[0]) / ar[2], (gy - ar[1]) / ar[3]).ravel()
            db = sample(depths[j], (gx - br[0]) / br[2], (gy - br[1]) / br[3]).ravel()
            matrix = np.zeros((da.size, 2 * count))
            matrix[:, 2 * i], matrix[:, 2 * i + 1] = da, 1
            matrix[:, 2 * j], matrix[:, 2 * j + 1] = -db, -1
            matrices.append(matrix); targets.append(np.zeros(da.size)); weights.append(np.ones(da.size))
    matrix, target, base_weights = np.vstack(matrices), np.concatenate(targets), np.concatenate(weights)
    prior_weights = np.tile([18.0, 4.0], count)
    solution = np.asarray(priors)
    for _ in range(6):
        robust = np.minimum(1, 0.06 / np.maximum(np.abs(matrix @ solution - target), 1e-6))
        weight = np.sqrt(base_weights * robust)
        lhs = np.vstack([matrix * weight[:, None], np.eye(2 * count) * np.sqrt(prior_weights)[:, None]])
        rhs = np.concatenate([target * weight, np.asarray(priors) * np.sqrt(prior_weights)])
        solution = np.linalg.lstsq(lhs, rhs, rcond=None)[0]
    if not np.isfinite(solution).all() or np.any(solution[::2] <= 0):
        raise ValueError("Invalid affine map alignment.")
    return solution.reshape(-1, 2)


def compose(sources):
    overlap = max(s["overlap"] for s in sources)
    step = round(2048 * (1 - overlap))
    xs, ys = [s["grid"][0] for s in sources], [s["grid"][1] for s in sources]
    original = [(max(xs) - min(xs)) * step + 2048, (max(ys) - min(ys)) * step + 2048]
    # ponytail: one bounded atlas per viewed space; chunk it if worlds outgrow 48 tiles.
    ratio = min(1, 4096 / max(original))
    size = tuple(max(1, round(v * ratio)) for v in original)
    mosaic = Image.new("RGBA", size)
    rects = [[(x - min(xs)) * step / original[0], (y - min(ys)) * step / original[1],
              2048 / original[0], 2048 / original[1]] for x, y in zip(xs, ys)]
    order = {tuple(s["grid"]): i for i, s in enumerate(sources)}

    def alpha_for(i, u, v):
        alpha = np.ones_like(u, dtype=np.float32)
        gx, gy = sources[i]["grid"]
        if overlap:
            for dx, dy, distance in [(-1, 0, u), (1, 0, 1 - u), (0, -1, v), (0, 1, 1 - v)]:
                if order.get((gx + dx, gy + dy), i) < i:
                    alpha *= (1 - np.cos(math.pi * np.clip(distance / overlap, 0, 1))) / 2
        return alpha

    for i, (source, (x, y, w, h)) in enumerate(zip(sources, rects)):
        x0, x1 = round(x * size[0]), round((x + w) * size[0])
        y0, y1 = round(y * size[1]), round((y + h) * size[1])
        image = Image.open(source["sourcePath"]).convert("RGBA").resize((x1 - x0, y1 - y0), Image.Resampling.LANCZOS)
        u, v = np.meshgrid(np.linspace(0, 1, image.width), np.linspace(0, 1, image.height))
        alpha = alpha_for(i, u, v) * np.asarray(image.getchannel("A"), dtype=np.float32) / 255
        image.putalpha(Image.fromarray(np.round(alpha * 255).astype(np.uint8)))
        mosaic.alpha_composite(image, (x0, y0))
    return mosaic, original, rects, alpha_for


def main():
    request = json.load(sys.stdin)
    output = Path(request["output"])
    started = time.perf_counter()
    if request["mode"] == "image":
        original = Image.open(request["sourcePath"]).convert("RGB")
        # Square UVs match the formal map's fill normalization, including uploaded anchors.
        depth = infer(original.resize((518, 518), Image.Resampling.BICUBIC))
        np.savez_compressed(output / "raw.npz", prediction=depth)
        image = Image.fromarray(np.round(relative(depth) * 255).astype(np.uint8))
        image.save(output / "depth.png")
        report = {"width": image.width, "height": image.height}
    else:
        sources = request["sources"]
        mosaic, original, rects, alpha_for = compose(sources)
        mask = mosaic.getchannel("A")
        rgb = Image.new("RGB", mosaic.size, (127, 127, 127))
        rgb.paste(mosaic, mask=mask)
        depths = [np.asarray(Image.open(s["depthPath"]).convert("L"), dtype=np.float32) / 255 for s in sources]
        guide_raw = infer(rgb) if len(sources) > 1 else depths[0]
        valid = np.asarray(mask.resize((guide_raw.shape[1], guide_raw.shape[0]))) > 200
        guide = relative(guide_raw, valid) if len(sources) > 1 else depths[0]
        parameters = align(depths, sources, rects, guide)
        size = tuple(max(1, round(v / max(mosaic.size) * 2048)) for v in mosaic.size)
        result, coverage = np.zeros(size[::-1], dtype=np.float32), np.zeros(size[::-1], dtype=np.float32)
        for i, ((x, y, w, h), depth, (scale, shift)) in enumerate(zip(rects, depths, parameters)):
            x0, x1 = round(x * size[0]), round((x + w) * size[0])
            y0, y1 = round(y * size[1]), round((y + h) * size[1])
            u, v = np.meshgrid(np.linspace(0, 1, x1 - x0), np.linspace(0, 1, y1 - y0))
            alpha = alpha_for(i, u, v)
            old = coverage[y0:y1, x0:x1]
            new = alpha + old * (1 - alpha)
            result[y0:y1, x0:x1] = (sample(depth * scale + shift, u, v) * alpha + result[y0:y1, x0:x1] * old * (1 - alpha)) / np.maximum(new, 1e-8)
            coverage[y0:y1, x0:x1] = new
        values = np.where(coverage > 0, np.clip(result, 0, 1), 0.5)
        Image.fromarray(np.round(values * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.35)).save(output / "depth.png")
        rgb.save(output / "color.jpg", quality=95, subsampling=0)
        mask.save(output / "mask.png")
        report = {"originalSize": original, "displaySize": list(mosaic.size), "rects": rects,
                  "alignment": parameters.tolist(), "localTileInferenceCalls": 0}
    report["seconds"] = round(time.perf_counter() - started, 3)
    temporary = output / "report.tmp"
    temporary.write_text(json.dumps(report), encoding="utf-8")
    temporary.replace(output / "report.json")
    print(json.dumps(report), flush=True)


if __name__ == "__main__":
    main()
