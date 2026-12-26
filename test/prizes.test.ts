/** Every big place has something of its own on a stand, that one can get at and that is in nobody's way. */
import { beforeAll, expect, it } from 'vitest';
import { Found } from '../src/found';
import { Bots } from '../src/sim/bots';
import { Game, REVEAL_TIME, type ItemKind } from '../src/sim/game';
import { GADGETS } from '../src/sim/gadgets';
import { SPOTS, buildIsland, dist, sizeFor } from '../src/sim/island';
import { physicsReady } from '../src/sim/physics';
import { FIXED, SPARED, STANDS, stocked, wanted } from '../src/sim/prizes';
import { useOf } from '../src/sim/uses';
import { people } from './play';

beforeAll(() => physicsReady);
const kinds = Object.keys(GADGETS);
const islands = [3, 7, 12, 21];

it('each prize that is in the game has its stand, near where the place wants it, and the same one every time', () => {
  for (const map of islands) {
    buildIsland(map, sizeFor(5));
    expect(STANDS.length).toBe(wanted());
    for (const s of STANDS) expect(SPOTS.some((o) => o.kind === s.place && o.prize && dist(o.prize, s) < 3.5)).toBe(true);
    const first = JSON.stringify(STANDS);
    buildIsland(map + 1, sizeFor(5));
    buildIsland(map, sizeFor(5));
    expect(JSON.stringify(STANDS)).toBe(first);
  }
});

it.runIf(kinds.length)('it lies there at the start and stays there until somebody takes it', () => {
  let looked = 0;
  const told = new Set<string>();
  for (const map of islands) {
    const game = new Game(people(5), 3, map);
    for (let i = 0; i < 40; i++) game.step();
    for (const s of STANDS) expect(stocked(game.world, s), `${map} ${s.place} ${s.kind}`).toBe(true);
    for (const i of game.world.items) if (!Object.hasOwn(GADGETS, i.kind) && i.holder === -1) for (const s of STANDS) expect(dist(i, s) > 0.7 || Math.abs(i.y - s.y) > 1.5, `${map} ${i.kind} against the stand in ${s.place}`).toBe(true);
    const s = STANDS.find((o) => !FIXED.includes(o.kind));
    if (!s) continue;
    looked++;
    const p = game.world.players.find((q) => q.role !== 'killer')!;
    const found = new Found();
    game.world.phase = 'play';
    for (const q of game.world.players) Object.assign(q, { x: s.x + 60, z: s.z });
    found.update(game.world, p);
    expect(found.signs().filter((o) => o.place === s.place && !o.maybe)).toEqual([]);
    // Standing before it is finding it.
    Object.assign(p, { x: s.x + 0.8, z: s.z, y: s.y - 0.5 });
    // Its line comes once in a life, not once an island.
    expect(found.update(game.world, p)).toBe(told.has(s.kind) ? undefined : s.kind);
    told.add(s.kind);
    found.told(s.kind);
    expect(found.update(game.world, p)).toBeUndefined();
    expect(found.signs()).toContainEqual({ place: s.place, kind: s.kind, gone: false, maybe: false });
    for (const i of game.world.items) if (i.kind === (s.kind as string)) game.gadgets.take(p, i);
    found.update(game.world, p);
    expect(found.signs()).toContainEqual({ place: s.place, kind: s.kind, gone: true, maybe: false });
  }
  expect(looked).toBeGreaterThan(0);
});

it('he does not learn what the others have found', () => {
  const game = new Game(people(5), 3, 7);
  const k = game.world.players.find((q) => q.role === 'killer')!;
  game.world.phase = 'play';
  for (const q of game.world.players) Object.assign(q, { x: 500, z: 500 });
  const s = STANDS[0];
  if (s) Object.assign(game.world.players.find((q) => q !== k)!, { x: s.x + 0.8, z: s.z, y: s.y - 0.5 });
  const found = new Found();
  expect(found.update(game.world, k)).toBeUndefined();
  expect(found.signs().filter((o) => !o.maybe)).toEqual([]);
});

it('what you know from other nights stands on the map from the start, and says nothing of tonight', () => {
  const game = new Game(people(5), 3, 7);
  game.world.phase = 'play';
  const p = game.world.players.find((q) => q.role !== 'killer')!;
  for (const q of game.world.players) Object.assign(q, { x: 500, z: 500 });
  const s = STANDS.find((o) => !FIXED.includes(o.kind))!;
  const found = new Found();
  found.told(s.kind);
  found.update(game.world, p);
  expect(found.signs()).toContainEqual({ place: s.place, kind: s.kind, gone: false, maybe: true });
});

it('computers leave the stands alone for three minutes while a friend plays for real, and only then', () => {
  // Both see it lie there; the time is what decides, and who else is on the island.
  const takes = (real: boolean, from: number, killer = false): boolean => {
    const game = new Game(people(5).map((q, i) => ({ ...q, bot: !(real && i === 0) })), 3, 7);
    const { world: w } = game;
    const s = STANDS.find((o) => useOf(o.kind as ItemKind)?.bot)!;
    expect(s, 'a prize computers can use').toBeDefined();
    w.phase = 'play';
    w.time = from;
    w.killerWait = 600;
    const crew = w.players.filter((q) => q.role !== 'killer');
    if (real) {
      // Whoever is real is the friend, or he.
      w.players.forEach((q) => { q.bot = true; });
      (killer ? w.players.find((q) => q.role === 'killer')! : crew[1]).bot = false;
    }
    const p = crew[0];
    Object.assign(p, { x: s.x + 1.6, z: s.z, y: s.y - 0.5 });
    // Nothing else to do here.
    for (const i of w.items) if (i.kind !== (s.kind as string)) i.holder = -3;
    const bots = new Bots(game, 5);
    for (let t = 0; t < 60 * 12; t++) {
      game.drive(p, bots.think(p));
      game.step();
      game.events.length = 0;
      if (p.gadget >= 0) return true;
    }
    return false;
  };
  expect(takes(true, REVEAL_TIME + 20), 'early, a friend is here').toBe(false);
  expect(takes(true, REVEAL_TIME + SPARED + 1), 'after three minutes').toBe(true);
  expect(takes(false, REVEAL_TIME + 20), 'only computers').toBe(true);
  expect(takes(true, REVEAL_TIME + 20, true), 'only he is real').toBe(true);
});
