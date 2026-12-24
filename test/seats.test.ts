/** The start of the first night in a room: with any number of friends everybody sees themselves, and the totem once they turn to it. */
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { HostSession } from '../src/net/session';
import { Eye } from '../src/render/camera';
import { angleTo } from '../src/sim/botbody';
import { NIGHT_MAP, NIGHT_SIZE, nightSeats } from '../src/sim/firstnight';
import { TICK, idleInput, type Player } from '../src/sim/game';
import { dist, landHeight, solidsAt } from '../src/sim/island';
import { physicsReady } from '../src/sim/physics';

beforeAll(() => physicsReady);

/** Whether somebody stands between the camera and a point. */
const between = (from: THREE.Vector3, to: THREE.Vector3, p: Player) => {
  const line = new THREE.Vector2(to.x - from.x, to.z - from.z);
  const k = Math.min(1, Math.max(0, ((p.x - from.x) * line.x + (p.z - from.z) * line.y) / line.lengthSq()));
  const y = from.y + (to.y - from.y) * k;
  return Math.hypot(from.x + line.x * k - p.x, from.z + line.y * k - p.z) < 0.36 && y > p.y && y < p.y + 1.85;
};

/** Whether the land or something on it is in the way. */
const solid = (x: number, y: number, z: number) => y < landHeight(x, z) || solidsAt(x, z).some((o) => {
  const [dx, dz] = [x - o.x, z - o.z];
  return y > o.y0 && y < o.y1 && (o.r ? Math.hypot(dx, dz) < o.r : Math.abs(dx * o.cos - dz * o.sin) < o.hx && Math.abs(dx * o.sin + dz * o.cos) < o.hz);
});
const start = (n: number, me = 0) => {
  const people = Array.from({ length: n }, (_, i) => ({ name: `P${i}`, bot: false, look: i }));
  return new HostSession(nightSeats(people, true), new Map(), me, 1, () => undefined, NIGHT_MAP, undefined, undefined, NIGHT_SIZE).teach(true, () => undefined);
};

describe.each([2, 3, 4, 5, 6, 7, 8])('%i friends', (n) => {
  it('see themselves and the totem, wide and upright', () => {
    const { game } = start(n);
    const { totem } = game;
    const crowd = game.world.players.filter((p) => p.status === 'up' && p.role !== 'killer');
    for (const p of crowd.slice(0, n)) {
      // Near enough to find, too far for the first lesson to be over at once.
      expect(dist(p, totem)).toBeGreaterThan(6);
      expect(dist(p, totem)).toBeLessThan(16);
      const turn = Math.atan2(Math.sin(angleTo(p, totem) - p.aim), Math.cos(angleTo(p, totem) - p.aim));
      // Looking round stays the first lesson.
      expect(Math.abs(turn)).toBeGreaterThan(0.9);
      for (const wide of [16 / 9, 863 / 360, 390 / 844]) for (const share of [0, 0.25, 0.5, 0.75, 1]) {
        const cam = new THREE.PerspectiveCamera(60, wide, 0.06, 150);
        const eye = new Eye(cam);
        eye.begin();
        for (let i = 0; i < 30; i++) eye.update(game.world, p.id, { yaw: p.aim + turn * share, pitch: 0.05, first: false }, undefined, 0, 1 / 30, i / 30);
        const others = crowd.filter((q) => q !== p && !eye.hides(p, q));
        const covers = (x: number, y: number, z: number) => others.filter((q) => between(cam.position, new THREE.Vector3(x, y, z), q)).map((q) => q.id);
        for (const h of [0.6, 1.2, 1.7]) expect(covers(p.x, p.y + h, p.z), `seat ${p.id}, turned ${share}, wide ${wide}`).toEqual([]);
        if (share < 1) continue;
        const c = cam.position;
        const wall = Array.from({ length: 290 }, (_, i) => i / 300).some((k) => solid(c.x + (totem.x - c.x) * k, c.y + (totem.y + 0.8 - c.y) * k, c.z + (totem.z - c.z) * k));
        expect(wall, `something before the totem from seat ${p.id}, wide ${wide}`).toBe(false);
        expect(covers(totem.x, totem.y + 0.8, totem.z), `the totem from seat ${p.id}, wide ${wide}`).toEqual([]);
      }
    }
  });
});

it('from every seat it is a straight walk', () => {
  for (let me = 0; me < 8; me++) {
    const host = start(8, me);
    const p = host.game.world.players[me];
    const { x, z } = host.game.totem;
    let t = 0;
    for (; t < 8 && dist(p, { x, z }) > 3.5; t += TICK) {
      const yaw = angleTo(p, { x, z });
      host.tick({ ...idleInput(yaw), mx: Math.sin(yaw), mz: Math.cos(yaw) });
    }
    expect(t, `seat ${me}`).toBeLessThan(8);
    host.end();
  }
});

it('the friend who shows the way waits beside the totem, not before it', () => {
  const host = start(8);
  const { world, totem } = host.game;
  for (let t = 0; t < 6; t += TICK) host.tick(idleInput(world.players[0].aim));
  const guide = world.players.at(-2)!;
  for (const p of world.players.slice(0, 8)) {
    const cam = new THREE.PerspectiveCamera(60, 16 / 9, 0.06, 150);
    const eye = new Eye(cam);
    eye.begin();
    for (let i = 0; i < 30; i++) eye.update(world, p.id, { yaw: angleTo(p, totem), pitch: 0.05, first: false }, undefined, 0, 1 / 30, i / 30);
    expect(between(cam.position, new THREE.Vector3(totem.x, totem.y + 0.8, totem.z), guide), `seat ${p.id}`).toBe(false);
  }
  host.end();
});
