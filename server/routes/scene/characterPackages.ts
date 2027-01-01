import { creatorRoutineAction } from "../../../shared/creatorStagingRoutine";
import type { Express } from "express";
import { creatorWorldEditConversationContext } from "../../creatorWorldEditPrompt";
import fs from "fs/promises";
import { inflateSync } from "zlib";
import path from "path";
import sharp from "sharp";
import { generateBatchedCharacterPackage } from "../../characterSceneBatches";
import { compileGlobalPresets } from "../../runtimePromptPatches";
import { AI_PROMPT_IDS } from "../../../shared/aiPromptCatalog";
import { buildCreatorRegionCharacterActionPrompt, normalizeCreatorRegionCharacterActionPlan, normalizeCreatorRegionSceneBehavior, type CreatorRegionCharacterActionProfile, type CreatorRegionCharacterActionScene } from "../../creatorRegionCharacterActions";
import { buildOwnedSceneIslandPrompt, createOwnedSceneIslandPatches, localIslandCropOptions, visionIslandCropOptions, normalizeOwnedSceneIslandResponse, SCENE_ISLAND_IDENTITY_ERROR_PREFIX, type SceneIslandCandidate, type SceneIslandPlannedState } from "../../characterSceneIsland";
import { detectLocalSceneIslands } from "../../characterSceneLocal";
import { startCharacterSilhouetteWorker } from "../../characterSilhouette";
import { GENERATED_IMAGE_ROUTE, GENERATED_IMAGE_DIR, decodeImageToRgba, encodeRgbaPng, dataUrlToBuffer, pngBufferToDataUrl, persistPngBuffer } from "../../scene/breachCutout";
import { makeId, perfNowMs, localImageUrlToDataUrl, resolveImageInputToDataUrl, logPerf, parseImageSize, readDataUrlImageSize, persistJpegBuffer } from "../../scene/imageUtils";
import { generateCharacterPackageEditImage, callCharacterTextJsonWithImages } from "../../scene/modelCalls";
import { buildTextContextPackPrompt, buildStatusPanelPrompt, characterProfileMatchKey, normalizeInteractiveEntityKind } from "../../scene/worldState";
import { buildScenarioStructurePrompt, buildCharacterProfilesPrompt } from "../../scene/characterProfiles";
import { buildSceneDirectorWorldCharacters } from "../../scene/director";
import { buildCharacterArtGuidePrompt, normalizeInteractionMode, getTransitionReferenceImage, getTransitionReferenceImageLabel, buildLocationDesignBriefPrompt } from "../../scene/lightScene";
import { buildReturnHotspotPlacementPrompt, normalizeReturnHotspotPlacement } from "../../scene/entryHotspots";
import {
  CHARACTER_STATE_APPROPRIATE_DISTANCE_PROMPT,
  CHARACTER_STATE_BACKGROUND_EDIT_TASK_PROMPT,
  CHARACTER_STATE_BACKGROUND_LOCK_PROMPT,
  CHARACTER_STATE_FINAL_BACKGROUND_LOCK_PROMPT,
  CHARACTER_STATE_LAYERED_DISTRIBUTION_PROMPT,
  CHARACTER_STATE_NATURAL_STAGING_PROMPT,
  CHARACTER_STATE_NO_NEW_SCENE_OBJECTS_PROMPT,
  CHARACTER_STATE_PANORAMA_PERSPECTIVE_PROMPT,
  CHARACTER_STATE_SCALE_AND_PERSPECTIVE_PROMPT,
  buildPanoramaCharacterActionGuidelines,
  buildPanoramaCharacterSynthesisPrompt,
  createSubtlePanoramaFootGuideImage,
  extractCharacterRoutineHintsForScene,
  stageCharactersIntoPanorama,
} from "../../scene/panoramaCharacterStaging";
import { resolveSceneImageSize, getInteractiveEntityName, findCharacterProfileForCandidate, findWorldCharacterForCandidate, collectCharacterReferenceImagesForPlan, buildCharacterReferencePromptSection, createFallbackPlacementRect, normalizeCharacterStageDepth, normalizeCharacterGazeTarget, balanceCharacterStateStaging, separateCharacterPlacementRects, normalizeCharacterPlacementPoint2d, normalizeCharacterStatePlan, compactCharacterStateActionForImagePrompt, planCharacterStateSceneComposition, streamConcurrentBatch } from "./sceneUtils";

export {
  CHARACTER_STATE_APPROPRIATE_DISTANCE_PROMPT,
  CHARACTER_STATE_BACKGROUND_EDIT_TASK_PROMPT,
  CHARACTER_STATE_BACKGROUND_LOCK_PROMPT,
  CHARACTER_STATE_FINAL_BACKGROUND_LOCK_PROMPT,
  CHARACTER_STATE_LAYERED_DISTRIBUTION_PROMPT,
  CHARACTER_STATE_NATURAL_STAGING_PROMPT,
  CHARACTER_STATE_NO_NEW_SCENE_OBJECTS_PROMPT,
  CHARACTER_STATE_PANORAMA_PERSPECTIVE_PROMPT,
  CHARACTER_STATE_SCALE_AND_PERSPECTIVE_PROMPT,
  stageCharactersIntoPanorama,
};


export const DEFAULT_CHARACTER_STATE_COUNT = 3;


export async function resolveCharacterReferenceImagesForPlan(
  references: ReturnType<typeof collectCharacterReferenceImagesForPlan>,
) {
  return Promise.all(
    references.map(async (reference) => {
      try {
        const url = await resolveImageInputToDataUrl(reference.url);
        if (!url.startsWith("data:image/")) {
          throw new Error("resolved image is not a data URL");
        }
        return { ...reference, url };
      } catch (error) {
        console.warn("[character-package:reference-image:resolve]", {
          characterId: reference.characterId,
          referenceImageId: reference.referenceImageId,
          message: error instanceof Error ? error.message : String(error),
        });
        throw new Error(
          `无法读取人物“${reference.characterName}”当前选中的人设图，已停止本场景图片生成。`,
        );
      }
    }),
  );
}


export function splitRuleTags(value: unknown) {
  return String(value || "")
    .split(/[\n,，、;；|]/)
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, 20);
}


export function normalizeRuleSearchText(value: unknown) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "");
}


export function buildCharacterRuleContextText(reqBody: any) {
  const recentHistory = Array.isArray(reqBody?.sceneHistory)
    ? reqBody.sceneHistory.slice(-6).map((scene: any) => ({
        title: scene?.title,
        locationKey: scene?.locationKey,
        state: scene?.state,
        narrativeText: String(scene?.narrativeText || "").slice(0, 360),
      }))
    : [];
  return normalizeRuleSearchText(
    JSON.stringify({
      statusValues: reqBody?.statusValues,
      currentScene: {
        title: reqBody?.currentScene?.title,
        subtitle: reqBody?.currentScene?.subtitle,
        locationKey: reqBody?.currentScene?.locationKey,
        state: reqBody?.currentScene?.state,
        objects: reqBody?.currentScene?.objects,
        narrativeText: String(reqBody?.currentScene?.narrativeText || "").slice(
          0,
          900,
        ),
      },
      recentHistory,
    }),
  );
}


export function stateTagIsActive(tag: string, contextText: string) {
  const normalized = normalizeRuleSearchText(tag);
  return Boolean(normalized && contextText.includes(normalized));
}


