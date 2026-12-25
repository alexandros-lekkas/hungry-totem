/** An award card shows whoever it names, also when a slow computer is still busy with the film of the card before. */
import * as THREE from 'three';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { AWARD, type Show } from '../src/sim/show';
import { madeUpPage } from './page';

vi.mock('../src/render/person', () => ({
  lookKey: (p: { name: string }) => p.name,
  makeBody: (key: string) => key,
  Person: class { root = new THREE.Group(); motion = { acting: {}, startle: {} }; constructor(key: string) { made.push(key); this.root.name = key; } moved() {} update() {} dispose() {} },
}));
vi.mock('../src/show/numbers', () => ({ drawNumbers: () => undefined, hangNumbers: () => () => undefined }));
const made: string[] = [];

let signs: string[] = [];
beforeAll(() => {
  madeUpPage();
  const blank = document.createElement('canvas');
  const box = (): any => {
    const b: any = { style: { setProperty() {} }, classList: { add() {}, remove() {}, toggle() {} }, setAttribute() {}, append() {}, remove() {}, addEventListener() {}, blur() {}, getContext: () => blank.getContext('2d') };
    // Only the sign with the name is read back.
    b.replaceChildren = () => undefined;
    return new Proxy(b, { set: (t, k, v) => { t[k] = v; if (k === 'textContent' && t.className === 'sign') signs.push(v); return true; } });
  };
  Object.assign(document, { createElement: box, createElementNS: box, fonts: { load: async () => [] } });
  Object.assign(document.body, { append() {} });
  vi.stubGlobal('location', { search: '', href: 'http://none/', origin: 'http://none' });
  vi.stubGlobal('removeEventListener', () => undefined);
  vi.stubGlobal('sessionStorage', { getItem: () => null, setItem() {} });
});
afterAll(() => void vi.unstubAllGlobals());

const film = { kind: 'part', at: 5, from: 3, to: 7, who: [0] };
const award = (who: number) => ({ title: 'swim', who, to: -1, n: 3, film });

/** Two cards. `scene`: how the films are cut. Gives back whose name was on each card, and who stood there. */
async function cards(scene: () => Promise<unknown>) {
  const { ShowTime } = await import('../src/show/show');
  const { breathe } = await import('../src/render/warm');
  made.length = 0;
  signs = [];
  const show = { start: 100, awards: [award(0), award(1)] } as unknown as Show;
  const people = ['Ann', 'Ben', 'Cat'].map((name, id) => ({ id, name, role: 'survivor', look: id, status: 'up', q: [0, 0, 0, 1] }));
  const world = { time: 99, players: people, killerLook: 'clown', show };
  const root = new THREE.Scene(), camera = new THREE.PerspectiveCamera();
  const view = { touchables: { scene: root, camera, people: [] }, finale: { held: false, release() {}, spot: () => undefined } };
  const time = new ShowTime(view as never, { play() {} } as never, { projector: async () => ({ scene, leave() {} }), offer: async () => undefined } as never, { world, me: 0 } as never);
  const seen: string[][] = [];
  let now = 1000;
  for (const at of [99, 100.5, 100 + AWARD + 0.5]) {
    world.time = at;
    // Turns of the page, not milliseconds: the show takes one for each body.
    for (let i = 0; i < 4; i++) { time.step((now += 20)); for (let turn = 0; turn < 10; turn++) await breathe(); }
    if (at > 100) seen.push(root.children.flatMap((g) => g.children.map((o) => o.name)));
  }
  time.end();
  return { seen, signs, left: root.children.length, made: [...made] };
}

it('while the film of the first card is still being cut', async () => {
  const { seen, signs, left } = await cards(() => new Promise(() => undefined));
  expect(signs).toEqual(['Ann', 'Ben']);
  expect(seen).toEqual([['Ann'], ['Ben']]);
  expect(left).toBe(0);
});

it('and makes nobody twice', async () => {
  const { seen, made } = await cards(async () => undefined);
  expect(seen).toEqual([['Ann'], ['Ben']]);
  expect(made).toEqual(['Ann', 'Ben']);
});
