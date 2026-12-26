/** Whoever turns the crank in the post office has the fist on it all the way round, whatever body they have, and nobody at work is drawn far from where the rules have them. */
import { beforeAll, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import type { Player, World } from '../src/sim/game';
import { LOCKS, buildIsland, landHeight, pushOut, sizeFor, withLock } from '../src/sim/island';
import { PROJECTOR, fromHouse } from '../src/sim/vaulthouse';
import { projectorAt, touchFor } from '../src/sim/vaults';
import { bodies } from './measure';
import { sameLuck } from './play';

vi.mock('../src/render/clothes', async () => { const { Texture } = await import('three'); return { clothesOf: () => [new Texture(), undefined] }; });
sameLuck();
const { Person, makeBody, bodiesReady } = await import('../src/render/person');
const { AWAY, CRANK, toilOf, winding } = await import('../src/render/toil');

const DT = 1 / 60;
// Usual, long arms, child-sized, big.
const WHO = [0, 1, 6, 7];
beforeAll(async () => {
  for (const k of WHO) makeBody(String(k));
  await bodies();
  while (!bodiesReady()) await new Promise((r) => setTimeout(r, 5));
  buildIsland(withLock(7, 'slides'), sizeFor(5));
});

const by = (x: number, z: number) => fromHouse(LOCKS[0].lamp, PROJECTOR.x + x, PROJECTOR.z + z);
/** The middle of the handle on either side, as slides.ts draws it. */
function handle(side = 1) {
  const at = by(CRANK.x + CRANK.r * Math.sin(winding.spin), side * (CRANK.z + CRANK.out));
  return new THREE.Vector3(at.x, LOCKS[0].y + PROJECTOR.y + CRANK.y + CRANK.r * Math.cos(winding.spin), at.z);
}
function friend(id: number, look: number, x: number, z: number, lantern: boolean) {
  const [at, to] = [by(x, z), projectorAt(LOCKS[0])];
  const yaw = Math.atan2(to.x - at.x, to.z - at.z);
  return {
    id, role: 'survivor', look, status: 'up', x: at.x, y: LOCKS[0].y, z: at.z, vx: 0, vy: 0, vz: 0, yaw, aim: yaw, speed: 0, hp: 3, food: 0, powder: 0, stamina: 100, tired: false, grounded: true,
    pose: 0, poseTime: 0, limp: 0, q: [0, 0, 0, 1], heldBy: -1, hiding: -1, carry: -1, grip: -1, stun: 0, windup: 0, swings: 0, hold: 0, face: 0, lantern,
  } as unknown as Player;
}
/** `secs` seconds of them; the crank turns after the people are drawn, as in view.ts. */
function play(players: Player[], secs: number, each: (persons: InstanceType<typeof Person>[], t: number) => void) {
  const world = { players, items: [], props: [], vaults: [{ lit: 0, dead: 0, off: [], got: 0, answer: [0, 1, 2] }], phase: 'play', time: 9, killerWait: 0, engine: 0, sailing: 0 } as unknown as World;
  const persons = players.map((p) => { const q = new Person(makeBody(String(p.look)), false); q.fit(); return q; });
  for (let t = 0; t < secs; t += DT) {
    for (const p of players) if (p.hold > 0) p.hold += DT;
    persons.forEach((q, i) => q.update(players[i], DT, t, { scared: 0, world }));
    winding.step = 7 * DT;
    winding.spin += winding.step;
    each(persons, t);
  }
  return persons;
}
/** Never drawn inside the desk. */
const clear = (q: InstanceType<typeof Person>) => expect(pushOut({ x: q.root.position.x, y: LOCKS[0].y, z: q.root.position.z }, 0.15, 1.2)).toBeFalsy();

it.each(WHO.flatMap((look) => [['before it', 0.4, 0.9], ['beside the desk', 1, 0.05], ['behind the desk', 0.1, -1.1]].map(([where, x, z]) => [look, where, x, z] as [number, string, number, number])))('look %i, from %s, keeps the fist on the handle', (look, _, x, z) => {
  const p = friend(0, look, x, z, look % 2 > 0);
  p.hold = DT;
  expect(touchFor({ players: [p], vaults: [{ lit: 0, dead: 0 }], time: 9 } as unknown as World, p)?.do).toBe('wind');
  let worst = 0;
  const hands = [new THREE.Vector3(), new THREE.Vector3()];
  play([p], 3.2, ([q], t) => {
    clear(q);
    if (t > 2) worst = Math.max(worst, q.fists(hands)[0].distanceTo(handle(z < 0 ? -1 : 1)));
  });
  expect(worst).toBeLessThan(0.05);
});

it('has a handle for each of two friends, and the desk for a third', () => {
  const three = [friend(0, 0, 0.4, 0.9, false), friend(1, 7, 0.2, -1.1, false), friend(2, 1, 1, 0.5, false)];
  three.forEach((p, k) => (p.hold = DT * (3 - k)));
  const hands = [new THREE.Vector3(), new THREE.Vector3()];
  const worst = [0, 0];
  play(three, 3, (q, t) => {
    if (t < 2) return;
    [1, -1].forEach((side, k) => (worst[k] = Math.max(worst[k], q[k].fists(hands)[0].distanceTo(handle(side)))));
    expect(q[2].fists(hands)[0].distanceTo(handle())).toBeGreaterThan(0.05);
  });
  expect(Math.max(...worst)).toBeLessThan(0.05);
});

/** The furthest from the rules' place in `secs` seconds. */
const off = (p: Player, world: World, secs = 2) => {
  const q = new Person(makeBody(String(p.look)), false);
  let far = 0;
  q.fit();
  for (let t = 0; t < secs; t += DT) {
    p.hold += DT;
    q.update(p, DT, t, { scared: 0, world, tend: world.players.find((o) => o !== p && o.status === 'down') });
    far = Math.max(far, Math.hypot(q.root.position.x - p.x, q.root.position.z - p.z));
  }
  return far;
};
it.each(['wind', 'pull', 'pry', 'friend'])('draws nobody further off than that: %s', (job) => {
  // The night's own things stand in the open.
  const c = { ...by(0, 0), y: LOCKS[0].y };
  if (job !== 'wind') for (let i = 1; i < 9000; i++) {
    const at = { x: Math.sin(i * 2.4) * Math.sqrt(i) * 1.1, y: 0, z: Math.cos(i * 2.4) * Math.sqrt(i) * 1.1 };
    at.y = landHeight(at.x, at.z);
    const flat = (a: number) => { const [x, z] = [at.x + Math.sin(a) * 2, at.z + Math.cos(a) * 2]; return Math.abs(landHeight(x, z) - at.y) < 0.15 && !pushOut({ x, y: at.y, z }, 0.3, 1.2); };
    if (at.y > 0.8 && [0, 1, 2, 3, 4, 5, 6].every(flat)) { Object.assign(c, at); break; }
  }
  let seen = 0;
  for (const look of [0, 6]) for (const far of [0.9, 1.35, 1.5, 1.85]) for (let a = 0.2; a < 6; a += 1.5) {
    const p = friend(0, look, 0, 0, false);
    Object.assign(p, { x: c.x + Math.sin(a) * far, z: c.z + Math.cos(a) * far, y: c.y, yaw: a + Math.PI, aim: a + Math.PI, hold: DT });
    const world = {
      players: [p, ...(job === 'friend' ? [{ ...friend(1, 1, 0, 0, false), ...c, status: 'down' }] : [])], props: [], phase: 'play', time: 99, killerWait: 0, engine: 0, sailing: 0,
      items: job === 'pull' ? [{ id: 0, kind: 'propeller', ...c, holder: -1, stuck: 3, q: [0, 0, 0, 1], vx: 0, vy: 0, vz: 0 }] : [],
      vaults: job === 'wind' ? [{ lit: 0, dead: 0, off: [], got: 0, answer: [0, 1, 2] }] : [], twist: job === 'pry' ? { name: 'drop', at: c, open: 0.3, lands: 0 } : undefined,
    } as unknown as World;
    if (toilOf(world, p, {} as never)?.is !== job) continue;
    seen++;
    expect(off(p, world)).toBeLessThan(AWAY + 0.01);
  }
  expect(seen).toBeGreaterThan(8);
});
