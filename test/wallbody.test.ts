/** The body on a wall: the foot that pushes stays on it, the arms say which way it goes, and no shoe goes into the wall. */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import type { Player } from '../src/sim/game';
import { Pose } from '../src/sim/move';
import { bodies } from './measure';
import { sameLuck } from './play';

vi.mock('../src/render/clothes', async () => { const { Texture } = await import('three'); return { clothesOf: () => [new Texture(), undefined] }; });
sameLuck();
const { Person, makeBody, lookKey } = await import('../src/render/person');
const { C } = await import('../src/render/motion');

const DT = 1 / 60;
const FOOT = 11;
beforeAll(bodies);

/** Runs at a wall at z = `wall`, jumps, and does `then` there. The body is moved here as the rules move it. */
function on(who: string, then: Partial<Player>, ticks: number, each: (n: number, feet: THREE.Vector3[], pose: Float32Array, p: Player) => void): void {
  const killer = who.length > 1;
  const p = {
    id: 0, role: killer ? 'killer' : 'survivor', look: Number(who) || 0, status: 'up', x: 0, y: 5, z: -0.5 - 20 * 0.5 * DT, vx: 0, vy: 3, vz: 0.5, yaw: 0, aim: 0, speed: 0, hp: 3, food: 0, stamina: 100, tired: false, grounded: false,
    pose: 0, poseTime: 0, ledge: 0, limp: 0, q: [0, 0, 0, 1], heldBy: -1, hiding: -1, carry: -1, grip: -1, stun: 0, windup: 0, swings: 0, hold: 0, face: 0, lantern: false,
  } as unknown as Player;
  const person = new Person(makeBody(lookKey(p, who as 'clown')), killer);
  const { bones, motion } = person as unknown as { bones: THREE.Bone[]; motion: { pose: Float32Array } };
  const step = (n: number) => {
    p.x += p.vx * DT; p.y += p.vy * DT; p.z += p.vz * DT; p.poseTime += DT;
    person.update({ ...p }, DT, n * DT);
  };
  for (let n = 0; n < 20; n++) step(n);
  Object.assign(p, then, { poseTime: 0 });
  if (then.ledge) p.ledge += p.y;
  for (let n = 0; n < ticks; n++) {
    step(20 + n);
    each(n, [0, 1].map((s) => new THREE.Vector3().setFromMatrixPosition(bones[FOOT + s].matrixWorld)), motion.pose, p);
  }
}
/** How far the foot that moves least goes in the world, over two pictures. */
const held = (who: string, then: Partial<Player>) => {
  const path: THREE.Vector3[][] = [];
  on(who, then, 5, (_, feet) => path.push(feet));
  return Math.min(...[0, 1].flatMap((s) => [1, 2].map((n) => path[n + 2][s].distanceTo(path[n][s]))));
};

describe('off a wall', () => {
  // Over two pictures the body goes 19 cm up, or 24 cm away. The shortest legs are straight soonest.
  it.each(['0', '3', '6'])('a foot of %s stays on it on the way up', (who) => expect(held(who, { pose: Pose.kick, vx: 0, vy: 5.5, vz: -1 })).toBeLessThan(0.12));
  it.each(['0', '3', '6'])('a foot of %s stays on it on the way out', (who) => expect(held(who, { pose: Pose.kick, vx: 0, vy: 5.5, vz: -4.6, yaw: Math.PI })).toBeLessThan(0.17));
  it('the arms go up on the way up and wide on the way out', () => {
    let hands: number[] = [];
    on('0', { pose: Pose.kick, vx: 0, vy: 7, vz: -1 }, 11, (_, __, w) => { hands = [w[C.lx], w[C.ly], -w[C.rx], w[C.ry]]; });
    expect(Math.min(hands[1], hands[3])).toBeGreaterThan(1.3);
    on('0', { pose: Pose.kick, vx: 0, vy: 5.5, vz: -4.6, yaw: Math.PI }, 11, (_, __, w) => { hands = [w[C.lx], w[C.ly], -w[C.rx], w[C.ry]]; });
    expect(Math.min(hands[0], hands[2])).toBeGreaterThan(0.42);
  });
});

describe('hanging', () => {
  it.each(['0', 'fisherman', 'clown', 'hermit', 'junkman'])('%s has no shoe in the wall', (who) => {
    const killer = who.length > 1;
    const wall = -0.5 + (killer ? 0.52 : 0.35);
    on(who, { pose: Pose.hang, vx: 0, vy: 0, vz: 0, ledge: killer ? 1.93 : 1.53 }, 20, (n, feet) => {
      if (n < 8) return;
      // An ankle, and the shoe ahead of it.
      for (const f of feet) expect(wall - f.z, `picture ${n}`).toBeGreaterThan(killer ? 0.14 : 0.08);
    });
  });
});
