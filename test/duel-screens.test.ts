import { beforeAll, expect, it } from 'vitest';
import page from '../index.html?raw';
import { clockOf, timeOf, timesOf, waitsBy, whyLine } from '../src/duel';
import { Game, isPart, type World } from '../src/sim/game';
import { clearLine } from '../src/sim/island';
import { physicsReady } from '../src/sim/physics';
import { moveTo } from './play';
import { DUEL_SIZE, compare, duelOf, findPart, whyOf, type Duel, type Run } from '../src/sim/duel';

const run = (out: Run['out'], at: number, got: Run['got'] = 0): Run => ({ out, at, got: out === 'escaped' ? 2 : got });
const world = { players: [{ name: 'Hanna' }, { name: 'Fiona' }] } as World;
const says = (hunter: 0 | 1, ...runs: Run[]) => whyLine(world, { round: 1, hunter, runs } as Duel);

it('says who won, and why, in one line', () => {
  // Seat 0 hunted first, so Fiona ran first.
  expect(says(0, run('escaped', 107), run('escaped', 91))).toBe('Hanna was faster.');
  expect(says(1, run('escaped', 107), run('escaped', 91))).toBe('Fiona was faster.');
  expect(says(0, run('escaped', 107), run('time', 107, 2))).toBe('Fiona got away.');
  expect(says(0, run('caught', 120, 1), run('caught', 40, 2))).toBe('Hanna came further.');
  expect(says(0, run('caught', 60, 1), run('time', 60.01, 1))).toBe('Hanna lasted longer.');
  expect(says(0, run('caught', 60, 1), run('caught', 60, 1))).toBe('');
  expect(says(0, run('escaped', 60))).toBe('');
});

it('never gives a reason that the runs do not bear out', () => {
  const all = (['escaped', 'caught', 'time'] as const).flatMap((out) => [30, 60, 180].flatMap((at) => ([0, 1, 2] as const).map((got) => run(out, at, got))));
  for (const a of all) for (const b of all) {
    const c = compare(a, b), [won, lost] = c <= 0 ? [a, b] : [b, a], why = whyOf([a, b]);
    expect(why === 'even').toBe(c === 0);
    if (why === 'away') expect([won.out, lost.out === 'escaped']).toEqual(['escaped', false]);
    if (why === 'faster') expect(won.at).toBeLessThan(lost.at);
    if (why === 'further') expect(won.got).toBeGreaterThan(lost.got);
    if (why === 'longer') expect(won.at).toBeGreaterThan(lost.at);
  }
});

it('shows two times that differ as two times', () => {
  expect([clockOf(180), clockOf(0.2), clockOf(0), clockOf(59.99, false)]).toEqual(['3:00', '0:01', '0:00', '0:59']);
  expect(timesOf(run('escaped', 107.4), run('escaped', 91.2))).toEqual(['1:47', '1:31']);
  expect(timesOf(run('escaped', 90.42), run('escaped', 90.17))).toEqual(['1:30.4', '1:30.1']);
  expect(timesOf(run('escaped', 90.42), run('escaped', 90.45))).toEqual(['1:30.42', '1:30.45']);
  // Whoever outlasted the other one is still standing: no clock that ran out.
  expect(timesOf(run('caught', 104.3, 1), run('time', 104.31, 1))).toEqual(['1:44', '1:44+']);
  expect(timeOf(run('time', 180))).toBe('3:00+');
});

it('has everybody running alone, and the button only beside Start', () => {
  expect(Object.keys(import.meta.glob('../public/art/run-?.webp'))).toHaveLength(8);
  expect(page).toMatch(/id="start" hidden>Start<\/button><button class="btn" id="duel" hidden>/);
});

beforeAll(() => physicsReady);
it('names a part to the killer only once he has found it', () => {
  const g = new Game([0, 1].map((look) => ({ name: `P${look}`, bot: false, look, wants: look ? 'survivor' : 'killer' } as const)), 3, 7, undefined, DUEL_SIZE, undefined, false, duelOf(0));
  const w = g.world, k = g.killer!, part = w.items.find(isPart)!;
  /** What the sign says when he stands there and looks at it, or away from it. */
  const says = (turn: number, far: number, at: boolean) => {
    moveTo(k, part.x + Math.cos(turn) * far, part.z + Math.sin(turn) * far);
    k.aim = Math.atan2(part.x - k.x, part.z - k.z) + (at ? 0 : Math.PI);
    return waitsBy(w, k, findPart(w, k));
  };
  let open = -1;
  for (let i = 0; i < 24; i++) {
    const turn = (i * Math.PI) / 12;
    // With his back to it, or from too far off, he has not found it, however near it is to him.
    expect([says(turn, 5, false), says(turn, 23, true)]).toEqual(['boat', 'boat']);
    // Before his eyes, unless something stands between: islands change, so whichever sides are open.
    const [sign, clear] = [says(turn, 5, true), clearLine(k, part)];
    expect(sign).toBe(clear ? part.kind : 'boat');
    if (clear) open = turn;
  }
  expect(open).toBeGreaterThan(-1);
  says(open, 5, true);
  const found = findPart(w, k);
  k.aim += Math.PI;
  expect(waitsBy(w, k, findPart(w, k, found))).toBe(part.kind);
  // Dropped somewhere else, it has to be found again.
  part.x += 4;
  expect(waitsBy(w, k, findPart(w, k, found))).toBe('boat');
});
