import { displayProfile, watchQuality } from "./displayQuality";
import { displayedPanorama } from "./panoramaDisplay";
import * as THREE from "three";
import { Cache, EquirectangularAdapter, SYSTEM } from "@photo-sphere-viewer/core";
import {
  createPanoramaLightingMaterial,
  evaluatePanoramaCelestial,
  getPanoramaFallbackTextures,
  selectPanoramaShader,
  type PanoramaLightingTextureBundle,
} from "./panoramaDayNightLighting";

// Viewer 5.14 reads localStorage during touch detection after measuring
// WebGL. Without storage the constructor otherwise returns before creating
// its navbar. Leave normal detection and WebGL limits entirely to the viewer.
function preparePrivateViewer() {
  if (typeof window === "undefined" || SYSTEM.loaded) return;
  try { void window.localStorage; return; }
  catch { /* Browser disallows persistent storage. */ }
  try { SYSTEM.load(); }
  catch (error) {
    if (!(error instanceof DOMException) || error.name !== "SecurityError"
      || !SYSTEM.isWebGLSupported || !SYSTEM.maxTextureWidth || SYSTEM.isTouchEnabled) return;
    const initial = "ontouchstart" in window || navigator.maxTouchPoints > 0;
    SYSTEM.isTouchEnabled = { initial, promise: Promise.resolve(initial) };
    SYSTEM.isIphone = /iPhone/i.test(navigator.userAgent);
    SYSTEM.loaded = true;
  }
}
preparePrivateViewer();

export interface InlinePanoramaLightingParams {
  enabled: boolean;
  totalMinutes: number;
  blend: number;
  softenBakedShadows: boolean;
  bundle: PanoramaLightingTextureBundle | null;
  charMaskTex?: THREE.Texture | null;
}

export class InlinePanoramaAdapter extends EquirectangularAdapter {
  private lightingMeshes = new Set<THREE.Mesh>();
  private lightingState: InlinePanoramaLightingParams = {
    enabled: false,
    totalMinutes: 10 * 60,
    blend: 0,
    softenBakedShadows: true,
    bundle: null,
  };

  private retired = false;
  // One previously displayed local panorama per viewer. A bitmap belongs either
  // to a live texture or to this slot, never both. No GPU texture is retained.
  private previousImage?: { blob: Blob; bitmap: ImageBitmap; flipY: boolean; premultiply: boolean };
  private previousExpiry?: ReturnType<typeof setTimeout>;

  private takePrevious = () => {
    const image = this.previousImage;
    if (image) {
      this.previousImage = undefined;
      clearTimeout(this.previousExpiry);
      window.removeEventListener("pagehide", this.clearPrevious);
    }
    return image;
  };

  private readonly stopQuality = watchQuality(() => this.clearPrevious());
  private clearPrevious = () => { this.takePrevious()?.bitmap.close(); };
  private renderTarget?: { renderer: THREE.WebGLRenderer; camera: THREE.Camera; scene: THREE.Scene };
  private lightingPreview?: THREE.ShaderMaterial;
  private pendingLighting?: Promise<void>;
  private finishLighting?: () => void;
  private hasDrawnLighting = false;

  // Compile a matching variant without changing the sphere the player is
  // turning. Hold it until the actual sphere takes ownership of the program.
  prepareLighting() {
    if (this.hasDrawnLighting || this.retired) return;
    if (this.pendingLighting) return this.pendingLighting;
    const target = this.renderTarget;
    const mesh = this.lightingMeshes.values().next().value;
    if (!target || !mesh) return;
    const { renderer, camera, scene } = target;
    if (!renderer.extensions.has("KHR_parallel_shader_compile")) return;
    const preview = createPanoramaLightingMaterial();
    this.lightingPreview = preview;
    preview.transparent = (mesh.material as THREE.Material).transparent;
    renderer.compile(new THREE.Mesh(mesh.geometry, preview), camera, scene);
    const program = renderer.properties.get(preview).currentProgram;
    if (!program?.isReady) {
      preview.dispose();
      this.lightingPreview = undefined;
      return;
    }
    this.pendingLighting = new Promise<void>(resolve => {
      let frame: number;
      const start = performance.now();
      this.finishLighting = () => {
        cancelAnimationFrame(frame);
        this.finishLighting = undefined;
        resolve();
      };
      const check = () => {
        if (renderer.getContext().isContextLost() || performance.now() - start > 1500 || program.isReady()) {
          this.finishLighting?.();
        } else frame = requestAnimationFrame(check);
      };
      frame = requestAnimationFrame(check);
    });
    return this.pendingLighting;
  }

