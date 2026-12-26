/**
 * How a computer player walks and looks around. The brains say where to go and what to face;
 * this turns it into keys and a mouse that moves the way a hand does.
 */
import { ON_GROUND, TICK, idleInput, type Game, type Input, type Player } from './game';
import { clamp, dist, landHeight, storey, type Vec2 } from './island';
import { carriedBy, currentAt } from './current';
import { PERSON, Pose, angleBetween, armsOf, climbing, movePlayer, heightOf, radiusOf } from './move';
import { atSea, clearWalk, open, raised, shoreOf, upstairs, walkable, type Planner, type Step } from './path';

/** `swim`: worth getting wet for. */
export type Goal = Vec2 & { y?: number; swim?: boolean };
export type Press = 'tapUse' | 'act' | 'feed' | 'drop' | 'lantern' | 'gadget' | 'jump' | 'dive';

/** What a brain wants of its body. Kept until changed, except for presses, which happen once. */
export interface Orders {
  to?: Goal;
  /** Close enough. */
  stop: number;
  run: boolean;
  /** Turns and decides faster. */
  panic: boolean;
  /** Look this way instead of where you walk. */
  look?: number;
  pitch: number;
  /** E held down. */
  use: boolean;
  /** The hands are shut. */
  grab?: boolean;
  shun?: Vec2;
  /** Where he was a while ago. */
  round?: Vec2;
  press: Press[];
}
export const freshOrders = (): Orders => ({ stop: 0.6, run: false, panic: false, pitch: 0, use: false, press: [] });

export const angleTo = (a: Vec2, b: Vec2) => Math.atan2(b.x - a.x, b.z - a.z);
const FLAT = TICK;

export class Body {
  orders = freshOrders();
  /** Set when there seems to be no way to the goal. The brain should think of something else. */
  lost = false;
  /** Things on the ground to walk round, such as a snare it has noticed. */
  readonly minding = new Set<number>();
  private spin = 0;
  private way: number;
  private path: Step[] = [];
  private at = 0;
  private pathTo: Vec2 = { x: 0, z: 0 };
  private pathTime = -99;
  private pathRound?: Vec2;
  private askTime = -99;
  private next?: Vec2;
  private nextTime = 0;
  /** Straight at this wall and up it. */
  private wall?: { from: Vec2; to: Vec2 & { y: number }; until: number };
  /** Where it stood in vain below an edge, and until when it looks for another way. */
  private missed: (Vec2 & { until: number })[] = [];
  /** Looked for a way up there, and there is none. */
  stuck = false;
  /** No way up was found: the next one is looked for the plain way, which at least brings him near. */
  private plain = false;
  private leap?: { before: Vec2; middle: Vec2; to: Vec2; until: number };
  private noLeap = 0;
  private mark: Vec2;
  private tried = 0;
  private trouble = 0;
  private nudge = 0;
  private nudgeUntil = 0;
  private glance = 0;
  private glanceUntil = 0;
  private nextGlance: number;
  private airborne = 0;
  /** Searches in a row that found no way. */
  private fails = 0;
  /** The way it has only leads to the foot of the house. */
  private rough = false;
  private off?: Vec2 & { until: number };
  private lay = false;
  /** Something out at sea, where to go in for it, and whether it is in the water already. */
  private dip?: { to: Vec2; shore?: Vec2; wet: boolean };
  private pressed = false;

  constructor(private game: Game, private planner: Planner, private rng: () => number, private p: Player, private quick: number) {
    this.way = p.aim;
    this.mark = { x: p.x, z: p.z };
    this.nextGlance = 7 + rng() * 5;
  }

  /** The way the feet are going. */
  get wayTo(): number {
    return this.way;
  }

  /** Nothing in particular to do with the feet. */
  halt(): void {
    this.orders.to = undefined;
    this.orders.run = false;
  }

