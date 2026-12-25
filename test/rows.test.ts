/** Six to eight people in a room on an upright phone: everybody is large, whole and has a place of their own for their name. */
import * as THREE from 'three';
import { expect, it, vi } from 'vitest';
import './measure';

const boards: { left: number; right: number; top: number }[] = [];
Object.assign(globalThis, {
  addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }),
  document: { addEventListener() {}, querySelectorAll: () => [{ getClientRects: () => [1], querySelectorAll: () => boards.map((b) => ({ tagName: 'DIV', closest: () => null, getClientRects: () => [1], getBoundingClientRect: () => b })) }] },
});
const { Stage } = await import('../src/render/stage');

/** Where everybody in the room is in the window, once they stand and the camera rests. */
function room(n: number, wide: number, high: number) {
  vi.stubGlobal('innerWidth', wide);
  vi.stubGlobal('innerHeight', high);
  // Below eight there is a board more, to invite somebody.
  boards.splice(0, 9, { left: wide * 0.16, right: wide * 0.86, top: high - (n < 8 ? 341 : 271) });
  const nothing = { root: { visible: true } };
  const stage = Object.defineProperties(Object.create(Stage.prototype), Object.getOwnPropertyDescriptors({
    now: 'lobby', covers: true, measured: 0, wide: 0, bright: 1, cut: true, size: 0, spark: 0, mouse: { x: 0.5, y: 0.5 }, self: undefined, afloat: false, room: { left: 0, right: wide, bottom: high, under: false },
    // What the camp makes of the host's choices (camp.test.ts): nothing here.
    rules: {}, bots: 0, aides: [], omens: new Map(), turn: 0, air2: { red: 0, mist: 1, moon: 1, warm: 1, stone: 1, tint: new THREE.Color('#ffffff') }, sky: { material: { uniforms: { red: {} } } },
    camera: new THREE.PerspectiveCamera(), probe: new THREE.PerspectiveCamera(), part: new THREE.Vector4(1, 1, 0, 0),
    shot: { from: new THREE.Vector3(), to: new THREE.Vector3(), fov: 50, aside: 0, up: 0 },
    camp: { ...nothing, out: (x: number, y: number, z: number, to = new THREE.Vector3()) => to.set(x, y, z) }, water: nothing,
    fog: { color: new THREE.Color() }, fill: {}, moon: { color: new THREE.Color() }, air: { mist: new THREE.Color(), fill: 1, moon: 1 }, halo: {}, maw: {}, left: {}, embers: [], free: [], cast: [], crew: [], rack: new Map(),
    friends: Array.from({ length: n }, (_, id) => ({ key: String(id), goal: [0, 0], face: 0, spot: new THREE.Vector3(), p: { id, x: 0, y: 0, z: 0 }, person: { root: { visible: true } }, update() {} })),
  }));
  for (const part of ['stand', 'startle', 'moments', 'stone', 'smoulder', 'light', 'sparks', 'shadeUnder']) stage[part] = () => {};
  // The first picture measures the window, the next one is made for it.
  for (const time of [9, 10]) {
    stage.cut = true;
    stage.step('lobby', stage.who('lobby'), 0.01, time);
  }
  for (const { p, goal } of stage.friends) [p.x, p.z] = goal;
  return (stage.spots() as { x: number; y: number; feet: number }[]).map((s) => ({ ...s, tall: s.feet - s.y }));
}
const PHONES = [[390, 844], [440, 796], [440, 894]] as const;

type Box = [left: number, top: number, right: number, bottom: number];
const meet = (a: Box, b: Box) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

it.each(PHONES.flatMap(([w, h]) => [6, 7, 8].map((n) => [n, w, h] as const)))('%i people on %i x %i', (n, w, h) => {
  const all = room(n, w, h);
  // A name over each head, yours with its arrows, and the face below it.
  const signs = all.map(({ x, y }, i): Box => {
    const [wide, high] = i ? [120, 32] : [184, 44], at = Math.min(w - wide / 2 - 4, Math.max(wide / 2 + 4, x));
    return [at - wide / 2, y - high - 4, at + wide / 2, y - 4];
  });
  const faces = all.map(({ x, y, tall }): Box => [x - tall * 0.13, y + 2, x + tall * 0.13, y + tall * 0.28]);
  all.forEach((a, i) => {
    expect(a.tall, `${i} is large`).toBeGreaterThan(w * 0.25);
    expect(faces[i][0], `${i} is not cut off`).toBeGreaterThan(0);
    expect(faces[i][2], `${i} is not cut off`).toBeLessThan(w);
    expect(a.feet, `${i} stands above the boards`).toBeLessThan(h - (n < 8 ? 341 : 271));
    expect(signs[i][1], `${i} has room for a name`).toBeGreaterThan(20);
    all.forEach((_, j) => {
      if (i !== j) expect(meet(signs[i], faces[j]), `the name of ${i} hangs before the face of ${j}`).toBe(false);
      if (i < j) expect(meet(signs[i], signs[j]) || meet(faces[i], faces[j]), `${i} and ${j} are in each other's way`).toBe(false);
    });
  });
});

it('leaves up to five people, and every other window, side by side', () => {
  const low = (all: { feet: number }[]) => Math.max(...all.map((a) => a.feet)) - Math.min(...all.map((a) => a.feet));
  for (const [n, w, h] of [[2, 390, 844], [5, 390, 844], [5, 440, 796], [8, 1366, 768], [8, 844, 390]]) expect(low(room(n, w, h)), `${n} on ${w} x ${h}`).toBeLessThan(h * 0.06);
});