export function uniqueRejectedProfiles(rejectedProfiles: any[]) {
  const seen = new Set<string>();
  const result = [];
  for (const item of rejectedProfiles) {
    const key = `${item.characterId || ""}:${item.characterName || ""}:${item.reason || ""}:${item.source || ""}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(item);
  }
  return result.slice(0, 24);
}


export function decodePngToRgba(buffer: Buffer) {
  const signature = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  ]);
  if (buffer.length < 33 || !buffer.subarray(0, 8).equals(signature))
    return null;
  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  const idatChunks: Buffer[] = [];

  while (offset + 12 <= buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString("ascii", offset + 4, offset + 8);
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd + 4 > buffer.length) return null;
    const data = buffer.subarray(dataStart, dataEnd);
    if (type === "IHDR") {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
    } else if (type === "IDAT") {
      idatChunks.push(Buffer.from(data));
    } else if (type === "IEND") {
      break;
    }
    offset = dataEnd + 4;
  }

  if (!width || !height || bitDepth !== 8 || ![0, 2, 4, 6].includes(colorType))
    return null;
  const channels =
    colorType === 6 ? 4 : colorType === 2 ? 3 : colorType === 4 ? 2 : 1;
  const stride = width * channels;
  const raw = inflateSync(Buffer.concat(idatChunks));
  const expected = (stride + 1) * height;
  if (raw.length < expected) return null;
  const rows = Buffer.alloc(stride * height);
  let src = 0;
  for (let y = 0; y < height; y += 1) {
    const filter = raw[src++];
    const rowStart = y * stride;
    const prevStart = (y - 1) * stride;
    for (let x = 0; x < stride; x += 1) {
      const rawByte = raw[src++];
      const left = x >= channels ? rows[rowStart + x - channels] : 0;
      const up = y > 0 ? rows[prevStart + x] : 0;
      const upperLeft =
        y > 0 && x >= channels ? rows[prevStart + x - channels] : 0;
      let value = rawByte;
      if (filter === 1) value = rawByte + left;
      else if (filter === 2) value = rawByte + up;
      else if (filter === 3) value = rawByte + Math.floor((left + up) / 2);
      else if (filter === 4) {
        const p = left + up - upperLeft;
        const pa = Math.abs(p - left);
        const pb = Math.abs(p - up);
        const pc = Math.abs(p - upperLeft);
        value =
          rawByte + (pa <= pb && pa <= pc ? left : pb <= pc ? up : upperLeft);
      } else if (filter !== 0) {
        return null;
      }
      rows[rowStart + x] = value & 0xff;
    }
  }

  const rgba = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const sourceIndex = (y * width + x) * channels;
      const targetIndex = (y * width + x) * 4;
      if (colorType === 6) {
        rgba[targetIndex] = rows[sourceIndex];
        rgba[targetIndex + 1] = rows[sourceIndex + 1];
        rgba[targetIndex + 2] = rows[sourceIndex + 2];
        rgba[targetIndex + 3] = rows[sourceIndex + 3];
      } else if (colorType === 2) {
        rgba[targetIndex] = rows[sourceIndex];
        rgba[targetIndex + 1] = rows[sourceIndex + 1];
        rgba[targetIndex + 2] = rows[sourceIndex + 2];
        rgba[targetIndex + 3] = 255;
      } else if (colorType === 4) {
        rgba[targetIndex] = rows[sourceIndex];
        rgba[targetIndex + 1] = rows[sourceIndex];
        rgba[targetIndex + 2] = rows[sourceIndex];
        rgba[targetIndex + 3] = rows[sourceIndex + 1];
      } else {
        rgba[targetIndex] = rows[sourceIndex];
        rgba[targetIndex + 1] = rows[sourceIndex];
        rgba[targetIndex + 2] = rows[sourceIndex];
        rgba[targetIndex + 3] = 255;
      }
    }
  }

  return { width, height, rgba };
}


export function resizeDecodedRgbaNearest(
  decoded: { width: number; height: number; rgba: Buffer },
  targetWidth: number,
  targetHeight: number,
) {
  const output = Buffer.alloc(targetWidth * targetHeight * 4);
  for (let y = 0; y < targetHeight; y += 1) {
    const sy = Math.max(
      0,
      Math.min(
        decoded.height - 1,
        Math.round(((y + 0.5) * decoded.height) / targetHeight - 0.5),
      ),
    );
    for (let x = 0; x < targetWidth; x += 1) {
      const sx = Math.max(
        0,
        Math.min(
          decoded.width - 1,
          Math.round(((x + 0.5) * decoded.width) / targetWidth - 0.5),
        ),
      );
      const sourceIndex = (sy * decoded.width + sx) * 4;
      const targetIndex = (y * targetWidth + x) * 4;
      decoded.rgba.copy(output, targetIndex, sourceIndex, sourceIndex + 4);
    }
  }
  return output;
}


export function blendPixel(
  rgba: Buffer,
  width: number,
  height: number,
  x: number,
  y: number,
  color: number[],
  alpha: number,
) {
  if (x < 0 || y < 0 || x >= width || y >= height) return;
  const index = (y * width + x) * 4;
  const inverse = 1 - alpha;
  rgba[index] = Math.round(rgba[index] * inverse + color[0] * alpha);
  rgba[index + 1] = Math.round(rgba[index + 1] * inverse + color[1] * alpha);
  rgba[index + 2] = Math.round(rgba[index + 2] * inverse + color[2] * alpha);
  rgba[index + 3] = 255;
}


export function fillRectRgba(
  rgba: Buffer,
  width: number,
  height: number,
  x: number,
  y: number,
  rectWidth: number,
  rectHeight: number,
  color: number[],
  alpha: number,
) {
  const left = Math.max(0, Math.floor(x));
  const top = Math.max(0, Math.floor(y));
  const right = Math.min(width, Math.ceil(x + rectWidth));
  const bottom = Math.min(height, Math.ceil(y + rectHeight));
  for (let yy = top; yy < bottom; yy += 1) {
    for (let xx = left; xx < right; xx += 1) {
      blendPixel(rgba, width, height, xx, yy, color, alpha);
    }
  }
}


export function strokeRectRgba(
  rgba: Buffer,
  width: number,
  height: number,
  x: number,
  y: number,
  rectWidth: number,
  rectHeight: number,
  color: number[],
  lineWidth: number,
) {
  fillRectRgba(rgba, width, height, x, y, rectWidth, lineWidth, color, 0.95);
  fillRectRgba(
    rgba,
    width,
    height,
    x,
    y + rectHeight - lineWidth,
    rectWidth,
    lineWidth,
    color,
    0.95,
  );
  fillRectRgba(rgba, width, height, x, y, lineWidth, rectHeight, color, 0.95);
  fillRectRgba(
    rgba,
    width,
    height,
    x + rectWidth - lineWidth,
    y,
    lineWidth,
    rectHeight,
    color,
    0.95,
  );
}


export function strokeDashedRectRgba(
  rgba: Buffer,
  width: number,
  height: number,
  x: number,
  y: number,
  rectWidth: number,
  rectHeight: number,
  color: number[],
  lineWidth: number,
  dashLength: number,
  gapLength: number,
) {
  const drawHorizontal = (yy: number) => {
    for (let xx = x; xx < x + rectWidth; xx += dashLength + gapLength) {
      const segmentWidth = Math.min(dashLength, x + rectWidth - xx);
      fillRectRgba(
        rgba,
        width,
        height,
        xx,
        yy,
        segmentWidth,
        lineWidth,
        color,
        0.96,
      );
    }
  };
  const drawVertical = (xx: number) => {
    for (let yy = y; yy < y + rectHeight; yy += dashLength + gapLength) {
      const segmentHeight = Math.min(dashLength, y + rectHeight - yy);
      fillRectRgba(
        rgba,
        width,
        height,
        xx,
        yy,
        lineWidth,
        segmentHeight,
        color,
        0.96,
      );
    }
  };

  drawHorizontal(y);
  drawHorizontal(y + rectHeight - lineWidth);
  drawVertical(x);
  drawVertical(x + rectWidth - lineWidth);
}


export function strokeLineRgba(
  rgba: Buffer,
  width: number,
  height: number,
  start: ImagePoint,
  end: ImagePoint,
  color: number[],
  lineWidth: number,
) {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy))));
  const radius = Math.max(1, Math.floor(lineWidth / 2));
  for (let step = 0; step <= steps; step += 1) {
    const ratio = step / steps;
    const x = Math.round(start.x + dx * ratio);
    const y = Math.round(start.y + dy * ratio);
    fillRectRgba(
      rgba,
      width,
      height,
      x - radius,
      y - radius,
      radius * 2 + 1,
      radius * 2 + 1,
      color,
      0.96,
    );
  }
}


export const simpleGlyphs: Record<string, string[]> = {
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  B: ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
  C: ["01111", "10000", "10000", "10000", "10000", "10000", "01111"],
  D: ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  F: ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
  G: ["01111", "10000", "10000", "10011", "10001", "10001", "01110"],
  H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
  "0": ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
  "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  "2": ["01110", "10001", "00001", "00010", "00100", "01000", "11111"],
  "3": ["11110", "00001", "00001", "01110", "00001", "00001", "11110"],
  "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  "5": ["11111", "10000", "10000", "11110", "00001", "00001", "11110"],
  "6": ["01110", "10000", "10000", "11110", "10001", "10001", "01110"],
  "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  "8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  "9": ["01110", "10001", "10001", "01111", "00001", "00001", "01110"],
};


export function drawSimpleText(
  rgba: Buffer,
  width: number,
  height: number,
  text: string,
  x: number,
  y: number,
  color: number[],
  scale: number,
) {
  let cursorX = Math.round(x);
  for (const char of text.toUpperCase()) {
    if (char === " ") {
      cursorX += scale * 3;
      continue;
    }
    const glyph = simpleGlyphs[char];
    if (!glyph) {
      cursorX += scale * 4;
      continue;
    }
    for (let row = 0; row < glyph.length; row += 1) {
      for (let col = 0; col < glyph[row].length; col += 1) {
        if (glyph[row][col] === "1") {
          fillRectRgba(
            rgba,
            width,
            height,
            cursorX + col * scale,
            y + row * scale,
            scale,
            scale,
            color,
            0.96,
          );
        }
      }
    }
    cursorX += scale * 6;
  }
}


export function createBlankRgba(width: number, height: number) {
  const rgba = Buffer.alloc(width * height * 4);
  for (let index = 0; index < rgba.length; index += 4) {
    rgba[index] = 10;
    rgba[index + 1] = 12;
    rgba[index + 2] = 16;
    rgba[index + 3] = 255;
  }
  return rgba;
}


export type TextureRect = {
  x: number;
  y: number;
  width: number;
  height: number;
  wraps?: boolean;
};


export type ImagePoint = {
  x: number;
  y: number;
};


export type CharacterStateContour = {
  id: string;
  outline: ImagePoint[];
  outlines: ImagePoint[][];
  rect: TextureRect;
  quality: "good" | "risky" | "bad";
  reason: string;
};


export type CharacterContourInspectionCrop = {
  rect: TextureRect;
  materialDataUrl: string;
  cleanBackgroundDataUrl: string;
  size: { width: number; height: number };
  localTargetRect: TextureRect;
};


export function cropDecodedPngToDataUrl(
  decoded: { width: number; height: number; rgba: Buffer },
  rect: TextureRect,
) {
  const x = Math.max(0, Math.min(decoded.width - 1, Math.floor(rect.x)));
  const y = Math.max(0, Math.min(decoded.height - 1, Math.floor(rect.y)));
  const width = Math.max(1, Math.min(decoded.width - x, Math.ceil(rect.width)));
  const height = Math.max(
    1,
    Math.min(decoded.height - y, Math.ceil(rect.height)),
  );
  const rgba = Buffer.alloc(width * height * 4);
  for (let row = 0; row < height; row += 1) {
    const sourceStart = ((y + row) * decoded.width + x) * 4;
    const targetStart = row * width * 4;
    decoded.rgba.copy(rgba, targetStart, sourceStart, sourceStart + width * 4);
  }
  return {
    dataUrl: pngBufferToDataUrl(encodeRgbaPng(width, height, rgba)),
    size: { width, height },
    rect: { x, y, width, height, wraps: false },
  };
}


export function createCharacterContourInspectionCrop(
  material: { width: number; height: number; rgba: Buffer },
  cleanBackground: { width: number; height: number; rgba: Buffer },
  targetRect: TextureRect,
): CharacterContourInspectionCrop {
  const horizontalPadding = Math.max(160, Math.round(targetRect.width * 0.72));
  const topPadding = Math.max(64, Math.round(targetRect.height * 0.18));
  const bottomPadding = Math.max(80, Math.round(targetRect.height * 0.24));
  const left = Math.max(0, Math.floor(targetRect.x - horizontalPadding));
  const top = Math.max(0, Math.floor(targetRect.y - topPadding));
  const right = Math.min(
    material.width,
    Math.ceil(targetRect.x + targetRect.width + horizontalPadding),
  );
  const bottom = Math.min(
    material.height,
    Math.ceil(targetRect.y + targetRect.height + bottomPadding),
  );
  const inspectionRect: TextureRect = {
    x: left,
    y: top,
    width: Math.max(1, right - left),
    height: Math.max(1, bottom - top),
    wraps: false,
  };
  const materialCrop = cropDecodedPngToDataUrl(material, inspectionRect);
  const cleanCrop = cropDecodedPngToDataUrl(cleanBackground, inspectionRect);
  return {
    rect: materialCrop.rect,
    materialDataUrl: materialCrop.dataUrl,
    cleanBackgroundDataUrl: cleanCrop.dataUrl,
    size: materialCrop.size,
    localTargetRect: {
      x: Math.max(0, targetRect.x - materialCrop.rect.x),
      y: Math.max(0, targetRect.y - materialCrop.rect.y),
      width: Math.min(materialCrop.size.width, targetRect.width),
      height: Math.min(materialCrop.size.height, targetRect.height),
      wraps: false,
    },
  };
}


export function translateCharacterContour(
  contour: CharacterStateContour,
  offset: { x: number; y: number },
  baseSize: { width: number; height: number },
): CharacterStateContour {
  const outlines = (
    contour.outlines?.length ? contour.outlines : [contour.outline]
  ).map((outline) =>
    outline.map((point) => ({
      x: Math.max(0, Math.min(baseSize.width - 1, point.x + offset.x)),
      y: Math.max(0, Math.min(baseSize.height - 1, point.y + offset.y)),
    })),
  );
  const outline = outlines.reduce((largest, current) =>
    characterStatePolygonArea(current) > characterStatePolygonArea(largest)
      ? current
      : largest,
  );
  return {
    ...contour,
    outline,
    outlines,
    rect: characterStateContourRect(outlines.flat(), baseSize),
  };
}


export function pointInPolygon(x: number, y: number, points: ImagePoint[]) {
  let inside = false;
  for (
    let index = 0, previousIndex = points.length - 1;
    index < points.length;
    previousIndex = index, index += 1
  ) {
    const current = points[index];
    const previous = points[previousIndex];
    const intersects =
      current.y > y !== previous.y > y &&
      x <
        ((previous.x - current.x) * (y - current.y)) /
          (previous.y - current.y || 1) +
          current.x;
    if (intersects) inside = !inside;
  }
  return inside;
}


export function distanceToSegment(
  px: number,
  py: number,
  start: ImagePoint,
  end: ImagePoint,
) {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  if (dx === 0 && dy === 0) return Math.hypot(px - start.x, py - start.y);
  const t = Math.max(
    0,
    Math.min(
      1,
      ((px - start.x) * dx + (py - start.y) * dy) / (dx * dx + dy * dy),
    ),
  );
  return Math.hypot(px - (start.x + t * dx), py - (start.y + t * dy));
}


export function distanceToPolygonEdge(px: number, py: number, points: ImagePoint[]) {
  let distance = Number.POSITIVE_INFINITY;
  for (let index = 0; index < points.length; index += 1) {
    distance = Math.min(
      distance,
      distanceToSegment(
        px,
        py,
        points[index],
        points[(index + 1) % points.length],
      ),
    );
  }
  return distance;
}


export function expandCharacterStateTextureRect(
  rect: TextureRect,
  imageWidth: number,
  imageHeight: number,
) {
  const nearPanoramaSeam =
    rect.x <= imageWidth * 0.05 || rect.x + rect.width >= imageWidth * 0.95;
  const horizontalPadding = Math.max(
    32,
    Math.round(imageWidth * 0.0125),
    Math.round(rect.width * (nearPanoramaSeam ? 0.5 : 0.2)),
  );
  const topPadding = Math.max(
    32,
    Math.round(imageHeight * 0.015),
    Math.round(rect.height * (nearPanoramaSeam ? 0.5 : 0.3)),
  );
  const bottomPadding = Math.max(
    32,
    Math.round(imageHeight * 0.02),
    Math.round(rect.height * 0.2),
  );
  const rawX = rect.x - horizontalPadding;
  const rawRight = rect.x + rect.width + horizontalPadding;
  const wraps = Boolean(rect.wraps);
  const x = wraps
    ? ((rawX % imageWidth) + imageWidth) % imageWidth
    : Math.max(0, Math.floor(rawX));
  const width = wraps
    ? Math.max(1, Math.min(imageWidth, rect.width + horizontalPadding * 2))
    : Math.max(1, Math.min(imageWidth, Math.ceil(rawRight)) - x);
  const y = Math.max(0, Math.floor(rect.y - topPadding));
  const rawBottom = rect.y + rect.height + bottomPadding;
  const height = Math.max(
    1,
    Math.min(imageHeight - y, Math.ceil(rawBottom) - y),
  );
  return {
    x,
    y,
    width,
    height,
    wraps: wraps && width < imageWidth,
    padding: {
      left: horizontalPadding,
      right: horizontalPadding,
      top: topPadding,
      bottom: bottomPadding,
    },
  };
}


export type CharacterStateSearchWindow = {
  id: string;
  imageIndex: number;
  rect: TextureRect;
};


export type CharacterStateSearchObservation = CharacterStateSearchWindow & {
  dataUrl: string;
  debugUrl: string;
  observationSize: { width: number; height: number };
};


export function createCharacterStateSearchWindows(
  plan: any,
  baseSize: { width: number; height: number },
): CharacterStateSearchWindow[] {
  const candidates = Array.isArray(plan?.candidates)
    ? plan.candidates.slice(0, 8)
    : [];
  if (candidates.length === 0) return [];

  // placementRect is composition guidance, not reliable detection evidence: image generation may
  // move or reorder actions. Four overlapping windows cover the complete 360-degree panorama,
  // while keeping each visible person much larger than in the original ultrawide image.
  const windowCount = baseSize.width >= baseSize.height * 1.6 ? 4 : 3;
  const width = Math.max(
    1,
    Math.min(baseSize.width, Math.round(baseSize.width * 0.52)),
  );
  const height = Math.max(1, baseSize.height);
  return Array.from({ length: windowCount }, (_, index) => {
    const centerX = (baseSize.width * (index + 0.5)) / windowCount;
    const rawX = Math.round(centerX - width / 2);
    const x =
      width >= baseSize.width
        ? 0
        : ((rawX % baseSize.width) + baseSize.width) % baseSize.width;
    return {
      id: `panorama_observation_${index + 1}`,
      imageIndex: index + 1,
      rect: {
        x,
        y: 0,
        width,
        height,
        wraps:
          width < baseSize.width && (rawX < 0 || x + width > baseSize.width),
      },
    };
  });
}


export function cropCharacterStateSearchWindow(
  decoded: { width: number; height: number; rgba: Buffer },
  window: CharacterStateSearchWindow,
) {
  const rect = snapTextureRect(window.rect, decoded.width, decoded.height);
  const rgba = Buffer.alloc(rect.width * rect.height * 4);
  for (let y = 0; y < rect.height; y += 1) {
    for (let x = 0; x < rect.width; x += 1) {
      const sourceX = (rect.x + x) % decoded.width;
      const sourceIndex = ((rect.y + y) * decoded.width + sourceX) * 4;
      const targetIndex = (y * rect.width + x) * 4;
      decoded.rgba.copy(rgba, targetIndex, sourceIndex, sourceIndex + 4);
    }
  }

  const longestEdge = Math.max(rect.width, rect.height);
  const scale = longestEdge > 1280 ? 1280 / longestEdge : 1;
  const observationSize = {
    width: Math.max(1, Math.round(rect.width * scale)),
    height: Math.max(1, Math.round(rect.height * scale)),
  };
  const observationRgba =
    scale < 1
      ? resizeDecodedRgbaNearest(
          { width: rect.width, height: rect.height, rgba },
          observationSize.width,
          observationSize.height,
        )
      : rgba;
  const png = encodeRgbaPng(
    observationSize.width,
    observationSize.height,
    observationRgba,
  );
  return { png, observationSize };
}


export async function createCharacterStateSearchObservations(
  sourceDataUrl: string,
  plan: any,
  baseSize: { width: number; height: number },
): Promise<CharacterStateSearchObservation[]> {
  const parsed = dataUrlToBuffer(sourceDataUrl);
  const decoded = parsed ? await decodeImageToRgba(parsed.buffer) : null;
  if (!decoded) return [];

  return Promise.all(
    createCharacterStateSearchWindows(plan, baseSize).map(async (window) => {
      const cropped = cropCharacterStateSearchWindow(decoded, window);
      const modelImage = await sharp(cropped.png)
        .jpeg({ quality: 88, chromaSubsampling: "4:4:4" })
        .toBuffer();
      return {
        ...window,
        dataUrl: `data:image/jpeg;base64,${modelImage.toString("base64")}`,
        debugUrl: await persistPngBuffer(
          cropped.png,
          `character_state_search_${window.id}`,
        ),
        observationSize: cropped.observationSize,
      };
    }),
  );
}


export function snapTextureRect(
  rect: TextureRect,
  imageWidth: number,
  imageHeight: number,
) {
  const x = Math.max(0, Math.min(imageWidth - 1, Math.floor(rect.x)));
  const y = Math.max(0, Math.min(imageHeight - 1, Math.floor(rect.y)));
  const rawRight = rect.x + rect.width;
  const rawBottom = rect.y + rect.height;
  const height = Math.max(
    1,
    Math.min(imageHeight - y, Math.ceil(rawBottom) - y),
  );
  const width = rect.wraps
    ? Math.max(1, Math.min(imageWidth, Math.ceil(rect.width)))
    : Math.max(1, Math.min(imageWidth - x, Math.ceil(rawRight) - x));
  return { x, y, width, height, wraps: Boolean(rect.wraps) };
}


export function getEdgeAlpha(
  x: number,
  y: number,
  width: number,
  height: number,
  feather: number,
) {
  if (feather <= 0) return 255;
  const edgeDistance = Math.min(x, y, width - 1 - x, height - 1 - y);
  return Math.max(0, Math.min(255, Math.round((edgeDistance / feather) * 255)));
}


export function sharpenPatchRgba(
  source: Buffer,
  width: number,
  height: number,
  amount: number,
) {
  const output = Buffer.from(source);
  if (amount <= 0 || width < 3 || height < 3) return output;
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const index = (y * width + x) * 4;
      const left = index - 4;
      const right = index + 4;
      const top = index - width * 4;
      const bottom = index + width * 4;
      for (let channel = 0; channel < 3; channel += 1) {
        const value =
          source[index + channel] * (1 + amount * 4) -
          (source[left + channel] +
            source[right + channel] +
            source[top + channel] +
            source[bottom + channel]) *
            amount;
        output[index + channel] = Math.max(0, Math.min(255, Math.round(value)));
      }
    }
  }
  return output;
}


export function cropCharacterStatePatchFromMaterial(
  material: { width: number; height: number; rgba: Buffer },
  rect: TextureRect,
  outlineOrOutlines?: ImagePoint[] | ImagePoint[][],
) {
  const outlines = Array.isArray(outlineOrOutlines)
    ? Array.isArray(outlineOrOutlines[0])
      ? (outlineOrOutlines as ImagePoint[][]).filter(
          (outline) => outline.length >= 3,
        )
      : (outlineOrOutlines as ImagePoint[]).length >= 3
        ? [outlineOrOutlines as ImagePoint[]]
        : []
    : [];
  const contourRect =
    outlines.length > 0
      ? characterStateContourRect(outlines.flat(), {
          width: material.width,
          height: material.height,
        })
      : rect;
  const visualRect = expandCharacterStateTextureRect(
    contourRect,
    material.width,
    material.height,
  );
  const snappedRect = snapTextureRect(
    visualRect,
    material.width,
    material.height,
  );
  const sourceRgba = Buffer.alloc(snappedRect.width * snappedRect.height * 4);
  const copySlice = (sx: number, sw: number, dx: number) => {
    for (let y = 0; y < snappedRect.height; y += 1) {
      const sourceStart = ((snappedRect.y + y) * material.width + sx) * 4;
      const sourceEnd = sourceStart + sw * 4;
      const targetStart = (y * snappedRect.width + dx) * 4;
      material.rgba.copy(sourceRgba, targetStart, sourceStart, sourceEnd);
    }
  };

  if (snappedRect.wraps) {
    const rightWidth = material.width - snappedRect.x;
    const leftWidth = Math.max(0, snappedRect.width - rightWidth);
    copySlice(snappedRect.x, rightWidth, 0);
    if (leftWidth > 0) copySlice(0, leftWidth, rightWidth);
  } else {
    copySlice(snappedRect.x, snappedRect.width, 0);
  }

  const sharpenAmount = 0.16;
  const sharpened = sharpenPatchRgba(
    sourceRgba,
    snappedRect.width,
    snappedRect.height,
    sharpenAmount,
  );
  const featherPx =
    outlines.length > 0
      ? Math.max(
          2,
          Math.min(
            6,
            Math.round(Math.min(snappedRect.width, snappedRect.height) * 0.006),
          ),
        )
      : Math.min(
          32,
          Math.max(
            20,
            Math.max(
              2,
              Math.min(
                20,
                Math.round(
                  Math.min(snappedRect.width, snappedRect.height) * 0.075,
                ),
              ),
            ),
          ),
        );
  const output = Buffer.alloc(sharpened.length);
  let visiblePixels = 0;
  for (let y = 0; y < snappedRect.height; y += 1) {
    for (let x = 0; x < snappedRect.width; x += 1) {
      const index = (y * snappedRect.width + x) * 4;
      const sourceX = (snappedRect.x + x) % material.width;
      const sourceY = snappedRect.y + y;
      const sourceAlpha = sharpened[index + 3];
      const maskAlpha =
        outlines.length > 0
          ? outlines.reduce((maximum, outline) => {
              if (!pointInPolygon(sourceX + 0.5, sourceY + 0.5, outline))
                return maximum;
              const distance = distanceToPolygonEdge(
                sourceX + 0.5,
                sourceY + 0.5,
                outline,
              );
              const outlineAlpha =
                distance >= featherPx
                  ? 255
                  : Math.max(
                      0,
                      Math.min(255, Math.round((distance / featherPx) * 255)),
                    );
              return Math.max(maximum, outlineAlpha);
            }, 0)
          : getEdgeAlpha(
              x,
              y,
              snappedRect.width,
              snappedRect.height,
              featherPx,
            );
      const alpha = Math.round((sourceAlpha * maskAlpha) / 255);
      if (alpha > 8) visiblePixels += 1;
      output[index] = sharpened[index];
      output[index + 1] = sharpened[index + 1];
      output[index + 2] = sharpened[index + 2];
      output[index + 3] = alpha;
    }
  }

  const cropMeta: Record<string, unknown> = {
    kind: "character_state_patch_crop",
    materialSize: `${material.width}x${material.height}`,
    cropSize: `${snappedRect.width}x${snappedRect.height}`,
    subjectRect: {
      x: rect.x,
      y: rect.y,
      width: rect.width,
      height: rect.height,
      wraps: Boolean(rect.wraps),
    },
    autoExpandedRect: {
      x: Number(visualRect.x.toFixed(2)),
      y: Number(visualRect.y.toFixed(2)),
      width: Number(visualRect.width.toFixed(2)),
      height: Number(visualRect.height.toFixed(2)),
      wraps: visualRect.wraps,
      padding: visualRect.padding,
    },
    rect: {
      x: snappedRect.x,
      y: snappedRect.y,
      width: snappedRect.width,
      height: snappedRect.height,
      wraps: snappedRect.wraps,
    },
    blendMode: "scene-block",
    maskShape:
      outlines.length > 0 ? "reviewed_polygon_union" : "expanded_rectangle",
    outlineCount: outlines.length,
    featherPx,
    featherRatio: Number(
      (
        featherPx / Math.max(1, Math.min(snappedRect.width, snappedRect.height))
      ).toFixed(3),
    ),
    alphaCoverage: Number(
      (
        visiblePixels / Math.max(1, snappedRect.width * snappedRect.height)
      ).toFixed(4),
    ),
    sharpenAmount,
    serverCropped: true,
  };

  return {
    png: encodeRgbaPng(snappedRect.width, snappedRect.height, output),
    textureRect: {
      x: snappedRect.x,
      y: snappedRect.y,
      width: snappedRect.width,
      height: snappedRect.height,
      wraps: snappedRect.wraps,
    },
    imageSize: {
      width: snappedRect.width,
      height: snappedRect.height,
    },
    cropMeta,
  };
}


export type CharacterFragmentRemovalCandidate = {
  id: string;
  name: string;
  quality: "good" | "risky" | "bad";
  reason: string;
  rawRect: TextureRect;
  removalRect: TextureRect;
  rect: TextureRect;
  paddingPx: number;
  antiAliasPx: number;
};


export function splitTextureRectParts(rect: TextureRect, imageWidth: number) {
  if (!rect.wraps || rect.x + rect.width <= imageWidth) {
    return [{ x: rect.x, y: rect.y, width: rect.width, height: rect.height }];
  }
  return [
    { x: rect.x, y: rect.y, width: imageWidth - rect.x, height: rect.height },
    {
      x: 0,
      y: rect.y,
      width: rect.width - (imageWidth - rect.x),
      height: rect.height,
    },
  ].filter((part) => part.width > 0 && part.height > 0);
}


export async function createCharacterStateRectOverlayImage(
  sourceDataUrl: string,
  candidates: Array<{ id: string; rect: TextureRect }>,
  options: { prefix: string; expanded?: boolean },
) {
  const parsed = dataUrlToBuffer(sourceDataUrl);
  const decoded = parsed ? await decodeImageToRgba(parsed.buffer) : null;
  if (!decoded) return "";

  const rgba = Buffer.from(decoded.rgba);
  const rawColor = [255, 86, 116];
  const expandedColor = [74, 222, 128];
  const lineWidth = Math.max(3, Math.round(decoded.width * 0.002));
  const dashLength = Math.max(10, Math.round(decoded.width * 0.008));
  const gapLength = Math.max(7, Math.round(decoded.width * 0.006));
  const textScale = Math.max(4, Math.round(decoded.width * 0.003));

  candidates.forEach((candidate, index) => {
    const label = String.fromCharCode(65 + (index % 26));
    for (const part of splitTextureRectParts(candidate.rect, decoded.width)) {
      strokeRectRgba(
        rgba,
        decoded.width,
        decoded.height,
        part.x,
        part.y,
        part.width,
        part.height,
        rawColor,
        lineWidth,
      );
      fillRectRgba(
        rgba,
        decoded.width,
        decoded.height,
        part.x + lineWidth,
        part.y + lineWidth,
        textScale * 8,
        textScale * 9,
        [0, 0, 0],
        0.72,
      );
      drawSimpleText(
        rgba,
        decoded.width,
        decoded.height,
        label,
        part.x + lineWidth + textScale,
        part.y + lineWidth + textScale,
        rawColor,
        textScale,
      );
    }

    if (options.expanded) {
      const expanded = expandCharacterStateTextureRect(
        candidate.rect,
        decoded.width,
        decoded.height,
      );
      for (const part of splitTextureRectParts(expanded, decoded.width)) {
        strokeDashedRectRgba(
          rgba,
          decoded.width,
          decoded.height,
          part.x,
          part.y,
          part.width,
          part.height,
          expandedColor,
          lineWidth,
          dashLength,
          gapLength,
        );
      }
    }
  });

  return persistPngBuffer(
    encodeRgbaPng(decoded.width, decoded.height, rgba),
    options.prefix,
  );
}


export async function createCharacterStateContourOverlayImage(
  sourceDataUrl: string,
  contours: CharacterStateContour[],
  prefix: string,
) {
  const parsed = dataUrlToBuffer(sourceDataUrl);
  const decoded = parsed ? await decodeImageToRgba(parsed.buffer) : null;
  if (!decoded || contours.length === 0) return "";

  const rgba = Buffer.from(decoded.rgba);
  const colors = [
    [255, 214, 80],
    [80, 220, 255],
    [255, 110, 170],
    [130, 255, 150],
    [190, 130, 255],
    [255, 160, 90],
  ];
  const lineWidth = Math.max(3, Math.round(decoded.width * 0.002));
  const textScale = Math.max(4, Math.round(decoded.width * 0.003));

  contours.forEach((contour, index) => {
    const color = colors[index % colors.length];
    const outlines = contour.outlines?.length
      ? contour.outlines
      : [contour.outline];
    outlines.forEach((outline) => {
      for (let pointIndex = 0; pointIndex < outline.length; pointIndex += 1) {
        strokeLineRgba(
          rgba,
          decoded.width,
          decoded.height,
          outline[pointIndex],
          outline[(pointIndex + 1) % outline.length],
          color,
          lineWidth,
        );
      }
    });
    const label = String.fromCharCode(65 + (index % 26));
    fillRectRgba(
      rgba,
      decoded.width,
      decoded.height,
      contour.rect.x,
      contour.rect.y,
      textScale * 8,
      textScale * 9,
      [0, 0, 0],
      0.72,
    );
    drawSimpleText(
      rgba,
      decoded.width,
      decoded.height,
      label,
      contour.rect.x + textScale,
      contour.rect.y + textScale,
      color,
      textScale,
    );
  });

  return persistPngBuffer(
    encodeRgbaPng(decoded.width, decoded.height, rgba),
    prefix,
  );
}


export function buildPatchFragmentAuditPrompt(
  candidate: {
    characterName: string;
    entityKind?: string;
    entityName?: string;
    stateLabel: string;
    description?: string;
  },
  patchSize: { width: number; height: number },
) {
  const entityKind = normalizeInteractiveEntityKind(candidate.entityKind);
  const entityName = String(
    candidate.entityName || candidate.characterName || "互动对象",
  ).trim();
  return `
You are analyzing one cropped interactive-entity patch from an interactive panorama workflow.

This patch was made from a first-pass rectangle around one intended main subject.
The intended main subject is:
- Entity type: ${entityKind}
- Entity name: ${entityName}
- State/action: ${candidate.stateLabel}
- Description: ${candidate.description || ""}

Task:
Find only visible fragments that belong to a different non-main interactive subject accidentally included in this patch.

Important rules:
- Do not judge the whole source scene.
- Do not return a rectangle around the main subject.
- The main subject's complete contact shadow and cast shadow belong to the main subject. Never mark or remove them as stable background or as an intrusion.
- Do not mark stable background, furniture, doors, walls, floor, lighting, or scene objects unless they are clearly a different temporary interactive subject fragment.
- A shadow may be marked only when it is clearly attributable to a different temporary subject. If shadow ownership is ambiguous, return no removal rectangle rather than cutting a hole through the main subject's shadow.
- Do not mark items held, worn, touched, or directly manipulated by the main subject when they belong to this state.
- A non-main fragment can be tiny: hair, hat, sleeve, clothing edge, hand, foot, weapon, body edge, partial face, object edge, mechanism part, clue piece, threat effect, or any visible piece from another planned/temporary interactive subject.
- Return rectangles only around those non-main-subject fragments.
- Prefer no candidates over deleting the main subject by mistake.
- If there is no clear non-main-subject fragment, return an empty candidates array.

Return only valid JSON.
Coordinates are local to this patch image, origin top-left, image size ${patchSize.width}x${patchSize.height}.

Schema:
{
  "overallVerdict": "found_intrusion | no_intrusion | unclear",
  "notes": "short explanation",
  "candidates": [
    {
      "id": "short_id",
      "name": "what fragment belongs to another planned/temporary interactive subject",
      "rect": { "x": 0, "y": 0, "width": 10, "height": 10 },
      "quality": "good | risky | bad",
      "reason": "why this is not part of the main subject"
    }
  ]
}
`.trim();
}


export function expandFragmentRemovalRect(
  rect: TextureRect,
  imageSize: { width: number; height: number },
  paddingPx: number,
) {
  const x = Math.max(0, Math.floor(rect.x - paddingPx));
  const y = Math.max(0, Math.floor(rect.y - paddingPx));
  const right = Math.min(
    imageSize.width,
    Math.ceil(rect.x + rect.width + paddingPx),
  );
  const bottom = Math.min(
    imageSize.height,
    Math.ceil(rect.y + rect.height + paddingPx),
  );
  return {
    x,
    y,
    width: Math.max(1, right - x),
    height: Math.max(1, bottom - y),
    wraps: false,
  };
}


export function normalizePatchFragmentRemovalCandidates(
  raw: any,
  patchSize: { width: number; height: number },
): CharacterFragmentRemovalCandidate[] {
  const rawCandidates = Array.isArray(raw?.candidates)
    ? raw.candidates
    : Array.isArray(raw?.fragments)
      ? raw.fragments
      : [];
  const result: CharacterFragmentRemovalCandidate[] = [];
  const usedIds = new Set<string>();
  const patchArea = Math.max(1, patchSize.width * patchSize.height);

  for (const item of rawCandidates.slice(0, 8)) {
    const rect = item?.rect || {};
    const x = Math.floor(Number(rect.x));
    const y = Math.floor(Number(rect.y));
    const width = Math.ceil(Number(rect.width));
    const height = Math.ceil(Number(rect.height));
    if (
      !Number.isFinite(x) ||
      !Number.isFinite(y) ||
      !Number.isFinite(width) ||
      !Number.isFinite(height) ||
      width < 2 ||
      height < 2
    ) {
      continue;
    }
    const quality =
      item?.quality === "bad" ||
      item?.quality === "risky" ||
      item?.quality === "good"
        ? item.quality
        : "risky";
    if (quality === "bad") continue;

    const clampedX = Math.max(0, Math.min(patchSize.width - 1, x));
    const clampedY = Math.max(0, Math.min(patchSize.height - 1, y));
    const clampedWidth = Math.max(
      1,
      Math.min(patchSize.width - clampedX, width),
    );
    const clampedHeight = Math.max(
      1,
      Math.min(patchSize.height - clampedY, height),
    );
    const rawRect = {
      x: clampedX,
      y: clampedY,
      width: clampedWidth,
      height: clampedHeight,
      wraps: false,
    };
    const rawArea = clampedWidth * clampedHeight;
    if (rawArea / patchArea > 0.42) {
      continue;
    }

    const paddingPx = Math.max(
      6,
      Math.min(14, Math.round(Math.min(clampedWidth, clampedHeight) * 0.08)),
    );
    const removalRect = expandFragmentRemovalRect(
      rawRect,
      patchSize,
      paddingPx,
    );
    let id = String(item?.id || item?.name || `fragment_${result.length + 1}`)
      .trim()
      .replace(/[^a-zA-Z0-9_-]/g, "_")
      .slice(0, 40);
    if (!id) id = `fragment_${result.length + 1}`;
    while (usedIds.has(id)) id = `${id}_${usedIds.size + 1}`;
    usedIds.add(id);

    result.push({
      id,
      name: String(item?.name || id)
        .trim()
        .slice(0, 80),
      quality,
      reason: String(item?.reason || "")
        .trim()
        .slice(0, 240),
      rawRect,
      removalRect,
      rect: removalRect,
      paddingPx,
      antiAliasPx: 2,
    });
  }

  return result;
}


export function removeFragmentsFromCharacterPatch(
  patchPng: Buffer,
  fragments: CharacterFragmentRemovalCandidate[],
) {
  if (fragments.length === 0) return patchPng;
  const decoded = decodePngToRgba(patchPng);
  if (!decoded) return patchPng;
  const cleaned = Buffer.from(decoded.rgba);

  for (const fragment of fragments) {
    const left = Math.max(0, Math.floor(fragment.removalRect.x));
    const top = Math.max(0, Math.floor(fragment.removalRect.y));
    const right = Math.min(
      decoded.width,
      Math.ceil(fragment.removalRect.x + fragment.removalRect.width),
    );
    const bottom = Math.min(
      decoded.height,
      Math.ceil(fragment.removalRect.y + fragment.removalRect.height),
    );
    const antiAliasPx = Math.max(
      0,
      Math.min(2, Math.floor(fragment.antiAliasPx)),
    );

    for (let y = top; y < bottom; y += 1) {
      for (let x = left; x < right; x += 1) {
        const index = (y * decoded.width + x) * 4;
        const edgeDistance = Math.min(
          x - left,
          y - top,
          right - 1 - x,
          bottom - 1 - y,
        );
        const eraseStrength =
          antiAliasPx > 0 && edgeDistance < antiAliasPx
            ? Math.max(0.75, (edgeDistance + 1) / (antiAliasPx + 1))
            : 1;
        const nextAlpha = Math.round(cleaned[index + 3] * (1 - eraseStrength));
        if (nextAlpha <= 4) {
          cleaned[index] = 0;
          cleaned[index + 1] = 0;
          cleaned[index + 2] = 0;
          cleaned[index + 3] = 0;
        } else {
          cleaned[index + 3] = nextAlpha;
        }
      }
    }
  }

  return encodeRgbaPng(decoded.width, decoded.height, cleaned);
}


export async function createPatchFragmentOverlayImage(
  patchPng: Buffer,
  fragments: CharacterFragmentRemovalCandidate[],
  prefix: string,
) {
  const decoded = decodePngToRgba(patchPng);
  if (!decoded) return "";
  const rgba = Buffer.from(decoded.rgba);
  const lineWidth = Math.max(
    2,
    Math.round(Math.min(decoded.width, decoded.height) * 0.01),
  );
  const dashLength = Math.max(
    7,
    Math.round(Math.min(decoded.width, decoded.height) * 0.035),
  );
  const gapLength = Math.max(
    5,
    Math.round(Math.min(decoded.width, decoded.height) * 0.025),
  );

  for (const fragment of fragments) {
    strokeRectRgba(
      rgba,
      decoded.width,
      decoded.height,
      fragment.rawRect.x,
      fragment.rawRect.y,
      fragment.rawRect.width,
      fragment.rawRect.height,
      [255, 80, 80],
      lineWidth,
    );
    strokeDashedRectRgba(
      rgba,
      decoded.width,
      decoded.height,
      fragment.removalRect.x,
      fragment.removalRect.y,
      fragment.removalRect.width,
      fragment.removalRect.height,
      [250, 204, 21],
      lineWidth,
      dashLength,
      gapLength,
    );
  }

  return persistPngBuffer(
    encodeRgbaPng(decoded.width, decoded.height, rgba),
    prefix,
  );
}


export function pasteRgba(
  target: Buffer,
  targetWidth: number,
  targetHeight: number,
  source: { width: number; height: number; rgba: Buffer },
  offsetX: number,
  offsetY: number,
) {
  for (let y = 0; y < source.height; y += 1) {
    const targetY = offsetY + y;
    if (targetY < 0 || targetY >= targetHeight) continue;
    for (let x = 0; x < source.width; x += 1) {
      const targetX = offsetX + x;
      if (targetX < 0 || targetX >= targetWidth) continue;
      const sourceIndex = (y * source.width + x) * 4;
      const targetIndex = (targetY * targetWidth + targetX) * 4;
      const alpha = source.rgba[sourceIndex + 3] / 255;
      const inverse = 1 - alpha;
      target[targetIndex] = Math.round(
        target[targetIndex] * inverse + source.rgba[sourceIndex] * alpha,
      );
      target[targetIndex + 1] = Math.round(
        target[targetIndex + 1] * inverse +
          source.rgba[sourceIndex + 1] * alpha,
      );
      target[targetIndex + 2] = Math.round(
        target[targetIndex + 2] * inverse +
          source.rgba[sourceIndex + 2] * alpha,
      );
      target[targetIndex + 3] = 255;
    }
  }
}


export async function createPatchContactSheet(patchBuffers: Buffer[], prefix: string) {
  const decodedPatches = patchBuffers
    .map((buffer) => decodePngToRgba(buffer))
    .filter(
      (decoded): decoded is { width: number; height: number; rgba: Buffer } =>
        Boolean(decoded),
    );
  if (decodedPatches.length === 0) return "";
  const columns = Math.min(3, decodedPatches.length);
  const rows = Math.ceil(decodedPatches.length / columns);
  const padding = 18;
  const cellWidth = Math.max(...decodedPatches.map((patch) => patch.width));
  const cellHeight = Math.max(...decodedPatches.map((patch) => patch.height));
  const width = columns * cellWidth + (columns + 1) * padding;
  const height = rows * cellHeight + (rows + 1) * padding;
  const rgba = createBlankRgba(width, height);
  decodedPatches.forEach((patch, index) => {
    const column = index % columns;
    const row = Math.floor(index / columns);
    pasteRgba(
      rgba,
      width,
      height,
      patch,
      padding + column * (cellWidth + padding),
      padding + row * (cellHeight + padding),
    );
  });
  return persistPngBuffer(encodeRgbaPng(width, height, rgba), prefix);
}


export async function createCharacterPlacementGuideImage(
  baseImageDataUrl: string,
  candidates: any[],
) {
  return createSubtlePanoramaFootGuideImage(baseImageDataUrl, candidates, {
    persist: true,
  });
}


export function buildCharacterStatePlanPrompt(
  reqBody: any,
  baseSize: { width: number; height: number },
) {
  const {
    currentScene,
    sceneHistory = [],
    settings,
    scenarioTitle,
    scenarioDescription,
    scenarioPrompt,
    scenarioOpeningPrompt,
  } = reqBody;
  const transitionReference = getTransitionReferenceImage(reqBody);
  const directTransitionPackage = Boolean(
    transitionReference?.dataUrl && !reqBody.baseImageUrl,
  );
  const globalTextPrompt = compileGlobalPresets(settings, "text");
  const globalInteractionPrompt = compileGlobalPresets(settings, "interaction");
  const statusPanelPrompt = buildStatusPanelPrompt(reqBody);
  const scenarioStructurePrompt = buildScenarioStructurePrompt(reqBody);
  const characterProfilesPrompt = buildCharacterProfilesPrompt(
    reqBody,
    "character_package",
  );
  const characterArtGuidePrompt = buildCharacterArtGuidePrompt(reqBody);
  const textContextPackPrompt = buildTextContextPackPrompt(
    reqBody,
    "character_state_package",
    [
      "author_bible",
      "visual_bible",
      "runtime_ledger",
      "current_interaction",
      "recent_history",
      "image_evidence",
    ],
  );
  const compactHistory = Array.isArray(sceneHistory)
    ? sceneHistory.slice(-6).map((scene: any, index: number) => ({
        index: index + 1,
        title: scene.title,
        locationKey: scene.locationKey,
        narrativeText: String(scene.narrativeText || "").slice(0, 360),
        state: scene.state,
      }))
    : [];
  const sceneDesignBrief = buildLocationDesignBriefPrompt(currentScene);
  const targetCharacterId = String(reqBody?.targetCharacterId || "").trim();
  const targetCharacter = targetCharacterId
    ? reqBody?.worldCharacters?.[targetCharacterId] ||
      Object.values(reqBody?.worldCharacters || {}).find(
        (character: any) => character?.profileId === targetCharacterId,
      )
    : null;
  const dedicatedCharacterRule = targetCharacterId
    ? `Dedicated-character mode: all candidates must use characterId="${targetCharacterId}" (${String((targetCharacter as any)?.name || "target character").slice(0, 80)}). Do not add other named or generic characters.`
    : "";
  const currentSceneRoutineTarget = {
    locationId:
      String(
        currentScene?.state?.flags?.presetLocationId ||
          currentScene?.locationId ||
          "",
      ).trim() || undefined,
    sceneId: String(currentScene?.id || "").trim() || undefined,
    locationKey: String(currentScene?.locationKey || "").trim() || undefined,
    sceneName: String(currentScene?.title || "").trim() || undefined,
  };
  const requiredStates = Array.isArray(reqBody?.requiredCharacterStates)
    ? reqBody.requiredCharacterStates.slice(0, 8).map((candidate: any) => {
        const profile = findCharacterProfileForCandidate(reqBody, candidate);
        const worldCharacter = findWorldCharacterForCandidate(reqBody, candidate);
        const routineActivities = extractCharacterRoutineHintsForScene({
          profile,
          worldCharacter,
          ...currentSceneRoutineTarget,
        });
        return {
          id: candidate?.id,
          entityKind: candidate?.entityKind,
          entityName: candidate?.entityName || candidate?.characterName,
          characterId: candidate?.characterId,
          placementRect: candidate?.placementRect,
          ...(routineActivities.length ? { routineActivities } : {}),
        };
      })
    : [];
  const requiredActionProfiles = requiredStates
    .map((candidate: any) => {
      const profile = findCharacterProfileForCandidate(reqBody, candidate);
      const worldCharacter = findWorldCharacterForCandidate(reqBody, candidate);
      if (!profile && !worldCharacter) return null;
      const characterSetting = String(
        profile?.characterSetting || worldCharacter?.characterSetting || "",
      )
        .trim()
        .slice(0, 800);
      return {
        characterId: String(
          profile?.id || worldCharacter?.profileId || candidate?.characterId || "",
        ).trim(),
        name: String(
          profile?.name || worldCharacter?.name || candidate?.entityName || "",
        ).trim(),
        identity: String(profile?.identity || worldCharacter?.identity || "")
          .trim()
          .slice(0, 240),
        role: String(profile?.role || worldCharacter?.role || "")
          .trim()
          .slice(0, 240),
        description: String(
          profile?.description || worldCharacter?.description || "",
        )
          .trim()
          .slice(0, 360),
        ...(characterSetting ? { characterSetting } : {}),
        presenceRules: String(profile?.presenceRules || "")
          .trim()
          .slice(0, 360),
      };
    })
    .filter(Boolean);
  const sceneRoutineHints = (() => {
    if (requiredStates.length > 0) return [];
    const profilesList = Array.isArray(reqBody?.scenarioCharacterProfiles)
      ? reqBody.scenarioCharacterProfiles
      : [];
    const worldCharactersList = Array.isArray(reqBody?.worldCharacters)
      ? reqBody.worldCharacters
      : Object.values(reqBody?.worldCharacters || {});
    const seen = new Set<string>();
    const items: Array<{ characterId?: string; name: string; routineActivities: string[] }> = [];
    const pushCandidate = (profile: any, worldCharacter: any) => {
      const charId = String(
        profile?.id || worldCharacter?.profileId || worldCharacter?.id || "",
      ).trim();
      const charName = String(profile?.name || worldCharacter?.name || "").trim();
      if (!charName) return;
      if (
        targetCharacterId &&
        charId !== targetCharacterId &&
        worldCharacter?.id !== targetCharacterId
      ) {
        return;
      }
      const dedupeKey = (charId || charName).toLowerCase();
      if (seen.has(dedupeKey)) return;
      const routineActivities = extractCharacterRoutineHintsForScene({
        profile,
        worldCharacter,
        ...currentSceneRoutineTarget,
      });
      if (!routineActivities.length) return;
      seen.add(dedupeKey);
      items.push({
        ...(charId ? { characterId: charId } : {}),
        name: charName,
        routineActivities,
      });
    };
    for (const profile of profilesList) {
      const worldCharacter = findWorldCharacterForCandidate(reqBody, {
        characterId: profile?.id,
        characterName: profile?.name,
      });
      pushCandidate(profile, worldCharacter);
    }
    for (const worldCharacter of worldCharactersList as any[]) {
      const profile = findCharacterProfileForCandidate(reqBody, {
        characterId: worldCharacter?.profileId || worldCharacter?.id,
        characterName: worldCharacter?.name,
      });
      pushCandidate(profile, worldCharacter);
    }
    return items.slice(0, 8);
  })();
  const sceneRoutineHintBlock = sceneRoutineHints.length
    ? `当前场景已登记人物的作息/常驻事务（若安排这些人物入场，优先将其在此处的日常事务转化为自然定格动作）：\n${JSON.stringify(sceneRoutineHints)}`
    : "";
  const requiredStateRule = requiredStates.length
    ? [
        "固定人物名单：必须保留下面每个人物的 id、characterId 和姓名，不增加、删除或替换人物。",
        "本场有具体作息时以作息为准，旧贴片标签与占位描述都不是作息；只在没有具体事务时才按人物和环境设计动作。",
        "每个人只写一个最容易看懂的普通日常动作。默认让人物自然地待在环境中，可以只是经过、行走、停一下、等待或做简单手边动作；只有场景或人物身份确实需要时，才安排更具体的事务。",
        "动作要像被偶然截取的一瞬间，而不是为镜头安排的表演；不要为了证明‘有动作’给每个人编造任务，也不要同时招手、同时检查物品、并排站立或强行互动。",
        "三个人以上时主动做前景、中景、远景的空间分层，至少分出两种距离；不要让所有人物贴近镜头或处在同一条横线上。",
        "人物朝向和视线由各自正在做的动作自然决定；可以有人看向来客，但不要强行要求或禁止看向来客，也不要让所有人物朝向完全一致。",
        "只设计动作、姿态、表情和可见位置，不描述或改变人物的脸、发型、体型、服装、配色、饰品与装备。",
        buildPanoramaCharacterActionGuidelines({ mode: "single_scene" }),
        `固定候选：\n${JSON.stringify(requiredStates)}`,
        requiredActionProfiles.length
          ? `动作设计可用的人物资料：\n${JSON.stringify(requiredActionProfiles)}`
          : "",
      ]
        .filter(Boolean)
        .join("\n")
    : "";

  return `
你是一名人物状态编排师。请根据眼前的地点、世界风格和人物档案，安排哪些人物此刻在这里、各自在做什么，以及这些动作为什么适合这个地方。

把它想成一张场景母图里的“同一时刻”：人物应该像真的生活在这里，而不是把几张立绘排成展示板。每个人都要有清楚、互不遮挡、能在画面里一眼看懂的动作；普通家具和环境属于场景，不要为了凑人物候选把它们变成人物。

通用判断例子（只解释动作设计方法）：
- 正例：在厨房里，人物可以端着刚洗好的碗、在灶边查看火候，另一个人在门口听见动静回头；动作和地点有关，也能从画面看出来。
- 反例：给每个人写“站立、微笑、看向镜头”，只是把人物排成合照，没有说明他们在这个地方做什么。
- 正例：同一人物只有一个合适候选时，给他安排不同的场景动作，不为了凑数捏造陌生角色。
- 反例：把像素坐标、裁切框、内部 ID 或“之后要挂热点”写进人物的画面描述；这些只放在返回格式里交给程序。

${textContextPackPrompt}

Scenario:
Title: ${scenarioTitle || "Untitled scenario"}
Description: ${scenarioDescription || "No description."}
${scenarioStructurePrompt}
Core rules:
${scenarioPrompt || "Create an atmospheric Chinese interactive story and exploration scene."}
Opening seed:
${scenarioOpeningPrompt || "None."}
Global text presets:
${globalTextPrompt || "None."}
Global interaction rules:
${globalInteractionPrompt || "None."}

${statusPanelPrompt}

${characterProfilesPrompt}

${characterArtGuidePrompt}

Current scene:
${JSON.stringify({
  title: currentScene?.title,
  subtitle: currentScene?.subtitle,
  locationKey: currentScene?.locationKey,
  narrativeText: String(currentScene?.narrativeText || "").slice(0, 900),
  imagePrompt: String(currentScene?.imagePrompt || "").slice(0, 1200),
  explorationPlan: currentScene?.explorationPlan || null,
  state: currentScene?.state,
  objects: Array.isArray(currentScene?.objects)
    ? currentScene.objects.slice(0, 10).map((object: any) => ({
        name: object.name,
        description: String(object.description || "").slice(0, 180),
        state: object.state,
      }))
    : [],
})}

Recent scene history:
${JSON.stringify(compactHistory)}

${sceneDesignBrief}
${sceneRoutineHintBlock ? `\n${sceneRoutineHintBlock}\n` : ""}
Task:
- Image 1 is ${
    directTransitionPackage
      ? "the previous scene panorama with the player's selected entrance/transition area marked. Plan for the NEW scene described below, not for the previous scene."
      : "the current base scene image. Plan interactive entity visual states that could reasonably appear in the current scene."
  }
- ${dedicatedCharacterRule || "Use the current scene and dossiers to choose appropriate characters."}
- ${requiredStateRule || "Choose suitable characters from the current scene."}
- Every candidate must be a character, NPC, or character-like creature. Items, mechanisms, clues, threats, furniture, doors, and scenery are handled by their own workflows and must not appear here.
- Usually plan 3 character candidates.
- 只能使用当前世界已经登记的 named characters：候选必须能在 worldCharacters 或 scenarioCharacterProfiles 中按 characterId、profileId 或姓名匹配。禁止创造或补入任何临时、泛化、无名人物，包括“普通参拜者”“村民”“路人”“游客”“当地观察者”等。
- 如果当前地点不足三名合适的已登记人物，只返回实际合适的人物；可以为已有角色安排不同的自然动作，但绝不能用陌生 NPC 凑满数量。
- Prefer characters already implied by the card, scene, story, status panel, or recent history.
- Prefer dossier characters when their presenceRules and the current scene make them appropriate. Do not force a dossier character into an unrelated place.
- If a planned state uses a dossier character, set entityKind to "character" and return "characterId" exactly matching the dossier characterId. This is how the image model receives the correct reference images.
- For every planned candidate, include selectionReason in Chinese. Explain why this entity/state fits this scene using the creator's rules and the current scene.
- Also return rejectedProfiles for dossier characters you considered but decided not to show. Explain why they were not chosen. Do not include generic unnamed NPCs in rejectedProfiles.
- If no named character fits, return no candidate rather than inventing a generic character.
- If only one named/relevant character fits the current scene, give that character different scene-appropriate actions instead of inventing unrelated characters.
- If multiple named/relevant characters fit the current scene, distribute candidates across those characters when reasonable.
- A state is a reusable character visual patch candidate, such as a character performing an action.
- Each candidate should have one short, visible, ordinary action. They may simply be passing by, walking, pausing briefly, waiting, or doing a small nearby task; add a more specific task only when the scene or character clearly calls for it.
- stateLabel 和 visualDescription 都只表达同一个简短动作（可保留简短的当前可见环境依托，如在书架前、矮桌旁、告示牌边）。visualDescription 控制在 60 个汉字以内，不写动作原因、性格解释、剧情铺垫、完整可见要求、阴影要求或否定式镜头指令。
- ${buildPanoramaCharacterActionGuidelines({ mode: "single_scene" }).replace(/\n/g, "\n- ")}
- Treat the scene as an unstaged slice of ordinary life: most people should feel ordinary and unremarkable, while only a minority need a distinctive task. Do not invent a task for everyone or arrange simultaneous greeting, inspection, pointing, or photo-lineup behavior.
- For three or more characters, distribute them across foreground, middle distance, and background when the scene permits; at least two depth levels must be used, and they must not all stand close to the camera.
- Let each character's gaze and facing follow the action. A character may look toward the visitor when the action calls for it; do not force every character to look at the visitor, and do not force them to look away.
- These states are not necessarily player-clickable switches. The world logic may later choose which state is visible.
- Each visible candidate should also have an interaction context, because visible interactive entities usually need an interaction hotspot.
- Each visible candidate must have its own initialInteractionText: the first short content the player sees after opening that interaction hotspot.
- initialInteractionText should include the character's speech, action, or reaction.
- Make every candidate's initialInteractionText distinct. It should match the stateLabel and visualDescription instead of being generic.
- Do not force a shared facing direction. Keep each character readable, with orientation chosen by the action; facing the player is allowed when it makes sense.
- Treat each candidate as one clean crop subject, not a subject fused with a huge room redesign.
- Do not attach large installed objects to a character candidate.
- Small worn or handheld character props are allowed when they serve the character state.
- Plan 3 candidates if the scene supports it. Return fewer only when the current scene truly has fewer useful character states.
- You must assign a non-overlapping pixel rectangle placementRect for each candidate.
- Think in ordinary full-image pixel boxes. Do not use yaw/pitch, spherical directions, or panorama math.
- Pixel coordinate system: full image pixel coordinates, width=${baseSize.width}, height=${baseSize.height}. The top-left corner is x=0,y=0.
- Choose rectangles in visually plausible stage positions: open floor, side corridor, wall edge, doorway side, screen reflection area, or other safe visible image area.
- Keep rectangles separate. Do not let two rectangles touch or overlap in the flat image.
- Rectangles must be roomy enough for the complete visible character, clothing, held item and contact shadow.
- Prefer too much room over too little room. A crop that includes some nearby unchanged background is acceptable; a crop that cuts off hair, sleeves, feet, props, shadows, or action contact areas is not acceptable.
- Do not make rectangles absurdly huge or swallow unrelated large objects, but when uncertain, choose a larger rectangle that preserves the complete character/action.
- The image model will receive this plan as text. It may not see visible guide boxes, so placementRect is a composition suggestion, not a guaranteed mask.
- Entities and their local effects should stay near their assigned rectangle with comfortable margin. Do not include large installed props inside character rectangles.
  ${
    directTransitionPackage
      ? [
          "- This is a direct scene-entry package. Image 1 is the marked previous panorama used to generate the new scene's everything-present material source.",
          "- Use only the marked transition area as continuity evidence. Preserve its distinctive entrance geometry, materials, and local lighting in the new scene's visible arrival/backtrack structure. Plan for the new viewpoint, and do not carry over characters from the old viewpoint unless the new scene text requires them.",
          "- The planned candidates will later be cropped from one material panorama. Keep each candidate visibly distinct and separate.",
          transitionReference?.actionText
            ? `- Player transition action: ${transitionReference.actionText}`
            : "",
          transitionReference?.recognizedTarget
            ? `- Recognized transition target: ${transitionReference.recognizedTarget}`
            : "",
          transitionReference?.sourceSceneTitle
            ? `- Previous scene title: ${transitionReference.sourceSceneTitle}`
            : "",
        ]
          .filter(Boolean)
          .join("\n")
      : ""
  }

Return valid JSON only:
{
  "summary": "short Chinese summary of the package",
  "candidates": [
    {
      "id": "state_1",
      "entityKind": "character",
      "entityName": "player-facing entity name",
      "interactionMode": "dialogue | inspect | use",
      "characterId": "dossier characterId when using a character dossier; otherwise omit",
      "characterName": "legacy alias for entityName; for non-character candidates repeat entityName here",
      "stateLabel": "short state/action label",
      "visualDescription": "one short Chinese action sentence, no more than 30 Chinese characters; no rationale, staging explanation, camera prohibition, crop instruction, or appearance recap",
      "selectionReason": "Chinese reason: why this entity/state should appear in this scene",
      "profileMatchReason": "Chinese reason: which dossier rules or scene facts matched, if this is a dossier character",
       "preferredZone": "where in the scene this state can plausibly appear",
       "stageDepth": "foreground | middle | background",
       "gazeTarget": "road | own_action | scene_object | side | distance | visitor | other",
      "regionId": "A",
      "placementRect": { "x": 120, "y": 360, "width": 260, "height": 420, "wraps": false },
      "interactionContext": "what this entity is, knows, exposes, can do, is doing, and how the player can interact with this state",
      "initialInteractionText": "short first interaction content in Chinese: character speech/action or object inspection/use feedback, no unrelated scenery description",
      "initiallyActive": true
    }
  ],
  "rejectedProfiles": [
    {
      "characterId": "dossier characterId",
      "characterName": "dossier character name",
      "reason": "Chinese reason why this dossier character should not appear now"
    }
  ]
}
`.trim();
}


export function buildRequiredCharacterSceneActionPrompt(reqBody: any) {
  const requiredStates = Array.isArray(reqBody?.requiredCharacterStates)
    ? reqBody.requiredCharacterStates.slice(0, 8)
    : [];
  if (!requiredStates.length) {
    throw new Error("看图动作规划缺少固定人物名单。");
  }
  const characters = requiredStates.map((candidate: any, index: number) => {
    const profile = findCharacterProfileForCandidate(reqBody, candidate);
    const characterName = String(
      candidate?.characterName ||
        candidate?.entityName ||
        profile?.name ||
        "人物",
    )
      .trim()
      .slice(0, 30);
    return {
      plannedIndex: index + 1,
      id: String(candidate?.id || "").trim(),
      characterId: String(candidate?.characterId || profile?.id || "").trim(),
      characterName,
      identity: String(profile?.identity || "")
        .trim()
        .slice(0, 180),
      role: String(profile?.role || "")
        .trim()
        .slice(0, 180),
      description: String(profile?.description || "")
        .trim()
        .slice(0, 260),
    };
  });

  return `
图1是当前空场景。
根据图中实际可见的地形、建筑和物件，为固定人物名单中的每个人物选择一个合理的具体位置，并设计一个简单动作。

固定人物：
${JSON.stringify(characters, null, 2)}

要求：
- 不增加、删除、替换人物，原样返回每个人的 plannedIndex、id、characterId 和 characterName。
- 每个人只写一句“具体位置 + 简单动作”，不超过30个汉字。
- 位置必须是图1中实际可见、能够辨认的位置，不要只写“一旁”“附近”“边缘”或“这里”。
- 不发明图1中不存在的建筑、地形或物件，不设计复杂互动、连续动作、剧情或心理。
- 不描述人物外貌，不写坐标、裁切、图片生成或后续处理。

只返回合法 JSON：
{
  "summary": "一句话概括人物的位置和动作",
  "candidates": [
    {
      "plannedIndex": 1,
      "id": "原样返回固定 id",
      "entityKind": "character",
      "entityName": "原样返回固定 characterName",
      "characterId": "原样返回固定 characterId",
      "characterName": "原样返回固定 characterName",
      "stateLabel": "具体位置加简单动作",
      "visualDescription": "与 stateLabel 相同的一句完整短句",
      "preferredZone": "图1中实际可见的具体位置"
    }
  ]
}
`.trim();
}


export function characterStageDepthLabel(value: unknown, index: number) {
  const stageDepth = normalizeCharacterStageDepth(value, index);
  return stageDepth === "foreground"
    ? "前景"
    : stageDepth === "middle"
      ? "中景"
      : "远景";
}


export function characterGazeTargetLabel(value: unknown, index: number) {
  const gazeTarget = normalizeCharacterGazeTarget(value, index);
  return gazeTarget === "own_action"
    ? "手边动作"
    : gazeTarget === "scene_object"
      ? "附近场景物"
      : gazeTarget === "visitor"
        ? "来客"
        : gazeTarget === "road"
          ? "道路"
          : gazeTarget === "distance"
            ? "远处"
            : gazeTarget === "side"
              ? "侧方"
              : "合适的现场目标";
}


export function isGenericCreatorCharacterAction(candidate: any) {
  const stateLabel = String(candidate?.stateLabel || "")
    .replace(/\s+/g, "")
    .trim();
  const description = String(candidate?.visualDescription || "")
    .replace(/\s+/g, "")
    .trim();
  if (description.length < 6) return true;
  if (
    /^(短暂停留|处理日常|查看环境|观察环境|自然站立|站立|摆姿势)$/.test(
      stateLabel,
    )
  ) {
    return true;
  }
  if (
    /^(?:[^：:]{1,30}[：:]?)?(?:正在)?(?:短暂停留|处理(?:手边的)?日常(?:事务)?|查看(?:眼前的|周围的)?环境|观察四周)[。！？!?]?$/.test(
      description,
    )
  ) {
    return true;
  }
  return ["低头处理手边的日常事务。", "在当前空间里短暂停留。"].some(
    (placeholder) => description === placeholder.replace(/\s+/g, ""),
  );
}


export function mergeRequiredCharacterStatePlan(
  requiredPlan: ReturnType<typeof normalizeCharacterStatePlan>,
  rawPlan: any,
  baseSize: { width: number; height: number },
) {
  const planned = normalizeCharacterStatePlan(rawPlan, baseSize);
  const usedIndexes = new Set<number>();
  const candidates = requiredPlan.candidates.map((required: any) => {
    const requiredName = characterProfileMatchKey(
      required.characterName || required.entityName,
    );
    let plannedIndex = planned.candidates.findIndex(
      (candidate: any, index: number) =>
        !usedIndexes.has(index) && candidate.id === required.id,
    );
    if (plannedIndex < 0 && required.characterId) {
      plannedIndex = planned.candidates.findIndex(
        (candidate: any, index: number) =>
          !usedIndexes.has(index) &&
          candidate.characterId === required.characterId,
      );
    }
    if (plannedIndex < 0 && requiredName) {
      plannedIndex = planned.candidates.findIndex(
        (candidate: any, index: number) =>
          !usedIndexes.has(index) &&
          characterProfileMatchKey(
            candidate.characterName || candidate.entityName,
          ) === requiredName,
      );
    }
    if (plannedIndex < 0) {
      throw new Error(
        `人物“${required.characterName || required.entityName}”没有获得场景动作设计。`,
      );
    }
    usedIndexes.add(plannedIndex);
    const designed = planned.candidates[plannedIndex];
    if (isGenericCreatorCharacterAction(designed)) {
      throw new Error(
        `人物“${required.characterName || required.entityName}”仍然只有占位动作。`,
      );
    }
    return {
      ...required,
      stateLabel: designed.stateLabel,
      visualDescription: designed.visualDescription,
      preferredZone: designed.preferredZone,
      stageDepth: designed.stageDepth,
      gazeTarget: designed.gazeTarget,
      placementRect: designed.placementRect,
      worldRegion: designed.worldRegion,
      dialogueContext: designed.dialogueContext || required.dialogueContext,
      interactionContext:
        designed.interactionContext || required.interactionContext,
      initialInteractionText:
        designed.initialInteractionText || required.initialInteractionText,
    };
  });
  return {
    ...requiredPlan,
    summary: planned.summary || requiredPlan.summary,
    candidates: separateCharacterPlacementRects(
      balanceCharacterStateStaging(candidates),
      baseSize,
    ),
  };
}


export function buildImageModelCandidatePlan(candidates: any[]) {
  const visualCandidates = (Array.isArray(candidates) ? candidates : [])
    .slice(0, 8)
    .map((candidate: any, index: number) => {
      const name = String(
        candidate.entityName || candidate.characterName || "人物",
      ).trim();
      const action = compactCharacterStateActionForImagePrompt(
        candidate,
        index,
      );
      return `画出${name}${action.endsWith("。") ? action : `${action}。`}`;
    });

  return visualCandidates.length ? visualCandidates.join("\n") : "";
}


export function buildCharacterStateSeparationPrompt(
  candidates: any[],
  size: string,
  strictComposition = false,
) {
  const plannedCandidates = Array.isArray(candidates) ? candidates : [];
  const visibilityRule = strictComposition
    ? "把每个人物分散在画面内部的开阔位置。每个人都要完整留在画面内，不能贴住或跨出左右边缘；即使坐下或与场景物体互动，人物轮廓、手势和动作对象也要清楚可见，不能被大型前景物体遮住。"
    : "每个人都要完整留在画面内，不能贴住或跨出左右边缘；即使坐下或与场景物体互动，人物轮廓、手势和动作对象也要清楚可见，不能被大型前景物体遮住。";
  if (plannedCandidates.length <= 1) {
    return [
      "人物要清楚完成上面的具体动作，动作自然、幅度适中。",
      CHARACTER_STATE_NATURAL_STAGING_PROMPT,
      visibilityRule,
    ].join("\n");
  }
  return [
    "人物彼此不要遮挡，每个人都要清楚完成上面各自不同的具体动作，动作自然、幅度适中。",
    CHARACTER_STATE_NATURAL_STAGING_PROMPT,
    visibilityRule,
  ].join("\n");
}


export const sceneDirectorEventTypes = new Set([
  "first_enter_scene",
  "revisit_scene",
  "dialogue_major_event",
  "region_observe_important",
  "region_alter_world",
]);


export const sceneDirectorEntityRoles = new Set([
  "character",
  "item",
  "mechanism",
  "clue",
  "threat",
  "background",
]);


export const sceneDirectorEntityVisibilities = new Set([
  "visible",
  "narrative_only",
  "hidden_until_later",
]);


export const MAX_DIRECTOR_VISIBLE_ENTITIES = 3;

export const FALLBACK_DIRECTOR_VISIBLE_ENTITIES = 2;


// RULES G44 (owner 2026-11-09): the scene director is later work that runs once scene and
// characters are ready. Its first-enter narration is never played and creator flows ignore its
// visibility list, yet characters waited on it (32-376s). Off in the character step until rebuilt.
const SCENE_DIRECTOR_IN_CHARACTER_STEP = false;

export function getSceneDirectorEventType(
  reqBody: any,
  directTransitionPackage: boolean,
) {
  if (!SCENE_DIRECTOR_IN_CHARACTER_STEP) return "";
  const requested = String(reqBody?.directorEventType || "").trim();
  if (sceneDirectorEventTypes.has(requested)) return requested;
  return directTransitionPackage ? "first_enter_scene" : "";
}


export function normalizeDirectorTextArray(
  value: unknown,
  limit = 8,
  maxLength = 220,
) {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) =>
      String(item || "")
        .trim()
        .slice(0, maxLength),
    )
    .filter(Boolean)
    .slice(0, limit);
}


export function buildSceneDirectorPrompt(
  reqBody: any,
  statePlan: ReturnType<typeof normalizeCharacterStatePlan>,
  eventType: string,
) {
  const {
    currentScene,
    sceneHistory = [],
    settings,
    scenarioTitle,
    scenarioDescription,
    scenarioPrompt,
  } = reqBody;
  const globalTextPrompt = compileGlobalPresets(settings, "text");
  const statusPanelPrompt = buildStatusPanelPrompt(reqBody);
  const scenarioStructurePrompt = buildScenarioStructurePrompt(reqBody);
  const characterProfilesPrompt = buildCharacterProfilesPrompt(
    reqBody,
    "story",
  );
  const characterArtGuidePrompt = buildCharacterArtGuidePrompt(reqBody);
  const textContextPackPrompt = buildTextContextPackPrompt(
    reqBody,
    "scene_director",
    [
      "author_bible",
      "visual_bible",
      "runtime_ledger",
      "current_interaction",
      "recent_history",
    ],
  );
  const compactHistory = Array.isArray(sceneHistory)
    ? sceneHistory.slice(-6).map((scene: any, index: number) => ({
        index: index + 1,
        title: scene.title,
        locationKey: scene.locationKey,
        narrativeText: String(scene.narrativeText || "").slice(0, 360),
        state: scene.state,
      }))
    : [];
  const sceneDesignBrief = buildLocationDesignBriefPrompt(currentScene);
  const stageCandidates = statePlan.candidates.map((candidate) => ({
    stageCandidateId: candidate.id,
    entityKind: candidate.entityKind,
    entityName: candidate.entityName || candidate.characterName,
    interactionMode: candidate.interactionMode,
    characterId: candidate.characterId,
    characterName: candidate.characterName,
    stateLabel: candidate.stateLabel,
    visualDescription: candidate.visualDescription,
    interactionContext: candidate.interactionContext,
    initialInteractionText: candidate.initialInteractionText,
    initiallyActive: candidate.initiallyActive,
  }));

  return `
You are the scene director for an explorable story scene. Adapt to the scenario's genre and play style: romance, mystery, dungeon crawling, slice of life, horror, puzzle, tactical, surreal, or anything else the creator card defines.

This call is parallel to image generation. Do not decide what the panorama should draw. The upstream planner already decided the drawable candidate states below; your job is staging, visibility, narration, and interaction intent.

Event type: ${eventType}

${textContextPackPrompt}

Scenario:
Title: ${scenarioTitle || "Untitled scenario"}
Description: ${scenarioDescription || "No description."}
${scenarioStructurePrompt}
Core rules:
${scenarioPrompt || "Create an atmospheric Chinese interactive story and exploration scene."}
Global text presets:
${globalTextPrompt || "None."}

${statusPanelPrompt}

${characterProfilesPrompt}

${characterArtGuidePrompt}

Current scene:
${JSON.stringify({
  title: currentScene?.title,
  subtitle: currentScene?.subtitle,
  locationKey: currentScene?.locationKey,
  narrativeText: String(currentScene?.narrativeText || "").slice(0, 1200),
  state: currentScene?.state,
  objects: Array.isArray(currentScene?.objects)
    ? currentScene.objects.slice(0, 10).map((object: any) => ({
        name: object.name,
        description: String(object.description || "").slice(0, 180),
        state: object.state,
      }))
    : [],
})}

Recent scene history:
${JSON.stringify(compactHistory)}

${sceneDesignBrief}

Known world character locations and states:
${JSON.stringify(buildSceneDirectorWorldCharacters(reqBody))}

Stage planner candidates already available to the image model:
${JSON.stringify(stageCandidates)}

Director task:
- Arrange the FIRST ENTER scene performance only.
- Decide the opening beat/narration for entering this place. Match the creator card's style; do not assume a fixed visual-novel, romance, combat, or investigation mode.
- Decide which stage candidates should be immediately visible/interactable, only mentioned in narration, or hidden until later.
- Visible/interactable means the player should notice it now, not merely that it exists in the material image.
- Default visible/interactable count: 1 or 2. Use 0 for empty/suspense. Use 3 only when the scene clearly needs a group. Hide or narrate the rest.
- Use stageCandidateId exactly from the upstream planner when referring to a drawable candidate.
- Do not invent extra visible patched entities outside the upstream planner. If you need a clue, ambience, off-screen trace, future hook, mechanism hint, item, threat, or background event, mark it narrative_only and do not attach stageCandidateId.
- Interactive objects may be characters, items, mechanisms, clues, threats, background events, or anything else the creator card needs. Use the closest role value: character, item, mechanism, clue, threat, or background.
- Keep opening narration concise: 1 to 3 Chinese sentences.
- Keep each initialInteractionText short and specific to the entity's current state. Avoid generic greetings; items, mechanisms, clues, and threats should get concise observation or action hooks instead.
- Respect creator rules, character dossiers, known world character locations, and status flags. If a known character or entity should not be here, mark them hidden_until_later or narrative_only instead of forcing them visible.
- This director result will be bound to real patches/hotspots after patch generation. If a patch is missing, fallbackIfMissingPatch is used as a note/observation.

Return valid JSON only:
{
  "eventType": "first_enter_scene",
  "summary": "short Chinese summary of this entrance performance",
  "openingBeat": {
    "narration": "1-3 Chinese sentences shown as the first-entry performance",
    "tone": "short tone label",
    "camera": "optional camera/staging hint",
    "durationHint": "optional short pacing hint"
  },
  "entities": [
    {
      "entityId": "stable logical id",
      "displayName": "player-facing name",
      "role": "character | item | mechanism | clue | threat | background",
      "stageCandidateId": "state_1",
      "characterId": "dossier characterId if known",
      "visibility": "visible",
      "initialInteractionText": "first interaction text in Chinese",
      "interactionGoal": "what this interaction should accomplish",
      "fallbackIfMissingPatch": "short observation if no visual patch exists"
    }
  ],
  "worldNotes": ["durable world/scene fact for future LLM context"],
  "statusSuggestions": ["optional status change suggestion; do not invent fields"]
}
`.trim();
}


export function findDirectorStageCandidate(
  item: any,
  statePlan: ReturnType<typeof normalizeCharacterStatePlan>,
) {
  const candidates = Array.isArray(statePlan?.candidates)
    ? statePlan.candidates
    : [];
  const byId = new Map(
    candidates.map((candidate: any) => [
      normalizeCharacterStateMatchKey(candidate.id),
      candidate,
    ]),
  );
  const rawIds = [
    item?.stageCandidateId,
    item?.candidateId,
    item?.stateId,
    item?.characterStateId,
    item?.entityId,
  ];
  for (const rawId of rawIds) {
    const matched = byId.get(normalizeCharacterStateMatchKey(rawId));
    if (matched) return matched;
  }

  const characterIdKey = normalizeCharacterStateMatchKey(
    item?.characterId || item?.profileId,
  );
  const nameKey = normalizeCharacterStateMatchKey(
    item?.characterName || item?.displayName || item?.name,
  );
  const entityNameKey = normalizeCharacterStateMatchKey(
    item?.entityName || item?.objectName || item?.displayName || item?.name,
  );
  const stateKey = normalizeCharacterStateMatchKey(
    item?.stateLabel || item?.label || item?.action,
  );
  if (characterIdKey && stateKey) {
    const matched = candidates.find(
      (candidate: any) =>
        normalizeCharacterStateMatchKey(candidate.characterId) ===
          characterIdKey &&
        normalizeCharacterStateMatchKey(candidate.stateLabel) === stateKey,
    );
    if (matched) return matched;
  }
  if (nameKey && stateKey) {
    const matched = candidates.find(
      (candidate: any) =>
        normalizeCharacterStateMatchKey(candidate.characterName) === nameKey &&
        normalizeCharacterStateMatchKey(candidate.stateLabel) === stateKey,
    );
    if (matched) return matched;
  }
  if (entityNameKey && stateKey) {
    const matched = candidates.find(
      (candidate: any) =>
        normalizeCharacterStateMatchKey(
          candidate.entityName || candidate.characterName,
        ) === entityNameKey &&
        normalizeCharacterStateMatchKey(candidate.stateLabel) === stateKey,
    );
    if (matched) return matched;
  }
  if (characterIdKey) {
    const matched = candidates.find(
      (candidate: any) =>
        normalizeCharacterStateMatchKey(candidate.characterId) ===
        characterIdKey,
    );
    if (matched) return matched;
  }
  if (nameKey) {
    return candidates.find(
      (candidate: any) =>
        normalizeCharacterStateMatchKey(candidate.characterName) === nameKey ||
        normalizeCharacterStateMatchKey(candidate.entityName) === nameKey,
    );
  }
  if (entityNameKey) {
    return candidates.find(
      (candidate: any) =>
        normalizeCharacterStateMatchKey(
          candidate.entityName || candidate.characterName,
        ) === entityNameKey,
    );
  }
  return null;
}


export function createFallbackSceneDirectorPlan(
  reqBody: any,
  statePlan: ReturnType<typeof normalizeCharacterStatePlan>,
  eventType: string,
  reason?: unknown,
) {
  if (reason) {
    console.warn(
      "[scene-director:fallback]",
      reason instanceof Error ? reason.message : String(reason),
    );
  }
  const sceneTitle = String(reqBody.currentScene?.title || "当前场景")
    .trim()
    .slice(0, 40);
  return {
    id: makeId("scene_director"),
    eventType,
    createdAt: Date.now(),
    summary: `${sceneTitle}的基础入场导演安排`,
    entities: statePlan.candidates
      .slice(0, 8)
      .map((candidate: any, index: number) => ({
        entityId: `director_${candidate.id || index + 1}`,
        displayName: candidate.entityName || candidate.characterName,
        role: candidate.entityKind || "character",
        stageCandidateId: candidate.id,
        characterId: candidate.characterId,
        visibility:
          index < FALLBACK_DIRECTOR_VISIBLE_ENTITIES
            ? "visible"
            : "hidden_until_later",
        initialInteractionText: candidate.initialInteractionText,
        interactionGoal: candidate.interactionContext,
        fallbackIfMissingPatch:
          candidate.interactionContext ||
          `${candidate.entityName || candidate.characterName}暂时只能通过观察线索被感知。`,
      })),
    worldNotes: [],
    statusSuggestions: [],
  };
}


export function limitDirectorVisibleEntities(
  entities: any[],
  maxVisible = MAX_DIRECTOR_VISIBLE_ENTITIES,
) {
  let visibleCount = 0;
  return entities.map((entity) => {
    if (entity?.visibility !== "visible") return entity;
    visibleCount += 1;
    if (visibleCount <= maxVisible) return entity;
    return {
      ...entity,
      visibility: "hidden_until_later",
      fallbackIfMissingPatch:
        entity.fallbackIfMissingPatch ||
        `${entity.displayName || "这个互动对象"}暂时没有进入玩家当前注意范围。`,
    };
  });
}


export function normalizeSceneDirectorPlan(
  raw: any,
  statePlan: ReturnType<typeof normalizeCharacterStatePlan>,
  eventType: string,
) {
  const source =
    raw?.directorPlan && typeof raw.directorPlan === "object"
      ? raw.directorPlan
      : raw;
  const rawEntities = Array.isArray(source?.entities)
    ? source.entities
    : Array.isArray(source?.directions)
      ? source.directions
      : [];
  const usedIds = new Set<string>();
  const entities = limitDirectorVisibleEntities(
    rawEntities
      .slice(0, 12)
      .map((item: any, index: number) => {
        const stageCandidate = findDirectorStageCandidate(item, statePlan);
        const role = sceneDirectorEntityRoles.has(String(item?.role))
          ? String(item.role)
          : stageCandidate
            ? stageCandidate.entityKind || "character"
            : "background";
        const visibility = sceneDirectorEntityVisibilities.has(
          String(item?.visibility),
        )
          ? String(item.visibility)
          : stageCandidate
            ? "visible"
            : "narrative_only";
        const displayName = String(
          item?.displayName ||
            item?.entityName ||
            item?.characterName ||
            item?.name ||
            stageCandidate?.entityName ||
            stageCandidate?.characterName ||
            `导演实体 ${index + 1}`,
        )
          .trim()
          .slice(0, 40);
        if (!displayName) return null;
        let entityId = String(
          item?.entityId ||
            item?.id ||
            stageCandidate?.id ||
            `director_entity_${index + 1}`,
        )
          .trim()
          .replace(/[^a-zA-Z0-9_\-\u4e00-\u9fa5]+/g, "_")
          .slice(0, 56);
        if (!entityId) entityId = `director_entity_${index + 1}`;
        while (usedIds.has(entityId))
          entityId = `${entityId}_${usedIds.size + 1}`;
        usedIds.add(entityId);
        return {
          entityId,
          displayName,
          role,
          stageCandidateId:
            stageCandidate?.id ||
            String(item?.stageCandidateId || "")
              .trim()
              .slice(0, 56) ||
            undefined,
          characterId:
            (role === "character"
              ? String(item?.characterId || stageCandidate?.characterId || "")
                  .trim()
                  .slice(0, 48)
              : "") || undefined,
          visibility,
          initialInteractionText: String(
            item?.initialInteractionText || item?.firstLine || "",
          )
            .trim()
            .slice(0, 420),
          interactionGoal: String(
            item?.interactionGoal ||
              item?.goal ||
              item?.interactionContext ||
              "",
          )
            .trim()
            .slice(0, 320),
          fallbackIfMissingPatch: String(
            item?.fallbackIfMissingPatch || item?.fallback || "",
          )
            .trim()
            .slice(0, 260),
        };
      })
      .filter(Boolean),
  );

  if (entities.length === 0) {
    return createFallbackSceneDirectorPlan(
      { currentScene: {} },
      statePlan,
      eventType,
    );
  }

  const openingSource =
    source?.openingBeat && typeof source.openingBeat === "object"
      ? source.openingBeat
      : {};
  const openingNarration = String(
    openingSource?.narration ||
      source?.openingNarration ||
      source?.narration ||
      "",
  )
    .trim()
    .slice(0, 520);

  return {
    id: makeId("scene_director"),
    eventType,
    createdAt: Date.now(),
    summary: String(source?.summary || "第一次进入场景导演安排")
      .trim()
      .slice(0, 180),
    openingBeat: openingNarration
      ? {
          narration: openingNarration,
          tone: String(openingSource?.tone || source?.tone || "")
            .trim()
            .slice(0, 80),
          camera: String(openingSource?.camera || source?.camera || "")
            .trim()
            .slice(0, 120),
          durationHint: String(
            openingSource?.durationHint || source?.durationHint || "",
          )
            .trim()
            .slice(0, 80),
        }
      : undefined,
    entities,
    worldNotes: normalizeDirectorTextArray(source?.worldNotes),
    statusSuggestions: normalizeDirectorTextArray(source?.statusSuggestions),
  };
}


export function createFallbackCharacterStatePlan(
  reqBody: any,
  reason: unknown,
  baseSize: { width: number; height: number },
) {
  const sceneTitle = String(
    reqBody.currentScene?.title || reqBody.scenarioTitle || "当前场景",
  )
    .trim()
    .slice(0, 40);
  const reasonText =
    reason instanceof Error
      ? reason.message
      : String(reason || "unknown planning failure");
  console.warn("[character-package:plan:fallback]", reasonText);

  const explorationPlan = reqBody.currentScene?.explorationPlan || {};
  const focusEntries = Array.isArray(explorationPlan?.inSceneInteractionFocus)
    ? explorationPlan.inSceneInteractionFocus
        .map((entry: unknown) => String(entry || "").trim())
        .filter(Boolean)
        .slice(0, 12)
    : [];
  const locationDesignBrief = String(explorationPlan?.locationDesignBrief || "")
    .trim()
    .slice(0, 600);
  const sceneEvidence = [
    sceneTitle,
    String(reqBody.currentScene?.subtitle || ""),
    String(reqBody.currentScene?.narrativeText || ""),
    locationDesignBrief,
    ...focusEntries,
  ]
    .filter(Boolean)
    .join("\n");
  const targetCharacterId = String(reqBody?.targetCharacterId || "").trim();
  const getNameAliases = (name: string) => {
    const cleanName = String(name || "").trim();
    const aliases = [cleanName];
    if (cleanName.length >= 3)
      aliases.push(cleanName.slice(-2), cleanName.slice(-3));
    return [...new Set(aliases.filter((alias) => alias.length >= 2))];
  };
  const characterEntries = Object.entries(reqBody?.worldCharacters || {})
    .map(([characterId, rawCharacter]: [string, any]) => {
      const character =
        rawCharacter && typeof rawCharacter === "object" ? rawCharacter : {};
      const name = String(
        character.name || character.displayName || character.title || "",
      )
        .trim()
        .slice(0, 30);
      if (!name) return null;
      const aliases = getNameAliases(name);
      const presence = String(
        character.presence || character.currentPresence || "",
      )
        .trim()
        .toLowerCase();
      const id = String(character.id || character.profileId || characterId)
        .trim()
        .slice(0, 48);
      const focusMatch = focusEntries.some((entry: string) =>
        aliases.some((alias) => entry.includes(alias)),
      );
      const sceneMatch = aliases.some((alias) => sceneEvidence.includes(alias));
      let score = 0;
      if (id === targetCharacterId || characterId === targetCharacterId)
        score += 1000;
      if (focusMatch) score += 180;
      if (
        presence === "present" ||
        presence === "active" ||
        presence === "nearby"
      )
        score += 120;
      if (sceneMatch) score += 60;
      if (character.importance === "key" || character.promoted === true)
        score += 20;
      if (["absent", "left", "away", "dead"].includes(presence)) score -= 500;
      return {
        characterId: id || characterId,
        character,
        name,
        aliases,
        presence,
        score,
        focusMatch,
      };
    })
    .filter(Boolean)
    .filter((entry: any) => entry.score > 0)
    .sort((a: any, b: any) => b.score - a.score)
    .slice(0, explorationPlan?.interactionDensity === "heavy" ? 4 : 3);

  const briefClauses = locationDesignBrief
    .split(/[；;，,。.!！?？\n]+/)
    .map((clause: string) => clause.trim())
    .filter(Boolean);
  const fallbackStageDepths = ["foreground", "middle", "background"];
  const fallbackGazeTargets = ["手边的动作", "道路前方", "侧方或远处"];
  const candidates = characterEntries.map((entry: any, index: number) => {
    const matchedClause = briefClauses.find((clause: string) =>
      entry.aliases.some((alias: string) => clause.includes(alias)),
    );
    const matchedAlias = matchedClause
      ? entry.aliases.find((alias: string) => matchedClause.includes(alias))
      : "";
    const plannedAction =
      matchedClause && matchedAlias
        ? matchedClause
            .replace(matchedAlias, "")
            .replace(/^[：:，,、\s]+/, "")
            .trim()
        : "";
    const currentAction = String(
      entry.character.currentAction ||
        entry.character.activity ||
        entry.character.stateLabel ||
        plannedAction,
    )
      .trim()
      .slice(0, 28);
    const stateLabel = currentAction || "处理手边事务";
    const stageDepth = fallbackStageDepths[index % fallbackStageDepths.length];
    const gazeTarget = fallbackGazeTargets[index % fallbackGazeTargets.length];
    const role = String(
      entry.character.role ||
        entry.character.occupation ||
        entry.character.identity ||
        "场景中的人物",
    )
      .trim()
      .slice(0, 80);
    const interactionContext = `${entry.name}是${role}，此刻正在${stateLabel}。玩家可以靠近交谈，并从对方当前的行动和反应继续互动。`;
    const openings = [
      `你靠近时，${entry.name}从${stateLabel}中抬起头：“有事吗？我正好也想听听你来这里的打算。”`,
      `${entry.name}暂时停下${stateLabel}，朝你看了一眼：“你也对这里的事情感兴趣？”`,
      `${entry.name}注意到你的脚步声，一边继续${stateLabel}一边说道：“既然来了，就别只站在门口。”`,
      `${entry.name}把注意力从${stateLabel}上移开：“你来得正好，我这里有件事想确认。”`,
    ];
    return {
      id: `fallback_${
        String(entry.characterId || index + 1)
          .replace(/[^a-zA-Z0-9_-]/g, "_")
          .slice(0, 28) || index + 1
      }`,
      entityKind: "character",
      entityName: entry.name,
      interactionMode: "dialogue",
      characterId: entry.characterId,
      characterName: entry.name,
      stateLabel,
      visualDescription: `${stateLabel}。`,
      selectionReason: entry.focusMatch
        ? `场景互动重点明确提到${entry.name}。`
        : `${entry.name}当前被记录为在场，并与当前场景描述相符。`,
      profileMatchReason: `使用 worldCharacters 中 characterId=${entry.characterId} 的既有人物档案。`,
      preferredZone: "场景内与当前行动相符、全身或完整动作清晰可见的空位",
      stageDepth,
      gazeTarget: index === 0 ? "own_action" : index === 1 ? "road" : "side",
      regionId: String.fromCharCode(65 + index),
      placementRect: createFallbackPlacementRect(
        index,
        characterEntries.length,
        baseSize,
      ),
      dialogueContext: interactionContext,
      interactionContext,
      initialInteractionText: openings[index % openings.length],
      initiallyActive: true,
    };
  });

  if (candidates.length > 0) {
    return {
      summary: `${sceneTitle}的既有在场人物状态候选（规划模型暂时不可用）`,
      candidates,
    };
  }

  throw new Error(
    `当前场景没有可用的已登记人物，且人物状态规划失败：${reasonText}`,
  );
}


export function constrainCharacterStatePlanToKnownCharacters(
  reqBody: any,
  plan: ReturnType<typeof normalizeCharacterStatePlan>,
) {
  const candidates = plan.candidates.flatMap((candidate: any) => {
    const profile = findCharacterProfileForCandidate(reqBody, candidate);
    const worldCharacter = findWorldCharacterForCandidate(reqBody, candidate);
    if (!profile && !worldCharacter) return [];
    const characterName = String(
      profile?.name ||
        worldCharacter?.name ||
        candidate.characterName ||
        candidate.entityName ||
        "",
    )
      .trim()
      .slice(0, 30);
    const characterId = String(
      profile?.id ||
        worldCharacter?.profileId ||
        worldCharacter?.id ||
        candidate.characterId ||
        "",
    )
      .trim()
      .slice(0, 48);
    if (!characterName || !characterId) return [];
    return [
      {
        ...candidate,
        entityKind: "character",
        entityName: characterName,
        characterName,
        characterId,
      },
    ];
  });
  if (candidates.length === 0) {
    throw new Error("人物状态规划没有返回当前世界已登记的人物。");
  }
  return { ...plan, candidates };
}


export const PANORAMA_CLEANLINESS_PROMPT =
  "保持图片干净，避免脏污、噪点、重影、伪影和过度锐化。";


export const PANORAMA_LARGE_SHAPE_PROMPT = "前景、中景和远景清楚，空间结构自然。";


export function buildConciseCharacterStateImagePrompt(
  sceneTitle: string,
  candidates: any[] = [],
  references: Array<{ characterName?: string }> = [],
  options: {
    placementGuide?: boolean;
    contextualSceneBehaviorOnly?: boolean;
  } = {},
) {
  return buildPanoramaCharacterSynthesisPrompt({
    sceneTitle,
    candidates,
    references,
    placementGuide: options.placementGuide,
    contextualSceneBehaviorOnly: options.contextualSceneBehaviorOnly,
  });
}


export function buildCharacterStateImagePromptWriterPrompt(
  reqBody: any,
  _size: string,
  plan: ReturnType<typeof normalizeCharacterStatePlan>,
  references: ReturnType<typeof collectCharacterReferenceImagesForPlan>,
) {
  const currentScene = reqBody?.currentScene || {};
  const characters = (plan.candidates || []).map(
    (candidate: any, index: number) => ({
      characterName: String(
        candidate.characterName || candidate.entityName || "人物",
      ).trim(),
      action: String(
        candidate.visualDescription || candidate.stateLabel || "",
      ).trim(),
      stageDepth: normalizeCharacterStageDepth(candidate.stageDepth, index),
      gazeTarget: normalizeCharacterGazeTarget(candidate.gazeTarget, index),
    }),
  );
  const imageInputs = [
    {
      imageIndex: 1,
      role: "当前空场景",
      sceneTitle: String(
        currentScene.title || currentScene.locationKey || "当前场景",
      ).trim(),
    },
    ...references.map((reference, index) => ({
      imageIndex: index + 2,
      role: "人物参考图",
      characterName: reference.characterName,
    })),
  ];
  return `
你是“场景人物合成图片提示词整理员”。你写出的 imagePrompt 会直接交给图片编辑模型。

请根据输入图片和人物动作资料，整理出一段简洁、可以直接生图的中文提示词。

只遵守下面六条，并严格按照顺序写：
1. 第一行原样写：${CHARACTER_STATE_BACKGROUND_EDIT_TASK_PROMPT}
2. 第二行原样写：${CHARACTER_STATE_BACKGROUND_LOCK_PROMPT}
3. 再说明图1是当前空场景，后面的图片分别是哪位人物的人物参考图。
4. 每个人物只写一个简短、自然、可见的动作，不重新描述人物的脸、发型、体型、服装、配色、饰品或装备。每个人只描述一个定格瞬间，不写“随后、然后、听见后”等先后顺序或连续分镜。人物朝向由动作自然决定，可以看向来客，也可以看向正在做的事情；不要强行统一朝向。不要列举图1里的具体建筑、地面、家具或物品，也不要把人物动作涉及的物品写成必须保持原位的背景。
5. 不要写故事、用途、原因、坐标、裁切、贴片、遮罩或后续步骤。
6. 最后一行原样写：${CHARACTER_STATE_FINAL_BACKGROUND_LOCK_PROMPT}

输出要简短：固定首尾要求、图片身份说明各占必要的一行；每个人物只占一行动作描述，不要自行增加场景清单或解释。

参考案例只用于学习写法，不要复制其中的厨房、人物或物品：
${CHARACTER_STATE_BACKGROUND_EDIT_TASK_PROMPT}
${CHARACTER_STATE_BACKGROUND_LOCK_PROMPT}
图1是当前空厨房场景。图2是人物甲的人物参考图。图3是人物乙的人物参考图。人物外观分别按照图2和图3。
人物甲在灶台旁掀开锅盖查看火候，脸稍微偏向一侧。人物乙在水槽旁把刚洗好的碗放上沥水架，身体转向人物甲。两个人物都完整出现在画面中，动作自然、彼此不遮挡。保持图1原有的完整画面、视点、比例和尺寸。
${CHARACTER_STATE_FINAL_BACKGROUND_LOCK_PROMPT}

真实输入：
${JSON.stringify({ imageInputs, characters })}

只返回合法 JSON：
{
  "imagePrompt": "可以直接交给图片模型的完整中文提示词"
}
`.trim();
}


export function normalizeCharacterStateImagePrompt(raw: any) {
  const imagePrompt = String(raw?.imagePrompt || raw?.prompt || "")
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, 3200);
  if (!imagePrompt) throw new Error("人物母图提示词整理没有返回 imagePrompt。");
  if (imagePrompt.length > 1800) {
    throw new Error("人物母图提示词过长，改用简短程序模板。");
  }
  if (
    /(?:遮罩|贴片|坐标|后续处理|随后|然后|接着|听见[^，。！？!?]{0,40}后)/.test(
      imagePrompt,
    )
  ) {
    throw new Error(
      "人物母图提示词混入了处理步骤或连续分镜，改用简短程序模板。",
    );
  }
  if (!imagePrompt.includes("图1"))
    throw new Error("人物母图提示词没有说明图1空场景。");
  if (!imagePrompt.startsWith(CHARACTER_STATE_BACKGROUND_EDIT_TASK_PROMPT)) {
    throw new Error("人物母图提示词没有把图1唯一画布要求放在最前面。");
  }
  if (!imagePrompt.includes(CHARACTER_STATE_BACKGROUND_LOCK_PROMPT)) {
    throw new Error("人物母图提示词没有锁定图1场景。");
  }
  if (!imagePrompt.endsWith(CHARACTER_STATE_FINAL_BACKGROUND_LOCK_PROMPT)) {
    throw new Error("人物母图提示词没有在末尾再次锁定图1场景。");
  }
  return imagePrompt;
}


export function buildReverseFullStatePrompt(
  reqBody: any,
  size: string,
  plan?: ReturnType<typeof normalizeCharacterStatePlan>,
) {
  const plannedCandidates = Array.isArray(plan?.candidates)
    ? plan.candidates
    : [];
  const characterReferences = Array.isArray(reqBody.__characterReferenceImages)
    ? reqBody.__characterReferenceImages
    : collectCharacterReferenceImagesForPlan(reqBody, plan);
  // Existing-scene packages should use the short, explicit contract: image 1 is
  // the only canvas; later images identify the characters; the model only adds
  // the requested frozen actions.
  return buildConciseCharacterStateImagePrompt(
    String(reqBody.currentScene?.title || "当前场景"),
    plannedCandidates,
    characterReferences,
    {
      placementGuide: Boolean(reqBody.__characterPlacementGuideImage),
      contextualSceneBehaviorOnly:
        reqBody?.__contextualSceneBehaviorOnly === true,
    },
  );
}


export async function planCharacterStateImagePrompt(
  reqBody: any,
  size: string,
  plan: ReturnType<typeof normalizeCharacterStatePlan>,
  references: ReturnType<typeof collectCharacterReferenceImagesForPlan>,
) {
  try {
    const raw = await callCharacterTextJsonWithImages({
      settings: reqBody?.settings,
      prompt: buildCharacterStateImagePromptWriterPrompt(
        reqBody,
        size,
        plan,
        references,
      ),
      images: [],
      promptId: "character-package-image-prompt-writer",
      label: "character package image prompt writer",
      timeoutMs: 120000,
      customAttemptLimit: 1,
      providerRetries: 0,
    });
    return normalizeCharacterStateImagePrompt(raw);
  } catch (error) {
    console.warn("[character-package:image-prompt-writer:fallback]", {
      message: error instanceof Error ? error.message : String(error),
      sceneId: reqBody?.currentScene?.id,
    });
    return buildReverseFullStatePrompt(
      { ...reqBody, __characterReferenceImages: references },
      size,
      plan,
    );
  }
}


export function buildTransitionFullStatePrompt(
  reqBody: any,
  size: string,
  plan: ReturnType<typeof normalizeCharacterStatePlan>,
  transitionReference: ReturnType<typeof getTransitionReferenceImage>,
  options: {
    visualReferenceInput?: boolean;
    sceneCompositionBrief?: string;
  } = {},
) {
  const currentImagePrompt = String(
    reqBody.currentScene?.imagePrompt || "",
  ).trim();
  const currentScene = reqBody.currentScene || {};
  const plannedCandidates = Array.isArray(plan?.candidates)
    ? plan.candidates
    : [];
  const visualCandidatePlan = buildImageModelCandidatePlan(plannedCandidates);
  const characterReferencePrompt = buildCharacterReferencePromptSection(
    Array.isArray(reqBody?.__characterReferenceImages)
      ? reqBody.__characterReferenceImages
      : [],
  );
  const separationPrompt = buildCharacterStateSeparationPrompt(
    plannedCandidates,
    size,
    reqBody?.__characterCompositionRetry === true,
  );
  const sceneDesignBrief = buildLocationDesignBriefPrompt(currentScene);
  const visualReferenceInput = options.visualReferenceInput === true;
  const sceneCompositionBrief = String(
    options.sceneCompositionBrief || "",
  ).trim();
  return [
    visualReferenceInput
      ? "画出穿过参考图中框选入口后看到的新场景，去掉框线，并保留入口背面的结构作为来路。"
      : "画一张新的第一人称 360 全景图。",
    currentImagePrompt || sceneCompositionBrief || sceneDesignBrief,
    characterReferencePrompt,
    CHARACTER_STATE_SCALE_AND_PERSPECTIVE_PROMPT,
    CHARACTER_STATE_NATURAL_STAGING_PROMPT,
    visualCandidatePlan,
    separationPrompt,
    "保持场景样式和光线不变，人物外观参照人物设计图。",
  ]
    .filter(Boolean)
    .join("\n");
}


export function buildReverseCleanBackgroundPrompt(
  size: string,
  plan?: ReturnType<typeof normalizeCharacterStatePlan>,
  preservePrompt = "",
) {
  const names = Array.from(
    new Set(
      (plan?.candidates || [])
        .map((candidate: any) =>
          String(candidate.entityName || candidate.characterName || "").trim(),
        )
        .filter(Boolean),
    ),
  );
  return [
    names.length
      ? `移除这些临时互动对象及其影子和随身物：${names.join("、")}。补全被遮住的背景。`
      : "移除图中的临时互动对象并补全被遮住的背景。",
    String(preservePrompt || "").trim(),
    "其他画面保持不变。",
    `输出一张 ${size} 的完整场景图。`,
  ]
    .filter(Boolean)
    .join("\n");
}


export function buildReverseCharacterCropAuditPrompt(
  baseSize: { width: number; height: number },
  plan?: ReturnType<typeof normalizeCharacterStatePlan>,
  observations: CharacterStateSearchWindow[] = [],
) {
  const plannedCandidates = Array.isArray(plan?.candidates)
    ? plan.candidates
    : [];
  const plannedStatesForDetection = plannedCandidates.map(
    (candidate, index) => ({
      plannedIndex: index + 1,
      id: candidate.id,
      entityKind: candidate.entityKind,
      entityName: candidate.entityName || candidate.characterName,
      stateLabel: candidate.stateLabel,
      visualDescription: candidate.visualDescription,
    }),
  );
  const usesLocalObservations = observations.length > 0;
  return `
You are helping an AI panorama interaction system create reusable interactive-entity state patches.

${
  usesLocalObservations
    ? `The server mechanically made ${observations.length} overlapping panorama observation images that together cover one complete ${baseSize.width}x${baseSize.height} all-states 360-degree panorama. The same state may appear in more than one Image N because the windows overlap. These are enlarged views of one source panorama, not different scenes.`
    : 'Image 1 is an "all planned interactive states present" material-source scene. It intentionally contains multiple possible interactive states at once.'
}

Task:
This is the FIRST rectangular detection pass.
Find rectangular crop regions that should become reusable INTERACTIVE ENTITY patches.

Return only valid JSON.
Rules:
- For each planned state, inspect every supplied Image N and choose the one where that character is most complete, clearest, and farthest from a left/right crop edge. Return that chosen imageIndex. Do not assume action order or position from the planned-state list.
- Overlap means the same visible state can appear in two observation images. Return it only once, using the single best imageIndex. Do not confuse repeated views of the same source pixels with additional character states.
- Return each rectangle as box2d=[yMin,xMin,yMax,xMax] in normalized 0-1000 coordinates relative to the chosen Image imageIndex. The origin is the top-left of that observation; 0 is the top/left edge and 1000 is the bottom/right edge. Do not return full-panorama or source-image pixel coordinates.
- Determine all four box2d edges from the actual visible outermost pixels of the complete subject.
- Identify only visible planned interactive entity states: characters, items, mechanisms, clues, or threats.
- Return exactly one candidate for each planned character that is visibly present. Use its 1-based plannedIndex as the primary identity key and copy its id when possible. The server will restore all other metadata; do not repeat dialogue or interaction fields.
- The generated pose may differ slightly from the planned action. If the planned character is visibly present, still return its actual visible rectangle and mark quality risky with a short action-mismatch reason instead of omitting it.
- A seated character, a character touching the source panorama's top or bottom edge, or a character crossing the 360-degree left/right seam is still visibly present. Box all of the character pixels that actually exist in the supplied observation. Do not omit the character because unseen off-image body parts cannot be included.
- Omit a planned character only when no visible pixels of that character exist in any supplied image, or when the character cannot be distinguished from another subject at all.
- Do not add unplanned subjects, background details, furniture, doors, windows, decorations, or scenery changes as candidates.
- Do not identify the stable arrival/backtrack route as a candidate.
- For a character, include the complete visible body, clothing, held item, action-contact area and attached contact shadow. For a non-character, include the complete item, mechanism, clue or threat, including readable markings, active parts and attached contact shadow.
- Do not chase long, faint, or ambiguous cast shadows across empty floor.
- Before returning each rectangle, verify that the complete intended subject remains inside it with a modest safety margin.
- The rectangle center must land on the intended subject, not empty room, wall, floor, unrelated furniture, or a different state.
- This first pass must use ordinary rectangles only. Do not imitate a polygon mask and do not solve nearby-character overlap by cutting through the main subject.
- The main subject is the interactive entity state itself. The rectangle should be the smallest practical scene block that contains the complete visible state plus a modest safety margin. It should not be a large composition box around the room.
- Prefer a slightly wider complete rectangle over a tight rectangle. Never cut through hair, sleeves, skirts, feet, props, shadows, or action contact areas.
- Do not avoid complex actions. The goal is to preserve meaningful interactive actions, not only easy standalone poses.
- Keep the rectangle practical: include the action contact area, but avoid unrelated stable room areas far beyond what the action needs.
- If two interactive states are close together, still return one candidate per main subject when they can be visually separated.
- If a rectangle unavoidably includes part of another subject, keep the main subject complete, set containsOtherCharacter to true, set otherCharacterRisk, and explain the side/body/object part in reason. Do not shrink the box in a way that damages the main subject.
- Another state's body, clothing, prop, contact area, or clearly attributable contact shadow counts as other-character intrusion. Do not treat broad room lighting or faint floor shading as a character state.
- If a rectangle would need to contain two complete subjects or a large inseparable mixed action, mark it risky or bad instead of pretending it is a clean single-subject patch.
- Prefer one candidate per planned interactive entity state. Give at most 8 candidates.
- Mark quality "good" only when the complete target and its local contact shadow are inside the rectangle, no other temporary state is inside it, and the crop is likely usable as a visual patch.

Planned states:
${plannedStatesForDetection.length ? JSON.stringify(plannedStatesForDetection, null, 2) : "[]"}

Schema:
{
  "overallVerdict": "usable | partially_usable | not_usable",
  "notes": "short explanation",
  "candidates": [
    {
      "plannedIndex": 1,
      "id": "short_id",
      "imageIndex": 1,
      "box2d": [100, 100, 900, 900],
      "quality": "good | risky | bad",
      "containsOtherCharacter": false,
      "otherCharacterRisk": "none | edge_fragment | clear_overlap | merged_subject",
      "reason": "which visible action was matched and why this box is complete"
    }
  ]
}
`.trim();
}


export function buildReverseCharacterCropReviewPrompt(
  initialAudit: any,
  baseSize: { width: number; height: number },
  plan?: ReturnType<typeof normalizeCharacterStatePlan>,
) {
  const plannedCandidates = Array.isArray(plan?.candidates)
    ? plan.candidates
    : [];
  return `
You are the SECOND rectangular crop reviewer for reusable interactive-entity state patches.

Image 1 is the original full panorama containing all planned interactive states.
Image 2 is a copy of Image 1 with the first-pass rectangles drawn in solid pink and labelled A, B, C...; dashed green rectangles, when present, are only the later mechanical safety expansion.
Image 3 may also be supplied as the matching clean background with those temporary character states removed.

The first rectangular detector returned:
${JSON.stringify(initialAudit, null, 2)}

Task:
Review every first-pass rectangle against the actual pixels and return corrected full-image rectangles.
This is still a rectangle review, not polygon tracing or subject regeneration.

Return only valid JSON.
Rules:
- Coordinates use the full ${baseSize.width}x${baseSize.height} panorama, origin at top-left.
- Use Image 2 to verify that the first rectangle contains the complete intended subject and its attached shadow.
- Do not copy placementRect values merely because they look plausible. Return rectangles around the subjects actually visible in Image 1.
- Return one candidate for every visibly present planned interactive state below. Reuse each exact planned id.
- For characters, preserve the complete visible body, clothing and held items. For non-characters, preserve the complete item, mechanism, clue or threat, including readable or active parts.
- Keep a correct first-pass rectangle unchanged. Only adjust it when it cuts the target, misses a required action-contact area, includes another temporary character, or contains excessive unrelated room area.
- Prefer a slightly larger complete rectangle over a tight incomplete one. Never solve overlap by cutting through the intended character.
- Include the narrow attached contact shadow and any directly manipulated small support needed by the state. Avoid unrelated distant architecture and floor.
- If Image 3 is supplied, use the full-versus-clean difference only as supporting evidence. Small reconstruction differences are not character parts.
- Do not add unplanned subjects, doors, furniture, or scenery as separate candidates.
- quality may be good only when the full intended entity state is visibly contained and no other temporary subject is included.
- Give at most 8 candidates.

Planned states:
${plannedCandidates.length ? JSON.stringify(plannedCandidates, null, 2) : "[]"}

Schema:
{
  "overallVerdict": "usable | partially_usable | not_usable",
  "notes": "short explanation of corrections",
  "candidates": [
    {
      "id": "exact planned id",
      "entityKind": "character | item | mechanism | clue | threat",
      "entityName": "player-facing entity name",
      "interactionMode": "dialogue | inspect | use",
      "characterName": "legacy alias for entityName",
      "stateLabel": "short state/action label",
      "description": "what is visible in this state",
      "interactionContext": "how the player can interact with this state",
      "initialInteractionText": "short first interaction content in Chinese",
      "box2d": [100, 100, 900, 900],
      "quality": "good | risky | bad",
      "reason": "why the reviewed crop is complete or still risky",
      "initiallyActive": true
    }
  ]
}
`.trim();
}


export async function prepareCreatorRegionActionSceneImage(
  imageUrl: string,
  label: string,
) {
  const dataUrl = await resolveImageInputToDataUrl(imageUrl);
  const parsed = dataUrlToBuffer(dataUrl);
  if (!parsed) throw new Error(`${label}缺少可读取的空场景图。`);
  const metadata = await sharp(parsed.buffer).metadata();
  const sourceWidth = metadata.width || 0;
  const sourceHeight = metadata.height || 0;
  if (!sourceWidth || !sourceHeight) throw new Error(`${label}无法读取图片尺寸。`);
  const width = Math.min(1536, sourceWidth);
  const height = Math.max(1, Math.round((sourceHeight / sourceWidth) * width));
  const buffer = await sharp(parsed.buffer)
    .resize(width, height, { fit: "fill" })
    .jpeg({ quality: 82, chromaSubsampling: "4:4:4" })
    .toBuffer();
  return `data:image/jpeg;base64,${buffer.toString("base64")}`;
}


export async function planCreatorRegionCharacterActions(reqBody: any) {
  const regionId = String(reqBody?.region?.id || "").trim();
  const regionName = String(reqBody?.region?.name || "未命名区域").trim();
  const rawScenes = Array.isArray(reqBody?.scenes) ? reqBody.scenes : [];
  if (!regionId || !rawScenes.length) throw new Error("区域人物规划缺少区域或场景。");
  const edit = reqBody?.edit;
  if (edit !== undefined && (!edit || typeof edit.message !== "string" || !edit.message.trim()
    || edit.message.length > 4000 || typeof edit.instruction !== "string" || !edit.instruction.trim()
    || edit.instruction.length > 2400 || !Array.isArray(edit.locationIds) || !edit.locationIds.length
    || edit.locationIds.length > 12 || new Set(edit.locationIds).size !== edit.locationIds.length
    || edit.locationIds.some((id: unknown) => typeof id !== "string" || !id.trim())
    || rawScenes.length !== edit.locationIds.length
    || rawScenes.some((scene: any) => !edit.locationIds.includes(scene?.locationId)))) {
    throw new Error("动作修改必须指定1至12个准确场景及原话；范围不一致，未调用模型。");
  }
  const rawProfiles = Array.isArray(reqBody?.scenarioCharacterProfiles)
    ? reqBody.scenarioCharacterProfiles
    : [];
  const rawRoster = Array.isArray(reqBody?.characterRoster)
    ? reqBody.characterRoster
    : [];
  const rawWorldCharactersList = Array.isArray(reqBody?.worldCharacters)
    ? reqBody.worldCharacters
    : Object.values(reqBody?.worldCharacters || {});
  const findRawProfile = (characterId?: string, characterName?: string) =>
    rawProfiles.find(
      (item: any) =>
        (characterId && String(item?.id || "").trim() === characterId) ||
        (characterName && String(item?.name || "").trim() === characterName),
    ) || null;
  const findRawRosterEntry = (characterId?: string, characterName?: string) =>
    rawRoster.find(
      (item: any) =>
        (characterId && String(item?.id || "").trim() === characterId) ||
        (characterName && String(item?.name || "").trim() === characterName),
    ) || null;
  const findRawWorldCharacter = (characterId?: string, characterName?: string) =>
    (rawWorldCharactersList as any[]).find(
      (item: any) =>
        (characterId &&
          (String(item?.id || "").trim() === characterId ||
            String(item?.profileId || "").trim() === characterId)) ||
        (characterName && String(item?.name || "").trim() === characterName),
    ) || null;

  const scenes: CreatorRegionCharacterActionScene[] = rawScenes.map(
    (scene: any, index: number) => {
      const locationId = String(scene?.locationId || "").trim();
      const sceneId = String(scene?.sceneId || "").trim() || undefined;
      const locationKey = String(scene?.locationKey || "").trim() || undefined;
      const name = String(scene?.name || `场景${index + 1}`).trim();
      const requiredCharacterStates = Array.isArray(scene?.requiredCharacterStates)
        ? scene.requiredCharacterStates.map((state: any) => {
            const characterId = String(state?.characterId || "").trim() || undefined;
            const characterName = String(
              state?.characterName || state?.entityName || "",
            ).trim();
            const profile = findRawProfile(characterId, characterName);
            const rosterEntry = findRawRosterEntry(characterId, characterName);
            const fixedActivity = edit ? undefined : creatorRoutineAction(locationId, profile, rosterEntry);
            const routineActivities = fixedActivity ? [] : extractCharacterRoutineHintsForScene({
              profile,
              rosterEntry,
              worldCharacter: findRawWorldCharacter(characterId, characterName),
              locationId,
              sceneId,
              locationKey,
              sceneName: name,
            });
            return {
              id: String(state?.id || "").trim(),
              characterId,
              characterName,
              ...(fixedActivity ? { fixedActivity } : {}),
              ...(routineActivities.length ? { routineActivities } : {}),
              ...(edit ? {
                stateLabel: String(state?.stateLabel || "").slice(0, 120),
                visualDescription: String(state?.visualDescription || "").slice(0, 240),
                preferredZone: String(state?.preferredZone || "").slice(0, 80),
                placementPoint2d: Array.isArray(state?.placementPoint2d) && state.placementPoint2d.length === 2
                  && state.placementPoint2d.every((n: unknown) => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 1000)
                  ? state.placementPoint2d as [number, number] : undefined,
              } : {}),
            };
          })
        : [];
      if (
        !locationId ||
        !requiredCharacterStates.length ||
        requiredCharacterStates.some((state) => !state.id || !state.characterName)
      ) {
        throw new Error(`${name}缺少第四步固定人物名单。`);
      }
      return {
        locationId,
        ...(sceneId ? { sceneId } : {}),
        ...(locationKey ? { locationKey } : {}),
        name,
        imageIndex: index + 1,
        requiredCharacterStates,
      };
    },
  );
  if (new Set(scenes.map(scene => scene.locationId)).size !== scenes.length) {
    throw new Error("区域人物规划包含重复场景，未调用模型。");
  }
  if (edit?.targetCharacterId !== undefined && (typeof edit.targetCharacterId !== "string"
    || !edit.targetCharacterId || scenes.some(scene =>
      !scene.requiredCharacterStates.some(state => state.characterId === edit.targetCharacterId)
      || scene.requiredCharacterStates.some(state => state.characterId !== edit.targetCharacterId
        && (!state.stateLabel || !state.visualDescription || !state.placementPoint2d))))) {
    throw new Error("指定人物不属于目标场景，或其他人物缺少可保留的旧动作，未调用模型。");
  }
  const requiredCharacterIds = new Set(
    scenes.flatMap((scene) =>
      scene.requiredCharacterStates.map((state) => state.characterId).filter(Boolean),
    ),
  );
  const requiredCharacterNames = new Set(
    scenes.flatMap((scene) =>
      scene.requiredCharacterStates.map((state) => state.characterName),
    ),
  );
  const profiles: CreatorRegionCharacterActionProfile[] = rawProfiles
    .filter(
      (profile: any) =>
        requiredCharacterIds.has(String(profile?.id || "").trim()) ||
        requiredCharacterNames.has(String(profile?.name || "").trim()),
    )
    .map((profile: any) => {
      const characterSetting = String(profile?.characterSetting || "")
        .trim()
        .slice(0, 800);
      return {
        id: String(profile?.id || "").trim(),
        name: String(profile?.name || "").trim(),
        identity: String(profile?.identity || "").trim().slice(0, 240),
        role: String(profile?.role || "").trim().slice(0, 240),
        description: String(profile?.description || "").trim().slice(0, 360),
        ...(characterSetting ? { characterSetting } : {}),
        personality: String(profile?.personality || "").trim().slice(0, 240),
        presenceRules: String(profile?.presenceRules || "").trim().slice(0, 300),
      };
    });
  const images = await Promise.all(
    rawScenes.map(async (scene: any, index: number) => ({
      label: `图${index + 1}：${scenes[index].name}空场景`,
      url: await prepareCreatorRegionActionSceneImage(
        String(scene?.baseImageUrl || ""),
        scenes[index].name,
      ),
    })),
  );
  if (edit) {
    // At most one current result per target; unrelated artwork never enters this request.
    for (const [index, scene] of rawScenes.entries()) {
      if (!scene.currentMaterialImageUrl) continue;
      const url = await prepareCreatorRegionActionSceneImage(String(scene.currentMaterialImageUrl), scenes[index].name);
      scenes[index].currentMaterialImageIndex = images.length + 1;
      images.push({ label: `图${images.length + 1}：${scenes[index].name}旧人物母图（待修改对照）`, url });
    }
  }
  const prompt = buildCreatorRegionCharacterActionPrompt({
    regionId,
    regionName,
    scenes,
    profiles,
    classifySceneBehavior: reqBody?.classifySceneBehavior === true,
    edit: edit ? { message: edit.message.trim(), instruction: edit.instruction.trim(),
      targetCharacterId: edit.targetCharacterId,
      conversation: creatorWorldEditConversationContext({ creatorSession: edit.creatorSession }),
    } : undefined,
  });
  const startedAt = perfNowMs();
  const rawPlan = await callCharacterTextJsonWithImages({
    settings: reqBody?.settings,
    prompt,
    images,
    promptId: "creator-region-character-action-plan",
    label: `creator region character action plan: ${regionName}`,
    timeoutMs: 240000,
    customAttemptLimit: 1,
    providerRetries: 0,
  });
  const actionsByLocationId = normalizeCreatorRegionCharacterActionPlan({
    parsed: rawPlan,
    scenes,
    targetCharacterId: edit?.targetCharacterId,
  });
  const sceneBehavior = reqBody?.classifySceneBehavior === true
    ? normalizeCreatorRegionSceneBehavior({ parsed: rawPlan, scenes })
    : undefined;
  logPerf("creator-region-character-action-plan", startedAt, {
    regionId,
    regionName,
    scenes: scenes.length,
    characters: scenes.reduce(
      (total, scene) => total + scene.requiredCharacterStates.length,
      0,
    ),
  });
  return { regionId, regionName, actionsByLocationId, sceneBehavior };
}


export function normalizeCharacterStateMatchKey(value: unknown) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "");
}


export function findPlannedCharacterStateCandidate(
  item: any,
  plan: any,
  characterName?: string,
  stateLabel?: string,
) {
  const plannedCandidates = Array.isArray(plan?.candidates)
    ? plan.candidates
    : [];
  if (plannedCandidates.length === 0) return null;

  const rawId = normalizeCharacterStateMatchKey(item?.id);
  if (rawId) {
    const byId = plannedCandidates.find(
      (candidate: any) =>
        normalizeCharacterStateMatchKey(candidate?.id) === rawId,
    );
    if (byId) return byId;
  }

  const nameKey = normalizeCharacterStateMatchKey(
    characterName ||
      item?.entityName ||
      item?.characterName ||
      item?.displayName ||
      item?.name,
  );
  const stateKey = normalizeCharacterStateMatchKey(
    stateLabel || item?.stateLabel || item?.label || item?.action,
  );
  if (nameKey && stateKey) {
    const byNameAndState = plannedCandidates.find(
      (candidate: any) =>
        (normalizeCharacterStateMatchKey(
          candidate?.entityName || candidate?.characterName,
        ) === nameKey ||
          normalizeCharacterStateMatchKey(candidate?.characterName) ===
            nameKey) &&
        normalizeCharacterStateMatchKey(candidate?.stateLabel) === stateKey,
    );
    if (byNameAndState) return byNameAndState;
  }

  return null;
}


export function normalizeReverseCharacterStateCandidates(
  raw: any,
  baseSize: { width: number; height: number },
  plan?: any,
  options: {
    allowPixelRect?: boolean;
    searchWindows?: CharacterStateSearchWindow[];
  } = {},
) {
  const rawCandidates = Array.isArray(raw?.candidates)
    ? raw.candidates
    : Array.isArray(raw?.states)
      ? raw.states
      : [];
  const usedIds = new Set<string>();
  const result = [];

  for (const item of rawCandidates.slice(0, 12)) {
    const plannedCandidates = Array.isArray(plan?.candidates)
      ? plan.candidates
      : [];
    const plannedIndex = Math.floor(
      Number(item?.plannedIndex ?? item?.planned_index),
    );
    const plannedByIndex =
      Number.isFinite(plannedIndex) &&
      plannedIndex >= 1 &&
      plannedIndex <= plannedCandidates.length
        ? plannedCandidates[plannedIndex - 1]
        : null;
    const searchWindows = Array.isArray(options.searchWindows)
      ? options.searchWindows
      : [];
    const itemIdKey = normalizeCharacterStateMatchKey(item?.id);
    const imageIndex = Math.floor(Number(item?.imageIndex));
    const searchWindow = searchWindows.find(
      (window) =>
        (itemIdKey &&
          normalizeCharacterStateMatchKey(window.id) === itemIdKey) ||
        (Number.isFinite(imageIndex) && window.imageIndex === imageIndex),
    );
    if (searchWindows.length > 0 && !searchWindow) continue;
    const normalizedBox = Array.isArray(item?.box2d)
      ? item.box2d
      : Array.isArray(item?.box_2d)
        ? item.box_2d
        : null;
    const rect = options.allowPixelRect
      ? item?.rect || item?.cropRect || {}
      : {};
    const normalizedEdges =
      normalizedBox?.length === 4
        ? normalizedBox.map((value: unknown) => Number(value))
        : null;
    const usesNormalizedBox = Boolean(
      normalizedEdges?.every(
        (value: number) =>
          Number.isFinite(value) && value >= 0 && value <= 1000,
      ),
    );
    const normalizedYMin = usesNormalizedBox
      ? Math.min(normalizedEdges![0], normalizedEdges![2])
      : 0;
    const normalizedXMin = usesNormalizedBox
      ? Math.min(normalizedEdges![1], normalizedEdges![3])
      : 0;
    const normalizedYMax = usesNormalizedBox
      ? Math.max(normalizedEdges![0], normalizedEdges![2])
      : 0;
    const normalizedXMax = usesNormalizedBox
      ? Math.max(normalizedEdges![1], normalizedEdges![3])
      : 0;
    const coordinateWidth = searchWindow?.rect.width || baseSize.width;
    const coordinateHeight = searchWindow?.rect.height || baseSize.height;
    const localX = usesNormalizedBox
      ? Math.floor((normalizedXMin / 1000) * coordinateWidth)
      : Math.floor(Number(rect.x));
    const localY = usesNormalizedBox
      ? Math.floor((normalizedYMin / 1000) * coordinateHeight)
      : Math.floor(Number(rect.y));
    const x = usesNormalizedBox
      ? searchWindow
        ? (searchWindow.rect.x + localX) % baseSize.width
        : localX
      : localX;
    const y = usesNormalizedBox ? (searchWindow?.rect.y || 0) + localY : localY;
    const width = usesNormalizedBox
      ? Math.ceil(((normalizedXMax - normalizedXMin) / 1000) * coordinateWidth)
      : Math.ceil(Number(rect.width));
    const height = usesNormalizedBox
      ? Math.ceil(((normalizedYMax - normalizedYMin) / 1000) * coordinateHeight)
      : Math.ceil(Number(rect.height));
    if (
      !Number.isFinite(x) ||
      !Number.isFinite(y) ||
      !Number.isFinite(width) ||
      !Number.isFinite(height) ||
      width < 24 ||
      height < 24
    ) {
      continue;
    }
    const quality =
      item?.quality === "bad" ||
      item?.quality === "risky" ||
      item?.quality === "good"
        ? item.quality
        : "risky";
    if (quality === "bad") continue;

    const rawEntityKind = item?.entityKind || item?.kind || item?.role;
    const entityKind = normalizeInteractiveEntityKind(rawEntityKind);
    const rawName = String(item?.name || "").trim();
    const rawEntityName = getInteractiveEntityName(item);
    const rawCharacterName = String(item?.characterName || "")
      .trim()
      .slice(0, 30);
    const rawStateLabel = String(
      item?.stateLabel || item?.label || item?.action || rawName || "",
    )
      .trim()
      .slice(0, 28);
    const planned =
      plannedByIndex ||
      findPlannedCharacterStateCandidate(
        item,
        plan,
        rawEntityName || rawCharacterName || rawName,
        rawStateLabel,
      );
    const resolvedEntityKind = rawEntityKind
      ? entityKind
      : normalizeInteractiveEntityKind(planned?.entityKind || entityKind);
    if (resolvedEntityKind !== "character") continue;
    const resolvedEntityName = String(
      planned?.entityName ||
        planned?.characterName ||
        rawEntityName ||
        rawCharacterName ||
        rawName ||
        "互动对象",
    )
      .trim()
      .slice(0, 30);
    const characterName = String(
      planned?.characterName ||
        resolvedEntityName ||
        rawCharacterName ||
        "互动对象",
    )
      .trim()
      .slice(0, 30);
    const stateLabel = String(
      planned?.stateLabel || rawStateLabel || "当前状态",
    )
      .trim()
      .slice(0, 28);
    if (!characterName || !stateLabel) continue;

    let clampedX = Math.max(0, Math.min(baseSize.width - 1, x));
    const clampedY = Math.max(0, Math.min(baseSize.height - 1, y));
    let mappedWraps = Boolean(
      searchWindow && clampedX + width > baseSize.width,
    );
    let clampedWidth = Math.max(
      1,
      Math.min(mappedWraps ? baseSize.width : baseSize.width - clampedX, width),
    );
    if (mappedWraps || Boolean(rect.wraps)) {
      const rightWidth = Math.max(0, baseSize.width - clampedX);
      const leftWidth = Math.max(0, clampedWidth - rightWidth);
      const tinyTailLimit = Math.max(96, Math.round(clampedWidth * 0.1));
      if (leftWidth > 0 && leftWidth <= tinyTailLimit) {
        clampedWidth = rightWidth;
        mappedWraps = false;
      } else if (
        rightWidth > 0 &&
        rightWidth <= tinyTailLimit &&
        leftWidth > 0
      ) {
        clampedX = 0;
        clampedWidth = leftWidth;
        mappedWraps = false;
      }
    }
    const clampedHeight = Math.max(
      1,
      Math.min(baseSize.height - clampedY, height),
    );
    const detectedRect: TextureRect = {
      x: clampedX,
      y: clampedY,
      width: clampedWidth,
      height: clampedHeight,
      wraps:
        mappedWraps ||
        (Boolean(rect.wraps) && clampedX + clampedWidth > baseSize.width),
    };
    // A detector can label a lower-body-only box as good. Use the planned scene scale only as a
    // non-destructive lower bound: keep the detected bottom and recover missing space above it.
    const plannedHeight = Number(planned?.placementRect?.height);
    const suspiciousHeightThreshold = Math.round(plannedHeight * 0.8);
    const shouldProtectCharacterCompleteness =
      resolvedEntityKind === "character" &&
      Number.isFinite(plannedHeight) &&
      plannedHeight >= 24 &&
      detectedRect.height < suspiciousHeightThreshold;
    const guardedTargetHeight = shouldProtectCharacterCompleteness
      ? Math.min(
          baseSize.height,
          Math.max(detectedRect.height, Math.round(plannedHeight * 0.95)),
        )
      : detectedRect.height;
    const detectedBottom = Math.min(
      baseSize.height,
      detectedRect.y + detectedRect.height,
    );
    const guardedY = shouldProtectCharacterCompleteness
      ? Math.max(0, detectedBottom - guardedTargetHeight)
      : detectedRect.y;
    const guardedRect: TextureRect = shouldProtectCharacterCompleteness
      ? {
          ...detectedRect,
          y: guardedY,
          height: detectedBottom - guardedY,
        }
      : detectedRect;
    let id = String(planned?.id || item?.id || `${characterName}_${stateLabel}`)
      .trim()
      .replace(/[^a-zA-Z0-9_\-\u4e00-\u9fa5]/g, "_")
      .slice(0, 80);
    if (!id) id = `state_${result.length + 1}`;
    while (usedIds.has(id)) id = `${id}_${usedIds.size + 1}`;
    usedIds.add(id);

    result.push({
      id,
      entityKind: resolvedEntityKind,
      entityName: resolvedEntityName,
      interactionMode: normalizeInteractionMode(
        item?.interactionMode || planned?.interactionMode,
        resolvedEntityKind,
      ),
      characterId:
        resolvedEntityKind === "character"
          ? String(
              planned?.characterId ||
                item?.characterId ||
                item?.profileId ||
                "",
            )
              .trim()
              .slice(0, 48) || undefined
          : undefined,
      characterName: resolvedEntityName || characterName,
      stateLabel,
      description: String(
        item?.description || planned?.visualDescription || item?.reason || "",
      )
        .trim()
        .slice(0, 260),
      dialogueContext: String(
        item?.dialogueContext ||
          item?.interactionContext ||
          planned?.dialogueContext ||
          planned?.interactionContext ||
          "",
      )
        .trim()
        .slice(0, 260),
      interactionContext: String(
        item?.interactionContext ||
          item?.dialogueContext ||
          planned?.interactionContext ||
          planned?.dialogueContext ||
          "",
      )
        .trim()
        .slice(0, 320),
      initialInteractionText: String(
        item?.initialInteractionText || planned?.initialInteractionText || "",
      )
        .trim()
        .slice(0, 420),
      rect: guardedRect,
      quality:
        shouldProtectCharacterCompleteness && quality === "good"
          ? "risky"
          : quality,
      rectCompletenessGuard: shouldProtectCharacterCompleteness
        ? {
            reason: "detected_character_rect_too_short_for_planned_scale",
            originalRect: detectedRect,
            correctedRect: guardedRect,
            plannedHeight: Math.round(plannedHeight),
            suspiciousHeightThreshold,
          }
        : undefined,
      initiallyActive: item?.initiallyActive === true,
    });
  }

  // One character may have several visible body/action fragments in the audit
  // response, but a scene stores one reusable patch per character. Keep the
  // planned state when available, otherwise prefer an active/good candidate.
  const plannedIds = new Set(
    (Array.isArray(plan?.candidates) ? plan.candidates : [])
      .map((candidate: any) => String(candidate?.id || "").trim())
      .filter(Boolean),
  );
  const groupedCharacters = new Map<string, (typeof result)[number][]>();
  for (const candidate of result) {
    const key = String(
      candidate.characterId ||
        candidate.characterName ||
        candidate.entityName ||
        "",
    )
      .trim()
      .toLocaleLowerCase();
    if (!key) continue;
    const group = groupedCharacters.get(key) || [];
    group.push(candidate);
    groupedCharacters.set(key, group);
  }
  const deduped = result.filter((candidate) => {
    const key = String(
      candidate.characterId ||
        candidate.characterName ||
        candidate.entityName ||
        "",
    )
      .trim()
      .toLocaleLowerCase();
    const group = groupedCharacters.get(key) || [candidate];
    const preferred =
      group.find(
        (item) =>
          plannedIds.has(item.id) &&
          item.initiallyActive &&
          item.quality === "good",
      ) ||
      group.find((item) => plannedIds.has(item.id)) ||
      group.find((item) => item.initiallyActive && item.quality === "good") ||
      group.find((item) => item.quality === "good") ||
      group[0];
    return preferred === candidate;
  });
  if (
    deduped.length > 0 &&
    !deduped.some(
      (candidate) => candidate.initiallyActive && candidate.quality === "good",
    )
  ) {
    const firstGood =
      deduped.find((candidate) => candidate.quality === "good") || deduped[0];
    firstGood.initiallyActive = true;
  }

  return deduped.slice(0, 8);
}


export function characterStateContourRect(
  outline: ImagePoint[],
  baseSize: { width: number; height: number },
): TextureRect {
  const minX = Math.min(...outline.map((point) => point.x));
  const minY = Math.min(...outline.map((point) => point.y));
  const maxX = Math.max(...outline.map((point) => point.x));
  const maxY = Math.max(...outline.map((point) => point.y));
  const x = Math.max(0, Math.min(baseSize.width - 1, Math.floor(minX)));
  const y = Math.max(0, Math.min(baseSize.height - 1, Math.floor(minY)));
  const right = Math.max(x + 1, Math.min(baseSize.width, Math.ceil(maxX)));
  const bottom = Math.max(y + 1, Math.min(baseSize.height, Math.ceil(maxY)));
  return { x, y, width: right - x, height: bottom - y, wraps: false };
}


export function characterStatePolygonArea(outline: ImagePoint[]) {
  let area = 0;
  for (let index = 0; index < outline.length; index += 1) {
    const current = outline[index];
    const next = outline[(index + 1) % outline.length];
    area += current.x * next.y - next.x * current.y;
  }
  return Math.abs(area) / 2;
}


export function characterStatePolygonHasSelfIntersection(outline: ImagePoint[]) {
  const cross = (a: ImagePoint, b: ImagePoint, c: ImagePoint) =>
    (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  const onSegment = (a: ImagePoint, b: ImagePoint, point: ImagePoint) =>
    Math.min(a.x, b.x) <= point.x &&
    point.x <= Math.max(a.x, b.x) &&
    Math.min(a.y, b.y) <= point.y &&
    point.y <= Math.max(a.y, b.y);
  const segmentsIntersect = (
    a: ImagePoint,
    b: ImagePoint,
    c: ImagePoint,
    d: ImagePoint,
  ) => {
    const abC = cross(a, b, c);
    const abD = cross(a, b, d);
    const cdA = cross(c, d, a);
    const cdB = cross(c, d, b);
    if (abC > 0 !== abD > 0 && cdA > 0 !== cdB > 0) return true;
    if (abC === 0 && onSegment(a, b, c)) return true;
    if (abD === 0 && onSegment(a, b, d)) return true;
    if (cdA === 0 && onSegment(c, d, a)) return true;
    if (cdB === 0 && onSegment(c, d, b)) return true;
    return false;
  };

  for (let firstIndex = 0; firstIndex < outline.length; firstIndex += 1) {
    const firstNext = (firstIndex + 1) % outline.length;
    for (
      let secondIndex = firstIndex + 1;
      secondIndex < outline.length;
      secondIndex += 1
    ) {
      const secondNext = (secondIndex + 1) % outline.length;
      if (
        firstIndex === secondIndex ||
        firstIndex === secondNext ||
        firstNext === secondIndex ||
        firstNext === secondNext
      ) {
        continue;
      }
      if (
        segmentsIntersect(
          outline[firstIndex],
          outline[firstNext],
          outline[secondIndex],
          outline[secondNext],
        )
      ) {
        return true;
      }
    }
  }
  return false;
}


export function normalizeCharacterStateContourCandidates(
  raw: any,
  baseSize: { width: number; height: number },
  candidates: Array<{ id: string; rect: TextureRect }>,
  options: { rejectSelfIntersections?: boolean } = {},
) {
  const rawCandidates = Array.isArray(raw?.candidates) ? raw.candidates : [];
  const candidateById = new Map(
    candidates.map((candidate) => [candidate.id, candidate]),
  );
  const usedIds = new Set<string>();
  const result: CharacterStateContour[] = [];

  for (const [index, item] of rawCandidates.slice(0, 12).entries()) {
    const requestedId = String(item?.id || "").trim();
    const target = candidateById.get(requestedId) || candidates[index];
    if (!target || usedIds.has(target.id)) continue;
    const rawOutlines =
      Array.isArray(item?.outlines) &&
      item.outlines.some((outline: unknown) => Array.isArray(outline))
        ? item.outlines
        : [Array.isArray(item?.outline) ? item.outline : []];
    const normalizedOutlines = rawOutlines
      .slice(0, 8)
      .map((rawOutline: any[]) => {
        const normalized = rawOutline
          .map((point: any) => ({
            x: Math.max(
              0,
              Math.min(baseSize.width - 1, Math.round(Number(point?.x))),
            ),
            y: Math.max(
              0,
              Math.min(baseSize.height - 1, Math.round(Number(point?.y))),
            ),
          }))
          .filter(
            (point: ImagePoint) =>
              Number.isFinite(point.x) && Number.isFinite(point.y),
          )
          .filter(
            (point: ImagePoint, pointIndex: number, points: ImagePoint[]) => {
              if (pointIndex === 0) return true;
              const previous = points[pointIndex - 1];
              return point.x !== previous.x || point.y !== previous.y;
            },
          );
        if (
          normalized.length > 3 &&
          normalized[0].x === normalized[normalized.length - 1].x &&
          normalized[0].y === normalized[normalized.length - 1].y
        ) {
          normalized.pop();
        }
        return normalized;
      })
      .filter(
        (outline: ImagePoint[]) =>
          outline.length >= 3 && characterStatePolygonArea(outline) >= 20,
      );
    if (
      options.rejectSelfIntersections &&
      normalizedOutlines.some((outline: ImagePoint[]) =>
        characterStatePolygonHasSelfIntersection(outline),
      )
    ) {
      continue;
    }
    const outlines = normalizedOutlines;
    if (outlines.length === 0) continue;

    const outline = outlines.reduce(
      (largest: ImagePoint[], current: ImagePoint[]) =>
        characterStatePolygonArea(current) > characterStatePolygonArea(largest)
          ? current
          : largest,
    );
    const rect = characterStateContourRect(outlines.flat(), baseSize);
    const polygonArea = outlines.reduce(
      (total: number, current: ImagePoint[]) =>
        total + characterStatePolygonArea(current),
      0,
    );
    const initialArea = Math.max(1, target.rect.width * target.rect.height);
    const largestPolygonArea = characterStatePolygonArea(outline);
    const contourRectArea = Math.max(1, rect.width * rect.height);
    if (polygonArea < Math.max(300, initialArea * 0.16)) continue;
    if (
      options.rejectSelfIntersections &&
      largestPolygonArea < initialArea * 0.18
    )
      continue;
    if (options.rejectSelfIntersections && polygonArea / contourRectArea < 0.18)
      continue;

    const quality =
      item?.quality === "good" ||
      item?.quality === "bad" ||
      item?.quality === "risky"
        ? item.quality
        : "risky";
    usedIds.add(target.id);
    result.push({
      id: target.id,
      outline,
      outlines,
      rect,
      quality,
      reason: String(item?.reason || "")
        .trim()
        .slice(0, 360),
    });
  }

  return result;
}


export function buildReverseCharacterContourAuditPrompt(
  cropSize: { width: number; height: number },
  candidate: any,
  localTargetRect: TextureRect,
) {
  return `
You are performing the FIRST focused contour pass for ONE reusable character state.

Image 1 is a LOCAL CROP from the all-states panorama. It contains the intended temporary character state.
Image 2 is the same local area from the matching clean background after temporary character states were removed.

Intended state:
${JSON.stringify(
  {
    id: candidate?.id,
    characterName: candidate?.characterName || candidate?.entityName,
    stateLabel: candidate?.stateLabel,
    description: candidate?.description || candidate?.visualDescription,
  },
  null,
  2,
)}

The earlier coarse detector placed the target roughly inside this LOCAL rectangle:
${JSON.stringify(localTargetRect)}

Task:
Trace one or more polygons whose UNION follows the visible pixels of the intended state in Image 1.

Return only valid JSON.
Rules:
- Coordinates are LOCAL crop pixels, origin top-left, width ${cropSize.width}, height ${cropSize.height}. Do not return full-panorama coordinates.
- Reuse the exact id "${String(candidate?.id || "")}" and return exactly one candidate.
- The target is the described character state visible in Image 1, not every difference between the two images.
- Image 2 is semantic comparison evidence only. It was generated by reconstruction, so ordinary floor, wall, furniture, lighting, and perspective differences between the images are NOT the target.
- Include the whole character: hair, hat, clothing, loose garment edges, every limb, hands, feet, held/worn items, and any small directly touched prop that is essential to the action.
- Any concrete prop or furniture explicitly named in the intended state's description as being held, used, sat beside, lain on, worked at, or directly manipulated is mandatory. Preserve it as one or more separate tight polygons when needed; never leave papers, food, hands, tools, or the character visibly floating because their named support table, desk, chair, bed, counter, or work surface was omitted.
- Include only the narrow contact shadow directly touching the feet, knees, skirt, or essential prop. Never extend the polygon across broad empty floor to follow long, faint, soft, or ambiguous cast shadows.
- Exclude unrelated floor, wall, furniture, decoration, cabinets, doors, windows, and stable scenery. A table or local surface belongs inside the polygon only when this exact action visibly manipulates it and would look broken without it; trace it tightly if included.
- The coarse rectangle is an anchor, not a mask. Correct it when it clips the character, but do not drift to a different copy of the same character.
- Use a separate polygon for every disconnected visible component, such as detached paper streamers, tassels, a thin tool segment, or a prop separated from the body by visible background. Never bridge separate components with a straight line across floor, wall, window, or other empty scenery.
- Components may overlap around a hand or contact point. Prefer two overlapping simple polygons over one complicated polygon that doubles back through the subject.
- The result must contain one large primary body polygon covering the character's connected visible head/hair, torso, major garments, and lower body. Smaller prop, tool, paper, table, or shadow components supplement it; they may never replace the main body.
- A long thin held tool with open background beside it MUST be separate from the body polygon, even when it touches the hand. A broad book, tray, paper bundle, or other prop crossing the torso SHOULD also be a separate polygon when combining it with the body would require tracing into the interior and back out.
- Within each polygon, follow every concave turn. In particular, trace back along the sleeve/body/prop edge around visible background gaps between an arm, torso, skirt, held tool, or book. A polygon edge must never cut across visible hair, clothing, limb, book, sleeve, tool, or paper streamer.
- Every returned polygon must be simple: its edges may meet only at neighboring endpoints and must never cross, touch, loop, or double back through another edge of the same polygon. Do not encode a hole inside one polygon; split the visible pieces into overlapping components instead.
- Do not run a long vertical or horizontal edge along the crop boundary unless the intended subject is genuinely cut off by Image 1 itself. The coarse rectangle may be wrong; inspect beyond it inside the local crop.
- Follow the silhouette instead of returning a rectangle or a large floor blob. Use 18 to 64 ordered points for the main body and 6 to 40 points for each smaller disconnected component. Return at most 8 polygons. Do not add padding; code adds transparent padding later.
- If another temporary action is partly visible near the crop edge, exclude it completely.

Schema:
{
  "overallVerdict": "usable | partially_usable | not_usable",
  "notes": "short explanation",
  "candidates": [
    {
      "id": "exact planned state id",
      "outlines": [
        [
          { "x": 0, "y": 0 },
          { "x": 10, "y": 0 },
          { "x": 10, "y": 20 }
        ]
      ],
      "quality": "good | risky | bad",
      "reason": "what is included and any remaining risk"
    }
  ]
}
`.trim();
}


export function buildReverseCharacterContourReviewPrompt(
  cropSize: { width: number; height: number },
  candidate: any,
  localTargetRect: TextureRect,
  contourAudit: any,
) {
  return `
You are the SECOND focused contour reviewer for ONE reusable character state.

Image 1 is the local all-states crop.
Image 2 is the matching local clean-background crop.
Image 3 is Image 1 with the first-pass polygon visibly drawn on top.

Intended state:
${JSON.stringify(
  {
    id: candidate?.id,
    characterName: candidate?.characterName || candidate?.entityName,
    stateLabel: candidate?.stateLabel,
    description: candidate?.description || candidate?.visualDescription,
  },
  null,
  2,
)}

Earlier coarse target rectangle in LOCAL coordinates:
${JSON.stringify(localTargetRect)}

The first contour pass was:
${JSON.stringify(contourAudit, null, 2)}

Task:
Inspect the visible colored first-pass line in Image 3 and replace it with one or more corrected polygons whose UNION can cut a transparent character patch.

Return only valid JSON.
Rules:
- Coordinates are LOCAL crop pixels, origin top-left, width ${cropSize.width}, height ${cropSize.height}. Do not return full-panorama coordinates.
- Reuse the exact id "${String(candidate?.id || "")}" and return exactly one candidate.
- Image 3 makes the first-pass failure visible. If its line encloses mostly empty floor/background, misses the body, or follows a reconstruction difference, discard it and redraw from scratch around the visible intended character in Image 1.
- Keep the complete character, hair, hat, sleeves, skirt, limbs, feet, held/worn essential props, and the narrow attached contact shadow.
- Re-read the intended description before accepting the result. Every explicitly named used or directly manipulated prop/furniture is mandatory. If omitting a named table, desk, chair, bed, counter, work surface, book, tool, or support would make the visible action float or become physically incoherent, preserve it as separate tight simple polygons.
- Never chase a long or ambiguous cast shadow across empty floor. Never outline the empty area where Image 1 and Image 2 merely differ in lighting or reconstruction.
- Remove unrelated stable background. A directly manipulated table/surface may be included only when essential to this exact action, and then must be traced tightly.
- Stay with the character copy anchored by the coarse rectangle. Exclude any neighboring action visible near a crop edge.
- Split disconnected visible pieces into separate polygons. Never connect a paper streamer, tassel, narrow tool, detached prop, or separated garment edge to the body by enclosing the background between them.
- Components may overlap at hands or contact points. Use separate overlapping simple polygons whenever that avoids weaving one outline into the subject interior.
- One large primary body polygon must preserve the connected visible head/hair, torso, major garments, and lower body. Do not return only tools, shoes, books, hair arcs, table pieces, or shadow fragments.
- A long thin held tool with open background beside it MUST be separate from the body polygon. A broad book, tray, paper bundle, or prop crossing the torso SHOULD be its own polygon rather than forcing the body polygon to enter the interior and return.
- Reject any long polygon segment that cuts across visible hair, clothing, limbs, book, sleeves, held tool, paper streamers, or the window/floor visible between an arm and the body. Trace concave gaps instead of filling them.
- Every polygon must be geometrically simple. Non-neighboring edges must never cross, touch, loop, or double back. Do not simulate holes by weaving one polygon around an inner object; split it into overlapping components.
- Never use the local crop edge as a shortcut when the subject continues visibly inside Image 1. Expand beyond the coarse rectangle wherever Image 1 shows more of the same intended state.
- Before returning, check four failure points explicitly: both hands and held object; every sleeve edge; feet/knees/skirt contact edge; thin rods, tassels, pages, paper strips, or book corners.
- Use 18 to 72 ordered points for the main body and 6 to 48 for each smaller disconnected component, with at most 8 polygons. Follow the actual silhouette, not the old rectangle or the first colored line. Do not add padding.

Schema:
{
  "overallVerdict": "usable | partially_usable | not_usable",
  "notes": "short explanation of corrections",
  "candidates": [
    {
      "id": "exact planned state id",
      "outlines": [
        [
          { "x": 0, "y": 0 },
          { "x": 10, "y": 0 },
          { "x": 10, "y": 20 }
        ]
      ],
      "quality": "good | risky | bad",
      "reason": "why the reviewed outline is usable or still risky"
    }
  ]
}
`.trim();
}


export async function prepareOwnedSceneIslandObservation(
  dataUrl: string,
  size: { width: number; height: number },
) {
  const parsed = dataUrlToBuffer(dataUrl);
  if (!parsed) throw new Error("人物场景岛缺少可读取的场景图片。");
  const buffer = await sharp(parsed.buffer)
    .resize(size.width, size.height, { fit: "fill" })
    .jpeg({ quality: 82, chromaSubsampling: "4:4:4" })
    .toBuffer();
  return `data:image/jpeg;base64,${buffer.toString("base64")}`;
}


export function scaleOwnedSceneIslandCandidate(
  candidate: SceneIslandCandidate,
  sourceSize: { width: number; height: number },
  targetSize: { width: number; height: number },
): SceneIslandCandidate {
  const scaleX = targetSize.width / sourceSize.width;
  const scaleY = targetSize.height / sourceSize.height;
  return {
    ...candidate,
    coordinateWidth: targetSize.width,
    coordinateHeight: targetSize.height,
    polygon: candidate.polygon.map((point) => ({
      x: Math.round(point.x * scaleX),
      y: Math.round(point.y * scaleY),
    })),
    subjectRect: {
      left: Math.round(candidate.subjectRect.left * scaleX),
      top: Math.round(candidate.subjectRect.top * scaleY),
      right: Math.round(candidate.subjectRect.right * scaleX),
      bottom: Math.round(candidate.subjectRect.bottom * scaleY),
    },
  };
}


export async function createOwnedSceneIslandOverlay(
  materialDataUrl: string,
  candidates: SceneIslandCandidate[],
  baseSize: { width: number; height: number },
) {
  const parsed = dataUrlToBuffer(materialDataUrl);
  if (!parsed) return "";
  const colors = ["#fadb14", "#ff5a5f", "#35d0ff", "#5dd879"];
  const shapes = candidates.map((candidate, index) => {
    const color = colors[index % colors.length];
    const points = candidate.polygon.map((point) => `${point.x},${point.y}`).join(" ");
    return `<polygon points="${points}" fill="${color}" fill-opacity="0.12" stroke="${color}" stroke-width="8" stroke-linejoin="round"/>`;
  }).join("");
  const svg = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${baseSize.width}" height="${baseSize.height}">${shapes}</svg>`,
  );
  const overlay = await sharp(parsed.buffer)
    .composite([{ input: svg }])
    .png()
    .toBuffer();
  return persistPngBuffer(overlay, "character_state_scene_islands");
}


