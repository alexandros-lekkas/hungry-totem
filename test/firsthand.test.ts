/** What a survivor's hands do in his own view: the punch, the hands of emotes, small things taken and fed, and what is let go. */
import * as THREE from 'three';
import { beforeAll, expect, it, vi } from 'vitest';
import './measure';
import type { Player } from '../src/sim/game';
import { Emote } from '../src/sim/emotes';

const { FirstPerson, leaving, sizeOf, EYE_AT } = await import('../src/render/firstperson');
const { makeBody, bodiesReady } = await import('../src/render/person');
const { Motion } = await import('../src/render/motion');
const { outfitFor } = await import('../src/render/mould');
const { fetched } = await import('../src/render/signs');

const DT = 1 / 60;
type Inside = { arms?: { parts: THREE.Mesh[]; root?: THREE.Group }; things?: Map<string, THREE.Object3D>; food: Record<string, THREE.Object3D>; pass?: (...a: unknown[]) => void };
async function eyes(more: Partial<Player> = {}) {
  const body = makeBody('0');
  while (!bodiesReady()) await new Promise((r) => setTimeout(r, 5));
  const person = new THREE.Group();
  const own = new FirstPerson('0', undefined, body as never);
  person.add(own.root);
  const m = new Motion(outfitFor('0').frame, '0', 1);
  const cam = new THREE.PerspectiveCamera(72, 16 / 9, 0.06, 100);
  cam.position.set(0, 1.5, 0.1);
  cam.rotation.y = Math.PI;
  cam.updateMatrixWorld(true);
  const p = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, aim: 0, speed: 0, status: 'up', role: 'survivor', limp: 0, carry: -1, grip: -1, lantern: false, food: 0, stun: 0, windup: 0, hold: 0, grounded: true, pose: 0, emote: 0, fuse: 0, ...more } as unknown as Player;
  let time = 0;
  const go = () => { time += DT; m.punch += DT; own.update(p, m, person, cam, DT, time, 'coconut'); person.updateMatrixWorld(true); };
  const inside = own as unknown as Inside;
  go();
  for (let i = 0; i < 400 && !inside.arms?.parts[3].geometry.index; i++) { await new Promise((r) => setTimeout(r, 5)); go(); }
  for (let i = 0; i < 60; i++) go();
  const seen = (o: THREE.Object3D) => o.getWorldPosition(new THREE.Vector3()).project(cam);
  return { own, m, p, go, cam, person, inside, seen };
}
beforeAll(async () => {
  // Whoever paints the clothes: nobody looks at them here.
  vi.stubGlobal('Worker', class {
    onmessage?: (e: unknown) => void;
    postMessage({ key }: { key: string }) { queueMicrotask(() => this.onmessage?.({ data: { key, picture: { width: 1, height: 1, data: new Uint8ClampedArray(4) } } })); }
    terminate() {}
  });
  await eyes();
}, 30000);

it('a punch is drawn back, lands in the middle, stays there and never shows the end of the arm', async () => {
  const { m, go, cam, inside, seen } = await eyes();
  m.fist = 1;
  m.punch = -DT / 2;
  const at: (THREE.Vector3 | undefined)[] = [];
  for (let i = 0; i < 26; i++) {
    go();
    const fist = inside.arms!.parts[3];
    at.push(fist.visible ? seen(fist) : undefined);
    if (!fist.visible) continue;
    fist.geometry.computeBoundingBox();
    const end = new THREE.Vector3(0, 0, fist.geometry.boundingBox!.min.z).applyMatrix4(fist.matrixWorld).project(cam);
    expect(end.z < 1 && Math.abs(end.x) < 1.05 && Math.abs(end.y) < 1.05).toBe(false);
  }
  // Two pictures low on the right, before it goes.
  for (const v of at.slice(0, 2)) { expect(v!.x).toBeGreaterThan(0.3); expect(v!.y).toBeLessThan(-0.7); }
  const there = at.filter((v) => v && Math.abs(v.x) < 0.1 && v.y > -0.45);
  expect(there.length).toBeGreaterThanOrEqual(4);
  // And it is not whisked away: the way back takes longer than the way out.
  expect(at.filter(Boolean).length).toBeGreaterThanOrEqual(18);
});

