/**
 * What people leave behind for a hunter to find: footprints of anyone who ran.
 * Works from positions alone, so every browser can keep its own list and nothing is sent.
 */
import { dist, type Vec2 } from './island';
import { Pose, type Mover } from './move';

export interface Print extends Vec2 {
  y: number;
  /** The way they were going. */
  aim: number;
  time: number;
  by: number;
  left: boolean;
}

/** Seconds until a print is gone. */
export const PRINT_TIME = 32;
const STRIDE = 1.5;
/** Walking leaves nothing. */
const RUNNING = 4.6;

export class Tracks {
  /** Oldest first. */
  prints: Print[] = [];
  private last = new Map<number, Print>();
  /** When each was last in the sea. Whoever comes out of it leaves wet feet, the killer too. */
  private wet = new Map<number, number>();

  /** Once a tick is plenty, five times a second is enough. */
  step(players: readonly (Mover & { id: number })[], now: number): void {
    while (this.prints.length && now - this.prints[0].time > PRINT_TIME) this.prints.shift();
    for (const p of players) {
      if (p.pose === Pose.swim) this.wet.set(p.id, now);
      const drips = p.role === 'killer' && now - (this.wet.get(p.id) ?? -99) < 12;
      if ((p.role === 'killer' && !drips) || p.status !== 'up' || p.hiding >= 0 || !p.grounded || p.pose !== Pose.stand || p.speed < (drips ? 1 : RUNNING)) continue;
      const before = this.last.get(p.id);
      if (before && dist(before, p) < STRIDE) continue;
      const print = { x: p.x, y: p.y, z: p.z, aim: Math.atan2(p.vx, p.vz), time: now, by: p.id, left: !before?.left };
      this.last.set(p.id, print);
      this.prints.push(print);
    }
  }

  /** The freshest print near a point. */
  near(at: Vec2, far: number, ok: (p: Print) => boolean = () => true): Print | undefined {
    for (let i = this.prints.length - 1; i >= 0; i--) {
      const p = this.prints[i];
      if (Math.abs(p.x - at.x) < far && Math.abs(p.z - at.z) < far && dist(p, at) < far && ok(p)) return p;
    }
    return undefined;
  }

  /** Where the same feet went after that, a few steps on. Nothing when the trail ends. */
  after(print: Print, steps = 3): Print | undefined {
    let found: Print | undefined;
    for (let i = this.prints.indexOf(print) + 1; i > 0 && i < this.prints.length && steps > 0; i++) {
      const p = this.prints[i];
      if (p.by !== print.by) continue;
      // They walked for a while, or fell in the water: here it stops.
      if (dist(p, found ?? print) > 9) break;
      found = p;
      steps--;
    }
    return found;
  }
}
