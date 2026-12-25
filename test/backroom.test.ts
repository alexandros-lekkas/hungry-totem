/** Whoever stands at the drums of the post office sees that there is a room behind the wall. */
import * as THREE from 'three';
import { expect, it, vi } from 'vitest';
import { VaultScene } from '../src/render/vaults';
import { Game } from '../src/sim/game';
import { LOCKS, buildIsland, clearLine, sizeFor, withLock } from '../src/sim/island';
import { physicsReady } from '../src/sim/physics';
import { DIVIDE, PANE, fromHouse } from '../src/sim/vaulthouse';

const pen: any = new Proxy({}, { get: (_, k) => (k === 'canvas' ? { width: 1, height: 1 } : k === 'measureText' ? () => ({ width: 1 }) : () => pen), set: () => true });

it('a glass shines in the wall between the rooms, with the drums as with the slides', async () => {
  await physicsReady;
  vi.stubGlobal('document', { createElement: () => ({ width: 1, height: 1, getContext: () => pen }) });
  const met = new Set<string>();
  for (let map = 1; map < 12; map++) {
    const game = new Game([{ name: 'A', bot: false, look: 0, wants: 'survivor' }, { name: 'K', bot: false, look: 1, wants: 'killer' }], 1, withLock(map, 'wheels'));
    buildIsland(withLock(map, 'wheels'), sizeFor(2));
    const [l] = LOCKS;
    const scene = new VaultScene(game.world);
    const at = fromHouse(l, DIVIDE.x + 1.6, PANE.z);
    const camera = new THREE.PerspectiveCamera();
    camera.position.set(at.x, l.y + 1.6, at.z);
    scene.update(game.world, camera, 1 / 60, 1, 0);
    scene.root.updateMatrixWorld(true);
    const panes: THREE.Mesh[] = [];
    scene.root.traverse((o) => { if (o instanceof THREE.Mesh && o.geometry instanceof THREE.PlaneGeometry && o.geometry.parameters.width === PANE.w && o.geometry.parameters.height === PANE.h) panes.push(o); });
    expect(panes.length, `${l.house} on island ${map}`).toBe(l.house === 'post office' ? 1 : 0);
    met.add(l.house ?? '');
    if (!panes.length) continue;
    expect((panes[0].material as THREE.MeshStandardMaterial).emissiveIntensity).toBeGreaterThan(0.3);
    // Not hidden in the wall: from the front room nothing stands before it.
    expect(clearLine({ ...at, y: l.y }, panes[0].getWorldPosition(new THREE.Vector3()))).toBe(true);
    expect(scene.sparks.some((s) => Math.hypot(s.x - at.x, s.z - at.z) < 1.2)).toBe(true);
  }
  expect(met.has('post office') && met.size > 1).toBe(true);
});
