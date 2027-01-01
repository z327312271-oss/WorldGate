import { Mesh, type Camera, type MeshBasicMaterial, type MeshLambertMaterial, type Object3D, type Scene, type Texture, type WebGLRenderer } from "three";

// A saved photo view hides the entire atlas until the first return. Spread the
// actual atlas uploads and shader setup over frames while the photo is loading.
export function prepareMapReturn(renderer: WebGLRenderer, camera: Camera, scene: Scene, active: () => boolean) {
  const textures: Texture[] = [], variants = new Set<string>(), meshes: Object3D[] = [];
  const checked = new WeakSet<object>();
  let frame: number | undefined;
  let remainingChecks = 0;

  function schedule() {
    if (frame === undefined) frame = requestAnimationFrame(step);
  }
  function step() {
    frame = undefined;
    if (!active() || renderer.getContext().isContextLost()) return;
    const texture = textures.shift();
    if (texture) renderer.initTexture(texture);
    const mesh = meshes.shift();
    if (mesh) {
      renderer.compile(mesh, camera, scene);
      remainingChecks = 24;
    }
    // Three compiles both sides of transparent terrain but waits until first
    // use to reflect uniforms. Only touch a ready program, at most one per
    // frame. Older renderers can leave this step to the normal first draw.
    type Program = { isReady?: () => boolean; getUniforms?: () => unknown };
    const programs: Program[] = renderer.info.programs ?? [];
    const next = programs.find(p => !checked.has(p) && p.isReady?.());
    if (next) {
      checked.add(next);
      next.getUniforms?.();
    }
    if (textures.length || meshes.length || (--remainingChecks > 0 && programs.some(p => !checked.has(p)))) schedule();
  }
  function enqueue(key: string, mesh: Object3D) {
    if (!variants.has(key)) {
      variants.add(key);
      meshes.push(mesh);
    }
    schedule();
  }
  return {
    enqueue,
    terrain(mesh: Mesh, material: MeshLambertMaterial | MeshBasicMaterial) {
      if (!active()) return;
      if (material.map) textures.push(material.map);
      const key = [material.type, !!material.alphaMap, material.vertexColors].join();
      if (variants.has(key)) schedule();
      else enqueue(key, new Mesh(mesh.geometry, material));
    },
    dispose() {
      if (frame !== undefined) cancelAnimationFrame(frame);
      meshes.length = textures.length = 0;
    },
  };
}
