/**
 * Work that takes a while: whoever does it sets the lantern down, bends to the thing and has both hands on it. It is read from what
 * everybody's browser knows, so it looks the same on every screen, and it changes nothing in the match.
 */
import * as THREE from 'three';
import { GONE, IN_BOAT, JAM, ON_GROUND, REACH, atHelm, isJammed, isPart, type Player, type World } from '../sim/game';
import { BOAT, LOCKS, PIER, clamp, pushOut } from '../sim/island';
import { reach } from '../sim/move';
import { kegFor } from '../sim/powder';
import { CRATE, crateFor } from '../sim/twists/drop';
import { rowboatFor, spotOf } from '../sim/twists/rowboat';
import { PROJECTOR, fromHouse } from '../sim/vaulthouse';
import { coverAt, touchFor } from '../sim/vaults';
import { isKnot } from '../sim/knots';

const { sin, cos, abs, min, max, hypot, exp, PI, sqrt, floor } = Math;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const step = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const ease = (rate: number, dt: number) => 1 - exp(-rate * dt);

// --- When, in seconds. First person goes by the same. ---------------------------------------------------------
/** A tap is not work yet. */
export const TAP = 0.1;
/** The lantern stands this long after that, and both hands are on the thing. */
export const DOWN = 0.24;
export const GRIP = 0.45;
/** One heave: as often as the thing creaks (game.ts). */
export const HEAVE = 0.8;
/** It comes loose: hardest here, over there. */
export const JERK = [0.09, 0.42] as const;
/** Then the lantern comes up again. */
export const WAIT = 0.3;
export const UP = 0.45;
/** After helping somebody up only once they stand. */
const STANDS = 1.05;
/** The killer comes. */
export const SNATCH = 0.18;
/** Down for a coconut and up again. */
export const PICK = 0.46;

const OFF = new THREE.Vector3();
/** From the ring of the lantern down to its foot. */
const TALL = 0.51;

export type Task = 'pull' | 'friend' | 'cord' | 'wind' | 'smear' | 'pry' | 'push' | 'light';
export interface Toil {
  is: Task;
  /** Where the hands go, and how far they are apart from its middle. */
  x: number; y: number; z: number; wide: number;
  /** How far from it one stands. 0: wherever they are. */
  room: number;
  /** How much of it is left, 0 to 1, and the seconds until it gives another bit. */
  left: number; next: number;
}

/** How far the crank in the post office has turned (slides.ts). */
export const winding = { spin: 0 };
/** The handle at the end of the motor's cord hangs here while nobody pulls. */
export const MOTOR = { x: 0, y: 1.42, z: -2.95 };

