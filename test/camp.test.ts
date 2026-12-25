/** The camp behind the waiting room answers what the host chose, with what everybody in the room knows. */
import * as THREE from 'three';
import { expect, it, vi } from 'vitest';
import './measure';

/** three.js as it was, before surface.ts wrote into it. */
const chunks = await vi.hoisted(async () => ({ ...(await import('three')).ShaderChunk }));
/** The camp as a page of this quality loads it. */
async function campOf(LEVEL: string) {
  vi.resetModules();
  Object.assign(THREE.ShaderChunk, chunks);
  vi.doMock('../src/render/quality', async (real) => ({ ...(await real<object>()), LEVEL, PLAIN: true }));
  return (await import('../src/render/stage')).Stage;
}

const boards: { left: number; right: number; top: number }[] = [];
const { createElement } = document;
Object.assign(globalThis, {
  addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }),
  document: { createElement, addEventListener() {}, querySelectorAll: () => [{ getClientRects: () => [1], querySelectorAll: () => boards.map((b) => ({ tagName: 'DIV', closest: () => null, getClientRects: () => [1], getBoundingClientRect: () => b })) }] },
});
const { Emote } = await import('../src/sim/emotes');
const { Stage } = await import('../src/render/stage');

const person = (id: number) => ({ key: String(id), ready: true, there: true, goal: [0, 0], at: [0, 0], face: 0, spot: new THREE.Vector3(), p: { id, x: 0, y: 0, z: 0, emote: 0 }, person: { root: new THREE.Object3D() }, update() {}, jump() {}, act(emote: number) { this.p.emote = emote; } });
/** A room of so many people, without a graphics card. */
function room(n: number, Of = Stage) {
  vi.stubGlobal('innerWidth', 1366);
  vi.stubGlobal('innerHeight', 768);
  const nothing = { root: { visible: true } };
  const stage = Object.defineProperties(Object.create(Of.prototype), Object.getOwnPropertyDescriptors({
    now: 'lobby', covers: true, measured: 0, bright: 1, cut: true, size: 0, wide: 0, spark: 0, mouse: { x: 0.5, y: 0.5 }, afloat: false, opened: false,
    fizz: 0, rules: {}, bots: 0, flare: 0, poof: 0, turn: 0, aides: [], omens: new Map(), air2: { red: 0, mist: 1, moon: 1, warm: 1, stone: 1, tint: new THREE.Color('#ffffff') }, moonlight: new THREE.Color(),
    near: () => true, sky: { material: { uniforms: { red: { value: 0 } } } },
    camera: new THREE.PerspectiveCamera(), probe: new THREE.PerspectiveCamera(), part: new THREE.Vector4(1, 1, 0, 0),
    shot: { from: new THREE.Vector3(), to: new THREE.Vector3(), fov: 50, aside: 0, up: 0 },
    camp: { root: new THREE.Group(), out: (x: number, y: number, z: number, to = new THREE.Vector3()) => to.set(x, y, z) }, water: nothing,
    fog: { color: new THREE.Color() }, fill: {}, moon: { color: new THREE.Color() }, air: { mist: new THREE.Color('#223'), fill: 1, moon: 1 }, halo: {}, maw: {}, left: {}, embers: [], free: [], crew: [], rack: new Map(),
    friends: Array.from({ length: n }, (_, i) => person(i)), cast: [5, 1, 3, 4].map(person),
  }));
  for (const part of ['stand', 'startle', 'moments', 'stone', 'smoulder', 'light', 'sparks', 'shadeUnder', 'frame']) stage[part] = () => {};
  const wait = (now = 'lobby') => { stage.now = now; for (let i = 0; i < 60; i++) stage.step(now, now === 'lobby' ? stage.who(now) : [], 0.05, i * 0.05); };
  return { stage, wait };
}

it('the sky follows what the host asks for, and goes back', () => {
  const { stage, wait } = room(2), red = () => stage.sky.material.uniforms.red.value as number;
  wait();
  expect(red()).toBe(0);
  const mist = stage.fog.density;
  stage.setRules({ night: 'chaos' }, 0);
  wait();
  expect(red()).toBeGreaterThan(0.95);
  stage.setRules({ night: 'crate' }, 0);
  wait();
  expect(red()).toBeLessThan(0.05);
  expect(stage.fog.density).toBeLessThan(mist);
  stage.setRules({}, 0);
  wait();
  expect(stage.fog.density).toBeCloseTo(mist, 3);
});

it('the fire leaps up when the host changes something, not when somebody comes in or a friend joins', () => {
  const { stage } = room(2);
  stage.setRules({ night: 'boar' }, 3);
  stage.setRules({ night: 'boar' }, 2);
  expect(stage.flare).toBe(0);
  stage.setRules({ night: 'boar', gentle: true }, 2);
  expect(stage.flare).toBe(1);
});

it('a choice moves neither the camera nor anybody, so the names stay where they are', () => {
  const { stage } = room(2);
  delete stage.frame;
  const at = () => { stage.cut = true; for (let i = 0; i < 3; i++) stage.step('lobby', stage.who('lobby'), 0.05, 9); return stage.spots(); };
  stage.setRules({}, 3);
  at();
  const before = at();
  expect(before.every((s: { x: number; y: number }) => s.x > 0 && s.y > 0)).toBe(true);
  for (const rules of [{ night: 'boar' }, { night: 'chaos' }, { gentle: true }, { island: 'large' }]) {
    stage.setRules(rules, 3);
    expect(at()).toEqual(before);
  }
});

