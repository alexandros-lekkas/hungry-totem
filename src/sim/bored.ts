/**
 * The totem wants a hunt, not a guard. When the killer hangs about with nobody near, it grumbles at him (`Player.bored`, which
 * only he is told), and if he stays the ground takes him and lets him out somewhere else (`Player.under`).
 * When that is and where to is decided in game.ts. Here is how it goes. Pure logic.
 */
import type { Player } from './game';

/** Seconds since the ground took him: he is moved, the ground there opens, he stands on it, he can strike. */
export const MOVED = 1.1;
export const OPENS = 1.8;
export const STANDS = 3;
export const ARMED = 5.5;

type Spot = { x: number; y: number; z: number; yaw: number };
const smooth = (a: number, b: number, t: number) => { const k = Math.min(1, Math.max(0, (t - a) / (b - a))); return k * k * (3 - 2 * k); };

/** How deep he is: 0 on the ground, 1 all gone. It gets hold of him first. Out he comes in two heaves. */
export function sunk(t: number): number {
  if (t <= 0 || t >= STANDS) return 0;
  if (t < OPENS) return 0.14 * smooth(0.28, 0.4, t) + 0.86 * smooth(0.42, MOVED - 0.02, t);
  return 1 - 0.55 * smooth(OPENS, OPENS + 0.5, t) - 0.45 * smooth(OPENS + 0.55, STANDS, t);
}

/** Going down, below, or climbing out. */
export const gripped = (p: { under?: number }) => (p.under ?? 0) > 0 && p.under! < STANDS;

export class Ground {
  private to?: Spot;

  /** Now, and he comes up there. */
  pull(p: Player, to: Spot): void {
    Object.assign(p, { bored: 0, under: 0.001, windup: 0, vx: 0, vy: 0, vz: 0 });
    this.to = to;
  }

  /** Every tick. */
  step(p: Player, dt: number): void {
    if (p.under <= 0) return;
    const was = p.under;
    p.under = was + dt >= ARMED ? 0 : was + dt;
    if (gripped(p)) p.stun = Math.max(p.stun, 0.1);
    if (was < MOVED && p.under >= MOVED && this.to) {
      const { yaw, ...at } = this.to;
      Object.assign(p, at, { vx: 0, vy: 0, vz: 0, yaw, aim: yaw, grounded: true });
      this.to = undefined;
    }
  }
}
