import { expect, it } from 'vitest';
import { PHOTO, framed } from '../src/render/photos';

it('a photograph has everybody in it, in its own shape, on wide windows and upright phones', () => {
  for (const [w, h] of [[1440, 900], [390, 844], [844, 390]]) {
    for (const people of [[], [{ x: w * 0.5, head: h * 0.5, feet: h * 0.6 }], [{ x: w * 0.2, head: h * 0.5, feet: h * 0.62 }, { x: w * 0.8, head: h * 0.42, feet: h * 0.5 }], [{ x: w * 2, head: 0, feet: 9 }]]) {
      const [x, y, pw, ph] = framed(people, w, h);
      expect(pw / ph).toBeCloseTo(PHOTO[0] / PHOTO[1], 5);
      expect(Math.min(x, y)).toBeGreaterThanOrEqual(0);
      expect(x + pw).toBeLessThanOrEqual(w + 1e-6);
      expect(y + ph).toBeLessThanOrEqual(h + 1e-6);
      for (const p of people.filter((q) => q.x < w)) {
        expect(p.x > x && p.x < x + pw && p.head > y - 1e-6 && p.feet < y + ph + 1e-6).toBe(true);
      }
    }
  }
});
