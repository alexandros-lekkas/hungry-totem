/** The film before a match gives back what it borrowed, whichever way it ends. */
import { PerspectiveCamera } from 'three';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Opening } from '../src/opening/film';
import type { Shot } from '../src/opening/shots';
import type { World } from '../src/sim/game';
import type { View } from '../src/render/view';
import { idleInput } from '../src/sim/game';

class Key { constructor(public code = 'KeyW', public repeat = false) {} stopImmediatePropagation(): void {} }
const heard = new Map<string, (e: unknown) => void>();
beforeEach(() => {
  heard.clear();
  const list = { add() {}, remove() {}, toggle() {} };
  const box = { children: [{ innerHTML: '' }, { textContent: '' }], className: '' };
  vi.stubGlobal('document', { body: { classList: list }, getElementById: () => box, querySelector: () => box });
  vi.stubGlobal('localStorage', { getItem: () => '1', setItem() {} });
  vi.stubGlobal('KeyboardEvent', Key);
  vi.stubGlobal('addEventListener', (name: string, f: (e: unknown) => void) => heard.set(name, f));
  vi.stubGlobal('removeEventListener', (name: string) => heard.delete(name));
});
afterEach(() => vi.unstubAllGlobals());

const world = (more = {}) => ({ phase: 'play', killerWait: 15, items: [], players: [{ hp: 3 }], ...more }) as unknown as World;
const WAYS: Record<string, (o: Opening) => void> = {
  'a key': () => heard.get('keydown')!(new Key()),
  'a tap': () => heard.get('pointerdown')!({}),
  'a button of a gamepad': (o) => void o.hold({ ...idleInput(0), jump: true }),
  'the stick of a gamepad': (o) => void o.hold({ ...idleInput(0), mz: 1 }),
  'the menu or the next match': (o) => o.end(),
  'its last picture': (o) => o.step(99, world(), 0),
  'the killer, who is loose soon': (o) => o.step(1.2, world({ killerWait: 3.9 }), 0),
  'the end of the match': (o) => o.step(1.2, world({ phase: 'over' }), 0),
  'a blow': (o) => o.step(1.2, world({ players: [{ hp: 2 }] }), 0),
};

for (const [way, out] of Object.entries(WAYS)) it(`sees as far as before once ${way} has ended it`, () => {
  const camera = new PerspectiveCamera(60, 1.6, 0.06, 150), before = camera.projectionMatrix.clone();
  const view = { camera, still: undefined } as unknown as View, film = new Opening(view);
  const shot = { name: 'island', line: '', sec: 1.7, from: [[0, 40, 0], [0, 20, 0]], to: [[0, 0, 9], [0, 0, 9]], fov: 50, tall: 66, air: 0.24, light: 1.5, score: 1, hidden: 0, moon: 0 } as Shot;
  (film as unknown as { shots: Shot[] }).shots = [shot];
  film.begin();
  film.step(0.5, world(), 0);
  film.step(1, world(), 0);
  expect(view.still?.far).toBe(true);
  // As view.ts does for a picture from far over the sea.
  camera.far = 330;
  camera.updateProjectionMatrix();
  out(film);
  expect(film.on).toBe(false);
  expect(view.still).toBeUndefined();
  expect(camera.far).toBe(150);
  expect(camera.projectionMatrix.elements).toEqual(before.elements);
});
