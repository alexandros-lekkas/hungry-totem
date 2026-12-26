/** Between two moves nobody jumps: picked up, put down, up from a knee, thrown over with a hammer in both hands. */
import { beforeAll, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { bodies } from './measure';
import { meadow, moveTo, sameLuck, started } from './play';
import { TICK, idleInput, type Input, type Player } from '../src/sim/game';
import { landHeight } from '../src/sim/island';
import { Pose } from '../src/sim/move';

vi.mock('../src/render/clothes', async () => { const { Texture } = await import('three'); return { clothesOf: () => [new Texture(), undefined] }; });
sameLuck();
const { Person, makeBody, lookKey, moodOf } = await import('../src/render/person');
const { C, Motion } = await import('../src/render/motion');
beforeAll(bodies);

interface Rules { topple(p: Player, seconds: number, vx: number, vy: number, vz: number): void; floor(p: Player, seconds: number, vx: number, vy: number, vz: number): void; wound(p: Player): void }
interface Inside { bones: THREE.Bone[]; hands: THREE.Vector3[]; motion: { supine: boolean; pose: Float32Array } }
type Part = 'hips' | 'head' | 'left hand' | 'right hand' | 'left foot' | 'right foot' | 'right elbow';
const BONES: Partial<Record<Part, number>> = { hips: 0, head: 2, 'left foot': 11, 'right foot': 12, 'right elbow': 6 };

/** Plays a moment and gives back where one part of `who` was in every picture. */
function watch(who: number, seconds: number, look: string, play: (rules: Rules, players: Player[], at: (t: number) => boolean, t: number) => Partial<Input>): (part: Part) => THREE.Vector3[] {
  const game = started(3);
  const { players } = game.world;
  const m = meadow();
  const ground = Motion.ground;
  Motion.ground = (x, z) => landHeight(x, z);
  players.forEach((p, i) => { moveTo(p, m.x + (i ? 0 : 6), m.z + [-6, -1, 0][i]); p.yaw = p.aim = 0; });
  const drawn = players.map((p, i) => new Person(makeBody(i ? lookKey(p, 'clown') : look), i === 0));
  const was: Record<string, THREE.Vector3[]> = {};
  for (let f = 0; f * TICK < seconds; f++) {
    const t = f * TICK;
    const keys = play(game as unknown as Rules, players, (s) => Math.round(s / TICK) === f, t);
    for (const p of players) game.drive(p, { ...idleInput(p.aim), ...(p.id === 1 ? keys : {}) });
    game.step();
    game.events = [];
    players.forEach((p, i) => drawn[i].update({ ...p }, TICK, t, moodOf(game.world, p, false)));
    const { bones, hands } = drawn[who] as unknown as Inside;
    for (const [part, n] of Object.entries(BONES)) (was[part] ??= []).push(new THREE.Vector3().setFromMatrixPosition(bones[n].matrixWorld));
    hands.forEach((h, s) => (was[s ? 'right hand' : 'left hand'] ??= []).push(h.clone().applyMatrix4(drawn[who].root.matrixWorld)));
  }
  Motion.ground = ground;
  game.physics.free();
  return (part) => was[part];
}
/** The most a part moves in one picture that it moves neither in the one before nor in the one after, in metres. */
const jump = (v: THREE.Vector3[], from: number, to: number) => {
  let most = 0;
  for (let f = Math.round(from / TICK); f < to / TICK; f++) {
    const [a, b, c] = [f - 1, f, f + 1].map((i) => v[i].clone().sub(v[i - 1]));
    most = Math.max(most, Math.min(b.distanceTo(a), b.distanceTo(c)));
  }
  return most;
};
/** In how many pictures a part turns back on itself. */
const shivers = (v: THREE.Vector3[], from: number, to: number) => {
  let n = 0;
  for (let f = Math.round(from / TICK); f < to / TICK; f++) {
    const [a, b] = [f, f + 1].map((i) => v[i].clone().sub(v[i - 1]));
    if (a.length() > 0.012 && b.length() > 0.012 && a.dot(b) < -0.3 * a.length() * b.length()) n++;
  }
  return n;
};

it('a friend who is picked up and put down goes there and is not there at once', () => {
  const at = watch(2, 3.4, 'clown', (rules, players, now, t) => {
    if (now(0)) { players[2].hp = 1; rules.wound(players[2]); }
    return { grab: t > 1 && t < 2.6 };
  });
  for (const part of ['hips', 'head', 'left foot', 'right foot'] as const) expect(jump(at(part), 0.9, 3), part).toBeLessThan(0.2);
});

it('nor one who is caught before they have come to rest', () => {
  const at = watch(2, 2.2, 'clown', (rules, players, now, t) => {
    if (now(0.6)) { players[2].hp = 1; rules.topple(players[2], 0.95, 0, 2, 1); rules.wound(players[2]); }
    return { grab: t > 1.1 };
  });
  for (const part of ['hips', 'head', 'left foot', 'right foot'] as const) expect(jump(at(part), 1, 1.8), part).toBeLessThan(0.2);
});

it.each(['fisherman', 'clown', 'hermit', 'junkman'])('the %s who was shot steps up from his knee, and his hand is still', (look) => {
  const at = watch(0, 5, look, (_rules, players, now) => { if (now(1)) players[0].stun = 3.5; return {}; });
  for (const part of ['left foot', 'right foot'] as const) expect(jump(at(part), 4, 4.6), part).toBeLessThan(0.08);
  for (const part of ['right hand', 'right elbow'] as const) expect(shivers(at(part), 1.5, 4.6), part).toBeLessThan(6);
});

it('a friend who was shot takes the feet back under them step by step', () => {
  const at = watch(2, 4.4, 'clown', (rules, players, now) => { if (now(1)) { rules.topple(players[2], 0.9, 0, 4, 6); players[2].stun = 2.5; } return {}; });
  for (const part of ['left foot', 'right foot'] as const) expect(jump(at(part), 3, 4), part).toBeLessThan(0.05);
});

it('thrown over, the Clown holds the hammer with one hand, and the other does not dance along the handle', () => {
  const at = watch(0, 4.6, 'clown', (rules, players, now) => { if (now(1)) rules.floor(players[0], 1.6, 0, 2.5, 3); return {}; });
  expect(jump(at('left hand'), 1, 4.4)).toBeLessThan(0.22);
});

it('whoever once fell on their back gets up from a dive in one go, and does not sink back on the way', () => {
  const game = started(3);
  const p = game.world.players[2];
  const m = meadow();
  const ground = Motion.ground;
  Motion.ground = (x, z) => landHeight(x, z);
  moveTo(p, m.x, m.z - 3);
  p.yaw = p.aim = 0;
  const drawn = new Person(makeBody(lookKey(p, 'clown')), false);
  const { motion } = drawn as unknown as Inside;
  let [onBack, rose, least, again] = [false, 0, 9, 0];
  for (let f = 0; f * TICK < 6; f++) {
    const t = f * TICK;
    if (f === 30) (game as unknown as Rules).topple(p, 1, 0, 3, -5);
    const jump = Math.abs(t - 4) < 0.05 || Math.abs(t - 4.2) < 0.05;
    game.drive(p, { ...idleInput(0), ...(t > 3.3 && t < 4.5 ? { mz: 1, run: true } : {}), jump });
    game.step();
    game.events = [];
    drawn.update({ ...p }, TICK, t, moodOf(game.world, p, false));
    if (t < 3) onBack ||= motion.supine;
    if (t > 4.2 && p.pose === Pose.rise) {
      rose++;
      // How far the hips lean forward.
      const lean = motion.pose[C.hp];
      least = Math.min(least, lean);
      again = Math.max(again, lean - least);
    }
  }
  Motion.ground = ground;
  game.physics.free();
  expect(onBack && rose > 10).toBe(true);
  expect(again).toBeLessThan(0.1);
});
