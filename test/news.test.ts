/** The words behind "New" in the menu: whoever releases writes them, so the format is checked here. */
import { describe, expect, it } from 'vitest';
import { NEWS } from '../src/news';

describe('what is new', () => {
  it.each(NEWS.map((n) => [n.day, n] as const))('%s is a day with one to six short lines', (day, { lines }) => {
    expect(day).toMatch(/^\d{4}-\d\d-\d\d$/);
    expect(new Date(`${day}T00:00:00Z`).toISOString().slice(0, 10)).toBe(day);
    expect(lines.length).toBeGreaterThan(0);
    expect(lines.length).toBeLessThanOrEqual(6);
    for (const [, line] of lines) {
      expect(line.trim()).toBe(line);
      expect(line.length, line).toBeGreaterThan(0);
      expect(line.length, line).toBeLessThanOrEqual(56);
    }
  });
  it('has a picture of the right size and weight for every line, and none too many', async () => {
    // Only the tests run in Node; the types here are the browser's.
    const node = 'node:fs';
    const { readFileSync, readdirSync } = await import(/* @vite-ignore */ node);
    const wanted = NEWS.flatMap((n) => n.lines.map(([picture]) => `${picture}.webp`));
    expect(readdirSync('public/news').sort()).toEqual([...new Set(wanted)].sort());
    for (const name of wanted) {
      const file = readFileSync(`public/news/${name}`);
      expect(file.length, name).toBeLessThan(45_000);
      expect(file.toString('latin1', 12, 16), `${name}: made with convert, see news.ts`).toBe('VP8 ');
      expect([file.readUInt16LE(26) & 0x3fff, file.readUInt16LE(28) & 0x3fff], name).toEqual([960, 540]);
    }
  });
  it('starts with the newest day, each once', () => {
    const days = NEWS.map((n) => n.day);
    expect(days.length).toBeGreaterThan(0);
    expect(days).toEqual([...new Set(days)].sort().reverse());
  });
});
