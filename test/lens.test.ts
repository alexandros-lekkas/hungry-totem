/** Whoever stands before the lens in the show looks into it, not over it (src/show/show.ts). */
import { beforeAll, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { Emote } from '../src/sim/emotes';
import type { Player } from '../src/sim/game';
import { bodies } from './measure';
import { sameLuck } from './play';

vi.mock('../src/render/clothes', async () => { const { Texture } = await import('three'); return { clothesOf: () => [new Texture(), undefined] }; });
sameLuck();
const { Person, makeBody, lookKey } = await import('../src/render/person');
const { C, Motion, lensFor } = await import('../src/render/motion');

const HEAD = 2;

beforeAll(bodies);

const stands = (who: string) => ({ id: 0, role: who === 'fisherman' ? 'killer' : 'survivor', look: who === 'fisherman' ? 0 : +who, status: 'up', x: 0, y: 2, z: -3, vx: 0, vy: 0, vz: 0, yaw: 0, aim: 0, speed: 0, hp: 3, food: 0, stamina: 100, tired: false, grounded: true,
  pose: 0, poseTime: 0, limp: 0, q: [0, 0, 0, 1], heldBy: -1, hiding: -1, carry: -1, grip: -1, stun: 0, windup: 0, swings: 0, hold: 0, face: 0, lantern: false } as unknown as Player);

it.each(['0', '3', '6', 'fisherman'])('%s looks into the lens', (who) => {
  const ground = Motion.ground;
  Motion.ground = (_x, _z, y) => y;
  try {
    const killer = who === 'fisherman';
    const p = stands(who);
    const person = new Person(makeBody(lookKey(p, 'fisherman')), killer);
    const { bones } = person as unknown as { bones: THREE.Bone[] };
    // The lens as high as the eyes: whoever looks into it holds the head level.
    const down = -(p.y + (killer ? 2.1 : 1.35));
    const look = { x: 0, y: lensFor(down, killer), z: 0 };
    const way = new THREE.Vector3();
    let most = 0;
    for (let n = 0; n < 120; n++) {
      person.update(p, 1 / 30, n / 30, { scared: 0, look, start: true });
      if (n > 45) most = Math.max(most, Math.asin(way.set(0, 0, 1).transformDirection(bones[HEAD].matrixWorld).y));
    }
    expect(most, 'how far the face is turned up').toBeLessThan(0.25);
  } finally {
    Motion.ground = ground;
  }
});

it('waves with the hand away from the killer, and dusts off both', () => {
  const p: Player = { ...stands('3'), emote: Emote.wave };
  const person = new Person(makeBody(lookKey(p, 'fisherman')), false);
  const { motion } = person;
  const hands = () => { for (let n = 0; n < 20; n++) person.update(p, 1 / 30, n / 30, { scared: 0 }); return motion.acting.signs.map((s) => s?.kind); };
  expect(hands()).toEqual([undefined, 'open']);
  motion.acting.left = true;
  expect(hands()).toEqual(['open', undefined]);
  p.emote = 0;
  motion.startle.play('dust', true);
  expect(hands()).toEqual(['open', 'open']);
});

it('lifts that hand as high as the other would go, whatever their own way of waving', () => {
  for (let look = 0; look < 8; look++) {
    const top = [false, true].map((left) => {
      const p: Player = { ...stands(`${look}`), emote: Emote.wave };
      const person = new Person(makeBody(lookKey(p, 'fisherman')), false);
      const { motion } = person;
      motion.acting.left = left;
      let high = -9;
      for (let n = 0; n < 30; n++) {
        person.update(p, 1 / 30, n / 30, { scared: 0 });
        if (n > 20) high = Math.max(high, motion.pose[left ? C.ly : C.ry]);
      }
      return high;
    });
    expect(Math.abs(top[1] - top[0]), `look ${look}`).toBeLessThan(0.08);
  }
});
