/** On a weak machine whoever makes the sounds rests while a match is played, also when the match was there first. */
import { afterEach, expect, it, vi } from 'vitest';
import { Sound } from '../src/audio';

afterEach(() => { Sound.after = undefined; vi.unstubAllGlobals(); });

it.each([['before', true], ['after', false]])('the match begins %s the sounds do', async (_, early) => {
  const told: [name: string, message: unknown][] = [];
  vi.stubGlobal('Worker', class {
    private name: string;
    constructor(_url: URL, o: { name: string }) { this.name = o.name; }
    postMessage(m: unknown) { told.push([this.name, m]); }
    terminate() {}
  });
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  vi.stubGlobal('addEventListener', () => undefined);
  vi.stubGlobal('document', { addEventListener: () => undefined });
  vi.stubGlobal('setInterval', () => 0);
  let settled = () => {};
  Sound.after = new Promise<void>((done) => (settled = done));
  const sound = new Sound() as unknown as { ease(on: boolean): void };
  // As `idle` does, eight times a second.
  if (early) sound.ease(true);
  settled();
  await Promise.resolve();
  sound.ease(true);
  expect(told).toEqual([['small', { ease: true }]]);
});
