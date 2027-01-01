"""Local YOLO26s + paired-image geometry for creator character scene islands."""
import ast
import json
import math
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / ".local/person-segmentation/yolo26/python"))

import cv2
import numpy as np
import onnxruntime as ort


def area(box):
    return max(0, box[2] - box[0]) * max(0, box[3] - box[1])


def rect_mask(box, shape):
    result = np.zeros(shape, np.uint8)
    x1, y1, x2, y2 = [int(v) for v in box]
    result[max(0, y1):min(shape[0], y2), max(0, x1):min(shape[1], x2)] = 1
    return result.astype(bool)


def expand(box, margin, shape):
    distance = margin * max(box[2] - box[0], box[3] - box[1])
    return [
        max(0, math.floor(box[0] - distance)),
        max(0, math.floor(box[1] - distance)),
        min(shape[1], math.ceil(box[2] + distance)),
        min(shape[0], math.ceil(box[3] + distance)),
    ]


def scaled_box(box, ratio):
    return [
        math.floor(box[0] * ratio),
        math.floor(box[1] * ratio),
        math.ceil(box[2] * ratio),
        math.ceil(box[3] * ratio),
    ]


def read_rgb(path):
    # Path.read_bytes keeps Windows user-directory Unicode intact.
    encoded = np.frombuffer(Path(path).read_bytes(), dtype=np.uint8)
    image = cv2.imdecode(encoded, cv2.IMREAD_COLOR)
    if image is None:
        raise RuntimeError(f"无法读取场景岛图片：{path}")
    return cv2.cvtColor(image, cv2.COLOR_BGR2RGB)


def detect(session, names, image, input_width=1280):
    height, width = image.shape[:2]
    ratio = min(1.0, input_width / max(width, height))
    resized_width = round(width * ratio)
    resized_height = round(height * ratio)
    tensor_width = math.ceil(resized_width / 32) * 32
    tensor_height = math.ceil(resized_height / 32) * 32
    resized = cv2.resize(image, (resized_width, resized_height), interpolation=cv2.INTER_LINEAR)
    left = (tensor_width - resized_width) // 2
    top = (tensor_height - resized_height) // 2
    padded = cv2.copyMakeBorder(
        resized,
        top,
        tensor_height - resized_height - top,
        left,
        tensor_width - resized_width - left,
        cv2.BORDER_CONSTANT,
        value=(114, 114, 114),
    )
    tensor = np.ascontiguousarray(padded.transpose(2, 0, 1)[None], dtype=np.float32) / 255.0
    raw = session.run(None, {"images": tensor})[0]
    found = []
    for row in raw[0]:
        label_id = int(row[5])
        threshold = 0.25 if label_id == 0 else 0.1
        if row[4] < threshold:
            continue
        box = (row[:4] - np.array([left, top, left, top])) / ratio
        box[0::2] = np.clip(box[0::2], 0, width)
        box[1::2] = np.clip(box[1::2], 0, height)
        native_box = box.round().astype(int).tolist()
        if area(native_box):
            found.append({
                "box": native_box,
                "score": float(row[4]),
                "classId": label_id,
                "label": names[label_id] if label_id < len(names) else str(label_id),
            })
    found.sort(key=lambda item: (item["box"][0], item["box"][1], item["classId"]))
    return found, {
        "ratio": ratio,
        "tensorShape": list(tensor.shape),
        "analysisSize": [width, height],
    }


