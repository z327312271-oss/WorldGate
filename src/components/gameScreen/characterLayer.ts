// Extracted from ../GameScreen.tsx without behavior changes.
import * as THREE from "three";
import type { PanoramaViewState } from "../PanoramaViewer";
import reimuStandeeAlert from "../../assets/reimu-standee-alert.png";
import reimuStandeeOriginal from "../../assets/reimu-standee-layer.png";
import reimuStandeeNeutral from "../../assets/reimu-standee-neutral.png";
import reimuStandeeSide from "../../assets/reimu-standee-side.png";
import reimuStandeeTalk from "../../assets/reimu-standee-talk.png";
import { radiansToDegrees, sphericalToWorldVector } from "./panoramaGeometry";
import { loadImageForCanvas } from "./regionCapture";

export type CharacterLayerPoseId = "neutral" | "alert" | "side" | "talk" | "original";

export type CharacterLayerDraft = {
  visible: boolean;
  poseId: CharacterLayerPoseId;
  yaw: number;
  pitch: number;
  distance: number;
  height: number;
  blend: number;
  shadow: number;
};

export type CharacterSceneLighting = {
  tint: [number, number, number];
  ambient: [number, number, number];
  brightness: number;
  floorBrightness: number;
  contrast: number;
  warmth: number;
  saturation: number;
};

export const defaultCharacterLayerDraft: CharacterLayerDraft = {
  visible: false,
  poseId: "neutral",
  yaw: 0,
  pitch: -0.28,
  distance: 3.2,
  height: 1.62,
  blend: 58,
  shadow: 62,
};

export const characterLayerPoses: Array<{
  id: CharacterLayerPoseId;
  label: string;
  src: string;
}> = [
  { id: "neutral", label: "稳站", src: reimuStandeeNeutral },
  { id: "alert", label: "警戒", src: reimuStandeeAlert },
  { id: "talk", label: "互动", src: reimuStandeeTalk },
  { id: "side", label: "侧身", src: reimuStandeeSide },
  { id: "original", label: "旧版", src: reimuStandeeOriginal },
];

export const defaultCharacterSceneLighting: CharacterSceneLighting = {
  tint: [1, 0.96, 0.9],
  ambient: [0.12, 0.1, 0.08],
  brightness: 0.52,
  floorBrightness: 0.42,
  contrast: 0.35,
  warmth: 0.08,
  saturation: 0.62,
};

export function mixNumber(a: number, b: number, amount: number) {
  return a + (b - a) * amount;
}

export function rgbToHsl(red: number, green: number, blue: number) {
  const max = Math.max(red, green, blue);
  const min = Math.min(red, green, blue);
  const lightness = (max + min) / 2;
  if (max === min) return { hue: 0, saturation: 0, lightness };

  const delta = max - min;
  const saturation =
    lightness > 0.5 ? delta / (2 - max - min) : delta / (max + min);
  let hue = 0;
  if (max === red) {
    hue = (green - blue) / delta + (green < blue ? 6 : 0);
  } else if (max === green) {
    hue = (blue - red) / delta + 2;
  } else {
    hue = (red - green) / delta + 4;
  }
  return { hue: hue / 6, saturation, lightness };
}

