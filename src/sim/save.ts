/**
 * A match written down whole, and brought back to life: when the host's page reloads, or another browser takes over.
 *
 * It finds everything by itself. Whatever a new rule remembers in a field of `Game`, `Story` or a class one of them
 * holds is saved too, as long as it is plain: numbers, words, lists, objects, `Map` and `Set`. Anything else makes
 * `test/rejoin.test.ts` or `test/twin.test.ts` fail. Dice are thrown anew. What computer players had in mind is forgotten.
 */
import { Story } from '../story';
import { Game, IN_BOAT, MAX_PLAYERS, type World } from './game';
import { setMovable } from './island';
import { Physics } from './physics';
import { cleanShow } from './show';
import { looseSolids } from './twists';

type Plain = null | boolean | number | string | [string, ...unknown[]];
type Row = Record<string, unknown>;
/** Everything with an identity of its own, so two that point at the same thing still do afterwards. */
type Table = [kind: 'o' | 'a' | 'm' | 's', what: any][];
export interface Saved {
  map: number;
  size: number;
  /** The fields of the game, and of each part it is made of. */
  parts: Record<string, Record<string, Plain>>;
  table: Table;
  bodies: number[][];
}

const plain = (v: object) => [Object.prototype, null].includes(Object.getPrototypeOf(v));
const simple = (v: unknown) => v === null || typeof v !== 'object' || Array.isArray(v) || v instanceof Map || v instanceof Set || plain(v);
/** The game itself and the machines it is made of. The physics looks after itself. */
function machines(game: Game): Map<object, string> {
  const found = new Map<object, string>([[game, '']]);
  for (const [name, v] of Object.entries(game)) if (!simple(v) && !(v instanceof Physics)) found.set(v as object, name);
  return found;
}

export function saveGame(game: Game): Saved {
  const known = machines(game);
  const table: Table = [];
  const seen = new Map<object, number>();
  const put = (v: unknown): Plain => {
    if (v === undefined) return ['u'];
    if (typeof v === 'number') return Number.isFinite(v) ? v : ['n', String(v)];
    if (v === null || typeof v === 'boolean' || typeof v === 'string') return v;
    if (typeof v !== 'object') throw new Error(`cannot save a ${typeof v}`);
    if (known.has(v)) return ['k', known.get(v)!];
    const old = seen.get(v);
    if (old !== undefined) return ['r', old];
    if (!simple(v)) throw new Error(`cannot save a ${v.constructor?.name}`);
    const at = table.length;
    seen.set(v, at);
    const row: Table[number] = ['o', undefined];
    table.push(row);
    if (Array.isArray(v)) [row[0], row[1]] = ['a', v.map(put)];
    else if (v instanceof Map) [row[0], row[1]] = ['m', [...v].map(([k, o]) => [put(k), put(o)])];
    else if (v instanceof Set) [row[0], row[1]] = ['s', [...v].map(put)];
    else row[1] = Object.fromEntries(Object.entries(v).map(([k, o]) => [k, put(o)]));
    return ['r', at];
  };
  const parts: Saved['parts'] = {};
  for (const [machine, name] of known) {
    parts[name] = {};
    for (const [key, v] of Object.entries(machine)) if (typeof v !== 'function' && !(v instanceof Physics)) parts[name][key] = put(v);
  }
  // To a tenth of a millimetre. Whole, these numbers were a third of everything, and hardly pack.
  const bodies = game.physics.where().map((row) => row.map((v) => Math.round(v * 1e4) / 1e4));
  return { map: game.world.map, size: game.world.size, parts, table, bodies };
}

/** The same sort of thing as a new match has there: rules that find another would throw at every step. Where a new match has nothing yet, anything goes. */
const alike = (v: unknown, fresh: unknown): boolean => fresh === undefined || fresh === null
  || (typeof v === typeof fresh && (typeof v !== 'object' || Object.getPrototypeOf(v) === Object.getPrototypeOf(fresh)));
const check = (row: object, fresh: object, what: string) => {
  for (const [key, v] of Object.entries(fresh)) if (!alike((row as Row)[key], v)) throw new Error(`the save has no good ${what} ${key}`);
};

