/** How often a wave stands between the camera and a swimmer, or over the camera. Run by swim.mjs. */
import * as THREE from 'three';
import { Game, idleInput } from '../src/sim/game';
import { landHeight, sizeFor } from '../src/sim/island';
import { physicsReady } from '../src/sim/physics';
import { Pose } from '../src/sim/move';
import { Eye } from '../src/render/camera';
import { swell } from '../src/render/sea';
export async function check(map: number) {
  await physicsReady;
  const game = new Game([{ name: 'a', bot: true, look: 0, wants: 'survivor' }, { name: 'b', bot: true, look: 1, wants: 'killer' }] as never, 1, map, undefined, sizeFor(5));
  const [p, k] = game.world.players; Object.assign(k, { x: 0, z: 0 });
  game.world.phase = 'play';
  const n = { frames: 0, hidden: 0, under: 0, wet: 0, jumps: 0, off: 0 };
  const range: number[] = [], went: number[] = [];
  for (let a = 0; a < 6.28; a += 0.9) for (const out of [2, 6, 12, 20]) {
    // The waterline this way, then so many metres further.
    let r = 160; while (r > 0 && landHeight(Math.sin(a) * r, Math.cos(a) * r) < -0.02) r -= 0.5;
    let [x, z] = [0, 0]; for (let q = r; q < r + 60; q += 0.5) { [x, z] = [Math.sin(a) * q, Math.cos(a) * q]; if (-landHeight(x, z) / 0.17 >= out) break; }
    if (-landHeight(x, z) / 0.17 < out) continue;
    for (const way of [0, 1.57, 3.14, 4.7]) {
      const cam = new THREE.PerspectiveCamera(48, 16 / 9, 0.06, 150), eye = new Eye(cam);
      Object.assign(p, { x, z, y: Math.max(landHeight(x, z), -1.35), vx: 0, vy: 0, vz: 0, status: 'up', grounded: true, pose: Pose.stand, hiding: -1, limp: 0, stamina: 100 });
      let last: THREE.Vector3 | undefined; const sx = p.x, sz = p.z;
      for (let i = 0; i < 60 * 6; i++) {
        const time = i / 60 + a * 9;
        if (i % 60 < 60) game.drive(p, { ...idleInput(a + way), mx: Math.sin(a + way) * 0.6, mz: Math.cos(a + way) * 0.6, yaw: a + way });
        if (p.pose !== Pose.swim) { last = undefined; eye.update(game.world, 0, { yaw: a + way, pitch: 0.05, first: false } as never, undefined, 0, 1 / 60, time); continue; }
        eye.update(game.world, 0, { yaw: a + way, pitch: 0.05, first: false } as never, undefined, 0, 1 / 60, time);
        if (i < 45) continue;
        const c = cam.position, up = swell(p.x, p.z, time);
        const head = new THREE.Vector3(p.x + Math.sin(a + way) * 0.35, p.y + up + 1.15, p.z + Math.cos(a + way) * 0.35);
        n.frames++;
        range.push(up);
        let cover = 0; for (let q = 0.04; q < 0.97; q += 0.04) { const [sx, sy, sz] = [c.x + (head.x - c.x) * q, c.y + (head.y - c.y) * q, c.z + (head.z - c.z) * q]; if (landHeight(sx, sz) < 0) cover = Math.max(cover, swell(sx, sz, time) - sy); }
        if (cover > 0.08) n.hidden++;
        if (landHeight(c.x, c.z) < 0 && c.y < swell(c.x, c.z, time) + 0.12) n.under++;
        // The crest rolls between: how near the water is right before the lens.
        const f = cam.getWorldDirection(new THREE.Vector3()); let wall = false; for (let q = 0.2; q < 1.2; q += 0.2) { const [sx, sy, sz] = [c.x + f.x * q, c.y + (f.y - 0.3) * q, c.z + f.z * q]; if (landHeight(sx, sz) < 0 && swell(sx, sz, time) > sy) wall = true; } if (wall) n.wet++;
        const seen = head.clone().project(cam); if (Math.abs(seen.y) > 0.92 || Math.abs(seen.x) > 0.95) n.off++;
        if (last && last.distanceTo(c) > 0.2) n.jumps++;
        last = c.clone();
      }
      went.push(Math.hypot(p.x - sx, p.z - sz));
    }
  }
  range.sort((q, w) => q - w);
  went.sort((q, w) => q - w);
  return { median: +went[went.length >> 1].toFixed(1), map, ...n, low: range[range.length >> 4], high: range[range.length - (range.length >> 4)], y: p.y };
}
