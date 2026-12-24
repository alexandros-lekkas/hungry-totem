/** What a host says has happened is drawn, played and read aloud between two pictures. Nonsense must not get that far. */
import { beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { GuestSession } from '../src/net/session';
import { packFrame, packInfo, writeSnap } from '../src/net/wire';
import type { GameEvent } from '../src/sim/game';
import { physicsReady } from '../src/sim/physics';
import { started } from './play';

beforeAll(() => physicsReady);
beforeEach(() => vi.stubGlobal('localStorage', { getItem: () => null, setItem() {} }));

const line = { x: 1, y: 2, z: 3, tx: 4, ty: 5, tz: 6, hit: -1 };
const honest: GameEvent[] = [
  { type: 'tip', to: 1, text: 'Feed me' }, { type: 'tip', to: 1, text: 'Psst', mood: 3, by: 'note', about: 'eye', place: 'Swamp' }, { type: 'ping', x: 1, z: 2, why: 'yell' },
  { type: 'sound', name: 'hit', x: 1, z: 2 }, { type: 'news', text: 'Ann is down' }, { type: 'hook', ...line }, { type: 'shot', by: 2, ...line },
  { type: 'end', lines: ['a', 'b'], last: 'c' }, { type: 'end', lines: [], last: '', acts: [{ what: 'stole', by: 1, to: 2, at: 30 }] },
];
const odd = [
  null, 5, 'tip', [], {}, { type: 'nope' }, { type: 'constructor' }, { type: 'tip' }, { type: 'tip', to: 1, text: null }, { type: 'tip', to: 1, text: { length: 1e9 } }, { type: 'tip', to: 1, text: 'x'.repeat(5000) },
  { type: 'news' }, { type: 'news', text: 5 }, { type: 'sound', name: {}, x: 1, z: 1 }, { type: 'sound', name: 'hit' }, { type: 'sound', name: 'hit', x: 1e300, z: 1 }, { type: 'ping', x: null, z: 1, why: 'yell' },
  { type: 'shot', by: 1 }, { type: 'hook', ...line, ty: 'x' }, { type: 'end' }, { type: 'end', lines: 5, last: '' }, { type: 'end', lines: [{}], last: '' }, { type: 'end', lines: [], last: '', acts: [null] },
];

it('hears of all that can happen and of nothing else', async () => {
  const { Sound } = await import('../src/audio');
  const { world } = started(4);
  const snap = (n: number, list: unknown[], from: number) => writeSnap({ match: 7, n, base: 0, tick: n * 3, ack: 0, events: list.map((e, i) => ({ n: from + i, tick: n * 3, e: e as GameEvent })) }, packFrame(world, 1), undefined);
  let now = 0;
  const guest = GuestSession.begin(snap(1, [], 1), 7, JSON.parse(JSON.stringify(packInfo(world))), 1, () => undefined, () => now)!;
  const ear = { world, me: 1, play() {}, speak: (text: string) => text.toUpperCase() };
  const heard = () => {
    now += 5000;
    guest.frame(1);
    const list = guest.takeEvents();
    for (const e of list) Sound.prototype.hear.call(ear as never, e);
    return list;
  };
  guest.receive(snap(2, odd, 1));
  expect(heard()).toEqual([]);
  // The good ones between them arrive, each once.
  guest.receive(snap(3, [...odd, ...honest], 1));
  guest.receive(snap(4, [...odd, ...honest], 1));
  // What is said to me does not wait for the picture.
  expect(heard()).toHaveLength(honest.length);
  expect(heard()).toEqual([]);
});
