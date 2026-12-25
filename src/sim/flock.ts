/**
 * Where the killer runs, a flock goes up out of the trees. Everybody can hear and see roughly where that was, and whoever walks sends up
 * nothing: so he can arrive in silence, or run north for a moment on purpose and then walk south. Only he does it, so birds always mean him.
 * It says where the monster was, never who that is: while he wears a friend's face or cannot be seen, they stay in the trees. Pure logic, on the host, without dice.
 */
import type { Player, World } from './game';
import { HIMSELF } from './gimmick';
import { dist, type Vec2 } from './island';
import { sin, cos } from './exact';

/** Faster than he ever walks, under the red moon too. */
const FAST = 5.9;
/** Seconds of running until they have had enough. */
export const FED_UP = 3;
/** From one flock to the next at least. */
export const APART = 25;
/** With somebody this near he is seen and heard anyway. */
const CLOSE = 20;
/** They go up from the trees before him, so that he sees it happen. */
const BEFORE = 7;

export class Flocks {
  private ran = 0;
  private last = -99;

  /** Where they go up, if they do now. */
  step(w: World, k: Player | undefined, dt: number): Vec2 | undefined {
    if (!k || w.lesson || w.twist?.name === 'parrots' || w.killerWait > 0 || w.sailing > 0) return undefined;
    const runs = k.status === 'up' && k.limp <= 0 && k.under <= 0 && k.grounded && k.speed > FAST;
    if ((k.guise ?? HIMSELF) !== HIMSELF) return void (this.ran = 0);
    // A hop or a corner does not calm them, a few steps at a walk do.
    this.ran = runs ? this.ran + dt : Math.max(0, this.ran - 3 * dt);
    if (this.ran < FED_UP || w.time - this.last < APART) return undefined;
    if (w.players.some((q) => q !== k && q.status === 'up' && q.hiding < 0 && dist(q, k) < CLOSE)) return undefined;
    this.ran = 0;
    this.last = w.time;
    const way = Math.atan2(k.vx, k.vz);
    return { x: Math.round(k.x + sin(way) * BEFORE), z: Math.round(k.z + cos(way) * BEFORE) };
  }
}
