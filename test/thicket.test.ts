import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import './measure';
import { lair } from '../src/render/lair';
import { bush } from '../src/render/plants';
import { HIMSELF, UNSEEN } from '../src/sim/gimmick';
import type { World } from '../src/sim/game';
import { Thicket, WALKS, type Lurk } from '../src/render/thicket';

const { Guises } = await import('../src/render/guise');

const lurk = (is: Lurk['is'], more: Partial<Lurk> = {}): Lurk => ({ is, leaps: false, inside: false, mine: false, x: 0, y: 0, z: 0, ...more });
let clock = 0;
const run = (t: Thicket, k: Lurk, secs: number, cam = { x: 0, z: 7 }) => { for (let s = 0; s < secs; s += 1 / 30) t.update(k, cam, 1 / 30, clock += 1 / 30); t.root.updateMatrixWorld(true); };
const drawn = (t: Thicket) => t.root.children.filter((o) => o.visible).length + (t.caught.visible ? 1 : 0);

describe('the bush the Hermit becomes', () => {
  it('costs no more than two bushes', () => {
    const two = (bush().index!.count / 3) * 2;
    expect(lair(false).geometry.index!.count / 3).toBeLessThanOrEqual(two);
    // Weak machines get a lighter one.
    expect(lair(true).geometry.index!.count / 3).toBeLessThan(two / 2);
  });
  it('leaves his eyes free for whoever looks, from every side', () => {
    const t = new Thicket();
    const ray = new THREE.Raycaster();
    let free = 0;
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const cam = new THREE.Vector3(Math.sin(a) * 7, 1.9, Math.cos(a) * 7);
      run(t, lurk('in'), 2, cam);
      for (const side of [-1, 1]) {
        const eye = new THREE.Vector3(Math.sin(t.gaze) * 0.72 + side * 0.13 * Math.cos(t.gaze), 1.3, Math.cos(t.gaze) * 0.72 - side * 0.13 * Math.sin(t.gaze));
        ray.set(cam, eye.clone().sub(cam).normalize());
        ray.far = cam.distanceTo(eye);
        t.bush.geometry.boundingSphere = null;
        free += ray.intersectObject(t.bush).length ? 0 : 1;
      }
    }
    expect(free).toBeGreaterThanOrEqual(46);
  });
  it('comes up to his knees while he is still seen, and closes only once he is gone', () => {
    const t = new Thicket();
    run(t, lurk('soon'), 2);
    expect(t.grown).toBeCloseTo(0.4, 2);
    run(t, lurk('in'), 0.4);
    expect(t.grown).toBe(1);
    run(t, lurk('soon', { inside: true }), 0.1);
    expect(t.bush.visible).toBe(false);
  });
  it('flies apart at once when he leaps, and walks a few steps with him when he only goes', () => {
    const t = new Thicket();
    run(t, lurk('in'), 1);
    run(t, lurk('out', { leaps: true }), 0.05);
    expect(t.bush.visible).toBe(false);
    expect(t.caught.visible).toBe(true);
    expect(drawn(t)).toBe(2);
    t.clear();
    run(t, lurk('in'), 1);
    // From the first picture on it is over his shoulders.
    t.update(lurk('out'), { x: 0, z: 7 }, 1 / 60, clock += 1 / 60);
    expect(t.walks).toBe(true);
    expect(t.bush.position.y).toBeGreaterThan(0.45);
    run(t, lurk('out'), WALKS * 0.6);
    expect(t.bush.visible).toBe(true);
    expect(t.walks).toBe(true);
    expect(t.bush.position.y).toBeGreaterThan(0.45);
    expect(t.eyes(new THREE.Vector3()).y).toBeGreaterThan(2);
    run(t, lurk('out'), WALKS);
    expect(t.bush.visible).toBe(false);
    // Nothing stays in the scene for ever.
    run(t, lurk('out'), 40);
    expect(drawn(t)).toBe(0);
  });
  it('is gone when a match or a film begins anew', () => {
    const t = new Thicket();
    run(t, lurk('in'), 1);
    t.clear();
    expect(drawn(t)).toBe(0);
  });
  it('never shows four eyes: his head is in the bush as long as it walks', () => {
    const k = { id: 0, x: 0, y: 0, z: 0, yaw: 0, aim: 0, speed: 0, grounded: true, role: 'killer', status: 'up', hiding: -1, limp: 0, windup: 0, stun: 0, carry: -1, grip: -1, guise: UNSEEN };
    const world = { phase: 'play', killerLook: 'hermit', props: [], items: [], players: [k, { ...k, id: 1, z: 7, role: 'survivor', guise: HIMSELF }] } as unknown as World;
    const guises = new Guises(), camera = new THREE.PerspectiveCamera();
    camera.position.set(0, 1.9, 7);
    let head = true, both = 0, walked = 0;
    const people = world.players.map(() => ({ root: new THREE.Object3D(), head: undefined, wear() {}, tuck(on: boolean) { head = !on; } })) as unknown as Parameters<typeof guises.update>[3];
    const { eyes, thicket } = guises as unknown as { eyes: THREE.Group; thicket: Thicket };
    const go = (secs: number) => { for (let s = 0; s < secs; s += 1 / 30) {
      guises.update(world, world, 1, people, new THREE.Group(), camera, false, 1 / 30, clock += 1 / 30);
      if (k.guise === HIMSELF && thicket.walks) walked++;
      if (k.guise === HIMSELF && head && eyes.visible) both++;
    } };
    for (const speed of [3, 6.6]) {
      Object.assign(k, { guise: UNSEEN, speed: 0 });
      go(2);
      Object.assign(k, { guise: HIMSELF, speed });
      go(0.3);
      expect(head).toBe(speed > 5);
      go(1.5);
      expect(head).toBe(true);
    }
    expect(walked).toBeGreaterThan(10);
    expect(both).toBe(0);
  });
});
