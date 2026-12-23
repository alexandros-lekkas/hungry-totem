import { expect, test } from 'vitest';
import { speak } from '../src/audio/voice';
import { RATE, seeded } from '../src/audio/dsp';
import { LIPS_RATE, lips, mouthing } from '../src/render/lips';
/** The totem's mouth: voice.ts writes how far it is open, things.ts reads it. */
test('the mouth follows the words', () => {
  for (const [text, mood] of [['Feed me. Now.', 1], ['You smell... lovely.', 0], ['FEED ME!', 3], ['Papa mama baba', 1]] as const) {
    const s = speak(text, seeded(7), mood);
    expect(Math.max(...s.open)).toBeGreaterThan(0.4);
    // It shuts between words and at the end.
    expect(s.open.at(-1)!).toBeLessThan(0.1);
    expect(s.open.length / LIPS_RATE).toBeCloseTo(s.wave.length / RATE, 1);
  }
  let at = -0.1; mouthing(new Float32Array([0, 1, 0]), () => at, () => false);
  expect(lips()).toBe(0); at = 0.03; expect(lips()).toBeCloseTo(0.5, 1); at = 9; expect(lips()).toBeUndefined(); expect(lips()).toBeUndefined();
});
