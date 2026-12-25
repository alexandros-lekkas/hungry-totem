/** Whoever comes back into a duel: nobody walks their body meanwhile, not even a few steps. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { DUEL_SIZE } from '../src/sim/duel';
import { TICK, idleInput } from '../src/sim/game';
import { HostSession } from '../src/net/session';
import { packInput, writeKeys } from '../src/net/wire';
import { sameLuck } from './play';

beforeEach(() => sameLuck());
afterEach(() => { vi.restoreAllMocks(); });

it('leaves the body of a duellist who is coming back where it is', () => {
  const seat = (name: string, wants: 'killer' | 'survivor') => ({ name, look: 0, bot: false, wants });
  const host = new HostSession([seat('Ann', 'killer'), seat('Ben', 'survivor')], new Map([['ben', 1]]), 0, 5, () => undefined, 7, undefined, undefined, DUEL_SIZE, undefined, undefined, { round: 0, hunter: 0, runs: [] });
  const { world } = host.game;
  Object.assign(world, { phase: 'play', time: 30 });
  const ben = world.players[1], { x, z } = ben;
  expect(host.take('ben again', 1, 'Ben', true)).toBe(true);
  const still = () => expect(Math.hypot(ben.x - x, ben.z - z)).toBeLessThan(0.5);
  for (let t = 0; t < 3 / TICK; t++) host.tick(idleInput());
  expect(host.lonely).toBe(true);
  still();
  // Their page sends keys, but still shows its loading picture. The duel goes on.
  let n = 0;
  const send = () => host.receive('ben again', writeKeys({ match: host.match, got: 0, heard: 0, inputs: [packInput(++n, { ...idleInput(ben.aim), here: false })] }));
  send();
  host.goAhead();
  for (let t = 0; t < 12 / TICK; t++) { send(); host.tick(idleInput()); }
  expect(host.lonely).toBe(false);
  still();
  expect(ben.bot).toBe(false);
});
