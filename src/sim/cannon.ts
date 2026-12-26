/**
 * The cannon beside the circus tent: climb in, and three seconds after somebody has lit the fuse you are 45 m further on.
 * Everybody hears the bang and sees you fly, the killer too. While it burns nobody gets out, nor while he stands beside it.
 *
 * `world.cannon` is everything there is to know, sent as text whenever it changes. How one flies is in shot.ts and move.ts.
 */
import { dist, fits, floorAt, landHeight } from './island';
import type { Game, Input, Player, World } from './game';
import { Pose, heightOf, radiusOf } from './move';
import { HIMSELF } from './gimmick';
import { sin, cos } from './exact';
import { landing, mouthOf, seatOf, shotFrom, theGun } from './shot';

/** Who sits in it, or -1. When it goes off, or 0. Until when it is too hot to climb in. */
export interface Cannon { who: number; at: number; dead: number }
/** Seconds from the spark to the bang, and until it can be loaded again. */
export const HISS = 3;
export const COOLS = 25;
const NEAR = 3.2;
/** With him this close nobody climbs out. */
const LOOMS = 9;

type Here = Pick<World, 'cannon' | 'time' | 'players'>;
const beside = (p: Player) => { const g = theGun(); return !!g && dist(g, p) < NEAR && Math.abs(p.y - g.y) < 1.4; };
export const lit = (w: Pick<World, 'cannon'>) => !!w.cannon && w.cannon.at > 0;
/** Seconds until it goes off. */
export const left = (w: Pick<World, 'cannon' | 'time'>) => (lit(w) ? Math.min(HISS, Math.max(0, w.cannon!.at - w.time)) : 0);
export const hot = (w: Pick<World, 'cannon' | 'time'>) => !!w.cannon && w.time < w.cannon.dead;
/** Whoever hides behind a face or in the ground gives himself away by nothing here. */
export const stuck = (w: Here, p: Player) => lit(w) || w.players.some((k) => k.role === 'killer' && k.status === 'up' && k.limp <= 0 && (k.guise ?? HIMSELF) === HIMSELF && !k.under && dist(k, p) < LOOMS);

/** What E does here. `hot`: nothing yet. */
export function cannonFor(w: Here, p: Player): 'climb' | 'light' | 'burns' | 'hot' | undefined {
  if (p.role === 'killer' || p.status !== 'up') return undefined;
  if (p.pose === Pose.barrel) return lit(w) ? 'burns' : 'light';
  if (p.pose === Pose.fly || !beside(p)) return undefined;
  if (w.cannon && w.cannon.who >= 0) return lit(w) ? undefined : 'light';
  if (p.carry >= 0 || p.grip >= 0 || p.heldBy >= 0) return undefined;
  return hot(w) ? 'hot' : 'climb';
}

/** The host's side. */
export class Gunner {
  constructor(private readonly game: Game) {}

  /** E pressed beside it. */
  tap(p: Player): boolean {
    const w = this.game.world;
    const g = theGun();
    const does = cannonFor(w, p);
    if (!g || !does) return false;
    if (does === 'climb' && landing(g, p.aim)) {
      w.cannon = { who: p.id, at: 0, dead: 0 };
      Object.assign(p, { pose: Pose.barrel, poseTime: 0, yaw: p.aim, vx: 0, vy: 0, vz: 0, hold: 0, grounded: true }, seatOf(g, p.aim));
      this.game.sound('hide', g);
    } else if (does === 'light') {
      w.cannon = { ...w.cannon!, at: Math.round((w.time + HISS) * 100) / 100 };
      this.game.sound('fuse', g);
    }
    return true;
  }

  /** The keys of whoever sits in it. */
  inside(p: Player, input: Input, jumped: boolean): void {
    p.hold = 0;
    if (jumped && !stuck(this.game.world, p)) this.out(p);
    else if (input.tapUse) this.tap(p);
  }

  /** Over the edge, to the side they look to or the next one with room. */
  private out(p: Player): void {
    const g = theGun()!;
    for (const turn of [0, 0.8, -0.8, 1.6, -1.6, 2.4, -2.4, Math.PI]) {
      const [x, z] = [g.x + sin(p.aim + turn) * 1.9, g.z + cos(p.aim + turn) * 1.9];
      const y = floorAt(x, z, landHeight(x, z) + 0.4, 0.3).y;
      if (turn !== Math.PI && !fits({ x, y, z }, radiusOf(p), heightOf(p))) continue;
      Object.assign(p, { x, y, z, vx: 0, vy: 0, vz: 0, pose: Pose.stand, poseTime: 0, buffer: 0 });
      break;
    }
    this.game.world.cannon = { ...this.game.world.cannon!, who: -1 };
    this.game.sound('hide', p);
  }

  step(): void {
    const w = this.game.world;
    const c = w.cannon;
    const g = theGun();
    if (!g || !c) return;
    const p = w.players[c.who] as Player | undefined;
    const sits = !!p && p.pose === Pose.barrel && p.status === 'up' && p.limp <= 0;
    if (c.who >= 0 && !sits) w.cannon = { ...c, who: -1 };
    if (!c.at || w.time < c.at) return;
    w.cannon = { who: -1, at: 0, dead: Math.round((w.time + COOLS) * 100) / 100 };
    const mouth = mouthOf(g, p?.yaw ?? g.turn);
    this.game.sound('cannon', mouth);
    this.game.ping(g, 'blast');
    const to = sits ? landing(g, p.yaw) : undefined;
    if (!sits || !to) return;
    const from = seatOf(g, p.yaw);
    const v = shotFrom(from, to);
    Object.assign(p, from, v, { pose: Pose.fly, poseTime: 0, grounded: false, yaw: Math.atan2(v.vx, v.vz), speed: Math.hypot(v.vx, v.vz), stun: 0, buffer: 0 });
  }
}
