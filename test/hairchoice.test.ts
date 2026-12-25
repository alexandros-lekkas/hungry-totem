/** Low chosen while playing: hair settles and its bones go, and they come back, without a jump (on a page that began on low: hairlow.test.ts). */
import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import type { Player } from '../src/sim/game';
import './measure';
import { sameLuck } from './play';

vi.mock('../src/render/clothes', async () => { const { Texture } = await import('three'); return { clothesOf: () => [new Texture(), undefined] }; });
sameLuck();
type Inside = { bones: THREE.Bone[]; mesh: THREE.SkinnedMesh; root: THREE.Object3D };
const { Person, bodiesReady, makeBody } = await import('../src/render/person');
const { quality } = await import('../src/render/quality');
const make = async (key: string) => {
  const body = makeBody(key);
  for (let i = 0; !bodiesReady(); i++) if (i > 500) throw new Error('no body'); else await new Promise((r) => setTimeout(r, 20));
  const killer = Number.isNaN(Number(key));
  const p = { id: 0, role: killer ? 'killer' : 'survivor', look: Number(key) || 0, status: 'up', x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, aim: 0, speed: 0, hp: 3, food: 0, stamina: 100, tired: false,
    grounded: true, pose: 0, poseTime: 0, limp: 0, q: [0, 0, 0, 1], heldBy: -1, hiding: -1, carry: -1, grip: -1, stun: 0, windup: 0, swings: 0, hold: 0, face: 0, lantern: false } as unknown as Player;
  const person = new Person(body, killer);
  return { body, p, person, inside: person as unknown as Inside };
};
const highest = (g: THREE.BufferGeometry) => { let most = 0; const { array } = g.getAttribute('skinIndex'); for (const b of array) most = Math.max(most, b); return most; };
/** Some points of the head in the world, as they are drawn. */
const points = ({ inside: { mesh, root }, body }: { inside: Inside; body: { geometry: THREE.BufferGeometry } }, list: number[]) => {
  root.updateMatrixWorld(true);
  const at = body.geometry.getAttribute('position') as THREE.BufferAttribute;
  return list.map((i) => mesh.applyBoneTransform(i, new THREE.Vector3().fromBufferAttribute(at, i)));
};

describe('hair', () => {
  it('comes and goes with a choice while playing: no jump, no point without a bone', async () => {
    quality.choose('high');
    // Two who look the same share a shape.
    const both = [await make('5'), await make('5')];
    const loose = both[0].body.geometry.getAttribute('skinIndex').array, list: number[] = [];
    for (let i = 0; i < loose.length / 4; i += 40) if ([0, 1, 2, 3].some((k) => loose[i * 4 + k] >= 24)) list.push(i);
    expect(list.length).toBeGreaterThan(20);
    let was: THREE.Vector3[][] = [];
    let usual = 0;
    const bones: number[] = [];
    for (let f = 0; f < 200; f++) {
      if (f === 60) quality.choose('low');
      if (f === 130) quality.choose('medium');
      for (const o of both) { o.p.z += 0.08; o.p.vz = o.p.speed = 4.8; o.person.update(o.p, 1 / 60, f / 60); }
      const now = both.map((o) => points(o, list).map((v) => v.setZ(v.z - o.p.z)));
      // Hair that comes or goes moves no more than running does: people need a moment to get going first.
      const step = was.length ? Math.max(...now.flatMap((l, n) => l.map((v, i) => v.distanceTo(was[n][i])))) : 0;
      expect(step, `picture ${f}`).not.toBeNaN();
      if (f >= 20 && f < 60) usual = Math.max(usual, step);
      if (f >= 60) expect(step, `picture ${f}`).toBeLessThan(usual * 1.15);
      was = now;
      bones[f] = both[0].inside.mesh.skeleton.bones.length;
      if (f === 100) {
        expect(highest(both[0].body.geometry)).toBeLessThan(24);
        expect(both[0].inside.root.children.filter((c) => (c as THREE.Bone).isBone).length).toBe(24);
      }
    }
    expect([bones[59], bones[100], bones[199]]).toEqual([33, 24, 33]);
    expect(highest(both[0].body.geometry)).toBeGreaterThanOrEqual(24);
  });
});
