/** The page before a match promises only what this match has. */
import { describe, expect, it, vi } from 'vitest';
import { NIGHTS, card, matchNight } from '../src/deck';
import { ways } from '../src/hud-ways';
import { fillWithBots } from '../src/net/lobby';
import { seatsFor } from '../src/sim/balloon';
import { Game, isPart } from '../src/sim/game';

vi.mock('../src/hud-icons', () => ({ icon: (name: string) => name }));
const count = (html: string) => html.split('<em>').length - 1;
/** One of each rule. The nights of a locked house change nothing about how people get away. */
const KINDS = NIGHTS.filter((n, i) => NIGHTS.findIndex((o) => card(o).twist === card(n).twist) === i);

describe('the ways on the page before a match', () => {
  it.each([2, 3, 5, 8])('are those there are, for %i players on every kind of night', (seats) => {
    for (const night of KINDS) {
      const { world } = new Game(fillWithBots([{ name: 'Ann', look: 0, bot: false }], seats), 7, 3, undefined, undefined, matchNight(night, seats));
      expect(world.players.length, night).toBe(seats);
      const shown = ways(world);
      const flies = seats >= 5 && (seats <= 6 || night === 'balloon') && !['plain', 'rowboat', 'chaos'].includes(night);
      expect([night, shown.map((w) => w.name)]).toEqual([night, flies ? ['Boat', 'Balloon'] : ['Boat']]);
      expect(flies).toBe(!!world.out);
      expect(count(shown[0].needs)).toBe(world.items.filter(isPart).length);
      // Never more people than have a seat.
      if (flies) expect(count(shown[1].needs)).toBeLessThanOrEqual(seatsFor(seats));
      for (const { words } of shown) expect(words.split(' ').length, words).toBeLessThan(6);
    }
  });
});