/** What somebody has their hands on while they hold the key, in the order of the rules. A confession is none of these. */
export function toilOf(world: World, p: Player, out: Toil): Toil | undefined {
  if (!(p.hold > 0) || p.status !== 'up' || p.limp > 0 || p.carry >= 0) return undefined;
  const set = (is: Task, x: number, y: number, z: number, wide: number, room: number, left = 1, next = 0) => Object.assign(out, { is, x, y, z, wide, room, left, next });
  if (p.role !== 'killer') {
    const q = world.players.find((o) => o.status === 'down' && o !== p && o.heldBy < 0 && o.limp <= 0 && reach(p, o) < REACH + 0.1);
    if (q) return set('friend', q.x, q.y + 0.35, q.z, 0.1, 0);
    if (atHelm(p) && world.items.every((i) => !isPart(i) || i.holder === IN_BOAT)) {
      const [s, c] = [sin(PIER.yaw), cos(PIER.yaw)];
      return set('cord', BOAT.x + MOTOR.z * s, MOTOR.y, BOAT.z + MOTOR.z * c, 0.05, 0);
    }
    const jam = world.items.find((i) => isJammed(i) && !isKnot(i) && i.holder === ON_GROUND && reach(p, i) < REACH + 0.1);
    if (jam) {
      // By its shoulders, or by the edge for whoever stands beside it.
      const [ax, az] = [1 - 2 * (jam.q[1] ** 2 + jam.q[2] ** 2), 2 * (jam.q[0] * jam.q[2] - jam.q[3] * jam.q[1])];
      const d = hypot(jam.x - p.x, jam.z - p.z) || 1;
      const flat = abs((ax * (jam.z - p.z) - az * (jam.x - p.x)) / d);
      return set('pull', jam.x, jam.y + 0.46, jam.z, lerp(0.05, 0.17, flat), 0.54, jam.stuck / JAM, jam.stuck / HEAVE);
    }
    if (p.grip < 0 && kegFor(world, p) >= 0) {
      const o = world.props[world.kegs![kegFor(world, p)].prop];
      return set('light', o.x, o.y + 0.3, o.z, 0, 0);
    }
  }
  if (p.grip >= 0) return undefined;
  const { twist } = world;
  if (twist?.name === 'drop') {
    const at = crateFor(twist, world.time, p);
    if (at) {
      // The nearest bit of its rim.
      const [dx, dz] = [p.x - at.x, p.z - at.z];
      const far = max(abs(dx), abs(dz)) || 1;
      return set('pry', at.x + (dx / far) * CRATE.half, at.y + CRATE.high * 0.72, at.z + (dz / far) * CRATE.half, 0.16, 0.4, 1 - twist.open, 0);
    }
  }
  if (twist?.name === 'rowboat' && rowboatFor(twist, world.time, p) === 'push') {
    const b = spotOf(twist, world.time)!;
    const [s, c] = [sin(twist.yaw), cos(twist.yaw)];
    const [dx, dz] = [p.x - b.x, p.z - b.z];
    const [across, along] = [clamp(dx * c - dz * s, -0.7, 0.7), clamp(dx * s + dz * c, -1.6, 1.6)];
    return set('push', b.x + across * c + along * s, max(p.y, 0) + 0.5, b.z - across * s + along * c, 0.2, 0);
  }
  const t = touchFor(world, p);
  if (t?.do === 'wind') {
    const l = LOCKS[t.vault];
    const at = fromHouse(l.lamp, PROJECTOR.x + 0.12 + 0.17 * sin(winding.spin), PROJECTOR.z + 0.3);
    return set('wind', at.x, l.y + PROJECTOR.y - 0.02 + 0.17 * cos(winding.spin), at.z, 0.04, 0.4);
  }
  if (t?.do === 'smear') {
    const v = world.vaults![t.vault];
    const at = coverAt(LOCKS[t.vault], v.under);
    return set('smear', at.x, at.y, at.z, 0.1, 0.4);
  }
  return undefined;
}

/** The part of motion.ts that is needed here. */
interface Pose {
  want: Float32Array;
  readonly f: { waist: number; shoulder: readonly number[] };
  readonly size: number;
  readonly long: number;
  readonly leg: number;
  /** How high off the ground a fright throws them (startle.ts). */
  leap: number;
  handTo(s: number, x: number, y: number, z: number): void;
}
/** Places in the row of numbers (motion.ts has all of them). */
const [HX, HY, HZ, HP, HR, CP, CW, CR, NP, LX, RX, EL, ER] = [0, 1, 2, 3, 5, 6, 7, 8, 9, 12, 15, 31, 32];
/** Whether the lantern leaves the hand for it. One needs its flame for a keg, and a boat that slides away leaves it behind. */
const SETS = new Set<Task>(['pull', 'friend', 'cord', 'wind', 'smear', 'pry']);

