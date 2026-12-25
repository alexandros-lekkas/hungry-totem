/**
 * Trees to climb up and hide in. Each is one more hiding place (`perch` in HIDING_SPOTS) at the foot of a grown tree beside a road.
 * Whoever is up there sits on a bough among the leaves with their boots hanging out; whoever hits the trunk brings them down.
 */
import { cos, hypot, sin } from './exact';
import { BOAT, CAMP, DECOR, HIDING_SPOTS, LOCKS, SIZE, clearLine, dist, fits, isBlocked, landHeight, pavedAt, slopeAt, type Decor, type Vec2 } from './island';
import { BODY, addDecor, type Rng } from './site';

/** Seconds up the boards. */
export const UP = 1.5;
/** Metres from the foot to the bough, at scale 1. */
export const SEAT = 2.95;
/** From the bark to the middle of whoever climbs, in metres. */
const OFF = 0.38;
/** Seconds the bough holds, and when it creaks. */
export const HOLDS = 25;
export const CREAKS = [15, 21];
/** Seconds from the blow until they are on their feet again, and until a new blow can hurt them. */
export const SPILL = 1.35;
export const SPARED = 1.95;

export const perchOf = (spot: number): Decor | undefined => (HIDING_SPOTS[spot]?.kind === 'perch' ? HIDING_SPOTS[spot] : undefined);
export const seatOf = (t: Decor) => t.y + SEAT * t.scale;
/** The middle of its trunk. */
export const trunkOf = (t: Decor): Vec2 => { const far = BODY.tree![0] * t.scale + OFF; return { x: t.x - sin(t.turn) * far, z: t.z - cos(t.turn) * far }; };

/** The tree to climb closest to a place. */
export function nearestTree(at: Vec2): Decor | undefined {
  let [best, far]: [Decor | undefined, number] = [undefined, Infinity];
  for (const h of HIDING_SPOTS) if (h.kind === 'perch' && dist(h, at) < far) [best, far] = [h, dist(h, at)];
  return best;
}

const ease = (k: number) => { const t = Math.max(0, Math.min(1, k)); return t * t * (3 - 2 * t); };
/** Up the trunk hand over hand, face to the bark, and round on the bough. movePlayer asks, so host and guests agree. */
export function rise(p: { hiding: number; y: number; yaw: number; poseTime: number }): void {
  const t = perchOf(p.hiding);
  if (!t) return;
  p.y = t.y + SEAT * t.scale * ease(p.poseTime / (UP - 0.2));
  p.yaw = t.turn + Math.PI * (1 - ease((p.poseTime - UP + 0.45) / 0.45));
}

/** The tree whose trunk a blow from here lands on, or -1. `far`: from middle to middle. */
export function trunkBefore(p: Vec2 & { y: number; aim: number }, far: number): number {
  let [best, found] = [far, -1];
  HIDING_SPOTS.forEach((h, i) => {
    if (h.kind !== 'perch' || Math.abs(h.x - p.x) > far + 1 || Math.abs(h.z - p.z) > far + 1) return;
    const t = trunkOf(h);
    const d = dist(t, p);
    if (d < best && Math.abs(h.y - p.y) < 2 && sin(p.aim) * (t.x - p.x) + cos(p.aim) * (t.z - p.z) > 0.5 * d) [best, found] = [d, i];
  });
  return found;
}

/** The tree whose trunk something flying through here touches, or -1. */
export const trunkAt = (o: Vec2 & { y: number }, wide: number): number => HIDING_SPOTS.findIndex((h) => h.kind === 'perch' && Math.abs(h.x - o.x) < 3 && Math.abs(h.z - o.z) < 3
  && o.y > h.y - 0.3 && o.y < seatOf(h) + 1 && dist(trunkOf(h), o) < BODY.tree![0] * h.scale + wide);

/** Boughs wear while somebody sits on them, and mend as slowly. `worn` is kept by the host, and by each page for the bar. Returns those that creak and that break. */
export function wear(worn: Map<number, number>, players: { hiding: number }[], dt: number): { creaks: number[]; breaks: number[] } {
  const [creaks, breaks]: number[][] = [[], []];
  for (const [i, was] of worn) if (!players.some((p) => p.hiding === i)) { if (was > dt) worn.set(i, was - dt); else worn.delete(i); }
  for (const { hiding: i } of players) {
    if (!perchOf(i)) continue;
    const was = worn.get(i) ?? 0;
    const now = Math.min(HOLDS, was + dt);
    worn.set(i, now);
    if (now >= HOLDS) breaks.push(i);
    else if (CREAKS.some((at) => was < at && now >= at)) creaks.push(i);
  }
  return { creaks, breaks };
}

/** Which trees: grown ones beside a road, room below on the side one falls to, far apart. Last of all, with luck of its own, so nothing else moves. */
export function hangBoards(rng: Rng): void {
  const some = DECOR.filter((o) => o.kind === 'tree' && o.scale >= 1 && o.scale < 1.36 && landHeight(o.x, o.z) > 0.8 && slopeAt(o.x, o.z) < 0.35 && dist(o, BOAT) > 32 && dist(o, CAMP) > 16)
    .map((o) => ({ o, luck: rng() })).sort((a, b) => b.luck - a.luck || a.o.x - b.o.x);
  const wanted = Math.max(4, Math.min(7, Math.round(SIZE / 34)));
  const taken: Vec2[] = [];
  for (const apart of [46, 32]) for (const { o } of some) {
    if (taken.length >= wanted) return;
    if (taken.some((t) => dist(t, o) < apart) || LOCKS.some((l) => dist(l, o) < 9) || HIDING_SPOTS.some((h) => dist(h, o) < 4)) continue;
    const far = BODY.tree![0] * o.scale + OFF;
    // The boards look at the road.
    let [turn, best] = [0, 0];
    for (let k = 0; k < 12; k++) {
      const a = k * 0.5236;
      const at = (d: number) => ({ x: o.x + sin(a) * d, z: o.z + cos(a) * d });
      const near = [4, 5.5, 7, 9].findIndex((d) => pavedAt(at(d).x, at(d).z) > 0.4);
      if (near < 0 || !free(o, at(far), o.scale) || ![1.6, 2.4, 3.2].every((d) => free(o, at(d), 0.3) && !isBlocked(at(d).x, at(d).z)) || !clearLine(at(1.6), at(5))) continue;
      if (5 - near > best) [best, turn] = [5 - near, a];
    }
    if (!best) continue;
    const at = { x: o.x + sin(turn) * far, z: o.z + cos(turn) * far };
    taken.push(o);
    // It stands straight, with its lowest bough over the boards (render/land.ts).
    o.turn = turn - Math.PI / 2;
    o.climb = true;
    addDecor('perch', at.x, at.z, o.scale, turn);
  }
}
/** Level with the foot of the tree, and nothing solid as high as somebody falls. */
const free = (o: Decor, at: Vec2, tall: number) => { const y = landHeight(at.x, at.z); return Math.abs(y - o.y) < 0.55 && y > 0.5 && fits({ ...at, y }, 0.34, tall * SEAT + 1.6) && hypot(at.x - o.x, at.z - o.z) > 0; };
