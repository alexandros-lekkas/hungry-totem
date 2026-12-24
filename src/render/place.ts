/**
 * Where signs go: one rule for all of them. A sign stands on its thing, just above it. Where that would cover your own body,
 * a face or the aim, or the thing is out of sight, it waits in the quiet place low beside the middle, always the same one.
 * What is about yourself stands in the corner of your hearts.
 */
import { DOT } from '../dot';

export interface Box { left: number; top: number; right: number; bottom: number }
export interface Spot { x: number; y: number; behind: boolean }

/** A sign with its key, standing on its point: half as wide, and as high, as this. The same numbers are in ui.css. */
export const HALF = 32;
export const HIGH = 98;
/** Free round the aim. */
export const AIM = 34;
/** The word under a sign, which stands there the first times: this high. */
const WORD = 34;
/** How much clearer the thing has to be before a sign goes back to it, and for how long, so that it never flutters. */
const MORE = 24;
const WAIT = 0.25;
/** From one place to the other. */
export const GLIDE = 0.14;

/** The bottom of the sign in the quiet place. */
export function quiet(w: number, h: number, touch: boolean): [number, number] {
  if (touch) return [w / 2 + (w > h ? 0.13 * w : 0.2 * w), h * (w > h ? 0.72 : 0.62)];
  return [w / 2 + Math.max(150, h * 0.2), h - Math.max(56, h * 0.09)];
}

/** The row in the corner that has your trick, your hands and your hearts: signs about you stand on it. */
export const corner = (h: number): [number, number] => [20 + HALF, h - 122];

const hits = (a: Box, b: Box, more: number) => a.left < b.right + more && a.right > b.left - more && a.top < b.bottom + more && a.bottom > b.top - more;

/** A sign may stand this far from its point, and no further: beyond that it no longer belongs to the thing. */
export const REACH = { side: 170, up: 140, down: 80 };

/** The place on the thing, or nothing when there is none near it. `away`: it waits in the quiet place now, and wants more room to come back. */
export function onThing(s: Spot, w: number, h: number, never: Box[], away: boolean, word = 0): [number, number] | undefined {
  if (s.behind) return undefined;
  const more = away ? MORE : 0;
  const dot = h * (0.5 - DOT.high);
  const aim = { left: w / 2 - AIM, right: w / 2 + AIM, top: dot - AIM, bottom: dot + AIM };
  // Only what is near enough to be in the way: this runs in every picture.
  const wide = REACH.side + Math.max(HALF, word);
  const all = [...never, aim].filter((n) => n.left < s.x + wide && n.right > s.x - wide && n.top < Math.max(s.y + REACH.down, TOP + HIGH) + WORD && n.bottom > s.y - REACH.up - HIGH);
  // Too high on the screen for a sign above it: beside it, not on it.
  if (s.y < TOP + HIGH - 4) all.push({ left: s.x - 0.1 * h, right: s.x + 0.1 * h, top: s.y, bottom: s.y + 0.2 * h });
  const free = (x: number, y: number) => x - HALF >= 24 && x + HALF <= w - 24 && y - HIGH >= TOP && y <= h - 24
    && !all.some((n) => hits({ left: x - HALF, right: x + HALF, top: y - HIGH, bottom: y }, n, -0.5));
  /** What the word must not lie on. */
  const says = (x: number, y: number, not: Box[]) => !word || !not.some((n) => hits({ left: x - word, right: x + word, top: y, bottom: y + WORD }, n, -0.5));
  // Straight on it, else the nearest place beside or above what is in the way.
  const xs = [s.x, Math.min(Math.max(s.x, 24 + HALF), w - 24 - HALF), ...all.flatMap((n) => [n.left - HALF, n.right + HALF, ...(word ? [n.left - word, n.right + word] : [])])].filter((x) => Math.abs(x - s.x) <= REACH.side - more);
  const ys = [Math.min(Math.max(s.y, TOP + HIGH), h - 24), ...all.flatMap((n) => [n.top, n.bottom + HIGH, ...(word ? [n.top - WORD] : [])])].filter((y) => y - s.y <= REACH.down - more && s.y - y <= REACH.up - more);
  let best: [number, number] | undefined, far = Infinity;
  // The word clear of everything. If that cannot be, at least of the aim.
  for (const not of word ? [all, [aim]] : [all]) if (!best) for (const x of xs) for (const y of ys) {
    const [dx, dy] = [Math.abs(x - s.x), y - s.y];
    if (dx > REACH.side - more || dy > REACH.down - more || -dy > REACH.up - more) continue;
    const d = dx + Math.abs(dy);
    if (d < far && free(x, y) && says(x, y, not)) [best, far] = [[x, y], d];
  }
  return best;
}
const TOP = 24;

