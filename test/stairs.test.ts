/** What friends see: on stairs a body follows a line and not every step, and a killer's blow and his knee have no gaps. */
import { beforeAll, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { bodies } from './measure';
import { meadow, sameLuck, started } from './play';
import { TICK, idleInput, type Player } from '../src/sim/game';
import { landHeight, setMovable, type Solid } from '../src/sim/island';
import { between } from '../src/net/session';
import { movePlayer } from '../src/sim/move';

vi.mock('../src/render/clothes', async () => { const { Texture } = await import('three'); return { clothesOf: () => [new Texture(), undefined] }; });
sameLuck();
const { Person, makeBody, lookKey } = await import('../src/render/person');
beforeAll(bodies);

const [RISE, RUN, STEPS] = [0.31, 0.42, 11];

/** Walks somebody up or down a flight of stairs. How much the hips change their pace upwards from one picture to the next, in centimetres. */
function climb(who: string, up: boolean, sprint: boolean): number {
  const game = started(8);
  const m = meadow();
  const y0 = Math.max(...[-6, 0, 6].flatMap((x) => [-6, 0, 6].map((z) => landHeight(m.x + x, m.z + z)))) + 0.1;
  const box = (z: number, hz: number, y1: number, hx = 1) => ({ x: m.x, z: m.z + z, y0: y0 - 2, y1, r: 0, hx, hz, sin: 0, cos: 1, bounce: 0 }) as Solid;
  setMovable([box(0, 30, y0, 6), ...Array.from({ length: STEPS }, (_, i) => box((i + 0.5) * RUN, RUN / 2, y0 + (i + 1) * RISE)), box(STEPS * RUN + 9, 9, y0 + STEPS * RISE)]);
  const yaw = up ? 0 : Math.PI;
  const p = Object.assign(structuredClone(game.world.players[who === 'friend' ? 1 : 0]), { x: m.x, z: m.z + (up ? -2.5 : STEPS * RUN + 2.5), y: y0 + (up ? 0 : STEPS * RISE), yaw, aim: yaw, vx: 0, vy: 0, vz: 0, grounded: true, pose: 0, stamina: 100, lantern: false, carry: -1 });
  const drawn = new Person(makeBody(who === 'friend' ? lookKey(p, 'clown') : who), who !== 'friend');
  const hips = (drawn as unknown as { bones: THREE.Bone[] }).bones[0];
  const high: number[] = [];
  for (let f = 0; f < 150; f++) {
    movePlayer(p, { ...idleInput(yaw), mz: Math.cos(yaw), sprint }, TICK, false, false);
    drawn.update({ ...p }, TICK, f * TICK, { scared: 0 });
    const along = p.z - m.z;
    if (along > 1 && along < STEPS * RUN - 1) high.push(new THREE.Vector3().setFromMatrixPosition(hips.matrixWorld).y);
  }
  setMovable([]);
  game.physics.free();
  expect(high.length).toBeGreaterThan(20);
  const pace = high.slice(1).map((y, i) => y - high[i]);
  return (100 * pace.slice(1).reduce((sum, v, i) => sum + Math.abs(v - pace[i]), 0)) / (pace.length - 1);
}

for (const who of ['friend', 'fisherman', 'clown', 'hermit', 'junkman']) for (const up of [true, false]) {
  it(`${who} goes ${up ? 'up' : 'down'} the stairs without a jerk at every step`, () => {
    for (const sprint of [false, true]) expect(climb(who, up, sprint)).toBeLessThan(3.5);
  });
}

/** The killer as a friend gets him, every third picture and the rest in between, or as the host has him. How far his right hand jumps, in metres. */
function hand(as: 'host' | 'friend', killer: string): number {
  const game = started(8);
  const m = meadow();
  const now = (f: number): Player => {
    const left = 0.3 - (f - 30) * TICK;
    return Object.assign(structuredClone(game.world.players[0]), { x: m.x, z: m.z, y: landHeight(m.x, m.z), yaw: 0, aim: 0, vx: 0, vy: 0, vz: 0, windup: f >= 30 && left > 1e-6 ? left : 0, swings: left > 1e-6 ? 0 : 1 });
  };
  const jumps = [0, 1, 2].map((off) => {
    const drawn = new Person(makeBody(killer), true);
    const { hands, root } = drawn as unknown as { hands: THREE.Vector3[]; root: THREE.Object3D };
    const was: THREE.Vector3[] = [];
    for (let f = 0; f < 70; f++) {
      const out = now(f);
      const from = Math.floor((f + off) / 3) * 3 - off;
      if (as === 'friend') between(out, now(from), now(from + 3), (f - from) / 3);
      drawn.update(out, TICK, f * TICK, { scared: 0 });
      if (f > 20) was.push(hands[1].clone().applyMatrix4(root.matrixWorld));
    }
    return Math.max(...was.slice(1).map((v, i) => v.distanceTo(was[i])));
  });
  game.physics.free();
  return Math.max(...jumps);
}
for (const who of ['fisherman', 'clown', 'hermit', 'junkman']) it(`a friend sees the whole blow of the ${who}`, () => {
  const [host, friend] = [hand('host', who), hand('friend', who)];
  expect(friend).toBeLessThan(1.5 * host);
});

it('a friend sees somebody dazed for a while, not in twenty jerks a second', () => {
  const game = started(8);
  const [a, b, out] = [3.5, 3.45, 0].map((stun) => Object.assign(structuredClone(game.world.players[0]), { stun }));
  between(out, a, b, 0.5);
  expect(out.stun).toBeCloseTo(3.475);
  // It begins at once.
  between(out, { ...a, stun: 0 }, b, 0.5);
  expect(out.stun).toBe(3.45);
  game.physics.free();
});
