/** Feet stay where and how they were put down while the body turns over them. */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import type { Player } from '../src/sim/game';
import { Pose } from '../src/sim/move';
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
  it.each([-1, 1])('keeps the supporting heel under a fast turn (%i)', (direction) => {
    const ground = Motion.ground;
    Motion.ground = () => 0;
    try {
      const p = stander(false);
      const person = new Person(makeBody('0'), false);
      const { bones, motion } = person as unknown as { bones: THREE.Bone[]; motion: { feet: { down: boolean }[] } };
      const last = [new THREE.Vector3(), new THREE.Vector3()];
      const planted = [false, false];
      let slide = 0;
      for (let n = 0; n < 100; n++) {
        if (n > 54) p.yaw += (direction * 2.84 - p.yaw) * 5 * DT;
        p.aim = p.yaw;
        person.update(p, DT, n * DT);
        for (const s of [0, 1]) {
          const at = new THREE.Vector3().setFromMatrixPosition(bones[FOOT + s].matrixWorld);
          if (n > 54 && planted[s] && motion.feet[s].down) slide = Math.max(slide, Math.hypot(at.x - last[s].x, at.z - last[s].z));
          last[s].copy(at);
          planted[s] = motion.feet[s].down;
        }
      }
      expect(slide).toBeLessThan(0.015);
    } finally {
      Motion.ground = ground;
    }
  });

  it.each([false, true])('bends the knee without a kick as the shoe lifts (stairs %s)', (stairs) => {
    const ground = Motion.ground;
    Motion.ground = (_x, z) => stairs ? Math.max(0, Math.floor((z - 3) / 0.42)) * 0.2 : 0;
    try {
      const p = stander(false);
      const person = new Person(makeBody('0'), false);
      const { bones } = person as unknown as { bones: THREE.Bone[] };
      const knees = [0, 1].map(() => ({ at: new THREE.Vector3(), velocity: new THREE.Vector3() }));
      let snap = 0;
      for (let n = 0; n < 140; n++) {
        p.speed = p.vz = Math.min(stairs ? 4.4 : 7, p.vz + 28 * DT);
        p.z += p.vz * DT;
        p.y += (Motion.ground(p.x, p.z, p.y) - p.y) * 18 * DT;
        person.update(p, DT, n * DT);
        knees.forEach(({ at, velocity }, s) => {
          const now = new THREE.Vector3().setFromMatrixPosition(bones[FOOT - 2 + s].matrixWorld);
          const change = now.clone().sub(at);
          if (n > 27) snap = Math.max(snap, change.distanceTo(velocity));
          at.copy(now);
          velocity.copy(change);
        });
      }
      expect(snap).toBeLessThan(0.145);
    } finally {
      Motion.ground = ground;
    }
  });

  it('catches a ledge with both hands and comes up smoothly from under it', () => {
    const ground = Motion.ground;
    Motion.ground = (_x, _z, y) => y > 1.9 ? 2 : 0;
    try {
      const p = stander(false);
      const person = new Person(makeBody('0'), false);
      const { bones, hands } = person as unknown as { bones: THREE.Bone[]; hands: THREE.Vector3[] };
      p.y = 0.75;
      let height = 0;
      for (let n = 0; n < 110; n++) {
        if (n >= 60 && n < 80) {
          p.pose = Pose.climb;
          p.ledge = 2;
          p.grounded = false;
          p.y += 3.6 * DT;
          p.poseTime += DT;
        } else if (n >= 80) {
          p.y = 2;
          p.grounded = true;
          p.pose = n < 91 ? Pose.low : Pose.stand;
        }
        person.update(p, DT, n * DT);
        if (n >= 66 && n <= 70) for (const hand of hands) {
          const y = hand.clone().applyMatrix4(person.root.matrixWorld).y;
          expect(Math.abs(y - 2.03)).toBeLessThan(0.07);
        }
        const now = bones[2].position.y;
        if (n >= 91) expect(Math.abs(now - height)).toBeLessThan(0.09);
        height = now;
      }
    } finally {
      Motion.ground = ground;
    }
  });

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
