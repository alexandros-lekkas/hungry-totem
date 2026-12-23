/** How often a lamp stands right before the lens of somebody who walks past it. Run by swim.mjs --lamps. */
import * as THREE from 'three';
import { Game, idleInput } from '../src/sim/game';
import { LAMPS, floorAt, sizeFor, solidsAt } from '../src/sim/island';
import { physicsReady } from '../src/sim/physics';
import { Eye } from '../src/render/camera';
export async function check(map: number) {
  await physicsReady;
  const game = new Game([{ name: 'a', bot: true, look: 0, wants: 'survivor' }, { name: 'b', bot: true, look: 1, wants: 'killer' }] as never, 1, map, undefined, sizeFor(5));
  game.world.phase = 'play';
  const n = { frames: 0, at: 0, fills: 0, jumps: 0, solid: 0 }; let most = 0, closest = 9;
  const where: Record<string, number> = {};
  for (const role of [0, 1]) { const p = game.world.players[role === 0 ? game.world.players.findIndex((q) => q.role !== 'killer') : game.world.players.findIndex((q) => q.role === 'killer')];
    for (const l of LAMPS.filter((_, i) => i % 2 === 0)) for (let a = 0; a < 6.28; a += 0.785) for (const pitch of [0.05, 0.4]) {
      const [x, z] = [l.x - Math.sin(a) * 1.2 + Math.cos(a) * 0.5, l.z - Math.cos(a) * 1.2 - Math.sin(a) * 0.5], y = floorAt(x, z, l.y - 0.6, 0.3).y;
      if (l.y - y > 4.5 || solidsAt(x, z).some((o) => o.y0 < y + 1.4 && o.y1 > y + 0.4 && Math.hypot(o.x - x, o.z - z) < 0.6 + (o.r || Math.min(o.hx, o.hz)))) continue;
      const cam = new THREE.PerspectiveCamera(48, 16 / 9, 0.06, 150), eye = new Eye(cam);
      Object.assign(p, { x, z, y, vx: 0, vy: 0, vz: 0, status: 'up', grounded: true, pose: 0, hiding: -1, limp: 0, stun: 0, stamina: 100 });
      game.world.killerWait = 0;
      let last: THREE.Vector3 | undefined; const sx = p.x, sz = p.z;
      for (let i = 0; i < 110; i++) {
        game.drive(p, { ...idleInput(a), mx: Math.sin(a), mz: Math.cos(a), yaw: a });
        eye.update(game.world, p.id, { yaw: a, pitch, first: false } as never, undefined, 0, 1 / 60, i / 60);
        cam.updateMatrixWorld();
        const c = cam.position, to = new THREE.Vector3(l.x, l.y, l.z), d = c.distanceTo(to);
        if (i < 5) continue;
        n.frames++; closest = Math.min(closest, d);
        const ahead = to.clone().project(cam), seen = Math.abs(ahead.x) < 1.2 && Math.abs(ahead.y) < 1.2 && ahead.z < 1;
        if (d < 0.6) n.at++;
        if (d < 0.9 && seen) { n.fills++; const k = `${(l.y - y).toFixed(1)} high`; where[k] = (where[k] ?? 0) + 1; }
        if (last) { const s = last.distanceTo(c) - 0.12; if (s > 0.12) n.jumps++; most = Math.max(most, s); }
        last = c.clone();
      }
      (globalThis as any).went = ((globalThis as any).went ?? []); (globalThis as any).went.push(Math.hypot(p.x - sx, p.z - sz));
    } }
  const went = (globalThis as any).went.sort((q: number, w: number) => q - w); return { walks: went.length, lamps: LAMPS.length, median: went[went.length >> 1], far: went.at(-1), map, ...n, most: +most.toFixed(2), closest: +closest.toFixed(2), where: JSON.stringify(where) };
}