def align(empty, full, bodies):
    height, width = full.shape[:2]
    clear = np.ones((height, width), np.uint8) * 255
    for body in bodies:
        clear[rect_mask(expand(body, 0.35, (height, width)), (height, width))] = 0
    orb = cv2.ORB_create(nfeatures=3500)
    empty_gray = cv2.cvtColor(empty, cv2.COLOR_RGB2GRAY)
    full_gray = cv2.cvtColor(full, cv2.COLOR_RGB2GRAY)
    empty_points, empty_descriptors = orb.detectAndCompute(empty_gray, clear)
    full_points, full_descriptors = orb.detectAndCompute(full_gray, clear)
    identity = np.array([[1, 0, 0], [0, 1, 0]], np.float32)
    matrix = identity.copy()
    meta = {"accepted": False, "matches": 0, "inliers": 0, "reason": "insufficient_matches"}
    if empty_descriptors is not None and full_descriptors is not None and len(full_descriptors) >= 2:
        matches = [
            match
            for pair in cv2.BFMatcher(cv2.NORM_HAMMING).knnMatch(
                empty_descriptors, full_descriptors, k=2
            )
            if len(pair) == 2
            for match, other in [pair]
            if match.distance < 0.75 * other.distance
        ]
        meta["matches"] = len(matches)
        if len(matches) >= 20:
            source = np.float32([empty_points[match.queryIdx].pt for match in matches])
            target = np.float32([full_points[match.trainIdx].pt for match in matches])
            proposal, inliers = cv2.estimateAffinePartial2D(
                source, target, method=cv2.RANSAC, ransacReprojThreshold=2.0
            )
            meta["inliers"] = int(inliers.sum()) if inliers is not None else 0
            if proposal is not None:
                scale = float(np.hypot(proposal[0, 0], proposal[1, 0]))
                angle = float(np.degrees(np.arctan2(proposal[1, 0], proposal[0, 0])))
                warped = cv2.warpAffine(empty, proposal, (width, height))
                valid = cv2.warpAffine(
                    np.ones((height, width), np.uint8), proposal, (width, height)
                ) > 0
                pixels = (clear > 0) & valid
                before = np.abs(empty.astype(float) - full).mean(2)[pixels]
                after = np.abs(warped.astype(float) - full).mean(2)[pixels]
                meta.update(
                    scale=scale,
                    angle=angle,
                    beforeMedian=float(np.median(before)) if before.size else None,
                    afterMedian=float(np.median(after)) if after.size else None,
                )
                if (
                    meta["inliers"] >= 20
                    and meta["inliers"] / len(matches) >= 0.4
                    and 0.97 <= scale <= 1.03
                    and abs(angle) <= 2
                    and np.max(np.abs(proposal[:, 2])) <= width * 0.03
                    and np.median(after) < np.median(before) * 0.98
                ):
                    matrix = proposal
                    meta["accepted"] = True
                    meta["reason"] = "background_error_improved"
                else:
                    meta["reason"] = "untrusted_or_not_better_than_identity"
    aligned = cv2.warpAffine(empty, matrix, (width, height))
    valid = cv2.warpAffine(np.ones((height, width), np.uint8), matrix, (width, height)) > 0
    meta["matrix"] = matrix.tolist()
    return aligned, valid, clear.astype(bool), meta


def find_changes(empty, full, bodies):
    aligned, valid, background, registration = align(empty, full, bodies)
    a = cv2.GaussianBlur(aligned.astype(np.float32), (5, 5), 1)
    b = cv2.GaussianBlur(full.astype(np.float32), (5, 5), 1)
    residual = b - a
    neutral = background & valid
    offset = np.median(residual[neutral], axis=0) if neutral.any() else np.zeros(3)
    score = np.max(np.abs(residual - offset), axis=2)
    noise = score[neutral]
    median = float(np.median(noise)) if noise.size else 0
    mad = float(np.median(np.abs(noise - median))) if noise.size else 0
    high = max(24.0, median + 6 * mad)
    low = max(10.0, high * 0.55)
    strong = (score >= high) & valid
    weak = ((score >= low) & valid).astype(np.uint8)
    weak = cv2.morphologyEx(
        weak,
        cv2.MORPH_CLOSE,
        cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5)),
    )
    weak[~valid] = 0
    count, labels, stats, _ = cv2.connectedComponentsWithStats(weak, 8)
    selected = np.zeros(count, bool)
    for index in range(1, count):
        component = labels == index
        if stats[index, cv2.CC_STAT_AREA] >= 12 and np.count_nonzero(strong & component) >= 6:
            selected[index] = True
    return selected[labels], labels, stats, selected, {
        "registration": registration,
        "colorOffset": offset.tolist(),
        "backgroundMedian": median,
        "backgroundMAD": mad,
        "highThreshold": high,
        "lowThreshold": low,
        "changedFraction": float(selected[labels].mean()),
        "backgroundChangedFraction": float(selected[labels][neutral].mean()) if neutral.any() else None,
    }


