/** Whose face the Clown borrows. */
import { beforeAll, describe, expect, it } from 'vitest';
import { physicsReady } from '../src/sim/physics';
import { meadow, moveTo, started, tap } from './play';

beforeAll(() => physicsReady);

describe('whose face', () => {
  /** The Clown beside 1. 2 is a computer player, 3 a person further away. */
  const faceOf = (bot: number, computers: number[]) => {
    const g = started(4);
    const w = g.world;
    w.killerLook = 'clown';
    const at = meadow();
    [0, 6, bot, 90].forEach((x, i) => moveTo(w.players[i], at.x + x, at.z));
    for (const i of computers) w.players[i].bot = true;
    tap(g, 0, { feed: true });
    const { guise } = w.players[0];
    g.physics.free();
    return guise;
  };

  it('is one that cannot be asked, if there is any', () => {
    expect(faceOf(50, [2])).toBe(2);
    // Only people: whoever is furthest off.
    expect(faceOf(50, [])).toBe(3);
  });

  it('is never of a computer player who stands right there', () => expect(faceOf(12, [2])).toBe(3));
  // So matches of computer players alone go as before.
  it('is the furthest among computer players', () => expect(faceOf(50, [1, 2, 3])).toBe(3));
});
