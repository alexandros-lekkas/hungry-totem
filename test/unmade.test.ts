/** Signs answer every press, also while the bodies of a match are still being made: whoever comes back presses E behind the loading picture. */
import * as THREE from 'three';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { fillWithBots } from '../src/net/lobby';
import { packFrame, packInfo, unpackFrame } from '../src/net/wire';
import { Game, idleInput, type World } from '../src/sim/game';
import { TWISTS } from '../src/sim/twists';

/** Answers to everything and does nothing. */
const dumb = (own: object = {}): any => new Proxy(Object.assign(() => undefined, own), {
  get: (t: any, k) => (k in t ? t[k] : k === 'then' ? undefined : k === Symbol.toPrimitive ? () => 0 : k === Symbol.iterator ? () => Array.from({ length: 8 }, () => dumb())[Symbol.iterator]() : (t[k] = dumb())),
  apply: () => dumb(),
});
vi.stubGlobal('document', { getElementById: () => dumb(), createElement: () => dumb(), createElementNS: () => dumb(), querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, body: dumb(), fonts: { load: async () => [] } });
vi.stubGlobal('localStorage', { getItem: () => null, setItem() {}, removeItem() {} });
vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {} }));
vi.stubGlobal('location', { search: '', href: 'http://none/', origin: 'http://none' });
vi.stubGlobal('addEventListener', () => {});
const { Interact } = await import('../src/render/interact');
afterAll(() => void vi.unstubAllGlobals());

const seat = { name: 'Ann', look: 0, bot: false };
const night = (seats = 5, twist?: (typeof TWISTS)[number]) => new Game(fillWithBots([seat], seats), 7, 3, undefined, undefined, twist);

/** Somebody with full pockets stands at a coconut and presses E. */
function refused(items: THREE.Object3D[]) {
  const game = night(), { world } = game, p = world.players[0], i = world.items.find((o) => o.kind === 'coconut' && !o.fake)!;
  world.phase = 'play';
  Object.assign(p, { role: 'survivor', food: 3, hp: 3, carry: -1, x: i.x, y: i.y, z: i.z + 0.3 });
  const heard: string[] = [];
  const signs = new Interact({ touchables: { scene: new THREE.Scene(), items, props: [], people: [] }, camera: new THREE.PerspectiveCamera(), spot: () => ({ x: 0, y: 0, behind: false }), speak() {} }, false, (what) => heard.push(what));
  signs.press({ ...idleInput(0), tapUse: true }, world, 0);
  return { heard, id: i.id };
}

it('says no although nothing has a body yet', () => expect(refused([]).heard).toEqual(['no']));

it('shakes the thing it refuses, and no other', () => {
  const things = night().world.items.map(() => new THREE.Object3D());
  const { heard, id } = refused(things);
  expect(heard).toEqual(['no']);
  expect(things.flatMap((o, i) => (o.userData.jolt ? [i] : []))).toEqual([id]);
});

describe('the number of a thing is its place in the list', () => {
  const numbered = (w: Pick<World, 'items'>) => w.items.every((o, i) => o.id === i);
  it.each([undefined, ...TWISTS])('on both sides, twist %s', (twist) => {
    for (const seats of [3, 5, 8]) {
      const { world } = night(seats, twist);
      expect(numbered(world)).toBe(true);
      expect(world.items.some((o) => o.kind === 'musket')).toBe(true);
      const there = unpackFrame(packFrame(world, 1), JSON.parse(JSON.stringify(packInfo(world))));
      expect(there.items.length).toBe(world.items.length);
      expect(numbered(there)).toBe(true);
    }
  });
});

it('points out a betrayed friend only after a whisper, even beside the boat', () => {
  vi.stubGlobal('innerWidth', 1024);
  vi.stubGlobal('innerHeight', 640);
  const { world } = night();
  const [p, q] = world.players;
  world.phase = 'play';
  Object.assign(p, { role: 'traitor', x: 0, z: 0 });
  Object.assign(q, { role: 'survivor', x: 0, z: 4 });
  const signs = new Interact({ touchables: { scene: new THREE.Scene(), items: [], props: [], people: [] }, camera: new THREE.PerspectiveCamera(), spot: () => ({ x: 500, y: 300, behind: false }), speak() {} }, false, () => undefined);
  const shown = (trick: number) => {
    p.trick = trick;
    signs.update(world, 0, 0.05, 1);
    return signs['told']?.who;
  };
  expect(shown(45)).toBeUndefined();
  expect(shown(30)).toBeUndefined();
  expect(shown(0)).toBeUndefined();
  expect(shown(30)).toBe(q.id);
});
