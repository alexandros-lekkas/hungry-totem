/**
 * The claw of the Junkman lands where it is drawn: in 24 blows, and in 24 leaps out of a part. blow.test.ts has him among the others, this has him by himself.
 * The seeds were written down before anything was measured.
 */
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { makeRng } from '../src/sim/island';
import { Room, bodies, lanes, type Chase } from './measure';

vi.mock('../src/render/clothes', async () => { const { Texture } = await import('three'); return { clothesOf: () => [new Texture(), undefined] }; });

beforeAll(() => bodies());
beforeEach(() => { vi.useRealTimers(); vi.useFakeTimers({ now: 1.8e12, toFake: ['performance', 'setTimeout', 'clearTimeout', 'Date'] }); });
afterAll(() => void vi.useRealTimers());

const round = (v: number) => Math.round(v * 100) / 100;
export function chance(seed: number, leap: boolean): Partial<Chase> {
  const rng = makeRng(seed);
  const at = (a: number, b: number) => round(a + (b - a) * rng());
  if (!leap) {
    const prey = (['runs', 'runs', 'walks', 'turns', 'cuts', 'crosses'] as const)[seed % 6];
    return { prey, from: prey === 'runs' ? at(1.2, 4.2) : prey === 'crosses' ? at(0, 2) : at(1.2, 3.2) };
  }
  const prey = (['runs', 'walks', 'crosses', 'stands'] as const)[seed % 4];
  const from = prey === 'runs' ? at(0.4, 1.8) : prey === 'walks' ? at(0.6, 2.2) : prey === 'stands' ? at(1, 2.6) : at(0.8, 2.2) - 6.5;
  return { prey, from: round(from), leaps: at(0.05, 0.5) };
}

for (const leap of [false, true]) it.each([['the host', 1], ['a guest 60 ms away', 60], ['a guest 100 ms away', 100]] as const)(`${leap ? 'his leap' : 'his blow'} lands where it is drawn when he is %s`, (_who, delay) => {
  const room = new Room({ killer: delay > 1 ? 'guest' : 'host', delay, map: 2816895765 });
  const lane = lanes((r) => Math.abs(r) < 0.05)[0];
  const said: string[] = [];
  let [hits, unfair] = [0, 0];
  for (let seed = leap ? 9831 : 9801, n = 0; n < 24; seed++, n++) {
    const c = chance(seed, leap);
    const b = room.blow({ look: 'junkman', lane, from: 2, killerRuns: true, prey: 'runs', ...c });
    expect(b.swung).toBe(true);
    if (b.hit) hits++;
    if (b.hit && b.prey.near > 1) unfair++;
    const { near, shown } = b.killer;
    if (b.hit ? near > 0.4 && shown > 1 : near < 0.06) said.push(`${seed} ${JSON.stringify(c)}: ${b.hit ? 'hit' : 'missed'}, the claw ${near.toFixed(2)} m off, they ${shown.toFixed(2)} m`);
  }
  expect(said).toEqual([]);
  expect(hits).toBeGreaterThan(8);
  // By his leap more people see it land beside them than by his blow: they run past him, and on their own screen they are already further on. Three to five of 24.
  expect(unfair / hits).toBeLessThan(leap ? 0.3 : 0.1);
});
