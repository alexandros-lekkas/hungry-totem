import { expect, it } from 'vitest';
import { CALM_MOOD } from '../src/audio/band';
import { Tunesmith } from '../src/audio/tune';
import { makeRng } from '../src/sim/exact';

// Until 23 December 2026 this threw an error in the middle of a picture, and the picture stood still.
it('goes on when a chase begins under a short tune', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const smith = new Tunesmith(makeRng(seed));
    const mood = { ...CALM_MOOD, place: 'match' as const, killer: 'fisherman' as const };
    for (let i = 0; i < seed % 9; i++) smith.next(mood);
    smith.sting('saved');
    expect(() => { for (let i = 0; i < 60; i++) smith.next({ ...mood, near: 0.3, hot: 0.6 }); }).not.toThrow();
  }
});
