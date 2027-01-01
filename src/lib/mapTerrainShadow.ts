import { Vector3, type DirectionalLight, type Mesh, type MeshBasicMaterial } from "three";

// Keep the shadow volume at the height of the one layer allowed to cast.
// Translate both ends of the light so its direction never changes.
export function positionTerrainSun(light: DirectionalLight, direction: Vector3, layerY: number) {
  light.target.position.set(0, layerY, 0);
  light.position.copy(direction).multiplyScalar(28).add(light.target.position);
}

// The sunlight camera is fixed in world space. Only the terrain planes cast
// shadows. Their geometry and textures are replaced as each tile loads.
export function createTerrainShadowTracker(light: DirectionalLight) {
  const position = new Vector3();
  const target = new Vector3();
  const previous: number[] = [];
  light.shadow.autoUpdate = false;
  const invalidate = () => { light.shadow.needsUpdate = true; };
  let active = false;
  function update(planes: readonly Mesh[], visible: boolean) {
    if (!light.castShadow || !visible) {
      active = false;
      return;
    }
    if (!active || !position.equals(light.position) || !target.equals(light.target.position)) {
      active = true;
      position.copy(light.position);
      target.copy(light.target.position);
      invalidate();
    }
    let index = 0;
    const check = (value: number) => {
      if (previous[index] !== value) {
        previous[index] = value;
        invalidate();
      }
      index++;
    };
    for (const plane of planes) {
      if (!plane.visible || !plane.castShadow) continue;
      const material = plane.material as MeshBasicMaterial;
      check(plane.id);
      check(plane.geometry.id);
      check(material.id);
      check(material.map?.id ?? -1);
      check(material.alphaMap?.id ?? -1);
      check(material.alphaTest);
      check(plane.position.x); check(plane.position.y); check(plane.position.z);
      check(plane.scale.x); check(plane.scale.y); check(plane.scale.z);
      check(plane.quaternion.x); check(plane.quaternion.y); check(plane.quaternion.z); check(plane.quaternion.w);
    }
    if (previous.length !== index) {
      previous.length = index;
      invalidate();
    }
  }
  return { update, invalidate };
}
