/** What the end of a match is made of (src/show). The host writes it once the match is over, and everybody plays it off the clock of the match. */
import type { What } from './weight';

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
  reveal?: { by: number; to: number; what: What | 'signed'; film: Award['film'] };
  awards: Award[];
}

/** How long each thing stays, in seconds. */
export const OUTCOME = 4.2;
export const REVEAL = 4.2;
export const AWARD = 3.9;

export type Beat = { kind: 'outcome' } | { kind: 'reveal' } | { kind: 'award'; i: number } | { kind: 'done' };

/** No longer than this in all, from the end of the match on. */
const MOST = 22;
/** When the host took long to write it, one card less. Never the killer's, which comes first, nor the best, which comes last. */
export function shortened(show: Show, over: number): Show {
  const long = show.start - over + beats(show).at(-1)!.from;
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
