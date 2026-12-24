/**
 * Who took a part out of the boat is for people to find out, not for the overlay to tell. Until you have seen them carry it
 * with your own eyes, the part in the corner has a question mark and the map shows a friend like any other. Not for ever: a
 * thief who never lets go of it would keep it from everybody. The computer players know a thief by sight only, too.
 */
import { IN_BOAT, isPart, type Player, type World } from './sim/game';
import { clearLine, dist } from './sim/island';
import { angleBetween } from './sim/move';

/** This close, before your eyes and with nothing between, you know them. */
export const KNOWN = 20;
/** After so many seconds it is no secret any more. */
export const OUT = 40;

export class Taken {
  private had = new Map<number, number>();
  private by = new Map<number, { who: number; at: number }>();
  /** The parts whose thief I do not know. */
  readonly secret = new Set<number>();

  begin(): void {
    this.had.clear();
    this.by.clear();
    this.secret.clear();
  }

  update(world: Pick<World, 'items' | 'players' | 'time' | 'lesson'>, me: Player): void {
    for (const i of world.items) {
      if (!isPart(i)) continue;
      const was = this.had.get(i.id);
      this.had.set(i.id, i.holder);
      this.secret.delete(i.id);
      // The first night shows whom to hit.
      if (was === IN_BOAT && i.holder >= 0 && i.holder !== me.id && !world.lesson) this.by.set(i.id, { who: i.holder, at: world.time });
      const theft = this.by.get(i.id);
      if (!theft) continue;
      const thief = world.players[theft.who];
      // Back in the boat, or in other hands.
      if (i.holder === IN_BOAT || (i.holder >= 0 && i.holder !== theft.who) || !thief || world.time - theft.at > OUT || (i.holder === theft.who && sees(me, thief))) this.by.delete(i.id);
      else if (i.holder === theft.who) this.secret.add(i.id);
    }
  }
}

const sees = (p: Player, q: Player): boolean => dist(p, q) < KNOWN && Math.abs(p.y - q.y) < 5
  && (dist(p, q) < 1.5 || Math.abs(angleBetween(p.aim, Math.atan2(q.x - p.x, q.z - p.z))) < 0.8) && clearLine(p, q);
