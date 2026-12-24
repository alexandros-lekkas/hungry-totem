/** What computer players make of powder kegs (powder.ts): run from one that hisses, kick it back, lay one in the killer's way, blow a lock open. */
import { ON_GROUND, isLocked, type Item, type Player } from './game';
import { LOCKS, dist, type Vec2 } from './island';
import { angleBetween } from './move';
import { angleTo, type Body } from './botbody';
import type { Bots } from './bots';
import { open } from './path';
import { REACHES, burning } from './powder';
import { gateAt, shut } from './vaults';

export class Sapper {
  /** The keg it has noticed hissing, and when it will believe it. */
  private heard = { prop: -1, at: 0 };
  private away?: Vec2;
  private tried = 0;
  /** The keg on its way to a lock. */
  private job?: { prop: number; at: Vec2 & { y: number }; since: number };
  private rest = 0;
  /** Most think of the hammer first. In every second match somebody thinks of the powder. */
  private keen?: boolean;
  private spark = 0;

  /** `calm`: 0 to 1, how quickly it understands. */
  constructor(private bots: Bots, private p: Player, private body: Body, private calm: number) {}

  private get world() {
    return this.bots.game.world;
  }

  /** Gets out of reach of what hisses. True while it is busy with that. */
  flees(): boolean {
    const { p, bots, body, world } = this;
    if (!world.kegs) return false;
    const k = burning(world).filter((o) => dist(o, p) < REACHES + 1.5 && Math.abs(o.y - p.y) < 5).sort((a, b) => dist(a, p) - dist(b, p))[0];
    if (!k) {
      this.heard.prop = -1;
      return false;
    }
    if (this.heard.prop !== k.prop) {
      this.heard = { prop: k.prop, at: bots.now + (p.role === 'killer' ? 0.6 : 0.35) + (1 - this.calm) * 0.9 * bots.rng() };
      this.away = undefined;
      // He may send it back to where it came from.
      this.tried = p.role === 'killer' && bots.chance(0.45) ? 1 : 0;
    }
    if (bots.now < this.heard.at) return false;
    const o = body.orders;
    o.panic = true;
    o.shun = undefined;
    if (this.tried && k.left > 0.7 && dist(k, p) < 4) {
      o.to = { x: k.x, z: k.z, y: k.y };
      o.stop = 1.4;
      o.run = true;
      o.look = angleTo(p, k);
      if (dist(k, p) < 2.3 && Math.abs(angleBetween(p.aim, o.look)) < 0.5 && p.cooldown <= 0) {
        o.press.push('act');
        this.tried = 0;
      }
      return true;
    }
    // Out of the arms with it.
    if (p.grip === k.prop) o.press.push('act');
    if (!this.away || dist(this.away, p) < 1.2 || body.lost) {
      body.lost = false;
      const straight = angleTo(k, p);
      const killer = p.role === 'killer' ? undefined : bots.game.killer;
      const ways = [0, 0.5, -0.5, 1, -1, 1.5, -1.5].map((turn) => ({ x: p.x + Math.sin(straight + turn) * 9, z: p.z + Math.cos(straight + turn) * 9 })).filter(open);
      this.away = ways.find((w) => !killer || dist(w, killer) > dist(p, killer) - 2) ?? ways[0];
    }
    o.to = this.away;
    o.stop = 0.8;
    o.run = true;
    return !!this.away;
  }

  /** With the killer behind it, a keg beside its way is worth half a second. True while it holds E. */
  traps(killer: Vec2 & { vx: number; vz: number }, d: number, gone: number): boolean {
    const { p, bots, world } = this;
    if (!world.kegs || p.carry >= 0 || p.grip >= 0 || gone > 1.5 || d < 8.5 || d > 19) return this.idle();
    const k = this.unlit(p, this.spark > 0 ? 2 : 9);
    if (!k) return this.idle();
    // Only if he will come by, and not for ever.
    const closing = (killer.vx * (p.x - killer.x) + killer.vz * (p.z - killer.z)) / Math.max(d, 1);
    if (closing < 1.5 || (this.spark === 0 && this.rest > bots.now)) return this.idle();
    if (this.spark === 0 && !bots.chance(0.4 + this.calm * 0.5)) {
      this.rest = bots.now + 6;
      return false;
    }
    this.spark += 0.1;
    if (this.spark > 2.5) {
      this.rest = bots.now + 8;
      return this.idle();
    }
    this.lights(k);
    return true;
  }
  private idle(): false {
    this.spark = 0;
    return false;
  }

  /** Carries a keg to a lock it knows of and lights it there. True while it does. */
  opens(known: Map<number, Vec2 & { y: number }>, quiet: boolean): boolean {
    const { p, bots, body, world } = this;
    const o = body.orders;
    if (!world.kegs || !quiet || p.carry >= 0 || !(this.keen ??= bots.chance(0.17))) return this.stop();
    if (!this.job) {
      if (bots.now < this.rest) return false;
      this.rest = bots.now + 4;
      const lock = this.locked(known);
      const k = lock && dist(lock, p) < 45 ? this.unlit(lock, 30) : undefined;
      if (!lock || !k || bots.claimed('powder', p.id)) return false;
      this.job = { prop: k.prop, at: lock, since: bots.now };
    }
    const { prop, at, since } = this.job;
    const keg = world.props[prop];
    if (bots.now - since > 45 || !this.locked(known) || !world.kegs.some((k) => k.prop === prop && !k.lit && !k.gone) || body.lost) return this.stop();
    bots.claim('powder', p.id, 2);
    if (dist(keg, at) < 2.6) {
      if (p.grip === prop) o.press.push('drop');
      this.lights({ ...keg, prop });
      return true;
    }
    if (p.grip === prop) {
      o.grab = true;
      o.to = at;
      o.stop = 1.2;
      return true;
    }
    o.to = { x: keg.x, z: keg.z, y: keg.y };
    o.stop = 0.95;
    if (dist(keg, p) < 1.35) {
      body.halt();
      o.look = angleTo(p, keg);
      o.grab = Math.abs(angleBetween(p.aim, o.look)) < 0.5;
    }
    return true;
  }
  private stop(): false {
    if (this.job) this.rest = this.bots.now + 25;
    this.job = undefined;
    return false;
  }

  private lights(k: Vec2 & { y: number; prop?: number }): void {
    const o = this.body.orders;
    o.panic = true;
    if (dist(k, this.p) > 1.3) {
      o.to = { x: k.x, z: k.z, y: k.y };
      o.stop = 1;
      o.run = true;
      return;
    }
    this.body.halt();
    o.look = angleTo(this.p, k);
    o.use = true;
  }

  /** The nearest that nobody has lit. */
  private unlit(from: Vec2, far: number): (Vec2 & { y: number; prop: number }) | undefined {
    const { kegs, props } = this.world;
    return kegs!.filter((k) => !k.lit && !k.gone).map((k) => ({ ...props[k.prop], prop: k.prop })).filter((o) => dist(o, from) < far && Math.abs(o.y - this.p.y) < 4).sort((a, b) => dist(a, from) - dist(b, from))[0];
  }

  private locked(known: Map<number, Vec2 & { y: number }>): (Vec2 & { y: number }) | undefined {
    const { world } = this;
    const free = (i: Item) => i.holder === ON_GROUND && isLocked(i);
    for (const [id, at] of known) if (free(world.items[id])) return at;
    const n = world.vaults?.findIndex((v) => shut(v) && known.has(v.item)) ?? -1;
    return n >= 0 ? gateAt(LOCKS[n]) : undefined;
  }
}
