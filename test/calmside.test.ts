/** Walking past trees the camera may step aside, but it goes over to the other shoulder only where nothing smaller helps. */
import * as THREE from 'three';
import { expect, it } from 'vitest';
import { Eye } from '../src/render/camera';
import type { Player, World } from '../src/sim/game';
import { DECOR, buildIsland, floorAt, isBlocked, landHeight, sizeFor } from '../src/sim/island';

/** How often it changes shoulders as he walks past a jungle tree, one every way, off the road. */
function walks(role: string): { changes: number; walks: number } {
  let [changes, walks] = [0, 0];
  DECOR.filter((d) => d.kind === 'jungle').filter((_, i) => i % 5 === 0).forEach((tree, n) => {
    const yaw = n * 2.4, [fx, fz] = [Math.sin(yaw), Math.cos(yaw)], aside = 1.3 + (n % 4) * 0.4;
    const spot = (d: number) => ({ x: tree.x + fx * d + fz * aside, z: tree.z + fz * d - fx * aside });
    for (let d = -6; d <= 6; d += 0.5) { const { x, z } = spot(d); if (landHeight(x, z) < 0.4 || isBlocked(x, z)) return; }
    walks++;
    const eye = new Eye(new THREE.PerspectiveCamera(48, 16 / 9, 0.06, 150));
    eye.begin();
    let at = 1;
    for (let t = 0; t < 150; t++) {
      const { x, z } = spot(-6 + t * 0.08);
      const p = { id: 0, x, y: floorAt(x, z, landHeight(x, z) + 0.2, 0.3).y, z, vx: 0, vy: 0, vz: 0, yaw, aim: yaw, speed: 4.8, grounded: true, role, status: 'up', hiding: -1, limp: 0, pose: 0, emote: 0, heldBy: -1, guise: -1, windup: 0 } as unknown as Player;
      eye.update({ players: [p], items: [], killerLook: 'hermit' } as unknown as World, 0, { yaw, pitch: 0.12, first: false }, undefined, 0, 1 / 60, t / 60);
      const { side } = eye as unknown as { side: number };
      if (t > 0 && Math.abs(side) > 0.2 && Math.sign(side) !== at) { at = Math.sign(side); changes++; }
    }
  });
  return { changes, walks };
}

it.each(['killer'])('stays on the shoulder of the %s', (role) => {
  // How often depends on what stands beside the trees, so four islands together: any four lie below 0.2, and near 1 without the rule.
  let [changes, all] = [0, 0];
  for (const island of [1, 2, 3, 4]) {
    buildIsland(island, sizeFor(5));
    const w = walks(role);
    changes += w.changes;
    all += w.walks;
  }
  expect(all).toBeGreaterThan(80);
  expect(changes / all).toBeLessThan(0.25);
});
