/**
 * The duel: two people, two rounds on one small island, sides swapped in between. One hunts, the other wants one part into the boat and away.
 * Pure logic. game.ts asks here; without `world.duel` nothing of this happens.
 */
import { ABOARD, IN_BOAT, ON_GROUND, REACH, TICK, isPart, type Player, type World } from './game';
import { BOAT, CAMP, DOCK, HELM, PLACES, clearLine, dist, makeRng, type Vec2 } from './island';
import { angleBetween, reach } from './move';
import { LOUD } from './noise';
import { findPath, survey } from './path';

/** How far they came: nothing, the part before their eyes, in their hands, in the boat, and away with it. */
export const STEPS = 4;
/** How a round went for whoever had to get away. `at`: seconds until it was over. `got`: how far they came, and `when`: seconds until they were there. */
export interface Run { out: 'escaped' | 'caught' | 'time'; at: number; got: 0 | 1 | 2 | 3 | 4; when: number }
export interface Duel {
  round: 0 | 1;
  /** Which of the two seats hunts in the first round. In the second it is the other one: `hunts`. */
  hunter: 0 | 1;
  /** The rounds that are over, in order. */
  runs: Run[];
}

export const DUEL_SIZE = 124;
/** A round is never longer. */
export const DUEL_TIME = 180;
export const HEAD_START = 10;
/** Metres from where they begin to the part, as the crow flies: the same for both. */
export const DUEL_START = 90;
/** And from there to the boat it should not be much further than this. */
const WAY = 150;
/** The part sits fast: seconds of loud pulling. */
export const DUEL_JAM = 4;
/** Seconds at the helm, in one go or in several, and until the boat goes with them. Whoever runs knows from the start where the part lies, and it is loud: here he can still come in time. */
export const DUEL_ENGINE = 14;
export const DUEL_SAIL = 3;
/** Seconds the clock still waits at the end for a runner who has just fallen off the boat that is casting off. */
export const DUEL_FELL = 5;
/** From half a minute on he is shown where they are, every quarter of a minute at first: both know when. They are anywhere within so many metres of it, and it gets nearer each time. */
export const HINTS: readonly (readonly [at: number, off: number])[] = [[30, 20], [45, 20], [60, 20], [75, 18], [90, 17], [105, 16], [120, 14], [135, 11], [147, 8], [157, 6], [165, 4], [172, 2]];
/** What the totem allows him by the boat (vigil.ts), here where everything is over in three minutes. */
export const DUEL_VIGIL = { purse: 14, warning: 7, left: 3 };

/** With one part and one boat there are two places to lie in wait. By the part it takes fewer metres to be away. */
export const PART_NEAR = 1.7;
/** Whoever has the part before their eyes this close has found it. He also when somebody pulls at it in his hearing. */
const PART_SEEN = 22;
const sees = (p: Player, part: Vec2) => dist(p, part) < PART_SEEN && Math.abs(angleBetween(p.aim, Math.atan2(part.x - p.x, part.z - p.z))) < 0.8 && clearLine(p, part);
/**
 * Where he knows the part to lie, from what he knew a moment ago. The totem may not grumble at him about one he has not found: that would
 * show him the place. Only plain things, because the match is saved with it (save.ts).
 */
export function findPart(w: World, k: Player, knew?: Vec2): Vec2 | undefined {
  const part = w.items.find(isPart);
  if (!part || part.holder !== ON_GROUND) return undefined;
  // Put down somewhere else: he has to find it again.
  if (knew && dist(knew, part) <= 3) return knew;
  const pulled = dist(k, part) < LOUD.pull! && w.players.some((p) => p !== k && p.hold > 0 && reach(p, part) < REACH);
  return sees(k, part) || pulled ? { x: part.x, z: part.z } : undefined;
}

/** Metres from the nearer of the places where he may not wait. */
export const awayFrom = (p: Vec2, part?: Vec2): number => Math.min(dist(p, BOAT), part ? dist(p, part) * PART_NEAR : Infinity);

export const duelOf = (hunter: 0 | 1): Duel => ({ round: 0, hunter, runs: [] });

const other = (seat: 0 | 1): 0 | 1 => (seat ? 0 : 1);
/** Who hunts in this round. */
export const hunts = (d: Duel): 0 | 1 => (d.round ? other(d.hunter) : d.hunter);

/** The second round, or nothing when both are played. */
export const nextRound = (d: Duel, run: Run): Duel | undefined => (d.round ? undefined : { ...d, round: 1, runs: [run] });

/** Whose run was better: negative the first, positive the second, 0 neither. Who came further, then who was there sooner. Hiding wins nothing. */
export const compare = (a: Run, b: Run): number => b.got - a.got || (a.got ? a.when - b.when : 0);

