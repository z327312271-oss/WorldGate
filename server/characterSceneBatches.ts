import sharp from "sharp";
import { splitCharacterImageBatches } from "../shared/characterSceneBatches";

type Patch = { id: string; patchImageUrl?: string; patchTextureRect?: { x: number; y: number; width: number; height: number; wraps?: boolean } };
const mod = (x: number, width: number) => ((x % width) + width) % width;

export async function detectCharacterPatchConflicts(patches: Patch[], panoramaWidth: number, readImage: (url: string) => Promise<Buffer>) {
  if (!Number.isInteger(panoramaWidth) || panoramaWidth < 1) throw new Error("缺少场景岛原图宽度。");
  if (new Set(patches.map(patch => patch.id)).size !== patches.length) throw new Error("人物贴片编号重复。");
  const decoded = [];
  for (const patch of patches) {
    const rect = patch.patchTextureRect;
    if (!patch.patchImageUrl || !rect || ![rect.x, rect.y, rect.width, rect.height].every(Number.isInteger)
      || rect.width < 1 || rect.width > panoramaWidth || rect.height < 1) throw new Error(`${patch.id}缺少有效人物贴片。`);
    const alpha = await sharp(await readImage(patch.patchImageUrl)).ensureAlpha()
      .resize(rect.width, rect.height, { fit: "fill" }).extractChannel(3).raw().toBuffer();
    decoded.push({ ...patch, rect, alpha });
  }
  const conflicts = new Map(patches.map(patch => [patch.id, [] as string[]]));
  // ponytail: exact pairwise alpha checks; spatial indexing can replace this for very large casts.
  for (let i = 0; i < decoded.length; i++) for (let j = i + 1; j < decoded.length; j++) {
    const a = decoded[i], b = decoded[j];
    const top = Math.max(a.rect.y, b.rect.y), bottom = Math.min(a.rect.y + a.rect.height, b.rect.y + b.rect.height);
    let overlap = false;
    for (let ax = 0; ax < a.rect.width && !overlap && top < bottom; ax++) {
      const bx = mod(a.rect.x + ax - b.rect.x, panoramaWidth);
      if (bx >= b.rect.width) continue;
      for (let y = top; y < bottom; y++) {
        // Ignore only faint feather tails; include opaque background and owned objects.
        if (a.alpha[(y - a.rect.y) * a.rect.width + ax] >= 32 && b.alpha[(y - b.rect.y) * b.rect.width + bx] >= 32) {
          overlap = true;
          break;
        }
      }
    }
    if (overlap) { conflicts.get(a.id)!.push(b.id); conflicts.get(b.id)!.push(a.id); }
  }
  return conflicts;
}

export async function generateBatchedCharacterPackage(
  body: any, generateSingle: (body: any) => Promise<any>, readImage: (url: string) => Promise<Buffer>,
) {
  const required = body.requiredCharacterStates;
  if (!Array.isArray(required) || !required.length) return generateSingle(body);
  if (required.some(item => !item?.id) || new Set(required.map(item => item.id)).size !== required.length)
    throw new Error("人物素材计划编号为空或重复。");
  const batches = splitCharacterImageBatches(required);
  const results: any[] = [];
  let baseImageUrl = body.baseImageUrl;
  for (let index = 0; index < batches.length; index++) {
    const result = await generateSingle({
      ...body, requiredCharacterStates: batches[index], baseImageUrl,
      // A previous combined mother image is not a valid source for a different batch.
      ...(batches.length > 1 ? { reuseFullStateImageUrl: undefined, reuseExistingLayerMaterials: false } : {}),
    });
    const expected = new Set(batches[index].map(item => item.id));
    if (result.candidates.length !== expected.size || result.candidates.some((item: any) => !expected.delete(item.id)) || expected.size)
      throw new Error(`人物素材第${index + 1}批未完整返回固定名单。`);
    baseImageUrl ||= result.cleanBackgroundImage?.url;
    if (!baseImageUrl) throw new Error("人物分批缺少共同空场景，未继续生图。");
    results.push(result);
  }
  const first = results[0];
  const candidates = results.flatMap(result => result.candidates.map((candidate: any) => ({
    ...candidate, materialImageId: result.materialImage.id,
  })));
  const size = String(first.cleanBackgroundImage?.size || first.materialImage.size).split("x").map(Number);
  const conflicts = await detectCharacterPatchConflicts(candidates, size[0], readImage);
  return {
    ...first,
    plan: { ...first.plan, candidates: results.flatMap(result => result.plan.candidates) },
    ...(first.detectedPlan ? { detectedPlan: { ...first.detectedPlan, candidates: results.flatMap(result => result.detectedPlan?.candidates || []) } } : {}),
    materialImages: results.map(result => result.materialImage),
    directorPlan: first.directorPlan ? {
      ...first.directorPlan,
      entities: results.flatMap(result => result.directorPlan?.entities || []),
    } : first.directorPlan,
    candidates: candidates.map(candidate => ({
      ...candidate, conflictingStateIds: conflicts.get(candidate.id) || [],
      patchCropMeta: { ...candidate.patchCropMeta, conflictVersion: 1, alphaThreshold: 32 },
    })),
    debugImages: { ...first.debugImages, batches: results.map(result => result.debugImages) },
    batchSummary: { sizes: batches.map(batch => batch.length), conflictPairs: [...conflicts.values()].reduce((sum, ids) => sum + ids.length, 0) / 2 },
  };
}