  /** Up to somebody who stands higher than a jump. */
  scale(to: Vec2 & { y: number }): void {
    if (!this.wall && this.p.grounded) this.wall = { from: { x: this.p.x, z: this.p.z }, to: { x: to.x, y: to.y, z: to.z }, until: this.now + 1.6 };
  }

  arrived(): boolean {
    const { to, stop } = this.orders;
    return !to || (dist(this.p, to) < stop + 0.05 && Math.abs((to.y ?? this.p.y) - this.p.y) < 1.6);
  }

  private get now() {
    return this.game.world.time;
  }

  drive(): Input {
    const { p, orders: o, now } = this;
    if (p.limp > 0 || p.status !== 'up') {
      this.lay = true;
      this.spin = 0;
      this.path = [];
      this.leap = undefined;
      const input = idleInput(p.aim);
      o.press.length = 0;
      return input;
    }
    if (this.lay) {
      // On your feet again, facing the way you lie.
      this.lay = false;
      p.aim = this.way = p.yaw;
    }
    const input = idleInput(p.aim);
    const free = p.stun <= 0 && p.hiding < 0 && !this.game.frozen(p);
    const target = free ? this.steer() : undefined;
    let heading = this.way;
    let push = 0;
    if (target) {
      heading = angleTo(p, target);
      heading = this.around(heading, target);
      if (now < this.nudgeUntil) heading += this.nudge;
      const off = Math.abs(angleBetween(p.aim, heading));
      // From standing, people turn first and then go.
      if (p.speed < 0.6 && this.tried === 0 && o.look === undefined && off > (o.panic ? 1.9 : 0.9)) this.way = heading;
      else push = 1;
      const turn = angleBetween(this.way, heading);
      this.way = p.speed < 0.8 ? heading : this.way + clamp(turn, -1, 1) * Math.min(1, (o.panic ? 15 : 10) * FLAT * (1 + Math.max(0, Math.abs(turn) - 1)));
      // Slow down for the last step instead of running past.
      const left = o.to ? dist(p, o.to) : 9;
      if (left < 1.4 && !o.run && !this.leap) push = clamp(left / 1.4, 0.45, 1);
    }
    input.mx = Math.sin(this.way) * push;
    input.mz = Math.cos(this.way) * push;
    input.sprint = o.run && push > 0 && !(this.path[this.at + 2]?.climb || this.path[this.at + 1]?.climb);
    this.look(input, push > 0, heading);
    this.buttons(input, free);
    if (this.wall && this.haul(input, free)) return input;
    this.watch(push > 0 && free && p.heldBy < 0);
    // Caught in a snare: tap, tap, tap.
    if (p.snared > 0 && p.stun > 0) input.jump = Math.floor(now * 7 * this.quick) % 2 === 0;
    if (this.pressed && p.snared <= 0) input.jump = false;
    this.pressed = input.jump;
    return input;
  }

  private pull(input: Input): void {
    input.mx = Math.sin(this.way);
    input.mz = Math.cos(this.way);
    input.sprint = false;
  }

  /** With the Junkman about nobody climbs after anybody, and every way is looked for as it was before that. */
  get low(): boolean {
    return this.game.world.killerLook === 'junkman';
  }

  private ghost?: { p: Player; from: Vec2; t: number; held?: number };
  /** The same on a body that is not there, moved by the very rules of the game: does that edge hold? */
  private grip = (foot: Vec2 & { y: number }, to: Vec2 & { y: number }, ticks: number): boolean | undefined => {
    if (!this.ghost || this.ghost.from !== foot) {
      this.ghost = { from: foot, t: 0, p: { ...this.p, x: foot.x, y: foot.y, z: foot.z, vx: 0, vy: 0, vz: 0, speed: 0, stun: 0, pose: Pose.stand, poseTime: 0, grounded: true, jumpHeld: false, buffer: 0, ledge: 0, limp: 0, hiding: -1, heldBy: -1 } };
    }
    const g = this.ghost;
    for (; ticks > 0; ticks--, g.t++) {
      const { p } = g;
      const input = idleInput(angleTo(p, to));
      input.mx = Math.sin(input.yaw);
      input.mz = Math.cos(input.yaw);
      input.jump = p.grounded ? g.t > 6 && !p.jumpHeld : p.vy > 0;
      movePlayer(p, input, TICK, false, false);
      if (p.grounded && p.y > to.y - (to.y - foot.y > 1 ? 0.9 : 0.25)) return true;
      if (climbing(p)) g.held = Math.max(110, g.t + 20);
      if (g.t > (g.held ?? 45)) return false;
      if (dist(p, foot) > 2.5) return false;
    }
    return undefined;
  };

