import sharp from "sharp";

export type SceneIslandPlannedState = {
  plannedIndex: number;
  id?: string;
  characterName: string;
  stateLabel: string;
  visualDescription?: string;
};

export type SceneIslandPoint = { x: number; y: number };

export type SceneIslandRect = {
  left: number;
  top: number;
  right: number;
  bottom: number;
};

export type SceneIslandObject = {
  id: string;
  name: string;
  ownerPlannedIndex: number | null;
  ownershipBasis: string;
  notes: string;
};

export type SceneIslandCandidate = SceneIslandPlannedState & {
  visionFallback?: boolean;
  coordinateWidth: number;
  coordinateHeight: number;
  rawPolygon: number[][];
  polygon: SceneIslandPoint[];
  rawSubjectRect: number[];
  subjectRect: SceneIslandRect;
  includedObjectIds: string[];
  notes: string;
};

export type NormalizedSceneIslandResult = {
  objects: SceneIslandObject[];
  candidates: SceneIslandCandidate[];
  warnings: string[];
};

export const SCENE_ISLAND_IDENTITY_ERROR_PREFIX = "人物身份核对失败：";

export type OwnedSceneIslandPatch = {
  candidate: SceneIslandCandidate;
  png: Buffer;
  textureRect: {
    x: number;
    y: number;
    width: number;
    height: number;
    wraps: boolean;
  };
  imageSize: { width: number; height: number };
};

function clamp(value: number, minimum: number, maximum: number) {
  return Math.max(minimum, Math.min(maximum, value));
}

function cleanText(value: unknown, maximum = 180) {
  return String(value || "").trim().slice(0, maximum);
}

function normalizePositiveDimension(value: unknown, fallback: number) {
  const parsed = Math.round(Number(value));
  return Number.isFinite(parsed) && parsed >= 64 && parsed <= 16384 ? parsed : fallback;
}