export class Labour {
  /** What their hands are on now. */
  now?: Toil;
  /** Seconds since they began, and since they let go. */
  on = 0;
  off = 9;
  /** Seconds since it came loose in their hands. */
  loose = 9;
  private last: Toil = { is: 'pull', x: 0, y: 0, z: 0, wide: 0, room: 0, left: 1, next: 0 };
  /** Where the lantern is: in the hand, on its way down, on the ground, on its way up. */
  lamp: 'hand' | 'down' | 'stands' | 'up' = 'hand';
  /** Where its ring is while it stands. */
  readonly spot = new THREE.Vector3();
  private t = 0;
  private long = UP;
  /** How much of the right hand is at the lantern. */
  private fetch = 0;
  /** How far they bend, 0 to 1. */
  private bent = 0;
  private beat = 0;
  /** Something small just picked up. */
  private pick = { x: 0, y: 0, z: 0, t: 9 };
  private had?: { food: number; powder: number; hp: number };
  /** Where each hand is wanted, seen from the body. */
  private grips = [0, 1].map(() => ({ on: false, x: 0, y: 0, z: 0, k: 1 }));
  /** Where the cord ends, in the world, as long as somebody pulls it. */
  cord = 0;

  private aim = [0, 1].map(() => ({ on: false, at: new THREE.Vector3(), miss: new THREE.Vector3() }));
  /** Every body has other fists. Where one really is tells how much further the arm must go, so that it closes on the thing. */
  felt(s: number, palm: THREE.Vector3, dt: number): void {
    const a = this.aim[s];
    if (a.on && this.now) a.miss.addScaledVector(OFF.copy(a.at).sub(palm), ease(9, dt)).clampLength(0, 0.16);
    else a.miss.multiplyScalar(exp(-8 * dt));
    a.on = false;
  }

  /** Both feet stand wide. */
  get braced(): boolean { return !!this.now && this.now.is !== 'friend' && this.now.is !== 'light' || this.loose < 0.6; }
  /** Bent over it, on both feet. */
  get stoops(): boolean { return this.braced && !!this.now; }
  /** Down for something small, the lantern held clear of the ground. */
  get picks(): boolean { return this.pick.t < PICK; }
  /** How much of the lantern's weight is on the ground. */
  get rests(): number {
    if (this.lamp === 'hand') return 0;
    const u = this.t / (this.lamp === 'down' ? DOWN : this.long);
    return this.lamp === 'stands' ? 1 : this.lamp === 'down' ? step(0.45, 1, u) : 1 - step(0.42, 0.95, u);
  }
  /** Something keeps the right hand from the load they carry. */
  get away(): number { return this.lamp === 'up' ? this.fetch : 0; }

  /** Seen through their own eyes nothing of this is there. */
  forget(): void {
    this.now = undefined;
    this.lamp = 'hand';
    this.off = this.loose = this.pick.t = 9;
    this.fetch = this.bent = this.cord = 0;
    this.had = undefined;
  }

  /** Reads the match. `still`: they stand where they work. */
  see(world: World, p: Player, dt: number): void {
    const now = toilOf(world, p, this.last);
    if (now) {
      if (!this.now) this.on = 0;
      this.on += dt;
      this.off = 0;
      this.loose = 9;
    } else {
      if (this.now) this.loose = this.now.is === 'pull' && p.carry >= 0 ? 0 : 9;
      this.off += dt;
      this.loose += dt;
    }
    this.now = now;
    // Creaks and heaves go together, also where the number comes in steps.
    this.beat += dt / HEAVE;
    if (now?.is === 'pull') { const lag = -now.next - this.beat; this.beat += (lag - Math.round(lag)) * ease(this.on < 0.1 ? 60 : 5, dt); }
    this.pick.t += dt;
    const { food, powder, hp } = p;
    const { had } = this;
    if (had && p.role !== 'killer' && p.status === 'up' && (food > had.food || powder > had.powder || hp === had.hp + 1)) {
      const it = world.items.filter((i) => i.holder === GONE && !isPart(i) && hypot(i.x - p.x, i.z - p.z) < REACH + 0.3).sort((a, b) => hypot(a.x - p.x, a.z - p.z) - hypot(b.x - p.x, b.z - p.z))[0];
      if (it) this.pick = { x: it.x, y: it.y + 0.28, z: it.z, t: 0 };
    }
    this.had = { food, powder, hp };
  }

