/** What computer players make of the balloon: some would rather call for help than fetch, and the killer goes there. */
import type { Input, Player } from './game';
import { FLARE_FALLS, besides, landed, mayFlare, seated, seatsFor, type Balloon } from './balloon';
import { cos, sin } from './exact';
import { HIMSELF } from './gimmick';
import { dist, isBlocked, type Vec2 } from './island';
import { angleBetween } from './move';
import { angleTo, type Body } from './botbody';
import type { Bots } from './bots';

const HANDS = 2;
/** Where it matters now: the radio, or the place it comes down on. */
const goal = (o: Balloon): Vec2 => (o.comes ? o.at : o.radio);

export class Flyer {
  private keen = false;
  private asked = '';
  private bored = 0;
  private since = 0;
  /** Sat down then. */
  private sat = 0;
  private side = 0;

  constructor(private bots: Bots, private p: Player, private body: Body, private greedy: number, private social: number) {}

  private get o(): Balloon | undefined {
    const { out } = this.bots.game.world;
    return out && !out.left ? out : undefined;
  }
  private place(): number | undefined {
    return [0, 1].find((k) => !this.bots.claimed(`fly${k}`, this.p.id));
  }

  wants(): boolean {
    const { p, bots, o } = this;
    const { world } = bots.game;
    if (!o || bots.minded.has(p.id) || p.carry >= 0 || p.grip >= 0 || bots.now < this.bored || !o.on || seated(world).length >= seatsFor(world.players.length)) return false;
    const crew = world.players.filter((q) => q.role !== 'killer');
    const lost = crew.filter((q) => q.status !== 'up').length;
    const at = goal(o);
    const near = dist(p, at) < 60;
    const far = o.comes ? 1 : o.call;
    // Asked again whenever things change, and once a minute.
    const state = `${p.hp} ${lost} ${Math.floor(far * 3)} ${o.comes > 0} ${near} ${Math.floor(bots.now / 60)}`;
    if (state !== this.asked) {
      this.asked = state;
      const odds = this.greedy * 0.24 + (p.hp === 1 ? 0.14 : 0) + (lost / crew.length) * 0.25 + far * 0.4 + (near ? 0.1 : 0) + (this.since ? 0.4 : 0);
      this.keen = bots.now > 20 && bots.chance(odds);
    }
    return this.keen && this.place() !== undefined;
  }

  /** The boat is ready, but this is further along than the way there: nobody runs from a balloon that is nearly full. */
  stays(): boolean {
    const { p, bots, o } = this;
    if (!o) return false;
    const { world } = bots.game;
    if (!o.comes) return world.sailing <= 0 && o.call > 0.5 && dist(p, o.radio) < 25;
    return dist(p, o.at) < (world.sailing > 0 ? 35 : 90) && o.air > 0.3;
  }

  /** At the burner, and in when it is full. */
  step(): boolean {
    const { p, bots, body, o } = this;
    const orders = body.orders;
    const n = this.place();
    if (!o || n === undefined || p.carry >= 0) return false;
    this.since ||= bots.now;
    // Nobody stays with it for ever.
    if (bots.now - this.since > 150) {
      this.over();
      this.bored = bots.now + 60;
      this.keen = false;
      return false;
    }
    bots.claim(`fly${n}`, p.id, 2);
    this.side = n % HANDS;
    if (!o.comes) return this.radio(o);
    // One on each side of the basket, on the first side with room.
    let to: Vec2 = o.at;
    for (let k = 0; k < 4; k++) {
      const a = o.yaw + Math.PI / 2 + this.side * Math.PI + k * 0.785;
      to = { x: o.at.x + sin(a) * 1.5, z: o.at.z + cos(a) * 1.5 };
      if (!isBlocked(to.x, to.z)) break;
    }
    orders.to = to;
    orders.stop = 0.45;
    orders.run = dist(p, to) > 22 && p.stamina > 45;
    if (!landed(o, bots.game.world.time)) {
      // Not right under it.
      orders.stop = 5;
      if (dist(p, to) > 6) return true;
      body.halt();
      orders.look = angleTo(p, o.at) + Math.sin(bots.now * 0.4 + p.id) * 1.4;
      return true;
    }
    if (besides(o, p) > 1) return true;
    body.halt();
    orders.look = angleTo(p, o.at) + Math.sin(bots.now * 0.5 + p.id) * 0.6;
    if (!o.full) orders.use = true;
    else orders.press.push('tapUse');
    return true;
  }

