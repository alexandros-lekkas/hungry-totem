/** One thing has one picture everywhere: no screen may bring back a flat drawing of something that is on the sheet. */
import { expect, it } from 'vitest';
import { actAt } from '../src/acts';
import { icon } from '../src/hud-icons';
import hud from '../src/hud.ts?raw';
import manual from '../src/manual.ts?raw';
import hunter from '../src/render/hunter.ts?raw';
import tutorial from '../src/tutorial.ts?raw';

/** Tick and plus work like letters, on spots too small for a picture. The ball is loaded: that is not the musket. */
const OTHER = ['tick', 'plus', 'ball'];
const flat = (name: string) => actAt(name) >= 0 && !OTHER.includes(name) && !icon(name).startsWith('<img');

it.each(Object.entries({ hud, manual, hunter, tutorial }))('%s draws nothing flat that has a solid picture', (_, text) => {
  const named = [...text.matchAll(/\bicon\('([a-z ]+)'\)/g)].map((m) => m[1]);
  expect(named.length).toBeGreaterThan(0);
  expect(named.filter(flat)).toEqual([]);
});
