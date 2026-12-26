/** What gestures look like on every body: feet that stand do not slide, nothing starts or ends with a jump, nobody freezes. */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import type { Player, World } from '../src/sim/game';
import { EMOTES, EMOTE_TIME, Emote } from '../src/sim/emotes';
import { bodies } from './measure';
import { sameLuck } from './play';

vi.mock('../src/render/clothes', async () => { const { Texture } = await import('three'); return { clothesOf: () => [new Texture(), undefined] }; });
sameLuck();
const { Person, makeBody, bodiesReady } = await import('../src/render/person');
const { Motion } = await import('../src/render/motion');

const DT = 1 / 60;
const FOOT = 11;
/** Millimetres in one picture, and metres a second from one picture to the next. Killers are that much bigger. */
const [SLIP, JERK] = [8, 6.5];
const ALL = ['0', '1', '2', '3', '4', '5', '6', '7', 'fisherman', 'clown', 'hermit', 'junkman'];

beforeAll(async () => {
  await bodies();
  ALL.forEach((k) => makeBody(k));
  for (let i = 0; !bodiesReady(); i++) if (i > 500) throw new Error('no bodies'); else await new Promise((r) => setTimeout(r, 20));
});

const stander = (key: string, lantern = false) => ({
  id: 1, role: key.length > 1 ? 'killer' : 'survivor', look: Number(key) || 0, status: 'up', x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, aim: 0, speed: 0, hp: 3, food: 0, stamina: 100, tired: false, grounded: true,
  pose: 0, poseTime: 0, limp: 0, q: [0, 0, 0, 1], heldBy: -1, hiding: -1, carry: -1, grip: -1, stun: 0, windup: 0, swings: 0, hold: 0, face: 0, lantern, emote: 0, tilt: 0, snared: 0,
}) as unknown as Player;

export interface Seen { t: number; feet: THREE.Vector3[]; hands: THREE.Vector3[]; hips: THREE.Vector3; head: THREE.Vector3; pose: Float32Array; low: number[] }
/** One gesture from half a second before it to a second after it. */
function film(key: string, emote: number, secs: number, slope = 0, lantern = false): Seen[] {
  const ground = Motion.ground;
  Motion.ground = (_x, z) => slope * z;
  try {
    const p = stander(key, lantern);
    const person = new Person(makeBody(key), key.length > 1);
    const { bones, motion } = person as unknown as { bones: THREE.Bone[]; motion: { pose: Float32Array } };
    const world = { players: [p], props: [], items: [] } as unknown as World;
    const out: Seen[] = [];
    const place = (i: number) => new THREE.Vector3().setFromMatrixPosition(bones[i].matrixWorld);
    for (let n = -90; n < (secs + 1) / DT; n++) {
      p.emote = n >= 0 && n * DT < secs ? emote : 0;
      person.update(p, DT, 5 + n * DT, { scared: 0, world });
      person.root.updateMatrixWorld(true);
      const feet = [place(FOOT), place(FOOT + 1)];
      if (n >= -30) out.push({ t: n * DT, feet, hands: (person as unknown as { hands: THREE.Vector3[] }).hands.map((h) => person.root.localToWorld(h.clone())), hips: place(0), head: place(2), pose: motion.pose.slice(), low: feet.map((f) => f.y - slope * f.z) });
    }
    return out;
  } finally {
    Motion.ground = ground;
  }
}
const secsOf = (n: number) => (EMOTE_TIME[n] === Infinity ? 6.3 : EMOTE_TIME[n]);

/** Furthest a foot goes in one picture while it stands on the ground, in millimetres. */
function slip(seen: Seen[], rest: number): [number, number] {
  let [most, at] = [0, 0];
  for (let i = 1; i < seen.length; i++) for (const s of [0, 1]) {
    const [a, b] = [seen[i - 1], seen[i]];
    if (max2(a.low[s], b.low[s]) > rest + 0.012) continue;
    const d = Math.hypot(b.feet[s].x - a.feet[s].x, b.feet[s].z - a.feet[s].z) * 1000;
    if (d > most) [most, at] = [d, b.t];
  }
  return [most, at];
}
const max2 = Math.max;
/** Hardest change of speed of a hand from one picture to the next, in metres a second. */
function jerk(seen: Seen[]): [number, number] {
  let [most, at] = [0, 0];
  for (let i = 2; i < seen.length; i++) for (const s of [0, 1]) {
    const d = seen[i].hands[s].clone().sub(seen[i - 1].hands[s]).sub(seen[i - 1].hands[s].clone().sub(seen[i - 2].hands[s])).length() / DT;
    if (d > most) [most, at] = [d, seen[i].t];
  }
  return [most, at];
}
/** Longest time in which neither hands, hips nor head move by 2 cm. */
function frozen(seen: Seen[], from: number, to: number): number {
  let [most, start] = [0, 0];
  const list = seen.filter((v) => v.t >= from && v.t <= to);
  for (let i = 1; i < list.length; i++) {
    const [a, b] = [list[start], list[i]];
    if ([[a.hands[0], b.hands[0]], [a.hands[1], b.hands[1]], [a.hips, b.hips], [a.head, b.head], [a.feet[0], b.feet[0]], [a.feet[1], b.feet[1]]].some(([x, y]) => x.distanceTo(y) > 0.02)) start = i;
    most = max2(most, b.t - list[start].t);
  }
  return most;
}