  /** Cranks, calls and mends. */
  private radio(o: Balloon): boolean {
    const { p, bots, body } = this;
    const { orders } = body;
    let to: Vec2 = o.radio;
    for (let k = 0; k < 8; k++) {
      const a = o.face + (this.side ? 0.7 : -0.7) + k * 0.785;
      to = { x: o.radio.x + sin(a) * 1.25, z: o.radio.z + cos(a) * 1.25 };
      if (!isBlocked(to.x, to.z)) break;
    }
    orders.to = to;
    orders.stop = 0.45;
    orders.run = dist(p, to) > 22 && p.stamina > 45;
    if (dist(p, o.radio) > 1.75) return true;
    body.halt();
    orders.look = angleTo(p, o.radio) + Math.sin(bots.now * 0.5 + p.id) * 0.5;
    orders.use = true;
    return true;
  }

  /** In the basket. Waits for a friend for as long as it can bear, and cuts the rope. */
  aboard(pulse: number): void {
    const { p, bots, body, o } = this;
    const { world } = bots.game;
    const orders = body.orders;
    body.halt();
    this.sat ||= bots.now;
    if (!o) return;
    orders.look = o.yaw + (p.seat === 1 ? -1.2 : 1.2) + Math.sin(bots.now * 0.6 + p.id) * 0.9;
    const mate = seated(world).length >= seatsFor(world.players.length);
    const coming = bots.near(p, 45, (q) => q.role !== 'killer' && q.status === 'up' && !q.seat && (q.vx * (p.x - q.x) + q.vz * (p.z - q.z) > 0 || dist(q, p) < 4));
    const patience = (coming ? 10 : 4) + this.social * 10;
    orders.use = !o.full || mate || pulse > 0.35 || bots.now - this.sat > patience;
  }

  over(): void {
    this.since = 0;
    this.sat = 0;
  }
}

/** Up there, with nothing else to do: a light where he is, when he is near somebody. */
export function lookOut(bots: Bots, p: Player, input: Input): Input {
  const { killer, world } = bots.game;
  // In a borrowed face, under water or among the plants nobody up there knows him.
  if (!killer || killer.under > 0 || (killer.guise ?? HIMSELF) !== HIMSELF || !mayFlare(world, p) || dist(p, killer) > 100 || !bots.chance(0.02)) return input;
  if (!world.players.some((q) => q.role !== 'killer' && q.status === 'up' && dist(q, killer) < 22)) return input;
  // Where he will be when it comes down.
  const to = { x: killer.x + killer.vx * FLARE_FALLS, z: killer.z + killer.vz * FLARE_FALLS };
  return { ...input, yaw: angleTo(p, to), pitch: Math.atan2(p.y + 1.2 - killer.y, Math.max(1, dist(p, to))), tapUse: true };
}

/** The killer's side of it. */
export class Ripper {
  private asked = -1;
  private keen = false;
  private off = 0;
  /** The air in it when he set out. */
  private from = 0;
  private since = 0;

  constructor(private bots: Bots, private p: Player, private body: Body) {}

  wants(): boolean {
    const { bots, p } = this;
    const o = bots.game.world.out;
    if (!o || !o.on || o.left || o.broken || (o.comes ? o.air < 0.08 : o.call < 0.02) || bots.now < this.off || p.carry >= 0) return false;
    // He knows from the call on the map, from the roar, or because it stands there. The fuller, the more it matters.
    const beat = Math.floor(bots.now / 8);
    if (beat !== this.asked) {
      this.asked = beat;
      const d = dist(p, goal(o));
      const [lit, far] = o.comes ? [true, 0.5] : [o.live, o.call];
      this.keen = bots.chance(((lit ? 0.45 : 0.05) + far * 0.45) * (d < 50 ? 1.3 : d > 130 ? 0.7 : 1) * (1 - bots.ease * 0.6));
    }
    return this.keen;
  }

  step(): boolean {
    const { bots, p, body } = this;
    const o = bots.game.world.out!;
    const orders = body.orders;
    if (!this.since) this.from = o.air;
    this.since ||= bots.now;
    // One cut, and then after the people.
    if (o.comes && o.air < this.from - 0.12) return false;
    if (o.broken || (o.comes && o.air < 0.03) || bots.now - this.since > 75) return false;
    const at = goal(o);
    orders.look = undefined;
    orders.to = at;
    orders.stop = 1.9;
    orders.run = dist(p, at) > 9 && p.stamina > 25;
    if (o.comes ? besides(o, p) > 1.7 : dist(p, at) > 2.1) return true;
    body.halt();
    orders.look = angleTo(p, at);
    // Under it, he waits for it to come down.
    if (o.comes && !landed(o, bots.game.world.time)) return true;
    if (p.cooldown <= 0 && Math.abs(angleBetween(p.aim, orders.look)) < 0.5) orders.press.push('act');
    return true;
  }

  over(): void {
    this.since = 0;
    this.keen = false;
    this.off = this.bots.now + 18;
  }
}
