/**
 * A hiding place opens when the heart has long been silent: light falls in and the island is heard again. An invitation, no more: whoever
 * wants to stay may. Only on the screen and in the ears of whoever sits in there, so nothing is sent and no rule asks.
 */
import type { World } from './sim/game';
import { dist } from './sim/island';
import { perchOf } from './sim/trees';

/** Seconds without a heartbeat. */
export const SILENT = 15;
/** Nearer than this he is heard as a heart (audio/score.ts). */
const HEARD = 24;
/** Seconds until it is open. It shuts at once. */
const OPENS = 2;

export class Quiet {
  private at = -1;
  private since = 0;
  /** How far it is open, 0 to 1. */
  open = 0;

  /** `signs`: what warns this player of him (asSeen in gimmick.ts). Beside one in disguise it opens as if nobody were there. */
  update(signs: World, me: number): number {
    const { time } = signs, p = signs.players[me], k = signs.players.find((q) => q.role === 'killer');
    const inside = !!p && p !== k && p.status === 'up' && p.hiding >= 0 && !perchOf(p.hiding) && signs.phase === 'play' && signs.killerWait <= 0 && !signs.lesson;
    // Another place, another match, or his heart: from the beginning.
    if (!inside || p.hiding !== this.at || time < this.since || (k && k.status === 'up' && dist(k, p) < HEARD)) this.since = time;
    this.at = inside ? p.hiding : -1;
    const t = Math.min(1, Math.max(0, (time - this.since - SILENT) / OPENS));
    return (this.open = t * t * (3 - 2 * t));
  }
}
