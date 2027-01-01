import * as THREE from "three";
import { bodyWeights, clamp, faceWeights, mouthWeights, type Pose, type Weight } from "./motion";
import { bodySource, cropRegion, screenUv, uvScreen, type Crop, type Point } from "./picking";
import { CHARACTER_RUNTIME, CHARACTER_RUNTIME_V6, isSupportedCharacterRuntime, validateAnimationReport } from "../characterAnimationAssets";
import { decodePlaybackBank, preparePortraitTextures } from "./portraitPreparation";

export type Bank = { file: string; size: number; layers: number; decodedBytes: number; bytes: number; sha256: string };
// Cheek ellipses in the calibrated 1536px source texture, not the original portrait.
export type FaceBlush = { left: [number, number, number, number]; right: [number, number, number, number] };
export type ActorCapabilities = {
  v6: boolean;
  emotionCount: number;
  faceLayers: number;
  bodyLayers: number;
};
export type Report = {
  version: string; name: string; asset: string; runtimeBytes: number; decodedOperatorBytes: number;
  wallSeconds: number; tha3Calls: number; face: Bank; body: Bank; sourceHash: string;
  emotionCount?: number;
  /** Optional 1536x1536 static backdrop (e.g. handheld umbrella or floating shawl behind head) composited under animated body. */
  backdrop?: string;
  checkpoints?: (Pose & { name: string })[]; validation?: { weightedRgbMAE: number; alphaMAE: number }[];
};
const vertexShader = `
precision highp float;
in vec3 position;
in vec2 uv;
out vec2 vUv;
void main() { vUv=vec2(uv.x,1.0-uv.y); gl_Position=vec4(position,1.0); }`;
const common = `
precision highp float;
precision highp sampler2DArray;
in vec2 vUv;
out vec4 color;
uniform sampler2DArray bank;
uniform float bankSize;
vec4 field(vec2 uv,float layer,float part) {
  uv=clamp(uv,vec2(.5/bankSize),vec2(1.0-.5/bankSize));
  return textureLod(bank,vec3((uv.x+part)/3.0,uv.y,layer),0.0);
}
vec4 linearImageGrad(sampler2D image,vec2 uv,vec2 dx,vec2 dy) {
  return textureGrad(image,clamp(uv,vec2(0.),vec2(1.)),dx,dy);
}
`;
const faceShader = `${common}
uniform sampler2D source;
uniform sampler2D brows;
uniform vec2 eyeWeights[8];
uniform vec2 mouthWeights[2];
uniform bool hasMouthSamples;
uniform float emotionStart;
uniform float emotionFrom;
uniform float emotionTo;
uniform float emotionMix;
uniform float emotionCount;
uniform bool hasV6Extras;
uniform float happyEyesLayer;
uniform float happyEyes;
uniform float blushStrength;
uniform vec4 blushLeft;
uniform vec4 blushRight;
uniform vec3 blushColor;
float cheekMask(vec2 uv,vec4 cheek) {
  return 1.0-smoothstep(0.0,1.0,length((uv-cheek.xy)/max(cheek.zw,vec2(.0001))));
}
struct Op { vec2 f; vec4 m; vec4 b; };
Op sampleOp(vec2 uv,float layer) {
  return Op(field(uv,layer,0.0).xy,field(uv,layer,1.0),field(uv,layer,2.0));
}
// Exact Porter-Duff affine composition of an eye/mouth overlay (relative to neutral base)
// ON TOP OF the active emotion operator: prevents bias double-stacking (>1.0 white patches
// around closed eyelids during headpat or blinking) while preserving emotion mouths & brows
// at every character's exact eye/mouth vertical proportion.
Op composeOver(Op cur,Op base,Op ov,float w) {
  if(w<=0.0001) return cur;
  vec4 bm=clamp(base.m,0.,1.);
  vec4 om=clamp(ov.m,0.,1.);
  vec4 mInc=clamp(om/max(bm,vec4(0.0001)),0.,1.);
  vec4 bInc=ov.b-base.b*mInc;
  vec4 mStep=mix(vec4(1.),mInc,w);
  vec4 bStep=bInc*w;
  float cov=clamp((1.0-dot(mStep.rgb,vec3(1.0/3.0)))*2.5,0.,1.);
  vec2 addF=cur.f+(ov.f-base.f)*w;
  vec2 tgtF=base.f+(ov.f-base.f)*w;
  return Op(mix(addF,tgtF,cov),clamp(cur.m*mStep,0.,1.),cur.b*mStep+bStep);
}
void main(){
  vec2 srcDx=dFdx(vUv)*(192./512.);
  vec2 srcDy=dFdy(vUv)*(192./512.);
  vec2 browDx=dFdx(vUv)*vec2((192./128.)/emotionCount,192./128.);
  vec2 browDy=dFdy(vUv)*vec2((192./128.)/emotionCount,192./128.);
  Op baseOp=sampleOp(vUv,4.0);
  Op cur=sampleOp(vUv,emotionStart+emotionFrom);
  if(emotionMix>0.0001) {
    Op emoB=sampleOp(vUv,emotionStart+emotionTo);
    cur.f=mix(cur.f,emoB.f,emotionMix);
    cur.m=mix(cur.m,emoB.m,emotionMix);
    cur.b=mix(cur.b,emoB.b,emotionMix);
  }
  cur.m=clamp(cur.m,0.,1.);
  if(hasMouthSamples) {
    Op mouthOp=Op(vec2(0.),vec4(0.),vec4(0.));
    for(int i=0;i<2;i++) {
      float mw=mouthWeights[i].y;
      if(mw>0.0001) {
        Op s=sampleOp(vUv,mouthWeights[i].x);
        mouthOp.f+=s.f*mw; mouthOp.m+=s.m*mw; mouthOp.b+=s.b*mw;
      }
    }
    cur=composeOver(cur,baseOp,mouthOp,1.0);
  }
  Op eyeOp=Op(vec2(0.),vec4(0.),vec4(0.));
  for(int i=0;i<8;i++) {
    float ew=eyeWeights[i].y;
    if(ew>0.0001) {
      Op s=sampleOp(vUv,eyeWeights[i].x);
      eyeOp.f+=s.f*ew; eyeOp.m+=s.m*ew; eyeOp.b+=s.b*ew;
    }
  }
  cur=composeOver(cur,baseOp,eyeOp,1.0);
  if(hasV6Extras && happyEyes>0.0001) {
    Op happyOp=sampleOp(vUv,happyEyesLayer);
    cur=composeOver(cur,baseOp,happyOp,clamp(happyEyes,0.,1.));
  }
  vec2 q=vUv+cur.f*.5;
  q=clamp(q,vec2(.5/576.),vec2(1.-.5/576.));
  vec4 src=linearImageGrad(source,(vec2(160.,32.)+q*192.)/512.,srcDx,srcDy);
  vec2 browUv=(q*192.-32.)/128.;
  if(all(greaterThanEqual(browUv,vec2(0.)))&&all(lessThan(browUv,vec2(1.)))){
    float browWidth=384.0*emotionCount;
    browUv=clamp(browUv,vec2(.5/browWidth,.5/384.),vec2(1.-.5/browWidth,1.-.5/384.));
    vec4 browA=linearImageGrad(brows,vec2((browUv.x+emotionFrom)/emotionCount,browUv.y),browDx,browDy);
    src=(emotionMix>0.0001)
      ? mix(browA,linearImageGrad(brows,vec2((browUv.x+emotionTo)/emotionCount,browUv.y),browDx,browDy),emotionMix)
      : browA;
  }
  // Source-space tint follows both deformations and is not covered by the brow atlas.
  if(blushStrength>0.0) {
    vec2 sourceUv=(vec2(160.,32.)+q*192.)/512.;
    float mask=max(cheekMask(sourceUv,blushLeft),cheekMask(sourceUv,blushRight));
    src.rgb=mix(src.rgb,blushColor,mask*blushStrength*.58);
  }
  color=clamp(src*clamp(cur.m,0.,1.)+cur.b,0.,1.);
}`;
const bodyShader = `${common}
uniform sampler2D source;
uniform sampler2D backdrop;
uniform bool hasBackdrop;
uniform sampler2D face;
uniform sampler2D reference;
uniform bool showReference;
uniform vec2 weights[8];
uniform bool hasV6Tilt;
uniform float tilt;
uniform vec3 crop;
uniform vec2 imageScale;
uniform vec3 background;
uniform bool transparentOutput;
vec4 bodyField(vec2 uv,float part){
  vec4 v=vec4(0.);
  for(int i=0;i<8;i++) v+=field(uv,weights[i].x,part)*weights[i].y;
  if(hasV6Tilt && abs(tilt)>0.0001) {
    float tiltLayer=tilt<0.0?30.0:31.0;
    v+=(field(uv,tiltLayer,part)-field(uv,7.0,part))*abs(tilt);
  }
  return v;
}
vec3 toSrgb(vec3 v){
  return mix(12.92*v,1.055*pow(max(v,vec3(0.)),vec3(1./2.4))-.055,step(vec3(.0031308),v));
}
void main(){
  vec2 uv=(vUv-.5)/imageScale+.5;
  // Compute mipmap gradients in uniform control flow before any early return or branch,
  // preventing 2x2 fragment-quad derivative spikes (1x1 mipmap hairline seams) along
  // the 192/512 face-patch box and outer canvas bounds on GPU compilers that sink texture().
  vec2 uvDx=dFdx(uv)*crop.z;
  vec2 uvDy=dFdy(uv)*crop.z;
  if(any(lessThan(uv,vec2(0.)))||any(greaterThan(uv,vec2(1.)))) {color=transparentOutput?vec4(0.):vec4(background,1.);return;}
  uv=crop.xy+uv*crop.z;
  vec4 pixel;
  if(showReference) pixel=linearImageGrad(reference,uv,uvDx,uvDy);
  else {
    vec2 q=uv+bodyField(uv,0.).xy*.5;
    q=clamp(q,vec2(.5/1536.),vec2(1.-.5/1536.));
    vec2 f=(q*512.-vec2(160.,32.))/192.;
    if(all(greaterThanEqual(f,vec2(0.)))&&all(lessThan(f,vec2(1.))))
      pixel=textureLod(face,vec2(f.x,1.-f.y),0.0);
    else
      pixel=linearImageGrad(source,q,uvDx,uvDy);
    pixel=clamp(pixel*clamp(bodyField(uv,1.),0.,1.)+bodyField(uv,2.),0.,1.);
    if(hasBackdrop) {
      vec4 back=linearImageGrad(backdrop,uv,uvDx,uvDy);
      float outA=pixel.a+back.a*(1.0-pixel.a);
      vec3 outRgb=outA>0.0001?(pixel.rgb*pixel.a+back.rgb*back.a*(1.0-pixel.a))/outA:vec3(0.0);
      pixel=vec4(outRgb,outA);
    }
  }
  color=transparentOutput?vec4(toSrgb(pixel.rgb)*pixel.a,pixel.a):vec4(mix(background,toSrgb(pixel.rgb),pixel.a),1.);
}`;