def group_changes(mask, labels, stats, selected, bodies):
    shape = mask.shape
    body_masks = [rect_mask(body, shape) for body in bodies]
    distances = [
        cv2.distanceTransform((~body_mask).astype(np.uint8), cv2.DIST_L2, cv2.DIST_MASK_PRECISE)
        for body_mask in body_masks
    ]
    accepted = [[] for _ in bodies]
    regions = []
    for index in np.flatnonzero(selected):
        component = labels == index
        x, y, width, height, component_area = stats[index].tolist()
        box = [x, y, x + width, y + height]
        touching = [
            person_index
            for person_index, body_mask in enumerate(body_masks)
            if np.count_nonzero(component & body_mask) >= 6
        ]
        near = [
            person_index
            for person_index, (body, distance) in enumerate(zip(bodies, distances))
            if float(distance[component].min())
            <= 0.12 * max(body[2] - body[0], body[3] - body[1])
        ]
        eligible = touching or near
        owner = None
        reason = "not_near_a_person"
        if len(eligible) > 1:
            reason = "multiple_people"
        elif len(eligible) == 1:
            person_index = eligible[0]
            limit = expand(bodies[person_index], 0.60, shape)
            if not (
                limit[0] <= box[0]
                and limit[1] <= box[1]
                and box[2] <= limit[2]
                and box[3] <= limit[3]
            ):
                reason = "extends_beyond_search_area"
            else:
                owner = person_index
                reason = None
                accepted[person_index].append(component)
        regions.append({
            "id": int(index),
            "kind": "change",
            "box": box,
            "area": int(component_area),
            "eligible": eligible,
            "owner": owner,
            "reason": reason,
        })
    return regions, accepted


