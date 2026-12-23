/**
 * When a face pops up on the overlay (render/portrait.ts draws it), and whose. No drawing in here, so tests can run it.
 *
 * It gives nothing away. It looks only at what everybody's overlay tells anyway: who is hurt, down, up again or dead, who
 * brought a part to the boat, and the killer in plain sight. Of the others it reads nothing else, least of all what they
 * are. The world it is given is `asSeen(...).signs`: a killer in a borrowed face, under water or among leaves is not in it.
 * What only you know, your own bargain, shows only on your own face, on your own screen (test/react.test.ts).
 */
import { IN_BOAT, isPart, type GameEvent, type Player, type World } from './sim/game';
import { BOAT, clearLine, dist } from './sim/island';
import { angleBetween } from './sim/move';
import { Deal } from './sim/weight';

export type Moment = 'left' | 'hurt' | 'betrayed' | 'felled' | 'lost' | 'tempted' | 'terror' | 'saved' | 'joy' | 'phew';

/** The most important wins. Seconds each is shown, and until the same one may come again. */
export const MOMENTS: Record<Moment, { rank: number; lasts: number; rest: number }> = {
  left: { rank: 9, lasts: 1.7, rest: 60 },
  betrayed: { rank: 8, lasts: 1.6, rest: 25 },
  hurt: { rank: 8, lasts: 1.25, rest: 6 },
  felled: { rank: 7, lasts: 1.6, rest: 6 },
  lost: { rank: 7, lasts: 1.8, rest: 10 },
  tempted: { rank: 6, lasts: 2.4, rest: 15 },
  terror: { rank: 6, lasts: 1.3, rest: 50 },
  saved: { rank: 5, lasts: 1.5, rest: 10 },
  joy: { rank: 4, lasts: 1.5, rest: 10 },
  phew: { rank: 3, lasts: 1.5, rest: 45 },
};
/** In any minute, at most so many. The last two places are kept for what matters most. */
export const A_MINUTE = 5;
const KEPT = 2;
const GREAT = 7;
/** Seconds of quiet after a face, unless something greater happens. */
const QUIET = 5;

/** The killer this close and in plain sight, after nothing of him within FAR for a while. */
const [CLOSE, FAR, UNSEEN_FOR] = [8.5, 16, 6];
/** With the last seconds running, nobody this far from the boat still makes it. */
const LOST = 23;
/** His blow reaches about 3 m. */
const BLOW = 4.2;

export interface Shown { what: Moment; who: number; at: number }

export class Reactions {
  /** Whose face is up now. */
  now?: Shown;
  private past: Shown[] = [];
  private was?: { status: Player['status'][]; hp: number; held: number[]; deal: number; swings: number; caught: boolean; sailing: number };
  /** Seconds since the killer was last in sight, and in sight. */
  private unseen = UNSEEN_FOR;
  private armed = true;
  private stared = 0;
  /** He has swung at me: until then it may still turn out a hit. */
  private dodge = 0;

  begin(): void {
    this.now = this.was = undefined;
    this.past = [];
    this.unseen = UNSEEN_FOR;
    this.armed = true;
    this.stared = this.dodge = 0;
  }

  /** Something happened to me that everybody is told of: a shot. Before `update`. */
  private shot = false;
  event(e: GameEvent, world: World, me: number): void {
    if (e.type === 'shot' && e.hit === me && e.by !== me && world.players[e.by]?.role !== 'killer') this.shot = true;
  }

  /** `world`: what my overlay may know. `quiet`: there is no room for a face now. */
  update(world: World, me: number, time: number, dt: number, quiet = false): Shown | undefined {
    if (this.now && time - this.now.at > MOMENTS[this.now.what].lasts) this.now = undefined;
    const p = world.players[me];
    if (!p || world.phase !== 'play' || world.lesson) {
      this.now = this.was = undefined;
      this.shot = false;
      return undefined;
    }
    const all = this.happened(world, p, dt);
    this.shot = false;
    if (quiet) return (this.now = undefined);
    for (const m of all.sort((a, b) => MOMENTS[b.what].rank - MOMENTS[a.what].rank)) if (this.may(m.what, time)) {
      this.now = { ...m, at: time };
      this.past.push(this.now);
      break;
    }
    return this.now;
  }

