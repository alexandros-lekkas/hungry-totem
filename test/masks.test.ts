/** The masks: a riddle for somebody who sees and somebody who acts, with new ones on every island. */
import { beforeEach, expect, it, vi } from 'vitest';
import { cleanInfo, isIsland, packInfo, type Info } from '../src/net/wire';
import { Game } from '../src/sim/game';
import { LOCKED, LOCKS, buildIsland, hardOf, houseOf, lockOf, maskedOf, sizeFor, withLock, withMasks } from '../src/sim/island';
import { KINDS_OF, masksOf } from '../src/sim/masks';
import { physicsReady } from '../src/sim/physics';
import { planOf, type Vault } from '../src/sim/vaults';
import { people } from './play';

beforeEach(() => vi.resetModules());

it('one word leaves two of them, any second word one', () => {
  const seen = new Set<string>();
  for (let map = 0; map < 400; map++) {
    const masks = masksOf(withMasks(map));
    expect(masks).toHaveLength(6);
    for (let part = 0; part < 4; part++) for (const m of masks) {
      expect(m[part]).toBeGreaterThanOrEqual(0);
      expect(m[part]).toBeLessThan(KINDS_OF);
      expect(masks.filter((o) => o[part] === m[part])).toHaveLength(2);
    }
    for (const a of masks) for (const b of masks) if (a !== b) expect(a.filter((x, i) => x === b[i]).length).toBeLessThan(2);
    seen.add(JSON.stringify(masks));
  }
  expect(seen.size).toBe(400);
});

it('is the island, house and answer of the slides, and a guest believes it', async () => {
  await physicsReady;
  const [places, masks] = [withLock(7, 'slides'), withMasks(7)];
  expect([lockOf(masks), maskedOf(masks), maskedOf(places), hardOf(masks), masks % LOCKED, isIsland(masks, sizeFor(5))]).toEqual(['slides', true, false, false, 7, true]);
  expect([6, 9].map((n) => maskedOf(n * LOCKED + 222))).toEqual([false, false]);
  expect([planOf(masks), houseOf(masks)]).toEqual([planOf(places), houseOf(places)]);
  expect([withLock(masks, 'slides'), withMasks(places)]).toEqual([places, masks]);
  buildIsland(places, sizeFor(5));
  const was = JSON.stringify(LOCKS);
  buildIsland(masks, sizeFor(5));
  expect(JSON.stringify(LOCKS)).toBe(was);
  const { world } = new Game(people(4), 3, masks);
  expect(cleanInfo(JSON.parse(JSON.stringify(packInfo(world))) as Info)).toBeDefined();
});

it('takes turns with the places, which come back harder only to who has seen them', async () => {
  for (const first of [withLock(1, 'slides'), withMasks(1)]) {
    vi.resetModules();
    const { begun, nextIsland } = await import('../src/nights');
    const play = (map: number) => begun({ map, vaults: [planOf(map) as unknown as Vault] });
    let map = first;
    const saw: string[] = [];
    for (let i = 0; i < 5; i++) {
      saw.push(maskedOf(map) ? 'masks' : hardOf(map) ? 'hard' : 'places');
      // Handed out while this one is played, or after it: the same.
      const early = nextIsland(map, 'slides');
      play(map);
      map = nextIsland(undefined, 'slides');
      expect([maskedOf(early), hardOf(early)]).toEqual([maskedOf(map), hardOf(map)]);
    }
    expect(saw).toEqual(maskedOf(first) ? ['masks', 'places', 'masks', 'hard', 'masks'] : ['places', 'masks', 'hard', 'masks', 'hard']);
  }
});

// Nothing is painted here, so a pen that does nothing is enough.
const pen: any = new Proxy({}, { get: (_, k) => (k === 'canvas' ? { width: 1, height: 1 } : () => pen), set: () => true });

it('they look after whoever goes past, and shake their heads at a wrong push', async () => {
  const isle = await import('../src/sim/island');
  const { Slides } = await import('../src/render/slides');
  vi.stubGlobal('document', { createElement: () => ({ width: 1, height: 1, getContext: () => pen }) });
  const watch = (map: number, by: object, x: number, from = 10) => {
    isle.buildIsland(map, isle.sizeFor(5));
    const s = new Slides();
    const v = { answer: [1, 3, 5], got: 1, push: [1, 0], lit: 99, dead: 0, drums: [], off: [], ...by } as unknown as Vault;
    const turns: number[][] = [];
    for (let now = from; now < from + 1.5; now += 1 / 60) {
      s.update(v, { time: now } as never, 1 / 60, now, -1, { x, z: 0.5 });
      turns.push((s as any).plates.map((p: any) => p.mesh.rotation.y));
    }
    return turns;
  };
  const free = [0, 2, 3, 4, 5];
  for (const k of free) expect(watch(withMasks(7), {}, 4).at(-1)![k]).toBeGreaterThan(0.1);
  for (const k of free) expect(watch(withMasks(7), {}, -3).at(-1)![k]).toBeLessThan(-0.1);
  const no = watch(withMasks(7), { push: [2, 10], lit: 0, dead: 12 }, 0.7);
  for (const k of free) expect([Math.max(...no.map((t) => t[k])) > 0.08, Math.min(...no.map((t) => t[k])) < -0.08, Math.abs(no.at(-1)![k]) < 0.02]).toEqual([true, true, true]);
  // The one in reach has an edge, and shines no more than the others: it is not the answer.
  isle.buildIsland(withMasks(7), isle.sizeFor(5));
  const held = new Slides() as any;
  const lit = { answer: [1, 3, 5], got: 0, push: [0, -9], lit: 99, dead: 0, drums: [], off: [] } as unknown as Vault;
  for (let now = 1; now < 3; now += 1 / 60) held.update(lit, { time: now } as never, 1 / 60, now, 2);
  expect(held.edge.visible).toBe(true);
  expect(held.edge.position.x).toBeCloseTo(held.plates[2].mesh.position.x, 5);
  const face = (k: number) => [held.plates[k].look.color.r, held.plates[k].look.emissiveIntensity];
  for (const k of [0, 1, 3]) for (const i of [0, 1]) expect(face(2)[i]).toBeCloseTo(face(k)[i], 3);
  // The brass plates stay as they were.
  for (const t of watch(withLock(7, 'slides'), { push: [2, 10], lit: 0, dead: 12 }, 4)) expect(t.every((y) => y === 0)).toBe(true);
  vi.unstubAllGlobals();
});