  override destroy() {
    this.retired = true;
    this.stopQuality();
    this.clearPrevious();
    this.finishLighting?.();
    this.lightingPreview?.dispose();
    this.renderTarget = undefined;
    super.destroy();
  }

  // Passing an HTMLImageElement to WebGL can still synchronously decode the
  // full panorama, even after img.decode(). Use the already loaded bytes, never
  // a new request. Keep the viewer's canvas path for resized/blurred images.
  private async prepareUpload(texture: THREE.Texture, blob: unknown, reusable = false) {
    const image = texture?.image as HTMLImageElement | undefined;
    if (this.retired || !image?.naturalWidth || typeof createImageBitmap !== "function" || !(blob instanceof Blob)) return;
    const previous = this.previousImage;
    const flipY = texture.flipY, premultiply = texture.premultiplyAlpha;
    const reuse = reusable && previous?.blob === blob && previous.flipY === flipY && previous.premultiply === premultiply;
    let bitmap: ImageBitmap;
    try {
      // WebGL ignores UNPACK_FLIP_Y and premultiplication for ImageBitmap.
      bitmap = reuse ? this.takePrevious()!.bitmap : await createImageBitmap(blob, {
        imageOrientation: texture.flipY ? "flipY" : "from-image",
        premultiplyAlpha: texture.premultiplyAlpha ? "premultiply" : "none",
      });
    } catch {
      return; // The original image remains usable on unsupported devices.
    }
    if (this.retired || bitmap.width !== image.naturalWidth || bitmap.height !== image.naturalHeight) {
      bitmap.close();
      return;
    }
    texture.image = bitmap;
    // Retain CPU pixels for context restoration until the viewer retires the texture.
    const close = () => {
      texture.removeEventListener("dispose", close);
      if (reusable && !this.retired && displayProfile().returnMs && bitmap.width * bitmap.height <= 4096 * 2048) {
        this.clearPrevious();
        this.previousImage = { blob, bitmap, flipY, premultiply };
        this.previousExpiry = setTimeout(this.clearPrevious, displayProfile().returnMs);
        window.addEventListener("pagehide", this.clearPrevious);
      } else bitmap.close();
    };
    texture.addEventListener("dispose", close);
  }

  override async loadTexture(...args: Parameters<EquirectangularAdapter["loadTexture"]>) {
    try {
      const result = await this.loadSource(...args);
      if (!this.retired) return result;
      result.texture.dispose();
    } catch (error) {
      if (!this.retired) throw error;
    }
    // The viewer may already be detached when the bitmap or XMP reader resolves.
    throw new DOMException("Panorama closed", "AbortError");
  }

  private async loadSource(...args: Parameters<EquirectangularAdapter["loadTexture"]>) {
    const panorama = args[0];
    const src = typeof panorama === "string" ? panorama : panorama.path;
    const png = displayedPanorama(src);
    if (png) {
      // Pass the very same encoded bytes to the renderer, without a second
      // fetch/ArrayBuffer/Blob round trip. The display owns their lifetime.
      Cache.add(src, src, png.blob);
      try {
        // A canvas PNG has no XMP. Reading the entire file as text is unnecessary.
        const result = await super.loadTexture(panorama, args[1], args[2], false);
        await this.prepareUpload(result.texture, png.blob);
        return result;
      } finally {
        Cache.remove(src, src);
      }
    }
    if ((src.startsWith("data:") || src.startsWith("blob:")) && !Cache.get(src, src)) {
      const response = await fetch(src);
      if (!response.ok) throw new Error(`Panorama image load failed: ${response.status}`);
      // Buffer inline bytes before creating the Blob: streaming large Blobs can fail in the browser.
      const blob = new Blob([await response.arrayBuffer()], {
        type: response.headers.get("content-type") || "application/octet-stream",
      });
      Cache.add(src, src, blob);
    }
    const result = await super.loadTexture(...args);
    const reusable = /^\/generated-images\/scene_\d+_[0-9a-f]{16}\.jpg$/.test(src);
    await this.prepareUpload(result.texture, Cache.get(src, src), reusable);
    return result;
  }

