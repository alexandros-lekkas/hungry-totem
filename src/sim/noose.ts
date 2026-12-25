/**
 * Rope loops under the leaves of the roads, from the third match somebody plays (nights.ts). A young tree is bent down over each and tied to it.
 * Whoever steps into one goes up by one foot and hangs there upside down, with empty hands. Tapping Space frees them after a while, a friend at once.
 * The killer hangs as well, for a shorter time. It costs nobody a heart, closes no way, and is spent afterwards.
 *
 * For the rules the body stays where it stands, held as in the Hermit's snare (`snared`): only the picture lifts it.
 * `world.nooses` is sent as text when one of them goes off. Only the host runs `Nooses`.
 */
import { cos, sin } from './exact';
import { isLocked, type Game, type Player, type World } from './game';
import { BOAT, BRIDGES, CAMP, DOCK, FALLS, LOCKS, ROADS, STREAMS, TRAILS, clamp, dist, gapTo, isBlocked, landHeight, makeRng, solidsAt, type Vec2 } from './island';

export interface Noose extends Vec2 {
  y: number;
  /** Which way the tree stands from the loop. */
  turn: number;
  /** When it went off, or 0, and who hung in it, or -1. */
  off: number;
  who: number;
}

/** From the loop to the foot of its tree. */
export const TREE = 2.8;
/** Seconds until the rope gives by itself. Every tap takes 0.3 off. */
export const HANGS = 12;
export const HANGS_KILLER = 5;
const REACH = 0.7;
/** From one to the next. */
const APART = 22;
/** Long enough to come down and get up. */
const DAZED = 0.5;

/** The one this player hangs in. */
export const nooseOf = (world: Pick<World, 'nooses'>, p: Pick<Player, 'id' | 'snared'>): Noose | undefined =>
  p.snared > 0 ? world.nooses?.find((n) => n.who === p.id) : undefined;

/** Level, and nothing stands within this far. */
function open(at: Vec2, y: number, r: number): boolean {
  if (solidsAt(at.x, at.z).some((o) => gapTo(o, at.x, at.z) < r)) return false;
  for (let a = 0; a < 6.2; a += 0.785) if (Math.abs(landHeight(at.x + cos(a) * r, at.z + sin(a) * r) - y) > 0.4) return false;
  return true;
}

export class Nooses {
  constructor(private readonly game: Game) {}

  /** Before the match begins. The places come from the island alone and shift no other luck. */
  lay(): void {
    const { world, parts } = this.game;
    const rng = makeRng((world.map ^ 0x6e6f6f73) >>> 0);
    const free = (s: Vec2) => world.players.every((p) => dist(p, s) > 20) && LOCKS.every((l) => dist(l, s) > 12) && dist(s, CAMP) > 14 && dist(s, DOCK) > 12
      && parts.every((i) => dist(s, i) > (isLocked(i) ? 12 : 4)) && ![...STREAMS.flat(), ...FALLS, ...BRIDGES].some((e) => dist(e, s) < 9);
    const ways = [...ROADS, ...TRAILS].flatMap((line) => line.slice(4, -4).map((p, i) => ({ p, q: line[i + 6], o: line[i + 2] })));
    // Where people walk: two on the ways to the boat, one on the way to each part, one anywhere.
    const about = [...[50, 80].map((far) => ({ at: BOAT as Vec2, far })), ...parts.map((at) => ({ at, far: 32 })), { at: BOAT as Vec2, far: 999 }];
    const list: Noose[] = [];
    for (const { at: goal, far } of about) for (let tries = 0, some = ways.filter(({ p }) => dist(p, goal) < far); tries < 90 && some.length; tries++) {
      const { p, q, o } = some[Math.floor(rng() * some.length)];
      const side = rng() < 0.5 ? -1 : 1;
      const l = dist(q, o) || 1;
      const [dx, dz] = [((q.z - o.z) / l) * side, (-(q.x - o.x) / l) * side];
      const at = { x: p.x + dx * 0.35, z: p.z + dz * 0.35 };
      const y = landHeight(at.x, at.z);
      if (y < 1.4 || !free(at) || list.some((e) => dist(e, at) < APART) || !open(at, y, 1.3)) continue;
      const tree = { x: at.x + dx * TREE, z: at.z + dz * TREE };
      if (solidsAt(tree.x, tree.z).some((e) => gapTo(e, tree.x, tree.z) < 0.7) || Math.abs(landHeight(tree.x, tree.z) - y) > 0.6) continue;
      // Nobody has to step into it: two metres of road are free on the other side.
      if ([1.2, 1.8, 2.4].some((d) => isBlocked(at.x - dx * d, at.z - dz * d))) continue;
      list.push({ ...at, y, turn: Math.atan2(dx, dz), off: 0, who: -1 });
      break;
    }
    world.nooses = list;
  }

  step(): void {
    const { game } = this;
    const { nooses, players, time } = game.world;
    if (!nooses) return;
    for (const n of nooses) {
      const held = n.who >= 0 ? players[n.who] : undefined;
      // Down again, however that came about.
      if (held && held.snared <= 0) {
        n.who = -1;
        if (held.status === 'up' && held.limp <= 0) held.stun = Math.max(held.stun, DAZED);
        game.sound('thud', held);
      }
      if (n.off) continue;
      const foot = players.find((p) => p.status === 'up' && p.hiding < 0 && p.limp <= 0 && p.grounded && p.snared <= 0 && p.heldBy < 0 && dist(p, n) < REACH && Math.abs(p.y - n.y) < 0.8);
      if (!foot) continue;
      Object.assign(n, { off: time, who: foot.id });
      game.hang(foot, foot.role === 'killer' ? HANGS_KILLER : HANGS);
      Object.assign(foot, { x: n.x, z: n.z });
      game.sound('whip', n);
    }
  }
}

/** How far the tree has sprung up at this moment, from 0 to 1, and past it at first. */
export function sprung(n: Noose, time: number): number {
  if (!n.off) return 0;
  const t = Math.max(0, time - n.off);
  return clamp(t / 0.16, 0, 1) + (t > 0.16 ? 0.22 * Math.sin((t - 0.16) * 9) * Math.exp(-(t - 0.16) * 2.2) : 0);
}