  /** The lantern goes down, stands, and is fetched. `near`: they have reached the thing. */
  carry(p: Player, root: THREE.Object3D, near: boolean, dt: number, ground: (x: number, z: number, y: number) => number): void {
    this.t += dt;
    const { now } = this;
    const flees = p.speed > 1.2 || p.limp > 0 || p.stun > 0 || p.windup > 0;
    if (this.lamp === 'hand' || this.lamp === 'up') {
      if (now && SETS.has(now.is) && p.lantern && near && this.on > TAP && !flees && this.place(p, root, ground)) [this.lamp, this.t] = ['down', 0];
      else if (this.lamp === 'up') {
        if (flees) this.long = min(this.long, max(SNATCH, this.t));
        if (this.t >= this.long) this.lamp = 'hand';
      }
    } else if (!p.lantern || p.status !== 'up' || p.limp > 0 || this.spot.distanceTo(root.position) > 3) this.lamp = 'hand';
    else {
      const wait = this.last.is === 'friend' ? STANDS : this.loose < 5 ? WAIT : 0;
      if (this.lamp === 'down' && this.t >= DOWN) [this.lamp, this.t] = ['stands', 0];
      if (flees || (!now && this.off >= wait)) [this.lamp, this.t, this.long] = ['up', 0, flees ? SNATCH : UP];
    }
    const u = this.t / (this.lamp === 'down' ? DOWN : this.long);
    this.fetch = this.lamp === 'down' ? step(0, 0.7, u) : this.lamp === 'up' ? step(0, 0.4, u) * (1 - step(0.5, 1, u)) : max(0, this.fetch - dt / 0.16);
  }

  /** A flat place beside the right foot. */
  private place(p: Player, root: THREE.Object3D, ground: (x: number, z: number, y: number) => number): boolean {
    const [s, c] = [sin(p.yaw), cos(p.yaw)];
    for (const [x, z] of [[-0.44, -0.06], [-0.4, -0.3], [-0.52, 0.2], [-0.3, -0.42], [-0.3, -0.05]]) {
      const at = { x: root.position.x + x * c + z * s, y: root.position.y, z: root.position.z - x * s + z * c };
      const y = ground(at.x, at.z, root.position.y);
      if (abs(y - root.position.y) > 0.3 || pushOut({ ...at, y: y + 0.1 }, 0.12, 0.5)) continue;
      this.spot.set(at.x, y + TALL, at.z);
      return true;
    }
    return false;
  }

  /** Bends the body until `hands` reach a place, seen from the body in its own metres. */
  private bow(m: Pose, x: number, y: number, z: number, wide: number, k: number, back = 1, stretch = 0.86): number {
    const { want: w, f } = m;
    const arm = m.long * stretch;
    const up = f.shoulder[1] - f.waist - 0.06;
    const drop = min(0.25, m.leg * 0.5);
    const gap = (s: number) => {
      const a = w[HP] + 0.74 * s;
      const b = a + w[CP] + 0.4 * s;
      return hypot(w[HY] - drop * s + 0.12 * cos(a) + up * cos(b) - y, w[HZ] - 0.13 * back * s + 0.12 * sin(a) + up * sin(b) - z, max(0, abs(x - w[HX]) + wide - f.shoulder[0]));
    };
    let [s, best, least] = [0, 0, gap(0)];
    if (least > arm) {
      for (s = 0.125; s <= 1; s += 0.125) {
        const g = gap(s);
        if (g < least) [best, least] = [s, g];
        if (g <= arm) break;
      }
      if (s <= 1) { let [a, b] = [s - 0.125, s]; for (let i = 0; i < 4; i++) { const h = (a + b) / 2; if (gap(h) > arm) a = h; else b = h; } s = b; } else s = best;
    }
    this.lean(m, s * k, back);
    return s;
  }
  private lean(m: Pose, s: number, back: number): void {
    const { want: w } = m;
    w[HY] -= min(0.25, m.leg * 0.5) * s;
    w[HP] += 0.74 * s;
    w[CP] += 0.4 * s;
    w[HZ] -= 0.13 * back * s;
  }
  private grip(s: number, x: number, y: number, z: number, k = 1): void { Object.assign(this.grips[s], { on: true, x, y, z, k }); }
  /** Seen from the body, in its own metres. */
  private local(m: Pose, p: Player, root: THREE.Object3D, o: { x: number; y: number; z: number }): [number, number, number] {
    const [dx, dy, dz] = [(o.x - root.position.x) / m.size, (o.y - root.position.y) / m.size, (o.z - root.position.z) / m.size];
    const [s, c] = [sin(p.yaw), cos(p.yaw)];
    return [dx * c - dz * s, dy, dx * s + dz * c];
  }

