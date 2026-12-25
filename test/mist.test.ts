/** What he hears shows as mist: only while he stands still, only as far as it is heard, and a print is gone as soon as it always was. */
import * as THREE from 'three';
import { expect, it } from 'vitest';
import './measure';
import { Game, type SoundName, type World } from '../src/sim/game';
import { meadow, moveTo, people } from './play';

const thing = (): any => new Proxy(Object.assign(() => undefined, { dataset: {}, style: { setProperty() {} }, hidden: false }), {
  get: (t: any, k) => (k in t ? t[k] : typeof k === 'symbol' ? undefined : (t[k] = thing())),
  apply: () => thing(),
});
Object.assign(document, { createElement: thing, getElementById: thing });
Object.assign(globalThis, { addEventListener() {}, innerWidth: 1600, innerHeight: 900 });
const { Hunter } = await import('../src/render/hunter');

/** He stands or walks, one friend walks `far` metres away. How many things show after two seconds of `each`. */
function shows(far: number, speed: number, each: (h: InstanceType<typeof Hunter>, w: World, i: number) => void): number {
  const w = new Game(people(3), 7).world;
  Object.assign(w, { phase: 'play', killerWait: 0 });
  const m = meadow();
  w.players.forEach((p, i) => { Object.assign(p, { here: true, role: i ? 'survivor' : 'killer', speed: i ? 3 : speed }); moveTo(p, m.x + (i ? far : 0), m.z); });
  w.players[2].status = 'ghost';
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 300);
  camera.position.set(m.x - 4, 4, m.z);
  camera.lookAt(m.x + far, 1, m.z);
  camera.updateMatrixWorld();
  const hunter = new Hunter({ above: new THREE.Scene(), camera, talkers: new Set() }, false);
  hunter.begin(w, 0);
  for (let i = 0; i < 60; i++) { hunter.update(w, 0, 1 / 30, i / 30); each(hunter, w, i); }
  hunter.update(w, 0, 1 / 30, 2);
  return (hunter as any).echoes.n;
}
const steps = (h: InstanceType<typeof Hunter>, _: World, i: number) => { if (i === 58) h.trod(1, 0); };
const bang = (name: SoundName) => (h: InstanceType<typeof Hunter>, w: World, i: number) => { if (i === 58) h.event({ type: 'sound', name, x: w.players[1].x, z: w.players[1].z }, w); };

it('shows a step he hears, and only while he stands', () => {
  expect(shows(20, 0, steps)).toBe(1);
  expect(shows(20, 3, steps)).toBe(0);
});
it('shows nothing of a step too far away', () => expect(shows(60, 0, steps)).toBe(0));
it('is gone a second later', () => expect(shows(20, 0, (h, _, i) => { if (i === 25) h.trod(1, 0); })).toBe(0));
it('shows what bangs, as far as it is heard and while he stands', () => {
  expect(shows(30, 0, bang('clang'))).toBe(1);
  expect(shows(30, 3, bang('clang'))).toBe(0);
  expect(shows(60, 0, bang('clang'))).toBe(0);
});
it('shows nothing of small noises, nor of his own roar', () => {
  for (const name of ['pickup', 'cough', 'roar'] as const) expect(shows(20, 0, bang(name)), name).toBe(0);
});
