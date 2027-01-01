"""Character figure masks for scene-island patches (local YOLOE-26s-seg, offline, no AI service).

Reads JSON from stdin: {"items": [{"patchPath": "...png", "outPath": "...png"}]}
The model loads first, then stdin is read, so a caller can start this process early and send
the patches when they exist. Writes one white-on-black PNG per usable figure and prints JSON:
{"loadMs": n, "items": [{"outPath": "...", "ok": true, "ms": n, "cover": 0.x, "reason": ""}]}
A mask is rejected (ok=false) when it is clearly not the whole figure; callers then keep using
the island's own shape for the rim light and click area."""
import json, os, sys, time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / ".local/person-segmentation/yoloe26"
# torch comes from the character-performance runtime already used locally.
sys.path[:0] = [str(CACHE / "python"), str(ROOT / ".local/person-segmentation/yolo26/python"), str(ROOT / ".local/character-performance/python")]
os.environ.update(YOLO_CONFIG_DIR=str(CACHE / "settings"), YOLO_AUTOINSTALL="False", YOLO_OFFLINE="True", YOLO_VERBOSE="False")

started = time.perf_counter()
import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage as nd
from ultralytics import YOLOE

CLASSES = ["person", "anime character"]
cwd = os.getcwd(); os.chdir(CACHE)
model = YOLOE(str(CACHE / "yoloe-26s-seg.pt")).to("cpu")
model.set_classes(CLASSES, model.get_text_pe(CLASSES))
os.chdir(cwd)
load_ms = round((time.perf_counter() - started) * 1000)


def figure_mask(patch_path):
    patch = Image.open(patch_path).convert("RGBA")
    rgba = np.asarray(patch)
    island = rgba[:, :, 3] > 128
    if island.sum() < 64:
        return None, "empty_patch"
    # Background outside the island is blacked out; on the open panorama the cut gets clipped.
    rgb = (rgba[:, :, :3] * island[:, :, None]).astype(np.uint8)
    # 640 is the model's own size and gives the fullest figure boxes; 960 adds detail pieces.
    # (Larger sizes cut figures at a straight line: masks are clipped to a too-small box.)
    h, w = island.shape
    found = []
    for size in (640, 960):
        res = model.predict(Image.fromarray(rgb), imgsz=size, conf=0.05, retina_masks=True, verbose=False)[0]
        if res.masks is None or not len(res.masks):
            continue
        for m in res.masks.data.cpu().numpy() > 0.5:
            if m.shape != (h, w):
                m = np.asarray(Image.fromarray(m.astype(np.uint8) * 255).resize((w, h))) > 127
            found.append(m)
    if not found:
        return None, "no_person"
    masks = np.stack(found)
    cx, cy = w / 2, h * 0.55

    def score(m):
        ys, xs = np.nonzero(m)
        return 0 if not len(xs) else m.sum() / (1 + ((xs.mean() - cx) ** 2 + (ys.mean() - cy) ** 2) ** 0.5 / 80)

    mask = max(masks, key=score)
    grown = nd.binary_dilation(mask, iterations=12)
    for m in masks:  # one figure split into several detections
        if m.sum() and (m & grown).sum() > 0.02 * m.sum():
            mask = mask | m
    mask = nd.binary_fill_holes(mask) & island
    ys, xs = np.nonzero(mask)
    if not len(ys):
        return None, "no_person"
    tall = (ys.max() - ys.min() + 1) / max(1, np.ptp(np.nonzero(island.any(axis=1))[0]) + 1)
    cover = mask.sum() / island.sum()
    if cover < 0.02 or tall < 0.2:
        return None, f"partial(cover={cover:.2f},tall={tall:.2f})"
    # A mask clipped by a too-small box ends in a long straight edge inside the island.
    x0, x1, y0, y1 = xs.min(), xs.max(), ys.min(), ys.max()
    inner = nd.binary_erosion(island, iterations=6)
    for line, length, inside in ((mask[y1, x0:x1 + 1], x1 - x0 + 1, inner[y1, x0:x1 + 1]), (mask[y0, x0:x1 + 1], x1 - x0 + 1, inner[y0, x0:x1 + 1]),
                                 (mask[y0:y1 + 1, x0], y1 - y0 + 1, inner[y0:y1 + 1, x0]), (mask[y0:y1 + 1, x1], y1 - y0 + 1, inner[y0:y1 + 1, x1])):
        if (line & inside).sum() > 0.35 * length:
            return None, f"clipped(cover={cover:.2f})"
    return mask, f"cover={cover:.2f}"


def main():
    request = json.loads(sys.stdin.read() or "{}")
    out = []
    for item in request.get("items", []):
        t = time.perf_counter()
        try:
            mask, note = figure_mask(item["patchPath"])
            if mask is not None:
                Image.fromarray(mask.astype(np.uint8) * 255).filter(ImageFilter.GaussianBlur(1)).save(item["outPath"], optimize=True)
            out.append({"outPath": item["outPath"], "ok": mask is not None, "ms": round((time.perf_counter() - t) * 1000), "reason": note})
        except Exception as error:  # one bad patch must not stop the others
            out.append({"outPath": item.get("outPath"), "ok": False, "ms": round((time.perf_counter() - t) * 1000), "reason": str(error)[:200]})
    print(json.dumps({"loadMs": load_ms, "items": out}, ensure_ascii=True))


if __name__ == "__main__":
    main()