export async function generateCreatorOwnedSceneIslandPackageResult(options: {
  reqBody: any;
  statePlan: ReturnType<typeof normalizeCharacterStatePlan>;
  baseSize: { width: number; height: number };
  size: string;
  baseImageDataUrl: string;
  materialDataUrl: string;
  materialUrl: string;
  materialImageId: string;
  fullState: Awaited<ReturnType<typeof generateCharacterPackageEditImage>>;
  sceneCompositionBrief: string;
  characterReferenceImages: Array<{
    url: string;
    characterId: string;
    characterName: string;
  }>;
  placementGuideUrl?: string;
  cleanBackgroundOutcomePromise: Promise<any>;
  returnHotspotPlacementPromise: Promise<any>;
  directorPlanPromise: Promise<any>;
}) {
  const startedAt = perfNowMs();
  const observationWidth = Math.min(2048, options.baseSize.width);
  const observationSize = {
    width: observationWidth,
    height: Math.max(
      1,
      Math.round((options.baseSize.height / options.baseSize.width) * observationWidth),
    ),
  };
  const plannedStates: SceneIslandPlannedState[] = options.statePlan.candidates.map(
    (candidate: any, index: number) => ({
      plannedIndex: index + 1,
      id: candidate.id,
      characterName: candidate.characterName || candidate.entityName,
      stateLabel: candidate.stateLabel,
      visualDescription: candidate.visualDescription,
    }),
  );
  const identityReferenceInputs = plannedStates.flatMap((state, index) => {
    const reference = options.characterReferenceImages.find(
      (item) => item.characterName === state.characterName,
    );
    if (!reference?.url) {
      throw new Error(`人物身份核对缺少${state.characterName}的人设参考图。`);
    }
    return [{
      imageIndex: index + 3,
      plannedIndex: state.plannedIndex,
      characterName: state.characterName,
      url: reference.url,
    }];
  });
  const [emptyObservation, fullObservation] = await Promise.all([
    prepareOwnedSceneIslandObservation(options.baseImageDataUrl, observationSize),
    prepareOwnedSceneIslandObservation(options.materialDataUrl, observationSize),
  ]);
  const promptData = buildOwnedSceneIslandPrompt({
    sourceSize: observationSize,
    plannedStates,
    includeSubjectRect: false,
    identityReferences: identityReferenceInputs.map(({ url: _url, ...reference }) => reference),
  });
  // Figure masks (G42): the model loads while the vision call below runs.
  const silhouetteWorker = startCharacterSilhouetteWorker();
  try {
  const visionResult = await callCharacterTextJsonWithImages({
    settings: options.reqBody?.settings,
    prompt: promptData.prompt,
    images: [
      { label: "图1：当前空场景", url: emptyObservation },
      { label: "图2：同一场景的人物母图", url: fullObservation },
      ...identityReferenceInputs.map((reference) => ({
        label: `图${reference.imageIndex}：plannedIndex ${reference.plannedIndex} ${reference.characterName}的人物参考图`,
        url: reference.url,
      })),
    ],
    promptId: "creator-character-owned-scene-island-crop",
    label: `creator owned scene island crop: ${String(options.reqBody?.currentScene?.title || "scene")}`,
    timeoutMs: 300000,
    customAttemptLimit: 1,
    providerRetries: 0,
    temperature: 0,
    captureAudit: true,
  }) as { parsed: any; audit: { prompt: string; rawText: string } };
  let normalizedObservation;
  try {
    normalizedObservation = normalizeOwnedSceneIslandResponse({
      parsed: visionResult.parsed,
      sourceSize: observationSize,
      plannedStates,
      requireSubjectRect: false,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (message.startsWith(SCENE_ISLAND_IDENTITY_ERROR_PREFIX)) {
      throw new Error(`${REQUIRED_CHARACTER_CROP_ERROR_PREFIX}${message}`);
    }
    throw error;
  }
  let sceneIslandCandidates = normalizedObservation.candidates.map((candidate) =>
    scaleOwnedSceneIslandCandidate(candidate, observationSize, options.baseSize),
  );
  let localSceneIslandUsed = false;
  let localSceneIslandFallbackReason = "";
  let localSceneIslandReport: Awaited<
    ReturnType<typeof detectLocalSceneIslands>
  >["report"] | undefined;
  const emptyObservationParsed = dataUrlToBuffer(emptyObservation);
  const fullObservationParsed = dataUrlToBuffer(fullObservation);
  if (emptyObservationParsed && fullObservationParsed) {
    try {
      const localResult = await detectLocalSceneIslands({
        emptyBuffer: emptyObservationParsed.buffer,
        fullBuffer: fullObservationParsed.buffer,
        sourceSize: options.baseSize,
        plannedStates,
        llmCandidates: sceneIslandCandidates,
      });
      sceneIslandCandidates = localResult.candidates;
      localSceneIslandReport = localResult.report;
      localSceneIslandUsed = sceneIslandCandidates.some(candidate => !candidate.visionFallback);
      const fallbackNames = sceneIslandCandidates.filter(c => c.visionFallback).map(c => c.characterName);
      if (fallbackNames.length) localSceneIslandFallbackReason = `局部匹配不确定，保留双图核验轮廓：${fallbackNames.join("、")}`;
    } catch (error) {
      localSceneIslandFallbackReason = String(
        error instanceof Error ? error.message : error,
      ).slice(0, 320);
      console.warn("[character-package:local-scene-island:fallback]", {
        sceneId: options.reqBody?.currentScene?.id,
        reason: localSceneIslandFallbackReason,
      });
    }
  } else {
    localSceneIslandFallbackReason = "本地场景岛缺少可读取的双图观测。";
  }
  const materialParsed = dataUrlToBuffer(options.materialDataUrl);
  if (!materialParsed) throw new Error("人物母图无法用于场景岛裁切。");
  const patchOptions = localSceneIslandUsed
    ? localIslandCropOptions(options.baseSize.width, sceneIslandCandidates.length)
    : visionIslandCropOptions;
  const patches = await createOwnedSceneIslandPatches({
    fullBuffer: materialParsed.buffer,
    candidates: sceneIslandCandidates,
    ...patchOptions,
  });
  const candidates = await Promise.all(patches.map(async (patch, index) => {
    const planned = options.statePlan.candidates[index];
    const patchImageUrl = await persistPngBuffer(
      patch.png,
      "character_state_scene_island_patch",
    );
    const useLocal = localSceneIslandUsed && !patch.candidate.visionFallback;
    const margins = useLocal ? patchOptions : visionIslandCropOptions;
    const candidateWarnings = normalizedObservation.warnings.filter((warning) =>
      warning.startsWith("入景新增陈设待复核：") || warning.includes(patch.candidate.characterName),
    );
    return {
      ...planned,
      plannedIndex: index + 1,
      description: planned.visualDescription,
      rect: patch.textureRect,
      quality: candidateWarnings.length ? "risky" : "good",
      reason: patch.candidate.notes,
      patchImageUrl,
      patchImageSize: patch.imageSize,
      patchTextureRect: patch.textureRect,
      includedObjectIds: patch.candidate.includedObjectIds,
      patchCropMeta: {
        kind: "owned_scene_island",
        workflow: useLocal
          ? "yolo26s_paired_image_guarded_scene_island"
          : "two_image_owned_scene_island_safe_margin",
        baseSize: options.size,
        sceneId: options.reqBody?.currentScene?.id,
        packageId: options.materialImageId,
        stateId: planned.id,
        safetyMarginPx: margins.safetyMarginPx,
        otherCharacterGuardPx: margins.otherCharacterGuardPx,
        featherPx: margins.featherPx,
        polygon: patch.candidate.polygon,
        includedObjectIds: patch.candidate.includedObjectIds,
        warnings: candidateWarnings,
      },
    };
  }));
  // Cut the figures while the remaining parallel work finishes; a failure only drops the masks.
  const silhouettePromise = silhouetteWorker
    .run(candidates.map((candidate) => candidate.patchImageUrl))
    .catch(() => new Map<string, string>());
  const [overlayUrl, cleanedPatchContactSheetUrl] = await Promise.all([
    createOwnedSceneIslandOverlay(
      options.materialDataUrl,
      sceneIslandCandidates,
      options.baseSize,
    ),
    createPatchContactSheet(
      patches.map((patch) => patch.png),
      "character_state_scene_island_sheet",
    ).catch(() => ""),
  ]);
  const [cleanBackgroundOutcome, returnHotspotPlacement, directorPlan] =
    await Promise.all([
      options.cleanBackgroundOutcomePromise,
      options.returnHotspotPlacementPromise,
      options.directorPlanPromise,
    ]);
  if (cleanBackgroundOutcome.ok === false) throw cleanBackgroundOutcome.error;
  const cleanBackground = cleanBackgroundOutcome.value;
  const silhouettes = await silhouettePromise;
  for (const candidate of candidates) {
    const silhouetteUrl = silhouettes.get(candidate.patchImageUrl);
    if (silhouetteUrl) Object.assign(candidate, { patchSilhouetteUrl: silhouetteUrl });
  }
  logPerf("character-package:owned-scene-island", startedAt, {
    sceneId: options.reqBody?.currentScene?.id,
    candidates: candidates.length,
    objects: normalizedObservation.objects.length,
    warnings: normalizedObservation.warnings.length,
  });
  return {
    plan: {
      summary: options.statePlan.summary || "区域人物动作素材",
      candidates: options.statePlan.candidates,
      visualCompositionBrief: options.sceneCompositionBrief || undefined,
    },
    materialImage: {
      id: options.materialImageId,
      url: options.materialUrl,
      prompt: options.fullState.prompt,
      sourceSize: options.fullState.sourceSize,
      createdAt: Date.now(),
      imageIndex: 0,
      size: options.size,
      ownerSceneId: options.reqBody.currentScene?.id,
      ownerLocationKey: options.reqBody.currentScene?.locationKey,
      generatedReason: "manual",
    },
    cleanBackgroundImage: {
      id: makeId("character_clean_background"),
      url: cleanBackground.url,
      prompt: cleanBackground.prompt,
      createdAt: Date.now(),
      imageIndex: 0,
      size: options.size,
      ownerSceneId: options.reqBody.currentScene?.id,
      ownerLocationKey: options.reqBody.currentScene?.locationKey,
      generatedReason: "manual",
    },
    returnHotspotPlacement,
    directorPlan,
    debugImages: {
      fullStateImageUrl: options.materialUrl,
      placementGuideUrl: options.placementGuideUrl,
      firstPassOverlayUrl: overlayUrl,
      expandedFirstPassOverlayUrl: overlayUrl,
      cleanedPatchContactSheetUrl,
      cleanBackgroundUrl: cleanBackground.url,
      workflow: localSceneIslandUsed
        ? "yolo26s-paired-image-guarded-scene-island"
        : "two-image-owned-scene-island-safe-margin",
      sceneIslandObjects: normalizedObservation.objects,
      sceneIslandWarnings: normalizedObservation.warnings,
      sceneIslandPrompt: visionResult.audit.prompt,
      sceneIslandRawText: visionResult.audit.rawText,
      localSceneIslandUsed,
      localSceneIslandFallbackReason,
      localSceneIslandReport,
    },
    detectedPlan: {
      summary: "空场景与人物母图双图场景岛裁切",
      candidates: candidates.map((candidate) => ({
        id: candidate.id,
        entityKind: candidate.entityKind,
        entityName: candidate.entityName || candidate.characterName,
        interactionMode: candidate.interactionMode,
        characterId: candidate.characterId,
        characterName: candidate.characterName,
        stateLabel: candidate.stateLabel,
        visualDescription: candidate.description,
        placementRect: candidate.rect,
        dialogueContext: candidate.dialogueContext,
        interactionContext: candidate.interactionContext,
        initialInteractionText: candidate.initialInteractionText,
        initiallyActive: candidate.initiallyActive,
      })),
    },
    candidates,
  };
  } finally {
    // Nothing sent yet (an earlier step failed): let the worker exit.
    silhouetteWorker.cancel();
  }
}


export async function generateCharacterStatePackage(reqBody: any) {
  const totalStartedAt = perfNowMs();
  const { settings, baseImageUrl } = reqBody;
  if (!(
    settings?.imageApiType === "custom" &&
    settings.imageBaseUrl &&
    settings.imageApiKey
  )) {
    throw new Error(
      "当前图片模型配置不支持场景人物分层生成。请使用支持 /images/edits 的 OpenAI-compatible 图片模型。",
    );
  }

  const reuseFullStateImageUrl = String(
    reqBody?.reuseFullStateImageUrl || "",
  ).trim();
  const reuseCleanBackgroundImageUrl = String(
    reqBody?.reuseCleanBackgroundImageUrl || "",
  ).trim();
  const reuseFullStateMaterial =
    reqBody?.reuseExistingLayerMaterials === true &&
    reuseFullStateImageUrl.startsWith(`${GENERATED_IMAGE_ROUTE}/`);
  const reuseExistingLayerMaterials =
    reuseFullStateMaterial &&
    reuseCleanBackgroundImageUrl.startsWith(`${GENERATED_IMAGE_ROUTE}/`);

  const transitionReference = getTransitionReferenceImage(reqBody);
  // A fresh scene uses the marked previous panorama as continuity reference image 1.
  // It still ignores baseImageUrl so the prompt can require a genuinely new connected location.
  const freshSceneFromTransition = Boolean(
    !reuseFullStateMaterial &&
    transitionReference?.dataUrl &&
    (reqBody?.freshSceneFromTransition === true || !baseImageUrl),
  );
  const directTransitionPackage = freshSceneFromTransition;
  const baseImage = directTransitionPackage
    ? ""
    : typeof baseImageUrl === "string" &&
        baseImageUrl.startsWith(`${GENERATED_IMAGE_ROUTE}/`)
      ? await localImageUrlToDataUrl(baseImageUrl)
      : typeof baseImageUrl === "string" &&
          baseImageUrl.startsWith("data:image")
        ? baseImageUrl
        : "";
  const reusedFullStateImage = reuseFullStateMaterial
    ? await localImageUrlToDataUrl(reuseFullStateImageUrl)
    : "";
  const packageReferenceImage = directTransitionPackage
    ? transitionReference?.dataUrl || ""
    : baseImage || reusedFullStateImage || transitionReference?.dataUrl || "";
  console.log("[character-package:source-mode]", {
    sceneId: reqBody?.currentScene?.id,
    freshSceneFromTransition,
    firstImageApi: "/images/edits",
    baseImageProvided: Boolean(baseImageUrl),
    fullStateMaterialReused: reuseFullStateMaterial,
    baseImageIgnored: Boolean(directTransitionPackage && baseImageUrl),
    transitionImagePurpose: directTransitionPackage
      ? "scene continuity reference for a newly composed location"
      : "image edit reference",
  });
  if (!packageReferenceImage) {
    throw new Error(
      "当前场景图不是可编辑的本地图，无法重做场景人物分层。请先刷新生成当前场景图。",
    );
  }
  const baseSize = directTransitionPackage
    ? parseImageSize(resolveSceneImageSize(settings)) ||
      readDataUrlImageSize(packageReferenceImage)
    : readDataUrlImageSize(packageReferenceImage);
  if (!baseSize) {
    throw new Error("无法读取当前场景图尺寸，已取消场景人物分层生成。");
  }
  const size = `${baseSize.width}x${baseSize.height}`;

  const planStartedAt = perfNowMs();
  let statePlan: ReturnType<typeof normalizeCharacterStatePlan>;
  const hasRequiredCharacterStates =
    Array.isArray(reqBody?.requiredCharacterStates) &&
    reqBody.requiredCharacterStates.length > 0;
  let requiredCandidateIds = new Set<string>();
  const targetCharacterId = String(reqBody?.targetCharacterId || "").trim();
  const targetCharacter = targetCharacterId
    ? reqBody?.worldCharacters?.[targetCharacterId] ||
      Object.values(reqBody?.worldCharacters || {}).find(
        (character: any) => character?.profileId === targetCharacterId,
      )
    : null;
  const targetName = String((targetCharacter as any)?.name || "目标人物")
    .trim()
    .slice(0, 30);
  const scopePlanToTargetCharacter = (
    plan: ReturnType<typeof normalizeCharacterStatePlan>,
  ): ReturnType<typeof normalizeCharacterStatePlan> => {
    if (!targetCharacterId) return plan;
    const characterCandidates = plan.candidates.filter(
      (candidate: any) => candidate.entityKind === "character",
    );
    const matchingCandidates = characterCandidates.filter(
      (candidate: any) =>
        candidate.characterId === targetCharacterId ||
        String(candidate.characterName || candidate.entityName || "").trim() ===
          targetName,
    );
    const sourceCandidates = matchingCandidates.length
      ? matchingCandidates
      : characterCandidates;
    return {
      ...plan,
      summary: `${targetName}的专属活动地点人物分层素材`,
      candidates: sourceCandidates
        .slice(0, directTransitionPackage ? DEFAULT_CHARACTER_STATE_COUNT : 4)
        .map((candidate: any) => ({
          ...candidate,
          entityKind: "character",
          entityName: targetName,
          characterName: targetName,
          characterId: targetCharacterId,
          visualDescription: `${targetName}：${candidate.visualDescription}`,
        })),
    };
  };
  if (hasRequiredCharacterStates) {
    const requiredPlan = normalizeCharacterStatePlan(
      {
        summary: `${String(reqBody.currentScene?.title || "当前场景").slice(0, 60)}的区域作息动作素材`,
        candidates: reqBody.requiredCharacterStates,
      },
      baseSize,
    );
    const cachedSceneAwarePlan = Array.isArray(
      reqBody?.__sceneAwareRequiredCharacterStates,
    )
      ? reqBody.__sceneAwareRequiredCharacterStates
      : [];
    if (reuseFullStateMaterial) {
      statePlan = requiredPlan;
    } else if (cachedSceneAwarePlan.length) {
      statePlan = normalizeCharacterStatePlan(
        {
          summary: requiredPlan.summary,
          candidates: cachedSceneAwarePlan,
        },
        baseSize,
      );
    } else {
      statePlan = requiredPlan;
    }
    requiredCandidateIds = new Set(
      statePlan.candidates.map((candidate: any) => candidate.id),
    );
  } else if (directTransitionPackage) {
    let plannedState: ReturnType<typeof normalizeCharacterStatePlan> | null =
      null;
    let lastPlanError: unknown = null;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const retryInstruction =
          attempt === 0
            ? ""
            : `\n\nRETRY CORRECTION: The previous plan did not provide exactly ${DEFAULT_CHARACTER_STATE_COUNT} reusable actions. Return exactly ${DEFAULT_CHARACTER_STATE_COUNT} valid character candidates now; never return fewer or more.`;
        const rawPlan = await callCharacterTextJsonWithImages({
          settings,
          prompt: `${buildCharacterStatePlanPrompt(reqBody, baseSize)}${retryInstruction}`,
          images: [
            {
              label: getTransitionReferenceImageLabel(transitionReference),
              url: packageReferenceImage,
            },
          ],
          promptId: AI_PROMPT_IDS.characterStatePackage,
          label:
            attempt === 0
              ? "character state package plan"
              : "character state package plan retry",
          timeoutMs: 180000,
        });
        const candidatePlan = scopePlanToTargetCharacter(
          normalizeCharacterStatePlan(rawPlan, baseSize),
        );
        if (candidatePlan.candidates.length >= DEFAULT_CHARACTER_STATE_COUNT) {
          plannedState = {
            ...candidatePlan,
            candidates: candidatePlan.candidates.slice(
              0,
              DEFAULT_CHARACTER_STATE_COUNT,
            ),
          };
          break;
        }
        lastPlanError = new Error(
          `新重互动场景只规划了 ${candidatePlan.candidates.length} 个动作，需要正好 ${DEFAULT_CHARACTER_STATE_COUNT} 个。`,
        );
        console.warn("[character-package:plan:too-few-direct-states]", {
          attempt: attempt + 1,
          candidates: candidatePlan.candidates.length,
          sceneId: reqBody.currentScene?.id,
        });
      } catch (error) {
        lastPlanError = error;
        console.warn("[character-package:plan:direct-attempt-failed]", {
          attempt: attempt + 1,
          message: error instanceof Error ? error.message : String(error),
          sceneId: reqBody.currentScene?.id,
        });
      }
    }
    if (!plannedState) {
      throw lastPlanError instanceof Error
        ? lastPlanError
        : new Error(
            `新重互动场景没有获得 ${DEFAULT_CHARACTER_STATE_COUNT} 个可复用人物动作，已停止图片生成。`,
          );
    }
    statePlan = plannedState;
  } else {
    try {
      const rawPlan = await callCharacterTextJsonWithImages({
        settings,
        prompt: buildCharacterStatePlanPrompt(reqBody, baseSize),
        images: [
          {
            label: directTransitionPackage
              ? getTransitionReferenceImageLabel(transitionReference)
              : "current clean/base scene image",
            url: packageReferenceImage,
          },
        ],
        promptId: AI_PROMPT_IDS.characterStatePackage,
        label: "character state package plan",
        timeoutMs: 180000,
      });
      statePlan = scopePlanToTargetCharacter(
        normalizeCharacterStatePlan(rawPlan, baseSize),
      );
    } catch (error) {
      statePlan = scopePlanToTargetCharacter(
        createFallbackCharacterStatePlan(reqBody, error, baseSize),
      );
    }
  }
  statePlan = constrainCharacterStatePlanToKnownCharacters(reqBody, statePlan);
  logPerf("character-package:plan", planStartedAt, {
    candidates: statePlan.candidates.length,
    sceneId: reqBody.currentScene?.id,
    summary: statePlan.summary,
  });

  if (reqBody?.cleanBackgroundOnly === true && reuseFullStateMaterial) {
    const cleanBackground = await generateCharacterPackageEditImage({
      settings,
      referenceImage: reusedFullStateImage,
      prompt: buildReverseCleanBackgroundPrompt(
        size,
        statePlan,
        reqBody?.cleanBackgroundPreservePrompt,
      ),
      size,
      prefix: "character_state_clean_background",
      promptId: "character-package-clean-background-image",
      label: "character-package:clean-background-only",
    });
    return {
      materialImage: {
        id: makeId("character_material"),
        url: reuseFullStateImageUrl,
        prompt: "Reused existing all-states source.",
        createdAt: Date.now(),
        imageIndex: 0,
        size,
      },
      cleanBackgroundImage: {
        id: makeId("character_clean_background"),
        url: cleanBackground.url,
        prompt: cleanBackground.prompt,
        createdAt: Date.now(),
        imageIndex: 0,
        size,
      },
      candidates: [],
      debugImages: { reusedFullStateMaterial: true, cleanBackgroundOnly: true },
    };
  }

  const sceneCompositionStartedAt = perfNowMs();
  const sceneCompositionPromise = directTransitionPackage
    ? planCharacterStateSceneComposition(
        reqBody,
        statePlan,
        packageReferenceImage,
      )
    : Promise.resolve("");
  const [characterReferenceImages, characterPlacementGuide] = await Promise.all([
    resolveCharacterReferenceImagesForPlan(
      collectCharacterReferenceImagesForPlan(reqBody, statePlan),
    ),
    reqBody?.creatorOwnedSceneIslandCrop === true &&
    reqBody?.contextualSceneBehaviorOnly !== true
      ? createCharacterPlacementGuideImage(
          packageReferenceImage,
          statePlan.candidates,
        )
      : Promise.resolve(null),
  ]);
  console.info("[character-package:references]", {
    sceneId: reqBody.currentScene?.id,
    candidateCount: statePlan.candidates.length,
    referenceCount: characterReferenceImages.length,
    characters: characterReferenceImages.map((reference) => ({
      characterId: reference.characterId,
      characterName: reference.characterName,
      referenceImageId: reference.referenceImageId,
    })),
    placementGuide: Boolean(characterPlacementGuide),
  });
  const directorEventType = getSceneDirectorEventType(
    reqBody,
    directTransitionPackage,
  );
  const directorStartedAt = perfNowMs();
  const directorPlanPromise = directorEventType
    ? callCharacterTextJsonWithImages({
        settings,
        prompt: buildSceneDirectorPrompt(reqBody, statePlan, directorEventType),
        images: [],
        promptId: "scene-director-first-enter",
        label: "scene director first enter",
        timeoutMs: 90000,
      })
        .then((rawDirectorPlan) => {
          const normalized = normalizeSceneDirectorPlan(
            rawDirectorPlan,
            statePlan,
            directorEventType,
          );
          logPerf("scene-director:first-enter", directorStartedAt, {
            sceneId: reqBody.currentScene?.id,
            eventType: directorEventType,
            entities: normalized.entities.length,
          });
          return normalized;
        })
        .catch((error) =>
          createFallbackSceneDirectorPlan(
            reqBody,
            statePlan,
            directorEventType,
            error,
          ),
        )
    : Promise.resolve(null);
  const sceneCompositionBrief = await sceneCompositionPromise;
  if (directTransitionPackage) {
    logPerf("character-package:scene-composition", sceneCompositionStartedAt, {
      sceneId: reqBody.currentScene?.id,
      promptChars: sceneCompositionBrief.length,
    });
  }
  const fullStateReqBody = {
    ...reqBody,
    __characterReferenceImages: characterReferenceImages,
    __characterPlacementGuideImage: characterPlacementGuide?.dataUrl,
    __contextualSceneBehaviorOnly:
      reqBody?.contextualSceneBehaviorOnly === true,
  };
  const fullStateExtraReferenceImages = characterPlacementGuide
    ? [
        {
          label: "人物位置标记图",
          url: characterPlacementGuide.dataUrl,
          fileName: "character-placement-guide.jpg",
        },
        ...characterReferenceImages,
      ]
    : characterReferenceImages;
  const buildFullStatePrompt = (body: any, visualReferenceInput = false) =>
    directTransitionPackage
      ? buildTransitionFullStatePrompt(
          body,
          size,
          statePlan,
          transitionReference,
          {
            visualReferenceInput,
            sceneCompositionBrief,
          },
        )
      : buildReverseFullStatePrompt(body, size, statePlan);
  const fullStateLabel = directTransitionPackage
    ? "character-package:transition-full-state"
    : "character-package:full-state";
  let fullState: Awaited<ReturnType<typeof generateCharacterPackageEditImage>>;
  if (reuseFullStateMaterial) {
    const reusedDataUrl = await localImageUrlToDataUrl(reuseFullStateImageUrl);
    const reusedSize = readDataUrlImageSize(reusedDataUrl);
    fullState = {
      dataUrl: reusedDataUrl,
      url: reuseFullStateImageUrl,
      prompt:
        "Reused existing all-states source for the original two-step recrop.",
      sourceSize: reusedSize
        ? `${reusedSize.width}x${reusedSize.height}`
        : undefined,
      alpha: undefined,
    };
  } else if (directTransitionPackage) {
    // Image 1 anchors world and entrance continuity; later images anchor character identity.
    // The transition prompt still requires a genuinely new location instead of repainting the old pixels.
    fullState = await generateCharacterPackageEditImage({
      settings,
      referenceImage: packageReferenceImage,
      extraReferenceImages: fullStateExtraReferenceImages,
      prompt: buildFullStatePrompt(fullStateReqBody, true),
      size,
      prefix: "character_state_full",
      promptId: "character-package-full-state-image",
      label: `${fullStateLabel}:scene-and-character-references`,
    });
  } else {
    fullState = await generateCharacterPackageEditImage({
      settings,
      referenceImage: packageReferenceImage,
      extraReferenceImages: fullStateExtraReferenceImages,
      prompt: buildFullStatePrompt(fullStateReqBody, true),
      size,
      prefix: "character_state_full",
      promptId: "character-package-full-state-image",
      label: fullStateLabel,
      rulebookInsertBefore: CHARACTER_STATE_FINAL_BACKGROUND_LOCK_PROMPT,
    });
  }
  const materialDataUrl = fullState.dataUrl;
  const materialUrl = fullState.url;
  const materialImageId = makeId("character_material");

  const parallelStartedAt = perfNowMs();
  const cleanBackgroundPromise = reuseExistingLayerMaterials
    ? localImageUrlToDataUrl(reuseCleanBackgroundImageUrl).then((dataUrl) => ({
        dataUrl,
        url: reuseCleanBackgroundImageUrl,
        prompt: "Reused matching clean background for the final scene package.",
      }))
    : reqBody?.baseImageUrl
      ? Promise.resolve({
          dataUrl: packageReferenceImage,
          url: String(reqBody.baseImageUrl),
          prompt:
            "Reused the original clean panorama as the final scene background.",
        })
      : generateCharacterPackageEditImage({
          settings,
          referenceImage: materialDataUrl,
          prompt: buildReverseCleanBackgroundPrompt(size, statePlan),
          size,
          prefix: "character_state_clean_background",
          promptId: "character-package-clean-background-image",
          label: "character-package:clean-background",
        });
  // The clean background belongs to the final scene package. It is generated in parallel, but it
  // must never participate in, delay, or change the two-step character patch crop below.
  const cleanBackgroundOutcomePromise = cleanBackgroundPromise.then(
    (value) => ({ ok: true as const, value }),
    (error) => ({ ok: false as const, error }),
  );

  const returnHotspotPlacementPromise = directTransitionPackage
    ? callCharacterTextJsonWithImages({
        settings,
        prompt: buildReturnHotspotPlacementPrompt(
          reqBody,
          baseSize,
          transitionReference,
        ),
        images: [
          {
            label: getTransitionReferenceImageLabel(transitionReference),
            url: packageReferenceImage,
          },
          {
            label: "new scene full-state material image",
            url: materialDataUrl,
          },
        ],
        promptId: "interactive-entity-return-hotspot-placement",
        label: "interactive entity return hotspot placement",
        timeoutMs: 180000,
      })
        .then((rawPlacement) =>
          normalizeReturnHotspotPlacement(
            rawPlacement,
            baseSize,
            transitionReference,
          ),
        )
        .catch((error) => {
          console.warn("[character-package:return-hotspot-placement]", {
            message: error instanceof Error ? error.message : String(error),
            sceneId: reqBody.currentScene?.id,
          });
          return null;
        })
    : Promise.resolve(null);
  if (
    reqBody?.creatorOwnedSceneIslandCrop === true &&
    hasRequiredCharacterStates &&
    Boolean(reqBody?.baseImageUrl) &&
    !directTransitionPackage
  ) {
    return generateCreatorOwnedSceneIslandPackageResult({
      reqBody,
      statePlan,
      baseSize,
      size,
      baseImageDataUrl: packageReferenceImage,
      materialDataUrl,
      materialUrl,
      materialImageId,
      fullState,
      sceneCompositionBrief,
      characterReferenceImages,
      placementGuideUrl: characterPlacementGuide?.url,
      cleanBackgroundOutcomePromise,
      returnHotspotPlacementPromise,
      directorPlanPromise,
    });
  }
  const firstAuditStartedAt = perfNowMs();
  const searchObservations = await createCharacterStateSearchObservations(
    materialDataUrl,
    statePlan,
    baseSize,
  ).catch((error) => {
    console.warn("[character-package:search-observations:fallback]", {
      message: error instanceof Error ? error.message : String(error),
      sceneId: reqBody.currentScene?.id,
    });
    return [] as CharacterStateSearchObservation[];
  });
  const usesLocalSearchObservations = searchObservations.length > 0;
  const firstAuditPromise = callCharacterTextJsonWithImages({
    settings,
    prompt: buildReverseCharacterCropAuditPrompt(
      baseSize,
      statePlan,
      usesLocalSearchObservations ? searchObservations : [],
    ),
    images: usesLocalSearchObservations
      ? searchObservations.map((observation) => {
          return {
            label: `overlapping panorama observation ${observation.imageIndex} of ${searchObservations.length}; source x=${observation.rect.x}, width=${observation.rect.width}${observation.rect.wraps ? ", wraps across the 360 seam" : ""}`,
            url: observation.dataUrl,
          };
        })
      : [
          {
            label: "all planned character states present",
            url: materialDataUrl,
          },
        ],
    promptId: "interactive-entity-reverse-crop-audit",
    label: "interactive entity reverse crop audit",
    timeoutMs: 180000,
  });
  let firstAuditMode:
    | "local_observation_vision"
    | "full_panorama_vision"
    | "planned_rect_fallback" = usesLocalSearchObservations
    ? "local_observation_vision"
    : "full_panorama_vision";
  let firstAuditFallbackReason = "";
  const firstAudit = await firstAuditPromise.catch((error) => {
    firstAuditMode = "planned_rect_fallback";
    firstAuditFallbackReason =
      error instanceof Error ? error.message : String(error);
    console.warn("[character-package:crop-audit-first:fallback]", {
      message: firstAuditFallbackReason,
      sceneId: reqBody.currentScene?.id,
      candidates: statePlan.candidates.length,
    });
    return {
      overallVerdict: "audit_unavailable",
      notes:
        "视觉裁切审计不可用；使用人物状态规划中的 placementRect 继续原裁切管线。",
      candidates: statePlan.candidates.map((candidate: any) => ({
        id: candidate.id,
        entityKind: candidate.entityKind,
        entityName: candidate.entityName || candidate.characterName,
        interactionMode: candidate.interactionMode,
        characterId: candidate.characterId,
        characterName: candidate.characterName,
        stateLabel: candidate.stateLabel,
        description: candidate.visualDescription,
        dialogueContext: candidate.dialogueContext,
        interactionContext: candidate.interactionContext,
        initialInteractionText: candidate.initialInteractionText,
        rect: candidate.placementRect,
        quality: "risky",
        initiallyActive: candidate.initiallyActive,
      })),
    };
  });
  console.info("[character-package:crop-audit-raw]", {
    sceneId: reqBody.currentScene?.id,
    overallVerdict: firstAudit?.overallVerdict,
    candidates: (Array.isArray(firstAudit?.candidates)
      ? firstAudit.candidates
      : []
    ).map((candidate: any) => ({
      plannedIndex: candidate?.plannedIndex ?? candidate?.planned_index,
      id: candidate?.id,
      imageIndex: candidate?.imageIndex,
      box2d: candidate?.box2d ?? candidate?.box_2d,
      quality: candidate?.quality,
      reason: String(candidate?.reason || "").slice(0, 160),
    })),
  });
  const candidates = normalizeReverseCharacterStateCandidates(
    firstAudit,
    baseSize,
    statePlan,
    {
      allowPixelRect: (firstAuditMode as string) === "planned_rect_fallback",
      searchWindows:
        firstAuditMode === "local_observation_vision"
          ? searchObservations
          : undefined,
    },
  );
  if (hasRequiredCharacterStates) {
    const generatedIds = new Set(candidates.map((candidate) => candidate.id));
    const missingIds = [...requiredCandidateIds].filter(
      (candidateId) => !generatedIds.has(candidateId),
    );
    if (missingIds.length) {
      throw new Error(
        `区域作息动作没有全部获得真实裁切贴片：${missingIds.join("、")}`,
      );
    }
  }
  logPerf("character-package:crop-audit-first", firstAuditStartedAt, {
    candidates: candidates.length,
    sceneId: reqBody.currentScene?.id,
    auditMode: firstAuditMode,
  });

  const materialParsed = dataUrlToBuffer(materialDataUrl);
  const materialDecoded = materialParsed
    ? await decodeImageToRgba(materialParsed.buffer)
    : null;
  const firstPassOverlayUrl = await createCharacterStateRectOverlayImage(
    materialDataUrl,
    candidates,
    {
      prefix: "character_state_first_pass_boxes",
    },
  );
  const expandedFirstPassOverlayUrl =
    await createCharacterStateRectOverlayImage(materialDataUrl, candidates, {
      prefix: "character_state_expanded_boxes",
      expanded: true,
    });
  const patchPreservationStartedAt = perfNowMs();
  const serverCroppedCandidates = materialDecoded
    ? await Promise.all(
        candidates.map(async (item: any) => {
          const patch = cropCharacterStatePatchFromMaterial(
            materialDecoded,
            item.rect,
          );
          const fragmentOverlayUrl = "";
          const cleanedPatchPng = patch.png;
          patch.cropMeta = {
            ...patch.cropMeta,
            baseSize: size,
            sceneId: reqBody.currentScene?.id,
            packageId: materialImageId,
            stateId: item.id,
            entityKind: item.entityKind,
            entityName: item.entityName || item.characterName,
            characterName: item.characterName,
            characterId: item.characterId,
            stateLabel: item.stateLabel,
            firstPass: {
              workflow:
                "single_call_overlapping_panorama_observation_detection",
              auditMode: firstAuditMode,
              auditFallbackReason: firstAuditFallbackReason.slice(0, 260),
              rectCompletenessGuard: item.rectCompletenessGuard,
            },
            secondPass: {
              workflow: "disabled_preserve_detected_subject",
              auditMode: "disabled",
              auditFallbackReason: "",
              verdict: "preserve_subject",
              notes: "逐贴片碎片删除已停用；人物完整性优先，贴片原样保存。",
              fragmentCount: 0,
              removalPaddingPx: [],
              antiAliasPx: 0,
              fragmentOverlayUrl,
              fragments: [],
            },
          };
          const patchUrl = await persistPngBuffer(
            cleanedPatchPng,
            "character_state_patch",
          );
          console.log("[character-package:crop]", {
            ...patch.cropMeta,
            savedUrl: patchUrl,
          });
          return {
            ...item,
            patchImageUrl: patchUrl,
            patchImageSize: patch.imageSize,
            patchTextureRect: patch.textureRect,
            patchCropMeta: patch.cropMeta,
            debugFragmentOverlayUrl: fragmentOverlayUrl,
          };
        }),
      )
    : candidates;

  const readGeneratedImageBuffer = async (url: string) => {
    if (!url.startsWith(`${GENERATED_IMAGE_ROUTE}/`)) return null;
    const filename = path.basename(url.slice(GENERATED_IMAGE_ROUTE.length + 1));
    try {
      return await fs.readFile(path.join(GENERATED_IMAGE_DIR, filename));
    } catch {
      return null;
    }
  };
  const fragmentOverlayBuffers = materialDecoded
    ? (
        await Promise.all(
          serverCroppedCandidates
            .map((item: any) => String(item.debugFragmentOverlayUrl || ""))
            .filter(Boolean)
            .map((url: string) => readGeneratedImageBuffer(url)),
        )
      ).filter((buffer): buffer is Buffer => Boolean(buffer))
    : [];
  const cleanedPatchBuffers = materialDecoded
    ? (
        await Promise.all(
          serverCroppedCandidates
            .map((item: any) => String(item.patchImageUrl || ""))
            .filter(Boolean)
            .map((url: string) => readGeneratedImageBuffer(url)),
        )
      ).filter((buffer): buffer is Buffer => Boolean(buffer))
    : [];
  const patchOverlayContactSheetUrl =
    fragmentOverlayBuffers.length > 0
      ? await createPatchContactSheet(
          fragmentOverlayBuffers,
          "character_state_second_pass_sheet",
        ).catch(() => "")
      : "";
  const cleanedPatchContactSheetUrl =
    cleanedPatchBuffers.length > 0
      ? await createPatchContactSheet(
          cleanedPatchBuffers,
          "character_state_cleaned_patch_sheet",
        ).catch(() => "")
      : "";
  logPerf("character-package:patch-preservation", patchPreservationStartedAt, {
    candidates: candidates.length,
    serverCropped: Boolean(materialDecoded),
    fragmentAuditOverlayUrl: patchOverlayContactSheetUrl,
    cleanedPatchContactSheetUrl,
  });

  const [cleanBackgroundOutcome, returnHotspotPlacement, directorPlan] =
    await Promise.all([
      cleanBackgroundOutcomePromise,
      returnHotspotPlacementPromise,
      directorPlanPromise,
    ]);
  if (cleanBackgroundOutcome.ok === false) throw cleanBackgroundOutcome.error;
  const cleanBackground = cleanBackgroundOutcome.value;
  logPerf("character-package:parallel-after-full-state", parallelStartedAt, {
    firstAuditCandidates: Array.isArray(firstAudit?.candidates)
      ? firstAudit.candidates.length
      : 0,
    cropCandidates: candidates.length,
    cleanBackgroundUrl: cleanBackground.url,
    firstPassOverlayUrl,
    expandedFirstPassOverlayUrl,
    searchObservationCount: searchObservations.length,
    secondPassOverlayUrl: patchOverlayContactSheetUrl,
    fragmentAuditOverlayUrl: patchOverlayContactSheetUrl,
    returnHotspotPlaced: Boolean(returnHotspotPlacement),
    directorPlan: Boolean(directorPlan),
    firstAuditMode,
  });

  logPerf("character-package:reverse-crops", parallelStartedAt, {
    candidates: candidates.length,
    good: candidates.filter((item) => item.quality === "good").length,
    workflow: "full-state-rectangle-crop-preserve-subject",
    serverCropped: Boolean(materialDecoded),
    firstAuditMode,
  });
  if (candidates.length === 0) {
    throw new Error("场景人物全状态图已生成，但没有识别出可裁切的人物动作。");
  }

  logPerf("character-package:total", totalStartedAt, {
    plannedCandidates: statePlan.candidates.length,
    firstAuditCandidates: Array.isArray(firstAudit?.candidates)
      ? firstAudit.candidates.length
      : 0,
    cropCandidates: candidates.length,
    size,
    workflow: "scene-character-layering-rectangle-crop-preserve-subject",
    firstAuditMode,
  });

  return {
    plan: {
      summary:
        statePlan.summary ||
        String(firstAudit?.notes || "场景人物分层素材").slice(0, 180),
      candidates: statePlan.candidates,
      visualCompositionBrief: sceneCompositionBrief || undefined,
    },
    materialImage: {
      id: materialImageId,
      url: materialUrl,
      prompt: fullState.prompt,
      sourceSize: fullState.sourceSize,
      createdAt: Date.now(),
      imageIndex: 0,
      size,
      ownerSceneId: reqBody.currentScene?.id,
      ownerLocationKey: reqBody.currentScene?.locationKey,
      generatedReason: "manual",
    },
    cleanBackgroundImage: {
      id: makeId("character_clean_background"),
      url: cleanBackground.url,
      prompt: cleanBackground.prompt,
      createdAt: Date.now(),
      imageIndex: 0,
      size,
      ownerSceneId: reqBody.currentScene?.id,
      ownerLocationKey: reqBody.currentScene?.locationKey,
      generatedReason: "manual",
    },
    returnHotspotPlacement,
    directorPlan,
    debugImages: {
      fullStateImageUrl: materialUrl,
      firstPassOverlayUrl,
      expandedFirstPassOverlayUrl,
      secondPassOverlayUrl: patchOverlayContactSheetUrl,
      fragmentAuditOverlayUrl: patchOverlayContactSheetUrl,
      cleanedPatchContactSheetUrl,
      cleanBackgroundUrl: cleanBackground.url,
      searchObservations: searchObservations.map((observation) => ({
        id: observation.id,
        imageIndex: observation.imageIndex,
        url: observation.debugUrl,
        sourceRect: observation.rect,
        observationSize: observation.observationSize,
      })),
      reusedExistingLayerMaterials: reuseExistingLayerMaterials,
      reusedFullStateMaterial: reuseFullStateMaterial,
      firstAuditMode,
      firstAuditFallbackReason: firstAuditFallbackReason.slice(0, 260),
      workflow: "full-state-rectangle-crop-preserve-subject",
    },
    detectedPlan: {
      summary: String(firstAudit?.notes || "").slice(0, 180),
      candidates: candidates.map((candidate) => ({
        id: candidate.id,
        entityKind: candidate.entityKind,
        entityName: candidate.entityName || candidate.characterName,
        interactionMode: candidate.interactionMode,
        characterId: candidate.characterId,
        characterName: candidate.characterName,
        stateLabel: candidate.stateLabel,
        visualDescription: candidate.description,
        placementRect: candidate.rect,
        rectCompletenessGuard: candidate.rectCompletenessGuard,
        dialogueContext: candidate.dialogueContext,
        interactionContext: candidate.interactionContext,
        initialInteractionText: candidate.initialInteractionText,
        initiallyActive: candidate.initiallyActive,
      })),
    },
    candidates: serverCroppedCandidates,
  };
}


