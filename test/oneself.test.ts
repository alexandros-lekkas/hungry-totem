/** What the last picture says of oneself begins with "You", and has to go on like that. */
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import type { World } from '../src/sim/game';
import { NUMBERS, drawNumbers } from '../src/show/numbers';
import { TITLES } from '../src/show/titles';

interface Made { textContent: string; children: Made[] }
beforeAll(() => void vi.stubGlobal('document', { createElement: () => { const it: any = { textContent: '', children: [], dataset: {}, append: (...more: Made[]) => void it.children.push(...more) }; return it; } }));
afterAll(() => void vi.unstubAllGlobals());

const text = (o: Made): string[] => [o.textContent, ...o.children.flatMap(text)].filter(Boolean);
/** The whole sentence, as it is on the screen. `me`: who looks. */
const said = (title: string, n: number, me: number) => {
  const world = { players: [{ name: 'Ann', role: 'survivor' }, { name: 'Ben', role: 'killer' }] } as unknown as World;
  return text(drawNumbers({ numbers: [[title, n], null] } as never, world, me, () => 'boat') as unknown as Made).join(' ');
};

it.each(Object.keys(NUMBERS))('%s, said of oneself', (title) => {
  expect(TITLES).toHaveProperty(title);
  for (const n of [1, 2, 340]) {
    const you = said(title, n, 0), ann = said(title, n, 1);
    expect(you).toMatch(/^You /);
    expect(ann).toMatch(/^Ann /);
    // Words that go with "Ann" but never with "You".
    expect(you).not.toMatch(/\b(was|is|has|does|goes|their|themselves)\b/);
    expect(ann).not.toMatch(/\b(were|are|have|your|you)\b/i);
  }
});

it('is a sentence for both', () => {
  expect([said('hooked', 2, 0), said('hooked', 2, 1)]).toEqual(['You were on his hook 2x', 'Ann was on his hook 2x']);
  expect([said('dizzy', 3, 0), said('dizzy', 3, 1)]).toEqual(['You were knocked over 3x', 'Ann was knocked over 3x']);
  expect([said('alone', 300, 0), said('alone', 300, 1)]).toEqual(['You 5 min on your own', 'Ann 5 min on their own']);
  expect(said('boxer', 1, 0)).toBe('You floored the killer 1x');
});
