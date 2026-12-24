/** In a bush the sign "come out" stays until you have come out twice yourself: looking at it teaches nobody the key. */
import * as THREE from 'three';
import { afterAll, expect, it, vi } from 'vitest';
import { fillWithBots } from '../src/net/lobby';
import { Game, idleInput } from '../src/sim/game';
import { HIDING_SPOTS } from '../src/sim/island';

/** Answers to everything and does nothing. */
const dumb = (own: object = {}): any => new Proxy(Object.assign(() => undefined, own), {
  get: (t: any, k) => (k in t ? t[k] : k === 'then' ? undefined : k === Symbol.toPrimitive ? () => 0 : k === Symbol.iterator ? () => Array.from({ length: 8 }, () => dumb())[Symbol.iterator]() : (t[k] = dumb())),
  apply: () => dumb(),
});
vi.stubGlobal('document', { getElementById: () => dumb({ classList: { contains: () => false } }), createElement: () => dumb(), createElementNS: () => dumb(), querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, body: dumb(), fonts: { load: () => [] } });
vi.stubGlobal('localStorage', { getItem: () => null, setItem() {}, removeItem() {} });
vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {} }));
vi.stubGlobal('location', { search: '', href: 'http://none/', origin: 'http://none' });
vi.stubGlobal('addEventListener', () => {});
vi.stubGlobal('innerWidth', 1366);
vi.stubGlobal('innerHeight', 768);
afterAll(() => void vi.unstubAllGlobals());
const { Interact } = await import('../src/render/interact');
const { knows } = await import('../src/known');

function sitting() {
  const { world } = new Game(fillWithBots([{ name: 'Ann', look: 0, bot: false }], 5), 7, 3), p = world.players[0], bush = HIDING_SPOTS[0];
  world.phase = 'play';
  Object.assign(p, { role: 'survivor', hp: 3, food: 0, carry: -1, x: bush.x, y: bush.y, z: bush.z, hiding: 0 });
  const signs = new Interact({ touchables: { scene: new THREE.Scene(), items: world.items.map(() => new THREE.Object3D()), props: [], people: [] }, camera: new THREE.PerspectiveCamera(), spot: () => ({ x: 600, y: 300, behind: false }), speak() {} }, false, () => undefined);
  let time = 0;
  const sit = (seconds: number) => { for (let i = 0; i < seconds * 4; i++) signs.update(world, 0, 0.25, (time += 0.25)); };
  return { sit, press: () => signs.press({ ...idleInput(0), tapUse: true }, world, 0), shown: () => (signs as unknown as { main: { shown: boolean } }).main.shown };
}

it('stays for as long as you sit there', () => {
  const { sit, shown } = sitting();
  sit(1);
  expect(shown()).toBe(true);
  sit(14);
  expect(shown()).toBe(true);
  expect(knows('door')).toBe(false);
});

it('goes once you have come out twice', () => {
  const { sit, press, shown } = sitting();
  sit(1);
  press();
  sit(1);
  expect(shown()).toBe(true);
  press();
  sit(1);
  expect(shown()).toBe(false);
});
