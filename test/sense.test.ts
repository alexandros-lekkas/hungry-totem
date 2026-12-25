/** Whom the killer senses is a heartbeat at the place or at that side of the screen, never an eye that somebody has to explain. */
import { describe, expect, it } from 'vitest';
import { beating } from '../src/sense';

const node = 'node:fs';
const { readFileSync } = await import(/* @vite-ignore */ node);
const read = (f: string) => String(readFileSync(f, 'utf8'));

describe('whom he senses', () => {
  for (const [w, h] of [[390, 844], [844, 390], [1440, 900]] as const) {
    it(`beats where they are, ${w}x${h}`, () => {
      const at = beating(w * 0.7, h * 0.5, false, w, h, 30);
      expect(at).toMatchObject({ x: Math.round(w * 0.7), y: Math.round(h * 0.5), aside: false });
      expect(beating(w / 2, h / 2, false, w, h, 150).wide).toBeGreaterThan(70);
      expect(beating(w / 2, h / 2, false, w, h, 5).wide).toBeGreaterThan(beating(w / 2, h / 2, false, w, h, 60).wide);
    });
    it(`beats at the side to turn to, ${w}x${h}`, () => {
      expect(beating(w + 50, h / 2, false, w, h, 30)).toMatchObject({ x: w, aside: true });
      expect(beating(-50, h / 2, false, w, h, 30)).toMatchObject({ x: 0, aside: true });
      // At his back the camera has left and right the wrong way round.
      expect(beating(w * 0.2, h / 2, true, w, h, 30)).toMatchObject({ x: w, aside: true });
      expect(beating(w * 0.8, h / 2, true, w, h, 30)).toMatchObject({ x: 0, aside: true });
    });
    it(`never lies under the thumbs, ${w}x${h}`, () => {
      for (const y of [-900, 0, h, 5000]) expect(beating(w / 2, y, false, w, h, 3).y).toBeLessThanOrEqual(h * 0.8);
    });
  }
  it('has no eye, and no totem over it', () => {
    expect(read('src/hud.ts')).not.toMatch(/reveal: 'eye'|firstEye|cough: 'noise'/);
    // The size of the signs on a phone (.fingers #marks .mark > div) must not win over its own.
    expect(read('src/hud.css')).toMatch(/#hud #marks \.mark\.heart > div \{[^}]*width: var\(--wide\)/);
  });
});