it('the home screen stays as in its photograph', () => {
  const { stage, wait } = room(2);
  stage.setRules({ night: 'chaos', island: 'large' }, 3);
  wait();
  stage.step('menu', [], 0.016, 9);
  expect([stage.sky.material.uniforms.red.value, stage.air2.stone, stage.air2.mist]).toEqual([0, 1, 1]);
});

it('computer players sit round the fire, never twice the same face, and hang no name', () => {
  const { stage, wait } = room(2);
  stage.setRules({}, 3);
  wait();
  expect(stage.aides).toHaveLength(3);
  expect(new Set([...stage.friends, ...stage.aides].map((a: { key: string }) => a.key)).size).toBe(5);
  expect(stage.aides.every((a: { p: { emote: number } }) => a.p.emote === Emote.sit)).toBe(true);
  expect(stage.spots()).toHaveLength(2);
  // Somebody comes, dressed like one of them.
  stage.friends.push(person(Number(stage.aides[0].key)));
  stage.setRules({}, 2);
  wait();
  expect(stage.aides).toHaveLength(2);
  expect(new Set([...stage.friends, ...stage.aides].map((a: { key: string }) => a.key)).size).toBe(5);
  stage.setRules({}, 0);
  wait();
  expect(stage.aides).toHaveLength(0);
});

it.each(['boar', 'crate', 'drums', 'slides', 'chaos'])('%s: its sign stands by the fire while it is chosen', async (night) => {
  const { stage, wait } = room(2), signs = () => stage.camp.root.children.filter((o: { visible: boolean }) => o.visible).length;
  stage.setRules({ night }, 0);
  wait();
  // It is fetched when somebody first asks for it.
  for (let i = 0; i < 500 && !stage.omens.get(night); i++) await new Promise((done) => setTimeout(done, 10));
  wait();
  expect(signs()).toBe(1);
  expect(stage.camp.root.children[0].scale.x).toBeGreaterThan(0.95);
  stage.setRules({}, 0);
  wait();
  expect(signs()).toBe(0);
});

it('the place of the keg is one vector, not a new one in every picture', () => {
  const { stage, wait } = room(2), root = new THREE.Group(), seen = new Set<unknown>(), at = new THREE.Vector3();
  stage.setRules({ night: 'chaos' }, 0);
  stage.omens.set('chaos', { root, update: (_: number, keg: THREE.Vector3) => { seen.add(keg); at.copy(keg).add(root.position); } });
  wait();
  expect(seen.size).toBe(1);
  // On the ground before the fire, wherever the rest of it stands.
  expect([at.y, at.z]).toEqual([0, 1.1]);
});

it('with two friends nobody sits behind the other, and the sign stays free', () => {
  const { stage, wait } = room(2);
  stage.setRules({ night: 'crate' }, 3);
  wait();
  // From where the camera stands: how far to the side everybody is.
  const side = (at: number[]) => at[0] / (6 - at[1]);
  stage.who('lobby');
  const all = [...stage.friends, ...stage.aides].map((a: { goal: number[] }) => side(a.goal)).sort((a, b) => a - b);
  for (let i = 1; i < all.length; i++) expect(all[i] - all[i - 1]).toBeGreaterThan(0.08);
  const [x, , z] = stage.beside;
  expect(Math.min(...all.map((s) => Math.abs(s - side([x, z]))))).toBeGreaterThan(0.05);
});

it('the row of heads on the post stays wherever they do not sit at the fire', () => {
  const { stage } = room(2);
  expect(stage.setRules({}, 3, 2)).toBe(true);
  expect(stage.setRules({}, 6, 2)).toBe(true);
  // A room fills up before the picture of it has: too many for the fire, so none of them.
  expect(stage.setRules({}, 7, 2)).toBe(false);
  expect(stage.who('lobby')).toHaveLength(2);
});

it('on a phone a sixth person sends the computer players away and brings the row back', async () => {
  const { stage } = room(4, await campOf('medium'));
  const drawn = () => stage.aides.length;
  expect(stage.setRules({}, 1, 4)).toBe(true);
  for (const a of stage.cast) a.key = String(Number(a.key) + 10);
  stage.who('lobby');
  expect(drawn()).toBe(1);
  stage.friends.push(person(6), person(7));
  expect(stage.setRules({}, 1, 6)).toBe(false);
  stage.leave = () => {};
  stage.who('lobby');
  expect(drawn()).toBe(0);
});

it('on the lowest quality nothing of it happens', async () => {
  const { stage, wait } = room(2, await campOf('low'));
  wait();
  const as = () => [stage.fog.density, stage.sky.material.uniforms.red.value, stage.air2.stone, stage.flare, stage.aides.length, stage.omens.size, stage.camp.root.children.length];
  const before = as();
  expect(stage.setRules({ night: 'boar', island: 'large', gentle: true }, 3, 2)).toBe(false);
  wait();
  expect(as()).toEqual(before);
});
