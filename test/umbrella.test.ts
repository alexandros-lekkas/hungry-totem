import { expect, it } from 'vitest';
import * as THREE from 'three';
import { Eye } from '../src/render/camera';
import { MADE } from '../src/render/landmarks';
import type { World } from '../src/sim/game';
import { DECOR, buildIsland, sizeFor } from '../src/sim/island';
import { BODY } from '../src/sim/site';

it('the cloth of a beach umbrella hangs above everybody, also above a jump', () => {
  const at = MADE.umbrella().attributes.position;
  let low = 9;
  for (let i = 0; i < at.count; i++) if (Math.hypot(at.getX(i), at.getZ(i)) > 0.3) low = Math.min(low, at.getY(i));
  // A survivor is 1.6 m tall and jumps 1.3 m high. The killer is 2.55 m.
  expect(low).toBeGreaterThan(2.92);
});

it('its pole is as solid as it is drawn', () => {
  const at = MADE.umbrella().attributes.position;
  let top = 0;
  for (let i = 0; i < at.count; i++) if (Math.hypot(at.getX(i), at.getZ(i)) < 0.12) top = Math.max(top, at.getY(i));
  // The knob on top is above the cloth.
  expect(BODY.umbrella![1]).toBeGreaterThan(top - 0.3);
});

it('under a beach umbrella the cloth is never between you and the camera', () => {
  buildIsland(700, sizeFor(5));
  const all = DECOR.filter((d) => d.kind === 'umbrella');
  expect(all.length).toBeGreaterThan(0);
  const at = MADE.umbrella().attributes.position;
  const hem = Math.max(...Array.from({ length: at.count }, (_, i) => Math.hypot(at.getX(i), at.getZ(i))));
  const top = Math.max(...Array.from({ length: at.count }, (_, i) => at.getY(i))) - 0.14;
  const cam = new THREE.PerspectiveCamera(60, 16 / 9, 0.06, 150);
  let [behind, looks] = [0, 0];
  for (const u of all) for (const [r, a] of [[0.4, 0], [0.8, 2], [1.2, 4], [1.4, 1]]) {
    const p = { id: 0, x: u.x + Math.sin(a) * r, z: u.z + Math.cos(a) * r, y: u.y, vx: 0, vy: 0, vz: 0, yaw: 0, aim: 0, speed: 0, grounded: true, role: 'survivor', status: 'up', hiding: -1, limp: 0, pose: 0, poseTime: 9, stun: 0, grip: -1, carry: -1, heldBy: -1, hp: 3, look: 0 };
    const eye = new Eye(cam);
    eye.begin();
    for (let i = 0; i < 160; i++) {
      eye.update({ players: [p], items: [] } as unknown as World, 0, { yaw: i * 0.08, pitch: 0.1 + 0.5 * Math.abs(Math.sin(i / 25)), first: false }, undefined, 0, 1 / 30, i / 30);
      const c = cam.position;
      const over = (t: number) => { const [x, y, z] = [p.x + (c.x - p.x) * t, p.y + 1.3 + (c.y - p.y - 1.3) * t, p.z + (c.z - p.z) * t]; const v = Math.hypot(x - u.x, z - u.z) / hem; return v < 1 && y > u.y + top - 0.65 * v ** 1.7; };
      looks++;
      if (Array.from({ length: 40 }, (_, k) => over(k / 39)).some(Boolean)) behind++;
    }
  }
  expect(behind / looks).toBeLessThan(0.01);
});