export const REQUIRED_CHARACTER_CROP_ERROR_PREFIX =
  "区域作息动作没有全部获得真实裁切贴片：";


export function isRequiredCharacterCropError(error: unknown) {
  return String(error instanceof Error ? error.message : error).startsWith(
    REQUIRED_CHARACTER_CROP_ERROR_PREFIX,
  );
}


export async function generateSingleCharacterStatePackageWithCropRetry(reqBody: any) {
  try {
    return await generateCharacterStatePackage(reqBody);
  } catch (error) {
    if (
      reqBody?.__characterCompositionRetry === true ||
      !isRequiredCharacterCropError(error)
    ) {
      throw error;
    }
    console.warn("[character-package:composition-retry]", {
      sceneId: reqBody?.currentScene?.id,
      reason: error instanceof Error ? error.message : String(error),
    });
    return generateCharacterStatePackage({
      ...reqBody,
      gameSeed: (Number(reqBody?.gameSeed) || Date.now()) + 1,
      __characterCompositionRetry: true,
    });
  }
}


export async function generateCharacterStatePackageWithCropRetry(reqBody: any) {
  return generateBatchedCharacterPackage(reqBody, generateSingleCharacterStatePackageWithCropRetry, async (url) => {
    const parsed = dataUrlToBuffer(await resolveImageInputToDataUrl(url));
    if (!parsed) throw new Error("场景岛图片无法解码，未跳过冲突检查。");
    return parsed.buffer;
  });
}