  private may(what: Moment, time: number): boolean {
    const { rank, rest } = MOMENTS[what];
    this.past = this.past.filter((s) => time - s.at < 60);
    const last = this.past.at(-1);
    if (last) {
      const since = time - last.at - MOMENTS[last.what].lasts;
      if (since < QUIET && rank <= MOMENTS[last.what].rank) return false;
    }
    if (this.past.some((s) => s.what === what && time - s.at < rest)) return false;
    return this.past.length < (rank >= GREAT ? A_MINUTE : A_MINUTE - KEPT);
  }

  private happened(world: World, p: Player, dt: number): Omit<Shown, 'at'>[] {
    const { players, items } = world;
    const list: Omit<Shown, 'at'>[] = [];
    const killer = players.find((q) => q.role === 'killer');
    const hunts = killer === p;
    const parts = items.filter(isPart);
    const { was } = this;
    this.was = {
      status: players.map((q) => q.status), hp: p.hp, held: parts.map((i) => i.holder), deal: hunts ? 0 : p.deal,
      swings: killer?.swings ?? 0, caught: p.snared > 0 || p.heldBy >= 0, sailing: world.sailing,
    };
    if (!was || was.status.length !== players.length) return list;
    const mine = (what: Moment) => list.push({ what, who: p.id });

    // Friends: what their little portrait in the corner says as well. The killer sees whom he has brought down.
    for (const [i, q] of players.entries()) {
      if (q === p || q === killer) continue;
      const before = was.status[i];
      if (before === 'up' && q.status === 'down') list.push({ what: 'felled', who: i });
      else if (before === 'down' && q.status === 'ghost') list.push({ what: 'lost', who: i });
      else if (before === 'down' && q.status === 'up' && !hunts) list.push({ what: 'saved', who: i });
    }
    if (hunts) return list;

    for (const [n, i] of parts.entries()) {
      const before = was.held[n];
      if (i.holder === IN_BOAT && before >= 0 && players[before] && players[before] !== killer) list.push({ what: 'joy', who: before });
      // Gone from the boat again. Whoever did it knows, and is not surprised.
      else if (before === IN_BOAT && i.holder !== IN_BOAT && p.role === 'survivor' && p.status === 'up') mine('betrayed');
    }
    if (p.status === 'ghost' || p.status === 'escaped') return list;
    if (was.status[p.id] === 'down' && p.status === 'up') mine('saved');
    if (p.hp < was.hp) mine('hurt');
    if (this.shot) mine('betrayed');
    if (p.status !== 'up') return list;
    // The motor dies while they wait: nobody but the one who did it knows how.
    if (was.sailing > 0 && world.sailing <= 0 && p.role === 'survivor') mine('betrayed');
    if (world.sailing > 0 && world.sailing < 5 && dist(p, BOAT) > LOST) mine('left');
    if (p.deal !== was.deal && (p.deal === Deal.asked || p.deal === Deal.left)) mine('tempted');

    const d = killer && killer.status === 'up' && world.killerWait <= 0 ? dist(killer, p) : 99;
    const seen = d < FAR && Math.abs(killer!.y - p.y) < 4 && clearLine(p, killer!);
    this.unseen = seen ? 0 : this.unseen + dt;
    this.stared = seen ? this.stared + dt : 0;
    if (this.unseen >= UNSEEN_FOR) this.armed = true;
    // Whom you have watched coming no longer makes you jump.
    else if (this.stared > 3.5) this.armed = false;
    if (seen && this.armed && d < CLOSE && killer!.stun <= 0 && p.hiding < 0) {
      this.armed = false;
      mine('terror');
    }

    // He struck at me and hit nobody.
    this.dodge = Math.max(0, this.dodge - dt);
    if (p.hp < was.hp || players.some((q, i) => was.status[i] === 'up' && q.status === 'down')) this.dodge = 0;
    else if (killer && killer.swings > was.swings && d < BLOW && Math.abs(angleBetween(killer.aim, Math.atan2(p.x - killer.x, p.z - killer.z))) < 0.9) this.dodge = 0.7 + dt;
    else if (this.dodge > 0 && this.dodge <= dt) mine('phew');
    if (was.caught && p.snared <= 0 && p.heldBy < 0) mine('phew');
    return list;
  }
}