export function buildOwnedSceneIslandPrompt(options: {
  sourceSize: { width: number; height: number };
  plannedStates: SceneIslandPlannedState[];
  includeSubjectRect?: boolean;
  identityReferences?: Array<{
    imageIndex: number;
    plannedIndex: number;
    characterName: string;
  }>;
}) {
  const plannedStates = options.plannedStates.map((state) => ({
    plannedIndex: state.plannedIndex,
    id: state.id || "",
    characterName: state.characterName,
    stateLabel: state.stateLabel,
    visualDescription: state.visualDescription || "",
  }));
  const includeSubjectRect = options.includeSubjectRect !== false;
  const identityReferences = Array.isArray(options.identityReferences)
    ? options.identityReferences
    : [];
  const identityPrompt = identityReferences.length
    ? `\n图3起是各人物当前采用的人设参考图：${identityReferences
        .map((reference) => `图${reference.imageIndex}=plannedIndex ${reference.plannedIndex} ${reference.characterName}`)
        .join("；")}。先用这些参考图核对图2中的人物身份。每个已规划人物必须实际出现且只出现一次；如果同一人物被重复绘制、某个人物缺失、出现名单外人物或身份无法确认，登记到 identityIssues，不要用重复人物或其他人物冒充缺失人物，也不要为身份有问题的人物返回场景岛。`
    : "";
  const corePrompt = includeSubjectRect
    ? "图1是空场景，图2是同一场景加入人物后的图片。先比较两张图，登记图2相对图1新增的非人物物体，再根据每个人物的当前动作判断每个新增物体属于哪个人物。只是在人物附近不代表属于该人物；每个物体最多属于一个人物，无法确认或属于多人共同互动的物体不归入任何单个人物。完成物品归属后，为每个人物返回两个范围：一个紧致人物框，完整框住该人物和明确归属于该人物的新增物体；一个简单、连续的大范围场景岛，保留完整人物、归属物体和局部接触阴影。大范围场景岛允许保留少量背景；紧致人物框不要包含其他人物。场景岛必须完整包含本人物，并且不要圈入其他人物。"
    : "图1是空场景，图2是同一场景加入人物后的图片。先比较两张图，登记图2相对图1新增的非人物物体，再根据每个人物的当前动作判断每个新增物体属于哪个人物。只是在人物附近不代表属于该人物；每个物体最多属于一个人物，无法确认或属于多人共同互动的物体不归入任何单个人物。完成物品归属后，沿人物最外缘（含鞋尖、裙摆、尾巴等）向外留少量背景，连同归属物体和接触阴影一起圈成一个连续的场景岛。场景岛必须完整包含本人物，并且不要圈入其他人物。";
  const subjectRectField = includeSubjectRect
    ? '      "subjectRect2d": [left, top, right, bottom],\n'
    : "";
  const subjectRectRules = includeSubjectRect
    ? "\n- subjectRect2d 是紧致矩形 [left, top, right, bottom]，完整包含该人物身体、衣服、头饰、翅膀、尾巴、随身物和明确归属物，不要包含其他人物。\n- subjectRect2d 和 islandPolygon2d 使用同一个 coordinateSpace。"
    : "";
  const prompt = `${corePrompt}${identityPrompt}\n\n人物状态：${JSON.stringify(plannedStates)}\n\n只返回合法 JSON，不要使用 Markdown：\n{\n  "identityIssues": [],\n  "newObjects": [\n    {\n      "id": "object_1",\n      "name": "新增物体名称",\n      "ownerPlannedIndex": 1,\n      "sceneChange": "carried | new_fixture | uncertain",\n      "ownershipBasis": "held | direct_contact | action_match | unclear_or_shared",\n      "notes": "简短的可见归属依据"\n    }\n  ],\n  "candidates": [\n    {\n      "plannedIndex": 1,\n      "characterName": "人物名",\n      "coordinateSpace": {"width": ${options.sourceSize.width}, "height": ${options.sourceSize.height}},\n${subjectRectField}      "islandPolygon2d": [[x1,y1],[x2,y2],[x3,y3]],\n      "includedObjectIds": ["object_1"],\n      "notes": "简短说明"\n    }\n  ]\n}\n\n规则：\n- 身份全部正确时 identityIssues 返回空数组。任何人物缺失、重复、名单外或无法确认时都必须登记；每项使用 plannedIndex、characterName、type 和 notes，type 只能是 missing、duplicate、extra 或 ambiguous。不能为了凑齐 plannedIndex 而把另一人物或重复人物写成目标人物。\n- candidates 只返回身份已经与对应人物参考图核对一致的人物；plannedIndex 与 characterName 必须和人物状态一致。\n- newObjects 只登记图2相对图1新增的非人物物体；人物身体、衣服和原本就在图1里的场景物体不登记。\n- sceneChange 区分人物随身物 carried、空景中不存在的固定陈设或结构 new_fixture、无法判断 uncertain。即使与人物接触，新增陈设仍标 new_fixture，不归给人物。\n- ownerPlannedIndex 只能是人物状态中的 plannedIndex；无法确认或多人共享时返回 null，ownershipBasis 使用 unclear_or_shared。\n- 同一个 object id 只能出现一次，也只能归属一个人物。\n- includedObjectIds 只能引用 ownerPlannedIndex 等于当前人物的物体；无归属物体不得进入任何人物范围。${subjectRectRules}\n- 每个人物只返回一个场景岛，使用 8 到 16 个点，按边界顺序排列，不要自相交。\n- islandPolygon2d 的全部坐标必须落在声明的 coordinateSpace 宽高范围内。`;
  return { corePrompt, prompt };
}

