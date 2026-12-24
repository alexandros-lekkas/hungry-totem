/**
 * Everybody makes the same gestures, each in their own way. It hangs on the body and on nothing else: whoever borrows a
 * face (sim/gimmick.ts) moves like its owner, and no browser is told more than it can see.
 */
export interface Manner {
  /** How far arms and hips swing, and how high a hand is raised. */
  big: number;
  high: number;
  /** How fast they repeat it, and how many times an arm goes round for `come`. */
  quick: number;
  rounds: number;
  /** The back: bent forward, or (less than nothing) chest out. */
  stoop: number;
  /** What the other hand does meanwhile. */
  free: '' | 'run' | 'flex' | 'hat' | 'hip' | 'elbow' | 'back' | 'both' | 'pocket';
  /** What the legs do: run on the spot, jump, roll like a deck, or bob in the knees. */
  legs: '' | 'run' | 'jump' | 'roll' | 'bob';
  /** Counts of the music for each pose of the dance. */
  counts: 1 | 2;
}
const PLAIN: Manner = { big: 1, high: 1, quick: 1, rounds: 3, stoop: 0, free: '', legs: '', counts: 1 };
const PEOPLE: Partial<Manner>[] = [
  // The jogger cannot stand still.
  { quick: 1.2, rounds: 4, free: 'run', legs: 'run' },
  // The bodybuilder shows an arm whenever he has one to spare.
  { big: 1.15, quick: 0.8, stoop: -0.14, free: 'flex' },
  // The tourist is shy, and holds on to the big hat.
  { big: 0.7, high: 0.78, stoop: 0.1, free: 'hat' },
  // The lifeguard is on duty: straight, a fist on the hip.
  { big: 0.85, stoop: -0.1, free: 'hip' },
  // The sunburnt dad dances like a dad: elbows in, all from the knees.
  { big: 0.9, stoop: -0.05, free: 'elbow', legs: 'bob' },
  // Grandma has a back to think of. She holds it, and takes her time.
  { big: 0.55, high: 0.7, quick: 0.7, rounds: 2, stoop: 0.26, free: 'back', counts: 2 },
  // The camper is the youngest: with both arms, and jumping.
  { quick: 1.25, rounds: 4, free: 'both', legs: 'jump' },
  // The fisher stands as on a deck, a hand in the pocket.
  { big: 1.1, quick: 0.65, rounds: 2, free: 'pocket', legs: 'roll', counts: 2 },
];
/** By the name of the body. Killers have none of these: theirs are slow enough as they are. */
export const mannerOf = (body: string): Manner => ({ ...PLAIN, ...(body.length === 1 ? PEOPLE[Number(body)] : {}) });

/** When somebody says something with an emote: from and to in seconds after it begins, and how wide the mouth goes. */
type Word = readonly [number, number, number];
/** The middle of each round of the arm in `come`. */
const calls = (rounds: number): Word[] => Array.from({ length: rounds }, (_, i) => 0.23 + (1.89 * (i + 0.5)) / rounds).map((at, i) => [at, at + 0.2, i ? 0.7 : 1]);
/** A voice for the emotes can start on the same times. Shushing and shivering go through closed lips, and a dance has its own face. */
export function words(body: string, emote: number): readonly Word[] {
  if (body.length > 1) return [];
  if (emote === 1) return [[0.3, 0.62, 1]];
  if (emote === 2) return [[0.28, 0.5, 0.9], [1.42, 1.6, 0.6]];
  if (emote === 3) return CALLS[mannerOf(body).rounds] ??= calls(mannerOf(body).rounds);
  if (emote === 5) return [[0.7, 0.85, 0.5], [1.2, 1.4, 0.6]];
  if (emote === 7) return [[0.6, 1, 0.7]];
  return [];
}
const CALLS: Word[][] = [];
/** How far open the mouth is for it, `t` seconds in. */
export const speaks = (body: string, emote: number, t: number): number => { for (const [from, to, much] of words(body, emote)) if (t >= from && t < to) return much; return 0; };
