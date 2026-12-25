/** Relays refuse messages with a wrong time, so a device whose clock is off must find out the right one. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import hears from '../node_modules/@trystero-p2p/nostr/dist/index.mjs?raw';
import library from '../node_modules/@trystero-p2p/nostr/dist/protocol.mjs?raw';
import { setClock } from '../src/net/clock';
import { freshStart } from '../src/net/stale';

const RIGHT = Date.parse('2026-12-23T01:00:00Z');
const rightTime = () => (globalThis as unknown as { rightTime(): number }).rightTime();
let start = 0;
let asked = 0;
let reachable = true;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout', 'Date'] });
  start = performance.now();
  asked = 0;
  reachable = true;
  vi.stubGlobal('fetch', async () => {
    asked++;
    if (!reachable) throw new TypeError('offline');
    return new Response(null, { headers: { date: new Date(RIGHT + performance.now() - start).toUTCString() } });
  });
});
afterEach(async () => {
  // The next test begins with a clock that is right.
  vi.setSystemTime(RIGHT + performance.now() - start);
  reachable = true;
  await setClock(() => undefined);
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
const off = () => Math.abs(rightTime() - (RIGHT + performance.now() - start));

it.each([-86_400, -1040, -90, 90, 1040, 86_400])('a clock %i s off is put right, and the relays are asked again', async (seconds) => {
  vi.setSystemTime(RIGHT + seconds * 1000);
  const wrong = vi.fn();
  await setClock(wrong);
  expect(off()).toBeLessThan(2000);
  expect(wrong).toHaveBeenCalledTimes(1);
});
it('a clock that is right is left alone', async () => {
  vi.setSystemTime(RIGHT + 1500);
  const wrong = vi.fn();
  await setClock(wrong);
  expect(rightTime()).toBe(Date.now());
  expect(wrong).not.toHaveBeenCalled();
});
it('notices when the clock is set during the game', async () => {
  vi.setSystemTime(RIGHT + 1_040_000);
  const wrong = vi.fn();
  await setClock(wrong);
  vi.setSystemTime(RIGHT);
  rightTime();
  await vi.advanceTimersByTimeAsync(10);
  expect(off()).toBeLessThan(2000);
  expect(wrong).toHaveBeenCalledTimes(2);
});
it('asks again when the server cannot be reached, and lets the game go on with its own clock', async () => {
  vi.setSystemTime(RIGHT + 1_040_000);
  reachable = false;
  const done = setClock(() => undefined);
  expect(rightTime()).toBe(Date.now());
  await vi.advanceTimersByTimeAsync(1500);
  reachable = true;
  await vi.advanceTimersByTimeAsync(2500);
  await done;
  expect(asked).toBe(3);
  expect(off()).toBeLessThan(2000);
});
it('the build makes the library ask for the right time', async () => {
  // By name, so that the types of the build's own tools are not asked for.
  const build = '../vite.config.ts';
  const { default: config } = await import(build);
  const plugin = (config.plugins as { name: string; transform(this: unknown, code: string, id: string): { code: string } }[]).find((p) => p.name === 'right-time')!;
  const id = 'node_modules/@trystero-p2p/nostr/dist/protocol.mjs';
  const fail = (why: string) => { throw new Error(why); };
  expect(plugin.transform.call({ error: fail }, library, id).code).toContain('rightTime');
  expect(plugin.transform.call({ error: fail }, hears, 'node_modules/@trystero-p2p/nostr/dist/index.mjs').code).toContain('oldSignal');
  const strategy = 'node_modules/@trystero-p2p/core/dist/strategy.mjs', node = 'node:fs', { readFileSync } = await import(/* @vite-ignore */ node);
  expect(plugin.transform.call({ error: fail }, readFileSync(strategy, 'utf8'), strategy).code).toContain('if (globalThis.slept?.()) clientId = createIdentityClientId();');
});
it('an offer from before I came into the room again is not answered, through whichever relay it comes', () => {
  const old = (id: string, content: object) => (globalThis as unknown as { oldSignal(event: object): boolean }).oldSignal({ id, content: JSON.stringify(content) });
  freshStart();
  const offer = { peerId: 'Fiona', offerId: '1', offer: 'x' };
  expect([old('a', offer), old('a', offer), old('b', { peerId: 'Fiona' })]).toEqual([false, false, false]);
  freshStart();
  expect([old('a', offer), old('a', offer), old('b', { peerId: 'Fiona' }), old('c', offer), old('c', offer)]).toEqual([true, true, false, false, false]);
});
