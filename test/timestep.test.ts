/** A picture that comes at the same moment as the last one, or before it, harms no body, and a body that is broken all the same is whole again at once. */
import { beforeAll, expect, it, vi } from 'vitest';
import type { Player } from '../src/sim/game';
import './measure';
import { sameLuck } from './play';

vi.mock('../src/render/clothes', async () => { const { Texture } = await import('three'); return { clothesOf: () => [new Texture(), undefined] }; });
sameLuck();
const { Person, bodiesReady, makeBody, lookKey } = await import('../src/render/person');
const { Motion } = await import('../src/render/motion');

const DT = 1 / 60;
beforeAll(async () => {
  Motion.ground = () => 0;
  makeBody('0');
  while (!bodiesReady()) await new Promise((r) => setTimeout(r, 5));
});

function body(how: Partial<Player>) {
  const p = {
    id: 0, role: 'survivor', look: 0, status: 'up', x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, aim: 0, speed: how.vz ?? 0, hp: 3, food: 0, stamina: 100, tired: false,
    grounded: true, pose: 0, poseTime: 0, limp: 0, q: [0, 0, 0, 1], heldBy: -1, hiding: -1, carry: -1, grip: -1, stun: 0, windup: 0, swings: 0, hold: 0, face: 0, lantern: true, ...how,
  } as unknown as Player;
  const person = new Person(makeBody(lookKey(p, 'clown')), false);
  let time = 0;
  const go = (dt: number) => { p.z += p.vz * Math.max(0, dt); person.update(p, dt, (time += dt)); };
  /** How far the furthest bone is from where the body stands. Not a number if any of them is not. */
  const far = () => {
    person.root.updateMatrixWorld(true);
    let most = 0;
    person.root.traverse((o) => { const e = o.matrixWorld.elements; most = Math.max(most, Math.hypot(e[12] - p.x, e[13] - p.y, e[14] - p.z), 0 * e.reduce((a, b) => a + b, 0)); });
    return Math.max(most, person.handAt.distanceTo(person.root.position), 0 * person.lean.length());
  };
  const play = (n: number) => { for (let i = 0; i < n; i++) go(DT); };
  play(60);
  return { person, go, far, play };
}
const HOW: Record<string, Partial<Player>> = {
  standing: {}, walking: { vz: 3 }, running: { vz: 5 }, 'carrying something': { vz: 3, carry: 0 },
  carried: { status: 'down', heldBy: 1, y: 1.4, q: [0.7071, 0, 0, 0.7071] },
};

it.each(Object.keys(HOW).flatMap((who) => [0, -0.05, -0.5].map((dt) => [who, dt] as const)))('%s, a step of %f s', (who, dt) => {
  const { person, go, far, play } = body(HOW[who]);
  go(dt);
  expect(far()).toBeLessThan(3);
  play(60);
  expect(far()).toBeLessThan(3);
  person.dispose();
});

it.each(Object.keys(HOW))('%s, broken, is whole in the same picture', (who) => {
  const { person, far, play } = body(HOW[who]);
  const { motion } = person as unknown as { motion: Record<string, unknown> & { pose: Float32Array; steps: number } };
  const steps = motion.steps;
  motion.pose.fill(NaN);
  for (const k of ['vx', 'slowZ', 'pace', 'cyc']) motion[k] = NaN;
  play(1);
  expect(far()).toBeLessThan(3);
  expect(person.steps).toBeGreaterThanOrEqual(steps);
  play(60);
  expect(far()).toBeLessThan(3);
  person.dispose();
});