export function normalizeOwnedSceneIslandResponse(options: {
  parsed: any;
  sourceSize: { width: number; height: number };
  plannedStates: SceneIslandPlannedState[];
  requireSubjectRect?: boolean;
}): NormalizedSceneIslandResult {
  const warnings: string[] = [];
  const plannedByIndex = new Map(options.plannedStates.map((state) => [state.plannedIndex, state]));
  const rawIdentityIssues = Array.isArray(options.parsed?.identityIssues)
    ? options.parsed.identityIssues
    : [];
  if (rawIdentityIssues.length) {
    const details = rawIdentityIssues.map((issue: any) => {
      const plannedIndex = issue?.plannedIndex === null
        ? "extra"
        : String(issue?.plannedIndex || "unknown");
      const characterName = cleanText(issue?.characterName || "未命名人物", 120);
      const type = cleanText(issue?.type || "ambiguous", 40);
      const notes = cleanText(issue?.notes || "", 180);
      return `${plannedIndex}:${characterName}:${type}${notes ? `(${notes})` : ""}`;
    }).join("；");
    throw new Error(`${SCENE_ISLAND_IDENTITY_ERROR_PREFIX}${details}`);
  }
  const rawObjects = Array.isArray(options.parsed?.newObjects) ? options.parsed.newObjects : [];
  const usedObjectIds = new Set<string>();
  const objects: SceneIslandObject[] = [];

  rawObjects.forEach((raw: any, index: number) => {
    let id = cleanText(raw?.id || `object_${index + 1}`, 80).replace(/[^a-zA-Z0-9_-]/g, "_");
    if (!id) id = `object_${index + 1}`;
    if (usedObjectIds.has(id)) {
      warnings.push(`新增物体 id 重复：${id}`);
      id = `${id}_${index + 1}`;
    }
    usedObjectIds.add(id);
    const requestedOwner = raw?.ownerPlannedIndex === null ? null : Math.round(Number(raw?.ownerPlannedIndex));
    const addedFixture = raw?.sceneChange === "new_fixture";
    if (addedFixture) {
      warnings.push(`入景新增陈设待复核：${cleanText(raw?.name || id, 120)}`);
    }
    const ownerPlannedIndex = !addedFixture && requestedOwner !== null && plannedByIndex.has(requestedOwner)
      ? requestedOwner
      : null;
    if (!addedFixture && requestedOwner !== null && ownerPlannedIndex === null) {
      warnings.push(`${id} 返回了不存在的人物索引：${String(raw?.ownerPlannedIndex)}`);
    }
    objects.push({
      id,
      name: cleanText(raw?.name || id, 120),
      ownerPlannedIndex,
      ownershipBasis: cleanText(raw?.ownershipBasis || "", 60),
      notes: cleanText(raw?.notes || raw?.reason || "", 220),
    });
  });

  const objectById = new Map(objects.map((object) => [object.id, object]));
  const rawCandidates = Array.isArray(options.parsed?.candidates) ? options.parsed.candidates : [];
  const returnedNames = rawCandidates.map((candidate: any) => cleanText(candidate?.characterName, 120));
  const duplicateName = returnedNames.find((name, index) => name && returnedNames.indexOf(name) !== index);
  if (duplicateName) {
    throw new Error(`${SCENE_ISLAND_IDENTITY_ERROR_PREFIX}${duplicateName}:duplicate`);
  }
  const candidates = options.plannedStates.map((plannedState) => {
    const raw = rawCandidates.find(
      (candidate: any) => Number(candidate?.plannedIndex) === plannedState.plannedIndex,
    );
    if (!raw) {
      throw new Error(
        `${SCENE_ISLAND_IDENTITY_ERROR_PREFIX}${plannedState.plannedIndex}:${plannedState.characterName}:missing`,
      );
    }
    const returnedCharacterName = cleanText(raw?.characterName, 120);
    if (returnedCharacterName && returnedCharacterName !== plannedState.characterName) {
      throw new Error(
        `${SCENE_ISLAND_IDENTITY_ERROR_PREFIX}${plannedState.plannedIndex}:${returnedCharacterName}:mismatch`,
      );
    }
    if (!raw?.coordinateSpace?.width || !raw?.coordinateSpace?.height) {
      warnings.push(`${plannedState.characterName} 没有声明实际使用的坐标画布，已按原图尺寸解释。`);
    }
    const coordinateWidth = normalizePositiveDimension(
      raw?.coordinateSpace?.width || raw?.coordinateWidth,
      options.sourceSize.width,
    );
    const coordinateHeight = normalizePositiveDimension(
      raw?.coordinateSpace?.height || raw?.coordinateHeight,
      options.sourceSize.height,
    );
    const rawPolygonValue = raw?.islandPolygon2d || raw?.polygon2d || raw?.polygon || [];
    const rawPolygon = Array.isArray(rawPolygonValue)
      ? rawPolygonValue
        .filter((point: unknown) => Array.isArray(point) && point.length >= 2)
        .map((point: unknown[]) => [Number(point[0]), Number(point[1])])
        .filter((point: number[]) => point.every(Number.isFinite))
      : [];
    if (rawPolygon.length < 6) throw new Error(`${plannedState.characterName} 的场景岛少于 6 个有效点。`);
    if (rawPolygon.length < 8 || rawPolygon.length > 16) {
      warnings.push(`${plannedState.characterName} 返回了 ${rawPolygon.length} 个点，不符合 8 到 16 点合同。`);
    }
    const outOfBounds = rawPolygon.some(([x, y]) => x < 0 || x > coordinateWidth || y < 0 || y > coordinateHeight);
    if (outOfBounds) warnings.push(`${plannedState.characterName} 的点超出其声明坐标画布。`);
    const polygon = rawPolygon.map(([x, y]) => ({
      x: Math.round((clamp(x, 0, coordinateWidth) / coordinateWidth) * options.sourceSize.width),
      y: Math.round((clamp(y, 0, coordinateHeight) / coordinateHeight) * options.sourceSize.height),
    }));
    const rawSubjectRectValue = raw?.subjectRect2d || raw?.subjectRect || [];
    let rawSubjectRect = Array.isArray(rawSubjectRectValue)
      ? rawSubjectRectValue.slice(0, 4).map(Number)
      : [];
    if (rawSubjectRect.length !== 4 || rawSubjectRect.some((value) => !Number.isFinite(value))) {
      rawSubjectRect = [
        Math.min(...rawPolygon.map(([x]) => x)),
        Math.min(...rawPolygon.map(([, y]) => y)),
        Math.max(...rawPolygon.map(([x]) => x)),
        Math.max(...rawPolygon.map(([, y]) => y)),
      ];
      if (options.requireSubjectRect !== false) {
        warnings.push(`${plannedState.characterName} 没有返回有效紧致人物框，已退回场景岛外接矩形。`);
      }
    }
    const subjectLeft = clamp(Math.min(rawSubjectRect[0], rawSubjectRect[2]), 0, coordinateWidth);
    const subjectTop = clamp(Math.min(rawSubjectRect[1], rawSubjectRect[3]), 0, coordinateHeight);
    const subjectRight = clamp(Math.max(rawSubjectRect[0], rawSubjectRect[2]), subjectLeft, coordinateWidth);
    const subjectBottom = clamp(Math.max(rawSubjectRect[1], rawSubjectRect[3]), subjectTop, coordinateHeight);
    const subjectRect = {
      left: Math.round((subjectLeft / coordinateWidth) * options.sourceSize.width),
      top: Math.round((subjectTop / coordinateHeight) * options.sourceSize.height),
      right: Math.round((subjectRight / coordinateWidth) * options.sourceSize.width),
      bottom: Math.round((subjectBottom / coordinateHeight) * options.sourceSize.height),
    };
    const requestedObjectIds = Array.isArray(raw?.includedObjectIds)
      ? raw.includedObjectIds.map((value: unknown) => cleanText(value, 80)).filter(Boolean)
      : [];
    const includedObjectIds = requestedObjectIds.filter((objectId: string) => {
      const object = objectById.get(objectId);
      if (!object) {
        warnings.push(`${plannedState.characterName} 引用了不存在的物体：${objectId}`);
        return false;
      }
      if (object.ownerPlannedIndex !== plannedState.plannedIndex) {
        warnings.push(`${plannedState.characterName} 引用了不属于自己的物体：${objectId}`);
        return false;
      }
      return true;
    });
    const assignedButMissing = objects.filter((object) =>
      object.ownerPlannedIndex === plannedState.plannedIndex && !includedObjectIds.includes(object.id),
    );
    assignedButMissing.forEach((object) => warnings.push(`${plannedState.characterName} 遗漏已归属物体：${object.id}`));
    return {
      ...plannedState,
      coordinateWidth,
      coordinateHeight,
      rawPolygon,
      polygon,
      rawSubjectRect,
      subjectRect,
      includedObjectIds,
      notes: cleanText(raw?.notes || raw?.reason || "", 240),
    };
  });

  return { objects, candidates, warnings };
}

