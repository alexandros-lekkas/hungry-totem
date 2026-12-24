/**
 * One small dial over the killer. A star while he is out: its ring runs empty, and then he is back. A shield once somebody
 * has hit him in vain: until its ring is empty nothing puts him down. Read from what everybody sees, nothing is sent for it.
 */
import type { GameEvent, Player, World } from '../sim/game';
import { WAKES } from '../sim/musket';
import { REACHES } from '../sim/powder';
import { dist } from '../sim/island';
import { firmUntil } from './aiming';

export interface Dial { firm: boolean; share: number }

export class Firm {
  private map = -1;
  private until = 0;
  /** How long it lasts once he is on his feet. */
  private whole = 1;
  private left = 0;
  private from = 1;
  private kneels = false;
  private vain = false;

  /** Every picture. */
  update(world: World): Dial | undefined {
    const k = world.players.find((p) => p.role === 'killer');
    if (this.map !== world.map || !k || world.time < this.until - 20) Object.assign(this, { map: world.map, until: 0, left: 0, kneels: false, vain: false });
    if (!k) return undefined;
    this.kneels = k.limp <= 0 && (k.stun > WAKES || (this.kneels && k.stun > 0));
    const left = k.limp > 0 ? k.limp : this.kneels ? k.stun : 0;
    if (left > this.left + 0.1) this.from = left;
    this.left = left;
    const until = firmUntil(k, world.time);
    if (until > this.until) [this.until, this.whole] = [until, until - world.time - left];
    if (left > 0 || world.time >= this.until || k.status !== 'up') this.vain = false;
    if (left > 0) return { firm: false, share: Math.min(1, left / this.from) };
    return this.vain ? { firm: true, share: Math.min(1, (this.until - world.time) / this.whole) } : undefined;
  }

  event(e: GameEvent, world: World): void {
    const k = world.players.find((p) => p.role === 'killer');
    // What did put him down shows him down.
    if (!k || k.limp > 0 || k.stun > WAKES || world.time >= this.until) return;
    if (e.type === 'shot' ? e.hit === k.id : e.type === 'blast' ? dist(e, k) < REACHES : e.type === 'sound' && (e.name === 'hit' || e.name === 'punch') && on(e, k, world.players)) this.vain = true;
  }
}

/** He was hit, and not somebody beside him. */
const on = (e: { x: number; z: number }, k: Player, all: readonly Player[]) => dist(e, k) < 1.6 && all.every((p) => p === k || p.status !== 'up' || dist(e, p) >= dist(e, k));
