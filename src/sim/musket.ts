/**
 * The old musket: one ball, one bang the whole island hears, and whoever it hits is out for a moment, killer or friend.
 * It never costs a heart. Pure logic. game.ts asks here; the fuse burns in `movePlayer`, so a guest's own hands need no
 * answer from the host.
 */
import type { Item, Player, World } from './game';
import { CAMP, DOCK, PLACES, SPARE, clamp, dist, floorAt, landHeight, makeRng, movable, gapTo, solidsAt, type Vec2 } from './island';
import { cos, sin } from './exact';
import { AIMS, FUSE, JOLT, Pose, heightOf, radiusOf, climbing, type Input } from './move';
import { spotFor, unsteady } from './arrive';
import { gripped } from './bored';

type Spot = Vec2 & { y: number };

/** Stunned, his eyes are nearly out, and come on again this many seconds before he gets up. */
export const WAKES = 0.95;
/** How far a ball flies. */
export const RANGE = 25;
/** The killer is on one knee this long, and then cannot be knocked over again for a while. */
export const KNEEL = 3.5;
export const HARDENED = 6;
/** A friend is out this long: flat on the ground at first, then sitting there with a spinning head. */
export const FLOORED = 2.5;
export const FLAT = 0.9;
/** Standing still this long loads it again. The first moment only looks like standing still. */
export const RAM = 4;
const SETTLE = 0.4;
/** Powder horns on the island: one more shot each. */
export const HORNS = 2;
/** People on a slow line shoot at what they saw. Not at what was there longer ago than this, in ticks. */
export const LATE = 15;
/** From the hip the ball goes up to this far beside the dot, in radians: sure at a few steps, a gamble at twenty metres. Aimed it goes where the dot is. */
export const SPREAD = 0.05;
/** A ball is not much, but a miss by a hair feels like a mistake of the game. */
const BALL = 0.12;

const SIGHTS = ['Shipwreck', 'Lighthouse', 'Radio Tower', 'Ruins', 'Temple', 'Chapel', 'Lookout', 'Old Hotel'];

export const isGun = (i: { kind: string } | undefined): boolean => i?.kind === 'musket';
export const gunOf = (w: { items: Item[] }, p: { carry: number }): Item | undefined => (isGun(w.items[p.carry]) ? w.items[p.carry] : undefined);

/**
 * Brings it up to the cheek while the hands hold on (`grab`), and down again. Asked after every `movePlayer` by the host and by the
 * shooter's own browser, with the same answer. An empty one comes up too. A jump, a fall, water or a blow takes it down.
 */
export function raise(w: { items: Item[]; phase: string }, p: Player, input: Input): void {
  // The kick of the shot itself does not.
  const steady = p.stun <= 0 || (p.fuse < 0 && p.stun <= JOLT);
  // Once lit it stays up until the ball is out: letting go right after the click must not spoil the shot.
  const can = (input.grab || (p.fuse > 0 && p.grip === AIMS)) && p.role !== 'killer' && !!gunOf(w, p) && w.phase === 'play' && p.status === 'up' && steady && p.limp <= 0 && p.hiding < 0 && p.heldBy < 0
    && (p.grounded || p.coyote > 0) && (p.pose === Pose.stand || p.pose === Pose.low);
  if (can) {
    p.grip = AIMS;
    p.tilt = input.pitch;
  } else if (p.grip === AIMS) p.grip = -1;
}

/** What to picture when the trigger or the sights cannot help. */
export function gunBlock(gun: Item, p: Player): 'waves' | 'powder' | 'wait' | undefined {
  if (p.pose === Pose.swim || gun.wet) return 'waves';
  if (!gun.loaded) return p.powder > 0 ? 'wait' : 'powder';
}

/** Lights the fuse. Asked by the host and by the shooter's own browser, with the same answer. */
export function light(w: { items: Item[]; phase: string }, p: Player, input: Input): boolean {
  if (!input.act || p.fuse !== 0 || !gunOf(w, p)?.loaded || w.phase !== 'play') return false;
  // The killer has no patience for such things. He can only take it away.
  if (p.role === 'killer' || p.status !== 'up' || p.stun > 0 || p.limp > 0 || p.hiding >= 0) return false;
  if (p.pose !== Pose.stand && p.pose !== Pose.low) return false;
  p.fuse = FUSE;
  return true;
}

