/** Friends with the worst luck, and in the end they still play together (roomstorm.ts). */
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { physicsReady } from '../src/sim/physics';
import { roomStorm } from './roomstorm';
import { LONG } from './play';

vi.mock('../src/net/heir', async (heir) => (await import('./sealing')).watched(heir));

beforeAll(() => physicsReady);
beforeEach(() => void vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout', 'Date'] }));
afterEach(() => void (vi.useRealTimers(), vi.restoreAllMocks()));

const from = Number(import.meta.env.VITE_ROOMS ?? 1);
const count = Number(import.meta.env.VITE_ROOM_COUNT ?? (LONG ? 40 : 1));
// Too long for every deploy: only in test:long, or when asked for by number.
it.skipIf(!LONG && !import.meta.env.VITE_ROOMS).each(Array.from({ length: count }, (_, i) => from + i))('room %i is one again after the storm', async (n) => {
  const { faults, log } = await roomStorm(n);
  expect(faults, log.join('\n')).toEqual([]);
});
