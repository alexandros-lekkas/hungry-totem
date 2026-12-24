/** One face in every picture, and everybody gets their turn (src/render/faces.ts). */
import { expect, it } from 'vitest';
import { mayShape } from '../src/render/faces';

it('works out one face a picture, and nobody waits longer than all the others take', () => {
  const last = Array.from({ length: 7 }, () => 0);
  let longest = 0;
  for (let n = 1; n < 400; n++) {
    const time = n / 20;
    let done = 0;
    // Whoever is worked out steps back at once, as in a match: they go on asking in the next picture.
    last.forEach((t, i) => { if (mayShape(t, time)) { done++; last[i] = time; } });
    expect(done).toBeLessThan(2);
    if (n > 20) longest = Math.max(longest, ...last.map((t) => time - t));
  }
  expect(longest).toBeLessThan(9 / 20);
});
