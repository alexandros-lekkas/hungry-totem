import * as THREE from 'three';
import { beforeEach, expect, it, vi } from 'vitest';
import './measure';

const ready = vi.hoisted(() => {
  Object.assign(globalThis, { addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }) });
  return { go: [] as (() => void)[], alive: [] as (() => boolean)[], to: [] as unknown[] };
});
vi.mock('../src/render/warm', async (real) => ({
  ...(await real<object>()),
  warm: (_r: unknown, _s: unknown, _c: unknown, to: unknown, alive: () => boolean) => new Promise<void>((done) => { ready.to.push(to); ready.alive.push(alive); ready.go.push(done); }),
}));
const { Stage } = await import('../src/render/stage');
const { View } = await import('../src/render/view');
const { quality } = await import('../src/render/quality');
const { choose } = await import('../src/settings');

type Loose = Record<string, unknown>;
const stageOf = (more: Loose): Loose => Object.assign(Object.create(Stage.prototype) as Loose, more);
const settled = () => new Promise((done) => setTimeout(done));

beforeEach(() => {
  choose('light', 0);
  choose('fov', 72);
  for (const list of Object.values(ready)) list.length = 0;
});

it('brightness shows behind the menu as it does in a match', () => {
  let seen = 0;
  const renderer = { toneMappingExposure: 1, info: { reset() {} }, shadowMap: {}, setRenderTarget() {}, render: () => (seen = renderer.toneMappingExposure), domElement: {} };
  const stage = stageOf({ view: { tools: { renderer, post: { scene: {}, draw() {} } } }, scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), glare: [], fog: new THREE.FogExp2('#123'), water: { root: {} }, bright: 1, exposure: 2, beat: 0 });
  const draw = () => { (stage.draw as (t: number) => void)(0); return seen; };
  expect(draw()).toBeCloseTo(2);
  choose('light', 1);
  expect(draw()).toBeCloseTo(2.6);
  choose('light', -1);
  expect(draw()).toBeCloseTo(2 / 1.3);
  expect(renderer.toneMappingExposure).toBe(2);
});

it('a chosen quality gets its pixels and its grass at once, and only then', () => {
  let sized = 0;
  const tufts = { count: 0, userData: { all: 800 } };
  const stage = stageOf({ view: { tools: { fit: { resize: () => sized++ } }, redress() {} }, tufts, wide: 0, chosen: quality.chosen });
  const heed = () => (stage.heed as (dt: number) => void)(0.1);
  heed();
  expect(sized).toBe(0);
  quality.choose('high');
  heed();
  const most = tufts.count;
  quality.choose('low');
  heed();
  heed();
  expect(sized).toBe(2);
  expect(tufts.count).toBeLessThan(most);
});

it('the field of view shows only while the board is open', () => {
  const stage = stageOf({ view: { redress() {}, tuning: true }, wide: 0, chosen: quality.chosen });
  const wait = () => { for (let i = 0; i < 60; i++) (stage.heed as (dt: number) => void)(0.05); };
  choose('fov', 85);
  wait();
  expect(stage.wide).toBeCloseTo(13, 1);
  (stage.view as Loose).tuning = false;
  wait();
  expect(stage.wide).toBeCloseTo(0, 1);
});

const post = { scene: {}, compile: () => Promise.resolve(), build() {} };
const viewOf = () => {
  const resize = vi.fn();
  const view = Object.assign(Object.create(View.prototype) as Loose, { renderer: {}, post, passes: post, fit: { post }, effects: { dots: { warm: () => Promise.resolve(), fades() {} } }, resize });
  const scene = {};
  return { view, resize, picture: (ahead = false) => (view.redress as (...o: unknown[]) => void)(scene, {}, ahead) };
};

it('low and the rest change places only when the shaders are there, and in the picture itself', async () => {
  quality.choose('high');
  const { view, resize, picture } = viewOf();
  picture();
  expect(ready.to).toHaveLength(0);
  quality.choose('low');
  picture();
  picture();
  expect(ready.to).toEqual([undefined]);
  expect(view.post).toBe(post);
  ready.go[0]();
  await settled();
  // Between two pictures a new size would leave the screen black.
  expect(view.post).toBe(post);
  expect(resize).not.toHaveBeenCalled();
  picture();
  expect(view.post).toBeUndefined();
  expect(resize).toHaveBeenCalledTimes(1);
  // Back again needs nothing new.
  quality.choose('medium');
  picture();
  expect(view.post).toBe(post);
  expect(ready.to).toHaveLength(1);
});

it('a choice taken back while its shaders are made changes nothing', async () => {
  quality.choose('high');
  const { view, resize, picture } = viewOf();
  quality.choose('low');
  picture();
  quality.choose('high');
  picture();
  ready.go[0]();
  await settled();
  picture();
  expect(view.post).toBe(post);
  expect(resize).not.toHaveBeenCalled();
});

it('behind the open board the other way is made ready before anybody asks, and then shows with the next picture', async () => {
  quality.choose('high');
  const { view, picture } = viewOf();
  picture(true);
  picture(true);
  expect(ready.to).toEqual([undefined]);
  ready.go[0]();
  await settled();
  picture(true);
  expect(view.post).toBe(post);
  quality.choose('low');
  picture(true);
  expect(view.post).toBeUndefined();
});

it('in a real match nobody clears the mist by a click: it comes with the next match', async () => {
  quality.choose('high');
  const { view, resize, picture } = viewOf();
  // Drawn as in a match, up to the camera.
  const camera = { updateMatrixWorld() { throw new Error('drawn'); } };
  Object.assign(view, { camera, scene: {}, fit: { post }, hunted: true });
  const match = () => expect(() => (view.finish as (...o: unknown[]) => void)({}, 0, 0.1, 0)).toThrow('drawn');
  // Made ready in the menu before, which must not help either.
  view.other = { bare: true, scene: view.scene, ready: true };
  quality.choose('low');
  match();
  match();
  // Nor by way of the scene behind the menu.
  picture();
  expect(ready.to).toHaveLength(0);
  expect(view.post).toBe(post);
  expect(resize).not.toHaveBeenCalled();
  // The next one begins with what was chosen.
  view.buildLand = () => Promise.resolve(false);
  await (view.begin as (...o: unknown[]) => Promise<void>)({}, 0);
  expect(view.post).toBeUndefined();
  // How to play is a lesson, played alone: there it shows with the next picture.
  view.hunted = false;
  view.other = { bare: false, scene: view.scene, ready: true };
  quality.choose('high');
  match();
  expect(view.post).toBe(post);
});

it('main.ts tells a real match from How to play', async () => {
  const { default: main } = await import('../src/main.ts?raw');
  expect(main).toContain('view.hunted = !!session && !session.world.lesson;');
});
