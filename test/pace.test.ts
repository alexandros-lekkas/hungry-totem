import { expect, it } from 'vitest';
import { Pace } from '../src/pace';
import { TICK } from '../src/sim/game';

/** Looks in every `every` ms, stands still for `stop` seconds after the first and tells how much of the match was played by when. */
function play(every: number, stop: number, crowd: boolean) {
  const pace = new Pace();
  const at: { now: number; played: number }[] = [];
  let played = 0;
  const pass = (seconds: number, now: number) => {
    pace.pass(seconds, crowd);
    let steps = 0;
    while (pace.step()) steps++;
    played += steps * TICK;
    at.push({ now, played });
    return steps;
  };
  for (let now = every; now < 1000; now += every) pass(every / 1000, now);
  const before = played;
  const lump = pass(stop, 1000 + stop * 1000);
  const back = played;
  for (let ms = every; ms <= 6000; ms += every) pass(every / 1000, 1000 + stop * 1000 + ms);
  /** The most that was played in half a second, once the page was back. */
  const after = at.filter((a) => a.now >= 1000 + stop * 1000);
  const fastest = Math.max(...after.map((a) => (after.findLast((b) => b.now <= a.now + 500)!.played - a.played) / 0.5));
  return { lump, fastest, lost: stop + 6 - (played - before), back };
}

it.each([1000 / 120, 1000 / 60, 40])('friends never race after the host stood still, looking in every %d ms', (every) => {
  for (const stop of [0.4, 0.9, 3, 9]) {
    const r = play(every, stop, true);
    expect(r.lump).toBeLessThanOrEqual(15);
    expect(r.fastest).toBeLessThan(1.35);
    // A second at most is made good, a longer stop is lost.
    expect(r.lost).toBeLessThan(Math.max(0, stop - 1.25) + 0.05);
    expect(r.lost).toBeGreaterThan(Math.max(0, stop - 1.25) - 0.05);
  }
});

it('alone a stop is simply lost', () => {
  const r = play(1000 / 60, 3, false);
  expect(r.lost).toBeCloseTo(2.75, 1);
  expect(r.fastest).toBeLessThan(1.05);
});

it('forgets it all in a pause', () => {
  const pace = new Pace();
  pace.pass(1, true);
  pace.forget();
  pace.pass(TICK / 2, true);
  expect(pace.step()).toBe(false);
});
