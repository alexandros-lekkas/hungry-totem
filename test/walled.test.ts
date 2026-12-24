/** Networks that let no direct line through: both sides hear of it, and of what helps. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Connect, LinkEvents } from '../src/net/link';
import { Lobby } from '../src/net/lobby';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

function page(hosting: boolean, answers = true) {
  let line!: LinkEvents;
  const said: (boolean | string)[] = [];
  const join: Connect = (_code, _hosting, on) => {
    line = on;
    return { tell() {}, toss() {}, close() {}, making: () => answers, up: () => 60000 };
  };
  const lobby = new Lobby('WALLS', hosting, { name: 'Ann', look: 1 }, { members() {}, start() {}, stuck: (yes) => said.push(yes), closed: (why) => said.push(why) }, join);
  return { said, lobby, stuck: () => line.stuck?.(), joined: () => line.joined('Ben') };
}

it('a guest hears it early, and at the end not that the code may be wrong', async () => {
  const { said, stuck } = page(false);
  await vi.advanceTimersByTimeAsync(12000);
  stuck();
  expect(said).toEqual([true]);
  await vi.advanceTimersByTimeAsync(22000);
  stuck();
  await vi.advanceTimersByTimeAsync(20000);
  expect(said.at(-1)).toMatch(/same Wi-Fi/);
});
it('with nobody there it may be the code', async () => {
  const { said } = page(false, false);
  await vi.advanceTimersByTimeAsync(50000);
  expect(said).toEqual([expect.stringMatching(/code/)]);
});
it('the host hears it too, until the friend is in or has given up', async () => {
  const { said, stuck, joined, lobby } = page(true);
  stuck();
  joined();
  expect(said).toEqual([true, false]);
  stuck();
  await vi.advanceTimersByTimeAsync(41000);
  expect(said).toEqual([true, false, true, false]);
  lobby.close();
});
