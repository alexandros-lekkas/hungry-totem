/** Whoever sails is gone, the traitor too: the cards and the words over the end say the same. */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Track, moments } from '../src/reel/moments';
import type { Tape } from '../src/reel/tape';
import { candidates } from '../src/show/awards';
import { factOf } from '../src/show/titles';
import { TICK, type World } from '../src/sim/game';
import { physicsReady } from '../src/sim/physics';
import { meadow, moveTo, started } from './play';

beforeAll(() => physicsReady);
afterAll(() => void vi.unstubAllGlobals());

// The killer, the traitor and three survivors.
const [K, T, A, B, C] = [0, 1, 2, 3, 4];

/** A quiet match, and then the boat leaves with these. */
function ended(sailed: number[]) {
  const { world } = started(5);
  const at = meadow();
  world.players.forEach((p, i) => { p.role = i === K ? 'killer' : i === T ? 'traitor' : 'survivor'; moveTo(p, at.x + i * 2, at.z); });
  const shots: { time: number; world: World; events: never[] }[] = [];
  for (let i = 0; i < 400; i++) {
    world.time += TICK * 3;
    if (i === 381) {
      Object.assign(world, { phase: 'over', engine: 1 });
      for (const n of sailed) world.players[n].status = 'escaped';
    }
    shots.push({ time: world.time, world: structuredClone({ ...world, props: [] }), events: [] });
  }
  return { world, shots };
}

async function cards(sailed: number[]): Promise<string[]> {
  const track = await Track.from({ read: () => ended(sailed).shots } as unknown as Tape);
  return (await candidates(track, moments(track))).filter((c) => ['fullhouse', 'waved', 'solo'].includes(c.title)).map((c) => `${c.who} ${c.title}: ${factOf(c, () => '')}`).sort();
}

describe('the cards', () => {
  it('nobody left only when nobody sailed', async () => expect(await cards([])).toEqual(['0 fullhouse: Nobody left']));
  it('the traitor alone', async () => expect(await cards([T])).toEqual(['0 waved: One got away']));
  it('one survivor alone', async () => expect(await cards([A])).toEqual(['0 waved: One got away', '2 solo: The only one who got away']));
  it('one survivor and the traitor: nobody left alone', async () => expect(await cards([T, A])).toEqual(['0 waved: 2 got away']));
  it('all of them', async () => expect(await cards([T, A, B, C])).toEqual(['0 waved: 4 got away']));
});

describe('the words over the end', () => {
  const title = { textContent: '' };
  beforeAll(() => {
    const dumb = (own: object = {}): any => new Proxy(Object.assign(() => undefined, own), {
      get: (t: any, k) => (k in t ? t[k] : k === 'then' ? undefined : k === Symbol.toPrimitive ? () => 0 : (t[k] = dumb())),
      apply: () => dumb(),
    });
    const box = dumb({ querySelector: () => title, dataset: {}, replaceChildren() {} });
    vi.stubGlobal('document', { getElementById: () => box, createElement: () => dumb(), querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, body: dumb() });
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {} }));
    vi.stubGlobal('localStorage', { getItem: () => null, setItem() {}, removeItem() {} });
    vi.stubGlobal('location', { search: '', href: 'http://none/', origin: 'http://none' });
    vi.stubGlobal('addEventListener', () => undefined);
  });
  it.each([
    [[], 'You got them all', 'Nobody got away', 'You are stuck here'],
    [[T], 'Only one got away', 'Only you got away', 'You are stuck here'],
    [[A], 'Only one got away', 'Only one got away', 'You got away'],
    [[T, A], 'Only two got away', 'Only two got away', 'You got away'],
    [[A, B, C], 'They got away', 'They got away', 'You got away'],
  ])('sailed: %j', async (sailed, killer, traitor, survivor) => {
    const { showResults } = await import('../src/screens');
    const { world } = ended(sailed);
    for (const n of [B, C]) if (!sailed.includes(n)) world.players[n].status = 'ghost';
    if (!sailed.includes(A)) world.players[A].status = 'ghost';
    world.players[T].paid = true;
    const says = [K, T, A].map((me) => { showResults(world, me, []); return title.textContent; });
    expect(says).toEqual([killer, traitor, survivor]);
  });
});