/** Moves one sign: on its thing it sticks to it, and between the two places it glides. */
export class Mover {
  x = 0;
  y = 0;
  away = false;
  private share = 0;
  private free = 0;
  private off: [number, number] = [0, 0];
  private at: [number, number] = [0, 0];
  private rest: [number, number] = [0, 0];

  step(s: Spot | undefined, rest: [number, number], w: number, h: number, never: Box[], fresh: boolean, dt: number, word = 0): void {
    const on = s && onThing(s, w, h, never, !fresh && this.away, word);
    this.free = on ? this.free + dt : 0;
    if (fresh) [this.away, this.share, this.rest, this.off] = [!on, on ? 0 : 1, rest, on ? [on[0] - s!.x, on[1] - s!.y] : [0, 0]];
    else if (!on) this.away = true;
    else if (this.free > WAIT) this.away = false;
    if (on) {
      // It sticks to the thing; only how far beside it changes softly.
      const k = 1 - Math.exp(-25 * dt);
      this.off = [this.off[0] + (on[0] - s!.x - this.off[0]) * k, this.off[1] + (on[1] - s!.y - this.off[1]) * k];
      this.at = [s!.x + this.off[0], s!.y + this.off[1]];
    }
    this.share = Math.min(1, Math.max(0, this.share + (this.away ? dt : -dt) / GLIDE));
    const k = 1 - Math.exp(-25 * dt);
    this.rest = [this.rest[0] + (rest[0] - this.rest[0]) * k, this.rest[1] + (rest[1] - this.rest[1]) * k];
    const e = this.share * this.share * (3 - 2 * this.share);
    this.x = this.at[0] + (this.rest[0] - this.at[0]) * e;
    this.y = this.at[1] + (this.rest[1] - this.at[1]) * e;
  }
}

/** Where the parts, the words, the map and your own corner are now: no sign and no mark lies on them. */
export let words: Box[] = [];
const WORDS = ['#corner', '#chart', '#top', '#foot', '#status', '#as', '#prowl > .tell'];
/** Upright: the column under the map (upright.css), and the word WALK of the first lesson. */
const COLUMN = ['.stop', '.lamp', '.say', '.how.move > b'].map((b) => `#thumbs ${b}`);
let watch: ResizeObserver | undefined;

/** Reads them only when one of them changes, never in a picture. */
export function watchWords(): void {
  if (typeof ResizeObserver === 'undefined') return;
  watch?.disconnect();
  const all = [...WORDS, ...COLUMN].map((w) => document.querySelector(w)).filter((e): e is Element => !!e);
  const read = () => {
    words = all.filter((e) => innerHeight > innerWidth || !e.matches(COLUMN.join())).map((e) => e.getBoundingClientRect()).filter((r) => r.width > 4 && r.height > 4)
      .map((r) => ({ left: r.left - 6, right: r.right + 6, top: r.top - 6, bottom: r.bottom + 6 }));
  };
  watch = new ResizeObserver(read);
  for (const e of all) watch.observe(e);
  watch.observe(document.documentElement);
}

/** A mark of this size (half) that would lie on words goes just below them, or above when they are low on the screen. */
export function offWords(x: number, y: number, half: number, h: number): number {
  for (const n of words) if (x + half > n.left && x - half < n.right && y + half + 26 > n.top && y - half < n.bottom) y = n.top > h / 2 ? n.top - half - 28 : n.bottom + half + 2;
  return y;
}

/** Where a friend's face is big for a moment (portrait.ts), measured once as it opens. */
export const face: { box?: Box } = {};
/** A mark that would lie under it stands beside it, on the nearer side that is clear of the aim. */
export function offFace(x: number, y: number, half: number, w: number, h: number): number {
  const b = face.box;
  if (!b || x + half <= b.left || x - half >= b.right || y + half + 26 <= b.top || y - half >= b.bottom) return x;
  const free = [b.left - half - 4, b.right + half + 4].filter((n) => n > half && n < w - half && (Math.abs(n - w / 2) >= 70 || Math.abs(y - h / 2) >= 100));
  return free.sort((m, n) => Math.abs(m - x) - Math.abs(n - x))[0] ?? x;
}

/** The sign that is up right now, for the marks, which keep off it. */
export const up = { on: false, x: 0, y: 0 };