  /** Runs at the wall, jumps as he touches it and holds on. The arms do the rest (move.ts). */
  private haul(input: Input, free: boolean): boolean {
    const { p, now } = this;
    const { from, to } = this.wall!;
    // Pulling himself up takes as long as it takes.
    if (climbing(p) && !this.low) this.wall!.until = Math.max(this.wall!.until, now + 0.35);
    const { until } = this.wall!;
    const up = p.grounded && p.y > to.y - (this.low || to.y - p.y > 1 ? 0.9 : 0.25);
    if (!free || up || (now > until && !climbing(p))) {
      this.wall = undefined;
      if (!up && free && !this.low) {
        this.path = [];
        this.missed.push({ ...from, until: now + 20 });
      }
      return false;
    }
    this.way = angleTo(p, to);
    this.pull(input);
    const ready = this.low ? p.speed < 1.2 && now > until - 1.45 : (p.speed < 1.2 || now > until - 1.35) && now > until - 1.5;
    input.jump = p.grounded ? !this.pressed && ready : p.vy > 0;
    this.pressed = input.jump;
    return true;
  }

  /** The point to walk at right now, or nothing when there. */
  private steer(): Vec2 | undefined {
    const { p, orders: o, now } = this;
    if (this.wall && !this.low) return this.wall.to;
    if (!o.to) return undefined;
    if (this.leap) return this.vault();
    if (this.arrived()) return undefined;
    if (now >= this.nextTime || !this.next || dist(p, this.next) < 0.5) {
      this.nextTime = now + 0.1;
      this.next = this.choose(o.to);
    }
    return this.next;
  }