  /** Both hands on the thing, and the back does the work. */
  pose(m: Pose, p: Player, root: THREE.Object3D, killer: boolean, going: number, time: number, dt: number): string {
    const { want: w, f } = m;
    const job = this.now!;
    const [x0, y0, z0] = this.local(m, p, root, job);
    const x = clamp(x0, -0.35, 0.35);
    const z = clamp(z0, 0.16, max(0.2, m.long * 1.75));
    if (job.is === 'cord') {
      // Down to the handle, then the whole back throws itself into it: with every second cough of the motor.
      const u = p.hold - floor(p.hold);
      const back = this.on < 0.5 ? 0 : u < 0.14 ? step(-0.16, 0.14, u) : u > 0.84 ? step(0.84, 1.14, u) : 1 - step(0.18, 0.66, u);
      const high = f.shoulder[1];
      w[HY] -= lerp(0.11, 0.03, back);
      w[HP] += lerp(0.44, -0.02, back);
      w[CP] += lerp(0.22, -0.1, back);
      w[HZ] += lerp(0.03, -0.12, back);
      w[CW] -= 0.42 * back;
      w[NP] += lerp(0.05, -0.12, back);
      w[NP + 1] += 0.2 * back;
      const [hx, hy, hz] = [lerp(-0.02, -0.15, back), lerp(high * 0.6, high * 0.72, back), lerp(m.long * 1.02, m.long * 0.34, back)];
      this.grip(1, hx - 0.03, hy, hz);
      this.grip(0, hx + 0.04, hy + 0.02, hz + 0.03);
      w[EL] = w[ER] = 0.9;
      this.cord = min(1, this.on / 0.3);
      return this.hold(m);
    }
    if (job.is === 'light') {
      // The flame goes to the fuse, the face stays away from it.
      this.bow(m, x, max(y0, 0.35), z, 0, 0.8);
      w[NP] -= 0.12;
      w[CW] += 0.25;
      this.grip(1, lerp(-0.12, x, 0.6), y0 + 0.42, z - 0.14);
      w[ER] = 0.9;
      return this.hold(m);
    }
    const s = this.bow(m, x, y0, z, job.wide, 0);
    this.bent += (s * (1 - going) * (this.lamp === 'down' ? 0.35 : 1) - this.bent) * ease(this.bent > 0 ? 11 : 60, dt);
    this.lean(m, this.bent, 1);
    let effort = 0;
    let [ox, oy, oz] = [0, 0, 0];
    if (job.is === 'pull') {
      const u = this.beat - floor(this.beat);
      // Weight builds up in it, it gives a little, and once more.
      effort = (u < 0.3 ? 1 - step(0, 0.3, u) : step(0.42, 0.97, u)) * (0.75 + 0.35 * (1 - job.left)) * step(GRIP - 0.1, GRIP + 0.25, this.on);
      oy = 0.02 * effort;
      w[NP] += 0.1 * effort;
      w[CR] += 0.05 * sin(floor(this.beat + 0.65) * 2.4) * effort;
    } else if (job.is === 'pry') {
      const u = time * 1.15 + p.id * 0.3;
      effort = step(0.15, 0.75, u - floor(u)) * (1 - step(0.84, 1, u - floor(u)));
      w[HR] += 0.07 * effort;
      w[CW] += 0.12 * effort;
      oy = 0.035 * effort;
    } else if (job.is === 'push') {
      const u = time * 0.9 + p.id * 0.3;
      effort = -(0.45 + 0.55 * sin((u - floor(u)) * PI));
      w[HZ] -= 0.08;
    } else if (job.is === 'smear') {
      [ox, oy] = [0.13 * sin(time * 6.2), 0.11 * sin(time * 9.7)];
      w[CW] += ox * 0.8;
    } else if (job.is === 'wind') {
      // The shoulders go round with it.
      w[CP] += 0.05 * sin(winding.spin);
      w[HR] += 0.03 * cos(winding.spin);
    }
    const shake = 0.005 * max(0, effort) * sin(time * 37);
    w[HP] -= 0.14 * effort;
    w[CP] -= 0.12 * effort;
    w[HY] += 0.045 * max(0, effort) + shake;
    w[HZ] -= 0.05 * effort;
    w[HX] += shake;
    // Eyes on the work.
    w[NP] += 0.16 - 0.1 * this.bent;
    const first = this.lamp === 'hand' && !p.lantern ? 0.22 : 0.3;
    const arrive = step(0, first, this.on) * (1 - going);
    this.grip(0, x + job.wide + ox, y0 + oy, z + oz, arrive);
    // The right one comes when the lantern stands. A weapon is not put down, and a lantern that stays is held up.
    const free = !killer && (!p.lantern || this.lamp === 'stands' || this.lamp === 'down');
    if (free) this.grip(1, x - job.wide + (job.is === 'smear' ? -0.12 : ox), y0 + (job.is === 'smear' ? -0.1 : oy), z + oz, arrive);
    w[EL] = w[ER] = job.is === 'pull' ? 0.5 : 0.75;
    return this.hold(m);
  }

