/**
 * Gulls that sit near each other are one row. Somebody walks up to one of them, or runs, and the whole row goes up crying. It wheels
 * overhead for as long as anybody is about, and comes down once it is quiet. So a row asleep on the pier says that nobody walks
 * there, and gulls in the air that somebody does: a friend, or him. Never which, and whoever creeps, hides, swims or keeps under is not told of.
 * Works from what everybody sees anyway, so nothing is sent and every screen says the same.
 */
import type { Player } from '../sim/game';
import { HIMSELF, SUNK } from '../sim/gimmick';
import type { Vec2 } from '../sim/island';
import { Pose, runs } from '../sim/move';

export interface Bird extends Vec2 { home: Vec2 & { y: number }; /** Seconds until it goes up too. */ alarm: number }

/** This close they sit in one row. */
const ROW = 14;
/** How near a runner comes, and a walker. Whoever stands still frightens nobody. */
const RUNNER = 8;
const WALKER = 2.8;
/** They do not come down while somebody is this near, nor for so long after. */
const ABOUT = 13;
export const CALM = 12;

export class Row {
  readonly birds: Bird[] = [];
  /** In the air, or about to be. */
  up = false;
  /** Out over here they wheel, as `aim`. */
  way = 0;
  /** When somebody was last near. */
  private last = 0;

  /** `now` in seconds; `dice` only makes them leave a little apart. */
  step(people: readonly Player[], now: number, dice: () => number): void {
    if (now < this.last) this.last = now;
    let near = false;
    for (const p of people) for (const b of this.birds) {
      if (Math.abs(p.y - b.home.y) > 5) continue;
      const d = Math.hypot(p.x - b.home.x, p.z - b.home.z);
      near ||= d < ABOUT;
      if (!this.up && d < (runs(p) ? RUNNER : p.speed > 0.5 ? WALKER : 0)) this.rise(b.home, now, dice);
    }
    if (near) this.last = now;
    else if (this.up && now - this.last > CALM) this.up = false;
  }

  /** All of them, one after another from here. */
  rise(from: Vec2, now: number, dice: () => number): void {
    if (this.up) return;
    this.up = true;
    this.last = now;
    for (const b of this.birds) b.alarm = 0.02 + Math.hypot(b.home.x - from.x, b.home.z - from.z) * 0.05 + dice() * 0.12;
  }
}

/** Whom they mind: anybody on their feet in plain view of a bird. */
export const minded = (p: Player): boolean =>
  p.status === 'up' && p.hiding < 0 && p.pose !== Pose.low && p.pose !== Pose.swim && !(p.under > 0) && (p.guise ?? HIMSELF) < SUNK;

export function rowsOf(birds: Bird[]): Row[] {
  const left = new Set(birds);
  const rows: Row[] = [];
  for (const first of birds) {
    if (!left.delete(first)) continue;
    const row = new Row();
    row.birds.push(first);
    for (const b of row.birds) for (const o of left) if (Math.hypot(b.home.x - o.home.x, b.home.z - o.home.z) < ROW && left.delete(o)) row.birds.push(o);
    rows.push(row);
  }
  return rows;
}