  private choose(to: Goal): Vec2 | undefined {
    const { p, orders: o, now } = this;
    // The current has them: nothing out here is worth a heart.
    const sea = carriedBy(p);
    if (sea.deep || (sea.pull > 0.9 && !to.swim)) {
      o.run = true;
      return shoreOf(p) ?? { x: p.x - sea.x * 9, z: p.z - sea.z * 9 };
    }
    if (to.swim && currentAt(to.x, to.z).deep) return void (this.lost = true);
    if (to.swim && atSea(to)) {
      if (!this.dip || dist(this.dip.to, to) > 6) this.dip = { to: { x: to.x, z: to.z }, shore: shoreOf(to), wet: false };
      const { dip } = this;
      if (!dip.shore) return void (this.lost = true);
      dip.wet ||= p.pose === Pose.swim || dist(p, dip.shore) < 1.5;
      if (dip.wet) return to;
      to = dip.shore;
    } else {
      this.dip = undefined;
      // No route begins this far out.
      const shore = p.role !== 'killer' && p.pose === Pose.swim && atSea(p) ? shoreOf(p) : undefined;
      if (shore && dist(p, shore) > 9) return shore;
    }
    const d = dist(p, to);
    const radius = radiusOf(p) + 0.06;
    const tall = heightOf(p) - 0.1;
    // Right over his head is not yet there.
    const above = !o.shun && o.to?.y !== undefined && Math.abs(o.to.y - p.y) > 1.5 && !!(storey(p) || storey(o.to as Vec2 & { y: number }));
    if (d < 20 && !o.shun && !above && walkable(p, to, radius, tall)) {
      this.path = [];
      return to;
    }
    if (p.pose === Pose.swim && d < 20 && clearWalk(p, to)) return to;
    const on = this.path[this.at];
    const astray = !!on && (dist(p, on) > 4 || (!this.low && p.grounded && on.y !== undefined && on.y - p.y > 1));
    const stale = !this.path.length || this.rough || astray || dist(this.pathTo, to) > 1.5 + d * 0.12 || (this.trouble > 1 && now - this.pathTime > 1) || (d > 25 && o.round !== undefined && o.round !== this.pathRound);
    if (stale && (this.low || p.grounded || p.pose === Pose.swim || !raised(p)) && !this.planner.busy(p.id) && now - this.askTime > (o.panic ? 0.25 : 0.5)) this.ask(to);
    if (!this.path.length) return (!above || (!this.low && d > 6 && this.planner.busy(p.id))) && clearWalk(p, to) ? to : this.meanwhile(to, d) ?? this.getOff();
    // How far along are we?
    let best = Infinity;
    for (let i = this.at; i < Math.min(this.path.length, this.at + 14); i++) {
      if ((this.path[i].leap || this.path[i].climb) && i > this.at) break;
      const s = this.path[i];
      const far = dist(p, s) + Math.abs((s.y ?? p.y) - p.y);
      if (far <= best) {
        best = far;
        this.at = i;
      }
    }
    let limit = this.path.length - 1;
    for (let i = this.at + 1; i <= Math.min(limit, this.at + 14); i++) {
      const s = this.path[i];
      if (s.climb) {
        const foot = this.path[i - 1];
        if (dist(p, foot) < 0.4 && p.grounded && Math.abs(p.y - (foot.y ?? p.y)) < 0.6) {
          this.at = i;
          this.wall = { from: { x: foot.x, z: foot.z }, to: { x: s.x, z: s.z, y: s.y! }, until: now + 1.6 };
          return s;
        }
        if (i - this.at <= 2) return foot;
        limit = i - 1;
        break;
      }
      if (!s.leap) continue;
      if (p.carry >= 0 || p.grip >= 0 || now < this.noLeap) {
        this.path = [];
        return undefined;
      }
      if (dist(p, s.leap.before) < 0.8) {
        this.leap = { ...s.leap, to: s, until: now + 2.8 };
        this.at = i;
        return this.vault();
      }
      if (i - this.at <= 2) return s.leap.before;
      limit = i - 1;
      break;
    }
    if (this.at >= this.path.length - 1) return dist(p, to) < 2.5 && !above ? to : ((this.path = []), undefined);
    for (const ahead of [14, 9, 6, 4, 2]) {
      const q = this.path[Math.min(limit, this.at + ahead)];
      if (dist(p, q) > 0.6 && walkable(p, q, radius, tall)) return q;
    }
    return this.path[Math.min(limit, this.at + 1)];
  }

  private amble?: Vec2 & { until: number };
  /** The killer does not stand about until his way is found: on he goes, more or less towards it, where the ground is clear. */
  private meanwhile(to: Goal, d: number): Vec2 | undefined {
    const { p, now } = this;
    if (this.low || p.role !== 'killer' || d < 1 || !this.planner.busy(p.id)) return undefined;
    if (atSea(p)) return shoreOf(p);
    // In the air he waits for the ground, unless he bounces up and down on one spot.
    const bobs = !p.grounded && p.speed < 0.3 && !climbing(p);
    if (!p.grounded && !bobs) return undefined;
    if (this.amble && now < this.amble.until && dist(p, this.amble) > 0.7) return this.amble;
    const ahead = angleTo(p, to);
    // Not back again to where he has just come from, unless there is nothing else.
    for (const [far, most] of [[5, 2.2], [2.5, 2.2], [1.2, 9]]) {
      if (far > d + 2) continue;
      for (const turn of [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.3, -2.3]) {
        if (this.amble && Math.abs(angleBetween(this.way, ahead + turn)) > most) continue;
        const at = { x: p.x + Math.sin(ahead + turn) * far, z: p.z + Math.cos(ahead + turn) * far };
        if (walkable(p, at, radiusOf(p) + 0.06, heightOf(p) - 0.1)) {
          this.amble = { ...at, until: now + 1.6 };
          return this.amble;
        }
      }
    }
    // On a stump or a low crate nothing counts as clear: down from it.
    for (const turn of raised(p) && !bobs ? [] : [0, 0.8, -0.8, 1.6, -1.6, 2.4, -2.4, 3.1]) {
      const at = { x: p.x + Math.sin(ahead + turn) * 1.5, z: p.z + Math.cos(ahead + turn) * 1.5 };
      if (!open(at)) continue;
      this.amble = { ...at, until: now + 1 };
      return this.amble;
    }
    this.amble = undefined;
    return undefined;
  }

