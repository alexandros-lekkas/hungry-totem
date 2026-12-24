/** With his prey right before him nothing hangs over them: no key, no ear. Whoever hides changes nothing, or a sign that goes would tell. */
import * as THREE from 'three';
import { expect, it } from 'vitest';
import './measure';
import type { Offer } from '../src/sim/offer';
import { mainOffer } from '../src/sim/offer';
import { Game, type World } from '../src/sim/game';
import { HIDING_SPOTS, clearLine } from '../src/sim/island';
import { moveTo, people } from './play';

/** Elements that take everything. */
const thing = (): any => new Proxy(Object.assign(() => undefined, { dataset: {}, style: { setProperty() {} }, hidden: false }), {
  get: (t: any, k) => (k in t ? t[k] : typeof k === 'symbol' ? undefined : (t[k] = thing())),
  apply: () => thing(),
});
Object.assign(document, { createElement: thing, getElementById: thing });
Object.assign(globalThis, { addEventListener() {}, innerWidth: 1600, innerHeight: 900 });
const { Interact } = await import('../src/render/interact');
const { Hunter } = await import('../src/render/hunter');

/** The killer before a hiding place, looking past it at somebody `d` metres ahead of him. */
function place(d: number, ahead = 1): World {
  const g = new Game(people(3), 7);
  const w = g.world;
  w.phase = 'play';
  const [k, q, r] = w.players;
  Object.assign(w, { killerWait: 0 });
  w.players.forEach((p) => (p.role = 'survivor'));
  k.role = 'killer';
  for (const h of HIDING_SPOTS) for (let a = 0; a < 6.2; a += 0.4) {
    moveTo(k, h.x - Math.sin(a) * 1.6, h.z - Math.cos(a) * 1.6);
    for (const off of [0.5, -0.5, 0.35, -0.35]) {
      k.aim = k.yaw = a + off;
      moveTo(q, k.x + Math.sin(k.aim) * d * ahead, k.z + Math.cos(k.aim) * d * ahead);
      moveTo(r, k.x + 60, k.z);
      if (mainOffer(w, k)?.on.kind === 'spot' && clearLine(k, q)) return w;
    }
  }
  throw new Error('no such place');
}

const sign = (w: World): Offer | undefined => {
  const signs = new Interact({ touchables: { scene: new THREE.Scene(), items: [] }, above: new THREE.Scene(), spot: () => ({ x: 800, y: 450, behind: false }) } as never, false, () => undefined);
  let out: Offer | undefined;
  Object.assign(signs, { hang: (s: unknown, o?: Offer) => { if (s === (signs as unknown as { main: unknown }).main) out = o; } });
  signs.update(w, 0, 1 / 60, 1);
  return out;
};
const ear = (w: World): string => {
  const hunter = new Hunter({ above: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), talkers: new Set() }, false);
  const el = thing();
  Object.assign(hunter, { part: () => el });
  hunter.begin(w, 0);
  Object.assign(w.players[0], { speed: 0, limp: 0, windup: 0 });
  for (let t = 0; t < 20; t++) hunter.update(w, 0, 1 / 60, t / 60);
  return el.dataset.state;
};

it('takes key and ear away while somebody stands before him', () => {
  const w = place(2.4);
  expect(sign(w)).toBeUndefined();
  expect(ear(w)).toBe('');
});

it('leaves both when nobody does, behind him too', () => {
  for (const w of [place(9), place(2.4, -1)]) {
    expect(sign(w)?.on.kind).toBe('spot');
    expect(ear(w)).not.toBe('');
  }
});

it('does not tell that somebody hides there', () => {
  const w = place(2.4);
  w.players[1].hiding = 0;
  expect(sign(w)?.on.kind).toBe('spot');
  expect(ear(w)).not.toBe('');
});
