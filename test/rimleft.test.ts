/** Leaving a match while something glows must not leave the line round it behind: the next match has things of its own, under the same numbers. */
import * as THREE from 'three';
import { afterAll, expect, it, vi } from 'vitest';
import { fillWithBots } from '../src/net/lobby';
import { Game } from '../src/sim/game';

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

it('glows round what lies here now, not round what lay there in the match you left', () => {
  const scene = new THREE.Scene();
  const touchables = { scene, items: [] as THREE.Object3D[], props: [], people: [] };
  const signs = new Interact({ touchables, camera: new THREE.PerspectiveCamera(), spot: () => ({ x: 600, y: 300, behind: false }), speak() {} }, false, () => undefined);
  /** A match in which you stand before the first thing, `x` metres along. */
  const match = (x: number) => {
    const { world } = new Game(fillWithBots([{ name: 'Ann', look: 0, bot: false }], 5), 7, 3), p = world.players[0];
    world.phase = 'play';
    for (const i of world.items) Object.assign(i, { x: 500, z: 500, y: 0, holder: -1, lost: 0 });
    Object.assign(p, { role: 'survivor', status: 'up', hiding: -1, limp: 0, carry: -1, food: 0, x, y: 0, z: 0, aim: 0, yaw: 0 });
    Object.assign(world.items[0], { x, y: 0, z: 1 });
    touchables.items = world.items.map((i) => {
      const o = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
      o.position.set(i.x, i.y, i.z);
      return o;
    });
    signs.begin();
    return world;
  };
  const glowing = () => scene.children.filter((o) => o.visible).map((o) => o.matrixWorld.elements[12]);
  let time = 0;
  const watch = (world: Game['world'], pictures: number) => { for (let i = 0; i < pictures; i++) signs.update(world, 0, 0.05, (time += 0.05)); };
  const first = match(10);
  watch(first, 20);
  expect(glowing()).toEqual([10]);
  // The way home from the pause, and into another match.
  const next = match(40);
  expect.soft(glowing()).toEqual([]);
  watch(next, 20);
  expect.soft(glowing()).toEqual([40]);
  // At ten metres a loose pickup catches the eye. A thrown one still in flight does not.
  Object.assign(next.items[0], { kind: 'coconut', stuck: 0, z: 10 });
  touchables.items[0].position.z = 10;
  watch(next, 20);
  expect.soft(glowing()).toEqual([40]);
  next.items[0].hot = 1;
  watch(next, 20);
  expect.soft(glowing()).toEqual([]);
});
