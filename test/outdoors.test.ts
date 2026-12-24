/** What the killer sees of himself and of the place he is in: before a house, and in the circus tent. */
import * as THREE from 'three';
import { expect, it } from 'vitest';
import { Eye } from '../src/render/camera';
import type { Player, World } from '../src/sim/game';
import { DECOR, SPOTS, buildIsland, floorAt, landHeight, sizeFor, solidsAt, type Solid } from '../src/sim/island';

const { abs, max, hypot, sin, cos, PI } = Math;
const flat = (o: Solid, x: number, z: number) => { const [dx, dz] = [x - o.x, z - o.z]; return o.r ? hypot(dx, dz) - o.r : max(abs(dx * o.cos - dz * o.sin) - o.hx, abs(dx * o.sin + dz * o.cos) - o.hz); };
const cam = new THREE.PerspectiveCamera(60, 16 / 9, 0.06, 150);
const killer = (x: number, y: number, z: number, yaw: number) => ({ players: [{ id: 0, x, y, z, vx: 0, vy: 0, vz: 0, yaw, aim: yaw, speed: 0, grounded: true, role: 'killer', status: 'up', hiding: -1, limp: 0, pose: 0, emote: 0, heldBy: -1 } as unknown as Player], items: [], killerLook: 'clown' }) as unknown as World;

it('stays in his own picture before the wall of a house, with open ground behind him', () => {
  buildIsland(2, sizeFor(5));
  let [stood, eaves] = [0, 0];
  for (const s of SPOTS) if (s.kind === 'Hospital') for (const b of s.blocks) {
    if (b.turn || b.hy < 0.2 || max(b.hx, b.hz) < 0.5 || Math.min(b.hx, b.hz) > 0.4) continue;
    const long = b.hx > b.hz, half = long ? b.hx : b.hz;
    for (const w of [-1, 1]) for (let k = -half; k <= half; k += 0.7) {
      const off = (long ? b.hz : b.hx) + 0.53;
      const [u, v] = long ? [b.x + k, b.z + w * off] : [b.x + w * off, b.z + k];
      const [x, z] = [s.x + u * cos(s.turn) + v * sin(s.turn), s.z - u * sin(s.turn) + v * cos(s.turn)];
      const y = floorAt(x, z, landHeight(x, z) + 0.8, 0.3).y;
      if (y < -0.3 || y > landHeight(x, z) + 0.6 || s.y + b.y - b.hy > y + 3.2 || s.y + b.y + b.hy < y + 0.6) continue;
      if ([0.6, 1.4, 2.3].some((h) => solidsAt(x, z).some((o) => !o.bounce && y + h > o.y0 && y + h < o.y1 && flat(o, x, z) < 0.51))) continue;
      const at = Math.atan2(long ? -w * sin(s.turn) : -w * cos(s.turn), long ? -w * cos(s.turn) : w * sin(s.turn));
      let open = true;
      for (let d = 0.9; d < 4.6 && open; d += 0.3) for (const e of [-1.6, -0.8, 0, 0.8, 1.6]) {
        const [px, pz] = [x - sin(at) * d - cos(at) * e, z - cos(at) * d + sin(at) * e];
        if (solidsAt(px, pz).some((o) => !o.bounce && o.y1 > y + 0.8 && flat(o, px, pz) < 0.05)) open = false;
      }
      if (!open) continue;
      for (const turn of [0.35]) {
        const eye = new Eye(cam);
        eye.begin();
        for (let i = 0; i < 16; i++) eye.update(killer(x, y, z, at + turn), 0, { yaw: at + turn, pitch: 0.1, first: false }, undefined, 0, 1 / 15, i / 15);
        const far = hypot(cam.position.x - x, cam.position.z - z);
        stood++;
        if (far > 2.1) { eaves++; expect(eye.pressed, `${s.kind} ${x.toFixed(1)} ${z.toFixed(1)} from ${far.toFixed(1)} m`).toBeLessThan(0.95); }
      }
    }
  }
  expect(stood).toBeGreaterThan(50);
  expect(eaves).toBeGreaterThan(50);
});

it('keeps the camera under the canvas of the circus', () => {
  buildIsland(3, sizeFor(5));
  const tent = DECOR.find((d) => d.kind === 'bigtop')!;
  let high = 0;
  for (const pitch of [0.4, 0.8]) for (const turn of [0, PI]) {
    const eye = new Eye(cam);
    eye.begin();
    for (let i = 0; i < 80; i++) {
      const a = (i / 80) * 2 * PI, yaw = -a + turn;
      const [x, z] = [tent.x + cos(a) * 9.2, tent.z + sin(a) * 9.2];
      eye.update(killer(x, floorAt(x, z, tent.y + 0.6, 0.3).y, z, yaw), 0, { yaw, pitch, first: false }, undefined, 0, 1 / 30, i / 30);
      const [r, up] = [hypot(cam.position.x - tent.x, cam.position.z - tent.z), cam.position.y - tent.y];
      // The rim hangs 4.45 m high and the cloth goes up from there, by a metre and a half in the first two.
      if (up > 3) high++;
      expect(up, `${r.toFixed(1)} m from the pole`).toBeLessThan(4.45 + 0.8 * max(0, 10.9 - r));
    }
  }
  expect(high).toBeGreaterThan(40);
});
