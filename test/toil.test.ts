/** Work that takes a while: the lantern stands on the ground, both hands are on the thing, and nothing of it tells who is who. */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import type { Player, World } from '../src/sim/game';
import { BOAT, PIER, buildIsland, floorAt, landHeight, pushOut, sizeFor } from '../src/sim/island';
import { bodies } from './measure';
import { sameLuck } from './play';

vi.mock('../src/render/clothes', async () => { const { Texture } = await import('three'); return { clothesOf: () => [new Texture(), undefined] }; });
sameLuck();
const { Person, makeBody, lookKey } = await import('../src/render/person');
const { DOWN, GRIP, SNATCH, TAP, UP, WAIT } = await import('../src/render/toil');
type Labour = InstanceType<typeof import('../src/render/toil').Labour>;

const DT = 1 / 60;
const TALL = 0.51;
const spot = { x: 0, z: 0 };
beforeAll(async () => {
  await bodies();
  buildIsland(7, sizeFor(5));
  // Level ground with nothing on it.
  const open = (x: number, z: number) => {
    for (let a = -4; a <= 4; a++) for (let b = -4; b <= 4; b++) {
      const at = { x: x + a * 0.5, y: landHeight(x + a * 0.5, z + b * 0.5), z: z + b * 0.5 };
      if (at.y < 0.8 || Math.abs(at.y - landHeight(x, z)) > 0.12 || pushOut({ ...at }, 0.3, 1.2)) return false;
    }
    return true;
  };
  for (let i = 0; i < 9000; i++) {
    const [r, a] = [Math.sqrt(i) * 1.1, i * 2.39996];
    if (open(Math.sin(a) * r, Math.cos(a) * r)) { Object.assign(spot, { x: Math.sin(a) * r, z: Math.cos(a) * r }); return; }
  }
  throw new Error('no level ground');
});

/** One person before a stuck propeller, `far` metres off, and a killer `off` metres away. */
function scene(look = 0, far = 1.4) {
  const who = (id: number, role: string, x: number, z: number) => ({
    id, role, look, status: 'up', x, y: landHeight(x, z), z, vx: 0, vy: 0, vz: 0, yaw: 0, aim: 0, speed: 0, hp: 3, food: 0, powder: 0, stamina: 100, tired: false, grounded: true,
    pose: 0, poseTime: 0, limp: 0, q: [0, 0, 0, 1], heldBy: -1, hiding: -1, carry: -1, grip: -1, stun: 0, windup: 0, swings: 0, hold: 0, face: 0, lantern: true,
  }) as unknown as Player;
  const p = who(0, 'survivor', spot.x, spot.z - far / 2);
  const killer = who(1, 'killer', spot.x, spot.z + 9);
  const jam = { id: 0, kind: 'propeller', x: spot.x, y: landHeight(spot.x, spot.z), z: spot.z + far / 2, q: [0, 0, 0, 1], holder: -1, stuck: 6, lost: 0, hot: 0 };
  const world = { players: [p, killer], items: [jam], props: [], phase: 'play', time: 10, killerWait: 0, engine: 0, sailing: 0 } as unknown as World;
  const person = new Person(makeBody(lookKey(p, 'clown')), false);
  const inside = person as unknown as { motion: { labour: Labour }; palm(s: number, v: THREE.Vector3): THREE.Vector3 };
  let time = 0;
  const run = (secs: number, each?: (t: number) => void) => {
    for (let t = 0; t < secs; t += DT) {
      if (p.hold > 0) { p.hold += DT; jam.stuck -= DT; }
      p.x += p.vx * DT; p.z += p.vz * DT;
      p.speed = Math.hypot(p.vx, p.vz);
      p.y = landHeight(p.x, p.z);
      each?.(t);
      person.update(p, DT, (time += DT), { scared: 0, world });
    }
  };
  run(0.5);
  return { p, killer, jam, world, person, run, labour: inside.motion.labour, palm: (s: number) => inside.palm(s, new THREE.Vector3()).applyMatrix4(person.root.matrixWorld) };
}
const under = (v: THREE.Vector3, y: number) => v.y - TALL - floorAt(v.x, v.z, y + 0.5, 0.05).y;

