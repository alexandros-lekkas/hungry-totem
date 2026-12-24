/** Every sign the game can hang on a thing has its picture, and the sheet they are on fits the list. */
import { expect, it } from 'vitest';
import { ACTS, WIDE, act, actAt, pictured } from '../src/acts';
import { hasIcon } from '../src/hud-icons';
import offers from '../src/sim/offer.ts?raw';

// Only the tests run in Node; the types here are the browser's.
const node = 'node:fs';
const { readFileSync } = await import(/* @vite-ignore */ node);
interface File { length: number; readUIntLE(at: number, bytes: number): number; toString(how: string, from: number, to: number): string }

/** What `does`, `uses` and `lacks` are ever set to in offer.ts, also behind a question mark. */
const named = [...new Set([...offers.matchAll(/\b(?:does|uses|lacks): ([^,}]*)/g)].flatMap(([, said]) => [...said.matchAll(/(?<!=== )'([a-z][a-z ]*)'/g)].map((m) => m[1])))];
const THINGS = ['fuel can', 'battery', 'propeller', 'coconut', 'fish', 'bandage', 'totem', 'snare', 'cake', 'musket', 'powder'];

it('has a picture for every sign', () => {
  expect(named.length).toBeGreaterThan(20);
  expect(named.filter((n) => actAt(n) < 0 && !hasIcon(n))).toEqual([]);
});

it('has everything one can take, need or be refused on the sheet itself', () => {
  expect([...THINGS, 'close', 'wait', 'lock', 'people', 'take', 'swipe', 'steal', 'hide', 'tell'].filter((n) => actAt(n) < 0)).toEqual([]);
});

it('finds each picture in its own square', () => {
  const places = ACTS.map((n) => act(n));
  expect(new Set(places).size).toBe(ACTS.length);
  expect(act('take')).toContain('0% 0%');
  expect(act('face-3')).toBeUndefined();
  expect(act('constructor')).toBeUndefined();
});

it('has a sheet of the size the list needs, and a small one', () => {
  const file: File = readFileSync('public/art/acts-3.webp');
  // VP8X: width and height less one, three bytes each.
  expect(file.toString('latin1', 12, 16)).toBe('VP8X');
  expect([file.readUIntLE(24, 3) + 1, file.readUIntLE(27, 3) + 1]).toEqual([WIDE * 128, Math.ceil(ACTS.length / WIDE) * 128]);
  expect(file.length).toBeLessThan(165_000);
});

it('shows the thing large and the deed small', () => {
  expect(pictured({ does: 'take', uses: 'battery' })).toEqual(['battery', 'take']);
  expect(pictured({ does: 'throw', uses: 'coconut' })).toEqual(['coconut', 'throw']);
  expect(pictured({ does: 'heart', uses: 'bandage' })).toEqual(['heart', 'bandage']);
  expect(pictured({ does: 'boat', uses: 'run' })).toEqual(['engine', '']);
  expect(pictured({ does: 'take' })).toEqual(['take', '']);
  // A friend in the snare is not the snare, and to leave somebody behind is not to set off.
  expect(pictured({ does: 'take', uses: 'snare', on: { kind: 'person' } })).toEqual(['heart', 'snare']);
  expect(pictured({ does: 'take', uses: 'snare', on: { kind: 'item' } })).toEqual(['snare', 'take']);
  expect(pictured({ does: 'boat', uses: 'next' })).toEqual(['boat', 'leave']);
  expect(pictured({ does: 'jump' })).toEqual(['held', 'jump']);
  // Only the traitor's own sign has the bubble: a face alone says who is in there.
  expect(pictured({ does: 'face-clown', dark: true })).toEqual(['face-clown', 'tell']);
  expect(pictured({ does: 'face-2', uses: 'close' })).toEqual(['face-2', 'close']);
});
