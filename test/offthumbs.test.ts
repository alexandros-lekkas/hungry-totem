import { describe, expect, it } from 'vitest';
import { offThumbs } from '../src/render/offthumbs';

describe('signs on a phone', () => {
  // Stick and buttons as in touch.css, without a notch.
  const things = (W: number, H: number) => [['stick', 16, H - 148, 156, H - 8], ['big', W - 122, H - 118, W - 14, H - 14], ['jump', W - 198, H - 86, W - 126, H - 14], ['trick', W - 178, H - 170, W - 104, H - 96], ['sprint', W - 90, H - 196, W - 22, H - 128]] as const;
  it.each([[360, 560], [390, 660], [430, 932], [667, 375], [844, 390]])('lie on no button and not on the stick at %i x %i', (W, H) => {
    const [w, h] = [W / 2, H / 2];
    for (let x = 62 - w; x <= w - 62; x += 4) for (let y = -h; y <= h; y += 4) for (const edge of [true, false]) {
      const [a, b] = offThumbs(x, y, w, h, edge);
      const [left, right, foot] = [w + a - 36, w + a + 36, h + b + (edge ? 36 : 0)];
      const on = things(W, H).find(([, l, t, r, u]) => left < r && right > l && foot > t && foot - 72 < u);
      expect(on && [on[0], x, y, edge]).toBeUndefined();
      // The totem's words end at 178 upright and at 62 on its side.
      expect(foot - 72).toBeGreaterThan(H > W ? 178 : 62);
    }
  });
});
