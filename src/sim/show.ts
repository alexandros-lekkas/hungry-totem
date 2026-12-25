/** What the end of a match is made of (src/show). The host writes it once the match is over, and everybody plays it off the clock of the match. */
import type { Act, What } from './weight';

export interface Award {
  /** One of TITLES in src/show/titles.ts. */
  title: string;
  who: number;
  /** Somebody else in it, or -1. */
  to: number;
  /** The one number under the title. */
  n: number;
  /** What it was about: a part of the boat. */
  what?: string;
  /** What to play again behind them: which kind of moment, when it happens, and from when to when, in seconds of the match. */
  film: { kind: string; at: number; from: number; to: number; who: number[] };
}

export interface Show {
  /** The moment of the match at which the picture of who got away ends and the rest begins. Skipping moves it back. */
  start: number;
  /** Who sold whom. */
  reveal?: { by: number; to: number; what: What | 'signed'; /** What led to it. */ why?: Act['why']; film: Award['film'] };
  awards: Award[];
  /** For the last picture: a number about each player, as [which, how many]. Which ones there are: src/show/numbers.ts. */
  numbers?: ([string, number] | null)[];
}

/** An honest show has three awards, and its scenes last some seconds. Reading a long one from the tape would take minutes. */
const FEW = 4;
const LONGEST = 30;
/** One of our own words, and none that every object knows, like "constructor". */
const isWord = (v: unknown): v is string => typeof v === 'string' && /^[a-z][a-z -]{0,23}$/.test(v) && !(v in {});

/** What another browser says the show is. What makes no sense is left out, and with nothing left there is none. */
export function cleanShow(show: unknown, seats: number): Show | undefined {
  const { start, reveal, awards, numbers } = (show ?? {}) as Partial<Show>;
  const seat = (v: unknown, least = 0) => Number.isInteger(v) && (v as number) >= least && (v as number) < seats;
  const filmed = (f?: Partial<Award['film']>) => !!f && isWord(f.kind) && [f.at, f.from, f.to].every((v) => Number.isFinite(v) && v! >= 0 && v! < 1e5)
    && f.to! >= f.from! && f.to! - f.from! <= LONGEST && Array.isArray(f.who) && f.who.length <= seats && f.who.every((i) => seat(i, -1));
  if (!Number.isFinite(start) || Math.abs(start!) > 1e5 || !Array.isArray(awards)) return undefined;
  const good = awards.slice(0, FEW).filter((a) => !!a && isWord(a.title) && seat(a.who) && seat(a.to, -1) && Number.isFinite(a.n) && Math.abs(a.n) < 1e6 && (a.what === undefined || isWord(a.what)) && filmed(a.film));
  if (!good.length) return undefined;
  const told = !!reveal && isWord(reveal.what) && (reveal.why === undefined || isWord(reveal.why)) && seat(reveal.by) && seat(reveal.to, -1) && filmed(reveal.film);
  const said = Array.isArray(numbers) && numbers.slice(0, seats).map((l): [string, number] | null => (Array.isArray(l) && isWord(l[0]) && Number.isFinite(l[1]) && l[1] > 0 && l[1] < 1e6 ? [l[0], l[1]] : null));
  return { start: start!, ...(told && { reveal }), awards: good, ...(said && { numbers: said }) };
}

/** How long each thing stays, in seconds. */
export const OUTCOME = 4.2;
export const REVEAL = 4.2;
export const AWARD = 3.9;
/** The last card is the big one: how much longer it stays. The same in every browser of a room (src/garland.ts). */
export const LAST = 1.7;

export type Beat = { kind: 'outcome' } | { kind: 'reveal' } | { kind: 'award'; i: number } | { kind: 'done' };

/** No longer than this in all, from the end of the match on. */
const MOST = 22;
/** When the host took long to write it, one card less. Never the killer's, which comes first, nor the best, which comes last. */
export function shortened(show: Show, over: number): Show {
  const long = show.start - over + beats(show).at(-1)!.from - LAST;
  return long > MOST && show.awards.length > 2 ? { ...show, awards: show.awards.filter((_, i) => i !== 1) } : show;
}

/** When each thing begins, counted from `start`. */
export function beats(show: Show): { from: number; beat: Beat }[] {
  const list: { from: number; beat: Beat }[] = [];
  let at = 0;
  if (show.reveal) {
    list.push({ from: at, beat: { kind: 'reveal' } });
    at += REVEAL;
  }
  show.awards.forEach((_, i) => {
    list.push({ from: at, beat: { kind: 'award', i } });
    at += AWARD;
  });
  if (show.awards.length) at += LAST;
  return [...list, { from: at, beat: { kind: 'done' } }];
}

/** What is on at this time of the match, and for how long already. */
export function beatAt(show: Show, time: number): { n: number; beat: Beat; since: number } {
  const t = time - show.start;
  const list = beats(show);
  let n = list.length - 1;
  while (n >= 0 && list[n].from > t) n--;
  return n < 0 ? { n, beat: { kind: 'outcome' }, since: t } : { n, beat: list[n].beat, since: t - list[n].from };
}

/** The same show, moved on to the next thing. */
export function skip(show: Show, time: number): Show {
  const { n } = beatAt(show, time);
  const next = beats(show)[n + 1];
  return next ? { ...show, start: time - next.from } : show;
}
