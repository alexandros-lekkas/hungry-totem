/** The totem's offer says which keys answer it. Whoever moved those keys must not be told the old ones: there is no way back from F. */
import { afterEach, expect, it } from 'vitest';
import './measure';
import { Deal } from '../src/sim/weight';
import type { World } from '../src/sim/game';

/** Just enough of a page: a box with three children, and the overlay it hangs in. */
const part = () => ({ hidden: true, innerHTML: '', dataset: {}, style: { setProperty() {} }, classList: { toggle() {} }, addEventListener() {}, append() {} });
const box = { ...part(), children: [part(), part(), part()] };
Object.assign(document, { createElement: () => box, getElementById: part });
const { Bargain } = await import('../src/render/weight');
const { moveKey, reset } = await import('../src/settings');
afterEach(() => reset());

const caps = (deal: number, touch = false) => {
  const p = { id: 0, role: 'survivor', status: 'up', deal, dealTime: 5, mark: 0, look: 0, x: 0, y: 0, z: 0 };
  new Bargain(touch, () => undefined).update({ phase: 'play', items: [], killerLook: 'clown', players: [p, { ...p, id: 1, deal: Deal.none, x: 3 }] } as unknown as World, 0);
  return [...box.children[1].innerHTML.matchAll(/<kbd>(.*?)<\/kbd>/g)].map((m) => m[1]);
};

it('names the keys that answer, also after they were moved', () => {
  expect(caps(Deal.asked)).toEqual(['F', 'E']);
  moveKey('KeyF', 'KeyR');
  moveKey('KeyE', 'KeyF');
  for (const deal of [Deal.asked, Deal.left]) expect(caps(deal)).toEqual(['R', 'F']);
  expect(caps(Deal.asked, true)).toEqual([]);
});
