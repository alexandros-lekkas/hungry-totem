import * as THREE from 'three';
import { beforeAll, expect, test } from 'vitest';
import { Eye } from '../src/render/camera';
import { CUTS } from '../src/render/cut';
import { Game } from '../src/sim/game';
import { DECOR, floorAt, isBlocked, landHeight } from '../src/sim/island';
import { type Input, movePlayer } from '../src/sim/move';
import { physicsReady } from '../src/sim/physics';

beforeAll(() => physicsReady);

/** Past one tree and head on into the next: how often does the camera leap, by more than 0.15 m on top of your own way? */
test('does not leap when a survivor runs into a tree', () => {
  const was = CUTS.most;
  CUTS.most = 0;
  const game = new Game(Array.from({ length: 5 }, (_, i) => ({ name: `P${i}`, bot: false, look: i, wants: i ? 'survivor' : 'killer' })) as never, 7, 7);
  game.world.phase = 'play';
  const trees = DECOR.filter((d) => d.kind === 'jungle');
  const camera = new THREE.PerspectiveCamera(60, 1.6, 0.06, 150);
  let [leaps, all] = [0, 0];
  for (const a of trees) for (const b of trees) {
    const apart = Math.hypot(a.x - b.x, a.z - b.z);
    if (a === b || apart < 2.4 || apart > 5.5 || all >= 50) continue;
    for (const side of [-1, 1]) for (const mid of [-0.35, 0.35]) {
      const slant = (mid - 1.05 * side) / apart;
      if (Math.abs(slant) > 0.6) continue;
      const yaw = Math.atan2(b.x - a.x, b.z - a.z) - Math.asin(slant);
      const [fx, fz] = [Math.sin(yaw), Math.cos(yaw)];
      const [x, z] = [a.x - fz * 1.05 * side - fx * 5, a.z + fx * 1.05 * side - fz * 5];
      if ([0, 1, 2, 3, 4].some((d) => landHeight(x + fx * d, z + fz * d) < 0.4 || isBlocked(x + fx * d, z + fz * d))) continue;
      const p = { ...game.world.players.find((q) => q.role === 'survivor')!, x, z, y: floorAt(x, z, landHeight(x, z) + 0.5, 0.3).y, yaw, aim: yaw, vx: 0, vy: 0, vz: 0, grounded: true, limp: 0, hiding: -1, pose: 0, stamina: 1, stun: 0 };
      const input = { mx: fx, mz: fz, yaw, pitch: 0.05, sprint: true, jump: false, use: false, grab: false, first: false, tapUse: false, act: false, feed: false, drop: false, lantern: false, emote: 0 } as Input;
      const eye = new Eye(camera);
      eye.begin();
      const off: THREE.Vector3[] = [];
      let bumped = false;
      for (let t = -20; t < 130; t++) {
        if (t >= 0) movePlayer(p, input, 1 / 60, false, false);
        eye.update({ ...game.world, players: [p] }, 0, { yaw, pitch: 0.05, first: false }, undefined, 0, 1 / 60, t / 60 + 5);
        if (t < 10) continue;
        off.push(camera.position.clone().sub(new THREE.Vector3(p.x, p.y, p.z)));
        bumped ||= p.speed < 2.5;
      }
      if (!bumped) continue;
      all++;
      if (off.some((o, i) => i > 0 && i < off.length - 1 && o.clone().sub(off[i - 1].clone().add(off[i + 1]).multiplyScalar(0.5)).length() > 0.15)) leaps++;
    }
  }
  CUTS.most = was;
  expect(all).toBeGreaterThan(40);
  expect(leaps / all).toBeLessThan(0.15);
});