function modulo(value: number, divisor: number) {
  return ((value % divisor) + divisor) % divisor;
}

function unwrapPanoramaPolygon(points: SceneIslandPoint[], width: number) {
  const minimum = Math.min(...points.map((point) => point.x));
  const maximum = Math.max(...points.map((point) => point.x));
  if (maximum - minimum <= width / 2) return points.map((point) => ({ ...point }));
  return points.map((point) => ({
    x: point.x < width / 2 ? point.x + width : point.x,
    y: point.y,
  }));
}

function alignPolygonToTarget(
  points: SceneIslandPoint[],
  width: number,
  targetCenterX: number,
) {
  const unwrapped = unwrapPanoramaPolygon(points, width);
  const center = unwrapped.reduce((sum, point) => sum + point.x, 0) / unwrapped.length;
  const shift = Math.round((targetCenterX - center) / width) * width;
  return unwrapped.map((point) => ({ x: point.x + shift, y: point.y }));
}

function polygonPoints(points: SceneIslandPoint[], offsetX: number, offsetY: number) {
  return points
    .map((point) => `${Math.round(point.x - offsetX)},${Math.round(point.y - offsetY)}`)
    .join(" ");
}

function convexHull(points: SceneIslandPoint[]) {
  const sorted = [...new Map(points.map((point) => [`${point.x},${point.y}`, point])).values()]
    .sort((a, b) => a.x - b.x || a.y - b.y);
  if (sorted.length <= 2) return sorted;
  const cross = (origin: SceneIslandPoint, a: SceneIslandPoint, b: SceneIslandPoint) =>
    (a.x - origin.x) * (b.y - origin.y) - (a.y - origin.y) * (b.x - origin.x);
  const lower: SceneIslandPoint[] = [];
  for (const point of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], point) <= 0) {
      lower.pop();
    }
    lower.push(point);
  }
  const upper: SceneIslandPoint[] = [];
  for (let index = sorted.length - 1; index >= 0; index -= 1) {
    const point = sorted[index];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], point) <= 0) {
      upper.pop();
    }
    upper.push(point);
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}