/** Which seat won, or -1 for neither. In the first round the other one than `hunter` ran. */
export function winnerOf({ hunter, runs }: Pick<Duel, 'hunter' | 'runs'>): 0 | 1 | -1 {
  if (runs.length < 2) return -1;
  const c = compare(runs[0], runs[1]);
  return c < 0 ? other(hunter) : c > 0 ? hunter : -1;
}

/** Why they won: the other did not get away, came less far, or was there later. */
export type Why = 'away' | 'faster' | 'further' | 'even';
export function whyOf([a, b]: readonly Run[]): Why | undefined {
  if (!a || !b) return undefined;
  if (!compare(a, b)) return 'even';
  return a.got === b.got ? 'faster' : Math.max(a.got, b.got) === STEPS ? 'away' : 'further';
}

/** When this round ends by itself. Whoever has to beat somebody who got away has only as long as they took. */
export const deadline = (d: Duel): number => (d.runs[0]?.out === 'escaped' ? Math.min(DUEL_TIME, d.runs[0].at) : DUEL_TIME);

/** Metres to walk from there to the boat. */
function walk(from: Vec2): number {
  const way = findPath(from, HELM);
  return way.reduce((sum, p, i) => sum + (i ? dist(way[i - 1], p) : 0), 0) || dist(from, HELM) * 1.5;
}

/** Where the parts of the two rounds lie: two places as far from the boat as each other, on foot, and not side by side. Always the same two on one island. */
export function placesFor(map: number, round: 0 | 1): Vec2 & { flat: number } {
  survey();
  const rng = makeRng((map ^ 0x6475656c) >>> 0);
  const far = PLACES.filter((p) => p !== DOCK && p !== CAMP && dist(p, DOCK) > 80);
  const all = (far.length > 1 ? far : PLACES.filter((p) => p !== DOCK && p !== CAMP)).map((p) => ({ p, way: walk(p) }));
  let best = { bad: Infinity, two: [all[0], all[0]] };
  all.forEach((a, i) => all.forEach((b, k) => {
    if (k <= i) return;
    const bad = Math.abs(a.way - b.way) + Math.max(0, 45 - dist(a.p, b.p)) + Math.max(0, a.way - WAY, b.way - WAY) / 2 + rng() * 12;
    if (bad < best.bad) best = { bad, two: [a, b] };
  }));
  return best.two[(rng() < 0.5) === (round === 0) ? 0 : 1].p;
}

/** One round, step by step. */
export class Round {
  private got: Run['got'] = 0;
  private when = 0;
  /** When they last stood on the boat that is casting off. */
  private stood = -DUEL_FELL;

  /** Once a tick, after everything else. Tells how it ended, if it did, and gives a hint when one is due. */
  step(w: World, d: Duel, hint: (p: Player, off: number) => void): Run | undefined {
    const runner = w.players.find((p) => p.role !== 'killer')!;
    const before = w.ran ?? 0;
    const now = (w.ran = before + TICK);
    const part = w.items.find(isPart);
    const at = Math.round(Math.min(now, DUEL_TIME) * 100) / 100;
    const got = part?.holder === IN_BOAT ? 3 : part?.holder === runner.id ? 2 : this.got < 1 && part?.holder === ON_GROUND && runner.status === 'up' && sees(runner, part) ? 1 : 0;
    if (got > this.got) [this.got, this.when] = [got, at];
    if (runner.status === 'escaped') return { out: 'escaped', at, got: STEPS, when: at };
    const how = { at, got: this.got, when: this.when };
    if (runner.status !== 'up') return { out: 'caught', ...how };
    const first = d.runs[0];
    if (w.sailing > 0 && dist(runner, BOAT) < ABOARD) this.stood = now;
    // Whoever is on the boat that is casting off still gets away, unless somebody was faster. A boat that left empty ends it too.
    const waits = w.sailing > 0 && now - this.stood < DUEL_FELL && first?.out !== 'escaped';
    if (w.phase === 'over' || (now >= deadline(d) && !waits)) return { out: 'time', ...how };
    for (const [when, off] of HINTS) if (before < when && now >= when) hint(runner, off);
    return undefined;
  }
}

/** How wide the ring of the last hint is, in metres. A little early, for a guest hears of a hint just before their clock is there. */
export const roughly = (ran: number): number => HINTS.findLast(([when]) => ran >= when - 1)?.[1] ?? HINTS[0][1];

/** Seconds since he was last shown where they are, or -1. For both screens: neither has to be told. */
export function sinceHint(ran: number): number {
  let last = -1;
  for (const [when] of HINTS) if (ran >= when) last = ran - when;
  return last;
}