describe('hands at work', () => {
  it.each([0, 1, 2, 3, 4, 5, 6, 7])('of look %i set the lantern down and are on the thing', (look) => {
    const s = scene(look);
    s.p.hold = DT;
    s.run(1.6);
    expect(s.labour.lamp).toBe('stands');
    expect(s.person.lampOut).toBe(true);
    expect(Math.abs(under(s.person.handAt, s.p.y))).toBeLessThan(0.03);
    const at = s.person.handAt.clone();
    let [far, n] = [0, 0];
    s.run(1.6, () => {
      expect(s.person.handAt.distanceTo(at)).toBeLessThan(1e-6);
      for (const h of [0, 1]) { const v = s.palm(h); far += Math.hypot(v.y - s.jam.y - 0.46, v.z - s.jam.z); n++; }
    });
    expect(far / n).toBeLessThan(0.08);
  });

  it('take it up again once the thing is loose, and it never jumps', () => {
    const s = scene();
    s.p.hold = DT;
    s.run(2);
    s.p.hold = 0; s.p.carry = 0; s.jam.stuck = 0; s.jam.holder = 0 as never;
    const was = s.person.handAt.clone();
    let most = 0;
    s.run(WAIT + UP + 0.1, () => { most = Math.max(most, s.person.handAt.distanceTo(was)); was.copy(s.person.handAt); });
    expect(s.labour.lamp).toBe('hand');
    expect(most).toBeLessThan(0.16);
    // Both arms full: it is put away, as before.
    expect(s.person.lampOut).toBe(false);
  });

  it('pull the cord of the motor, which hangs from it to the hands', () => {
    const s = scene();
    s.jam.stuck = 0; s.jam.holder = -2;
    const [c, n] = [Math.sin(PIER.yaw), Math.cos(PIER.yaw)];
    // On the pier beside it.
    Object.assign(s.p, { x: BOAT.x - 1.8 * c - 2.1 * n, z: BOAT.z - 1.8 * n + 2.1 * c, y: 1.3 });
    const on = new THREE.Scene();
    on.add(s.person.root);
    s.p.hold = DT;
    s.run(1.5);
    expect(s.labour.now?.is).toBe('cord');
    const cord = on.children.find((o) => o !== s.person.root) as THREE.Mesh;
    expect(cord.visible).toBe(true);
    expect(Math.hypot(cord.position.x - BOAT.x, cord.position.z - BOAT.z)).toBeLessThan(3.5);
    const at = cord.geometry.getAttribute('position');
    const end = new THREE.Vector3().fromBufferAttribute(at, at.count - 1).add(cord.position);
    expect(Math.min(end.distanceTo(s.palm(0)), end.distanceTo(s.palm(1)))).toBeLessThan(0.2);
    s.p.hold = 0;
    s.run(0.1);
    expect(cord.visible).toBe(false);
  });

  it('snatch it up when they run', () => {
    const s = scene();
    s.p.hold = DT;
    s.run(TAP + DOWN + GRIP);
    s.p.hold = 0; s.p.vz = -5; s.p.yaw = Math.PI;
    s.run(SNATCH + 0.06);
    expect(s.labour.lamp).toBe('hand');
    expect(s.person.lampOut).toBe(true);
    s.run(0.6);
    expect(s.person.handAt.distanceTo(new THREE.Vector3(s.p.x, s.p.y + 0.7, s.p.z))).toBeLessThan(0.7);
  });

  it('are where the rules have them as soon as the killer swings', () => {
    const s = scene(0, 1.38);
    s.p.hold = DT;
    s.run(1.6);
    expect(Math.hypot(s.person.root.position.x - s.p.x, s.person.root.position.z - s.p.z)).toBeGreaterThan(0.4);
    s.killer.z = s.p.z + 3;
    s.killer.windup = 0.6;
    s.run(0.5);
    expect(Math.hypot(s.person.root.position.x - s.p.x, s.person.root.position.z - s.p.z)).toBeLessThan(0.1);
  });

  it('leave the lantern where it is for a tap, and look the same for a traitor', () => {
    const s = scene();
    s.p.hold = DT;
    s.run(0.08);
    s.p.hold = 0;
    s.run(0.5);
    expect(s.labour.lamp).toBe('hand');
    const [a, b] = [scene(), scene()];
    b.p.role = 'traitor';
    for (const o of [a, b]) { o.p.hold = DT; o.run(1.5); }
    expect(b.person.handAt.distanceTo(a.person.handAt)).toBeLessThan(1e-6);
    // A confession has no thing to work on: nothing here tells it from any other.
    a.jam.stuck = b.jam.stuck = 0;
    for (const o of [a, b]) o.run(0.6);
    expect([a.labour.now, b.labour.now]).toEqual([undefined, undefined]);
  });
});
