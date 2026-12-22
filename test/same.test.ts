/** Every browser plays on the same island, in the same match. */
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { Bots } from '../src/sim/bots';
import { Game, TICK, idleInput } from '../src/sim/game';
import * as island from '../src/sim/island';
import { movePlayer, type Mover } from '../src/sim/move';
import { packFrame, packInfo, unpackFrame } from '../src/net/wire';
import { physicsReady } from '../src/sim/physics';
import { moveTo, people } from './play';

beforeAll(() => physicsReady);
afterEach(() => void vi.restoreAllMocks());

/** FNV-1a. */
const hash = (v: unknown) => {
  let h = 0x811c9dc5;
  for (const c of new TextEncoder().encode(JSON.stringify(v))) h = Math.imul(h ^ c, 0x01000193);
  return (h >>> 0).toString(16);
};
const { sizeFor, buildIsland } = island;

function islandHash(map: number, players: number): string {
  // If it still stood from the last time, nothing would be built.
  expect(island.MAP).not.toBe(map);
  buildIsland(map, sizeFor(players));
  const { PLACES, SOLIDS, DECOR, LOOSE, HIDING_SPOTS, ROADS, ROOFS, LAMPS, STREAMS, BRIDGES, PIER, BOAT, HELM, HEIGHTS, BLOCKED } = island;
  return hash([PLACES, SOLIDS, DECOR, LOOSE, HIDING_SPOTS, ROADS, ROOFS, LAMPS, STREAMS, BRIDGES, PIER, BOAT, HELM, [...HEIGHTS], [...BLOCKED]]);
}
/** Luck and clocks differ between browsers, and so does the last digit of a sine. */
function anotherBrowser(): void {
  const never = () => { throw new Error('luck or a clock'); };
  vi.spyOn(Math, 'random').mockImplementation(never);
  vi.spyOn(Date, 'now').mockImplementation(never);
  for (const name of ['sin', 'cos', 'tan', 'atan', 'atan2', 'exp', 'log', 'pow', 'hypot'] as const) {
    const real = Math[name] as (...v: number[]) => number;
    vi.spyOn(Math, name).mockImplementation((...v: number[]) => real(...v) * (1 + 4e-16));
  }
}

describe('the same number', () => {
  it('gives the same island in every browser, and another number another one', () => {
    const maps = [[3, 5], [2337547690, 2], [71, 8]];
    const here = maps.map(([map, n]) => islandHash(map, n));
    expect(new Set(here).size).toBe(maps.length);
    anotherBrowser();
    expect(maps.map(([map, n]) => islandHash(map, n))).toEqual(here);
  });

  it('gives the same match, down to the last coconut', () => {
    const play = (seed: number) => {
      const game = new Game(Array.from({ length: 5 }, (_, i) => ({ name: `B${i}`, bot: true, look: i })), seed, 7);
      const bots = new Bots(game, seed);
      Object.assign(game.world, { phase: 'play', killerWait: 0 });
      const events: unknown[] = [];
      for (let t = 0; t < 25 / TICK; t++) {
        for (const p of game.world.players) game.drive(p, bots.think(p));
        game.step();
        for (const e of game.events.splice(0)) events.push(e), bots.hear(e);
      }
      game.physics.free();
      return hash([game.world, events]);
    };
    const first = play(4);
    expect(play(5)).not.toBe(first);
    expect(play(4)).toBe(first);
  });
});

describe('moving', () => {
  const runAbout = (p: Mover, each: (i: number) => void = () => undefined) => {
    for (let i = 0; i < 900; i++) {
      movePlayer(p, Object.freeze({ ...idleInput(i / 90), mx: Math.sin(i / 50), mz: Math.cos(i / 50), sprint: i % 300 < 200, jump: i % 70 < 5 || i % 70 === 20 }), TICK, false, false);
      each(i);
    }
    return p;
  };

  it('uses no luck, no clock and nothing left over from last time', () => {
    const { world } = new Game(people(3), 1);
    moveTo(world.players[1], island.CAMP.x + 6, island.CAMP.z);
    const before = structuredClone(world.players[1]);
    const first = runAbout(structuredClone(before));
    vi.spyOn(Math, 'random').mockImplementation(() => { throw new Error('luck'); });
    vi.spyOn(Date, 'now').mockImplementation(() => { throw new Error('clock'); });
    vi.spyOn(performance, 'now').mockImplementation(() => { throw new Error('clock'); });
    runAbout(structuredClone(world.players[2]));
    expect(runAbout(structuredClone(before))).toEqual(first);
    expect(Math.hypot(first.x - before.x, first.z - before.z)).toBeGreaterThan(1);
  });

  it('looks only at what the player it moves has been told', () => {
    const game = new Game(people(3), 1);
    const p = game.world.players[1];
    moveTo(p, island.CAMP.x + 6, island.CAMP.z);
    const used = new Set<string>();
    runAbout(new Proxy(structuredClone(p), { get: (o, key) => (used.add(String(key)), Reflect.get(o, key)) }));
    expect(used.size).toBeGreaterThan(15);
    // Give each of those another value: it has to arrive.
    for (const key of used) {
      const odd: Record<string, unknown> = { status: 'down', role: 'traitor', q: [0, 1, 0, 0] };
      const v = (p as unknown as Record<string, unknown>)[key];
      const other = odd[key] ?? (typeof v === 'boolean' ? !v : typeof v === 'number' || v === undefined ? ((v as number) ?? 1) + 1 : undefined);
      const world = structuredClone(game.world);
      Object.assign(world.players[1], { [key]: other }, key === 'q' ? { limp: 1 } : {});
      const back = unpackFrame(packFrame(world, 1), packInfo(world)).players[1] as unknown as Record<string, unknown>;
      expect(typeof other === 'number' ? Math.round((back[key] as number) * 10) / 10 : back[key], key).toEqual(typeof other === 'number' ? Math.round(other * 10) / 10 : other);
    }
  });
});
