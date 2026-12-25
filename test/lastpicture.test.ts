/** The last picture when nobody got away: everybody is in it, and nothing stands before them. */
import * as THREE from 'three';
import { expect, it, vi } from 'vitest';
import { DECOR, HIDING_SPOTS, gapTo, isBlocked, landHeight, solidsAt } from '../src/sim/island';
import { moveTo, started } from './play';

vi.stubGlobal('addEventListener', () => undefined);
vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {} }));

it.each([[1280, 720, 5], [390, 844, 8]])('shows everybody round the killer in a window of %i by %i, with %i players', async (w, h, n) => {
  vi.stubGlobal('innerWidth', w);
  vi.stubGlobal('innerHeight', h);
  const { Finale } = await import('../src/render/finale');
  const { world } = started(n, 15);
  const hidden: string[] = [];
  let leaves = 0;
  const spots = HIDING_SPOTS.map((o) => ({ x: o.x + 1.4, z: o.z + 1.4 })).filter((o) => !isBlocked(o.x, o.z) && landHeight(o.x, o.z) > 0.6).slice(0, 25);
  expect(spots.length).toBeGreaterThan(15);
  spots.forEach((at, k) => {
    world.players.forEach((p, i) => {
      Object.assign(p, { role: i ? 'survivor' : 'killer', status: i ? 'ghost' : 'up', hiding: -1, yaw: k });
      moveTo(p, at.x + (i > 1 ? 30 : i), at.z);
    });
    const finale = new Finale();
    const camera = new THREE.PerspectiveCamera(60, w / h, 0.05, 300);
    camera.position.set(at.x - Math.sin(k) * 3, world.players[0].y + 2, at.z - Math.cos(k) * 3);
    const people = world.players.map(() => ({ root: new THREE.Group() })) as never;
    const step = (dt: number) => finale.step(world, 0, camera, people, new THREE.Group(), dt);
    world.phase = 'play';
    step(0);
    world.phase = 'over';
    let last = world;
    for (let t = 0; t < 9; t += 0.1) { last = step(0.1); finale.shoot(camera, t); }
    camera.updateProjectionMatrix();
    const eye = camera.position;
    for (const p of last.players) {
      const head = new THREE.Vector3(p.x, p.y + (p.role === 'killer' ? 2.1 : 1.05), p.z);
      const seen = head.clone().project(camera);
      let why = Math.abs(seen.x) > 0.98 || Math.abs(seen.y) > 0.98 ? 'outside' : '';
      const line = head.clone().sub(eye);
      for (let d = 0.3; d < line.length() - 0.3; d += 0.1) {
        const { x, y, z } = eye.clone().addScaledVector(line, d / line.length());
        if (landHeight(x, z) > y || solidsAt(x, z).some((o) => !o.thin && y > o.y0 && y < o.y1 && gapTo(o, x, z) < 0)) why ||= 'behind something';
        // A plant right on the way to them has sunk into the ground.
        for (const o of DECOR) if ((o.kind === 'fern' || o.kind === 'flower' || o.kind === 'bush') && Math.hypot(o.x - x, o.z - z) < 0.5) {
          leaves++;
          if (finale.clears?.(o.x, o.z, o.kind, o.scale) !== 1) why ||= 'behind leaves';
        }
      }
      if (why) hidden.push(`${k}: ${p.id} ${why}`);
    }
  });
  expect(leaves).toBeGreaterThan(0);
  expect(hidden).toEqual([]);
});