const standing = (seen: Seen[]) => Math.min(...seen.slice(0, 20).flatMap((v) => v.low));

describe.each(ALL)('on body %s', (key) => {
  const names = EMOTES.slice(0, key.length > 1 ? 9 : 8);
  it('no foot slides, no hand jumps', () => {
    const bad: string[] = [];
    names.forEach((name, i) => {
      const seen = film(key, i + 1, secsOf(i + 1));
      const [far, when] = slip(seen.filter((v) => v.t < secsOf(i + 1)), standing(seen));
      const [hard, then] = jerk(seen);
      if (far > SLIP) bad.push(`${name}: a foot slides ${far.toFixed(0)} mm at ${when.toFixed(2)}`);
      if (hard > JERK * (key.length > 1 ? 1.4 : 1)) bad.push(`${name}: a hand jumps ${hard.toFixed(1)} m/s at ${then.toFixed(2)}`);
    });
    expect(bad).toEqual([]);
  });
  it('beckons three times from in front to beside the face', () => {
    const seen = film(key, Emote.come, 2.5);
    for (const t of [0.3, 0.95, 1.6]) {
      const reach = seen.find((v) => v.t >= t)!;
      const draw = seen.find((v) => v.t >= t + 0.32)!;
      expect(reach.hands.some((h, i) => h.z > draw.hands[i].z + 0.16 && draw.hands[i].y > h.y + 0.18)).toBe(true);
    }
  });
  it('cold and calling people keep moving', () => {
    for (const n of [Emote.come, Emote.shiver]) expect(frozen(film(key, n, secsOf(n)), 0.4, secsOf(n) - 0.3), EMOTES[n - 1]).toBeLessThan(0.5);
  });
});

it.each([-0.4, 0.4])('dancing on a hill of %s both feet stand on it', (slope) => {
  const flat = film('0', Emote.dance, 3);
  const rest = standing(flat);
  for (const v of film('0', Emote.dance, 3, slope).filter((q) => q.t > 1.5 && q.t < 2.6)) for (const low of v.low) expect(low).toBeGreaterThan(rest - 0.03);
});

describe('everybody in their own way', () => {
  const pose = (seen: Seen[]) => seen.filter((v) => v.t > 0.4 && v.t < 2).map((v) => v.pose);
  const apart = (a: Float32Array[], b: Float32Array[]) => a.reduce((sum, p, i) => sum + p.reduce((d, v, k) => d + Math.abs(v - b[i][k]), 0), 0) / a.length;
  it('no two dance or wave alike', () => {
    for (const n of [Emote.wave, Emote.dance]) {
      const all = ALL.slice(0, 8).map((key) => pose(film(key, n, 2.2)));
      for (let i = 0; i < 8; i++) for (let j = 0; j < i; j++) expect(apart(all[i], all[j]), `${EMOTES[n - 1]} ${i} and ${j}`).toBeGreaterThan(0.5);
    }
  });
  it('a hand that waves is up beside the head on every body, so it is read from far', () => {
    for (const key of ALL) {
      const high = Math.max(...film(key, Emote.wave, 2.4).flatMap((v) => v.hands.map((h) => h.y - v.head.y)));
      expect(high, key).toBeGreaterThan(0);
    }
  });
});

it('two friends clap palm on palm, and the hands do not cover the face of either', () => {
  for (const pair of [['0', '1'], ['2', '4'], ['0', '7']]) {
    const players = pair.map((key, i) => Object.assign(stander(key), { id: i, z: i * 1.15, yaw: i * Math.PI, aim: i * Math.PI }));
    const world = { players, props: [], items: [] } as unknown as World;
    const two = pair.map((key) => new Person(makeBody(key), false) as unknown as { root: THREE.Object3D; hands: THREE.Vector3[]; face: { eyes: THREE.Object3D }; update: InstanceType<typeof Person>['update'] });
    let [near, over] = [9, -9];
    for (let n = -60; n < 48; n++) {
      players.forEach((p, i) => { p.emote = n >= 0 ? Emote.wave : 0; two[i].update(p, DT, 5 + n * DT, { scared: 0, world }); two[i].root.updateMatrixWorld(true); });
      if (n < 36) continue;
      const [a, b] = two.map((o) => o.hands.map((h) => h.clone().applyMatrix4(o.root.matrixWorld)));
      const [left, right] = a.flatMap((x) => b.map((y) => [x, y])).sort((x, y) => x[0].distanceTo(x[1]) - y[0].distanceTo(y[1]))[0];
      near = Math.min(near, left.distanceTo(right));
      const eyes = Math.min(...two.map((o) => o.face.eyes.getWorldPosition(new THREE.Vector3()).y));
      over = Math.max(over, Math.max(left.y, right.y) - eyes);
    }
    expect(near, pair.join()).toBeLessThan(0.16);
    // From the wrist to the finger tips is about 0.2.
    expect(over, pair.join()).toBeLessThan(-0.2);
  }
});
