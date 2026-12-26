/**
 * What only this place has. Each big place says in landmarks.ts where its prize belongs; here a stand is put on the nearest free spot,
 * so that nothing is blocked by it, and at the start of a match the prize is laid on it. The same on every browser: no luck in it.
 */
import { cos, hypot, sin } from './exact';
import { GADGETS } from './gadgets';
import { REVEAL_TIME, type ItemKind, type World } from './game';
import { DECOR, LOOSE, SOLIDS, SPOTS, clearLine, floorAt, gapTo, landHeight, type Solid, type Spot, type Vec2 } from './island';
import { addDecor } from './site';

/** A kind for the pocket (GADGETS), or something that stands there itself. A name nobody has brought yet has no stand. */
export type PrizeKind = 'flare' | 'monkey' | 'walkie' | 'umbrella' | 'rod' | 'suit' | 'crackers' | 'drink' | 'coin' | 'hive' | 'cannon';
export interface Prize extends Vec2 {
  place: string;
  kind: PrizeKind;
  /** The top of its stand, or the ground where it stands by itself. */
  y: number;
  turn: number;
}
/** Of the island that is there now. */
export let STANDS: Prize[] = [];

/** How wide and how high the stand is. */
export const STAND = { r: 0.33, h: 0.5 };
/** It stands there itself, and nobody carries it off. */
export const FIXED: readonly PrizeKind[] = ['cannon'];

/** Whoever passes needs this much. A gap is either wide enough for that, or none at all. */
const PASS = [0.95, 0.75];
const CLOSE = 0.14;

/** Whether a stand fits here on this floor, and is in nobody's way. */
function fits(x: number, z: number, y: number, pass: number, solids: readonly Solid[], spots: readonly Spot[]): boolean {
  for (let i = 0; i < 9; i++) {
    const [px, pz] = i ? [x + cos(i * 0.7854) * 0.34, z + sin(i * 0.7854) * 0.34] : [x, z];
    if (Math.abs(floorAt(px, pz, y + 0.3, 0.05).y - y) > (i ? 0.16 : 0.08)) return false;
  }
  for (const o of solids) {
    if (o.y0 > y + 1.8 || o.y1 < y + 0.12) continue;
    const gap = gapTo(o, x, z) - STAND.r;
    if (gap < 0.02 || (gap > CLOSE && gap < pass)) return false;
  }
  if (LOOSE.some((o) => Math.abs(o.y - y) < 1.5 && hypot(o.x - x, o.z - z) < 1.1)) return false;
  for (const s of spots) {
    // Never before a door, nor where one lands coming through a window.
    for (const g of s.gaps) {
      const [a, b] = [sin(s.turn), cos(s.turn)];
      if (Math.abs(s.y + Math.max(g.y0, 0) - y) < 1.6 && hypot(s.x + g.x * b + g.z * a - x, s.z - g.x * a + g.z * b - z) < g.width / 2 + (g.y0 > 0.5 ? 0.4 : 0.75)) return false;
    }
    if (s.climbs?.some((c) => [c.top, c.foot].some((o) => Math.abs(o.y - y) < 1 && hypot(o.x - x, o.z - z) < 1.5))) return false;
    if (s.corner && Math.abs(s.corner.y - y) < 1 && hypot(s.corner.x - x, s.corner.z - z) < 2.6) return false;
    if (s.loft?.some((o) => Math.abs(o.y - y) < 1 && hypot(o.x - x, o.z - z) < 0.8)) return false;
  }
  return true;
}

/** An island without any. */
export const noStands = (): void => { STANDS = []; };

