/** A card that has finished and does not say so: nobody may stand behind the loading picture for that. */
import type * as THREE from 'three';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { madeUpPage } from './page';

madeUpPage();
vi.stubGlobal('location', { search: '', hash: '', href: 'http://localhost/' });
const { ahead, drained, within } = await import('../src/render/warm');
const { Portrait } = await import('../src/render/portrait');
const { quality } = await import('../src/render/quality');

beforeEach(() => void (programs.length = 0, vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout'] })));
afterEach(() => void vi.useRealTimers());

let answers = false;
const gl = { SIGNALED: 1, SYNC_STATUS: 2, SYNC_GPU_COMMANDS_COMPLETE: 3, fenceSync: () => ({}), flush() {}, deleteSync() {}, isContextLost: () => false, getSyncParameter: () => (answers ? 1 : 0) };
const programs: { isReady: () => boolean; getUniforms: () => void }[] = [];
const renderer = { getContext: () => gl, info: { programs }, compile() {}, getRenderTarget: () => null, setRenderTarget() {} } as unknown as THREE.WebGLRenderer;
/** Seconds until it is done, or `most`. */
async function takes(work: Promise<unknown>, most = 200): Promise<number> {
  const from = performance.now();
  let done = 0;
  void work.then(() => (done = performance.now()));
  while (!done && performance.now() - from < most * 1000) await vi.advanceTimersByTimeAsync(50);
  return ((done || performance.now()) - from) / 1000;
}

it('waits long only once for a card that does not answer, and trusts it again when it does', async () => {
  answers = false;
  expect(await takes((async () => { for (let i = 0; i < 10; i++) await drained(renderer); })())).toBeLessThan(12);
  answers = true;
  expect(await takes(drained(renderer))).toBeLessThan(0.2);
  answers = false;
  // The first visit to a slow computer needs its time.
  expect(await takes(drained(renderer))).toBeGreaterThan(5);
});

it('does not wait for ever for a shader', async () => {
  answers = true;
  programs.push({ isReady: () => false, getUniforms: () => { throw new Error('asked too early'); } });
  expect(await takes(ahead(renderer, {} as THREE.Scene, {} as THREE.Camera, {} as THREE.WebGLRenderTarget))).toBeLessThan(8);
});

it.each([['answers', 20], ['is silent', Infinity]])('lets the match begin when the card %s about the faces', async (_, wait) => {
  answers = true;
  Object.assign(quality.about, { level: 'high' });
  let drawn = 0;
  const faces = Object.assign(Object.create(Portrait.prototype), { tools: { renderer }, box: { hidden: true }, busts: new Map(['a', 'b', 'c', 'd', 'e'].map((k) => [k, {}])), pose: {}, waits: 0, measure() {}, sheet() {},
    draw() { drawn++; this.waits++; if (wait < 1e9) setTimeout(() => this.waits--, wait); } }) as InstanceType<typeof Portrait>;
  expect(await takes(faces.begin([]))).toBeLessThan(4);
  expect(drawn).toBe(wait < 1e9 ? 5 : 3);
});

it('goes on when the time is up, and passes on what went wrong', async () => {
  expect(await takes(within(2000, new Promise(() => undefined)))).toBeCloseTo(2, 0);
  expect(await takes(within(2000, Promise.resolve()))).toBeLessThan(0.1);
  await expect(within(2000, Promise.reject(new Error('no')))).rejects.toThrow('no');
});