// A body detector often misses a ribbon, a tool or a meal. Use the already
// verified outline too, but don't extend a crop through another actor or over
// a distant, unrelated part of the panorama. Ambiguous cases stay local.
export function mergeSceneIslandOutlines(
  local: SceneIslandPoint[], vision: SceneIslandCandidate, body: SceneIslandRect,
  bodies: SceneIslandRect[],
) {
  const { left, right, top, bottom } = body;
  const span = Math.max(right - left, bottom - top);
  const limit = span * (vision.includedObjectIds.length ? 0.85 : 0.4);
  const points = [...local, ...vision.polygon];
  if (vision.polygon.length < 3 || points.some(({ x, y }) =>
    !Number.isFinite(x + y) || x < left - limit || x > right + limit ||
    y < top - limit || y > bottom + limit)) return local;
  const xs = points.map(p => p.x), ys = points.map(p => p.y);
  if (bodies.some(other => other !== body &&
    Math.min(...xs) < other.right && Math.max(...xs) > other.left &&
    Math.min(...ys) < other.bottom && Math.max(...ys) > other.top)) return local;
  return convexHull(points);
}

export function localIslandCropOptions(width: number, count: number) {
  const scale = Math.min(1, width / 3840);
  return {
    safetyMarginPx: Math.round((count === 1 ? 48 : 24) * scale),
    otherCharacterGuardPx: Math.round(24 * scale),
    featherPx: Math.max(1, Math.round(8 * scale)),
  };
}

export const visionIslandCropOptions = { safetyMarginPx: 96, otherCharacterGuardPx: 48, featherPx: 18 };

