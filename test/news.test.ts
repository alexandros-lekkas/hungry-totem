/** The words behind "New" in the menu: whoever releases writes them, so the format is checked here. */
import { describe, expect, it } from 'vitest';
import { NEWS } from '../src/news';

describe('what is new', () => {
  it.each(NEWS.map((n) => [n.day, n] as const))('%s is a day with one to five short lines', (day, { lines }) => {
    expect(day).toMatch(/^\d{4}-\d\d-\d\d$/);
    expect(new Date(`${day}T00:00:00Z`).toISOString().slice(0, 10)).toBe(day);
    expect(lines.length).toBeGreaterThan(0);
    expect(lines.length).toBeLessThanOrEqual(5);
    for (const line of lines) {
      expect(line.trim()).toBe(line);
      expect(line.length, line).toBeGreaterThan(0);
      expect(line.length, line).toBeLessThanOrEqual(110);
    }
  });
  it('starts with the newest day, each once', () => {
    const days = NEWS.map((n) => n.day);
    expect(days.length).toBeGreaterThan(0);
    expect(days).toEqual([...new Set(days)].sort().reverse());
  });
});