/** Where a ball stops: a wall, a trunk, a crate or the ground. */
export function flight(from: Spot, to: Spot): number {
  const [dx, dy, dz] = [to.x - from.x, to.y - from.y, to.z - from.z];
  const long = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
  for (let d = 0; d < long; d += 0.15) {
    const [x, y, z] = [from.x + (dx * d) / long, from.y + (dy * d) / long, from.z + (dz * d) / long];
    if (landHeight(x, z) > y) return d;
    for (const list of [solidsAt(x, z), movable]) for (const o of list) if (o.y0 < y && o.y1 > y && gapTo(o, x, z) < 0) return d;
  }
  return long;
}

export interface Shot { from: Spot; to: Spot; hit: number }

export class Musket {
  /** Where everybody was in the last moments, newest last: x, y, z for each. */
  private trail: number[][] = [];
  /** How many ticks behind each player's picture is. Told by the session. */
  readonly late = new Map<number, number>();
  /** When the killer was last hit. */
  struck = -99;
  /** Which way the shot came from, for each friend who was hit: that is where they look when they sit up. */
  readonly blame = new Map<number, number>();

  /** He was shot a moment ago: until he has got his breath back nothing else puts him out. */
  firm(w: World): boolean {
    return w.time < this.struck + KNEEL + HARDENED;
  }

  /** Lays it and the horns out. They have their own luck, taken from the island: what else is where does not change. */
  static lay(w: World, parts: Item[], add: (kind: 'musket' | 'powder', at: Spot) => void): void {
    const rng = makeRng((w.map ^ 0x6d75736b) >>> 0);
    const all = [...PLACES.filter((p) => p !== DOCK && p !== CAMP).map((p) => ({ x: p.x, z: p.z, name: p.name, room: Math.max(6, p.flat * 0.6) })),
      ...SPARE.filter((o) => o.kind !== 'Islet').map((o) => ({ x: o.x, z: o.z, name: o.kind, room: o.r + 2 }))];
    // The start and the ways everybody takes anyway: from the boat to each part.
    const beaten = (q: Vec2) => Math.min(dist(q, DOCK) - 12, ...parts.map((i) => aside(q, DOCK, i)), ...w.players.map((p) => dist(p, q)));
    const taken: Vec2[] = [];
    const lie = (kind: 'musket' | 'powder', list: typeof all, gap: number) => {
      const ranked = list.map((p) => ({ p, d: Math.min(45, beaten(p)) + Math.min(gap, ...taken.map((o) => dist(o, p))) + rng() * 14 }));
      ranked.sort((a, b) => b.d - a.d || a.p.x - b.p.x);
      for (const { p } of ranked) {
        let at = spotFor(p, p.room, rng);
        for (let i = 0; i < 9 && at && unsteady(at, w.props); i++) at = spotFor(p, p.room, rng);
        if (!at) continue;
        taken.push(p);
        return add(kind, at);
      }
      const { p } = ranked[0];
      add(kind, { x: p.x, z: p.z, y: floorAt(p.x, p.z, landHeight(p.x, p.z) + 0.5, 0.3).y });
    };
    const sights = all.filter((p) => SIGHTS.includes(p.name));
    lie('musket', sights.length > 2 ? sights : all, 0);
    for (let i = 0; i < HORNS; i++) lie('powder', all, 60);
  }

  /** Once a tick, after everybody has moved. */
  step(w: World): void {
    // To the millimetre: it is part of every saved match.
    this.trail.push(w.players.flatMap((p) => [p.x, p.y, p.z].map((v) => Math.round(v * 1000) / 1000)));
    if (this.trail.length > LATE + 1) this.trail.shift();
  }