function uniformsWeights(items: Weight[], length: number) {
  return Array.from({ length }, (_, i) => new THREE.Vector2(...(items[i] || [0, 0])));
}
export class ActorRenderer {
  renderer: THREE.WebGLRenderer;
  public readonly capabilities: ActorCapabilities;
  private camera = new THREE.Camera();
  private geometry = new THREE.PlaneGeometry(2, 2);
  private faceScene = new THREE.Scene();
  private bodyScene = new THREE.Scene();
  private faceMaterial: THREE.RawShaderMaterial;
  private bodyMaterial: THREE.RawShaderMaterial;
  private target = new THREE.WebGLRenderTarget(576, 576, {
    type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
    depthBuffer: false, stencilBuffer: false,
  });
  private textures: THREE.Texture[];
  private bitmaps: ImageBitmap[];
  private lastFace = "";
  private references = new Map<number, THREE.Texture>();
  private closed = false;
  private constructor(public canvas: HTMLCanvasElement, source: THREE.Texture, brows: THREE.Texture,
    face: THREE.DataArrayTexture, body: THREE.DataArrayTexture, bitmaps: ImageBitmap[], private base: string,
    transparent: boolean, capabilities: ActorCapabilities, backdrop?: THREE.Texture) {
    this.capabilities = capabilities;
    this.bitmaps = bitmaps;
    this.textures = backdrop ? [source, brows, face, body, backdrop] : [source, brows, face, body];
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: transparent, premultipliedAlpha: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    if (!this.renderer.extensions.has("EXT_color_buffer_float")) {
      this.renderer.dispose();
      throw new Error("当前设备不支持本实验需要的浮点渲染。");
    }
    const material = (fragmentShader: string, uniforms: Record<string, { value: unknown }>) =>
      new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader, fragmentShader, uniforms, depthTest: false, depthWrite: false });
    this.faceMaterial = material(faceShader, {
      bank: { value: face }, bankSize: { value: 192 }, source: { value: source }, brows: { value: brows },
      eyeWeights: { value: uniformsWeights([], 8) }, mouthWeights: { value: uniformsWeights([], 2) },
      hasMouthSamples: { value: !capabilities.v6 },
      emotionStart: { value: capabilities.v6 ? 27.0 : 34.0 },
      emotionFrom: { value: 0 }, emotionTo: { value: 0 }, emotionMix: { value: 0 },
      emotionCount: { value: capabilities.emotionCount },
      hasV6Extras: { value: capabilities.v6 },
      happyEyesLayer: { value: 35.0 },
      happyEyes: { value: 0 },
      blushStrength: { value: 0 }, blushLeft: { value: new THREE.Vector4() }, blushRight: { value: new THREE.Vector4() },
      blushColor: { value: new THREE.Color("#e87589") },
    });
    this.bodyMaterial = material(bodyShader, {
      bank: { value: body }, bankSize: { value: 128 }, source: { value: source },
      backdrop: { value: backdrop || source }, hasBackdrop: { value: Boolean(backdrop) },
      face: { value: this.target.texture },
      reference: { value: source }, showReference: { value: false }, weights: { value: uniformsWeights([], 8) },
      hasV6Tilt: { value: capabilities.bodyLayers >= 32 }, tilt: { value: 0 },
      crop: { value: new THREE.Vector3(0, 0, 1) }, imageScale: { value: new THREE.Vector2(1, 1) },
      background: { value: new THREE.Vector3(.91, .93, .92) },
      transparentOutput: { value: transparent },
    });
    this.faceScene.add(new THREE.Mesh(this.geometry, this.faceMaterial));
    this.bodyScene.add(new THREE.Mesh(this.geometry, this.bodyMaterial));
  }
  static async load(canvas: HTMLCanvasElement, base: string, report: Report, signal: AbortSignal,
    resolveFile: (name: string) => string = name => base + name, options: { transparent?: boolean } = {}) {
    if (isSupportedCharacterRuntime(report.version)) validateAnimationReport(report);
    const isV6 = report.version === CHARACTER_RUNTIME_V6 || (report.face?.layers === 36 && report.body?.layers >= 32);
    const emotionCount = isV6 ? (report.emotionCount || 8) : 3;
    const capabilities: ActorCapabilities = {
      v6: isV6,
      emotionCount,
      faceLayers: report.face.layers,
      bodyLayers: report.body.layers,
    };
    const textures: THREE.Texture[] = [], bitmaps: ImageBitmap[] = [];
    const fetchFile = async (filename: string) => {
      const response = await fetch(resolveFile(filename), { signal });
      if (!response.ok) throw new Error(`资源读取失败：${filename}`);
      return response;
    };
    const image = async (filename: string, width: number, height: number) => {
      const bitmap = await createImageBitmap(await (await fetchFile(filename)).blob(), { premultiplyAlpha: "none", colorSpaceConversion: "none" });
      if (signal.aborted) { bitmap.close(); throw new Error("Aborted"); }
      bitmaps.push(bitmap);
      if (bitmap.width !== width || bitmap.height !== height) throw new Error("人物原画规格不正确。");
      const texture = new THREE.Texture(bitmap);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.flipY = false; texture.generateMipmaps = true; texture.minFilter = THREE.LinearMipmapLinearFilter; texture.magFilter = THREE.LinearFilter;
      texture.needsUpdate = true; textures.push(texture);
      return texture;
    };
    const bank = async (info: Bank) => {
      const compressed = await (await fetchFile(info.file)).arrayBuffer();
      signal.throwIfAborted();
      const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", compressed));
      if (Array.from(digest, b => b.toString(16).padStart(2, "0")).join("") !== info.sha256) throw new Error("动作数据校验失败。");
      const decoded = await decodePlaybackBank(new Uint8Array(compressed), info.decodedBytes, signal);
      const bytes = decoded.buffer;
      if (signal.aborted) throw new Error("Aborted");
      if (bytes.byteLength !== info.decodedBytes || bytes.byteLength !== info.layers * info.size ** 2 * 24)
        throw new Error("动作数据长度不正确。");
      const texture = new THREE.DataArrayTexture(new Uint16Array(bytes), info.size * 3, info.size, info.layers);
      texture.type = THREE.HalfFloatType; texture.format = THREE.RGBAFormat;
      texture.minFilter = texture.magFilter = THREE.LinearFilter; texture.generateMipmaps = false;
      texture.needsUpdate = true; textures.push(texture);
      return texture;
    };
    const backdropFile = typeof report.backdrop === "string" && /^[a-z0-9_-]+\.webp$/i.test(report.backdrop)
      ? report.backdrop
      : undefined;
    let actor: ActorRenderer | undefined;
    try {
      const loads: Promise<THREE.Texture>[] = [
        image("source.webp", 1536, 1536),
        image("brows.webp", 384 * emotionCount, 384),
        bank(report.face),
        bank(report.body),
      ];
      if (backdropFile) loads.push(image(backdropFile, 1536, 1536));
      const settled = await Promise.allSettled(loads);
      const failure = settled.find(item => item.status === "rejected");
      if (failure?.status === "rejected") throw failure.reason;
      const values = settled.map(item => (item as PromiseFulfilledResult<THREE.Texture>).value);
      signal.throwIfAborted();
      const [source, brows, face, body, backdrop] = values as [
        THREE.Texture, THREE.Texture, THREE.DataArrayTexture, THREE.DataArrayTexture, THREE.Texture | undefined,
      ];
      actor = new ActorRenderer(canvas, source, brows, face, body, bitmaps, base, options.transparent === true, capabilities, backdrop);
      if (report.version === CHARACTER_RUNTIME || report.version === CHARACTER_RUNTIME_V6) {
        actor.renderer.compile(actor.faceScene, actor.camera);
        actor.renderer.compile(actor.bodyScene, actor.camera);
        await preparePortraitTextures(actor.renderer, source, brows, face, body, signal, backdrop);
      }
      signal.throwIfAborted();
      return actor;
    } catch (error) {
      if (actor) actor.dispose();
      else { textures.forEach(t => t.dispose()); bitmaps.forEach(b => b.close()); }
      throw error;
    }
  }
  setBlush(strength: number, cheeks: FaceBlush, colorHex?: string) {
    const u = this.faceMaterial.uniforms;
    const next = Math.max(0, Math.min(1, Number.isFinite(strength) ? strength : 0));
    const left = cheeks.left.map(n => n / 1536) as FaceBlush["left"];
    const right = cheeks.right.map(n => n / 1536) as FaceBlush["right"];
    if (colorHex) {
      const nextColor = new THREE.Color(colorHex);
      if (!u.blushColor.value.equals(nextColor)) {
        u.blushColor.value.copy(nextColor);
        this.lastFace = "";
      }
    }
    if (u.blushStrength.value !== next || !u.blushLeft.value.equals(new THREE.Vector4(...left)) ||
        !u.blushRight.value.equals(new THREE.Vector4(...right))) this.lastFace = "";
    u.blushStrength.value = next;
    u.blushLeft.value.set(...left);
    u.blushRight.value.set(...right);
  }
  clearBlush() {
    const u = this.faceMaterial.uniforms;
    if (u.blushStrength.value !== 0) {
      u.blushStrength.value = 0;
      this.lastFace = "";
    }
  }
  sourcePoint(point: Point, width: number, height: number, crop: Crop, pose: Pose): Point | null {
    const uv = screenUv(point, width, height, crop);
    if (!uv) return null;
    const bank = this.textures[3] as THREE.DataArrayTexture;
    const source = bodySource(uv, pose, bank.image.data as Uint16Array, bank.image.height, this.capabilities.bodyLayers);
    return [source[0] * 1536, source[1] * 1536];
  }
  screenPoint(source: Point, width: number, height: number, crop: Crop, pose: Pose): Point {
    const target: Point = [source[0] / 1536, source[1] / 1536];
    const uv: Point = [...target];
    const bank = this.textures[3] as THREE.DataArrayTexture;
    for (let i = 0; i < 8; i++) {
      const at = bodySource(uv, pose, bank.image.data as Uint16Array, bank.image.height, this.capabilities.bodyLayers);
      uv[0] += target[0] - at[0]; uv[1] += target[1] - at[1];
    }
    return uvScreen(uv, width, height, crop);
  }
  async reference(index: number, signal: AbortSignal) {
    if (this.references.has(index)) return;
    const response = await fetch(this.base + `reference-${index}.webp`, { signal });
    if (!response.ok) throw new Error("参考画面读取失败。");
    const bitmap = await createImageBitmap(await response.blob(), { premultiplyAlpha: "none", colorSpaceConversion: "none" });
    if (signal.aborted || this.closed) { bitmap.close(); return; }
    const texture = new THREE.Texture(bitmap); texture.colorSpace = THREE.SRGBColorSpace;
    texture.flipY = false; texture.minFilter = THREE.LinearMipmapLinearFilter; texture.magFilter = THREE.LinearFilter; texture.generateMipmaps = true; texture.needsUpdate = true;
    this.references.set(index, texture); this.textures.push(texture); this.bitmaps.push(bitmap);
  }
  render(p: Pose, width: number, height: number, crop: "full" | "face" | "head", background: string, reference = -1, mouthSamples: 3 | 7 = 7) {
    width = Math.max(1, Math.round(width)); height = Math.max(1, Math.round(height));
    const r = this.renderer;
    if (this.canvas.clientWidth !== width || this.canvas.clientHeight !== height ||
        this.canvas.width !== Math.floor(width * r.getPixelRatio()) || this.canvas.height !== Math.floor(height * r.getPixelRatio()))
      r.setSize(width, height, false);
    const maxEmotion = this.capabilities.emotionCount - 1;
    const mapEmotion = (raw: number) => {
      const idx = Math.max(0, Math.round(raw || 0));
      if (idx <= maxEmotion) return idx;
      // Graceful fallback when an 8-emotion V6 index renders on a 3-emotion V5 asset
      if (idx === 1 || idx === 2) return 1; // happy / laugh -> V5 happy
      if (idx === 4 || idx === 5) return 0; // shy / sad -> V5 neutral + blush
      return 2; // surprised / unimpressed / angry -> V5 raised/alert
    };
    const emotionFrom = mapEmotion(p.emotion);
    const emotionTo = mapEmotion(p.emotionTo ?? p.emotion);
    const emotionMix = emotionFrom === emotionTo ? 0 : clamp(p.emotionMix ?? 0);
    const happyEyes = this.capabilities.v6 ? clamp(p.happyEyes ?? 0) : 0;
    // Emotion 2 (大笑/眯眼笑) and headpat happyEyes already close eyes into ^^ crescents:
    // damp both auto-blink and eye gaze smoothly to neutral so closed lids never double-stack.
    const laughEyeCloseWeight = this.capabilities.v6
      ? (emotionFrom === 2 ? 1 - emotionMix : 0) + (emotionTo === 2 ? emotionMix : 0)
      : 0;
    const eyeCloseWeight = this.capabilities.v6 ? Math.max(happyEyes, laughEyeCloseWeight) : 0;
    const effectiveBlink = this.capabilities.v6
      ? clamp(p.blink) * (1 - eyeCloseWeight)
      : clamp(p.blink);
    const effectiveEyeX = this.capabilities.v6 ? p.eyeX * (1 - eyeCloseWeight) : p.eyeX;
    const effectiveEyeY = this.capabilities.v6 ? p.eyeY * (1 - eyeCloseWeight) : p.eyeY;
    const effectiveMouth = this.capabilities.v6 ? 0 : clamp(p.mouth);
    const key = [
      effectiveEyeX.toFixed(4), effectiveEyeY.toFixed(4), effectiveBlink.toFixed(4), effectiveMouth.toFixed(4),
      emotionFrom, emotionTo, emotionMix.toFixed(3), happyEyes.toFixed(3), mouthSamples,
    ].join(",");
    if (key !== this.lastFace) {
      this.lastFace = key;
      const facePose: Pose = { ...p, eyeX: effectiveEyeX, eyeY: effectiveEyeY, blink: effectiveBlink, mouth: effectiveMouth };
      this.faceMaterial.uniforms.eyeWeights.value = uniformsWeights(faceWeights(facePose), 8);
      if (!this.capabilities.v6) {
        this.faceMaterial.uniforms.mouthWeights.value = uniformsWeights(mouthWeights(effectiveMouth, mouthSamples), 2);
      }
      this.faceMaterial.uniforms.emotionFrom.value = emotionFrom;
      this.faceMaterial.uniforms.emotionTo.value = emotionTo;
      this.faceMaterial.uniforms.emotionMix.value = emotionMix;
      this.faceMaterial.uniforms.happyEyes.value = happyEyes;
      r.setScissorTest(false); r.setRenderTarget(this.target); r.render(this.faceScene, this.camera); r.setRenderTarget(null);
    }
    this.bodyMaterial.uniforms.weights.value = uniformsWeights(bodyWeights(p), 8);
    this.bodyMaterial.uniforms.tilt.value = this.capabilities.bodyLayers >= 32 ? clamp(p.tilt ?? 0, -1, 1) : 0;
    this.bodyMaterial.uniforms.crop.value.set(...cropRegion(crop));
    const rgb = new THREE.Color(background);
    // Background is a UI swatch: output its sRGB values directly.
    this.bodyMaterial.uniforms.background.value.set(rgb.r, rgb.g, rgb.b);
    rgb.convertLinearToSRGB(); this.bodyMaterial.uniforms.background.value.set(rgb.r, rgb.g, rgb.b);
    const compare = reference >= 0 && this.references.has(reference);
    const regions = compare ? (width >= 700
      ? [[0, 0, width / 2, height], [width / 2, 0, width / 2, height]]
      : [[0, height / 2, width, height / 2], [0, 0, width, height / 2]])
      : [[0, 0, width, height]];
    r.setScissorTest(true);
    regions.forEach(([x, y, w, h], i) => {
      r.setViewport(x, y, w, h); r.setScissor(x, y, w, h);
      this.bodyMaterial.uniforms.imageScale.value.set(Math.min(1, h / w), Math.min(1, w / h));
      this.bodyMaterial.uniforms.showReference.value = compare && i === 0;
      this.bodyMaterial.uniforms.reference.value = this.references.get(reference) || this.textures[0];
      r.render(this.bodyScene, this.camera);
    });
    r.setScissorTest(false);
  }
  dispose() {
    this.closed = true;
    this.faceMaterial.dispose(); this.bodyMaterial.dispose(); this.target.dispose(); this.geometry.dispose();
    this.textures.forEach(t => t.dispose()); this.bitmaps.forEach(b => b.close()); this.references.clear();
    this.renderer.dispose(); this.renderer.forceContextLoss();
  }
}