export function deriveCharacterSceneLightingFromCanvas(
  canvas: HTMLCanvasElement,
): CharacterSceneLighting | null {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;

  try {
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    let fullWeight = 0;
    let floorWeight = 0;
    let redSum = 0;
    let greenSum = 0;
    let blueSum = 0;
    let floorRedSum = 0;
    let floorGreenSum = 0;
    let floorBlueSum = 0;
    let luminanceSum = 0;
    let luminanceSquares = 0;
    let floorLuminanceSum = 0;

    for (let y = 0; y < canvas.height; y += 1) {
      const yRatio = y / Math.max(1, canvas.height - 1);
      const lowerAmount = yRatio > 0.54 ? (yRatio - 0.54) / 0.46 : 0;
      const floorRowWeight = lowerAmount > 0 ? mixNumber(0.2, 1, lowerAmount) : 0;

      for (let x = 0; x < canvas.width; x += 1) {
        const index = (y * canvas.width + x) * 4;
        const alpha = data[index + 3] / 255;
        if (alpha < 0.08) continue;

        const red = data[index] / 255;
        const green = data[index + 1] / 255;
        const blue = data[index + 2] / 255;
        const luminance = red * 0.2126 + green * 0.7152 + blue * 0.0722;
        const chroma = Math.max(red, green, blue) - Math.min(red, green, blue);
        const weight = alpha * (0.72 + Math.min(0.28, chroma * 0.6));
        const weightedLuminance = luminance * weight;

        fullWeight += weight;
        redSum += red * weight;
        greenSum += green * weight;
        blueSum += blue * weight;
        luminanceSum += weightedLuminance;
        luminanceSquares += luminance * weightedLuminance;

        if (floorRowWeight > 0) {
          const floorPixelWeight = weight * floorRowWeight;
          floorWeight += floorPixelWeight;
          floorRedSum += red * floorPixelWeight;
          floorGreenSum += green * floorPixelWeight;
          floorBlueSum += blue * floorPixelWeight;
          floorLuminanceSum += luminance * floorPixelWeight;
        }
      }
    }

    if (fullWeight <= 0) return null;

    const averageRed = redSum / fullWeight;
    const averageGreen = greenSum / fullWeight;
    const averageBlue = blueSum / fullWeight;
    const brightness = luminanceSum / fullWeight;
    const variance = Math.max(0, luminanceSquares / fullWeight - brightness * brightness);
    const contrast = Math.min(1, Math.sqrt(variance) * 2.6);
    const hsl = rgbToHsl(averageRed, averageGreen, averageBlue);
    const floorBrightness =
      floorWeight > 0 ? floorLuminanceSum / floorWeight : brightness * 0.9;
    const floorRed = floorWeight > 0 ? floorRedSum / floorWeight : averageRed;
    const floorGreen = floorWeight > 0 ? floorGreenSum / floorWeight : averageGreen;
    const floorBlue = floorWeight > 0 ? floorBlueSum / floorWeight : averageBlue;
    const warmth = Math.max(-1, Math.min(1, (averageRed - averageBlue) * 1.8));
    const tintStrength = 0.3 + Math.min(0.24, hsl.saturation * 0.36);

    return {
      tint: [
        Math.max(0.62, Math.min(1.18, mixNumber(1, averageRed / Math.max(0.08, brightness), tintStrength))),
        Math.max(0.62, Math.min(1.12, mixNumber(1, averageGreen / Math.max(0.08, brightness), tintStrength))),
        Math.max(0.62, Math.min(1.14, mixNumber(1, averageBlue / Math.max(0.08, brightness), tintStrength))),
      ],
      ambient: [
        Math.max(0, Math.min(1, floorRed)),
        Math.max(0, Math.min(1, floorGreen)),
        Math.max(0, Math.min(1, floorBlue)),
      ],
      brightness: Math.max(0, Math.min(1, brightness)),
      floorBrightness: Math.max(0, Math.min(1, floorBrightness)),
      contrast,
      warmth,
      saturation: hsl.saturation,
    };
  } catch {
    return null;
  }
}

export async function deriveCharacterSceneLighting(
  imageSrc: string,
): Promise<CharacterSceneLighting | null> {
  if (!imageSrc) return null;
  // Averaged down to 96x48 below, so the smaller delivery copy is enough.
  const image = await loadImageForCanvas(imageSrc, { master: false });
  const canvas = document.createElement("canvas");
  canvas.width = 96;
  canvas.height = 48;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  return deriveCharacterSceneLightingFromCanvas(canvas);
}

export type ThreeCharacterRuntime = {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  edge: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  character: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  shadow: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>;
  aspect: number;
  texture: THREE.Texture | null;
};

