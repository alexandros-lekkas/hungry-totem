/**
 * How computer survivors open a lock (vaults.ts). They know an answer only once they have stood before the painting, they
 * misread it now and then. While somebody plays for real the lock is theirs (Vaults.mayHelp): friends come along, wait and hold a light.
 */
import { ON_GROUND, isPart, type Item, type Player } from './game';
import { LOCKS, dist, type Vec2 } from './island';
import { angleBetween } from './move';
import { angleTo, type Body } from './botbody';
import type { Bots } from './bots';
import { BOARD, BOARDS, COVERS, DRUMS, HEADS, LISTEN, PLATES, PLACES_ON_MAP, PROJECTOR, fromHouse, inCage, inHouse, plateX, type Frame, type Lock } from './vaulthouse';
import { BEAT, WOUND, bellAt, boardsAt, chimeAt, coverAt, drumAt, fits, found, headAt, isPerson, stray, out, plateAt, projectorAt, shut, stoneAt, vaultOf, worksAt, type Vault } from './vaults';

type Known = Map<number, Vec2 & { y: number }>;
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
  /** It has been inside. */
  private been = false;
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
    return vaults?.findIndex((v, i) => shut(v) && LOCKS[i] && dist(LOCKS[i], this.p) < LOCKS[i].r && inCage(LOCKS[i], this.p)) ?? -1;
  }

  /** With its boards out the cage is a way in as well: the part that lies in there with it, for the taking. */
  prize(i: number): Item | undefined {
    const { world } = this.bots.game;
    if (i < 0 || world.vaults![i].boards > 0) return undefined;
    return world.items.find((it) => isPart(it) && vaultOf(world, it) === i && this.bots.game.canTake(this.p, it));
  }

  /** Out through the boards. */
  escape(i: number): void {
    const { bots, p, body } = this;
    const v = bots.game.world.vaults![i];
    const l = LOCKS[i];
    const o = body.orders;
    const at = boardsAt(l);
    if (v.boards <= 0) {
      o.to = fromHouse(l.cage, BOARDS.x + 2.4, BOARDS.z);
      o.stop = 0.7;
      return;
    }
    const stand = fromHouse(l.cage, BOARDS.x - 1, BOARDS.z + 0.65);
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

  /** A closed lock it knows of, with a part behind it: its own, or one that somebody lost in there. */
  find(): Item | undefined {
    const { bots, p, known } = this;
    const { world } = bots.game;
    let best: Item | undefined;
    let far = 260;
    world.vaults?.forEach((v, i) => {
      if (this.now < this.back && !bots.game.vaults.mayHelp(i) && !this.person(LOCKS[i])) return;
      const item = LOCKS[i] && shut(v) ? world.items.find((it) => isPart(it) && it.holder === ON_GROUND && known.has(it.id) && inCage(LOCKS[i], it)) : undefined;
      if (!item) return;
      const d = dist(LOCKS[i], p);
      if (d < far && !bots.claimed(`lock${i}`, p.id)) [far, best] = [d, item];
    });
    return best;
  }

  private person(l: Lock): Player | undefined {
    return this.bots.game.world.players.find((q) => q !== this.p && isPerson(q) && q.status === 'up' && dist(q, l) < l.r && inHouse(l, q));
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
    const i = world.vaults?.findIndex((_, n) => LOCKS[n] && dist(LOCKS[n], p) < LOCKS[n].r && inHouse(LOCKS[n], p)) ?? -1;
    if (i < 0 || p.carry >= 0) return false;
    const [v, l] = [world.vaults![i], LOCKS[i]];
    const person = this.person(l);
    // A friend's weight is what this one wants, also while somebody walks in under the gate.
    if (person && v.down && !v.broken && inCage(l, world.items[v.item]) && !inCage(l, p)) return this.steady(l, v, person);
    if (!person || (shut(v) ? vaults.mayHelp(i) : this.now > v.since + YOURS || !inCage(l, world.items[v.item]))) return false;
    this.keepCompany(l, v, person);
    return true;
  }

  /** One thought spent on it. False when there is nothing more to do here. */
  step(item: Item, worried: boolean): boolean {
    const { bots, p, body } = this;
    const { world } = bots.game;
    const i = vaultOf(world, item);
    const v = world.vaults?.[i];
    const l = LOCKS[i];
    if (!v || !l) return false;
    bots.claim(`lock${i}`, p.id, 3);
    if (worried) return false;
    const o = body.orders;
    if (p.carry >= 0) o.press.push('drop');
    const person = this.person(l);
    if (!bots.game.vaults.mayHelp(i)) return person ? this.keepCompany(l, v, person) : this.linger(l);
    // Only at first: the way from room to room may lead round outside.
    this.been ||= inHouse(l, p);
    if (!this.been) {
      o.to = fromHouse(l.works, 0.6, 0.6);
      o.stop = 1;
      o.run = dist(p, l) > 15 && p.stamina > 45;
      return true;
    }
    if (this.stare > this.now) {
      body.halt();
      return true;
    }
    if (l.kind === 'slides') return this.slides(l, v);
    if (l.kind === 'plates') return this.plates(l, v);
    if (l.kind === 'bells') return this.bells(l, v);
    if (l.kind === 'heads') return this.heads(l, v);
    if (!this.belief) return this.search(l, v);
    return this.turn(l, v);
  }

  /** Nobody there yet: a light before the door for a while, then on to other things. */
  private linger(l: Lock): boolean {
    const { p, body, bots } = this;
    const o = body.orders;
    const to = fromHouse(l, l.porch.x, l.porch.z);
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
    const place = bots.game.world.players.filter((q) => q.bot && q.id < p.id && q.status === 'up' && dist(q, l) < l.r && inHouse(l, q)).length;
    const { x, z } = l.aside[Math.min(place, l.aside.length - 1)];
    const to = fromHouse(l, x, z);
    o.to = to;
    o.stop = 0.35;
    if (dist(p, to) > 0.55) return true;
    body.halt();
    const at = Math.floor(this.now / 4 + p.id) % 3;
    o.look = at === 0 ? angleTo(p, person) : at === 1 ? angleTo(p, worksAt(l)) : angleTo(p, l.kind === 'slides' ? projectorAt(l) : l.kind === 'plates' ? stoneAt(l, 1) : l.kind === 'heads' ? headAt(l, v.answer[0]) : l.kind === 'bells' ? bellAt(l, (this.order[0] + place) % 4) : coverAt(l, v.off[v.under] ? v.under : this.order[0]));
    if (!p.lantern && bots.chance(0.1)) o.press.push('lantern');
    return true;
  }

  /** Beside a person at the plates: once they have stood on one, friends take what is free, the nearest first, and stay. */
  private steady(l: Lock, v: Vault, person: Player): boolean {
    const { p, bots } = this;
    const { players } = bots.game.world;
    const on = (q: Player, k: number) => dist(q, stoneAt(l, k)) < 0.55;
    this.met ||= v.down!.some((d, k) => d > 0 && !on(p, k));
    const mine = PLATES.findIndex((_, k) => on(p, k) && !players.some((q) => q !== p && q.status === 'up' && q.id < p.id && on(q, k)));
    // Whoever stands on one already does not run for the other.
    const free = v.down!.findIndex((d, k) => !d && !players.some((q) => q !== p && q.bot && q.id < p.id && q.status === 'up' && !on(q, 1 - k) && dist(q, l) < l.r && dist(q, stoneAt(l, k)) < dist(p, stoneAt(l, k))));
    const k = mine >= 0 ? mine : free;
    if (!this.met || k < 0) return this.keepCompany(l, v, person);
    this.goTo(l.works, PLATES[k].x, PLATES[k].z, person, 0.2);
    return true;
  }
  private met = false;

  /** With nobody else: stand on one until it catches, then on the other. */
  private plates(l: Lock, v: Vault): boolean {
    const { p } = this;
    const mine = PLATES.findIndex((_, k) => v.down![k] === 1 && dist(p, stoneAt(l, k)) < 0.55);
    const k = mine >= 0 ? mine : v.down!.findIndex((d) => !d);
    if (k >= 0) this.goTo(l.works, PLATES[k].x, PLATES[k].z, worksAt(l), 0.2);
    return true;
  }

  /** Follows the light to the head that keeps it, and turns that one. */
  private heads(l: Lock, v: Vault): boolean {
    const { p, bots } = this;
    const s = stray(v);
    if (!s) return true;
    const h = HEADS[s.head];
    // From the side of the middle of the room.
    const [dx, dz] = [-0.9 - h.x, 0.75 - h.z];
    const far = Math.hypot(dx, dz) || 1;
    if (dist(p, headAt(l, s.head)) > 1.6 && !this.goTo(l.works, h.x + (dx / far) * 1.15, h.z + (dz / far) * 1.15, headAt(l, s.head), 0.35)) return true;
    this.body.halt();
    const o = this.body.orders;
    o.look = angleTo(p, headAt(l, s.head));
    if (Math.abs(angleBetween(p.aim, o.look)) > 0.4 || this.now < this.next) return true;
    this.next = this.now + (1.3 + bots.rng() * 0.9) * this.quick;
    o.press.push('tapUse');
    return true;
  }

  /** Listens once, and rings what it remembers. */
  private bells(l: Lock, v: Vault): boolean {
    const { bots, p } = this;
    const o = this.body.orders;
    if (!this.belief) {
      if (!this.goTo(l.works, LISTEN.x, LISTEN.z, chimeAt(l), 0.35)) {
        this.look = 0;
        return true;
      }
      if (!this.look) {
        this.look = this.now + BEAT * (v.answer.length + 1) + (0.6 + bots.rng()) * this.quick;
        o.press.push('tapUse');
      }
      if (this.now < this.look) return true;
      this.look = 0;
      this.belief = [...v.answer];
      if (bots.chance(0.2)) this.belief[1 + Math.floor(bots.rng() * 3)] = Math.floor(bots.rng() * 4);
      return true;
    }
    const at = bellAt(l, this.belief[v.got!]);
    // A step towards the middle from it.
    const d = dist(at, chimeAt(l));
    const [x, z] = [at.x + ((chimeAt(l).x - at.x) / d) * 1.2, at.z + ((chimeAt(l).z - at.z) / d) * 1.2];
    if (dist(p, { x, z }) > 0.4) {
      Object.assign(o, { to: { x, z }, stop: 0.25, run: p.stamina > 25 });
      return true;
    }
    this.body.halt();
    o.look = angleTo(p, at);
    if (Math.abs(angleBetween(p.aim, o.look)) > 0.25 || this.now < this.next) return true;
    this.next = this.now + 0.5 + bots.rng() * 0.4;
    if (this.belief[v.got!] !== v.answer[v.got!]) this.belief = undefined;
    o.press.push('tapUse');
    return true;
  }

  private goTo(l: Frame, x: number, z: number, look: Vec2, stop = 0.4): boolean {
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
    if (!this.goTo(l.covers[k], c.x + Math.sin(c.out) * out, c.z + Math.cos(c.out) * out, coverAt(l, k))) {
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

  /** What it takes the pictures for. */
  private places: number[] = [];
  /** Alone: crank, look, run round the house to the map, push, and back. */
  private slides(l: Lock, v: Vault): boolean {
    const { bots } = this;
    const o = this.body.orders;
    const { got = 0 } = v;
    o.use = false;
    if (v.helps) this.places = v.answer.slice(got);
    this.places = this.places.filter((k) => !found(v, k));
    o.run = this.p.stamina > 25;
    if (!this.places.length || (this.now >= v.lit! && !v.helps)) {
      if (!this.goTo(l.lamp, PROJECTOR.x + 1.15, PROJECTOR.z, projectorAt(l), 0.3)) {
        this.look = 0;
        return true;
      }
      o.use = true;
      this.look ||= this.now + (1.6 + bots.rng() * 1.6) * this.quick;
      // Nobody else cranks: it has to burn until the way round the house is done.
      if (this.now < this.look || v.lit! < this.now + WOUND - 1.5) return true;
      this.look = 0;
      this.places = v.answer.slice(got).map((k) => (bots.chance(0.1) ? Math.floor(bots.rng() * PLACES_ON_MAP) : k));
      return true;
    }
    const [k] = this.places;
    if (!this.goTo(l.works, plateX(k), BOARD.z + 1.05, plateAt(l, k), 0.2) || this.now < this.next) return true;
    // The plates hang close together, and the wrong one costs a walk round the house.
    if (Math.abs(angleBetween(this.p.aim, angleTo(this.p, plateAt(l, k)))) > 0.08 || !out(v, this.now)) return true;
    this.next = this.now + 1;
    // Not that one? Then another look.
    if (!v.answer.includes(k)) this.places = [];
    o.press.push('tapUse');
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
    if (!this.goTo(l.works, DRUMS[k].x, DRUMS[k].z + 1.02, drumAt(l, k), 0.28)) return true;
    if (this.now < this.next) return true;
    this.next = this.now + (0.45 + bots.rng() * 0.5) * this.quick;
    this.body.orders.press.push('tapUse');
    return true;
  }
}
