/** Feet stay where and how they were put down while the body turns over them. */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import type { Player } from '../src/sim/game';
import { bodies } from './measure';
import { sameLuck } from './play';

vi.mock('../src/render/clothes', async () => { const { Texture } = await import('three'); return { clothesOf: () => [new Texture(), undefined] }; });
sameLuck();
const { Person, makeBody, lookKey } = await import('../src/render/person');
const { Motion } = await import('../src/render/motion');

const DT = 1 / 60;
const FOOT = 11;

beforeAll(bodies);

const stander = (killer: boolean) => ({
  id: 0, role: killer ? 'killer' : 'survivor', look: 0, status: 'up', x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, aim: 0, speed: 0, hp: 3, food: 0, stamina: 100, tired: false, grounded: true,
  pose: 0, poseTime: 0, limp: 0, q: [0, 0, 0, 1], heldBy: -1, hiding: -1, carry: -1, grip: -1, stun: 0, windup: 0, swings: 0, hold: 0, face: 0, lantern: false,
}) as unknown as Player;

describe('planted feet', () => {
  it.each(['0', 'fisherman', 'clown', 'hermit', 'junkman'])('do not swivel or slide while %s turns on the spot', (who) => {
    const ground = Motion.ground;
    Motion.ground = () => 0;
    try {
      const killer = who !== '0';
      const p = stander(killer);
      const person = new Person(makeBody(lookKey(p, who as 'clown')), killer);
      const { bones, motion } = person as unknown as { bones: THREE.Bone[]; motion: { feet: { down: boolean }[] } };
      const was = [0, 1].map(() => ({ down: false, x: 0, z: 0, yaw: 0 }));
      const way = new THREE.Vector3();
      let stood = 0;
      for (let n = 0; n < 150; n++) {
        if (n > 30 && n < 110) p.yaw += 2 * DT;
        person.update(p, DT, n * DT);
        for (const s of [0, 1]) {
          const m = bones[FOOT + s].matrixWorld;
          way.set(0, 0, 1).transformDirection(m);
          const now = { down: motion.feet[s].down, x: m.elements[12], z: m.elements[14], yaw: Math.atan2(way.x, way.z) };
          if (n > 25 && now.down && was[s].down) {
            stood++;
            expect(Math.abs(now.yaw - was[s].yaw), `turned at ${n}`).toBeLessThan(0.01);
            expect(Math.hypot(now.x - was[s].x, now.z - was[s].z), `slid at ${n}`).toBeLessThan(0.006);
          }
          was[s] = now;
        }
      }
      expect(stood).toBeGreaterThan(80);
    } finally {
      Motion.ground = ground;
    }
  });

  it.each(['fisherman', 'clown', 'hermit', 'junkman'])('of %s point where he walks, and the heel comes down first', (who) => {
    const ground = Motion.ground;
    Motion.ground = () => 0;
    try {
      const p = stander(true);
      const person = new Person(makeBody(lookKey(p, who as 'clown')), true);
      const { mesh, bones, motion } = person as unknown as { mesh: THREE.SkinnedMesh; bones: THREE.Bone[]; motion: { feet: { down: boolean; pitch: number }[] } };
      const { position, skinIndex, skinWeight } = mesh.geometry.attributes;
      // Where the tip of each shoe is, from its ankle.
      const tips = [0, 1].map((s) => {
        const sole: THREE.Vector3[] = [];
        for (let i = 0; i < position.count; i++) {
          let weight = 0;
          for (let j = 0; j < 4; j++) if (skinIndex.getComponent(i, j) === FOOT + s) weight += skinWeight.getComponent(i, j);
          if (weight > 0.5 && position.getY(i) < 0.045) sole.push(new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.skeleton.boneInverses[FOOT + s]).setY(0));
        }
        const far = Math.max(...sole.map((v) => v.length()));
        return sole.filter((v) => v.length() > 0.88 * far).reduce((sum, v) => sum.add(v), new THREE.Vector3());
      });
      p.vz = p.speed = 4.7;
      const landed: number[] = [];
      const was = [true, true];
      for (let n = 0; n < 180; n++) {
        p.z += p.vz * DT;
        person.update(p, DT, n * DT);
        for (const s of [0, 1]) {
          const { down, pitch } = motion.feet[s];
          if (n > 60 && down) {
            const tip = tips[s].clone().transformDirection(bones[FOOT + s].matrixWorld);
            expect(Math.abs(Math.atan2(tip.x, tip.z)), `shoe ${s} at ${n}`).toBeLessThan(0.3);
            if (!was[s]) landed.push(pitch);
          }
          was[s] = down;
        }
      }
      expect(landed.length).toBeGreaterThan(3);
      for (const pitch of landed) expect(pitch).toBeLessThan(-0.08);
    } finally {
      Motion.ground = ground;
    }
  });
});
