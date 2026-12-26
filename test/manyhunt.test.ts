/** The computer as the Junkman: with many to hunt he does not lie down in the middle of a hunt (src/sim/killerbot.ts). */
import { beforeAll, expect, it } from 'vitest';
import { Bots } from '../src/sim/bots';
import { IN_BOAT, TICK, isPart } from '../src/sim/game';
import { physicsReady } from '../src/sim/physics';
import { meadow, moveTo, run, started } from './play';

beforeAll(() => physicsReady);

/** Does he lie down for this reason, with so many in the match? All the others are too far off to see him. */
function lies(players: number, why: string, now: 'early' | 'boat ready' | 'sailing' = 'early', look: 'junkman' | 'hermit' = 'junkman') {
  const g = started(players);
  const { world } = g;
  world.killerLook = look;
  world.killerWait = 0;
  const [k, ...crew] = world.players;
  const at = meadow();
  moveTo(k, at.x, at.z);
  for (const [i, p] of crew.entries()) moveTo(p, at.x + 150 + i * 3, at.z);
  run(g, TICK * 5);
  Object.assign(k, { bot: true, trick: 0 });
  if (now !== 'early') for (const i of world.items) if (isPart(i)) i.holder = IN_BOAT;
  if (now === 'sailing') world.sailing = 30;
  const bots = new Bots(g, 3);
  bots.think(k);
  const { brains } = bots as unknown as { brains: Map<number, { settle(chance: number, why: string): boolean }> };
  const did = brains.get(k.id)!.settle(1, why);
  g.physics.free();
  return did;
}
const HUNTING = ['met', 'corner', 'lost', 'bait'];

it('up to six he does as ever', () => {
  for (const players of [5, 6]) for (const why of [...HUNTING, 'ambush']) for (const now of ['early', 'boat ready', 'sailing'] as const) expect(lies(players, why, now), `${players} ${why} ${now}`).toBe(true);
});

it('from seven on only where somebody is drawn to, not in the middle of a hunt', () => {
  for (const players of [7, 8]) {
    expect(lies(players, 'ambush')).toBe(true);
    for (const why of HUNTING) expect(lies(players, why), `${players} ${why}`).toBe(false);
  }
});

it('and not at all once the boat is ready', () => {
  for (const now of ['boat ready', 'sailing'] as const) expect(lies(7, 'ambush', now), now).toBe(false);
});

it('no other killer lies down', () => {
  expect(lies(5, 'met', 'early', 'hermit')).toBe(false);
});