it('waving, pointing, beckoning, hushing and thumb up have a hand of their own', async () => {
  const { p, go, inside } = await eyes();
  // Until the shapes of the hands are there, however slow the machine is.
  while (!fetched()) await new Promise((r) => setTimeout(r, 5));
  for (const emote of [Emote.wave, Emote.point, Emote.come, Emote.hush, Emote.thumb]) {
    p.emote = emote;
    for (let i = 0; i < 40; i++) go();
    const shown = (inside.arms!.root?.children ?? []).filter((o) => o.visible && (o as THREE.Mesh).isMesh);
    expect(shown.length, `emote ${emote}`).toBe(2);
    expect(inside.arms!.parts.some((o) => o.visible)).toBe(false);
    p.emote = 0;
    for (let i = 0; i < 60; i++) go();
    expect(inside.arms!.root!.children.some((o) => o.visible && (o as THREE.Mesh).isMesh)).toBe(false);
  }
});

it('food you take comes up from where it lay, without a jump, and stays in the hand', async () => {
  const { own, p, go, inside } = await eyes();
  const lay = new THREE.Vector3(0.2, 0.15, 1.3);
  inside.pass!('coconut', lay, new THREE.Quaternion());
  p.food = 1;
  let last = lay.clone();
  let held!: THREE.Object3D;
  for (let i = 0; i < 40; i++) {
    go();
    const thing = [inside.things!.get('coconut'), inside.food.coconut].filter((o) => o?.visible);
    expect(thing.length, `picture ${i}`).toBe(1);
    const now = thing[0]!.getWorldPosition(new THREE.Vector3());
    expect(now.distanceTo(last), `picture ${i}`).toBeLessThan(0.3);
    last = now;
    held = thing[0]!;
  }
  // Its middle is where food is held.
  expect(held.localToWorld(sizeOf(held).middle.clone()).distanceTo(own.snack)).toBeLessThan(0.03);
});

it('what you put down or throw never looks bigger than it did in your hand', () => {
  for (const hot of [0.25, 1.6]) {
    const eye = new THREE.Vector3(0, 1.5, 0);
    EYE_AT?.copy(eye);
    const thing = new THREE.Object3D();
    thing.position.set(-0.5, 0.95, 1);
    thing.scale.setScalar(0.5);
    thing.userData.inFront = true;
    const size = () => thing.scale.x / thing.position.distanceTo(eye);
    const most = size() * 1.05;
    const item = { x: 0, y: 1.2, z: 0.7, q: [0, 0, 0, 1], hot };
    for (let t = 0; t < 0.6; t += DT) {
      item.y = hot > 1 ? 1.2 + 3 * t - 4.9 * t * t : Math.max(0.2, 1.2 - 4.9 * t * t);
      if (hot > 1) item.z = 0.7 + 12 * t;
      if (!leaving(thing, item, true, DT)) break;
      thing.userData.inFront = false;
      if (t < 0.3) expect(size(), `${hot} at ${t.toFixed(2)}`).toBeLessThan(most);
      expect(thing.position.y).toBeGreaterThan(-0.05);
    }
  }
});

it('whoever is punched jerks in the same picture, away from the fist', () => {
  const still = () => {
    const m = new Motion(outfitFor('hermit').frame, 'hermit', 1.6);
    return m as unknown as { takes(x: number, z: number): void; hitP: { x: number }; hitR: { x: number } };
  };
  const front = still();
  front.takes(0, -1);
  expect(front.hitP.x).toBeLessThan(-0.1);
  const side = still();
  side.takes(1, 0);
  expect(side.hitR.x).toBeLessThan(-0.05);
});