export async function createOwnedSceneIslandPatches(options: {
  fullBuffer: Buffer;
  candidates: SceneIslandCandidate[];
  safetyMarginPx?: number;
  candidateSafetyMarginPx?: Record<number, number>;
  otherCharacterGuardPx?: number;
  featherPx?: number;
  useConvexHull?: boolean;
  preserveOriginalTargetCore?: boolean;
}): Promise<OwnedSceneIslandPatch[]> {
  const decoded = await sharp(options.fullBuffer)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const width = decoded.info.width;
  const height = decoded.info.height;
  const sourceCandidates = options.candidates;
  const candidates = options.useConvexHull
    ? sourceCandidates.map((candidate) => ({
        ...candidate,
        polygon: convexHull(unwrapPanoramaPolygon(candidate.polygon, width)),
      }))
    : sourceCandidates;

  return Promise.all(candidates.map(async (candidate, candidateIndex) => {
    const crop = candidate.visionFallback ? visionIslandCropOptions : options;
    const safetyMarginPx = Math.max(0, Math.round(crop.safetyMarginPx ?? 96));
    const otherCharacterGuardPx = Math.max(0, Math.round(crop.otherCharacterGuardPx ?? 48));
    const featherPx = Math.max(0, Math.round(crop.featherPx ?? 18));
    const candidateSafetyMarginPx = Math.max(
      0,
      Math.round(options.candidateSafetyMarginPx?.[candidate.plannedIndex] ?? safetyMarginPx),
    );
    const padding = candidateSafetyMarginPx + featherPx * 3;
    const target = unwrapPanoramaPolygon(candidate.polygon, width);
    const targetCenterX = target.reduce((sum, point) => sum + point.x, 0) / target.length;
    const minimumX = Math.min(...target.map((point) => point.x));
    const maximumX = Math.max(...target.map((point) => point.x));
    let rawLeft = Math.floor(minimumX - padding);
    let rawRight = Math.ceil(maximumX + padding);
    if (rawRight - rawLeft >= width) {
      rawLeft = 0;
      rawRight = width;
    }
    const top = Math.max(0, Math.floor(Math.min(...target.map((point) => point.y)) - padding));
    const bottom = Math.min(height, Math.ceil(Math.max(...target.map((point) => point.y)) + padding));
    const cropWidth = Math.max(1, Math.min(width, rawRight - rawLeft));
    const cropHeight = Math.max(1, bottom - top);
    const x = modulo(rawLeft, width);
    const wraps = cropWidth < width && (rawLeft < 0 || rawRight > width || x + cropWidth > width);
    const sourceRgba = Buffer.alloc(cropWidth * cropHeight * 4);
    for (let localY = 0; localY < cropHeight; localY += 1) {
      for (let localX = 0; localX < cropWidth; localX += 1) {
        const sourceX = modulo(rawLeft + localX, width);
        const sourceIndex = ((top + localY) * width + sourceX) * 4;
        const targetIndex = (localY * cropWidth + localX) * 4;
        decoded.data.copy(sourceRgba, targetIndex, sourceIndex, sourceIndex + 4);
      }
    }
    const sourcePng = await sharp(sourceRgba, {
      raw: { width: cropWidth, height: cropHeight, channels: 4 },
    }).png().toBuffer();
    const targetSvg = Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${cropWidth}" height="${cropHeight}"><polygon points="${polygonPoints(target, rawLeft, top)}" fill="#fff" stroke="#fff" stroke-width="${candidateSafetyMarginPx * 2}" stroke-linejoin="round"/></svg>`,
    );
    const exclusionCandidates = options.preserveOriginalTargetCore ? sourceCandidates : candidates;
    const exclusions = await Promise.all(
      exclusionCandidates
        .filter((_, otherIndex) => otherIndex !== candidateIndex)
        .map(async (other) => {
          const aligned = alignPolygonToTarget(other.polygon, width, targetCenterX);
          const svg = Buffer.from(
            `<svg xmlns="http://www.w3.org/2000/svg" width="${cropWidth}" height="${cropHeight}"><polygon points="${polygonPoints(aligned, rawLeft, top)}" fill="#fff" stroke="#fff" stroke-width="${otherCharacterGuardPx * 2}" stroke-linejoin="round"/></svg>`,
          );
          return sharp(svg).blur(featherPx).png().toBuffer();
        }),
    );
    const expandedMask = await sharp(targetSvg)
      .blur(featherPx)
      .composite(exclusions.map((input) => ({ input, blend: "dest-out" })))
      .png()
      .toBuffer();
    const mask = options.preserveOriginalTargetCore
      ? await sharp(expandedMask)
          .composite([{
            input: await sharp(Buffer.from(
              `<svg xmlns="http://www.w3.org/2000/svg" width="${cropWidth}" height="${cropHeight}"><polygon points="${polygonPoints(alignPolygonToTarget(sourceCandidates[candidateIndex].polygon, width, targetCenterX), rawLeft, top)}" fill="#fff"/></svg>`,
            )).png().toBuffer(),
            blend: "over",
          }])
          .png()
          .toBuffer()
      : expandedMask;
    const png = await sharp(sourcePng)
      .composite([{ input: mask, blend: "dest-in" }])
      .png()
      .toBuffer();
    return {
      candidate,
      png,
      textureRect: { x, y: top, width: cropWidth, height: cropHeight, wraps },
      imageSize: { width: cropWidth, height: cropHeight },
    };
  }));
}
