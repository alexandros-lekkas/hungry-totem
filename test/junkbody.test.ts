/** The Junkman's own body: he folds up into nothing and comes out whole, the lamp swings on when he stops, and he sees his claw. */
import * as THREE from 'three';
import { beforeAll, expect, it, vi } from 'vitest';
import './measure';
import type { Player } from '../src/sim/game';
import { buildIsland, sizeFor } from '../src/sim/island';

const { Person, makeBody } = await import('../src/render/person');
const { FirstPerson } = await import('../src/render/firstperson');
const { Motion } = await import('../src/render/motion');
const { outfitFor } = await import('../src/render/mould');
const { Lamp } = await import('../src/render/junkmoves');

const DT = 1 / 60;
type Bones = { bones: THREE.Bone[] };
const him = (more: Partial<Player> = {}) => ({ id: 0, role: 'killer', look: 0, status: 'up', x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, aim: 0, speed: 0, hp: 3, food: 0, stamina: 100, grounded: true, pose: 0, poseTime: 0, limp: 0, q: [0, 0, 0, 1], heldBy: -1, hiding: -1, carry: -1, grip: -1, stun: 0, windup: 0, swings: 0, hold: 0, trick: 0, ledge: 0, emote: 0, fuse: 0, lantern: false, ...more }) as unknown as Player;
async function body() {
  const made = makeBody('junkman');
  while (!made.ready) await new Promise((r) => setTimeout(r, 5));
  return made;
}
beforeAll(() => {
  buildIsland(7, sizeFor(5));
  Motion.ground = () => 0;
  vi.stubGlobal('Worker', class {
    onmessage?: (e: unknown) => void;
    postMessage({ key }: { key: string }) { queueMicrotask(() => this.onmessage?.({ data: { key, picture: { width: 1, height: 1, data: new Uint8ClampedArray(4) } } })); }
    terminate() {}
  });
});

it('costs no more than the Hermit with his hammer', async () => {
  const hermit = makeBody('hermit');
  while (!hermit.ready) await new Promise((r) => setTimeout(r, 5));
  expect((await body()).geometry.index!.count).toBeLessThan(hermit.geometry.index!.count + hermit.weapon!.index!.count);
});

it('folds up into the part, and is whole again after it', async () => {
  const person = new Person(await body(), true);
  const { bones } = person as unknown as Bones;
  const p = him();
  let time = 0;
  const go = (n = 1) => { for (let i = 0; i < n; i++) person.update(p, DT, (time += DT)); };
  go(30);
  const at = new THREE.Vector3(0, 0.12, 0);
  for (const out of [false, true]) {
    person.fold = { u: out ? 0 : 1, out, at };
    go();
    for (const b of bones.slice(0, 16)) {
      expect(b.scale.x).toBeLessThan(0.05);
      expect(b.getWorldPosition(new THREE.Vector3()).distanceTo(at)).toBeLessThan(0.05);
    }
  }
  // Bursting out, the claw is there before his legs are.
  person.fold = { u: 0.4, out: true, at };
  go();
  expect(bones[6].scale.x).toBeGreaterThan(0.9);
  expect(bones[9].scale.x).toBeLessThan(0.1);
  person.fold = undefined;
  go();
  for (const b of bones) expect(b.scale.x).toBeGreaterThan(0.9);
});

it('running, the claw reaches the ground and never goes far into it', async () => {
  const person = new Person(await body(), true);
  const p = him({ vz: 6.6, speed: 6.6 });
  const { bones } = person as unknown as Bones;
  let [time, low] = [0, 9];
  for (let i = 0; i < 180; i++) {
    p.z += 6.6 * DT;
    person.update(p, DT, (time += DT));
    if (i < 60) continue;
    person.root.updateMatrixWorld(true);
    // The tips of the claw, seen from the elbow.
    low = Math.min(low, new THREE.Vector3(-0.07, -0.6, 0.12).applyMatrix4(bones[6].matrixWorld).y);
  }
  expect(low).toBeLessThan(0.1);
  expect(low).toBeGreaterThan(-0.15);
});

