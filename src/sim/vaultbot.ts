/**
 * How computer survivors open a lock (vaults.ts). They know an answer only once they have stood before the painting, they
 * misread it now and then. While somebody plays for real the lock is theirs (Vaults.mayHelp): friends come along, wait and hold a light.
 */
import { ON_GROUND, isPart, type Item, type Player } from './game';
import { LOCKS, dist, type Vec2 } from './island';
import { angleBetween } from './move';
import { angleTo, type Body } from './botbody';
import type { Bots } from './bots';
import { BOARDS, COVERS, DRUMS, fromHouse, inCage, inHouse, type Lock } from './vaulthouse';
import { boardsAt, coverAt, drumAt, fits, isPerson, shut, type Vault } from './vaults';

type Known = Map<number, Vec2 & { y: number }>;
/** Out of the way of drums, gate and covers, and of whoever looks over a shoulder at them. The last one is behind the house. */
const ASIDE = [[-3.75, -2.45], [4, 1.7], [-2, -5.4]] as const;
/** Beside the front door. */
const PORCH = [3.3, 5] as const;
/** How long the person has to be first at the part, once the gate is up. */
const YOURS = 15;

export class Cracker {
  /** What it believes the signs are. */
  private belief?: number[];
  private look = 0;
  private next = 0;
  private stare = 0;
  private wrong = 0;
  /** Until when it waits outside, and from when on it comes back. */
  private wait = 0;
  private back = 0;
  private order: number[];
  private readonly quick: number;

  constructor(private bots: Bots, private p: Player, private body: Body, private known: Known) {
    this.quick = 0.75 + bots.rng() * 0.7;
    this.order = COVERS.map((_, i) => i);
    if (bots.chance(0.5)) this.order.reverse();
    if (bots.chance(0.5)) this.order.push(this.order.shift()!);
  }

  private get now() { return this.bots.now; }

  /** Behind a gate that has come down. */
  trapped(): number {
    const { vaults } = this.bots.game.world;
    return vaults?.findIndex((v, i) => shut(v) && LOCKS[i] && dist(LOCKS[i], this.p) < 9 && inCage(LOCKS[i], this.p)) ?? -1;
  }

  /** Out through the boards. */
  escape(i: number): void {
    const { bots, p, body } = this;
    const v = bots.game.world.vaults![i];
    const l = LOCKS[i];
    const o = body.orders;
    const at = boardsAt(l);
    if (v.boards <= 0) {
      o.to = fromHouse(l, BOARDS.x + 2.4, BOARDS.z);
      o.stop = 0.7;
      return;
    }
    const stand = fromHouse(l, BOARDS.x - 1, BOARDS.z + 0.65);
    if (dist(p, at) > 1.6) {
      o.to = stand;
      o.stop = 0.35;
      return;
    }
    body.halt();
    o.look = angleTo(p, at);
    if (p.carry >= 0) o.press.push('drop');
    else if (Math.abs(angleBetween(p.aim, o.look)) < 0.5) o.press.push('act');
  }

  /** A closed lock it knows of, with the part still behind it. */
  find(): Item | undefined {
    const { bots, p, known } = this;
    const { world } = bots.game;
    let best: Item | undefined;
    let far = 260;
    world.vaults?.forEach((v, i) => {
      const item = world.items[v.item];
      if (this.now < this.back && !bots.game.vaults.mayHelp(i) && !this.person(LOCKS[i])) return;
      if (!LOCKS[i] || !shut(v) || !known.has(item.id) || !isPart(item) || item.holder !== ON_GROUND || !inCage(LOCKS[i], item)) return;
      const d = dist(LOCKS[i], p);
      if (d < far && !bots.claimed(`lock${i}`, p.id)) [far, best] = [d, item];
    });
    return best;
  }

  private person(l: Lock): Player | undefined {
    return this.bots.game.world.players.find((q) => q !== this.p && isPerson(q) && q.status === 'up' && dist(q, l) < 9 && inHouse(l, q));
  }

  /** Whoever opened the gate gets the first go at what is behind it. */
  theirs(item: Item): boolean {
    const { world } = this.bots.game;
    const i = world.vaults?.findIndex((v) => v.item === item.id) ?? -1;
    const [v, l] = [world.vaults?.[i], LOCKS[i]];
    return !!v && !!l && !shut(v) && this.now < v.since + YOURS && inCage(l, item) && !!this.person(l);
  }

  /** In the house with a person at work: into a corner, and look on. True while that is all there is to do. */
  aside(): boolean {
    const { bots, p } = this;
    const { world, vaults } = bots.game;
    const i = world.vaults?.findIndex((_, n) => LOCKS[n] && dist(LOCKS[n], p) < 9 && inHouse(LOCKS[n], p)) ?? -1;
    if (i < 0 || p.carry >= 0) return false;
    const [v, l] = [world.vaults![i], LOCKS[i]];
    const person = this.person(l);
    if (!person || (shut(v) ? vaults.mayHelp(i) : this.now > v.since + YOURS || !inCage(l, world.items[v.item]))) return false;
    this.keepCompany(l, v, person);
    return true;
  }