  override createMesh(...args: Parameters<EquirectangularAdapter["createMesh"]>) {
    const mesh = super.createMesh(...args);
    const oldMaterial = mesh.material as THREE.Material;
    const shaderMaterial = createPanoramaLightingMaterial();
    mesh.material = shaderMaterial;
    oldMaterial.dispose();
    mesh.onAfterRender = (renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) => {
      this.renderTarget ??= { renderer, camera, scene };
      if (this.lightingState.enabled && this.lightingState.bundle && !this.hasDrawnLighting) {
        this.finishLighting?.();
        this.hasDrawnLighting = true;
        this.lightingPreview?.dispose();
        this.lightingPreview = undefined;
      }
    };
    this.lightingMeshes.add(mesh);
    this.syncMaterialUniforms(shaderMaterial);
    return mesh;
  }

  override setTexture(mesh: any, textureData: any) {
    const mat = mesh?.material;
    if (mat instanceof THREE.ShaderMaterial && mat.uniforms?.uAlbedoTex) {
      const tex = textureData?.texture as THREE.Texture | undefined;
      if (tex) {
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.ClampToEdgeWrapping;
        mat.uniforms.uAlbedoTex.value = tex;
        mat.needsUpdate = false;
      }
      this.syncMaterialUniforms(mat);
      return;
    }
    super.setTexture(mesh, textureData);
  }

  override setTextureOpacity(mesh: any, opacity: number) {
    const mat = mesh?.material;
    if (mat instanceof THREE.ShaderMaterial && mat.uniforms?.uOpacity) {
      mat.uniforms.uOpacity.value = opacity;
      mat.transparent = opacity < 1;
      return;
    }
    super.setTextureOpacity(mesh, opacity);
  }

  override disposeMesh(mesh: any) {
    this.lightingMeshes.delete(mesh);
    super.disposeMesh(mesh);
  }

  applyLightingState(next: InlinePanoramaLightingParams) {
    this.lightingState = next;
    for (const mesh of this.lightingMeshes) {
      if (mesh.material instanceof THREE.ShaderMaterial) {
        this.syncMaterialUniforms(mesh.material);
      }
    }
  }

  private syncMaterialUniforms(mat: THREE.ShaderMaterial) {
    const u = mat.uniforms;
    if (!u || !u.uSunDir) return;
    const state = this.lightingState;
    selectPanoramaShader(mat, Boolean(state.enabled && state.bundle));
    const fb = getPanoramaFallbackTextures();
    const celestial = evaluatePanoramaCelestial(state.totalMinutes);

    u.uSunDir.value.copy(celestial.sunDir);
    u.uMoonDir.value.copy(celestial.moonDir);
    u.uDayFactor.value = celestial.dayFactor;
    u.uTwilightFactor.value = celestial.twilightFactor;
    u.uNightFactor.value = celestial.nightFactor;
    u.uDawnBias.value = celestial.dawnBias;
    u.uTimeSec.value = celestial.minuteOfDay * 0.08;
    u.uUseRawSoft.value = state.softenBakedShadows ? 1.0 : 0.0;

    if (state.enabled && state.bundle) {
      u.uNormalTex.value = state.bundle.normalTex;
      u.uSkyMaskTex.value = state.bundle.skyMaskTex;
      u.uDepthTex.value = state.bundle.depthTex;
      u.uCharMaskTex.value = state.charMaskTex || fb.charMask;
      u.uUnderRoof.value = state.bundle.underRoof ? 1.0 : 0.0;
      u.uFollowTime.value = 1.0;
      u.uBlend.value = Math.max(0, Math.min(1, state.blend));
    } else {
      u.uNormalTex.value = fb.normal;
      u.uSkyMaskTex.value = fb.sky;
      u.uDepthTex.value = fb.depth;
      u.uCharMaskTex.value = fb.charMask;
      u.uUnderRoof.value = 0.0;
      u.uFollowTime.value = 0.0;
      u.uBlend.value = 0.0;
    }
  }
}
