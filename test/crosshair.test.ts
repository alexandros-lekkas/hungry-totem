/** The cross in the middle opens on whoever stands in front of you. It must not stay shut on a friend who is none. */
import { describe, expect, it } from 'vitest';
import { asSeen, masked } from '../src/sim/gimmick';
import { handOffer, inFront } from '../src/sim/offer';
import { meadow, moveTo, run, started, tap } from './play';

describe('the cross', () => {
  it('opens on a borrowed face as on any friend, and not on whom nobody can see', () => {
    const g = started(4);
    const w = g.world;
    w.killerLook = 'clown';
    const [k, a, b, c] = w.players;
    const at = meadow();
    moveTo(k, at.x, at.z + 1.2);
    moveTo(a, at.x, at.z);
    moveTo(b, at.x + 60, at.z);
    moveTo(c, at.x - 60, at.z);
    a.aim = 0;
    const open = () => inFront(asSeen(w, 1).ears, a);
    expect(open()).toBe(true);
    tap(g, 0, { feed: true });
    run(g, 0.2);
    moveTo(k, at.x, at.z + 1.2);
    a.aim = 0;
    expect(masked(k)).toBe(true);
    expect(inFront(asSeen(w, 1).signs, a)).toBe(false);
    expect(open()).toBe(true);
    // The same with an honest friend there.
    moveTo(k, at.x + 30, at.z);
    expect(open()).toBe(false);
    moveTo(b, at.x, at.z + 1.2);
    expect(open()).toBe(true);
    moveTo(b, at.x + 60, at.z);
    for (const guise of [98, 99]) {
      moveTo(k, at.x, at.z + 1.2);
      k.guise = guise;
      expect(open(), String(guise)).toBe(false);
    }
    g.physics.free();
  });
});

it('agrees with the killer’s first hit sign on reach, recovery and a friend running clear', () => {
  const g = started(2);
  const w = g.world;
  const [k, q] = w.players;
  const at = meadow();
  moveTo(k, at.x, at.z);
  moveTo(q, at.x, at.z + 2.88);
  k.aim = 0;
  const ready = (yes: boolean) => {
    expect(inFront(w, k)).toBe(yes);
    expect(handOffer(w, k)?.does === 'swipe').toBe(yes);
  };
  w.killerLook = 'fisherman';
  ready(false);
  for (const look of ['clown', 'hermit', 'junkman'] as const) {
    w.killerLook = look;
    ready(true);
  }
  moveTo(q, at.x, at.z + 2);
  k.cooldown = 0.4;
  ready(false);
  k.cooldown = 0;
  q.vz = 6;
  ready(false);
  q.vz = 0;
  q.safe = 1;
  ready(false);
  q.safe = 0;
  ready(true);
  q.hiding = 0;
  ready(false);
  g.physics.free();
});