  /** One thought spent on it. False when there is nothing more to do here. */
  step(item: Item, worried: boolean): boolean {
    const { bots, p, body } = this;
    const { world } = bots.game;
    const i = world.vaults?.findIndex((v) => v.item === item.id) ?? -1;
    const v = world.vaults?.[i];
    const l = LOCKS[i];
    if (!v || !l || !shut(v) || item.holder !== ON_GROUND) return false;
    bots.claim(`lock${i}`, p.id, 3);
    if (worried) return false;
    const o = body.orders;
    if (p.carry >= 0) o.press.push('drop');
    const person = this.person(l);
    if (!bots.game.vaults.mayHelp(i)) return person ? this.keepCompany(l, v, person) : this.linger(l);
    if (!inHouse(l, p)) {
      o.to = fromHouse(l, 0.6, 0.6);
      o.stop = 1;
      o.run = dist(p, l) > 15 && p.stamina > 45;
      return true;
    }
    if (this.stare > this.now) {
      body.halt();
      return true;
    }
    if (!this.belief) return this.search(l, v);
    return this.turn(l, v);
  }

  /** Nobody there yet: a light before the door for a while, then on to other things. */
  private linger(l: Lock): boolean {
    const { p, body, bots } = this;
    const o = body.orders;
    const to = fromHouse(l, PORCH[0], PORCH[1]);
    o.to = to;
    o.stop = 0.8;
    o.run = dist(p, l) > 18 && p.stamina > 45;
    if (dist(p, to) > 1.2) {
      this.wait = this.now + 14 + bots.rng() * 10;
      return true;
    }
    body.halt();
    o.look = l.turn + Math.sin(this.now * 0.35 + p.id) * 1.5;
    if (!p.lantern && bots.chance(0.1)) o.press.push('lantern');
    if (this.now < this.wait) return true;
    this.back = this.now + 45 + bots.rng() * 20;
    return false;
  }

  /** In a corner, out of the way of whoever is thinking, looking where they look, with the lantern on. */
  private keepCompany(l: Lock, v: Vault, person: Player): boolean {
    const { p, body, bots } = this;
    const o = body.orders;
    const place = bots.game.world.players.filter((q) => q.bot && q.id < p.id && q.status === 'up' && dist(q, l) < 9 && inHouse(l, q)).length;
    const [x, z] = ASIDE[Math.min(place, ASIDE.length - 1)];
    const to = fromHouse(l, x, z);
    o.to = to;
    o.stop = 0.35;
    if (dist(p, to) > 0.55) return true;
    body.halt();
    const at = Math.floor(this.now / 4 + p.id) % 3;
    o.look = at === 0 ? angleTo(p, person) : at === 1 ? angleTo(p, drumAt(l, 1)) : angleTo(p, coverAt(l, v.off[v.under] ? v.under : this.order[0]));
    if (!p.lantern && bots.chance(0.1)) o.press.push('lantern');
    return true;
  }

  private goTo(l: Lock, x: number, z: number, look: Vec2, stop = 0.4): boolean {
    const { p, body } = this;
    const o = body.orders;
    const to = fromHouse(l, x, z);
    if (dist(p, to) > stop + 0.15) {
      o.to = to;
      o.stop = stop;
      return false;
    }
    body.halt();
    o.look = angleTo(p, look);
    return Math.abs(angleBetween(p.aim, o.look)) < 0.3;
  }

  private search(l: Lock, v: Vault): boolean {
    const { bots } = this;
    const seen = v.off[v.under] > 0;
    const k = seen ? v.under : this.order.find((c) => !v.off[c]) ?? v.under;
    const c = COVERS[k];
    const out = 1.15;
    if (!this.goTo(l, c.x + Math.sin(c.out) * out, c.z + Math.cos(c.out) * out, coverAt(l, k))) {
      this.look = 0;
      return true;
    }
    if (!this.look) {
      this.look = this.now + (seen ? 2.2 + bots.rng() * 2.4 : 0.7 + bots.rng() * 1.3) * this.quick;
      return true;
    }
    if (this.now < this.look) return true;
    this.look = 0;
    if (!seen) {
      this.body.orders.press.push('tapUse');
      this.stare = this.now + 0.9;
      return true;
    }
    if (!this.p.lantern) {
      this.body.orders.press.push('lantern');
      return true;
    }
    this.belief = [...v.paint];
    // One look in five is a bad one.
    if (bots.chance(0.2)) this.belief[Math.floor(bots.rng() * 3)] = Math.floor(bots.rng() * 6);
    this.stare = this.now + 0.5;
    return true;
  }

  private turn(l: Lock, v: Vault): boolean {
    const { bots } = this;
    // Once a drum that is right says so, anybody hears it.
    const right = (k: number) => (v.helps ? fits(v, k) : v.drums[k] === this.belief![k]);
    const k = DRUMS.findIndex((_, n) => !right(n));
    if (k < 0) {
      if (!this.wrong) this.wrong = this.now + 1.4 + bots.rng();
      // Nothing. Then it was not what the wall says: once more, and closer.
      else if (this.now > this.wrong) {
        this.belief = undefined;
        this.wrong = 0;
      }
      return true;
    }
    this.wrong = 0;
    if (!this.goTo(l, DRUMS[k].x, DRUMS[k].z + 1.02, drumAt(l, k), 0.28)) return true;
    if (this.now < this.next) return true;
    this.next = this.now + (0.45 + bots.rng() * 0.5) * this.quick;
    this.body.orders.press.push('tapUse');
    return true;
  }
}
