/** The signs of the host's board: each has its own square on the sheet, and the sheet fits the list. */
import { expect, it } from 'vitest';
import { ACROSS, HOUSE, houseSign } from '../src/acts';
import house from '../src/house.ts?raw';

const node = 'node:fs';
const { readFileSync } = await import(/* @vite-ignore */ node);

it('finds each sign in its own square', () => {
  expect(new Set(HOUSE.map(houseSign)).size).toBe(HOUSE.length);
  expect(houseSign('dice')).toContain('0% 0%');
  expect(houseSign('bot')).toContain('100% 0%');
  expect(houseSign('head')).toContain('% 100%');
});

it('has a sheet of the size the list needs, and a small one', () => {
  const file = readFileSync('public/art/house-2.webp') as { length: number; readUIntLE(at: number, bytes: number): number };
  expect([file.readUIntLE(24, 3) + 1, file.readUIntLE(27, 3) + 1]).toEqual([ACROSS * 192, Math.ceil(HOUSE.length / ACROSS) * 192]);
  expect(file.length).toBeLessThan(80_000);
});

it('draws nothing flat on the board but the menu signs', () => {
  expect([...new Set([...house.matchAll(/\bicon\('([a-z]+)'\)/g)].map((m) => m[1]))].sort()).toEqual(['back', 'plus']);
});
