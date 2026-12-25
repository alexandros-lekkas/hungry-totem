/** The card before a match gets the computer: the island behind it rests, and on a weak machine one film moves at a time. */
import { expect, it, vi } from 'vitest';
import main from '../src/main.ts?raw';
import { Behind } from '../src/start/behind';
import { inTurn } from '../src/start/turns';

/** Seconds the island is drawn behind the card, looked at for ten. */
const drawn = (behind: Behind, known: (t: number) => boolean, dt = 0.05) => {
  let n = 0;
  for (let t = 0; t < 10; t += dt) if (!behind.still(true, known(t), dt)) n += dt;
  return n;
};

it('draws the island until this machine is known, then no more, and at once when the card goes', () => {
  const behind = new Behind();
  expect(drawn(behind, () => true)).toBeCloseTo(2, 0);
  expect(behind.still(true, true, 0.05)).toBe(true);
  expect(behind.still(false, true, 0.05)).toBe(false);
  // The next card measures again.
  expect(drawn(behind, () => false)).toBeCloseTo(6, 0);
  behind.still(false, true, 0.05);
  expect(drawn(behind, (t) => t > 3.5)).toBeCloseTo(3.5, 0);
});

it('asks after Ready has had its turn, so the first picture of the match is a new one', () => {
  const picture = main.slice(main.indexOf('function picture('));
  const at = picture.indexOf('behind.still(ready.open');
  expect(at).toBeGreaterThan(picture.indexOf('if (ready.open) ready.update(world'));
  expect(picture.indexOf('view.render(')).toBeGreaterThan(at);
});

const settle = () => new Promise((done) => setTimeout(done, 2));
const film = () => ({ onended: null as null | (() => void) });

it('plays one film after the other, passes over one that will not play, and stops with the card', async () => {
  const films = [film(), film(), film()], [a, b, c] = films;
  let there = true;
  const played: unknown[] = [];
  const play = vi.fn(async (f: unknown) => { if (f === b) throw new Error('no'); played.push(f); });
  inTurn(films, play, () => there);
  await settle();
  expect(played).toEqual([a]);
  a.onended!();
  await settle();
  expect(played).toEqual([a, c]);
  c.onended!();
  await settle();
  expect(played).toEqual([a, c, a]);
  there = false;
  a.onended!();
  await settle();
  expect(played.length).toBe(3);
});

it('gives up where no film may play', async () => {
  const play = vi.fn(async () => { throw new Error('no'); });
  inTurn([film(), film(), film()], play, () => true);
  await settle();
  expect(play).toHaveBeenCalledTimes(3);
  inTurn([], play, () => true);
  expect(play).toHaveBeenCalledTimes(3);
});
