/** "Stand still" is a lesson for a quiet moment: not while he lies on the ground, and not beside a key he can press. */
import * as THREE from 'three';
import { expect, it } from 'vitest';
import './measure';
import { Game, type World } from '../src/sim/game';
import { HIDING_SPOTS } from '../src/sim/island';
import { mainOffer } from '../src/sim/offer';
import { meadow, moveTo, people } from './play';

/** Elements that take everything. */
const thing = (): any => new Proxy(Object.assign(() => undefined, { dataset: {}, style: { setProperty() {} }, classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, hidden: false }), {
  get: (t: any, k) => (k in t ? t[k] : typeof k === 'symbol' ? undefined : (t[k] = thing())),
  apply: () => thing(),
});
Object.assign(document, { createElement: thing, getElementById: thing });
Object.assign(globalThis, { addEventListener() {}, innerWidth: 1600, innerHeight: 900 });
const { Hunter } = await import('../src/render/hunter');

/** Alone with the killer, who walks: the others are far away, or hide. */
function alone(): World {
  const w = new Game(people(3), 7).world;
  Object.assign(w, { phase: 'play', killerWait: 0 });
  w.players.forEach((p, i) => Object.assign(p, { role: i ? 'survivor' : 'killer', speed: 3 }));
  const m = meadow();
  moveTo(w.players[0], m.x, m.z);
  for (const q of w.players.slice(1)) moveTo(q, m.x + 80, m.z);
  return w;
}
/** Whether it says so within ten seconds. `then` is what happens after four of them. */
function says(w: World, then?: () => void): boolean {
  const hunter = new Hunter({ above: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), talkers: new Set() }, false);
  const el = thing();
  Object.assign(hunter, { part: () => el });
  hunter.begin(w, 0);
  let said = false;
  for (let t = 0; t < 10; t += 0.05) {
    if (t >= 4) then?.();
    hunter.update(w, 0, 0.05, t);
    if (t > (then ? 4 : 0)) said ||= el.dataset.word === 'true';
  }
  return said;
}

it('comes when nobody is near', () => {
  expect(says(alone())).toBe(true);
});

it('is gone while he lies on the ground, to the last moment', () => {
  const w = alone();
  for (const limp of [1, 0.2, 0.06]) expect(says(w, () => (w.players[0].limp = limp)), String(limp)).toBe(false);
});

it('is gone beside a bush he can search, whether somebody hides in it or not', () => {
  const w = alone();
  const [k, q] = w.players;
  const id = HIDING_SPOTS.findIndex((h) => { moveTo(k, h.x - 1.4, h.z); k.aim = k.yaw = Math.PI / 2; return mainOffer(w, k)?.on.kind === 'spot'; });
  expect(id).toBeGreaterThan(-1);
  for (const hiding of [-1, id]) {
    q.hiding = hiding;
    if (hiding >= 0) moveTo(q, HIDING_SPOTS[id].x, HIDING_SPOTS[id].z);
    expect(mainOffer(w, k)?.does).toBe('search');
    expect(says(w), String(hiding)).toBe(false);
  }
});