  /** The way begins where he asked for it, and he has walked on: straight to the farthest of its first points he can see from here. */
  private cut(path: Step[]): Step[] {
    const { p } = this;
    if (p.role !== 'killer' || !this.amble || path.length < 2) return path;
    this.amble = undefined;
    const end = path.findIndex((s) => s.climb || s.leap || s.y !== undefined);
    for (let i = Math.min(end < 0 ? path.length : end, 40) - 1; i > 0; i -= 2) if (dist(p, path[i]) < 14 && walkable(p, path[i], radiusOf(p) + 0.06, heightOf(p) - 0.1)) return path.slice(i);
    return path;
  }

  /** No way leads anywhere from here, on top of a cupboard for one: off it, whichever way, and look again. */
  private getOff(): Vec2 | undefined {
    const { p, now } = this;
    if (this.fails < 3) return undefined;
    if (!this.off || now > this.off.until || dist(p, this.off) < 0.5) {
      const a = this.rng() * Math.PI * 2;
      this.off = { x: p.x + Math.sin(a) * 3, z: p.z + Math.cos(a) * 3, until: now + 1.1 };
    }
    return this.off;
  }

  /** From far off first to the house, over the squares, and only there up its stairs. */
  private ask(to: Goal, close = (upstairs(this.p) && (this.low || raised(this.p))) || (to.y !== undefined && (this.low || raised(to as Vec2 & { y: number })) && upstairs(to as Vec2 & { y: number }) && (dist(this.p, to) < 24 || !storey(to as Vec2 & { y: number })))): void {
    const { p, orders: o, now } = this;
    const { plain } = this;
    this.plain = false;
    let high = !this.low && !plain && p.role === 'killer' && p.carry < 0 && to.y !== undefined && raised(to as Vec2 & { y: number });
    // Off towards it at once, and the way up on the walk.
    this.rough = high && !this.path.length && !raised(p) && dist(p, to) > 7;
    if (this.rough) high = close = false;
    this.askTime = this.rough ? -99 : now;
    this.pathRound = o.round;
    this.planner.ask(p.id, {
      a: { x: p.x, y: p.y, z: p.z }, b: { x: to.x, y: to.y ?? (storey(p) ? landHeight(to.x, to.z) : p.y), z: to.z }, close, urgent: o.panic,
      radius: radiusOf(p), tall: heightOf(p) - 0.1, shun: o.shun, round: o.round,
      windows: p.role !== 'killer' && p.carry < 0 && now > this.noLeap, up: high ? armsOf(p) : undefined, not: high ? (this.missed = this.missed.filter((m) => m.until > now)) : undefined, grip: this.grip, low: this.low,
      done: (found) => this.join(found, high, (path) => {
        this.path = this.cut(path);
        this.at = 0;
        this.pathTo = { x: to.x, z: to.z };
        this.pathTime = this.now;
        // One that ends where it stands is none.
        this.fails = path.length && (dist(p, path[path.length - 1]) > 1.2 || dist(p, to) < 2.5) ? 0 : this.fails + 1;
        const end = path[path.length - 1];
        this.stuck = plain ? this.stuck && !(end && dist(end, to) < 2 && Math.abs((end.y ?? p.y) - (to.y ?? p.y)) < 1.2) : high && !path.length;
        this.plain = high && !path.length;
        if (!path.length) this.lost = true;
      }),
    });
  }

