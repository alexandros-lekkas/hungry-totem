/**
 * Nothing in a match may be forgotten when somebody else goes on with it (save.ts). A match is played in short stretches, and
 * each of them once more by a copy that was saved and loaded just before, with the same keys and the same luck. Whatever a
 * new rule remembers where the save does not look, or compares by identity with something outside the match, tells them apart.
 */
import { expect, it } from 'vitest';
import { Bots } from '../src/sim/bots';
import { Game, type Input } from '../src/sim/game';
import * as island from '../src/sim/island';
import { PLACES, makeRng, movable, setMovable } from '../src/sim/island';
import { Physics } from '../src/sim/physics';
import { loadGame, saveGame, type Saved } from '../src/sim/save';
import { looseSolids, type MatchNight } from '../src/sim/twists';
import { LONG, sameLuck } from './play';

const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v));
type Dice = { rng: () => number; turns: () => number; story: { rng: () => number } };
/** Luck is meant to differ after a save. Here it must not. */
function sameDice(game: Game, seed: number): void {
  const g = game as unknown as Dice;
  [g.rng, g.turns, g.story.rng] = [makeRng(seed), makeRng(seed + 1), makeRng(seed + 2)];
}
/** The physics engine never lands on the same last digit again after a load. So the first one starts anew too. */
function sameBodies(game: Game, { bodies }: Saved): void {
  const { props, items, players } = game.world;
  game.physics.free();
  const physics = new Physics(props, items, players);
  physics.put(props, items, bodies);
  (game as { physics: Physics }).physics = physics;
  // What people bump into is laid out in the middle of a step. A boar that stops or a crate that opens later in that step is in it
  // one tick late. A loaded match looks afresh, so the first one does too.
  setMovable(looseSolids(game.world));
}
function tick(game: Game, keys: (p: Game['world']['players'][number]) => Input) {
  for (const p of game.world.players) game.drive(p, keys(p));
  game.step();
  return game.events.splice(0);
}
const crew = (n: number) => Array.from({ length: n }, (_, i) => ({ name: `P${i}`, bot: false, look: i }));
/**
 * All that a match remembers, but for the physics engine's own numbers. What two rules hold together must be one thing in a copy too.
 * Only for what never changes it makes no difference: a list of the totem's lines, a place.
 */
function mind(game: Game) {
  const { parts, table, map, size } = saveGame(game);
  const first = new Map<number, string>();
  const tell = (v: unknown, path: string): unknown => {
    if (!Array.isArray(v) || v[0] !== 'r') return v;
    const [kind, what] = table[v[1] as number];
    const fixed = kind === 'o' ? 'name' in what && 'flat' in what : kind === 'a' && what.length > 0 && what.every((o: unknown) => typeof o === 'string');
    const before = first.get(v[1] as number);
    if (before !== undefined && !fixed) return ['the same as', before];
    first.set(v[1] as number, path);
    if (kind === 'o') return Object.fromEntries(Object.keys(what).sort().map((key) => [key, tell(what[key], `${path}.${key}`)]));
    if (kind === 'm') return [kind, ...(what as unknown[][]).map((pair, i) => pair.map((o, k) => tell(o, `${path}.${i}.${k}`)))];
    return [kind, ...(what as unknown[]).map((o, i) => tell(o, `${path}.${i}`))];
  };
  return { map, size, parts: Object.keys(parts).sort().map((name) => [name, tell(['r', table.push(['o', parts[name]]) - 1], name)]) };
}

/** Where a match holds on to a piece of the island itself, such as a place. A copy has one of its own, so there `===` no longer finds it. */
function borrowed(game: Game): string[] {
  const land = new Set<unknown>((Object.values(island) as unknown[]).flatMap((v): unknown[] => (Array.isArray(v) ? v : typeof v === 'object' ? [v] : [])).filter((v) => typeof v === 'object'));
  const [found, seen] = [new Set<string>(), new Set<unknown>()];
  const look = (o: unknown, path: string, deep: number) => {
    if (!o || typeof o !== 'object' || seen.has(o) || o instanceof Physics) return;
    seen.add(o);
    if (land.has(o)) found.add(path);
    for (const [key, v] of o instanceof Map ? o : o instanceof Set ? [...o].entries() : Object.entries(o)) look(v, deep < 2 ? `${path}.${key}` : path, deep + 1);
  };
  look(game, '', 0);
  return [...found];
}

const NIGHTS: [seed: number, players: number, seconds: number, twist?: MatchNight][] = LONG
  ? [[1, 4, 900, 'drop'], [2, 5, 900, 'rowboat'], [3, 6, 900, 'beast'], [4, 7, 900, 'parrots'], [5, 8, 900], [6, 3, 900, 'drop'], [8, 5, 900, 'beast'], [9, 6, 900, { twist: 'drop', radio: true }]]
  : [[1, 4, 60, 'drop'], [3, 6, 100, 'beast']];