  /** It came loose: the weight falls back on the heels, then the load is up. */
  jerk(m: Pose): void {
    const { want: w } = m;
    const t = this.loose;
    if (t > 1) return;
    const low = this.bent * (1 - step(0.02, 0.3, t));
    this.lean(m, low, 1);
    const j = step(0, JERK[0], t) * (1 - step(JERK[0] + 0.05, JERK[1], t));
    w[HP] -= 0.2 * j;
    w[CP] -= 0.26 * j;
    w[NP] -= 0.16 * j;
    w[HZ] -= 0.12 * j;
    w[HY] -= 0.05 * j;
  }

  private hold(m: Pose): string {
    const { want: w } = m;
    for (const s of [0, 1]) {
      const g = this.grips[s];
      if (!g.on) continue;
      if (this.now) this.aim[s].on = g.k > 0.9 && this.now.is !== 'cord' && (!s || this.fetch < 0.1);
      this.aim[s].at.set(g.x, g.y, g.z);
      const { miss } = this.aim[s];
      const h = s ? RX : LX;
      const [x, y, z] = [w[h], w[h + 1], w[h + 2]];
      m.handTo(s, g.x + miss.x * g.k, g.y + miss.y * g.k, g.z + miss.z * g.k);
      w[h] = lerp(x, w[h], g.k);
      w[h + 1] = lerp(y, w[h + 1], g.k);
      w[h + 2] = lerp(z, w[h + 2], g.k);
    }
    return 'toil';
  }

