/** The camera beside walls, trunks and slopes, turned all the way round. Whole matches are in tools/eyes.mjs. */
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { Eye } from '../src/render/camera';
import type { Player, World } from '../src/sim/game';
import { BLOCKS, DECOR, LOCKS, SPOTS, buildIsland, floorAt, landHeight, makeRng, sizeFor, solidsAt, withLock, type Solid } from '../src/sim/island';
import { CAGE, fromHouse, toHouse } from '../src/sim/vaulthouse';
import { drumAt } from '../src/sim/vaults';

const gap = (o: Solid, x: number, y: number, z: number) => {
  const [dx, dz] = [x - o.x, z - o.z];
  const flat = o.r ? Math.hypot(dx, dz) - o.r : Math.max(Math.abs(dx * o.cos - dz * o.sin) - o.hx, Math.abs(dx * o.sin + dz * o.cos) - o.hz);
  return Math.max(flat, o.y0 - y, y - o.y1);
};
const stand = (x: number, z: number, y: number, role = 'survivor') => ({ id: 0, x, y, z, vx: 0, vy: 0, vz: 0, yaw: 0, aim: 0, speed: 0, grounded: true, role, status: 'up', hiding: -1, limp: 0, pose: 0, emote: 0, heldBy: -1 }) as unknown as Player;

describe.each([3, 8])('island %i', (map) => {
  const rng = makeRng(map);
  const free = (x: number, y: number, z: number, room: number) => landHeight(x, z) > 0.4 && [0.4, 1, 1.6].every((h) => solidsAt(x, z).every((o) => gap(o, x, y + h, z) > room));
  const spots: [number, number, number][] = [];
  // Every browser holds one island at a time.
  beforeAll(() => {
    buildIsland(map, sizeFor(5));
    for (let i = 0; i < 4000 && spots.length < 40; i++) {
      const o = i % 2 ? BLOCKS[Math.floor(rng() * BLOCKS.length)] : DECOR[Math.floor(rng() * DECOR.length)];
      const [x, z] = [o.x + (rng() - 0.5) * 5, o.z + (rng() - 0.5) * 5];
      const y = floorAt(x, z, landHeight(x, z) + 0.2, 0.3).y;
      if (free(x, y, z, 0.35)) spots.push([x, y, z]);
    }
  });
  it.each([['first person', true, -1], ['third person', false, -1], ['third person with a musket', false, 0]] as const)('stays in the open, %s', (_, first, carry) => {
    expect(spots.length).toBe(40);
    const cam = new THREE.PerspectiveCamera(60, 16 / 9, 0.06, 150);
    const eye = new Eye(cam);
    for (const [x, y, z] of spots) {
      const world = { players: [{ ...stand(x, z, y), carry }], items: [{ kind: 'musket' }] } as unknown as World;
      eye.begin();
      for (let i = 0; i < 120; i++) {
        const pose = { yaw: (i / 120) * Math.PI * 2, pitch: Math.sin(i / 9) * 0.5, first };
        eye.update(world, 0, pose, undefined, 0, 1 / 30, i / 30);
        const c = cam.position;
        for (const o of solidsAt(c.x, c.z)) expect(gap(o, c.x, c.y, c.z)).toBeGreaterThan(0.08);
        expect(c.y).toBeGreaterThan(landHeight(c.x, c.z) + 0.1);
        // Straight at what the mouse points at.
        const to = cam.getWorldDirection(new THREE.Vector3());
        expect(Math.abs(Math.sin(Math.atan2(to.x, to.z) - pose.yaw))).toBeLessThan(0.05);
      }
    }
  });
  it('never looks in or out through a window', () => {
    const cam = new THREE.PerspectiveCamera(60, 16 / 9, 0.06, 150);
    const eye = new Eye(cam);
    let looked = 0;
    for (const s of SPOTS) for (const g of s.gaps) {
      if (g.y0 < 0.6 || g.y0 > 1.4) continue;
      const [sn, cs] = [Math.sin(s.turn), Math.cos(s.turn)];
      for (const off of [-1.4, -0.7, 0.7, 1.4]) {
        const [a, b] = g.side ? [g.x + off, g.z] : [g.x, g.z + off];
        const [x, z] = [s.x + a * cs + b * sn, s.z - a * sn + b * cs];
        const y = floorAt(x, z, s.y + g.y0 - 0.6, 0.3).y;
        if (!free(x, y, z, 0.3)) continue;
        const world = { players: [stand(x, z, y)] } as unknown as World;
        eye.begin();
        for (let i = 0; i < 90; i++) {
          eye.update(world, 0, { yaw: (i / 90) * Math.PI * 2, pitch: 0.1, first: false }, undefined, 0, 1 / 30, i / 30);
          const [dx, dz] = [cam.position.x - s.x, cam.position.z - s.z];
          const [u, v] = [dx * cs - dz * sn, dx * sn + dz * cs];
          const [along, through] = g.side ? [v - g.z, u - g.x] : [u - g.x, v - g.z];
          const cut = Math.abs((along * off) / (off - through));
          if (through * off < 0 && cut < g.width / 2 - 0.05) throw new Error(`${s.kind} ${s.x.toFixed(1)} ${s.z.toFixed(1)} from ${off}: ${through.toFixed(2)}`);
        }
        looked++;
      }
    }
    expect(looked).toBeGreaterThan(20);
  });
  it('makes the dot true from behind: your own body aims at whoever is under it', () => {
    const cam = new THREE.PerspectiveCamera(60, 16 / 9, 0.06, 150);
    const eye = new Eye(cam);
    let seen = 0;
    for (const role of ['survivor', 'killer'] as const) for (const far of [2.2, 4, 9, 26]) for (const [x, y, z] of spots.slice(0, 20)) {
      const me = { ...stand(x, z, y), role } as Player;
      const world = { players: [me, stand(x, z + far, y)] } as unknown as World;
      eye.begin();
      const pose = { yaw: 0, pitch: 0.05, first: false };
      for (let i = 0; i < 90; i++) {
        eye.update(world, 0, pose, undefined, 0, 1 / 30, i / 30);
        // Somebody walks to where the dot is.
        world.players[1].x = cam.position.x;
      }
      const other = world.players[1];
      const off = Math.sin(Math.atan2(other.x - x, other.z - z) - pose.yaw - eye.lead.yaw) * far;
      // Only where nothing else is under the dot before them, and it is on them at all.
      const [c, to] = [cam.position, cam.getWorldDirection(new THREE.Vector3())];
      const long = (other.z - c.z) / to.z, high = c.y + to.y * long - y;
      let open = c.z < z - 1 && high > 0 && high < 2;
      for (let d = 0.5; d < long; d += 0.05) {
        const q = [c.x + to.x * d, c.y + to.y * d, c.z + to.z * d] as const;
        open &&= landHeight(q[0], q[2]) < q[1] - 0.15 && solidsAt(q[0], q[2]).every((o) => gap(o, ...q) > 0.15);
      }
      if (!open) continue;
      seen++;
      expect(Math.abs(off)).toBeLessThan(0.3);
    }
    expect(seen).toBeGreaterThan(30);
  });
});

