/** The camera beside walls, trunks and slopes, turned all the way round. Whole matches are in tools/eyes.mjs. */
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { Eye } from '../src/render/camera';
import { isCut } from '../src/render/cut';
import type { Player, World } from '../src/sim/game';
import { BLOCKS, DECOR, LAMPS, LOCKS, SPOTS, buildIsland, floorAt, landHeight, makeRng, sizeFor, solidsAt, withLock, type Solid } from '../src/sim/island';
import { CAGE, fromHouse, toHouse } from '../src/sim/vaulthouse';
import { drumAt } from '../src/sim/vaults';
import { Pose } from '../src/sim/move';
import { swell } from '../src/render/sea';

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
        // Behind a wall that is not drawn there is nothing it could be in.
        if (!isCut(eye.cuts, c.x, c.y, c.z)) {
          for (const o of solidsAt(c.x, c.z)) expect(gap(o, c.x, c.y, c.z)).toBeGreaterThan(0.08);
          expect(c.y).toBeGreaterThan(landHeight(c.x, c.z) + 0.1);
        }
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
          if (through * off < 0 && cut < g.width / 2 - 0.05 && !isCut(eye.cuts, cam.position.x, cam.position.y, cam.position.z)) throw new Error(`${s.kind} ${s.x.toFixed(1)} ${s.z.toFixed(1)} from ${off}: ${through.toFixed(2)}`);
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
        if (isCut(eye.cuts, cam.position.x, cam.position.y, cam.position.z)) continue;
        const c = toHouse(l, cam.position);
        expect(c.x).toBeGreaterThan(CAGE.left);
        expect(c.x).toBeLessThan(CAGE.right);
        expect(c.z).toBeGreaterThan(CAGE.back);
        expect(c.z).toBeLessThan(CAGE.front);
      }
    }
  });
  it('glides in for a clue and back out without changing the chosen view', () => {
    const eye = new Eye(cam);
    const l = LOCKS[0], at = fromHouse(l, 0, 1);
    const p = stand(at.x, at.z, l.y);
    const pose = { yaw: l.turn, pitch: 0.1, first: false };
    const world = { players: [p] } as World;
    const frame = () => eye.update(world, 0, pose, undefined, 0, 1 / 60, 0);
    frame();
    const before = cam.position.clone();
    eye.regard = { ...fromHouse(l, 0, 2), y: l.y + 1.25 };
    frame();
    expect(before.distanceTo(cam.position)).toBeLessThan(0.15);
    for (let i = 0; i < 40; i++) frame();
    expect(eye.inside).toBe(true);
    eye.regard = undefined;
    for (let i = 0; i < 10; i++) frame();
    expect(eye.inside).toBe(true);
    for (let i = 0; i < 90; i++) frame();
    expect(eye.inside).toBe(false);
    expect(pose.first).toBe(false);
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

describe('what is drawn and not solid', () => {
  beforeAll(() => buildIsland(3, sizeFor(5)));
  it('never lets a wave roll over the camera of a swimmer', () => {
    const cam = new THREE.PerspectiveCamera(60, 16 / 9, 0.06, 150), eye = new Eye(cam);
    let frames = 0, hidden = 0;
    for (let a = 0; a < 6.28; a += 0.9) {
      let r = 160;
      while (r > 0 && landHeight(Math.sin(a) * r, Math.cos(a) * r) < -1.4) r -= 0.5;
      const [x, z] = [Math.sin(a) * (r + 1), Math.cos(a) * (r + 1)], y = -1.05;
      for (const turn of [0, 1.57, 3.14, 4.71]) for (let i = 0; i < 240; i++) {
        const time = i / 30 + a * 9, yaw = a + turn;
        if (!i) eye.begin();
        eye.update({ players: [{ ...stand(x, z, y), pose: Pose.swim }] } as unknown as World, 0, { yaw, pitch: 0.05, first: false }, undefined, 0, 1 / 30, time);
        if (i < 30) continue;
        const c = cam.position, head = y + swell(x, z, time) + 1.15;
        frames++;
        if (landHeight(c.x, c.z) < 0) expect(c.y).toBeGreaterThan(swell(c.x, c.z, time) + 0.1);
        for (let k = 0.05; k < 0.95; k += 0.05) if (swell(c.x + (x - c.x) * k, c.z + (z - c.z) * k, time) > c.y + (head - c.y) * k + 0.08) { hidden++; break; }
      }
    }
    expect(hidden / frames).toBeLessThan(0.003);
  });
  it.each([['an upright phone', 390 / 844], ['a computer', 16 / 9]])('shows the chained can past your body, on %s', (_, wide) => {
    const rng = makeRng(5), [low, tall] = [[0.2, 0.6], [0.4, 1, 1.6]];
    const free = (x: number, y: number, z: number, room: number, at: number[]) => landHeight(x, z) > 0.4 && at.every((h) => solidsAt(x, z).every((o) => gap(o, x, y + h, z) > room));
    let seen = 0;
    for (let i = 0; i < 20000 && seen < 60; i++) {
      const o = BLOCKS[Math.floor(rng() * BLOCKS.length)], yaw = rng() * 6.28, far = 0.8 + rng();
      const [x, z] = [o.x + (rng() - 0.5) * 5, o.z + (rng() - 0.5) * 5], y = floorAt(x, z, landHeight(x, z) + 0.2, 0.3).y;
      const [cx, cz] = [x + Math.sin(yaw) * far, z + Math.cos(yaw) * far], cy = floorAt(cx, cz, y + 0.3, 0.3).y;
      if (Math.abs(cy - y) > 0.4 || !free(x, y, z, 0.35, tall) || !free(cx, cy, cz, 0.25, low) || !free((x + cx) / 2, y, (z + cz) / 2, 0.05, low)) continue;
      seen++;
      const cam = new THREE.PerspectiveCamera(60, wide, 0.06, 150), eye = new Eye(cam), me = stand(x, z, y);
      for (let k = 0; k < 75; k++) {
        eye.regard = k > 9 ? { x: cx, y: cy + 0.35, z: cz, low: true } : undefined;
        eye.update({ players: [me] } as unknown as World, 0, { yaw, pitch: 0.05, first: false }, undefined, 0, 1 / 30, k / 30);
      }
      const c = cam.position, can = new THREE.Vector3(cx, cy + 0.35, cz);
      for (const q of solidsAt(c.x, c.z)) expect(gap(q, c.x, c.y, c.z)).toBeGreaterThan(0.08);
      for (let k = 0; k < 1; k += 0.05) if (!eye.hidesMe(me) && c.y + (can.y - c.y) * k < y + 1.8) expect(Math.hypot(c.x + (cx - c.x) * k - x, c.z + (cz - c.z) * k - z)).toBeGreaterThan(0.4);
      cam.updateMatrixWorld();
      can.project(cam);
      expect(Math.max(Math.abs(can.x), Math.abs(can.y))).toBeLessThan(0.75);
    }
    expect(seen).toBe(60);
  });
  it('keeps clear of a lamp it goes past', () => {
    const cam = new THREE.PerspectiveCamera(60, 16 / 9, 0.06, 150), eye = new Eye(cam);
    let frames = 0, close = 0;
    for (const l of LAMPS) for (let a = 0; a < 6.28; a += 1.57) {
      const y = floorAt(l.x, l.z, l.y - 0.6, 0.3).y;
      if (l.y - y > 4) continue;
      eye.begin();
      for (let i = 0; i < 60; i++) {
        const s = -1 + i / 10;
        eye.update({ players: [stand(l.x + Math.sin(a) * s + Math.cos(a) * 0.6, l.z + Math.cos(a) * s - Math.sin(a) * 0.6, y)] } as unknown as World, 0, { yaw: a, pitch: 0.1, first: false }, undefined, 0, 1 / 30, i / 30);
        if ((eye as unknown as { indoors: number }).indoors > 0.05) continue; // Rooms have rules of their own.
        frames++;
        if (cam.position.distanceTo(new THREE.Vector3(l.x, l.y, l.z)) < 0.5) close++;
      }
    }
    expect(close / frames).toBeLessThan(0.002);
  });
});
