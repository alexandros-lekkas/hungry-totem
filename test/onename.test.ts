/** Two names never lie on one another: friends in a row on the pier. */
import { expect, it } from 'vitest';
import { oneName, type NameBox } from '../src/render/onename';

const at = (id: number, x: number, y: number, far: number): NameBox => ({ id, x, y, w: 80, h: 12, far });

it('of names on one spot only the nearest stays', () => {
  const row = [at(1, 640, 300, 9), at(2, 645, 304, 5), at(3, 640, 298, 7)];
  const gone = new Set<number>();
  oneName(row, gone);
  expect([...gone].sort()).toEqual([1, 3]);
});

it('names beside or above each other all stay', () => {
  const gone = new Set<number>();
  oneName([at(1, 400, 300, 5), at(2, 580, 300, 6), at(3, 400, 330, 7)], gone);
  expect(gone.size).toBe(0);
});

it('does not flicker while people sway, and comes back once there is room', () => {
  const gone = new Set<number>();
  oneName([at(1, 640, 300, 5), at(2, 640, 304, 7)], gone);
  let turns = 0;
  for (let i = 0; i < 60; i++) {
    const was = gone.has(2);
    // Round the very edge at which it had to go.
    oneName([at(1, 640, 300, 5), at(2, 640, 316 + Math.sin(i) * 2, 7)], gone);
    turns += +(was !== gone.has(2));
  }
  expect(turns).toBe(0);
  oneName([at(1, 640, 300, 5), at(2, 640, 335, 7)], gone);
  expect(gone.size).toBe(0);
  // Who has no name on screen any more is forgotten.
  gone.add(4);
  oneName([], gone);
  expect(gone.size).toBe(0);
});
