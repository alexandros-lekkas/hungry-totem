/**
 * A small boat drifts in and runs aground on a beach far from the pier. It has one seat. Pushing it back out is slow and
 * loud, two are twice as quick, and then one of them sits in it. Whoever rows off is gone for good, alone. The killer can
 * push it out empty.
 */
import type { Game, Player } from '../game';
import { cos, sin } from '../exact';
import { Emote } from '../emotes';
import { Pose } from '../move';
import { DECOR, PIER, dist, inlandAt, isBlocked, landHeight, shoreRadius, type Solid, type Vec2 } from '../island';

export interface Rowboat {
  name: 'rowboat';
  /** Where it lies aground, the way out to sea, and how far it has to go until it floats. */
  at?: Vec2;
  yaw: number;
  run: number;
  /** When it runs aground. */
  comes: number;
  /** 0 to 1, in twentieths. */
  push: number;
  /** When it floated, and when it left. 0: not yet. */
  floats: number;
  left: number;
  /** Who sits in it, or -1. */
  rower: number;
}

/** Not before the first part is on the big boat, or this time. */
const EARLY = 140;
const LATE = 260;
export const DRIFT = 14;
/** Seconds of pushing for one person. */
const WORK = 20;
const STRONG = 1.4;
/** Climbing in. */
export const CLIMB = 2;
/** So long it waits for somebody to sit in it. */
const PATIENCE = 40;
/** Seconds one sees it row away. */
const AWAY = 34;
const [HALF, LONG] = [0.78, 1.7];

/** How far out from where it ran aground. */
export function outAt(t: Rowboat, time: number): number {
  if (t.left) return t.run + Math.min(AWAY, time - t.left) * 1.5;
  return time < t.comes ? t.run + (t.comes - time) * 2.4 - t.run * (1 - Math.min(1, (t.comes - time) / 4)) : t.push * t.run;
}
export const spotOf = (t: Rowboat, time: number): Vec2 | undefined => {
  if (!t.at) return undefined;
  const s = outAt(t, time);
  return { x: t.at.x + sin(t.yaw) * s, z: t.at.z + cos(t.yaw) * s };
};
/** It can be pushed or climbed into. */
export const lies = (t: Rowboat, time: number) => !!t.at && time >= t.comes && !t.left;
/** How far somebody stands from its side. */
export function besides(t: Rowboat, time: number, p: Vec2): number {
  const b = spotOf(t, time)!;
  const [s, c] = [sin(t.yaw), cos(t.yaw)];
  const [dx, dz] = [p.x - b.x, p.z - b.z];
  return Math.hypot(Math.max(0, Math.abs(dx * c - dz * s) - HALF), Math.max(0, Math.abs(dx * s + dz * c) - LONG));
}
/** In reach, and what one can do there. */
export function rowboatFor(t: Rowboat | undefined, time: number, p: Player): 'push' | 'sit' | undefined {
  if (!t || p.carry >= 0 || p.grip >= 0 || !lies(t, time) || besides(t, time, p) > 1.15) return undefined;
  return !t.floats ? 'push' : p.role === 'killer' ? undefined : 'sit';
}

/** How long somebody has been climbing in. Whoever still holds E from pushing has to let go first: nobody leaves by mistake. */
export const climbing = (t: Rowboat, time: number, p: Player): number => (p.hold < time - t.floats - 0.1 ? p.hold : 0);

export function rowboatSolids(t: Rowboat, time: number): Solid[] {
  if (!lies(t, time)) return [];
  const { x, z } = spotOf(t, time)!;
  const y = landHeight(x, z);
  return [{ x, z, y0: y - 0.4, y1: Math.max(y, -0.4) + 0.95, r: 0, hx: HALF, hz: LONG, cos: cos(t.yaw), sin: sin(t.yaw), bounce: 0, id: -8 }];
}

export class Rowing {
  constructor(private game: Game, private t: Rowboat, private dice: () => number) {}

  private sound(name: 'shove' | 'launch' | 'oar', at: Vec2 = spotOf(this.t, this.game.world.time)!): void {
    this.game.events.push({ type: 'sound', name, x: at.x, z: at.z });
  }

  private call(): void {
    const at = spotOf(this.t, this.game.world.time)!;
    this.game.events.push({ type: 'ping', x: at.x, z: at.z, why: 'boat' });
  }

