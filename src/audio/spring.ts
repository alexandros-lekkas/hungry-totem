/**
 * The spring of the projector in the locked house (sim/vaults.ts), heard: it ticks for as long as it was wound, slower and
 * slower at the end. Whoever stands at the map sees neither lamp nor crank, there is a wall between, but hears how long is left:
 * the plates in the board hang on the same spring, so it ticks on both sides of the wall, and each ear gets the nearer one.
 */
import type { World } from '../sim/game';
import { LOCKS, dist, type Vec2 } from '../sim/island';
import { projectorAt, shut, worksAt } from '../sim/vaults';
import type { Mixer } from './mixer';

/** So many seconds before the end the spring begins to tire. */
export const TIRES = 6;
/** Seconds from one tick to the next with so much left. */
export const gap = (left: number): number => 0.5 + 0.62 * Math.max(0, 1 - left / TIRES) ** 1.4;
/** Further off than this nobody hears it. */
const FAR = 26;

export class SpringSound {
  private was: { due: number; lit: number; tock: boolean }[] = [];

  update(mix: Mixer, world: World, ear: Vec2): void {
    const now = world.time;
    world.vaults?.forEach((v, i) => {
      const l = LOCKS[i];
      if (v.lit === undefined || !l) return;
      const s = (this.was[i] ??= { due: 0, lit: 0, tock: false });
      // Once the lock helps nothing runs down any more.
      const left = v.helps ? 0 : v.lit - now;
      const near = shut(v) && dist(l, ear) < FAR + 8;
      if (left > 0) {
        s.lit = v.lit;
        // Wound again, or a new match with an earlier clock.
        if (s.due > now + 2) s.due = now;
        if (now < s.due) return;
        s.due = now + gap(left);
        s.tock = !s.tock;
        const tired = Math.max(0, 1 - left / TIRES);
        const [lamp, board] = [projectorAt(l), worksAt(l)];
        if (near) mix.play('spring-tick', { at: dist(board, ear) < dist(lamp, ear) ? board : lamp, take: s.tock ? 1 : 0, gain: 0.7 + 0.9 * tired, rate: 1 - 0.16 * tired });
      } else if (s.lit) {
        // It ran down by itself: the plates sink back into their board, unless the lock helps by now. A wrong place puts it out as well, with a clang of its own.
        if (near && !v.helps && v.lit === s.lit && now - s.lit < 1) mix.play('spring-end', { at: worksAt(l) });
        s.lit = 0;
      }
    });
  }
}