/** Once everything else stands. Solids have to be in their index before, and again afterwards. */
export function placeStands(): void {
  STANDS = [];
  for (const s of SPOTS) {
    const { prize } = s;
    if (!prize) continue;
    if (FIXED.includes(prize.kind)) {
      STANDS.push({ place: s.kind, ...prize });
      continue;
    }
    // Not brought along yet.
    if (!Object.hasOwn(GADGETS, prize.kind)) continue;
    const solids = SOLIDS.filter((o) => gapTo(o, prize.x, prize.z) < 6);
    const spots = SPOTS.filter((o) => hypot(o.x - prize.x, o.z - prize.z) < 34);
    // A narrower way past it will do where there is no better spot.
    search: for (const pass of PASS) for (let r = 0; r < 3.4; r += 0.15) {
      for (let k = 0; k < (r ? 16 : 1); k++) {
        const [x, z] = [prize.x + cos(k * 0.3927) * r, prize.z + sin(k * 0.3927) * r];
        const y = prize.y ?? floorAt(x, z, landHeight(x, z) + 0.4, 0.1).y;
        if (!fits(x, z, y, pass, solids, spots) || (r > 0.5 && !clearLine({ x, z, y }, { x: prize.x, z: prize.z, y }))) continue;
        addDecor('stand', x, z, 1, prize.turn, y);
        STANDS.push({ place: s.kind, kind: prize.kind, x, z, y: y + STAND.h, turn: prize.turn });
        break search;
      }
    }
  }
}

/** Nothing else is laid against a stand: it would stick in it, and one would take the wrong thing. */
export const besideStand = (p: Vec2): boolean => STANDS.some((s) => hypot(p.x - s.x, p.z - s.z) < 1.3);

/** One on every stand, when a match begins. A pair lies side by side. */
export function layPrizes(add: (kind: ItemKind, at: Vec2 & { y: number }, turn: number) => void): void {
  for (const s of STANDS) {
    if (FIXED.includes(s.kind)) continue;
    for (const side of s.kind === 'walkie' ? [-0.15, 0.15] : [0]) add(s.kind as ItemKind, { x: s.x + cos(s.turn) * side, y: s.y, z: s.z - sin(s.turn) * side }, s.turn);
  }
}

type Start = Vec2 & { y: number; yaw: number };
/** Two or three steps from the bees' nest, or from the umbrella where there is none, and facing it: where it is `ok`, and rather where it is `good` too. */
export function besidePrize(ok: (at: Start) => boolean, good: (at: Start) => boolean): Start | undefined {
  const s = STANDS.find((o) => o.kind === 'hive') ?? STANDS.find((o) => o.kind === 'umbrella');
  if (!s) return undefined;
  const foot = s.y - STAND.h;
  let some: Start | undefined;
  // Rather from its front, where the camera has room. Straight ahead one's own back would cover it, so one looks a little past it.
  for (let k = 0; k < 16; k++) for (const far of [2.6, 2, 2.3, 3.2]) {
    const turn = s.turn + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.3927;
    const [x, z] = [s.x + sin(turn) * far, s.z + cos(turn) * far];
    const at = { x, z, y: floorAt(x, z, foot + 0.4, 0.2).y, yaw: Math.atan2(s.x - x, s.z - z) + 0.3 };
    if (Math.abs(at.y - foot) < 0.4 && clearLine(at, { x: s.x + sin(turn) * 0.6, z: s.z + cos(turn) * 0.6, y: foot }) && ok(at)) {
      if (good(at)) return at;
      some ??= at;
    }
  }
  return some;
}

/** Whether something of its own still lies on this stand. */
export const stocked = (w: Pick<World, 'items'>, s: Prize): boolean => FIXED.includes(s.kind)
  || w.items.some((i) => (i.kind as string) === s.kind && i.holder === -1 && i.stuck <= 0 && Math.abs(i.y - s.y) < 0.6 && hypot(i.x - s.x, i.z - s.z) < 0.6);

/** For so long computers leave the stands to whoever plays for real: climbing up to an empty one is no fun. */
export const SPARED = 180;
/** Whether it still lies on its stand and is meant for a friend. What somebody has dropped elsewhere is anybody's. */
export const spared = (w: World, i: Vec2 & { y: number }): boolean => w.time < REVEAL_TIME + SPARED
  && w.players.some((q) => !q.bot && q.role !== 'killer' && (q.status === 'up' || q.status === 'down'))
  && STANDS.some((s) => Math.abs(i.y - s.y) < 0.6 && hypot(i.x - s.x, i.z - s.z) < 0.6);

/** Tests ask which stands were left out. */
export const wanted = (): number => SPOTS.filter((s) => s.prize && (FIXED.includes(s.prize.kind) || Object.hasOwn(GADGETS, s.prize.kind))).length;
export const standing = (): number => DECOR.filter((o) => o.kind === 'stand').length;
