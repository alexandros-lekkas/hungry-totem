import { expect, it, vi } from 'vitest';
import { IN_BOAT } from '../src/sim/game';
import { BOAT } from '../src/sim/island';
import { Box, madeUpPage } from './page';
import { started } from './play';

madeUpPage();
vi.stubGlobal('document', { ...document, createElement: () => Object.assign(new Box(), { remove() {} }) });
const { Hud } = await import('../src/hud');
const { firstPart } = await import('../src/hud-ways');

function walk(nights = 0) {
  localStorage.setItem('nights', String(nights));
  localStorage.setItem('learned', '["move","map","run"]');
  localStorage.setItem('met', '["survivor"]');
  const { world, parts } = started(3);
  const p = world.players[1];
  Object.assign(p, { x: BOAT.x + 60, z: BOAT.z });
  Object.assign(world.players[0], BOAT);
  parts.forEach((i, j) => Object.assign(i, { x: p.x + 18 + j * 6, z: p.z, stuck: 0 }));
  const hud = new Hud();
  hud.begin(p, 'clown');
  hud.see = () => ({ x: 600, y: 300, behind: false });
  let time = 1;
  const labels = () => {
    hud.update(world, p.id, time++, 0.1, false, true);
    const { marks } = hud as unknown as { marks: Map<string, Box> };
    return [...marks.values()].map((m) => m.lastElementChild.textContent);
  };
  for (let i = 0; i < 10; i++) labels();
  return { world, p, parts, labels, hud };
}

it('points to one boat part, then to the boat without teaching Throw', () => {
  const { parts, p, labels, hud } = walk();
  expect(labels()).toEqual(['Boat part']);
  p.carry = parts[0].id;
  parts[0].holder = p.id;
  expect(labels()).toEqual(['Fit part']);
  expect(hud.teaches).not.toBe('throw');
  p.carry = -1;
  parts.forEach((i) => i.holder = IN_BOAT);
  parts[1].holder = 2;
  expect(labels()).toEqual(['To boat']);
  parts[1].holder = IN_BOAT;
  expect(labels()).toEqual(['Start']);
});

it('leaves the search alone after one match and when hiding', () => {
  expect(walk(1).labels()).not.toContain('Boat part');
  const { p, labels } = walk();
  p.hiding = 0;
  expect(labels()).not.toContain('Boat part');
});

it('keeps one bearing until a better part is close, and never tracks a carrier', () => {
  const { world, p, parts: [one, two, last] } = walk();
  expect(firstPart(world, p)).toBe(one);
  expect(firstPart(world, p, two.id)).toBe(two);
  two.holder = 2;
  expect(firstPart(world, p, two.id)).toBe(one);
  one.lost = 3;
  expect(firstPart(world, p)).toBe(last);
  last.hot = 1;
  expect(firstPart(world, p)).toBeUndefined();
  last.hot = 0;
  world.killerLook = 'junkman';
  expect(firstPart(world, p)).toBeUndefined();
});

it('waits for the boat sign to clear before teaching the first meal', async () => {
  const { labels, hud } = walk();
  const { knows } = await import('../src/known');
  for (let i = 0; i < 30; i++) expect(labels()).toContain('Boat part');
  expect(knows('totem-hunger')).toBe(false);
  hud.see = undefined;
  for (let i = 0; i < 3; i++) labels();
  expect(knows('totem-hunger')).toBe(false);
  for (let i = 0; i < 8 && !knows('totem-hunger'); i++) labels();
  expect(hud.spoken?.about).toBe('totem');
  expect(knows('totem-hunger')).toBe(true);
});