/** `chance`: see Game. `honest`: a last look at the world before anything is built from it. Throws when the save is broken or from other rules. */
export function loadGame(saved: Saved, chance?: () => number, honest: (world: World) => boolean = () => true): Game {
  const { table } = saved;
  const made: unknown[] = [];
  let known = new Map<string, object>();
  const get = (v: Plain): unknown => {
    if (!Array.isArray(v)) return v;
    if (v[0] === 'u') return undefined;
    if (v[0] === 'n') return Number(v[1]);
    if (v[0] === 'k') return known.get(v[1] as string);
    const at = v[1] as number;
    if (at in made) return made[at];
    const [kind, what] = table[at];
    if (kind === 'a') {
      const list: unknown[] = (made[at] = []);
      for (const o of what) list.push(get(o));
    } else if (kind === 'm') {
      const map = (made[at] = new Map());
      for (const [k, o] of what) map.set(get(k), get(o));
    } else if (kind === 's') {
      const set = (made[at] = new Set());
      for (const o of what) set.add(get(o));
    } else {
      const row: Row = (made[at] = {});
      for (const k of Object.keys(what)) if (k !== '__proto__') row[k] = get(what[k]);
    }
    return made[at];
  };
  const people = (table[(saved.parts[''].world as [string, number])[1]][1] as Row).players as [string, number];
  const seats = (table[people[1]][1] as Plain[]).map((p) => {
    const row = table[(p as [string, number])[1]][1] as Record<string, Plain>;
    return { name: row.name as string, bot: row.bot as boolean, look: row.look as number };
  });
  if (seats.length > MAX_PLAYERS) throw new Error('the save has too many players');
  const game = new Game(seats, 1, saved.map, chance, saved.size);
  const { world } = game;
  known = new Map([...machines(game)].map(([machine, name]) => [name, machine]));
  for (const [name, fields] of Object.entries(saved.parts)) {
    const machine = known.get(name) as Row;
    for (const [key, v] of Object.entries(fields)) if (Object.hasOwn(machine, key)) {
      const is = get(v);
      if (!alike(is, machine[key])) throw new Error(`the save has no good ${name} ${key}`);
      machine[key] = is;
    }
  }
  if (game.world.show) game.world.show = cleanShow(game.world.show, seats.length);
  check(game.world, world, 'world');
  for (const kind of ['players', 'items', 'props'] as const) for (const row of game.world[kind]) check(row, world[kind][0], kind);
  if (!honest(game.world)) {
    game.physics.free();
    throw new Error('the save is of no match');
  }
  rebody(game, saved.bodies);
  return game;
}

/** A match rebuilt from what one guest can see. The totem's hunger and who meant harm are lost. */
export function guessGame(seen: Omit<World, 'hunger'>, chance?: () => number): Game {
  const game = new Game(seen.players, 1, seen.map, chance, seen.size);
  const { world } = game;
  // The jokes nobody has stepped on lie there as food now. Those still up his sleeve stay his.
  const fakes = world.items.map((i) => i.fake && seen.items[i.id].holder === i.holder);
  Object.assign(world, structuredClone(seen));
  // The moon is not up, so it is not as hungry yet as brings it (`tickTotem`).
  const { parts } = game;
  const fitted = parts.filter((i) => i.holder === IN_BOAT).length / parts.length;
  world.hunger = seen.bloodMoon ? 100 : Math.min(95 - 45 * fitted, (seen.time / 270) * 80);
  world.items.forEach((i, n) => Object.assign(i, { fake: fakes[n], thrower: -1 }));
  delete world.lesson;
  game.weight.recall();
  (game as unknown as { story: Story }).story = new Story(game, chance ? Math.floor(chance() * 2 ** 32) : 1);
  rebody(game);
  return game;
}

/** The physics holds on to the players it was given, so it is made again for the ones that came back. */
function rebody(game: Game, bodies?: number[][]): void {
  const { props, items, players } = game.world;
  game.physics.free();
  const physics = new Physics(props, items, players);
  physics.put(props, items, bodies);
  (game as { physics: Physics }).physics = physics;
  // What people bump into, before anything has moved: not where it stood when the match began.
  setMovable(looseSolids(game.world));
}