describe('the house with the cage', () => {
  beforeAll(() => buildIsland(withLock(7), sizeFor(5)));
  const cam = new THREE.PerspectiveCamera(60, 16 / 9, 0.06, 150);
  it('stays in the cage with you', () => {
    const eye = new Eye(cam);
    const l = LOCKS[0];
    for (const [x, z] of [[2.4, -1.5], [3.1, -1.6], [3.9, -1.4], [3.9, -2.2], [4.1, -3], [2.4, -2.9]]) {
      const world = { players: [stand(fromHouse(l, x, z).x, fromHouse(l, x, z).z, l.y)] } as unknown as World;
      eye.begin();
      for (let i = 0; i < 160; i++) {
        eye.update(world, 0, { yaw: (i / 80) * Math.PI * 2, pitch: Math.sin(i / 11) * 0.5, first: false }, undefined, 0, 1 / 30, i / 30);
        const c = toHouse(l, cam.position);
        expect(c.x).toBeGreaterThan(CAGE.left);
        expect(c.x).toBeLessThan(CAGE.right);
        expect(c.z).toBeGreaterThan(CAGE.back);
        expect(c.z).toBeLessThan(CAGE.front);
      }
    }
  });
  it('stands still before the drums, straight in front of all three', () => {
    const eye = new Eye(cam);
    const l = LOCKS[0];
    const drums = { ...drumAt(l, 1), turn: l.turn };
    const spot = new THREE.Vector3();
    const p = stand(0, 0, l.y);
    for (let i = 0; i < 300; i++) {
      // Shuffling about before it, looking from one to the next, and at times just past the edge of what E would turn.
      const at = fromHouse(l, 0.95 + Math.sin(i / 25) * 0.6, 0.35 + Math.sin(i / 17) * 0.35);
      Object.assign(p, at);
      eye.regard = i % 20 < 14 ? drums : undefined;
      const yaw = Math.atan2(drums.x - p.x, drums.z - p.z) + Math.sin(i / 13) * 0.4;
      eye.update({ players: [p] } as unknown as World, 0, { yaw, pitch: 0.15, first: false }, undefined, 0, 1 / 30, i / 30);
      if (i === 60) spot.copy(cam.position);
      // Looking at the middle one from the side, that is where the dot is.
      if (i > 60) {
        const to = cam.getWorldDirection(new THREE.Vector3());
        expect(Math.abs(Math.atan2(to.x, to.z) - Math.atan2(drums.x - cam.position.x, drums.z - cam.position.z) - Math.sin(i / 13) * 0.4)).toBeLessThan(0.12);
      }
      if (i > 60) expect(spot.distanceTo(cam.position)).toBeLessThan(0.3);
    }
    const c = toHouse(l, cam.position);
    expect(Math.abs(c.x - 0.95)).toBeLessThan(0.05);
  });
});
