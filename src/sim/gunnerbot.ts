/** How computer survivors use the musket. survivorbot.ts asks here before it thinks of running, and when it looks for work. */
import { ON_GROUND, isPart, type Item, type Player } from './game';
import { dist, type Vec2 } from './island';
import { angleBetween } from './move';
import { angleTo, type Body } from './botbody';
import type { Bots } from './bots';
import { RAM, gunOf } from './musket';

type Known = Map<number, Vec2 & { y: number }>;
type Seen = Vec2 & { vx: number; vz: number };

export class Gunner {
  private steady = 0;
  private next = 0;
  /** How long it has been aiming without a shot. */
  private waited = 0;
  private still = 0;
  private bored = 0;
  /** When it last knew of nothing to carry. */
  private since = 0;
  /** `calm`: 0 has shaking hands. */
  constructor(private bots: Bots, private p: Player, private body: Body, private known: Known, private calm: number) {}

  private get gun(): Item | undefined {
    return gunOf(this.bots.game.world, this.p);
  }
  get armed(): boolean {
    return !!this.gun?.loaded;
  }

  /** Stands and aims while the killer comes, or puts a friend down if that is what it is here for. True while it is busy. */
  shoots(at: Seen | undefined, gone: number, wicked: boolean): boolean {
    const { p, bots, body } = this;
    const o = body.orders;
    const { players } = bots.game.world;
    if (!this.armed || p.fuse < 0) return false;
    let to = at && gone < 0.25 ? at : undefined;
    const killer = bots.game.killer;
    if (killer && killer.stun > 0.6 && !wicked) to = undefined;
    if (wicked && killer && dist(killer, p) < 26) {
      // Who would ever know it was meant?
      to = bots.near(p, 13, (q) => q.status === 'up' && q.role !== 'killer' && q.limp <= 0 && dist(q, killer) < 14 && bots.sees(p, q, 13, 1.2)) ?? to;
    }
    const d = to ? dist(p, to) : 99;
    if (!to || d > 11 + this.calm * 7 || (d < 2.6 && p.fuse === 0) || (p.fuse === 0 && bots.now < this.next)) {
      this.steady = 0;
      this.waited = Math.max(0, this.waited - 0.1);
      return p.fuse > 0;
    }
    // Nobody stands there for ever, least of all with the boat about to leave.
    this.waited += 0.1;
    if (p.fuse === 0 && (this.waited > 3.5 || (bots.game.world.sailing > 0 && d > 9))) {
      this.waited = this.steady = 0;
      this.next = bots.now + 12;
      return false;
    }
    body.halt();
    o.panic = o.grab = true;
    // Where they will be when it goes off, more or less.
    const wait = p.fuse > 0 ? p.fuse / 60 : 0.4;
    const shake = (1.15 - this.calm) * 0.075 * Math.sin(bots.now * 2.3 + p.id * 2);
    o.look = angleTo(p, { x: to.x + to.vx * wait * 0.8, z: to.z + to.vz * wait * 0.8 }) + shake;
    o.pitch = 0.025;
    if (p.fuse > 0) return true;
    // A friend in the way: most people wait. Not everybody sees them in time.
    const mate = players.some((q) => q !== p && q.role !== 'killer' && q.status === 'up' && dist(p, q) < d && Math.abs(angleBetween(o.look!, angleTo(p, q))) * dist(p, q) < 1.1);
    if (mate && !wicked && bots.chance(0.93)) return true;
    this.steady += 0.1;
    if (this.steady > 0.15 + this.calm * 0.25 && d < 9 + this.calm * 7 && Math.abs(angleBetween(p.aim, o.look)) < 0.09) {
      o.press.push('act');
      this.next = bots.now + 1.5;
      this.steady = this.waited = 0;
    }
    return true;
  }

  /** Loads it when nobody is about. True while it stands still for that. */
  loads(quiet: boolean): boolean {
    const gun = this.gun;
    if (!gun || gun.loaded || this.p.powder <= 0 || !quiet) {
      this.still = 0;
      return false;
    }
    this.still += 0.1;
    if (this.still > RAM + 3) return false;
    this.body.halt();
    return true;
  }

  /** What is worth fetching: the musket itself, and powder for whoever needs it. */
  wants(i: Item): boolean {
    if (i.kind === 'musket') return this.bots.now > this.bored && (i.loaded || this.p.powder > 0);
    return i.kind === 'powder' && (!!this.gun || dist(this.known.get(i.id)!, this.p) < 12);
  }

  /** Whoever carries a part, for someone with a loaded musket to walk along with. */
  ward(): Player | undefined {
    const { p, bots } = this;
    const { items } = bots.game.world;
    if (!this.armed || p.role !== 'survivor') return undefined;
    return bots.near(p, 60, (q) => q !== p && q.status === 'up' && q.role !== 'killer' && !q.caught && q.carry >= 0 && isPart(items[q.carry]));
  }

  /** There is a part to carry, or it is no use any more: time to put it down. */
  done(): boolean {
    const { p, bots, known, gun } = this;
    if (!gun || p.fuse > 0) return false;
    const { items } = bots.game.world;
    const part = [...known].some(([id, at]) => isPart(items[id]) && items[id].holder === ON_GROUND && dist(at, p) < 160 && !bots.claimed(`fetch${id}`, p.id) && !bots.claimed(`free${id}`, p.id));
    const useless = !gun.loaded && p.powder <= 0 && ![...known].some(([id, at]) => items[id].kind === 'powder' && dist(at, p) < 60);
    if (!part) this.since = bots.now;
    if (!part && !useless) return false;
    // A friend with free hands is near: they take the part, and I look after both of us. Not for ever.
    if (gun.loaded && bots.now < this.since + 40 && bots.near(p, 40, (q) => q !== p && q.status === 'up' && q.role !== 'killer' && q.carry < 0)) return false;
    this.bored = bots.now + 45;
    return true;
  }
}
