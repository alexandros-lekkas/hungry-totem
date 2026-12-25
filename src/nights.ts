/** How many matches this browser has seen, and a number for the next island. What is special about a match: deck.ts. */
import { houseOf, lockOf, maskedOf, withLock, withMasks } from './sim/island';
import { HOUSES, type House, type LockKind } from './sim/vaulthouse';
import { planOf } from './sim/vaults';
import type { World } from './sim/game';

/** Plain matches for somebody new. */
const PLAIN = 1;

/** Matches this browser has seen the end of. */
const seen = (): number => {
  try {
    return Number(localStorage.getItem('nights')) || 0;
  } catch {
    // Nothing can be kept here, so nobody can tell: the plain game is always right.
    return 0;
  }
};
/** How many plain matches somebody here still needs. */
export const toLearn = (): number => Math.max(0, PLAIN - seen());
/** Powder kegs come later still: after the plain match and the first special one, so that somebody new never meets two new things at once. */
const QUIET = 2;
/** How many matches without powder kegs somebody here still needs. */
export const toBang = (): number => Math.max(0, QUIET - seen());
/** Whether powder kegs stand about (sim/powder.ts). `left`: `toBang` of everybody in the match. `?boom` in the host's address asks for them. */
export const booming = (left: number[]): boolean =>
  left.every((n) => n <= 0) || (typeof location !== 'undefined' && new URLSearchParams(location.search).has('boom'));
/** Whether rope loops lie on the roads (sim/noose.ts): with the kegs. `?noose` in the host's address asks for them, `?noose=no` does without. */
export const hanging = (kegs: boolean): boolean => {
  const asked = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('noose');
  return asked === null ? kegs : asked !== 'no';
};
export function nightOver(): void {
  try {
    localStorage.setItem('nights', String(seen() + 1));
  } catch {
    // Then the next match is plain as well.
  }
}

/** `?escape` in the host's address: a locked house on every island, for tests and pictures; `?escape=wheels` or `slides` always that kind. Guests learn it from the island's number. */
export const escaping = (): boolean => typeof location !== 'undefined' && new URLSearchParams(location.search).has('escape');

/** `&hard` beside it: the one for whoever has met it before. */
export const hardAsked = (): boolean => new URLSearchParams(location.search).has('hard');

/** What the address asks for on this island; `&masks` for the slides with masks. */
export const askedLock = (map: number, kind?: LockKind): number =>
  (kind === 'slides' && new URLSearchParams(location.search).has('masks') ? withMasks(map) : withLock(map, kind, hardAsked()));

const KINDS = Object.keys(HOUSES) as LockKind[];
const isKind = (k: unknown): k is LockKind => KINDS.includes(k as LockKind);
export const wanted = (): LockKind | undefined => {
  const kind = escaping() ? new URLSearchParams(location.search).get('escape') : undefined;
  return isKind(kind) ? kind : undefined;
};

/** What a locked house was like: in the match last begun here, and on the last island chosen for one. */
interface Secret { kind: LockKind; house?: House; part: number; under: number; answer: string; masks?: boolean; both?: boolean }
const secretOf = (map: number): Secret => {
  const { part, under, answer } = planOf(map);
  return { kind: lockOf(map)!, house: houseOf(map), part, under, answer: answer.join(), masks: maskedOf(map) };
};
/** By its kind, and which came last. */
type Told = { last?: LockKind } & Partial<Record<LockKind, Secret>>;
let chosen: Told = {};
let played: Told | undefined;
function told(): Told {
  if (played) return played;
  try {
    const kept = JSON.parse(localStorage.getItem('lock') ?? 'null');
    played = isKind(kept?.last) ? kept : {};
  } catch {
    // Unreadable is as good as none.
    played = {};
  }
  return played!;
}
/** Friends who play on meet neither the same puzzle in the same building twice running, nor the same part behind it, nor the last answer or hiding place of that kind. */
const stale = (now: Secret, old: Told): boolean => {
  const [last, same] = [old.last && old[old.last], old[now.kind]];
  return (!!last && (last.part === now.part || (last.kind === now.kind && last.house === now.house)))
    || (!!same && ((!!now.answer && same.answer === now.answer) || (now.under >= 0 && same.under === now.under)));
};
/** How likely the kind of last time is, beside 1 for each other one. */
const AGAIN = 0.5;
function anyKind(last: LockKind | undefined, dice: number): LockKind {
  // Whoever begins, begins with the drums, which one person can do.
  if (!last) return 'wheels';
  const chance = KINDS.map((k) => (k !== last ? 1 : HOUSES[k].length > 1 ? AGAIN : 0));
  let left = dice * chance.reduce<number>((a, b) => a + b, 0);
  return KINDS.find((_, i) => (left -= chance[i]) < 0) ?? KINDS.find((k) => k !== last)!;
}
export function begun(world: Pick<World, 'vaults' | 'map'>): void {
  if (!world.vaults?.length) return;
  const now = secretOf(world.map);
  const before = told()[now.kind];
  // Places and masks: whoever has seen both meets the places again harder.
  now.both = !!before && (!!before.both || !!before.masks !== now.masks);
  played = { ...told(), last: now.kind, [now.kind]: now };
  try {
    localStorage.setItem('lock', JSON.stringify(played));
  } catch {
    // Then this page alone remembers it.
  }
}
/**
 * A number for the next island. All about its locked house follows from the number: puzzle, building, where that stands, the part, the answer.
 * `before`: the island played until then, if it has not begun yet.
 * `night`: the riddle the deck of nights asks for, or none. The answer, the hiding place, the part and the building are not those of last time.
 */
export function nextIsland(before?: number, night: LockKind | 'none' = 'none'): number {
  const any = () => crypto.getRandomValues(new Uint32Array(1))[0];
  if (!escaping() && night === 'none') return any();
  // Who has met that kind before finds its clue harder to read. The slides show places and masks in turn, and masks are new every time.
  const now = before !== undefined && lockOf(before) === 'slides' ? maskedOf(before) : undefined;
  const old = told().slides;
  const last = now ?? (old && !!old.masks);
  const places = now === false || (!!old && (!old.masks || !!old.both));
  const lock = (map: number, kind: LockKind) => {
    if (escaping()) return askedLock(map, kind);
    if (kind === 'wheels') return withLock(map, kind, !!told()[kind] || (before !== undefined && lockOf(before) === kind));
    // The plates, the bells and the heads have no harder one.
    if (kind !== 'slides') return withLock(map, kind);
    return (last === undefined ? any() % 2 : !last) ? withMasks(map) : withLock(map, kind, places);
  };
  const draw = () => {
    const kind = wanted() ?? (night !== 'none' ? night : undefined) ?? anyKind(chosen.last ?? told().last, any() / 2 ** 32);
    return lock(any(), kind);
  };
  let map = draw();
  // `?escape=slides` asks for the same one every time.
  const seen = wanted() ? [] : [told(), chosen];
  for (let tries = 0; tries < 200 && seen.some((o) => stale(secretOf(map), o)); tries++) map = draw();
  const next = secretOf(map);
  chosen = { ...chosen, last: next.kind, [next.kind]: next };
  return map;
}
