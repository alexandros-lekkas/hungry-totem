/** What a host says about the night: nests, locks, the twist and the lesson. Every picture is drawn from them, so one of another shape would stop them all. */
import type { Balloon } from '../sim/balloon';
import type { Nest } from '../sim/clues';
import type { Noose } from '../sim/noose';
import type { Keg } from '../sim/powder';
import { STEPS, type Duel, type Run } from '../sim/duel';
import { BLEED_TIME, PART_KINDS } from '../sim/game';
import type { Twist, TwistName } from '../sim/twists';
import { TRICKS } from '../sim/twists/chaos';
import type { BeastMode } from '../sim/twists/beast';
import type { Horn } from '../sim/cargo';
import type { Cannon } from '../sim/cannon';
import type { Sky } from '../sim/observatory';
import { NOTES, type Vault } from '../sim/vaults';
import { lockOf } from '../sim/island';
import { BELLS, COVERS, DRUMS, HEADS, PLACES_ON_MAP, PLATES } from '../sim/vaulthouse';

type Check = (v: any) => boolean;
/** An island is some 500 m across, a match some 1800 s long. */
const num: Check = (v) => typeof v === 'number' && Math.abs(v) <= 1e5;
const place: Check = (v) => typeof v === 'number' && Math.abs(v) <= 2000;
const flag: Check = (v) => typeof v === 'boolean';
/** How long somebody who fell can have left. */
export const isLeft: Check = (v) => typeof v === 'number' && v >= 0 && v <= BLEED_TIME;
const maybe = (is: Check): Check => (v) => v === undefined || is(v);
const list = (is: Check, least = 0, most = 16): Check => (v) => Array.isArray(v) && v.length >= least && v.length <= most && v.every(is);
const below = (most: number): Check => (v) => Number.isInteger(v) && v >= 0 && v < most;
const word = (words: Record<string, true>): Check => (v) => typeof v === 'string' && Object.hasOwn(words, v);
/** The compiler asks for a check of every new field. */
type Shape<T> = Record<keyof Required<T>, Check>;
const has = <T>(shape: Shape<T>): Check => (v) => !!v && typeof v === 'object' && Object.entries<Check>(shape).every(([key, is]) => is(v[key]));

const spot = has<{ x: number; z: number }>({ x: place, z: place });
const point = has<{ x: number; y: number; z: number }>({ x: place, y: place, z: place });

const MODES: Record<BeastMode, true> = { sleep: true, stir: true, rise: true, look: true, paw: true, run: true, daze: true, walk: true, eat: true };
const is = (name: TwistName): Check => (v) => v === name;
type Of<N extends TwistName> = Extract<Twist, { name: N }>;
const TWISTS: { [N in TwistName]: Check } = {
  drop: has<Of<'drop'>>({ name: is('drop'), at: maybe(point), lands: num, open: num, ate: maybe(num), since: maybe(num) }),
  rowboat: has<Of<'rowboat'>>({ name: is('rowboat'), at: maybe(spot), yaw: num, run: num, comes: num, push: num, floats: num, left: num, rower: num }),
  beast: has<Of<'beast'>>({ name: is('beast'), mode: word(MODES), since: num, at: maybe(spot), to: spot, speed: num, yaw: num }),
  parrots: (v) => has<Of<'parrots'>>({ name: is('parrots'), trees: list(has({ x: place, z: place, yaw: num })), on: num, from: num, since: num, says: maybe((s) => typeof s === 'string'), said: maybe(num) })(v)
    && (!v.trees.length || [v.on, v.from].every(below(v.trees.length))),
  chaos: has<Of<'chaos'>>({ name: is('chaos'), all: list((t) => ['beast', 'drop'].includes(t?.name) && TWISTS[t.name as TwistName](t), 2, 2), what: (s) => s === '' || TRICKS.includes(s), n: num, dance: num }),
};

const OUT: Record<Run['out'], true> = { escaped: true, caught: true, time: true };
export const isDuel = has<Duel>({ round: below(2), hunter: below(2), runs: list(has<Run>({ out: word(OUT), at: (v) => num(v) && v >= 0, got: below(STEPS + 1), when: (v) => num(v) && v >= 0 }), 0, 2) });

/** `items` and `props`: how many there are. */
export function honestNight(world: Record<string, any>, players: number, items: number, props: number): boolean {
  const { out, nests, vaults, sky, horn, cannon, twist, lesson, kegs, nooses, duel } = world;
  const item = below(items);
  const three = list(num, DRUMS.length);
  const none = list(num, 0, 0);
  const kind = lockOf(world.map);
  const [slides, bells, plates, heads] = [kind === 'slides', kind === 'bells', kind === 'plates', kind === 'heads'];
  const bare = slides || bells || plates || heads;
  const four = (each: Check) => list(each, HEADS.length, HEADS.length);
  const steps = slides || bells;
  const plate = below(bells ? BELLS.length : PLACES_ON_MAP);
  const never: Check = (v) => v === undefined;
  return list(has<Nest>({ x: place, y: place, z: place, item, kind: (k) => PART_KINDS.includes(k), went: maybe(num), bare: maybe((b) => b === true) }))(nests)
    && maybe(list(has<Vault>({
      item, open: flag, since: num, broken: flag, drums: heads ? four(below(4)) : bare ? none : three, turned: heads ? four(num) : bare ? none : three, answer: plates ? none : heads ? (v) => list(below(HEADS.length), 2, 2)(v) && v[0] !== v[1] : bells ? list(plate, NOTES, NOTES) : slides ? list(plate, 3, 3) : three, paint: bare ? none : three, wet: num, under: bare ? (v) => v === -1 : below(COVERS.length), swap: flag,
      down: plates ? list(below(3), PLATES.length, PLATES.length) : never,
      got: steps ? below(bells ? NOTES + 1 : 4) : never, lit: steps ? num : never, dead: steps ? num : never, push: steps ? (v) => Array.isArray(v) && v.length === 2 && plate(v[0]) && num(v[1]) : never,
      off: bare ? none : list(num, COVERS.length), helps: flag, bent: num, hit: num, boards: num,
    })))(vaults)
    && maybe(has<Sky>({ lit: num, dead: num }))(sky)
    && maybe(has<Horn>({ at: num, dead: num }))(horn)
    && maybe(has<Cannon>({ who: (v) => v === -1 || below(players)(v), at: num, dead: num }))(cannon)
    && maybe(list(has<Keg>({ prop: below(props), lit: num, end: num, gone: num })))(kegs)
    && maybe(list(has<Noose>({ x: place, y: place, z: place, turn: num, off: num, who: num })))(nooses)
    && maybe((d) => players === 2 && isDuel(d))(duel)
    && maybe(has<Balloon>({
      radio: point, face: num, on: flag, call: num, live: flag, broken: num, comes: num, at: point, yaw: num, air: num, full: flag, lit: flag, left: num,
      flare: maybe(has<NonNullable<Balloon['flare']>>({ x: place, y: place, z: place, from: num })), flares: num,
    }))(out)
    && maybe((t) => Object.hasOwn(TWISTS, t?.name) && TWISTS[t.name as TwistName](t))(twist)
    // Nobody teaches in a room any more, but the step and the lantern would still be read (offer.ts).
    && maybe(has<{ step: string; n: number; lamp?: object }>({ step: (s) => typeof s === 'string', n: num, lamp: maybe(point) }))(lesson);
}