  /** On top of whatever else they do: a hand for the lantern, or down for something small. */
  after(m: Pose, p: Player, root: THREE.Object3D, busy: string): void {
    const { want: w } = m;
    if (!this.now) this.cord = 0;
    const { pick, fetch } = this;
    if (pick.t < PICK && (busy === '' || busy.startsWith('lamp') || busy === 'scared')) {
      const k = step(0, 0.13, pick.t) * (1 - step(0.18, PICK, pick.t));
      const [x, y, z] = this.local(m, p, root, pick);
      const [tx, tz] = [clamp(x, -0.1, 0.4), clamp(z, 0.2, 0.5)];
      const s = this.bow(m, tx, y, tz, 0, k * (1 - 0.4 * min(1, p.speed / 5)), 1.2);
      w[CW] -= 0.22 * k * s;
      // The lantern stays clear of the ground.
      if (p.lantern) this.grip(1, -m.f.shoulder[0] - 0.2, max(TALL + 0.08, m.f.shoulder[1] * 0.62), 0.12, k); else this.grips[1].on = false;
      this.grip(0, tx, max(0.1, y), tz, k);
      this.hold(m);
    } else if (fetch > 0.01) {
      const [x, y, z] = this.local(m, p, root, this.spot);
      const far = hypot(x + m.f.shoulder[0], z);
      const near = min(1, 0.75 / max(far, 0.01));
      const [tx, tz] = [-m.f.shoulder[0] + (x + m.f.shoulder[0]) * near, z * near];
      const was = [this.grips[0].on, this.grips[0].k] as const;
      // Down on that side, not only forward.
      const lack = clamp((m.f.shoulder[1] + w[HY] - (m.f.waist - 0.06) - y - m.long * 0.86) / 0.3, 0, 1);
      w[HR] += 0.14 * fetch * lack;
      w[CR] += 0.34 * fetch * lack;
      w[HY] -= 0.1 * fetch * lack;
      // Whoever runs is up already: only the arm swings down for it.
      this.bow(m, tx, y, tz, 0, fetch * (this.lamp === 'up' && this.long < UP ? 0.35 : 0.85), 1.7, 1);
      this.grips[1].on = false;
      if (was[0]) this.hold(m);
      this.grip(1, tx, y, tz, fetch);
      this.grips[0].on = false;
      this.hold(m);
      w[ER] = lerp(w[ER], 0.8, fetch);
      // A fright does not lift them off the ground while the hand is at the lantern.
      m.leap *= 1 - fetch;
    }
    for (const g of this.grips) g.on = false;
  }
}

/** The cord of the motor, from its housing to the hands. */
export class Cord {
  readonly mesh: THREE.Mesh;
  constructor(material: THREE.Material) {
    const g = new THREE.BufferGeometry();
    // Three flat sides are enough for a string.
    const n = 6;
    const index: number[] = [];
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { const [a, b, c, d] = [i * 3 + k, i * 3 + ((k + 1) % 3), i * 3 + 3 + k, i * 3 + 3 + ((k + 1) % 3)]; index.push(a, c, b, b, c, d); }
    const count = (n + 1) * 3;
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(count * 3).fill(0.577), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(count * 4).map((_, i) => [0.2, 0.14, 0.08, 1][i % 4]), 4));
    g.setAttribute('own', new THREE.BufferAttribute(new Uint8Array(count * 2).map((_, i) => (i % 2 ? 0 : 230)), 2, true));
    g.setIndex(index);
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.frustumCulled = false;
  }
  /** `tight` 0 hangs through, 1 is a straight line. */
  draw(from: { x: number; y: number; z: number }, to: THREE.Vector3, tight: number): void {
    const at = this.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    const [dx, dz] = [to.x - from.x, to.z - from.z];
    const d = sqrt(dx * dx + dz * dz) || 1;
    // It has its place at the motor: whatever is far off is left out (thrift.ts).
    this.mesh.position.set(from.x, from.y, from.z);
    for (let i = 0; i <= 6; i++) {
      const u = i / 6;
      const y = (to.y - from.y) * u - 0.3 * (1 - tight) * 4 * u * (1 - u);
      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * 2 * PI;
        const [r, up] = [0.013 * sin(a), 0.013 * cos(a)];
        at.setXYZ(i * 3 + k, dx * u + (dz / d) * r, y + up, dz * u - (dx / d) * r);
      }
    }
    at.needsUpdate = true;
  }
}
