/** Names are ones people can see, and nothing found in a store stops the game. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { claimKey, isHost, keptMatch, lastRoom } from '../src/net/keep';
import { nth, plain, safe } from '../src/safe';

const BAD = `x"><img src=x onerror=alert(1)>`;

describe('words from somewhere else', () => {
  it('stay words inside markup and attributes', () => {
    expect(safe(`<a href='x' title="y">&\``)).toBe('&#60;a href=&#39;x&#39; title=&#34;y&#34;&#62;&#38;&#96;');
    expect(safe(undefined)).toBe('');
    expect(safe(5)).toBe('5');
  });

  it('are names one can see', () => {
    // Right-to-left marks, zero-width, soft hyphen, fillers, an empty braille sign, control characters.
    for (const c of ['\u202E', '\u2066', '\u200B', '\u200D', '\u00AD', '\u115F', '\u3164', '\uFFA0', '\u034F', '\u2800', '\u0000', '\u0007', '\uFEFF', '\u{E0041}', '\uFE0F']) expect(plain(`An${c}n`, 14), c.codePointAt(0)!.toString(16)).toBe('Ann');
    expect(plain('\u3164\u2800', 14)).toBe('');
    expect(plain('\uFF21nn', 14)).toBe('Ann');
    expect(plain(`a${'\u0301'.repeat(40)}`, 14).length).toBeLessThan(4);
    expect(plain('x'.repeat(1e6), 14)).toBe('x'.repeat(14));
    expect(plain('1234567890123\u{1F41F}', 14)).toBe('1234567890123');
    expect(plain(BAD, 200)).not.toMatch(/[<>]/);
    for (const v of [null, 5, {}, ['<b>']]) expect(plain(v, 14)).toBe('');
  });

  it('and names people have stay as they are', () => {
    for (const name of ['Zoë', 'Αλέξης', 'محمد', '王小明', "O'Neil", 'नमस्ते', '\u{1F41F} Bob', '\u2764\uFE0F']) expect(plain(name, 14)).toBe(name.normalize('NFKC'));
  });

  it('count as one of so many', () => {
    expect([3, 11, -1, 2.7, '5', 'x', NaN, Infinity, null, [], {}, BAD].map((v) => nth(v, 8))).toEqual([3, 3, 7, 2, 5, 0, 0, 0, 0, 0, 0, 0]);
  });
});

describe('a store with rubbish in it', () => {
  const RUBBISH = ['null', '5', '"x"', '[]', '[null]', '{}', '{', '', 'true', '1e999', '{"at":9e15,"what":5}', '{"at":9e15,"what":"x"}', '{"at":9e15,"what":{"length":3}}', '{"at":9e15,"what":[5,null,"<b>"]}'];
  let stuff = '';
  beforeEach(() => {
    const shelf = { getItem: () => stuff, setItem: () => undefined, removeItem: () => undefined };
    vi.stubGlobal('localStorage', shelf);
    vi.stubGlobal('sessionStorage', shelf);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('lets everybody into a room', async () => {
    for (stuff of RUBBISH) {
      const key = await claimKey('ABCDE');
      expect(key, stuff).toMatch(/^[A-Z]{16}$/);
      expect(['string', 'undefined'], stuff).toContain(typeof keptMatch('ABCDE', key));
      expect(lastRoom() ?? 'ABCDE', stuff).toMatch(/^[A-Z]{5}$/);
      expect(typeof isHost('ABCDE', key)).toBe('boolean');
    }
  });

  it('only means the signs show again', async () => {
    for (stuff of RUBBISH) {
      vi.resetModules();
      const { knows, did } = await import('../src/known');
      expect(knows('take'), stuff).toBe(false);
      did('take');
      did('take');
      expect(knows('take'), stuff).toBe(true);
      expect(knows('constructor')).toBe(false);
    }
  });
});