def convex_margin(seed, radius):
    contours, _ = cv2.findContours(seed.astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    if not contours:
        return seed.copy()
    hull = cv2.convexHull(np.concatenate(contours))
    filled = np.zeros(seed.shape, np.uint8)
    cv2.fillConvexPoly(filled, hull, 1)
    distance = cv2.distanceTransform(1 - filled, cv2.DIST_L2, cv2.DIST_MASK_PRECISE)
    return distance <= radius


def polygon_from_mask(mask):
    contours, _ = cv2.findContours(mask.astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    if not contours:
        return []
    hull = cv2.convexHull(max(contours, key=cv2.contourArea))
    epsilon = 0.01 * cv2.arcLength(hull, True)
    polygon = cv2.approxPolyDP(hull, epsilon, True).reshape(-1, 2).tolist()
    while len(polygon) > 16:
        epsilon *= 1.35
        polygon = cv2.approxPolyDP(hull, epsilon, True).reshape(-1, 2).tolist()
    if len(polygon) >= 3:
        return [[int(point[0]), int(point[1])] for point in polygon]
    x, y, width, height = cv2.boundingRect(hull)
    return [[x, y], [x + width, y], [x + width, y + height], [x, y + height]]


def main():
    request = json.load(sys.stdin)
    empty_native = read_rgb(request["emptyPath"])
    full_native = read_rgb(request["fullPath"])
    if empty_native.shape != full_native.shape:
        raise RuntimeError("空场景与人物母图尺寸不一致。")
    native_height, native_width = full_native.shape[:2]
    analysis_ratio = min(1.0, 1280 / max(native_width, native_height))
    analysis_width = max(1, round(native_width * analysis_ratio))
    analysis_height = max(1, round(native_height * analysis_ratio))
    empty = cv2.resize(
        empty_native, (analysis_width, analysis_height), interpolation=cv2.INTER_AREA
    )
    full = cv2.resize(
        full_native, (analysis_width, analysis_height), interpolation=cv2.INTER_AREA
    )
    model_path = Path(request["modelPath"])
    options = ort.SessionOptions()
    options.intra_op_num_threads = 4
    options.inter_op_num_threads = 1
    options.execution_mode = ort.ExecutionMode.ORT_SEQUENTIAL
    session = ort.InferenceSession(
        str(model_path), options, providers=["CPUExecutionProvider"]
    )
    names = ast.literal_eval(session.get_modelmeta().custom_metadata_map["names"])
    detect_start = cv2.getTickCount()
    detections, detection_meta = detect(session, names, full)
    detection_ms = (cv2.getTickCount() - detect_start) * 1000 / cv2.getTickFrequency()
    people = [item for item in detections if item["classId"] == 0]
    bodies = [item["box"] for item in people]
    compare_start = cv2.getTickCount()
    changed, labels, stats, selected, change_meta = find_changes(empty, full, bodies)
    regions, accepted = group_changes(changed, labels, stats, selected, bodies)
    compare_ms = (cv2.getTickCount() - compare_start) * 1000 / cv2.getTickFrequency()
    height, width = full.shape[:2]
    candidates = []
    for index, person in enumerate(people):
        body = person["box"]
        seed = rect_mask(body, changed.shape)
        for component in accepted[index]:
            seed |= component
        radius = math.ceil(0.04 * max(body[2] - body[0], body[3] - body[1]))
        alpha = convex_margin(seed, radius)
        conflicts = [
            other_index
            for other_index, other in enumerate(bodies)
            if other_index != index and (alpha & rect_mask(other, changed.shape)).any()
        ]
        if conflicts:
            alpha = convex_margin(rect_mask(body, changed.shape), radius)
        native_alpha = cv2.resize(
            alpha.astype(np.uint8),
            (native_width, native_height),
            interpolation=cv2.INTER_NEAREST,
        ).astype(bool)
        native_body = [
            math.floor(person["box"][0] / analysis_ratio),
            math.floor(person["box"][1] / analysis_ratio),
            math.ceil(person["box"][2] / analysis_ratio),
            math.ceil(person["box"][3] / analysis_ratio),
        ]
        native_alpha |= rect_mask(native_body, (native_height, native_width))
        polygon = polygon_from_mask(native_alpha)
        candidates.append({
            "personIndex": index,
            "bodyBox": person["box"],
            "polygon": polygon,
            "acceptedRegionIds": [
                region["id"]
                for region in regions
                if region["owner"] == index
            ],
            "neighborFallback": conflicts,
            "touchesImageEdge": bool(
                native_alpha[0].any()
                or native_alpha[-1].any()
                or native_alpha[:, 0].any()
                or native_alpha[:, -1].any()
            ),
        })
    reason_counts = {}
    for region in regions:
        key = str(region.get("reason") or "accepted")
        reason_counts[key] = reason_counts.get(key, 0) + 1
    accepted_regions = [region for region in regions if region["owner"] is not None]
    rejected_regions = [region for region in regions if region["owner"] is None][:24]
    region_preview = accepted_regions + rejected_regions
    print(json.dumps({
        "model": "YOLO26s",
        "modelPath": str(model_path),
        "analysisSize": [width, height],
        "sourceSize": [native_width, native_height],
        "detectionMs": detection_ms,
        "comparisonMs": compare_ms,
        "people": people,
        "objects": [item for item in detections if item["classId"] != 0],
        "candidates": candidates,
        "regions": region_preview,
        "regionCount": len(regions),
        "acceptedRegionCount": len(accepted_regions),
        "rejectedReasonCounts": reason_counts,
        "regionsTruncated": len(region_preview) != len(regions),
        "parameters": {
            "inputWidth": 1280,
            "personThreshold": 0.25,
            "objectThreshold": 0.1,
            "outputMargin": 0.04,
            "proximity": 0.12,
            "searchMargin": 0.60,
        },
        "change": change_meta,
    }, ensure_ascii=True))


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        print(str(error), file=sys.stderr)
        sys.exit(1)
