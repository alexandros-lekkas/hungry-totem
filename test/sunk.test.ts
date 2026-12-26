/** Far off his body goes into the dark (gleam.ts). It only lets through what was drawn before it: once it was drawn before the sky, and stood there black. */
import { beforeAll, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import type { Player } from '../src/sim/game';
import { bodies } from './measure';
import { sameLuck } from './play';

vi.mock('../src/render/clothes', async () => { const { Texture } = await import('three'); return { clothesOf: () => [new Texture(), undefined] }; });
vi.stubGlobal('document', { createElement: () => ({ getContext: () => ({ createRadialGradient: () => ({ addColorStop: () => undefined }), fillRect: () => undefined }) }) });
sameLuck();
const { Person, makeBody, lookKey } = await import('../src/render/person');
const { HELD } = await import('../src/render/bodies');
const { makeSky } = await import('../src/render/sky');

beforeAll(bodies);
const stander = (killer: boolean) => ({
  id: 0, role: killer ? 'killer' : 'survivor', look: 0, status: 'up', x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, aim: 0, speed: 0, hp: 3, food: 0, stamina: 100, tired: false, grounded: true,
  pose: 0, poseTime: 0, limp: 0, q: [0, 0, 0, 1], heldBy: -1, hiding: -1, carry: -1, grip: -1, stun: 0, windup: 0, swings: 0, hold: 0, face: 0, lantern: false,
}) as unknown as Player;

it.each(['fisherman', 'clown', 'hermit', 'junkman'])('draws the %s after the sky when he is far off, and lets only him go', (who) => {
  const p = stander(true), person = new Person(makeBody(lookKey(p, who as 'clown')), true);
  person.view = new THREE.PerspectiveCamera();
  person.view.position.set(0, 1.5, 30);
  person.watched = true;
  for (let i = 0; i < 5; i++) person.update(p, 1 / 60, i / 60);
  const drawn: THREE.Mesh[] = [];
  person.root.traverse((o) => { if (o instanceof THREE.Mesh && (o.material as THREE.Material).userData.sunk) drawn.push(o); });
  expect(drawn.length).toBeGreaterThan(0);
  for (const o of drawn) {
    expect(o.renderOrder).toBeGreaterThan(makeSky().renderOrder);
    expect((o.material as THREE.Material).blending).toBe(THREE.CustomBlending);
  }
  person.sink(0.2);
  for (const o of drawn) expect((o.material as THREE.Material).userData.sunk.value).toBe(0.2);
  // Your own hands and what they hold stay.
  expect(HELD.userData.sunk.value).toBe(1);
  person.sink(1);
});
