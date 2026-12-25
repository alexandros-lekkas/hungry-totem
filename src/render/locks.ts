/**
 * Which points of a body hang loose, and how what they hang on swings (hair.ts does the swinging). The worker that unpacks bodies
 * (shapes.worker.ts) hands them to their locks, so nothing here may need three.js.
 */
import type { Mould } from './mould';

const { abs, max, min, sqrt } = Math;
export const [HEAD, CHEST] = [2, 1];
/** The first of their bones: front, back, left, right and top of the head, then the same without the top round the chest. */
export const LOCK = 24;
export const LOCKS = 9;
/** Sunglasses pushed up, on the bone that was all the hair before there were locks: a cap or a bowl goes over them, and then person.ts takes them off. */
export const GLASSES = 14;
const PUSHED_UP = ['1', '5'];
/** What a bone hangs on, for whoever measures a body: a lock is part of the head or the chest, and so are glasses. */
export const heldBy = (bone: number): number => (bone < LOCK ? (bone === GLASSES ? HEAD : bone) : bone < LOCK + 5 ? HEAD : CHEST);

export const step = (a: number, b: number, v: number) => { const t = max(0, min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
/** What a part is made of, as in stuff.ts. */
const [WOOD, SKIN, CLOTH, LEATHER, METAL, DARK, HAIR, GLOSS] = [0, 1, 2, 3, 4, 5, 6, 7];

export interface Hang {
  /** How quickly it swings, in radians a second, and how soon that ends: 1 is without a swing back. */
  quick: number;
  calm: number;
  /** No point ever goes further than this, in metres. */
  far: number;
  /** How much of its way it goes sideways, up, down, and towards the body. */
  side: number;
  /** How much harder than it is each start, stop and step pulls at it. */
  kick: number;
  /** And how much harder still up and down, and to the side: this is what bounces on a run. */
  bounce?: number;
  sway?: number;
  /** Long hair, by how far its ends are below where it hangs from, and how high over the neck that is, in metres: it swings and keeps its length. */
  long?: number;
  hinge?: number;
  /** How much of what throws long hair up lets it swing out. */
  flare?: number;
  /** Up times far stays under two thirds of the length on which it gets loose, or hair thrown up folds inside out. */
  up: number;
  down: number;
  in: number;
  /** How much of it goes out at the back, where a rucksack may be. */
  back?: number;
  /** How far from the skin all of it is free, in metres. Without this only hair is held, up to FREE. */
  free?: number;
  /** Something flat that sticks out, like a brim: pressed towards the body it folds up, by this much. */
  fold: number;
  /** How loose a point is, 0 to 1: where it is, how far from the middle, what it is made of and how red. */
  loose: (x: number, y: number, z: number, r: number, kind: number, red: boolean) => number;
}
const CURLS = { quick: 9, calm: 0.2, far: 0.2, side: 1, kick: 1.5, up: 0.8, down: 0.3, in: 0.08, fold: 0 };
const BRIM = { quick: 11, calm: 0.17, far: 0.15, side: 0.1, kick: 1.5, up: 1, down: 0.6, in: 1, fold: 0.7 };
const STRING = { quick: 10, calm: 0.2, far: 0.13, side: 1, kick: 1.3, up: 0.6, down: 0, in: 0, fold: 0 };

/** By look: what hangs from the head, and what from the chest. Heights are those of the finished bodies. */
export const STYLES: Record<string, [head?: Hang, chest?: Hang]> = {
  // Short curls over a headband.
  0: [{ ...CURLS, quick: 12, far: 0.13, loose: (_x, y, _z, _r, kind) => (kind === HAIR ? 0.7 * step(1.53, 1.67, y) : 0) }],
  // A stiff cut with glasses in it.
  1: [{ ...CURLS, quick: 18, calm: 0.35, far: 0.05, loose: (_x, y, z, _r, kind) => (kind === HAIR ? 0.5 * step(1.6, 1.7, y) * step(0.02, -0.06, z) : 0) }],
  2: [{ ...BRIM, quick: 10, far: 0.2, loose: (_x, _y, z, r, kind) => (kind === CLOTH ? step(0.19, 0.37, r) * (z > 0 ? 1 - 0.45 * step(0, 0.2, z) : 1) : 0) }],
  3: [{ ...BRIM, quick: 16, far: 0.04, loose: (_x, _y, z, _r, kind) => (kind === CLOTH ? step(0.24, 0.35, z) : 0) },
    { ...STRING, loose: (_x, y, z, _r, kind) => (kind === METAL || kind === LEATHER ? step(0.99, 0.87, y) * step(0.1, 0.17, z) : 0) }],
  4: [{ ...BRIM, quick: 13, far: 0.12, free: 0.075, up: 0.3, down: 0.4, loose: (_x, y, _z, r, kind) => (kind === CLOTH ? step(0.165, 0.22, r) * step(1.6, 1.54, y) : 0) },
    { ...STRING, quick: 9, calm: 0.25, far: 0.08, loose: (_x, y, z, _r, kind) => (kind === METAL || kind === LEATHER || kind === GLOSS ? step(1.19, 1.045, y) * step(0.04, 0.16, z) : 0) }],
  // The big grey head of curls, all of it but where the visor sits.
  5: [{ ...CURLS, quick: 12, calm: 0.15, kick: 2.2, bounce: 2.2, sway: 5, far: 0.33, long: 0.45, hinge: 0.5, in: 0.6, loose: (x, y, z, _r, kind) => (kind === HAIR ? (0.45 + 0.55 * step(1.45, 1.1, y)) * step(0.1, -0.06, z - 0.35 * max(0, abs(x) - 0.2)) : 0) }],
  // Curls under a cap: tight where it holds them. The peak is stiff.
  6: [{ ...CURLS, quick: 15, calm: 0.13, kick: 2, bounce: 3, sway: 1.2, far: 0.34, up: 0.5, down: 0.6, back: 0.12, loose: (_x, y, z, _r, kind) => (kind === HAIR ? step(1.27, 1, y) * step(0.1, -0.06, z) : 0) },
    { ...STRING, quick: 12, calm: 0.25, far: 0.08, up: 1, loose: (_x, y, z, _r, kind, red) => (kind === CLOTH && red ? step(0.84, 0.69, y) * step(0.08, 0.15, z) : 0) }],
  // The end of a beard, and the tip of the woollen hat.
  7: [{ ...CURLS, quick: 11, far: 0.11, loose: (_x, y, z, _r, kind) => (kind === HAIR ? 0.8 * step(1.12, 0.99, y) * step(0, 0.12, z) : kind === CLOTH ? step(1.6, 1.76, y) : 0) },
    { ...STRING, loose: (x, y, z, _r, kind) => (kind === LEATHER && abs(x) < 0.11 && z > 0.12 ? step(0.92, 0.78, y) * step(0.7, 0.74, y) : 0) }],
  // No hair: a small hat on a string, and the ruff.
  clown: [{ ...CURLS, quick: 13, calm: 0.16, far: 0.08, down: 0, loose: (x, y, _z, _r, kind) => (kind === CLOTH && x > -0.02 ? step(1.71, 1.86, y) : 0) },
    { ...BRIM, quick: 11, far: 0.16, down: 0.1, side: 0.2, loose: (_x, y, _z, r, kind) => (kind === CLOTH && y > 1.19 && r < 0.36 ? step(0.17, 0.29, r) : 0) }],
  // Hair to the shoulders and a beard to the chest, with all that grows in them.
  hermit: [{ ...CURLS, quick: 7.5, calm: 0.15, kick: 1.8, bounce: 2.2, sway: 1, far: 0.5, long: 0.42, hinge: 0.04, in: 0.15, flare: 0.5, free: 0.16, loose: (_x, y, z, _r, kind) => (kind === SKIN || kind === DARK ? 0 : z > 0.1 ? step(1.36, 1, y) : step(1.52, 1.12, y)) }],
  // The point of a hood, and the turns of a rope.
  fisherman: [{ ...CURLS, quick: 10, far: 0.12, in: 0.6, loose: (_x, y, z, _r, kind) => (kind === CLOTH ? step(1.5, 1.72, y) * step(0.24, 0.05, z) : 0) },
    { ...STRING, quick: 9, calm: 0.22, far: 0.11, loose: (_x, y, _z, r, kind) => (kind === WOOD ? step(1.25, 0.85, y) * step(0.2, 0.28, r) : 0) }],
};

/** Hair stays where it meets the skin, and is free this far from it, in metres. The skin under it is cut away: hair that slid off would leave a hole. */
const [ROOTS, FREE] = [0.012, 0.16];

/** How far a point is from the skin of the head, up to FREE. */
function skinOf(m: Mould): (x: number, y: number, z: number) => number {
  const { position: at, color, skinIndex: bone, skinWeight: much } = m;
  const cells = new Map<number, number[]>();
  const cell = (v: number) => Math.floor(v / FREE) + 50;
  for (let i = 0, n = 0; n < color.length; i++, n += 4) {
    if (Math.floor(color[n + 3] / 2 + 0.02) !== SKIN) continue;
    let head = 0;
    for (let k = n; k < n + 4; k++) if (heldBy(bone![k]) === HEAD) head += much![k];
    if (head < 0.5) continue;
    const key = (cell(at[i * 3]) * 100 + cell(at[i * 3 + 1])) * 100 + cell(at[i * 3 + 2]);
    const list = cells.get(key);
    if (list) list.push(i * 3); else cells.set(key, [i * 3]);
  }
  return (x, y, z) => {
    let best = FREE * FREE;
    for (let a = cell(x) - 1; a <= cell(x) + 1; a++) for (let b = cell(y) - 1; b <= cell(y) + 1; b++) for (let c = cell(z) - 1; c <= cell(z) + 1; c++) {
      for (const i of cells.get((a * 100 + b) * 100 + c) ?? []) best = min(best, (at[i] - x) ** 2 + (at[i + 1] - y) ** 2 + (at[i + 2] - z) ** 2);
    }
    return sqrt(best);
  };
}

/** Hands the loose points of a body to its locks. The body keeps its shape: they take only what the head or the chest had. */
export function hang(key: string, m: Mould): void {
  const [bone, much, at, color] = [m.skinIndex, m.skinWeight, m.position, m.color];
  if (!bone || !much) return;
  const styles = STYLES[key] ?? [];
  const toSkin = skinOf(m);
  const has = [0, 0];
  const take = [0, 0];
  for (let i = 0, n = 0; n < bone.length; i++, n += 4) {
    has[0] = has[1] = 0;
    for (let k = n; k < n + 4; k++) {
      if (bone[k] >= 14) bone[k] = heldBy(bone[k]);
      if (bone[k] === HEAD) has[0] += much[k];
      else if (bone[k] === CHEST) has[1] += much[k];
    }
    const [x, y, z, red] = [at[i * 3], at[i * 3 + 1], at[i * 3 + 2], color[n]];
    const r = sqrt(x * x + z * z);
    if (y > 1.3 && PUSHED_UP.includes(key) && Math.floor(color[n + 3] / 2 + 0.02) === GLOSS) for (let k = n; k < n + 4; k++) if (bone[k] === HEAD) bone[k] = GLASSES;
    for (const on of [0, 1]) take[on] = has[on] > 0.05 && styles[on] ? has[on] * styles[on].loose(x, y, z, r, Math.floor(color[n + 3] / 2 + 0.02), red > 0.35 && color[n + 1] < red * 0.5) : 0;
    const free = styles[0]?.free ?? (Math.floor(color[n + 3] / 2 + 0.02) === HAIR ? FREE : 0);
    if (take[0] >= 0.004 && free) take[0] *= step(ROOTS, free, toSkin(x, y, z));
    // Most points stay as they are.
    if (take[0] < 0.004 && take[1] < 0.004) continue;
    const row = new Map<number, number>();
    for (let k = n; k < n + 4; k++) if (much[k] > 0) row.set(bone[k], (row.get(bone[k]) ?? 0) + much[k]);
    for (const on of [0, 1]) {
      const loose = take[on];
      if (loose < 0.004) continue;
      row.set(on ? CHEST : HEAD, has[on] - loose);
      // By how far round it is. Over the middle of the head there is no front and back.
      const top = on ? 0 : step(0.14, 0.05, r);
      const [a, b] = r > 1e-4 ? [(x / r) ** 2, (z / r) ** 2] : [0, 1];
      const from = on ? LOCK + 5 : LOCK;
      row.set(z > 0 ? from : from + 1, loose * (1 - top) * b);
      row.set(x > 0 ? from + 2 : from + 3, loose * (1 - top) * a);
      if (top > 0) row.set(from + 4, loose * top);
    }
    const list = [...row].filter(([, w]) => w > 0).sort((a, b) => b[1] - a[1]).slice(0, 4);
    const all = list.reduce((sum, [, w]) => sum + w, 0);
    for (let k = 0; k < 4; k++) {
      bone[n + k] = list[k]?.[0] ?? 0;
      much[n + k] = (list[k]?.[1] ?? 0) / all;
    }
  }
}