it.each(NIGHTS)('a saved match goes on like the one it was saved from: night %i, %i players', (seed, players, seconds, twist) => {
  sameLuck();
  const game = new Game(crew(players), seed, seed, undefined, undefined, twist);
  const bots = new Bots(game, seed);
  const luck = makeRng(seed);
  let last = false;
  const lent = new Set<string>();
  while (!last && game.world.time < seconds) {
    last = game.world.phase === 'over';
    const saved = copy(saveGame(game));
    for (const path of borrowed(game)) lent.add(path);
    sameBodies(game, saved);
    const [when, solids, dice] = [game.world.time, copy(movable), Math.floor(luck() * 1e9)];
    sameDice(game, dice);
    const keys: Input[][] = [];
    const heard: string[] = [];
    const ticks = 20 + Math.floor(luck() * 160);
    for (let i = 0; i < ticks; i++) {
      const now: Input[] = [];
      const events = tick(game, (p) => (now[p.id] = copy(bots.think(p))));
      keys.push(now);
      heard.push(JSON.stringify([game.world.players, events]));
      for (const e of events) bots.hear(e);
    }
    const [mine, after] = [copy(mind(game)), movable];

    const twin = loadGame(saved);
    // The first step walks among what stands there now, not among what stood there when the match began.
    expect(copy(movable), `at ${when} s`).toEqual(solids);
    sameDice(twin, dice);
    keys.forEach((now, i) => {
      const events = tick(twin, (p) => now[p.id]);
      const same = JSON.stringify([twin.world.players, events]);
      // As text first: thousands of ticks are compared.
      if (same !== heard[i]) expect(JSON.parse(same), `${i + 1} ticks after ${when} s`).toEqual(JSON.parse(heard[i]));
    });
    expect(copy(mind(twin)), `${ticks} ticks after ${when} s`).toEqual(mine);
    twin.physics.free();
    setMovable(after);
  }
  // Something new here? Compare it by where it is or what it is called, never with `===`.
  expect([...lent].filter((path) => path !== '.story.decoys')).toEqual([]);
  game.physics.free();
});

it('the totem sticks to its lies', () => {
  const game = new Game(crew(4), 1);
  type Liar = { story: { decoy(part: number, real: island.Place, to: object): island.Place } };
  const lie = (g: Game) => PLACES.map((real, part) => (g as unknown as Liar).story.decoy(part, real, { x: 999, z: 999 }).name);
  const told = lie(game);
  // With other luck, as after a real save: only by remembering can it say the same.
  const twin = loadGame(copy(saveGame(game)), makeRng(9));
  expect(lie(twin)).toEqual(told);
  for (const g of [game, twin]) g.physics.free();
});

it('what a save leaves out is only luck and the physics engine', () => {
  const game = new Game(crew(4), 1);
  const left: string[] = [];
  for (const [name, o] of [['', game], ...Object.entries(game)] as [string, object][]) {
    if (!o || typeof o !== 'object' || Array.isArray(o) || o instanceof Map || o instanceof Set || Object.getPrototypeOf(o) === Object.prototype || o instanceof Physics) continue;
    for (const [key, v] of Object.entries(o)) if (typeof v === 'function') left.push(`${name}.${key}`);
  }
  // Something new here? A save forgets it. Keep it in plain fields, or make sure that forgetting it does no harm.
  expect(left.sort()).toEqual(['.rng', '.turns', 'gadgets.use', 'story.rng', 'twists.dice', 'vaults.dice']);
  // `where` and `put` look after `calm`, `still` and the bodies. The rest is made again from the world.
  expect(Object.keys(game.physics).sort()).toEqual(['calm', 'dolls', 'items', 'kinds', 'long', 'people', 'players', 'props', 'shutters', 'still', 'stir', 'tied', 'world']);
  game.physics.free();
});

it('what lies still does not stir when the match is loaded', () => {
  const game = new Game(crew(3), 2);
  const idle = (g: Game, seconds: number) => { for (let i = 0; i < seconds * 60; i++) g.step(); };
  game.world.players.forEach((p) => (p.status = 'ghost'));
  idle(game, 12);
  const twin = loadGame(copy(saveGame(game)));
  const { props } = copy(game.world);
  idle(game, 3);
  const still = props.map((_, i) => i).filter((i) => Math.hypot(game.world.props[i].x - props[i].x, game.world.props[i].z - props[i].z) === 0);
  setMovable([]);
  idle(twin, 3);
  expect(still.length).toBeGreaterThan(20);
  for (const i of still) expect(Math.hypot(twin.world.props[i].x - props[i].x, twin.world.props[i].z - props[i].z), props[i].kind).toBeLessThan(0.02);
  for (const g of [game, twin]) g.physics.free();
});
