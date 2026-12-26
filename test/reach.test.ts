/** Whoever picks up a part is seen to do it: the hands go down to it, it leaves the ground in them, and it comes round the body, never through it. */
import { beforeAll, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import type { Player, World } from '../src/sim/game';
import './measure';
import { sameLuck } from './play';

vi.mock('../src/render/clothes', async () => { const { Texture } = await import('three'); return { clothesOf: () => [new Texture(), undefined] }; });
sameLuck();
const { Person, bodiesReady, makeBody } = await import('../src/render/person');
const { AWAY } = await import('../src/render/toil');
const { makeItem, thingsReady } = await import('../src/render/models');
const { Motion } = await import('../src/render/motion');

const DT = 1 / 60;
beforeAll(async () => {
  Motion.ground = () => 0;
  for (const k of ['0', '7']) makeBody(k as '0');
  await thingsReady;
  while (!bodiesReady()) await new Promise((r) => setTimeout(r, 5));
});

/** A part that far away, `angle` from where they look. `slow`: pictures between knowing that they carry and seeing it go. `up`: it lies that much higher. `falls`: how high their feet are, by the time since. */
function picks(who: string, far: number, angle: number, speed: number, slow = 0, kind: 'battery' | 'fuel can' = 'battery', up = 0, falls: (t: number) => number = () => 0) {
  const p = {
    id: 0, role: 'survivor', look: Number(who), status: 'up', x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: speed, yaw: 0, aim: 0, speed, hp: 3, food: 0, powder: 0, stamina: 100, tired: false,
    grounded: true, pose: 0, poseTime: 0, limp: 0, q: [0, 0, 0, 1], heldBy: -1, hiding: -1, carry: -1, grip: -1, stun: 0, windup: 0, swings: 0, hold: 0, face: 0, lantern: true,
  } as unknown as Player;
  const world = { players: [p], props: [], items: [], sounds: [], out: 0 } as unknown as World;
  const person = new Person(makeBody(who as '0'), false);
  const inner = person as unknown as { palm(s: number, out: THREE.Vector3): THREE.Vector3; girth: { fist: number } };
  const thing = makeItem(kind);
  const box = new THREE.Box3().setFromObject(thing);
  const [lay, palm, near] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const seen: { away: number; t: number; gone: number; hands: number[]; middle: number; y: number }[] = [];
  for (let n = 0; n < 60 + slow + 54; n++) {
    p.z += speed * DT;
    p.y = falls(Math.max(0, (n - 60 - slow) * DT));
    if (n === 60) { p.carry = 0; }
    if (n === 60 + slow) { thing.position.set(p.x + far * Math.sin(angle), 0.02 + up, p.z + far * Math.cos(angle)); thing.rotation.y = 0.7; lay.copy(thing.position); }
    person.update(p, DT, n * DT, { scared: 0, world });
    if (n < 60 + slow) { if (n >= 60) { const [l, r] = [0, 1].map((s) => inner.palm(s, palm).y); seen.push({ away: 0, t: -1, gone: 0, hands: [l, r], middle: 9, y: 0 }); } continue; }
    person.hold(thing, p.yaw, kind);
    thing.updateMatrixWorld(true);
    const hands = [0, 1].map((s) => {
      inner.palm(s, palm).applyMatrix4(person.root.matrixWorld);
      return Math.max(0, box.clampPoint(thing.worldToLocal(near.copy(palm)), new THREE.Vector3()).applyMatrix4(thing.matrixWorld).distanceTo(palm) - inner.girth.fist);
    });
    seen.push({ away: Math.hypot(person.root.position.x - p.x, person.root.position.z - p.z), t: (n - 60 - slow) * DT, gone: thing.position.distanceTo(lay), hands, middle: Math.hypot(thing.position.x - person.root.position.x, thing.position.z - person.root.position.z), y: thing.position.y });
  }
  return seen;
}
const WHERE: Record<string, number> = { ahead: 0.1, beside: 1.57, 'on the other side': -1.57, behind: 3 };

it.each(['0', '7'].flatMap((who) => Object.keys(WHERE).map((at) => [who, at] as const)))('%s, standing, has both hands on a part %s when it goes', (who, at) => {
  const seen = picks(who, 1.1, WHERE[at], 0);
  const off = seen.filter((s) => s.gone > 0.02);
  expect(off[0].t).toBeLessThan(0.45);
  for (const s of off) for (const h of s.hands) expect(h).toBeLessThan(0.1);
  expect(Math.min(...seen.map((s) => s.middle))).toBeGreaterThan(0.3);
  expect(Math.min(...seen.map((s) => s.y))).toBeGreaterThan(-0.05);
});

it.each(['0', '7'].flatMap((who) => Object.keys(WHERE).map((at) => [who, at] as const)))('%s, running, catches a part %s with one hand first', (who, at) => {
  const seen = picks(who, 1.2, WHERE[at], 5);
  const off = seen.filter((s) => s.gone > 0.02);
  expect(off[0].t).toBeLessThan(0.3);
  // Half a metre is all they may hang back for it.
  expect(Math.min(...off[0].hands)).toBeLessThan(0.2);
  for (const s of seen.filter((o) => o.t > 0.4)) for (const h of s.hands) expect(h).toBeLessThan(0.1);
  expect(Math.min(...seen.map((s) => s.middle))).toBeGreaterThan(0.3);
});

it('draws nobody over half a metre from where the rules have them, however far the part', () => {
  for (const angle of Object.values(WHERE)) for (const speed of [0, 6]) for (const s of picks('0', 2, angle, speed)) expect(s.away).toBeLessThan(AWAY + 0.01);
});

it('does not lift empty arms while a slow line still shows the part on the ground', () => {
  const [empty, free] = [picks('0', 1.1, 0.1, 0, 10).slice(0, 10), picks('0', 1.1, 0.1, 0, 1).slice(0, 1)];
  for (const s of empty) for (const [i, h] of s.hands.entries()) expect(Math.abs(h - free[0].hands[i])).toBeLessThan(0.05);
});

const STEEP: [string, number, number, (t: number) => number][] = [
  ['from a step', 1, 0, () => 0],
  ['from a high step', 1.3, 0, () => 0],
  ['running on the flat', 0, 6, () => 0],
  ['running down a hill', 0, 6, (t) => -3 * t],
  ['running off an edge', 0, 5, (t) => -Math.min(3, 9 * Math.max(0, t - 0.1) ** 2)],
];
it.each(STEEP.flatMap(([how, ...rest]) => (['battery', 'fuel can'] as const).map((kind) => [how, kind, ...rest] as const)))('%s, a %s comes into the hands without a jump', (_, kind, up, speed, falls) => {
  const seen = picks('0', 0.9, 0.1, speed, 0, kind, up, falls);
  const steps = seen.slice(1).map((s, i) => Math.abs(s.y - seen[i].y));
  expect(Math.max(...steps)).toBeLessThan(0.2);
  // Whatever the ground does, it stays in both hands after that.
  for (const s of seen.filter((o) => o.t > 0.3)) for (const h of s.hands) expect(h).toBeLessThan(0.1);
});