  step(dt: number): void {
    const { t, game } = this;
    const { world } = game;
    const { time } = world;
    if (!t.at) {
      const fitted = game.parts.some((i) => i.holder === -2);
      if (time < EARLY || (time < LATE && !fitted) || world.sailing > 0 || game.boatReady()) return;
      const where = this.where();
      if (!where) return;
      Object.assign(t, where, { comes: Math.round((time + DRIFT) * 10) / 10 });
      this.sound('oar');
      this.call();
      return;
    }
    const passed = (at: number) => time >= at && time - dt < at;
    if (passed(t.comes)) this.sound('launch');
    if (!t.left && t.floats && time > t.floats + PATIENCE) this.leave(-1);
    if (!t.left) return;
    if (time < t.left + AWAY && passed(t.left + 0.4 + Math.floor((time - t.left) / 1.7) * 1.7)) this.sound('oar');
    const p = world.players[t.rower];
    if (p) Object.assign(p, spotOf(t, time), { y: 0.36, yaw: t.yaw + Math.PI, vx: 0, vy: 0, vz: 0, grounded: true, pose: Pose.stand, emote: Emote.sit });
  }

  /** A gentle beach far from the pier and near nobody's path, with open water in front. */
  private where(): { at: Vec2; yaw: number; run: number } | undefined {
    let best: { at: Vec2; yaw: number; run: number } | undefined;
    let bestScore = -Infinity;
    const up = this.game.world.players.filter((p) => p.status === 'up' && p.role !== 'killer');
    for (let i = 0; i < 120; i++) {
      const a = this.dice() * Math.PI * 2;
      // yaw 0 is +z, and an angle of the coast begins at +x.
      let r = shoreRadius(a);
      while (r > 6 && landHeight(cos(a) * r, sin(a) * r) < 0.45) r -= 0.5;
      const at = { x: Math.round(cos(a) * r * 10) / 10, z: Math.round(sin(a) * r * 10) / 10 };
      const [gx, gz] = [inlandAt(at.x + 5, at.z) - inlandAt(at.x - 5, at.z), inlandAt(at.x, at.z + 5) - inlandAt(at.x, at.z - 5)];
      if ((!gx && !gz) || dist(at, PIER) < 70 || isBlocked(at.x, at.z)) continue;
      const yaw = Math.round(Math.atan2(-gx, -gz) * 100) / 100;
      const [s, c] = [sin(yaw), cos(yaw)];
      const ground = (d: number, side = 0) => landHeight(at.x + s * d + c * side, at.z + c * d - s * side);
      let run = 0;
      while (run < 16 && ground(run) > -0.62) run += 0.5;
      if (run < 3 || run >= 14 || ground(-3) > 2.6) continue;
      let free = true;
      for (let d = -3; free && d <= run; d++) for (const side of [-1.3, 0, 1.3]) free &&= !isBlocked(at.x + s * d + c * side, at.z + c * d - s * side) || ground(d, side) < -0.7;
      for (let d = run + 1; free && d < run + 52; d += 2) free = ground(d) < -0.45;
      if (!free || DECOR.some((o) => { const [x, z] = [o.x - at.x, o.z - at.z]; const d = x * s + z * c; return d > -3 && d < run + 3 && Math.abs(x * c - z * s) < 1.7; })) continue;
      // Not too far from somebody, or nobody ever sees it.
      const score = -Math.abs(Math.min(...up.map((p) => dist(p, at)), 200) - 60) - ground(-3) * 6;
      if (score > bestScore) [best, bestScore] = [{ at, yaw, run }, score];
    }
    return best;
  }

  /** How far everybody knows it is. */
  get told(): number { return this.t.push; }

  /** How much one tick of holding E does. */
  work(p: Player, dt: number): number | undefined {
    const what = rowboatFor(this.t, this.game.world.time, p);
    if (what === 'push') this.follow(p, dt);
    if (what === 'push') return (dt / WORK) * (p.role === 'killer' ? STRONG : 1);
    if (what !== 'sit') return undefined;
    if (climbing(this.t, this.game.world.time, p) + dt >= CLIMB) this.leave(p.id);
    return 0;
  }

  /** It slides away from under one's hands. Holding E is enough to keep up with it. */
  private follow(p: Player, dt: number): void {
    if (besides(this.t, this.game.world.time, p) < 0.45) return;
    const o = { x: p.x + sin(this.t.yaw) * 1.3 * dt, z: p.z + cos(this.t.yaw) * 1.3 * dt };
    if (!isBlocked(o.x, o.z)) Object.assign(p, o);
  }

  noise(): number {
    if (this.t.floats) return 0;
    this.sound('shove');
    return 1.35;
  }

  progress(done: number, p: Player): boolean {
    const { t } = this;
    if (t.floats) return false;
    t.push = Math.min(1, Math.floor(done * 20 + 1e-6) / 20);
    if (t.push < 1) return false;
    t.floats = Math.round(this.game.world.time * 10) / 10;
    this.sound('launch');
    // He gives it a kick, and it is gone.
    if (p.role === 'killer') this.leave(-1);
    return true;
  }

  private leave(rower: number): void {
    const { t, game } = this;
    t.left = Math.round(game.world.time * 10) / 10;
    t.rower = rower;
    this.sound('launch');
    this.call();
    const p = game.world.players[rower];
    if (!p) return;
    p.hold = 0;
    p.status = 'escaped';
  }
}
