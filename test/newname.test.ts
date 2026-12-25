/** A phone that was away comes back under a new name. If the host went meanwhile, its part of the key must still count. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { freshKey, split } from '../src/net/heir';
import type { Connect, LinkEvents } from '../src/net/link';
import { Lobby } from '../src/net/lobby';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

/** Cleo and Ben hold the match of a host who is gone. Cleo is still here. */
function cleo(near: string[]) {
  let line!: LinkEvents;
  const join: Connect = (_code, _hosting, on) => (line = on, { tell() {}, toss() {}, close() {} });
  const lobby = new Lobby('NAMES', false, { name: 'Cleo', look: 1 }, { members() {}, start() {}, closed() {} }, join);
  const parts = split(freshKey(), 2, 2);
  Object.assign(lobby, { heirs: ['ben-old', 'cleo'], myPlace: 1, pieces: [{ id: 'x', need: 2, shares: new Map([['', parts[1]]]) }] });
  near.forEach((peer) => line.joined(peer));
  const holds = () => (Reflect.get(lobby, 'pieces') as { shares: Map<string, unknown> }[])[0].shares.size;
  /** Whether Ben's part is the right one. */
  const last = () => JSON.stringify([...(Reflect.get(lobby, 'pieces') as { shares: Map<string, unknown> }[])[0].shares.values()].at(-1)) === JSON.stringify(parts[0]);
  const wrong = split(freshKey(), 2, 2);
  return { holds, last, joined: (peer: string) => line.joined(peer), say: (peer: string, n = 0, lie = false) => line.told(peer, { t: 'share', id: 'x', share: (lie ? wrong : parts)[n] }), close: () => lobby.close() };
}
it('takes it from the new name when the old one is gone', () => {
  const { holds, say, close } = cleo(['ben-new']);
  say('ben-new');
  expect(holds()).toBe(2);
  close();
});
it('but from nobody else while its owner is here, nor a second one for my own place', () => {
  const { holds, say, close } = cleo(['ben-old', 'stranger']);
  say('stranger');
  say('stranger', 1);
  expect(holds()).toBe(1);
  say('ben-old');
  expect(holds()).toBe(2);
  close();
});
it('a false one from somebody else does not keep out the right one, nor take more than one place', () => {
  const { holds, last, say, close } = cleo(['liar', 'liar-2', 'ben-new']);
  say('liar', 0, true);
  say('liar-2', 0, true);
  expect(holds()).toBe(2);
  say('ben-new');
  expect(holds()).toBe(2);
  expect(last()).toBe(true);
  close();
});
it('nor does it when Ben is back under his old name', () => {
  const { holds, last, say, joined, close } = cleo(['liar']);
  say('liar', 0, true);
  joined('ben-old');
  say('ben-old');
  expect(holds()).toBe(2);
  expect(last()).toBe(true);
  close();
});