export function updateThreeCharacterRuntime(
  runtime: ThreeCharacterRuntime,
  layer: CharacterLayerDraft,
  viewState: PanoramaViewState,
  viewportWidth: number,
  viewportHeight: number,
  lighting: CharacterSceneLighting,
) {
  const width = Math.max(1, viewportWidth);
  const height = Math.max(1, viewportHeight);
  const horizontalFov = viewState.horizontalFov || Math.PI * 0.62;
  const verticalFov =
    viewState.verticalFov || horizontalFov * (height / Math.max(1, width));
  runtime.renderer.setSize(width, height, false);
  runtime.camera.aspect = width / height;
  runtime.camera.fov = radiansToDegrees(verticalFov);
  runtime.camera.updateProjectionMatrix();
  runtime.camera.position.set(0, 0, 0);
  runtime.camera.lookAt(sphericalToWorldVector(viewState.yaw, viewState.pitch, 1));

  const blendAmount = Math.max(0, Math.min(100, layer.blend)) / 100;
  const characterBrightness = Math.max(
    0.64,
    Math.min(1.08, 0.76 + lighting.brightness * 0.48 - lighting.contrast * 0.1),
  );
  const warmPush = lighting.warmth * 0.05 * blendAmount;
  const material = runtime.character.material;
  material.opacity = layer.visible ? 1 : 0;
  material.color.setRGB(
    Math.max(0.36, Math.min(1.22, mixNumber(1, lighting.tint[0], blendAmount) * characterBrightness + warmPush)),
    Math.max(0.36, Math.min(1.18, mixNumber(1, lighting.tint[1], blendAmount * 0.92) * characterBrightness)),
    Math.max(0.36, Math.min(1.18, mixNumber(1, lighting.tint[2], blendAmount) * characterBrightness - warmPush)),
  );

  const characterWidth = Math.max(0.35, layer.height * runtime.aspect);
  const horizontalSegments = 18;
  const verticalSegments = 8;
  const foot = sphericalToWorldVector(layer.yaw, layer.pitch, layer.distance);
  const right = new THREE.Vector3(Math.cos(layer.yaw), 0, Math.sin(layer.yaw));
  const positions: number[] = [];
  const edgePositions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const edgeScale = 1 + 0.018 + blendAmount * 0.02;

  for (let yIndex = 0; yIndex <= verticalSegments; yIndex += 1) {
    const v = yIndex / verticalSegments;
    for (let xIndex = 0; xIndex <= horizontalSegments; xIndex += 1) {
      const u = xIndex / horizontalSegments;
      const localX = (u - 0.5) * characterWidth;
      const localY = v * layer.height;
      const edgeLocalX = localX * edgeScale;
      const edgeLocalY = localY * (1 + blendAmount * 0.006);
      positions.push(
        foot.x + right.x * localX,
        foot.y + localY,
        foot.z + right.z * localX,
      );
      edgePositions.push(
        foot.x + right.x * edgeLocalX,
        foot.y + edgeLocalY,
        foot.z + right.z * edgeLocalX,
      );
      uvs.push(u, v);
    }
  }

  const rowLength = horizontalSegments + 1;
  for (let yIndex = 0; yIndex < verticalSegments; yIndex += 1) {
    for (let xIndex = 0; xIndex < horizontalSegments; xIndex += 1) {
      const a = yIndex * rowLength + xIndex;
      const b = a + 1;
      const c = a + rowLength;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geometry = runtime.character.geometry;
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();

  const edgeGeometry = runtime.edge.geometry;
  edgeGeometry.setAttribute("position", new THREE.Float32BufferAttribute(edgePositions, 3));
  edgeGeometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  edgeGeometry.setIndex(indices);
  edgeGeometry.computeBoundingSphere();

  runtime.edge.material.opacity = layer.visible ? 0.04 + blendAmount * 0.1 : 0;
  runtime.edge.material.color.setRGB(
    mixNumber(0.04, lighting.ambient[0], 0.58),
    mixNumber(0.04, lighting.ambient[1], 0.58),
    mixNumber(0.04, lighting.ambient[2], 0.58),
  );

  runtime.shadow.position.copy(foot);
  runtime.shadow.position.y += 0.018;
  runtime.shadow.rotation.set(-Math.PI / 2, 0, -layer.yaw);
  runtime.shadow.scale.set(
    layer.height * (0.34 + blendAmount * 0.08),
    layer.height * (0.11 + blendAmount * 0.04),
    1,
  );
  runtime.shadow.material.color.setRGB(
    mixNumber(0, lighting.ambient[0], 0.18),
    mixNumber(0, lighting.ambient[1], 0.18),
    mixNumber(0, lighting.ambient[2], 0.18),
  );
  const floorShadowBoost = Math.max(0.45, 1.16 - lighting.floorBrightness);
  runtime.shadow.material.opacity = layer.visible
    ? Math.max(0, Math.min(0.46, (layer.shadow / 185) * floorShadowBoost * (0.74 + blendAmount * 0.34)))
    : 0;

  runtime.renderer.render(runtime.scene, runtime.camera);
}