export function registerGenerateCharacterStatePackageRoute(app: Express) {

  app.post("/api/generate-character-state-package", async (req, res) => {
    try {
      const directTransitionPackage = Boolean(
        req.body?.transitionReferenceImage?.dataUrl && !req.body?.baseImageUrl,
      );
      let result = await generateCharacterStatePackageWithCropRetry(req.body);
      if (directTransitionPackage && !result.returnHotspotPlacement) {
        console.warn("[character-package:return-route-retry]", {
          sceneId: req.body?.currentScene?.id,
        });
        result = await generateCharacterStatePackageWithCropRetry({
          ...req.body,
          gameSeed: (Number(req.body?.gameSeed) || Date.now()) + 1,
        });
      }
      if (directTransitionPackage && !result.returnHotspotPlacement) {
        throw new Error(
          "新场景没有生成可验证的来路结构，已重试一次仍无法放置返回热点。",
        );
      }
      res.json(result);
    } catch (error: any) {
      console.error("Character state package API Error:", error);
      const message = String(error?.message || "");
      const isUpstreamNetworkError =
        message.includes("character state package image edits network error") ||
        message.includes("fetch failed") ||
        message.includes("aborted");
      res.status(500).json({
        error: isUpstreamNetworkError
          ? "互动对象状态包的素材图生成暂时连接失败。请稍后重试；底层网络错误已记录在本地日志。"
          : error?.message || "互动对象状态包生成失败",
      });
    }
  });
}

export function registerGenerateCharacterStatePackagesRoute(app: Express) {

  app.post("/api/generate-character-state-packages", async (req, res) => {
    const requests = Array.isArray(req.body?.requests) ? req.body.requests : [];
    if (!requests.length) {
      res.status(400).json({ error: "没有可生成人物状态贴图的场景。" });
      return;
    }
    const sharedBody = req.body?.sharedBody || {};
    await streamConcurrentBatch(res, requests, async (request) => ({
      locationId: String(request?.locationId || ""),
      sceneId: String(request?.currentScene?.id || ""),
      name: String(
        request?.name || request?.currentScene?.title || "未命名场景",
      ),
      result: await generateCharacterStatePackageWithCropRetry({
        ...sharedBody,
        ...request,
      }),
    }));
  });
}

export function registerPlanCreatorRegionCharacterActionsRoute(app: Express) {

  app.post("/api/plan-creator-region-character-actions", async (req, res) => {
    try {
      res.json(await planCreatorRegionCharacterActions(req.body));
    } catch (error: any) {
      console.error("Creator region character action plan error:", error);
      res.status(400).json({
        error: error?.message || "区域人物规划失败",
      });
    }
  });
}