  /** A way up takes a while to find, and he has walked on: from where he is now to its foot, not back to where he asked. */
  private join(found: Step[], high: boolean, done: (path: Step[]) => void): void {
    const { p } = this;
    const i = high ? found.findIndex((s) => s.y !== undefined) : -1;
    if (i < 1 || raised(p) || dist(p, found[0]) < 1.5) return done(found);
    this.planner.ask(p.id, {
      a: { x: p.x, y: p.y, z: p.z }, b: { x: found[i].x, y: found[i].y!, z: found[i].z }, close: false, urgent: true, radius: radiusOf(p), tall: heightOf(p) - 0.1,
      done: (way) => done(way.length ? [...way, ...found.slice(i)] : found),
    });
  }

  /** The way it has gets it nowhere: another one, looked for closely. */
  again(): void {
    this.path = [];
    this.leap = undefined;
    if (this.orders.to && !this.planner.busy(this.p.id)) this.ask(this.orders.to, true);
  }

  /** Over a window sill. */
  private vault(): Vec2 | undefined {
    const { p, now } = this;
    const leap = this.leap!;
    if (dist(p, leap.to) < 0.6 && !climbing(p)) {
      this.leap = undefined;
      return undefined;
    }
    if (now > leap.until) {
      this.leap = undefined;
      this.path = [];
      this.noLeap = now + 25;
      return undefined;
    }
    if (p.grounded && p.pose === Pose.stand && dist(p, leap.middle) < 1.05 && dist(p, leap.to) > dist(leap.middle, leap.to)) this.orders.press.push('jump');
    return leap.to;
  }

  /** Bends the way round people and loose crates. */
  private around(heading: number, target: Vec2): number {
    const { p, game: { world } } = this;
    const sin = Math.sin(heading);
    const cos = Math.cos(heading);
    let bend = 0;
    const left = dist(p, target);
    const check = (x: number, z: number, wide: number, far: number, weight: number) => {
      const front = (x - p.x) * sin + (z - p.z) * cos;
      const side = (x - p.x) * cos - (z - p.z) * sin;
      const room = wide + radiusOf(p) + 0.15;
      if (front < 0 || front > far || Math.abs(side) > room) return false;
      bend += (side > 0 ? -1 : 1) * (1 - Math.abs(side) / room + 0.25) * weight * (1 - front / far + 0.2);
      return front < 1.5 && Math.abs(side) < room - 0.2;
    };
    for (const o of world.props) {
      if (o.kind === 'ball' || Math.abs(o.x - p.x) > 3 || Math.abs(o.z - p.z) > 3 || Math.abs(o.y - p.y) > 1.2) continue;
      if (dist(o, target) < 0.8 && left < 1.6) continue;
      const wall = check(o.x, o.z, 0.5, 2.6, 0.9);
      if (wall && p.grounded && this.airborne <= 0 && p.carry < 0 && p.speed > 3 && o.y < p.y + 0.7) {
        this.orders.press.push('jump');
        this.airborne = 1;
      }
    }
    for (const i of this.minding) {
      const it = i < 0 ? { ...world.nooses![-1 - i], holder: ON_GROUND } : world.items[i];
      if (it.holder === ON_GROUND && Math.abs(it.x - p.x) < 4 && Math.abs(it.z - p.z) < 4) check(it.x, it.z, 0.75, 3, 1.3);
    }
    for (const q of world.players) {
      if (q === p || q.hiding >= 0 || q.status === 'ghost' || q.status === 'escaped' || p.grip === PERSON + q.id) continue;
      if (Math.abs(q.x - p.x) > 3 || Math.abs(q.z - p.z) > 3 || dist(q, target) < 1.6) continue;
      check(q.x, q.z, 0.45, 2.4, 0.8);
    }
    this.airborne = Math.max(0, this.airborne - FLAT);
    return heading + clamp(bend, -0.9, 0.9);
  }