  /** Loads by itself while its holder stands still. Gives the word when something is heard. */
  load(w: World, p: Player, dt: number): 'ram' | 'loaded' | undefined {
    const gun = gunOf(w, p);
    const can = gun && !gun.loaded && p.powder > 0 && p.fuse === 0 && p.role !== 'killer' && p.status === 'up' && p.stun <= 0 && p.limp <= 0
      && p.speed < 0.4 && p.grounded && p.pose !== Pose.swim && p.heldBy < 0 && p.grip !== AIMS;
    if (!can) {
      p.ram = 0;
      return undefined;
    }
    const was = p.ram;
    p.ram += dt;
    if (p.ram >= RAM + SETTLE) {
      p.ram = 0;
      p.powder--;
      gun.loaded = true;
      gun.wet = false;
      return 'loaded';
    }
    return was < SETTLE && p.ram >= SETTLE ? 'ram' : undefined;
  }

  /** The ball, from the shooter's eyes along the dot. From behind, input.ts has turned the aim to what is under it. */
  fire(w: World, p: Player, input: Input): Shot {
    const from = { x: p.x, y: p.y + (p.pose === Pose.low ? 0.72 : 1.5), z: p.z };
    let { yaw, pitch } = input;
    if (p.grip !== AIMS) {
      // Only the host fires, so nobody has to guess it. The same match gives the same shot.
      const rng = makeRng((w.map ^ Math.round(w.time * 60)) >>> 0);
      const [way, off] = [rng() * 6.283, Math.sqrt(rng()) * SPREAD];
      yaw += cos(way) * off;
      pitch += sin(way) * off;
    }
    const flat = cos(pitch);
    const [dx, dy, dz] = [sin(yaw) * flat, -sin(pitch), cos(yaw) * flat];
    const end = (d: number) => ({ x: from.x + dx * d, y: from.y + dy * d, z: from.z + dz * d });
    let far = flight(from, end(RANGE));
    let hit = -1;
    const then = this.trail.at(-1 - clamp(Math.round(this.late.get(p.id) ?? 0), 0, this.trail.length - 1));
    for (const q of w.players) {
      if (q === p || q.status !== 'up' || q.hiding >= 0 || q.limp > 0 || gripped(q)) continue;
      const at = then ? { x: then[q.id * 3], y: then[q.id * 3 + 1], z: then[q.id * 3 + 2] } : q;
      // Whoever has just been put somewhere else was not on the way there.
      const o = dist(at, q) > 6 ? q : at;
      const d = meets(from, [dx, dy, dz], o, radiusOf(q) + BALL, q.pose === Pose.stand || q.pose === Pose.kick || climbing(q) || q.pose === Pose.swim ? heightOf(q) : 0.9);
      if (d < far) [far, hit] = [d, q.id];
    }
    return { from, to: end(far), hit };
  }
}

/** How far along the line it meets an upright body, or Infinity. */
function meets(from: Spot, [dx, dy, dz]: number[], o: Spot, r: number, tall: number): number {
  const [x, z] = [from.x - o.x, from.z - o.z];
  const a = dx * dx + dz * dz;
  const b = x * dx + z * dz;
  const c = x * x + z * z - r * r;
  const root = b * b - a * c;
  if (a < 1e-6 || root < 0) return Infinity;
  const leaves = (-b + Math.sqrt(root)) / a;
  if (leaves < 0) return Infinity;
  const enters = Math.max(0, (-b - Math.sqrt(root)) / a);
  const [y0, y1] = [from.y + dy * enters, from.y + dy * leaves];
  const [low, high] = [o.y - BALL, o.y + tall + BALL];
  if (y0 >= low && y0 <= high) return enters;
  // Over the head or under the feet at first, and into them before it is past.
  const edge = y0 > high ? high : low;
  return (y0 > high ? y1 <= high : y1 >= low) ? (edge - from.y) / dy : Infinity;
}

/** How far a place lies off the straight way between two others. */
function aside(q: Vec2, a: Vec2, b: Vec2): number {
  const [x, z] = [b.x - a.x, b.z - a.z];
  const t = clamp(((q.x - a.x) * x + (q.z - a.z) * z) / (x * x + z * z || 1), 0, 1);
  return dist(q, { x: a.x + x * t, z: a.z + z * t });
}
