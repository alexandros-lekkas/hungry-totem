/** The first minute between friends: heard without a gap until the match begins, and then further off step by step. */
import { describe, expect, it } from 'vitest';
import { FAR, SETTLE, hears, placed, sends, settled, shouldSend, sinking } from '../src/voice';

type Status = 'up' | 'down' | 'ghost' | 'escaped';
const at = (x: number, status: Status = 'up') => ({ x, y: 0, z: 0, status });
const far = [at(0), at(200)];

describe('until the match begins', () => {
  it.each([['the lesson', { phase: 'play' as const, lesson: {}, players: far }], ['the role picture', { phase: 'reveal' as const, players: far }]])('%s: everybody is heard, however far away', (_, w) => {
    expect(hears(0, 1, w)).toBe('plain');
    expect(shouldSend(0, 1, w)).toBe(true);
  });
  it('still nothing goes from the dead to the living', () => {
    for (const status of ['ghost', 'escaped'] as const) for (const w of [{ phase: 'play' as const, lesson: {} }, { phase: 'reveal' as const }, { phase: 'play' as const }]) {
      const world = { ...w, players: [at(0), at(2, status)] };
      expect(hears(0, 1, world)).toBe('no');
      expect(shouldSend(0, 1, world, true, true)).toBe(false);
    }
  });
  it('never asks who anybody is', () => {
    const says = { on: true, muted: false };
    for (const role of ['survivor', 'traitor', 'killer']) for (const wide of [true, false]) {
      const players = [{ ...at(0), role: 'survivor' }, { ...at(60), role }];
      expect(sends({ ...says, mic: true, seat: 1 }, { says, known: true, seat: 0 }, { phase: 'play', players }, false, wide)).toBe(wide);
    }
  });
});

describe('when it has begun', () => {
  const ear = { ...at(0), z: 0, aim: 0 };
  it('sinks from full to where they stand, without a step', () => {
    const there = placed(ear, at(60));
    let last = sinking(there, settled(0)).gain;
    expect(last).toBeCloseTo(0.9);
    for (let s = 0; s <= SETTLE; s += 0.05) {
      const { gain } = sinking(there, settled(s));
      expect(gain).toBeLessThanOrEqual(last + 1e-9);
      expect(last - gain).toBeLessThan(0.02);
      last = gain;
    }
    expect(sinking(there, settled(SETTLE)).gain).toBe(0);
  });
  it('says which way they went while they can still be heard', () => {
    const there = placed(ear, at(FAR * 2));
    const { gain, pan } = sinking(there, settled(SETTLE * 0.4));
    expect(gain).toBeGreaterThan(0.5);
    expect(pan).toBeCloseTo(there.pan);
  });
  it('is exactly the usual distance afterwards', () => {
    for (const d of [1, 8, 20]) {
      const [a, b] = [placed(ear, at(d), 0.4), sinking(placed(ear, at(d), 0.4), settled(99))];
      for (const k of ['gain', 'pan', 'tune'] as const) expect(b[k]).toBeCloseTo(a[k]);
    }
  });
});
