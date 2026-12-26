/** Who you are, what you want and what you can do: said to everybody, and nothing about anybody else. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { actAt } from '../src/acts';
import { DEEDS } from '../src/settings';
import { CARD } from '../src/story';
import { CAN, canRow, firstTime, met, titleOf, whoIs, type Who } from '../src/who';

const ALL = Object.keys(CARD) as Who[];
afterEach(() => vi.unstubAllGlobals());

describe('the card', () => {
  it('has a name, one short line and at most four things for each', () => {
    for (const who of ALL) {
      expect(titleOf(who), who).not.toBe('Killer');
      expect(CARD[who].length, who).toBeLessThan(45);
      expect(CAN[who].length, who).toBeGreaterThan(1);
      expect(CAN[who].length, who).toBeLessThan(5);
      for (const { picture, badge, word, key } of CAN[who]) {
        // One of four: "part" alone was misread, and it still stands on one line on the narrowest phone.
        expect(word.split(' ').length, word).toBeLessThan(word === 'Turn into a part' ? 5 : 4);
        for (const name of [picture, badge]) if (name) expect(actAt(name), name).toBeGreaterThanOrEqual(0);
        if (key) expect(DEEDS).toContain(key);
      }
    }
    expect([titleOf(whoIs('killer', '')), titleOf(whoIs('killer', 'clown')), titleOf(whoIs('traitor', 'clown'))]).toEqual(['Killer', 'The Clown', 'Traitor']);
  });

  it('never tells a survivor or the traitor which killer it is, and is as long for both', () => {
    for (const who of ['survivor', 'traitor'] as const) {
      expect(new Set(['fisherman', 'clown', 'hermit', 'junkman'].map((look) => whoIs(who, look)))).toEqual(new Set([who]));
      expect(`${CARD[who]} ${canRow(who, false)}`).not.toMatch(/clown|fisherman|hermit/i);
    }
    expect(CAN.survivor.length).toBe(CAN.traitor.length);
  });

  it('shows no keys on a phone', () => {
    for (const who of ALL) {
      expect(canRow(who, false)).toContain('<kbd>');
      expect(canRow(who, true)).not.toContain('<kbd>');
    }
  });

  it('knows whom this browser has played, one by one, whatever is stored', () => {
    const kept = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) });
    expect(firstTime('clown')).toBe(true);
    met('clown');
    met('clown');
    expect([firstTime('clown'), firstTime('hermit')]).toEqual([false, true]);
    for (const broken of ['{', '7', 'null', '{"a":1}']) {
      kept.set('met', broken);
      expect(firstTime('clown'), broken).toBe(true);
    }
  });
});
