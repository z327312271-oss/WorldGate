import { Vector3, type Group, type PerspectiveCamera, type Sprite } from "three";

export type ReliefBox = { left: number; top: number; right: number; bottom: number };

// The relief renderer uses actual world-space sprites. Cap their displayed
// size at readable CSS pixels, leaving the original textures and pins intact.
export function createReliefLabelLayout() {
  const position = new Vector3();
  const taken: ReliefBox[] = [];
  return function layout(camera: PerspectiveCamera, width: number, height: number,
    markers: Iterable<Sprite>, regions: Iterable<Sprite>, controls: ReliefBox[]) {
    if (!width || !height) return;
    taken.length = 0;
    for (const box of controls) taken.push(box);
    const focal = camera.projectionMatrix.elements[5] * height / 2;
    const place = (sprite: Sprite, maxHeight: number) => {
      const texture = sprite.material.map;
      if (!sprite.visible || !texture) return;
      const scale = sprite.parent?.scale.x || 1;
      sprite.getWorldPosition(position).applyMatrix4(camera.matrixWorldInverse);
      const pixels = scale * focal / -position.z;
      position.applyMatrix4(camera.projectionMatrix);
      if (pixels <= 0 || position.z < -1 || position.z > 1) {
        sprite.material.visible = false;
        return;
      }
      const aspect = texture.image.width / texture.image.height;
      const h = Math.min(maxHeight, pixels * sprite.userData.maxLabelWidth / aspect);
      const w = h * aspect;
      const x = (position.x + 1) * width / 2, y = (1 - position.y) * height / 2;
      const left = x - w / 2, right = x + w / 2, top = y - h / 2, bottom = y + h / 2;
      const visible = left >= 0 && top >= 0 && right <= width && bottom <= height &&
        !taken.some(box => left < box.right + 4 && right + 4 > box.left && top < box.bottom + 3 && bottom + 3 > box.top);
      sprite.material.visible = visible;
      if (!visible) return;
      sprite.scale.set(w / pixels, h / pixels, 1);
      taken.push({ left, top, right, bottom });
    };
    for (const marker of markers) place(marker, 28);
    for (const region of regions) place(region, 32);
  };
}

// Only scale the four decorative meshes. The anchor and hit target are siblings.
const beaconPosition = new Vector3();
export function fitReliefBeacon(beacon: Group, camera: PerspectiveCamera, height: number) {
  beacon.getWorldPosition(beaconPosition).applyMatrix4(camera.matrixWorldInverse);
  const pixels = (beacon.parent?.scale.y || 1) * camera.projectionMatrix.elements[5] * height / (-2 * beaconPosition.z);
  // Stem and gem rise 0.56 + 0.095 * 1.28 world units above the anchor.
  beacon.scale.setScalar(pixels > 0 ? Math.min(1, 68 / (0.682 * pixels)) : 1);
}
