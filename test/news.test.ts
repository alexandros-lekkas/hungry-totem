/** The sheet behind "New" in the menu: whoever releases writes it, so the format is checked here. */
import { describe, expect, it } from 'vitest';
import { NEWS, REPOSITORY, changes, release } from '../src/news';

describe('what is new', () => {
  it.each(NEWS.map((n) => [n.name, n] as const))('%s: a day, three to seven short points, one to three pictures and a link', (name, news) => {
    expect(name, 'a version').toMatch(/^\d+\.\d+(\.\d+)?$/);
    expect(release(news)).toBe(`https://github.com/alexandros-lekkas/hungry-totem/releases/tag/v${name}`);
    expect(new Date(`${news.day}T00:00:00Z`).toISOString().slice(0, 10)).toBe(news.day);
    expect(news.points.length).toBeGreaterThanOrEqual(3);
    expect(news.points.length).toBeLessThanOrEqual(7);
    for (const line of news.points) {
      expect(line.trim()).toBe(line);
      expect(line, 'a whole sentence').toMatch(/^[“A-Z].*[.?!]$/);
      expect(line.length, line).toBeLessThanOrEqual(84);
    }
    expect(news.pictures.length).toBeGreaterThanOrEqual(1);
    expect(news.pictures.length).toBeLessThanOrEqual(3);
    expect(changes(news)).toMatch(/^https:\/\/github\.com\/alexandros-lekkas\/hungry-totem\/compare\/[0-9a-f]{8,40}\.\.\.[0-9a-f]{8,40}$/);
    expect(news.from).not.toBe(news.to);
  });
  it('links to the repository', () => expect(REPOSITORY).toBe('https://github.com/alexandros-lekkas/hungry-totem'));
  it('leaves no change out: every update begins where the one before ended', () => {
    for (let i = 1; i < NEWS.length; i++) expect(NEWS[i - 1].from, NEWS[i - 1].name).toBe(NEWS[i].to);
  });
  it('starts with the newest, and every version is higher than the one before it', () => {
    const days = NEWS.map((n) => n.day);
    expect(days.length).toBeGreaterThan(0);
    expect(days).toEqual([...days].sort().reverse());
    const worth = (name: string) => name.split('.').reduce((sum, part, i) => sum + Number(part) / 1000 ** i, 0);
    for (let i = 1; i < NEWS.length; i++) expect(worth(NEWS[i - 1].name), NEWS[i - 1].name).toBeGreaterThan(worth(NEWS[i].name));
  });
  it('has every picture once, of the right size and weight, and none too many', async () => {
    // Only the tests run in Node; the types here are the browser's.
    const node = 'node:fs';
    const { readFileSync, readdirSync } = await import(/* @vite-ignore */ node);
    const wanted = NEWS.flatMap((n) => n.pictures.map((picture) => `${picture}.webp`));
    expect(readdirSync('public/news').sort()).toEqual(wanted.sort());
    for (const name of wanted) {
      const file = readFileSync(`public/news/${name}`);
      expect(file.length, name).toBeLessThan(80_000);
      expect(file.toString('latin1', 12, 16), `${name}: made with tools/newspic.py, see news.ts`).toBe('VP8 ');
      expect([file.readUInt16LE(26) & 0x3fff, file.readUInt16LE(28) & 0x3fff], name).toEqual([960, 540]);
    }
  });
});