  /** Moves the mouse. */
  private look(input: Input, moving: boolean, heading: number): void {
    const { p, orders: o, now } = this;
    let want = o.look ?? (moving || o.to ? heading : p.aim);
    if (o.look === undefined && moving && !o.panic) {
      if (now > this.nextGlance) {
        this.glance = (0.45 + this.rng() * 0.75) * (this.rng() < 0.5 ? 1 : -1);
        this.glanceUntil = now + 0.5 + this.rng() * 0.8;
        this.nextGlance = this.glanceUntil + 2 + this.rng() * 6;
      }
      if (now < this.glanceUntil) want += this.glance;
    }
    const off = angleBetween(p.yaw, p.aim);
    // While running, looking back turns the head and leaves the legs to it.
    const apart = moving && Math.abs(angleBetween(this.way, want)) > 0.7;
    input.first = !apart && Math.abs(off) < 0.3;
    if (!input.first && !moving) want = p.yaw;
    const most = (o.panic ? 9.5 : 5.5) * this.quick;
    const diff = angleBetween(p.aim, want);
    const speed = Math.abs(diff) < 0.02 ? 0 : clamp(diff * 8, -most, most);
    const jerk = (o.panic ? 95 : 48) * this.quick * FLAT;
    this.spin += clamp(speed - this.spin, -jerk, jerk);
    input.yaw = p.aim + this.spin * FLAT;
    input.pitch = o.pitch;
    // Aiming a musket it looks along the barrel, not past its shoulder.
    if (p.fuse > 0) input.first = true;
  }

  private dive = 0;
  private buttons(input: Input, free: boolean): void {
    const { p, orders: o } = this;
    input.use = o.use;
    if (o.grab) input.grab = true;
    for (const key of o.press) {
      if (key === 'jump') input.jump = true;
      else if (key === 'dive') this.dive = 0.24;
      else input[key] = true;
    }
    o.press.length = 0;
    if (this.dive > 0) {
      // Jump, then jump again in the air.
      if (this.dive === 0.24) input.jump = true;
      this.dive = Math.max(0, this.dive - FLAT);
      if (this.dive === 0) input.jump = !p.grounded;
    }
    // Out of the water, and out of someone's grip.
    if (free && ((p.pose === Pose.swim && this.rng() < 0.05) || (p.heldBy >= 0 && this.rng() < 0.03))) input.jump = true;
  }

  /** Notices when the legs go but the scenery does not. */
  private watch(trying: boolean): void {
    const { p, now } = this;
    if (climbing(p) || !trying) {
      this.tried = trying ? this.tried : 0;
      if (!trying) this.mark = { x: p.x, z: p.z };
      return;
    }
    this.tried += FLAT;
    if (dist(p, this.mark) > 0.7) {
      this.mark = { x: p.x, z: p.z };
      this.tried = FLAT;
      this.trouble = Math.max(0, this.trouble - 0.34);
      return;
    }
    if (this.tried < 0.4) return;
    this.tried = FLAT;
    this.mark = { x: p.x, z: p.z };
    this.trouble = Math.floor(this.trouble) + 1;
    this.nudge = (this.trouble % 2 ? 1 : -1) * (0.9 + this.rng() * 0.6) * (this.rng() < 0.7 ? 1 : -1);
    this.nudgeUntil = now + 0.25 + this.rng() * 0.2;
    if (p.grounded) this.orders.press.push('jump');
    if (this.trouble === 3 && this.orders.to && !this.planner.busy(p.id)) this.ask(this.orders.to, dist(p, this.orders.to) < 25 || upstairs(p));
    if (this.trouble >= 4) {
      this.lost = true;
      this.trouble = 0;
      this.path = [];
      this.leap = undefined;
    }
  }
}
