/** Through your own eyes on a wall: both hands stay on the edge while you hang from it and pull yourself up. */
import * as THREE from 'three';
import { beforeAll, expect, it, vi } from 'vitest';
import './measure';
import type { Player } from '../src/sim/game';
import { Pose } from '../src/sim/move';
import { SOLIDS, buildIsland, indexSolids, inlandAt, landHeight } from '../src/sim/island';

const { FirstPerson } = await import('../src/render/firstperson');
const { makeBody, bodiesReady } = await import('../src/render/person');
const { Motion } = await import('../src/render/motion');
const { outfitFor } = await import('../src/render/mould');

const DT = 1 / 60;
beforeAll(() => {
  buildIsland(4001, 181);
  vi.stubGlobal('Worker', class {
    onmessage?: (e: unknown) => void;
    postMessage({ key }: { key: string }) { queueMicrotask(() => this.onmessage?.({ data: { key, picture: { width: 1, height: 1, data: new Uint8ClampedArray(4) } } })); }
    terminate() {}
  });
}, 30000);

it.each([['wide', 16 / 9, 0], ['upright', 9 / 19, 0], ['looking aside', 16 / 9, 0.6]])('holds the edge with both hands, %s', async (_, aspect, aside) => {
  let c = { x: 0, z: 0 };
  for (let x = -60; x < 60; x += 2) if (inlandAt(x, 0) > 12) { c = { x, z: 0 }; break; }
  const h = landHeight(c.x, c.z), top = h + 2.4;
  SOLIDS.length = 0;
  SOLIDS.push({ x: c.x, z: c.z + 1.4, y0: h - 1, y1: top, r: 0, hx: 4, hz: 1, sin: 0, cos: 1, bounce: 0 });
  indexSolids();
  const body = makeBody('0');
  while (!bodiesReady()) await new Promise((r) => setTimeout(r, 5));
  const person = new THREE.Group(), own = new FirstPerson('0', undefined, body as never);
  person.add(own.root);
  const m = new Motion(outfitFor('0').frame, '0', 1), cam = new THREE.PerspectiveCamera(72, aspect, 0.06, 100);
  const p = { x: c.x, y: top - 1.45, z: c.z, vx: 0, vy: 0, vz: 0, yaw: 0, aim: aside, speed: 0, status: 'up', role: 'survivor', limp: 0, carry: -1, grip: -1, lantern: false, food: 0, stun: 0, windup: 0, hold: 0, grounded: false, pose: Pose.stand, poseTime: 0, ledge: 0, emote: 0, fuse: 0 } as unknown as Player;
  let time = 0;
  const go = () => {
    time += DT;
    person.position.set(p.x, p.y, p.z);
    cam.position.set(p.x, p.y + 1.5, p.z - 0.1);
    cam.rotation.set(0, Math.PI + aside, 0);
    cam.updateMatrixWorld(true);
    own.update(p, m, person, cam, DT, time, 'coconut');
    person.updateMatrixWorld(true);
  };
  const arms = () => (own as unknown as { arms?: { parts: THREE.Mesh[] } }).arms?.parts.slice(0, 2) ?? [];
  go();
  for (let i = 0; i < 400 && !arms()[1]?.geometry.index; i++) { await new Promise((r) => setTimeout(r, 5)); go(); }
  expect(arms().some((a) => a.visible)).toBe(false);
  Object.assign(p, { ledge: top, pose: Pose.hang });
  let stays: THREE.Vector3[] = [], seen = 0;
  for (let n = 0; n < 34; n++) {
    if (n === 11) p.pose = Pose.climb;
    if (n >= 11) p.y = Math.min(top, p.y + 3.6 * DT);
    go();
    if (n < 7) continue;
    const at = arms().map((a) => a.getWorldPosition(new THREE.Vector3()));
    arms().forEach((a) => expect(a.visible).toBe(true));
    // On the edge, not in the air before it and not in the wall.
    for (const v of at) { expect(v.y - top).toBeGreaterThan(-0.06); expect(v.y - top).toBeLessThan(0.06); expect(v.z - c.z).toBeGreaterThan(0.38); expect(v.z - c.z).toBeLessThan(0.6); }
    if (stays.length) at.forEach((v, i) => expect(v.distanceTo(stays[i])).toBeLessThan(0.02));
    stays = at;
    if (at.some((v) => { const q = v.clone().project(cam); return q.z < 1 && Math.abs(q.x) < 1 && Math.abs(q.y) < 1; })) seen++;
    // The end of the arm is never in the picture.
    for (const a of arms()) {
      a.geometry.computeBoundingBox();
      const end = new THREE.Vector3(0, 0, a.geometry.boundingBox!.min.z).applyMatrix4(a.matrixWorld).project(cam);
      expect(end.z < 1 && Math.abs(end.x) < 1 && Math.abs(end.y) < 1, `end in picture ${n}`).toBe(false);
    }
  }
  expect(seen).toBeGreaterThan(8);
  // Up there they are gone again.
  p.pose = Pose.stand;
  for (let n = 0; n < 12; n++) go();
  expect(arms().some((a) => a.visible)).toBe(false);
});