it('his eye hangs in the middle of its cage, however the lamp swings', async () => {
  const person = new Person(await body(), true);
  const { mesh } = person as unknown as { mesh: THREE.SkinnedMesh };
  const p = him();
  let time = 0;
  const seen: number[] = [];
  for (let i = 0; i < 120; i++) {
    p.speed = p.vz = i < 60 ? 6.6 : 0;
    p.z += p.vz * DT;
    person.update(p, DT, (time += DT));
    if (i % 20) continue;
    person.root.updateMatrixWorld(true);
    mesh.skeleton.update();
    const [cage, v, bone] = [new THREE.Box3(), new THREE.Vector3(), mesh.geometry.getAttribute('skinIndex')];
    for (let k = 0; k < bone.count; k++) if (bone.getX(k) === 14) cage.expandByPoint(mesh.applyBoneTransform(k, v.fromBufferAttribute(mesh.geometry.getAttribute('position'), k)).applyMatrix4(mesh.matrixWorld));
    seen.push(cage.getCenter(v).distanceTo(new THREE.Box3().setFromObject(person.root.getObjectByName('eyes')!).getCenter(new THREE.Vector3())));
  }
  expect(Math.max(...seen)).toBeLessThan(0.22);
});

it('the lamp goes on swinging when he stops', () => {
  const lamp = new Lamp();
  const [at, none, turn] = [new THREE.Vector3(0, 2, 0), new THREE.Quaternion(), new THREE.Quaternion()];
  const lean = () => 2 * Math.acos(Math.min(1, Math.abs(turn.w)));
  for (let i = 0; i < 60; i++) { at.z += 5 * DT; lamp.update(at, none, none, DT, turn); }
  let much = 0;
  for (let i = 0; i < 90; i++) { lamp.update(at, none, none, DT, turn); if (i > 45) much = Math.max(much, lean()); }
  expect(much).toBeGreaterThan(0.05);
  for (let i = 0; i < 900; i++) lamp.update(at, none, none, DT, turn);
  expect(lean()).toBeLessThan(0.02);
});

it('sees his own claw, which rakes across his view and never shows its end', async () => {
  const person = new THREE.Group();
  const own = new FirstPerson('junkman', undefined, (await body()) as never);
  person.add(own.root);
  const m = new Motion(outfitFor('junkman').frame, 'junkman', 1);
  const cam = new THREE.PerspectiveCamera(72, 16 / 9, 0.06, 100);
  cam.position.set(0, 2, 0.1);
  cam.rotation.y = Math.PI;
  cam.updateMatrixWorld(true);
  const p = him();
  const inside = own as unknown as { claw: THREE.Mesh; arms?: { parts: THREE.Mesh[] } };
  let time = 0;
  const go = (n = 1) => { for (let i = 0; i < n; i++) { time += DT; own.update(p, m, person, cam, DT, time, 'coconut'); person.updateMatrixWorld(true); } };
  const palm = () => inside.claw.getWorldPosition(new THREE.Vector3()).project(cam);
  go();
  while (!inside.claw.geometry.index) { await new Promise((r) => setTimeout(r, 5)); go(); }
  go(60);
  expect(inside.claw.visible).toBe(true);
  expect(palm().x).toBeGreaterThan(0.2);
  const clock = m as unknown as { strike: number };
  let left = 9;
  for (let t = -0.3; t < 0.5; t += DT) {
    p.windup = Math.max(0, -t);
    clock.strike = t > 0 ? t : 9;
    go();
    const end = new THREE.Vector3(0, 0, -0.95).applyMatrix4(inside.claw.matrixWorld).project(cam);
    expect(end.z < 1 && Math.abs(end.x) < 1 && Math.abs(end.y) < 1, `the end shows at ${t.toFixed(2)}`).toBe(false);
    if (t > 0) left = Math.min(left, palm().x);
  }
  expect(left).toBeLessThan(0);
  // Swimming, the claw on one side and the glove on the other.
  p.windup = 0;
  p.pose = 5;
  go(60);
  expect(inside.claw.visible).toBe(false);
  expect(inside.arms!.parts.map((o) => o.visible)).toEqual([true, true, false, false]);
  own.hide();
  expect(inside.claw.visible).toBe(false);
});

it('uneven frame times do not shake the lamp on a steady walk', () => {
  const lamp = new Lamp();
  const at = new THREE.Vector3(0, 2, 0), none = new THREE.Quaternion(), turn = new THREE.Quaternion();
  lamp.update(at, none, none, DT, turn);
  // One continuous sideways step. Compare the same instant at even and uneven frame rates.
  const even = new Lamp(), reference = new THREE.Quaternion();
  even.update(at, none, none, DT, reference);
  let worst = 0;
  for (let i = 0; i < 60; i++) {
    for (const dt of [0.01, 0.015]) {
      at.x += 2 * dt;
      lamp.update(at, none, none, dt, turn);
    }
    even.update(at, none, none, 0.025, reference);
    worst = Math.max(worst, turn.angleTo(reference));
  }
  expect(worst).toBeLessThan(0.02);
});
