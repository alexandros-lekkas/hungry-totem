/** Nothing of a body goes where it cannot: bags stay out of heads, and whoever crawls lies on the ground, not in it. */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import type { Player } from '../src/sim/game';
import './measure';
import { sameLuck } from './play';

vi.mock('../src/render/clothes', async () => { const { Texture } = await import('three'); return { clothesOf: () => [new Texture(), undefined] }; });
sameLuck();
const { Person, bodiesReady, makeBody, lookKey } = await import('../src/render/person');
const { Motion } = await import('../src/render/motion');

const DT = 1 / 60;
const [HEAD, FOOT, PACK] = [2, 11, 15];
const PEOPLE = ['0', '1', '2', '3', '4', '5', '6', '7'];

beforeAll(async () => {
  Motion.ground = () => 0;
  for (const k of PEOPLE) makeBody(k as '0');
  for (let i = 0; !bodiesReady(); i++) if (i > 500) throw new Error('no bodies'); else await new Promise((r) => setTimeout(r, 20));
});

const at = new THREE.Vector3();
/** One body after some seconds of the same,. */
function play(who: string, how: Partial<Player>, seconds: number, seen: (skin: (i: number, from?: THREE.Vector3) => THREE.Vector3, n: number, bones: THREE.Bone[]) => void) {
  const p = {
    id: 0, role: 'survivor', look: Number(who), status: 'up', x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: how.speed ?? 0, yaw: 0, aim: 0, speed: 0, hp: 3, food: 0, stamina: 100, tired: false,
    grounded: true, pose: 0, poseTime: 0, limp: 0, q: [0, 0, 0, 1], heldBy: -1, hiding: -1, carry: -1, grip: -1, stun: 0, windup: 0, swings: 0, hold: 0, face: 0, lantern: false, ...how,
  } as unknown as Player;
  const person = new Person(makeBody(lookKey(p, 'clown')), false);
  const { mesh } = person as unknown as { mesh: THREE.SkinnedMesh };
  for (let n = 0; n < seconds * 60; n++) {
    p.z += p.vz * DT;
    p.poseTime += DT;
    person.update(p, DT, n * DT);
    if (n < 40 || n % 10) continue;
    mesh.skeleton.update();
    seen((i, from) => mesh.applyBoneTransform(i, from ? at.copy(from) : at.fromBufferAttribute(mesh.geometry.getAttribute('position') as THREE.BufferAttribute, i)).applyMatrix4(mesh.matrixWorld), n, mesh.skeleton.bones);
  }
  person.dispose();
}
function points(who: string) {
  const g = makeBody(who as '0').geometry;
  const [pos, bone, much] = ['position', 'skinIndex', 'skinWeight'].map((n) => g.getAttribute(n));
  const main = (i: number) => [0, 1, 2, 3].reduce((a, k) => (much.getComponent(i, k) > much.getComponent(i, a) ? k : a), 0);
  const all = Array.from({ length: pos.count }, (_, i) => i);
  return { pos, all, of: (b: number) => all.filter((i) => bone.getComponent(i, main(i)) === b) };
}

describe('bodies', () => {
  it.each(['6', '7'])('the bed on the bag of %s stays out of the head but for the curls', (who) => {
    const { pos, of } = points(who);
    const head = of(HEAD);
    // A point of the face moves with the head alone, so it tells where the middle of the head is.
    const face = head.reduce((a, i) => (pos.getZ(i) > pos.getZ(a) && Math.abs(pos.getX(i)) < 0.05 ? i : a));
    const [low, high] = [Math.min(...head.map((i) => pos.getY(i))), Math.max(...head.map((i) => pos.getY(i)))];
    const middle = new THREE.Vector3(0, (low + high) / 2, 0);
    const top = Math.max(...of(PACK).map((i) => pos.getY(i)));
    const bed = of(PACK).filter((i) => pos.getY(i) > top - 0.3);
    /** The most of the bed that is ever within the head, taken for a ball. */
    const within = (how: Partial<Player>) => {
      let most = 0;
      play(who, how, 2, (skin) => {
        const mid = skin(face, middle).clone();
        most = Math.max(most, bed.filter((i) => skin(i).distanceTo(mid) < 0.34).length / bed.length);
      });
      return most;
    };
    const standing = within({});
    for (const how of [{ pose: 5, speed: 2 }, { pose: 5 }, { pose: 6 }, { status: 'down', speed: 0.6 }] as Partial<Player>[]) expect(within(how), JSON.stringify(how)).toBeLessThan(standing + 0.15);
  });

  it.each(PEOPLE)('%s crawls on the ground, not in it', (who) => {
    const { all, of } = points(who);
    const shoes = [FOOT, FOOT + 1].flatMap(of);
    const legs = [FOOT - 4, FOOT - 3, FOOT - 2, FOOT - 1].flatMap(of);
    let [low, sole, knee] = [9, 9, -9];
    play(who, { status: 'down', speed: 0.6 }, 3, (skin, n) => {
      if (n <= 80) return;
      for (const i of all) low = Math.min(low, skin(i).y);
      for (const i of shoes) sole = Math.min(sole, skin(i).y);
      knee = Math.max(knee, legs.reduce((a, i) => Math.min(a, skin(i).y), 9));
    });
    expect(low).toBeGreaterThan(-0.05);
    expect(sole).toBeLessThan(0.08);
    // The lower knee, at every moment.
    expect(knee).toBeLessThan(0.07);
  });

  // Bent further, the heel of the shoe goes into the leg and the trousers come out through it.
  it.each(PEOPLE)('%s does not lay the shoes flat against the legs while crawling', (who) => {
    const bends: number[] = [];
    const [leg, foot] = [new THREE.Quaternion(), new THREE.Quaternion()];
    play(who, { status: 'down', speed: 0.6 }, 4, (_skin, n, bones) => {
      if (n > 80) for (const s of [0, 1]) bends.push(bones[FOOT - 2 + s].getWorldQuaternion(leg).angleTo(bones[FOOT + s].getWorldQuaternion(foot)));
    });
    expect(bends.reduce((a, b) => a + b) / bends.length).toBeLessThan(0.75);
  });
});
