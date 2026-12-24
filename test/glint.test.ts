import { expect, it } from 'vitest';
import { GLINT, steps } from '../src/render/clues';
import { clues, firstNests } from '../src/sim/clues';
import { dist } from '../src/sim/island';
import { LONG, started } from './play';

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** The light of a mark, as the graphics card works it out. `wave`: how far behind the head it lies. */
const lit = new Function('smoothstep', 'pow', 'wave', `return ${GLINT}`).bind(null, smoothstep, Math.pow) as (wave: number) => number;

it('has its head in front and its tail behind, so that a mark lights up at once and fades slowly', () => {
  const light = Array.from({ length: 1000 }, (_, i) => lit(i / 1000));
  const head = light.indexOf(Math.max(...light));
  expect(head).toBeLessThan(30);
  expect(light[0]).toBeLessThan(0.01);
  expect(light[150]).toBeGreaterThan(0.2);
  // Dark for as long as it takes to see that it went somewhere.
  expect(Math.max(...light.slice(450))).toBeLessThan(0.01);
  for (let i = head; i < 999; i++) expect(light[i + 1]).toBeLessThanOrEqual(light[i]);
});

it('runs from every mark to the part, never away from it', () => {
  for (const seed of LONG ? [1, 2, 3, 4, 5, 6] : [1]) {
    const game = started(3, seed);
    for (const nest of firstNests(game.world)) {
      const marks = clues(nest);
      const next = steps(marks, nest);
      // Every step ends at a mark nearer to the part or at the part itself, so no way leads round in a circle.
      const wrong = marks.filter((m, i) => {
        const to = { x: m.x + next[i].x, z: m.z + next[i].z };
        const then = marks.find((o) => dist(o, to) < 0.01);
        return then ? then.left >= m.left : dist(to, nest) > 0.01;
      });
      expect(marks.length).toBeGreaterThan(10);
      expect(wrong).toEqual([]);
    }
    game.physics.free();
  }
});
