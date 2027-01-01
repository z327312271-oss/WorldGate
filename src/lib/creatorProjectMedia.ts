// Media fields, not arbitrary URLs in world text or research citations.
const mediaFields = new Set([
  "image", "cutoutImage", "imageUrl", "cutoutImageUrl", "sourceImageUrl",
  "displayImageUrl", "coverImage", "thumbnailUrl", "referenceImage", "characterRefImage",
  "illustratedMapArtReferenceImage", "illustratedMapStyleReferenceImage",
  "portraitImageUrl", "portraitCutoutImageUrl", "focusImageUrl", "focusCutoutImageUrl",
  "focusReferenceImageUrl", "patchImageUrl", "patchSilhouetteUrl", "compositeImageUrl", "placementGuideImageUrl",
  "visualUrl", "maskImageUrl", "maskUrl", "audioUrl",
  "characterReferenceImage", "objectReferenceImage",
]);
const mediaLists = new Set(["styleReferenceImages", "images"]);
const imageObjects = new Set([
  "imageVariants", "materialImage", "cleanBackgroundImage", "pendingTransitionReferenceImage",
]);
const diagnostics = new Set(["providerTrace", "promptDebug", "researchReferenceDiagnostics"]);
const privateField = /^(?:apiKey|api_key|authorization|cookie|accessToken|refreshToken|password|fileHandle|directoryHandle)$/i;

export type MediaSlot = { object: Record<string, any> | any[]; key: string | number; label: string };
export function projectMediaSlots(value: unknown): MediaSlot[] {
  const slots: MediaSlot[] = [];
  const visit = (item: any, parent: string, label: string, depth: number) => {
    if (depth > 80) throw new Error("工程数据层级超过限制。");
    if (!item || typeof item !== "object") return;
    if (Array.isArray(item)) {
      item.forEach((entry, i) => {
        if (mediaLists.has(parent) && typeof entry === "string" && entry) {
          slots.push({ object: item, key: i, label: `${label}[${i}]` });
        } else visit(entry, parent, `${label}[${i}]`, depth + 1);
      });
      return;
    }
    const name = item.name || item.title || item.label || item.id;
    if (typeof name === "string") label += ` (${name.slice(0, 70)})`;
    for (const [key, entry] of Object.entries(item)) {
      if (key === "characterAnimations" || diagnostics.has(key)) continue;
      if (typeof entry === "string" && entry &&
          (mediaFields.has(key) || key === "url" && imageObjects.has(parent))) {
        slots.push({ object: item, key, label: `${label}.${key}` });
      } else visit(entry, key, `${label}.${key}`, depth + 1);
    }
  };
  visit(value, "", "工程", 0);
  return slots;
}

export function cleanProjectData<T>(value: T): T {
  return JSON.parse(JSON.stringify(value, (key, entry) => {
    if (["__proto__", "constructor", "prototype"].includes(key)) throw new Error("工程包含非法数据字段。");
    if (privateField.test(key)) throw new Error(`工程包含私密配置字段 ${key}，请移除后再保存。`);
    return diagnostics.has(key) ? undefined : entry;
  }));
}
