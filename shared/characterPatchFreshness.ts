// Dependency record for characters painted into scene images (RULES.md P13).
//
// A painted-in character patch is only correct for the design image it was
// drawn from and the scene image it sits on. Patches record both when they are
// created; this module tells whether either has changed since.

type ReferenceLike = { id?: string; image?: string; cutoutImage?: string; usage?: string };
type ArtProfileLike = { selectedReferenceId?: string; confirmedReference?: { id?: string; image?: string } };
type CharacterLike = {
  referenceImages?: ReferenceLike[];
  selectedReferenceId?: string;
  artProfile?: ArtProfileLike & { references?: ReferenceLike[] };
};

// Short stable hash. Data URLs are huge, so sample instead of hashing all of it:
// length plus three slices is enough to tell two different images apart.
function shortHash(value: string) {
  const sample =
    value.length <= 4096
      ? value
      : `${value.length}|${value.slice(0, 1024)}|${value.slice(value.length >> 1, (value.length >> 1) + 1024)}|${value.slice(-1024)}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < sample.length; i++) {
    const c = sample.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 16777619) >>> 0;
    h2 = Math.imul(h2 + c, 2246822519) >>> 0;
  }
  return `${h1.toString(36)}${h2.toString(36)}`;
}

function identityReferences(character: CharacterLike) {
  const own = (character.referenceImages || []).filter(
    (ref) => String(ref?.usage || "identity").trim().toLowerCase() !== "style",
  );
  return [...own, ...(character.artProfile?.references || [])];
}

// The design a character is drawn from right now: the selected reference id
// and its image. Returns "" when nothing is selected or usable.
export function getCharacterDesignKey(character: CharacterLike | null | undefined) {
  if (!character) return "";
  const confirmed = character.artProfile?.confirmedReference;
  const selectedId = String(
    character.artProfile?.selectedReferenceId || character.selectedReferenceId || confirmed?.id || "",
  ).trim();
  const references = identityReferences(character);
  const selected =
    (selectedId && references.find((ref) => String(ref?.id || "") === selectedId)) ||
    (!selectedId ? references[0] : undefined);
  const image = String(selected?.image || selected?.cutoutImage || (confirmed?.id === selectedId ? confirmed?.image : "") || "");
  const id = String(selected?.id || selectedId || "");
  if (!id && !image) return "";
  return `${id}:${image ? shortHash(image) : "noimage"}`;
}

type ProfileLike = CharacterLike & { id?: string; name?: string };
type WorldCharacterLike = CharacterLike & { id?: string; name?: string; profileId?: string | null };

// Design key for the character a patch shows. The scenario profile is the
// source the server draws from; the world character's art profile is used
// when there is no matching profile.
export function resolveCharacterDesignKey(params: {
  characterId?: string;
  characterName?: string;
  profiles?: ProfileLike[];
  worldCharacters?: Record<string, WorldCharacterLike>;
}) {
  const { characterId, characterName } = params;
  const worldCharacter =
    (characterId && params.worldCharacters?.[characterId]) ||
    Object.values(params.worldCharacters || {}).find(
      (character) => (characterId && character.id === characterId) || (characterName && character.name === characterName),
    );
  const profileIds = new Set([characterId, worldCharacter?.profileId].filter(Boolean) as string[]);
  const profile = (params.profiles || []).find(
    (candidate) =>
      (candidate.id && profileIds.has(candidate.id)) || (characterName && candidate.name === characterName),
  );
  return getCharacterDesignKey(profile) || getCharacterDesignKey(worldCharacter);
}

type PatchHotspotLike = {
  id: string;
  type?: string;
  entityKind?: string;
  characterId?: string;
  characterName?: string;
  sourceDesignKey?: string;
  baseImageId?: string;
};
type SceneLike = {
  id: string;
  title?: string;
  activeImageId?: string;
  imageVariants?: ImageVersionLike[];
  hotspots?: PatchHotspotLike[];
};

export type StaleCharacterPatch = {
  sceneId: string;
  sceneTitle: string;
  hotspotId: string;
  characterId?: string;
  characterName: string;
  reasons: Array<"design" | "scene">;
};

// Every painted-in character patch in these scenes that no longer matches its
// character's current design or its scene's current image. One entry per
// character per scene (a character can have several state patches).
export function findStaleCharacterPatches(params: {
  scenes: SceneLike[];
  profiles?: ProfileLike[];
  worldCharacters?: Record<string, WorldCharacterLike>;
}): StaleCharacterPatch[] {
  const out: StaleCharacterPatch[] = [];
  for (const scene of params.scenes) {
    const equivalent = getEquivalentImageIds(scene.activeImageId, scene.imageVariants || []);
    const seen = new Set<string>();
    for (const hotspot of scene.hotspots || []) {
      if (hotspot.type !== "visual_patch" || hotspot.entityKind !== "character") continue;
      const characterKey = hotspot.characterId || hotspot.characterName || hotspot.id;
      const freshness = getCharacterPatchFreshness({
        patch: hotspot,
        currentDesignKey: resolveCharacterDesignKey({
          characterId: hotspot.characterId,
          characterName: hotspot.characterName,
          profiles: params.profiles,
          worldCharacters: params.worldCharacters,
        }),
        activeImageEquivalentIds: equivalent,
      });
      if (freshness.status !== "stale" || seen.has(characterKey)) continue;
      seen.add(characterKey);
      out.push({
        sceneId: scene.id,
        sceneTitle: scene.title || scene.id,
        hotspotId: hotspot.id,
        characterId: hotspot.characterId,
        characterName: hotspot.characterName || "人物",
        reasons: freshness.reasons,
      });
    }
  }
  return out;
}

export function describeStaleReasons(reasons: Array<"design" | "scene">) {
  if (reasons.includes("design") && reasons.includes("scene")) return "人设和场景都已更换";
  return reasons.includes("design") ? "人设已更换" : "场景画面已更换";
}

export type CharacterPatchFreshness =
  | { status: "fresh" }
  | { status: "unknown" }
  | { status: "stale"; reasons: Array<"design" | "scene"> };

type ImageVersionLike = { id: string; url?: string; sourceImageId?: string };

// Image ids that show the same picture as the active one: the active image,
// images derived from it (sourceImageId chains), and versions with the same
// URL. A patch's clean background is usually one of these, under its own id.
export function getEquivalentImageIds(
  activeImageId: string | null | undefined,
  versions: ImageVersionLike[],
  scope: "family" | "display" = "family",
) {
  const ids = new Set<string>();
  if (!activeImageId) return ids;
  ids.add(activeImageId);
  let changed = true;
  while (changed) {
    changed = false;
    for (const image of versions) {
      if (ids.has(image.id)) continue;
      const related =
        Boolean(image.sourceImageId && ids.has(image.sourceImageId)) ||
        versions.some((other) => ids.has(other.id) && Boolean(other.url) && other.url === image.url) ||
        // Freshness checks can trace back to the source; the displayed panorama must
        // not inherit patches from a different branch of the same source image.
        (scope === "family" && versions.some((other) => ids.has(other.id) && other.sourceImageId === image.id));
      if (related) {
        ids.add(image.id);
        changed = true;
      }
    }
  }
  return ids;
}

// A patch is stale when the character's design changed since it was drawn, or
// when the scene shows a different picture than the one it was drawn on.
// Patches made before this record existed are "unknown" for design changes;
// a scene change is still detected because every patch records baseImageId.
export function getCharacterPatchFreshness(params: {
  patch: { sourceDesignKey?: string; baseImageId?: string };
  currentDesignKey: string;
  activeImageEquivalentIds: Set<string>;
}): CharacterPatchFreshness {
  const { patch, currentDesignKey, activeImageEquivalentIds } = params;
  const reasons: Array<"design" | "scene"> = [];
  if (patch.sourceDesignKey && currentDesignKey && patch.sourceDesignKey !== currentDesignKey) {
    reasons.push("design");
  }
  if (patch.baseImageId && activeImageEquivalentIds.size && !activeImageEquivalentIds.has(patch.baseImageId)) {
    reasons.push("scene");
  }
  if (reasons.length) return { status: "stale", reasons };
  if (!patch.sourceDesignKey) return { status: "unknown" };
  return { status: "fresh" };
}
