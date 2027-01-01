import * as THREE from 'three';

export type TravelMapNode = {
  regionId: string;
  label: string;
  detail?: string;
  kind: 'district' | 'town' | 'fog' | 'road';
  status: 'available' | 'selected' | 'current' | 'passed' | 'locked' | 'next';
  interactive: boolean;
};
export type TravelMapControls = {
  nodes: TravelMapNode[];
  paths: { regionIds: string[]; status: 'available' | 'selected' | 'passed' | 'locked' }[];
  onSelect: (regionId: string) => void;
};

// Optional player overlay on the existing region map. It shares the real tile
// positions, camera and hit targets; there is no second diagram to keep in sync.
export function createTravelMapLayer(container: HTMLElement, scene: THREE.Group,
  planes: THREE.Mesh[], getControls: () => TravelMapControls) {
  const layer = document.createElement('div');
  layer.className = 'wg-travel-map-labels';
  container.append(layer);
  const centers = new Map(planes.map(p => [String(p.userData.regionId), p.position.clone()]));
  const buttons = new Map<string, HTMLButtonElement>();
  const lines = new THREE.Group();
  scene.add(lines);
  let signature = '';
  const colors = { available: 0x738780, selected: 0xf2cb7b, passed: 0x668f85, locked: 0x33443f };
  const clearLines = () => {
    for (const child of [...lines.children]) {
      const line = child as THREE.Line;
      line.geometry.dispose(); (line.material as THREE.Material).dispose(); lines.remove(line);
    }
  };
  return {
    update(camera: THREE.Camera) {
      const controls = getControls();
      const key = JSON.stringify([controls.nodes, controls.paths]);
      if (key !== signature) {
        signature = key;
        clearLines();
        const ids = new Set(controls.nodes.map(n => n.regionId));
        for (const [id, button] of buttons) if (!ids.has(id)) { button.remove(); buttons.delete(id); }
        for (const node of controls.nodes) {
          let button = buttons.get(node.regionId);
          if (!button) {
            button = document.createElement('button');
            button.type = 'button'; button.className = 'wg-travel-map-node';
            button.dataset.regionId = node.regionId;
            button.onclick = () => getControls().onSelect(node.regionId);
            layer.append(button); buttons.set(node.regionId, button);
          }
          button.dataset.kind = node.kind; button.dataset.status = node.status;
          button.disabled = !node.interactive;
          button.setAttribute('aria-label', `${node.label}${node.detail ? '，' + node.detail : ''}${node.status === 'current' ? '，你在这里' : ''}`);
          button.replaceChildren();
          const label = document.createElement('b');
          const districtSymbol: Record<string, string> = { inn: '宿', workshop: '修', radio: '台', market: '市', gate: '门' };
          label.textContent = node.kind === 'district' ? districtSymbol[node.regionId.split(':').at(-1)!] || node.label : node.label;
          button.append(label);
          if (node.kind === 'district') {
            const title = document.createElement('span'); title.className = 'wg-travel-district-title'; title.textContent = node.label; button.append(title);
          }
          if (node.detail) { const detail = document.createElement('small'); detail.textContent = node.detail; button.append(detail); }
          if (node.status === 'current') {
            label.textContent = '你';
          }
        }
        for (const path of controls.paths) {
          const points = path.regionIds.map(id => centers.get(id)).filter((p): p is THREE.Vector3 => !!p)
            .map(p => p.clone().add(new THREE.Vector3(0, .1, 0)));
          if (points.length < 2) continue;
          const material = new THREE.LineDashedMaterial({ color: colors[path.status],
            dashSize: path.status === 'selected' ? .22 : .13, gapSize: .09,
            transparent: true, opacity: path.status === 'locked' ? .3 : 1, depthTest: false });
          const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), material);
          line.computeLineDistances(); line.renderOrder = 90; lines.add(line);
        }
      }
      for (const [id, button] of buttons) {
        const center = centers.get(id);
        if (!center) { button.hidden = true; continue; }
        const p = center.clone().add(new THREE.Vector3(0, .12, 0)).project(camera);
        const x = (p.x + 1) * container.clientWidth / 2, y = (1 - p.y) * container.clientHeight / 2;
        button.hidden = p.z < -1 || p.z > 1 || x < 0 || y < 0 || x > container.clientWidth || y > container.clientHeight;
        button.style.left = `${x}px`; button.style.top = `${y}px`;
        if (button.dataset.kind === 'fog') {
          const path = controls.paths.find(path => path.regionIds.at(-1) === id && path.status !== 'passed');
          const previous = path && centers.get(path.regionIds.at(-2)!);
          const fromAbove = previous && previous.clone().project(camera).y > p.y + .04;
          button.dataset.labelSide = fromAbove ? 'below' : 'above';
        }
      }
    },
    dispose() { layer.remove(); clearLines(); scene.remove(lines); },
  };
}
