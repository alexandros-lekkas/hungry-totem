/** The ways out: one sign for each, from the first second until it is gone. */
import { expect, it } from 'vitest';
import { Game } from '../src/sim/game';
import { PIER, dist } from '../src/sim/island';
import { basketAt } from '../src/sim/balloon';
import { waysOut } from '../src/waysout';

const node = 'node:fs';
const { readFileSync } = await import(/* @vite-ignore */ node);

const seats = (n: number) => Array.from({ length: n }, (_, i) => ({ name: `P${i}`, bot: true, look: i }));
const names = (w: Parameters<typeof waysOut>[0]) => waysOut(w).map((o) => o.sign);

it('is only the boat on a plain night, and in a small room', () => {
  expect(names(new Game(seats(5), 5, 3).world)).toEqual(['boat']);
  expect(names(new Game(seats(4), 5, 3, undefined, undefined, 'balloon').world)).toEqual(['boat']);
});

it('is the radio, then the balloon where it is, then the boat alone again', () => {
  const { world } = new Game(seats(5), 5, 3, undefined, undefined, 'balloon');
  const out = world.out!;
  expect(names(world)).toEqual(['boat', 'radio']);
  expect(dist(waysOut(world)[0].at, PIER)).toBe(0);
  out.comes = world.time + 20;
  expect(names(world)).toEqual(['boat', 'balloon']);
  expect(dist(waysOut(world)[1].at, basketAt(out, world.time))).toBeLessThan(0.01);
  out.left = 1;
  expect(names(world)).toEqual(['boat']);
});

it('shows both rows together outside the map, and never to the killer', () => {
  expect(readFileSync('src/tonight.css', 'utf8')).toMatch(/#hud:not\(\.mapped, \[data-night\], \[data-role=killer\]\) #air:not\(:empty\)/);
});

it('gives way to friends and hearts on a phone, and does not pop up for the killer', () => {
  expect(readFileSync('src/tonight.css', 'utf8')).toContain('.fingers #hud:not(.mapped, .opening):has(#crew:not(.quiet), #hearts:not(.well, [hidden])) #air:not(:empty) { display: none; }');
  expect(readFileSync('src/hud.ts', 'utf8')).toContain("&& out && p.role !== 'killer') this.goalUntil");
});
