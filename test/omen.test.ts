import { expect, it } from 'vitest';
import { GONE, IN_BOAT, ON_GROUND, type World } from '../src/sim/game';
import { topSpeed, type Mover } from '../src/sim/move';
import { omens } from '../src/omen';

const lay = (n: number, holders: number[], bloodMoon = true) => ({
  bloodMoon, players: Array.from({ length: n }, (_, id) => ({ id, role: id === 0 ? 'killer' : id === 1 ? 'traitor' : 'survivor' })),
  items: ['fuel can', 'battery', 'propeller'].map((kind, i) => ({ kind, holder: holders[i], lost: 0 })),
}) as unknown as World;
const said = (w: World, id: number) => omens(w, w.players[id]).map((o) => o.words);

it('says to each side what the red moon does', () => {
  const w = lay(8, [ON_GROUND, IN_BOAT, ON_GROUND]);
  expect(said(w, 0)).toEqual(['You are faster', 'You hit harder', 'Parts on your map']);
  expect(said(w, 2)).toEqual(['He is faster', 'He hits harder', 'Parts on your map']);
  // Nothing on the screen may tell a traitor from a friend.
  expect(said(w, 1)).toEqual(said(w, 2));
});

it('says only what is true in this match', () => {
  expect(said(lay(5, [IN_BOAT, IN_BOAT, ON_GROUND]), 2)).toEqual(['He is faster', 'Part on your map']);
  expect(said(lay(6, [IN_BOAT, 3, GONE]), 0)).toEqual(['You are faster']);
  expect(said(lay(8, [ON_GROUND, ON_GROUND, ON_GROUND], false), 0)).toEqual([]);
  const run = (role: string, moon: boolean) => topSpeed({ role, status: 'up', carry: -1, grip: -1, fuse: 0, heldBy: -1, stamina: 100 } as unknown as Mover, true, moon);
  expect(run('killer', true)).toBeGreaterThan(run('survivor', true));
  expect(run('killer', false)).toBeLessThan(run('survivor', false));
});
