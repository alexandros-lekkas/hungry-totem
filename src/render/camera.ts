/**
 * Where you look from: over your own right shoulder, or your own eyes.
 *
 * From behind, the camera hangs on a line from a point beside your head, so you stand a little left of the middle and see
 * what is before you. It comes closer in a room, before a clue, and when somebody hunts you. How far back it goes changes gradually with how much
 * room there is, so it draws nearer before a wall reaches it and nothing jumps. It slides aside for a tree. Whatever comes
 * of all that, the last step takes it out of anything solid. tools/eyes.mjs looks at every frame of whole matches.
 */
import * as THREE from 'three';
import { BOARDS, CAGE, inCage } from '../sim/vaulthouse';
import { HIDING_SPOTS, LAMPS, LOCKS, MAP, ROOFS, SPOTS, STREAMS, clearLine, landHeight, movable, solidsAt, type Roof, type Solid } from '../sim/island';
import type { Player, World } from '../sim/game';
import { Emote } from '../sim/emotes';
import { Pose, RUNS } from '../sim/move';
import { settings, swaying } from '../settings';
import type { Person } from './person';
import { swell } from './sea';
import { HIMSELF, SUNK } from '../sim/gimmick';
import { sunk } from '../sim/bored';

export interface CameraPose {
  yaw: number;
  pitch: number;
  first: boolean;
}

/** Nothing solid comes nearer than this: the picture starts 6 cm in front of the eye, and its corners are 10 cm off. */
const SKIN = 0.13;
/** Seconds from your own eyes to behind your back, or home again. */
const SWITCH = 0.34;

const { abs, min, max, sin, cos, hypot, exp, sign } = Math;
const clamp = (v: number, low: number, high: number) => min(high, max(low, v));
const smooth = (t: number) => { const k = clamp(t, 0, 1); return k * k * (3 - 2 * k); };
/** The share of the way to go in this frame, the same at any number of frames a second. */
const ease = (rate: number, dt: number) => 1 - exp(-rate * dt);
/** The larger of two, without a corner where they cross. */
const softMax = (a: number, b: number, soft: number) => { const h = max(0, 1 - abs(a - b) / soft); return max(a, b) + (h * h * soft) / 4; };
const wrap = (a: number) => Math.atan2(sin(a), cos(a));

/** Metres from a point to a solid, negative inside it. */
function gapTo(o: Solid, x: number, y: number, z: number): number {
  const [dx, dz] = [x - o.x, z - o.z];
  const up = max(o.y0 - y, y - o.y1);
  let flat: number;
  if (o.r) flat = hypot(dx, dz) - o.r;
  else {
    const ax = abs(dx * o.cos - dz * o.sin) - o.hx;
    const az = abs(dx * o.sin + dz * o.cos) - o.hz;
    flat = ax > 0 && az > 0 ? hypot(ax, az) : max(ax, az);
  }
  return up > 0 && flat > 0 ? hypot(up, flat) : max(up, flat);
}
/** Walls, also the bits under and over a window, cliffs of stone, floors, cupboards: they hide you. Posts, trunks and furniture do not, but the camera cannot be in them either. */
const isBig = (o: Solid) => !o.bounce && (o.r ? o.r > 0.75 : max(o.hx, o.hz) > (min(o.hx, o.hz) < 0.15 ? 0.2 : o.y1 - o.y0 > 1.3 ? 0.5 : 0.9));

/** Metres to the skin of a pitched roof. The attic under it is air. */
function roofGap(r: Roof, x: number, y: number, z: number): number {
  const [dx, dz] = [x - r.x, z - r.z];
  const [s, c] = [sin(r.turn), cos(r.turn)];
  const [a, b] = [abs(dx * c - dz * s), abs(dx * s + dz * c)];
  const out = max(a - r.w / 2, b - r.d / 2, r.y - 0.1 - y);
  const slope = (2 * r.h) / r.w;
  const skin = abs(y - r.y - r.h * (1 - (2 * a) / r.w)) / hypot(1, slope) - 0.1;
  return out > 0 ? hypot(out, max(0, skin)) : skin;
}

/** Metres from the middle of a locker to just before its doors. */
const PEEP = 0.72;
const FRONT = new THREE.Vector3();
const DOOR = new THREE.Vector3();
/** Water near you that runs over land: both ends of each piece. */
let brooks: [a: typeof STREAMS[number][number], b: typeof STREAMS[number][number]][] = [];
/** All of these within two metres more than is asked for, so that not every picture goes through the whole island. */
const round = { x: 1e9, z: 0, from: HIDING_SPOTS, brooks, lockers: HIDING_SPOTS, roofs: ROOFS };
const nearby = (x: number, z: number): void => {
  // A new island brings a new list.
  if (abs(round.x - x) < 2 && abs(round.z - z) < 2 && round.from === HIDING_SPOTS) return;
  const by = (o: { x: number; z: number }, r: number) => abs(o.x - x) < r + 2 && abs(o.z - z) < r + 2;
  Object.assign(round, {
    x, z, from: HIDING_SPOTS,
    brooks: STREAMS.flatMap((line) => line.slice(1).map((b, i) => [line[i], b] as [typeof b, typeof b])).filter(([a]) => by(a, 14)),
    lockers: HIDING_SPOTS.filter((h) => h.kind === 'locker' && by(h, 9)),
    roofs: ROOFS.filter((r) => by(r, 16)),
  });
};
/** What you stand on, or the water over it. The sea has waves and is asked for apart. */
function ground(x: number, z: number): number {
  const land = landHeight(x, z);
  let deep = 0;
  for (const [a, b] of brooks) {
    const [dx, dz] = [b.x - a.x, b.z - a.z];
    const k = clamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1), 0, 1);
    const over = a.y + (b.y - a.y) * k - land;
    if (over <= deep) continue;
    // Beside its edge it fades, for a step would throw the camera up. Metres over your head it is a fall, not a pond.
    const beyond = hypot(x - a.x - dx * k, z - a.z - dz * k) - (a.w + (b.w - a.w) * k) / 2;
    deep = max(deep, over * (1 - smooth(beyond / 0.8)) * (1 - smooth((over - 1) / 0.8)));
  }
  return land + deep;
}

/** Lockers near you as they are drawn: a box round the thin post that stops people. */
let lockers: Solid[] = [];
const near = (x: number, z: number) => (lockers.length ? [...solidsAt(x, z), ...lockers.filter((o) => abs(o.x - x) < 2 && abs(o.z - z) < 2)] : solidsAt(x, z));

/** Ceilings that are only drawn, such as the boards over the hotel's corridor. */
let boards: Solid[] = [];
let boarded = -1;
function ceilings(): Solid[] {
  if (boarded === MAP) return boards;
  boarded = MAP;
  boards = SPOTS.flatMap((s) => s.blocks.filter((b) => b.hy <= 0.1 && min(b.hx, b.hz) > 0.9 && b.y > 2.2).map((b) => ({
    x: s.x + b.x * cos(s.turn) + b.z * sin(s.turn), z: s.z - b.x * sin(s.turn) + b.z * cos(s.turn), y0: s.y + b.y - b.hy, y1: s.y + b.y + b.hy,
    r: 0, hx: b.hx, hz: b.hz, sin: sin(s.turn + b.turn), cos: cos(s.turn + b.turn), bounce: 0,
  })));
  return boards;
}

/** With `turn`, the way its front looks, the camera goes straight before it. With `low` it lies at your feet, and the camera looks past you at it. */
/** `from`: it stands there instead, with you in the picture, and looks at the thing while you look at `hand`. */
export interface Regard { x: number; y: number; z: number; turn?: number; low?: boolean; from?: { x: number; y: number; z: number }; hand?: { x: number; z: number } }

/** On a low screen your own body would take up half of it: how many times as far back, and metres higher. */
export const FRAME = { back: 1, up: 0 };

/** 1 with the killer at your heels, nothing beyond 13 m. Only of one you could see yourself. */
function threat(world: World, p: Player): number {
  if (p.role === 'killer' || p.status !== 'up' || world.killerWait > 0) return 0;
  const k = world.players.find((q) => q.role === 'killer');
  return k && k.status === 'up' && k.hiding < 0 && k.guise === HIMSELF && !(k.under > 0) ? smooth((13 - hypot(k.x - p.x, k.z - p.z)) / 7) : 0;
}

export class Eye {
  /** 0 through your own eyes, 1 from behind. */
  private back = 0;
  private turn = 0;
  private eye = new THREE.Vector3(1e6, 0, 0);
  private shake = 0;
  /** Over your head: what the camera circles. */
  private pivot = new THREE.Vector3(1e6, 0, 0);
  private zoom = 0;
  /** Metres to the right of you, how much of a room you are in, how hunted you are, how close you look at something: each glides. */
  private side = 0;
  private indoors = 0;
  private hunted = 0;
  private intent = 0;
  /** A clue you stand before: the camera leans in while you look at it. Set by whoever hangs it there. */
  regard?: Regard;
  /** That thing a little longer, so that the picture does not go to and fro at the edge of it. */
  private kept?: Regard;
  private keeps = 0;
  /** 1 while you stand at a lock: straight before it, through nobody's cap. */
  private square = 0;
  /** What lies at your feet is seen over this shoulder, 1 the right one, or over neither, 0, for want of room. Then you are not drawn. */
  private flank = 1;
  private front = new THREE.Vector3();
  /** It stands off, and your own body belongs into the picture. */
  private apart = false;
  /** How far down it looks from there. */
  private level = 0;
  /** How far the picture turns there against the mouse: whoever looks at the drums from the side sees them, not what lies past them. */
  private swing = 0;
  /** Turns what is under the dot into what you aim at with your own body: added to where the mouse looks (input.ts). */
  readonly lead = { yaw: 0, pitch: 0 };
  private depth = 8;
  private slip = new THREE.Vector3();
  private was = new THREE.Vector3();
  private tilt = 0;
  private nod = 0;
  private bound = 0;
  private aside = 0;
  private lift = 0;
  /** Pushed up by a slope behind you, it looks down by as much as keeps you in the picture. */
  private bow = 0;
  /** The same for your own head, when there is hardly room behind you. */
  private duck = 0;
  private capped = false;
  /** Swimming: how high the waves carry you, and how much higher the camera goes to look over the next one. */
  private float = 0;
  private crest = 0;
  /** How far a lamp right before the lens moves it up or down. */
  private glare = 0;
  /** 1 with somebody within the killer's reach. */
  private strike = 0;
  /** 1 with your back right to a wall: then it looks down on you from above instead of out of your own head. */
  private cramp = 0;
  private dodged = { o: undefined as Solid | undefined, way: 1 };
  private near = false;
  /** Your own eyes. */
  private high = 1.5;
  private step = 0;
  private lastY = 0;
  private gait = 0;
  private rush = 0;
  private ahead = 0.27;
  private push = { x: 0, y: 0, z: 0 };
  /** Which way your head leans, and how far it has sunk after a landing. */
  private lean = 0;
  /** How far the killer looks down at whoever stands close before him. */
  private stoop = 0;
  private struck = 9;
  private dip = 0;
  private sink = 0;
  private fell = 0;
  private yaw = 0;
  private roofs: Roof[] = [];
  private panes: Solid[] = [];
  private big = false;
  /** 1 while you look out of a locker, and where from. */
  private peep = 0;
  private door = new THREE.Vector3();

  constructor(private camera: THREE.PerspectiveCamera) {}

  /** How much walls press the killer's broad back into the middle of the picture, 0 to 1. */
  get pressed(): number { return this.big ? this.back * smooth((1 - abs(this.side)) / 0.45) * (1 - this.peep) * smooth(this.indoors * 2) : 0; }

  /** Another match. */
  begin(): void {
    this.pivot.set(1e6, 0, 0);
    this.eye.set(1e6, 0, 0);
    this.shake = this.knock = this.bend = 0;
  }

  jolt(amount: number): void {
    this.shake = max(this.shake, amount);
  }

  /** Something heavy lands near you: one small nod and back, never a tremble. 1 is about half a degree. */
  nudge(amount: number): void {
    if (amount > 0.05) this.knock = min(0.34, this.knock + amount * 0.26);
  }
  private knock = 0;
  private bend = 0;

  /** Through your own eyes: your body is not there, only what you hold. */
  get inside(): boolean {
    return this.back < 0.25;
  }

  /** From outside but so close that you would look into your own head. */
  hidesMe(p: { x: number; y: number; z: number; role: string }): boolean {
    if (this.inside) return false;
    if (this.square > 0.35 && !this.apart && !(this.kept?.low && this.flank)) return true;
    const far = hypot(this.eye.x - p.x, this.eye.y - p.y - (p.role === 'killer' ? 1.7 : 1), this.eye.z - p.z);
    // On its way between your eyes and behind you it passes your limbs.
    const least = (p.role === 'killer' ? 1.7 : 0.95) * (this.back < 1 ? 1.5 : 1);
    // Not on and off again on the edge.
    this.near = far < (this.near ? least + 0.2 : least);
    // Seen from aside, a low roof over you puts the camera nowhere near you.
    return this.near || (this.capped && this.back === 1 && !(this.apart && this.square > 0.35));
  }

  /** Somebody else stands where the camera is: nobody wants to see them from within. */
  isIn(p: Player): boolean {
    const [c, big] = [this.camera.position, p.role === 'killer'];
    const lying = p.limp > 0 || p.status === 'down' || p.pose === Pose.dive || p.pose === Pose.slide;
    return hypot(c.x - p.x, c.z - p.z) < (big ? (this.inside ? 0.8 : 1.1) : lying ? 0.9 : this.inside ? 0.5 : 0.7) && c.y > p.y - 0.2 && c.y < p.y + (lying ? 0.8 : big ? 2.8 : 1.95);
  }

  /** `body` is your own, whose feet and fists move your view. `dip`: how far a dive takes your eyes under. */
  update(world: World, me: number, pose: CameraPose, body: Pick<Person, 'cycle' | 'kick'> | undefined, dip: number, dt: number, time: number, still = false): void {
    const p = world.players[me];
    // Tumbling and hiding are easier to follow from outside.
    const outside = still || !pose.first || !p || p.hiding >= 0 || p.limp > 0 || p.status === 'escaped' || p.status === 'down' || p.emote >= Emote.shiver;
    if (!p) return;
    const big = (this.big = p.role === 'killer');
    // Put down somewhere else: the camera is simply there.
    const fresh = hypot(this.pivot.x - p.x, this.pivot.z - p.z) > 4 || abs(this.lastY - p.y) > 5;
    this.turn = fresh ? (outside ? 1 : 0) : clamp(this.turn + ((outside ? 1 : -1) * dt) / SWITCH, 0, 1);
    this.back = smooth(this.turn);
    nearby(p.x, p.z);
    brooks = round.brooks.filter(([a]) => abs(a.x - p.x) < 14 && abs(a.z - p.z) < 14);
    lockers = round.lockers.filter((h) => abs(h.x - p.x) < 9 && abs(h.z - p.z) < 9)
      .map((h) => ({ x: h.x, z: h.z, y0: h.y, y1: h.y + 2.24, r: 0, hx: 0.58, hz: 0.47, sin: sin(h.turn), cos: cos(h.turn), bounce: 0 }));
    this.roofs = round.roofs.filter((r) => abs(r.x - p.x) < 16 && abs(r.z - p.z) < 16);
    // Your own eyes may lean out.
    this.panes = this.back > 0 ? this.windows(p, fresh) : [];

    this.behind(world, p, pose, big, fresh, dt, time);
    this.panes = [];
    const own = this.own(world, p, pose, body, big, fresh, dt, time);
    const { eye } = this;
    if (this.back < 1) {
      eye.lerp(own, 1 - this.back);
      if (this.back > 0) this.free(own, eye, p);
      const land = ground(eye.x, eye.z);
      eye.y = max(eye.y, land < 0 ? max(0, swell(eye.x, eye.z, time)) + 0.2 : land + SKIN);
    }
    this.point(p, pose, body, dip, dt, time);
    this.aim(world, p, pose, big, fresh, dt);
  }

  // --- Over your back ---------------------------------------------------------------------------------------

  private behind(world: World, p: Player, pose: CameraPose, big: boolean, fresh: boolean, dt: number, time: number): void {
    const { pivot, eye } = this;
    const lying = p.limp > 0 || p.status === 'down';
    // From inside a barrel or a bush, and lying down, you see yourself from above instead of the floor.
    const locker = HIDING_SPOTS[p.hiding]?.kind === 'locker' ? HIDING_SPOTS[p.hiding] : undefined;
    const down = lying ? max(pose.pitch, 0.42) : p.hiding >= 0 && !locker ? max(pose.pitch, 0.12) : clamp(pose.pitch, -0.6, 1.1);
    // You look exactly where the mouse says. Only when that changes by itself, as when you fall, it glides.
    const bound = lying ? 1 : p.hiding >= 0 && !locker ? 2 : 0;
    if (bound !== this.bound || (this.back === 0 && this.turn === 0)) this.nod = this.back > 0 ? this.tilt - down : pose.pitch - down;
    this.bound = bound;
    this.nod = fresh ? 0 : this.nod * exp(-6 * dt);
    this.cramp = fresh || lying || p.hiding >= 0 ? 0 : this.cramp + (smooth(1.25 - (this.zoom + abs(this.side) * 0.8) / (big ? 3 : 1.7)) * (1 - 0.7 * this.indoors) - this.cramp) * ease(5, dt);
    this.tilt = min(1.2, down + this.nod + 0.6 * this.cramp);
    const flat = cos(this.tilt);
    const [fx, fy, fz] = [sin(pose.yaw) * flat, -sin(this.tilt), cos(pose.yaw) * flat];

    // The point it circles is beside your head. Side to side it stays right on you. Up and down it follows softly, so steps
    // and hops do not shake it.
    // The Fisherman walks on the bottom of the sea, and is seen on the water.
    // A swimmer goes up and down with the waves, and the camera with them, softer.
    const swims = p.pose === Pose.swim && p.guise !== SUNK;
    this.float = fresh ? 0 : this.float + ((swims ? swell(p.x, p.z, time) : 0) - this.float) * ease(5, dt);
    const base = (p.guise === SUNK ? max(p.y, -1.45) : p.y) + this.float;
    const chest = base + (lying ? 0.35 : big ? 1.7 : 1);
    // Lower with him at your heels, higher in a room, where you would cover those before you.
    const want = base + (big ? 2.85 - 0.4 * this.indoors : 1.66 - 0.14 * this.hunted + 0.2 * this.indoors + FRAME.up) - (lying ? 0.75 : p.pose === Pose.low ? 0.5 : 0) + (big ? 0.9 : 0.75) * this.cramp;
    const skip = this.around(p, chest);
    // It comes down before the lintel is there.
    const top = this.ceiling(p, chest, want + 0.36, skip, 0.7);
    // Rafters are only drawn, and hang lower than the ceiling.
    const room = max(min(chest, want), min(want, top - 0.36));
    // Getting up, slipping into a bush: the body is somewhere else at once, the camera glides after it.
    const { slip } = this;
    const [mx, my, mz] = [p.x - this.was.x, p.y - this.was.y, p.z - this.was.z];
    if (fresh) slip.set(0, 0, 0);
    else if (hypot(mx, my, mz) > 16 * dt + 0.12) { slip.x -= mx; slip.z -= mz; }
    slip.multiplyScalar(exp(-9 * dt));
    this.was.set(p.x, p.y, p.z);
    if (fresh) pivot.y = room;
    pivot.y += (room - pivot.y) * ease(9, dt);
    pivot.set(p.x, min(max(pivot.y, base + 0.3), this.ceiling(p, chest, max(pivot.y, base + 0.3), skip)), p.z);

    const hides = p.hiding >= 0;
    const glide = (was: number, to: number, rate: number) => (fresh ? to : was + (to - was) * ease(rate, dt));
    // A room draws it in before the walls do, slowly, so nothing happens at the door itself.
    const roof = chest + 2.6 + (big ? 0.6 : 0);
    this.indoors = glide(this.indoors, !hides && this.ceiling(p, chest, roof, skip, 0.7) < roof ? 1 : 0, 2.2);
    this.hunted = glide(this.hunted, hides ? 0 : threat(world, p), 1.3);
    const looks = (r: Regard, far: number, ahead: number) => {
      const { x, z } = r.hand ?? r;
      const [rx, rz] = [x - p.x, z - p.z];
      return !lying && !hides && hypot(rx, rz) < far && abs(r.y - p.y) < 3 && rx * sin(pose.yaw) + rz * cos(pose.yaw) > ahead * hypot(rx, rz);
    };
    if (this.regard && looks(this.regard, 2.8, 0.75)) [this.kept, this.keeps] = [this.regard, 0.8];
    else if (this.kept) { this.keeps -= dt; if (this.keeps < 0 || !looks(this.kept, 3.3, 0.45)) this.kept = undefined; }
    const { kept: held } = this;
    this.intent = glide(this.intent, held && held.turn === undefined && !held.low ? 1 : 0, 4);
    // With him at your heels you see what is behind you, not what lies at your feet.
    const lock = held?.turn === undefined && !(held?.low && this.hunted < 0.5) ? undefined : held;
    if (lock) this.apart = !!lock.from;
    else if (!this.square) this.apart = false;
    if (lock?.low) {
      this.beyondYou(lock, p, base, fresh || this.square < 0.01, skip);
      if (fresh || this.square < 0.01) this.front.copy(FRONT);
      else this.front.lerp(FRONT, ease(5, dt));
    } else if (lock) {
      const [ox, oz] = [sin(lock.turn!), cos(lock.turn!)];
      const off = clamp((p.x - lock.x) * ox + (p.z - lock.z) * oz, 1.35, 1.55);
      if (lock.from) FRONT.set(lock.from.x, lock.from.y, lock.from.z);
      else FRONT.set(lock.x + ox * off, max(lock.y + 0.3, base + 1.35), lock.z + oz * off);
      if (fresh || this.square < 0.01) this.front.copy(FRONT);
      else this.front.lerp(FRONT, ease(4, dt));
    }
    // In a cage there is room for nothing but your own eyes. A cap at the lower edge is neither the one nor the other.
    const caged = !lock && !big && !hides && !lying && LOCKS.some((l) => abs(p.y - l.y) < 1.5 && inCage(l, p));
    if (caged) this.front.lerp(FRONT.set(p.x + sin(pose.yaw) * 0.08, base + (p.pose === Pose.low ? 0.85 : 1.5), p.z + cos(pose.yaw) * 0.08), fresh || this.square < 0.01 ? 1 : ease(18, dt));
    // Seen from aside it holds the thing nearly still, wherever you turn: a thumb that slips must not lose it.
    const calm = lock?.from ? 0.93 * wrap(pose.yaw - Math.atan2(lock.hand!.x - p.x, lock.hand!.z - p.z)) : 0;
    if (lock?.from) this.level = Math.atan2(this.front.y - lock.y, hypot(lock.x - this.front.x, lock.z - this.front.z));
    const swing = caged ? 0 : lock ? wrap(Math.atan2(lock.x - this.front.x, lock.z - this.front.z) - Math.atan2((lock.hand ?? lock).x - p.x, (lock.hand ?? lock).z - p.z) - calm) : this.swing;
    this.swing = fresh || this.square < 0.01 ? swing : this.swing + wrap(swing - this.swing) * ease(lock?.from ? 40 * this.square : 8, dt);
    this.square = clamp(fresh ? 0 : this.square + ((lock || caged ? 1 : -1) * dt) / 0.45, 0, 1);
    let [at, prey] = [9, undefined as Player | undefined];
    if (big) for (const o of world.players) {
      const d = hypot(o.x - p.x, o.z - p.z);
      if (o !== p && d < min(at, 4.6) && o.hiding < 0 && (o.status === 'up' || o.status === 'down') && sin(pose.yaw) * (o.x - p.x) + cos(pose.yaw) * (o.z - p.z) > 0.3 && clearLine(p, o)) [at, prey] = [d, o];
    }
    // Within reach of somebody in the open it comes nearer and further out, or his own back would be all that is there.
    this.strike = glide(this.strike, lying || hides ? 0 : smooth((4.4 - at) / 1.6) * (1 - this.indoors), 3.5);
    const usual = big ? 4.3 : hides || lying ? 3.5 : p.status === 'ghost' ? 3.4 : 3.15;
    const far = max(1.15, FRAME.back * usual * (1 - 0.17 * this.indoors) * (1 - 0.24 * this.hunted) * (1 - 0.55 * this.intent) * (1 - 0.18 * this.strike));
    // To the right as far as there is room.
    const [sx, sz] = [-cos(pose.yaw), sin(pose.yaw)];
    // Never so far aside that the dot cannot be on his prey: his body has to turn to it.
    const wide = hides ? 0 : lying ? 0.3 : min(prey ? 0.6 * max(at, 1.2) : 9, big ? (world.killerLook === 'clown' ? 1.7 : 1.45) * (1 + 0.45 * this.strike) : 0.62) * clamp(0.3 + this.camera.aspect * 0.55, 0.5, 1) * (1 - 0.18 * this.indoors) + (big ? 0 : 0.22 * this.intent);
    const wall = this.beside(pivot, sx, sz, max(wide, this.side), skip);
    let beside = min(wall, wide);
    // Past a big trunk at your side it goes over behind you before that is where the camera is.
    let best = 0;
    if (beside) for (const share of SHARES) {
      const air = this.lane(pivot, sx * wide * share, sz * wide * share, fx, fy, fz, far, skip);
      if (air > best) [best, beside] = [air, min(wall, wide * share)];
      if (air >= 0.5) break;
    }
    this.side = clamp(glide(this.side, beside, beside < this.side ? 7 : 2.5), this.side < 0 || beside < 0 ? -this.beside(pivot, -sx, -sz, wide / 2, skip) : 0, wall);
    SHOULDER.set(pivot.x + sx * this.side, pivot.y, pivot.z + sz * this.side);
    const [open, hard, slope] = this.reach(SHOULDER, fx, fy, fz, far, skip);
    if (fresh) this.zoom = open;
    // In quickly, out slowly, never through a wall. Before a slope it has time, for it rises over that anyway.
    this.zoom = min(hard, this.zoom + max((open - this.zoom) * ease(open < this.zoom ? (slope ? 16 : 40) : 2.6, dt), -26 * dt));
    eye.set(SHOULDER.x - fx * this.zoom, SHOULDER.y - fy * this.zoom, SHOULDER.z - fz * this.zoom);
    eye.add(slip);
    // Over the heads of friends who walk behind you, not so high that you leave the picture yourself.
    let rise = 0;
    for (const o of world.players) {
      if (o === p || o.hiding >= 0 || (o.status !== 'up' && o.status !== 'down') || eye.y < o.y) continue;
      const near = smooth((2.2 - hypot(eye.x - o.x, eye.z - o.z)) / 1.1);
      if (near) rise = max(rise, near * (o.y + (o.status === 'down' ? 0.6 : o.role === 'killer' ? 2.7 : 1.75) + 0.4 - eye.y));
    }
    this.lift = fresh ? 0 : this.lift + (min(rise, 1) - this.lift) * ease(5, dt);
    eye.y += this.lift;
    const plain = eye.y;
    eye.y = this.over(eye, time);
    this.crest = fresh ? 0 : glide(this.crest, swims ? this.waves(p, base + 1.15, time) : 0, swims ? 6 : 2);
    eye.y += this.crest;
    // With somebody right before him he looks down at them, or they would drop out of the picture when they fall.
    const nod = lock?.low ? Math.atan2(this.front.y - lock.y, hypot(this.front.x - lock.x, this.front.z - lock.z)) - 0.19 - 0.6 * this.cramp : 0;
    this.bow = glide(this.bow, lying || hides ? 0 : lock?.low ? max(0, nod) : 0.2 * smooth((3.4 - at) / 1.6) + clamp((eye.y - plain) / max(1.6, this.zoom) - 0.12, 0, 0.45) * smooth((1 - this.tilt) / 0.5), 6);
    // Squeezed against a wall it nods until head and shoulders are in the picture. A cap at the lower edge is nobody.
    // The killer nods to whoever stands before him.
    const [who, high] = prey ? [prey, prey.y + (prey.status === 'down' ? 0.3 : 0.8)] : [p, base + (p.pose === Pose.low ? 0.75 : 1.25)];
    const under = Math.atan2(eye.y - high, max(0.15, (who.x - eye.x) * sin(pose.yaw) + (who.z - eye.z) * cos(pose.yaw)));
    this.duck = glide(this.duck, (big && !prey) || lying || hides || p.pose === Pose.swim || (this.near && !big) ? 0 : clamp(under - this.tilt - this.bow - this.camera.fov * 0.0052, 0, big ? 0.6 : 0.44), this.near && !big ? 2.5 : 7);
    const low = under - this.tilt - this.bow - this.duck;
    // Where not even that helps it is better not there at all for a moment.
    this.capped = !big && !lying && !hides && p.pose !== Pose.swim && low > this.camera.fov * (this.capped ? 0.0086 : 0.0095);
    this.dodge(pose.yaw, skip, fresh, dt);
    // Never quicker than a nod.
    const glare = lying ? 0 : this.dazzled(p) * (1 - this.indoors);
    this.glare = fresh ? glare : this.glare + clamp((glare - this.glare) * ease(13, dt), -3.6 * dt, 3.6 * dt);
    eye.y += this.glare;
    const kept = this.free(pivot, eye, p, skip);
    if (kept < 1) this.zoom *= kept;
    // What you are in yourself is no wall on the way, but no place for the camera either.
    if (skip.length && !this.clear(eye.x, eye.y, eye.z, NONE)) this.out(eye);

    if (this.square) {
      eye.lerp(this.front, smooth(this.square));
      this.free(this.front, eye, p, skip);
      if (skip.length && !this.clear(eye.x, eye.y, eye.z, NONE)) this.out(eye);
    }
    // Lockers stand against walls, so there is no room behind you: you look out through the doors. Whoever turns round
    // sees the locker from the front.
    this.peep = fresh ? (locker ? 1 : 0) : clamp(this.peep + ((locker ? 1 : -1) * dt) / 0.3, 0, 1);
    if (locker) {
      const back = 1.5 * smooth(0.6 - cos(pose.yaw - locker.turn));
      DOOR.set(locker.x + sin(locker.turn) * PEEP, locker.y + 1.55, locker.z + cos(locker.turn) * PEEP);
      this.door.set(DOOR.x + sin(locker.turn) * back, DOOR.y, DOOR.z + cos(locker.turn) * back);
      this.free(DOOR, this.door, p);
    }
    if (this.peep) {
      const from = this.peep < 1 ? eye.clone() : undefined;
      eye.copy(this.door);
      if (from) { eye.lerp(from, 1 - smooth(this.peep)); this.free(this.door, eye, p); }
    }
  }

  /** Where what lies at your feet is seen from: over the shoulder with room, so far aside that your body is not before it. */
  private beyondYou(r: Regard, p: Player, base: number, first: boolean, skip: Solid[]): void {
    const [dx, dz] = [p.x - r.x, p.z - r.z];
    const wide = Math.asin(min(0.8, 0.62 / max(0.5, hypot(dx, dz))));
    const from = Math.atan2(dx, dz);
    HEAD.set(p.x, base + 1.25, p.z);
    // The shoulder it has it keeps, as long as there is any room.
    const was = first || !this.flank ? 1 : this.flank;
    // All of it, and if a bench stands before its foot from either side, from over your own head. Its upper half is better than nothing.
    for (const low of [0.22, 0]) {
      for (const way of [was, -was]) for (const far of [2.5, 2.1, 1.75]) {
        FRONT.set(r.x + sin(from + wide * way) * far, base + 0.7 + far * 0.48, r.z + cos(from + wide * way) * far);
        if (!this.seesFrom(FRONT, r.x, r.y - low, r.z, skip) || (low && !this.seesFrom(FRONT, r.x, r.y, r.z, skip)) || !this.seesFrom(FRONT, HEAD.x, HEAD.y, HEAD.z, skip)) continue;
        this.flank = way;
        return;
      }
      this.flank = 0;
      FRONT.set(r.x + sin(from) * 1.4, base + 1.4, r.z + cos(from) * 1.4);
      if (low && this.seesFrom(FRONT, r.x, r.y - low, r.z, skip)) return;
    }
  }

  /** Room for the camera, and nothing between it and there. */
  private seesFrom(from: THREE.Vector3, x: number, y: number, z: number, skip: Solid[]): boolean {
    if (!this.clear(from.x, from.y, from.z, NONE)) return false;
    const [dx, dy, dz] = [x - from.x, y - from.y, z - from.z];
    const n = Math.ceil(hypot(dx, dy, dz) / 0.15);
    for (let i = 0; i < n; i++) {
      const [ax, ay, az] = [from.x + (dx * i) / n, from.y + (dy * i) / n, from.z + (dz * i) / n];
      for (const o of near(ax, az)) if (!o.bounce && !(i && skip.includes(o)) && gapTo(o, ax, ay, az) < (i ? 0.03 : SKIN)) return false;
      for (const o of this.panes) if (gapTo(o, ax, ay, az) < 0.03) return false;
      for (const q of this.roofs) if (roofGap(q, ax, ay, az) < 0.03) return false;
    }
    return true;
  }

  /** What you are in yourself, such as a barrel you hide in or the edge you climb over, is no wall. */
  private around(p: Player, y: number): Solid[] {
    const loose = p.hiding >= 0 || p.status === 'ghost' ? 0.1 : -0.05;
    return near(p.x, p.z).filter((o) => gapTo(o, p.x, y, p.z) < loose);
  }

  /** Drawn ceilings, and the windows near you, as if they were shut: seen from outside, a room is only its wall. When you climb through one
   *  yourself it stays open until the camera is on your side again. */
  private windows(p: Player, fresh: boolean): Solid[] {
    const shut = ceilings().filter((o) => abs(o.x - p.x) < 7 + o.hx + o.hz && abs(o.z - p.z) < 7 + o.hx + o.hz);
    const { eye } = this;
    const close = (x: number, z: number, sn: number, cs: number, side: boolean, width: number, y0: number, y1: number) => {
      if (abs(x - p.x) > 7 || abs(z - p.z) > 7) return;
      if (!fresh) {
        // Along the wall and through it, for you and for the camera of the last picture.
        const local = (ax: number, az: number) => { const [a, b] = [(ax - x) * cs - (az - z) * sn, (ax - x) * sn + (az - z) * cs]; return side ? [b, a] : [a, b]; };
        const [[a0, t0], [a1, t1]] = [local(p.x, p.z), local(eye.x, eye.z)];
        if (abs(t0) < 0.3 && abs(a0) < width / 2) return;
        if (t0 * t1 < 0 && abs(a0 + ((a1 - a0) * t0) / (t0 - t1)) < width / 2 + 0.3) return;
      }
      shut.push({ x, z, y0, y1, r: 0, hx: side ? 0.14 : width / 2, hz: side ? width / 2 : 0.14, sin: sn, cos: cs, bounce: 0 });
    };
    for (const s of SPOTS) {
      if (hypot(s.x - p.x, s.z - p.z) > 45) continue;
      const [sn, cs] = [sin(s.turn), cos(s.turn)];
      for (const g of s.gaps) if (g.y0 >= 0.4) close(s.x + g.x * cs + g.z * sn, s.z - g.x * sn + g.z * cs, sn, cs, g.side, g.width, s.y + g.y0, s.y + g.y1);
    }
    // A cage is a small room of its own: its bars and boards are walls to the camera.
    for (const l of LOCKS) {
      if (hypot(l.x - p.x, l.z - p.z) > l.r + 3) continue;
      const { cage } = l;
      const [sn, cs] = [sin(cage.turn), cos(cage.turn)];
      const at = (x: number, z: number) => [cage.x + x * cs + z * sn, cage.z - x * sn + z * cs, sn, cs] as const;
      close(...at(BOARDS.x, BOARDS.z), true, BOARDS.w, l.y - 0.2, l.y + BOARDS.h + 0.2);
      close(...at((CAGE.left + CAGE.right) / 2, CAGE.front), false, CAGE.right - CAGE.left, l.y - 0.2, l.y + 3);
    }
    return shut;
  }

  /** How high up from the chest there is air, at most to `want`. */
  private ceiling(p: Player, from: number, want: number, skip: Solid[], wide = 0.2): number {
    let top = want;
    for (const o of [...near(p.x, p.z), ...this.panes]) {
      if (o.y1 <= from || o.y0 - SKIN * 2 >= top || skip.includes(o) || o.bounce) continue;
      // Only what is really overhead. Nearer than that at the side, a body would not stand here.
      if (gapTo(o, p.x, clamp((o.y0 + o.y1) / 2, o.y0, o.y1), p.z) < wide && o.y0 > from) top = min(top, o.y0 - SKIN * 2);
    }
    for (const r of this.roofs) for (let y = from; y < top; y += 0.1) if (roofGap(r, p.x, y, p.z) < SKIN * 2) { top = y; break; }
    return max(min(from, want), top);
  }

  /** How far to the side there is room, at most `want`. */
  private beside(from: THREE.Vector3, sx: number, sz: number, want: number, skip: Solid[], walls = false): number {
    for (let d = 0; d < want; d += 0.05) {
      const [x, y, z] = [from.x + sx * d, from.y, from.z + sz * d];
      let gap = y - ground(x, z);
      for (const o of near(x, z)) if ((walls ? isBig(o) : !o.bounce) && !skip.includes(o)) gap = min(gap, gapTo(o, x, y, z));
      for (const o of this.panes) gap = min(gap, gapTo(o, x, y, z));
      for (const r of this.roofs) gap = min(gap, roofGap(r, x, y, z));
      if (gap < SKIN + 0.12) return max(0, d - 0.05);
    }
    return want;
  }

  /** How much air there is round a line behind you, at most half a metre. */
  private lane(from: THREE.Vector3, ax: number, az: number, fx: number, fy: number, fz: number, far: number, skip: Solid[]): number {
    let air = 0.5;
    for (let d = 0; d <= far && air > 0; d += 0.4) {
      const [x, y, z] = [from.x + ax - fx * d, from.y - fy * d, from.z + az - fz * d];
      for (const o of near(x, z)) if (isBig(o) && !skip.includes(o)) air = min(air, gapTo(o, x, y, z));
      for (const o of this.panes) air = min(air, gapTo(o, x, y, z));
    }
    return air;
  }

  /** How far back there is room: where it would like to be, where the wall is, and if it is only a slope that keeps it near. */
  private reach(from: THREE.Vector3, fx: number, fy: number, fz: number, far: number, skip: Solid[]): [open: number, hard: number, slope: boolean] {
    let open = far;
    let hill = far;
    let [last, at, closing] = [9, 0, false];
    for (let d = 0.12; d < far; ) {
      const [x, y, z] = [from.x - fx * d, from.y - fy * d, from.z - fz * d];
      let gap = 9;
      for (const o of near(x, z)) if (isBig(o) && !skip.includes(o)) gap = min(gap, gapTo(o, x, y, z));
      for (const o of this.panes) gap = min(gap, gapTo(o, x, y, z));
      for (const r of this.roofs) gap = min(gap, roofGap(r, x, y, z));
      // Over a hill it rises instead of coming closer, as long as you stay in the picture. Up a cliff it cannot.
      const rise = ground(x, z) + 0.4 - y;
      if (hill === far && rise > clamp(0.45 * d - 0.5, 0.05, 1.3)) hill = d;
      // Indoors open doors and frames stand out from the walls.
      gap -= SKIN + 0.07 + 0.1 * this.indoors;
      if (gap <= 0) return [min(open, hill, max(0, d - 0.05)), max(0, d - 0.05), hill < min(open, d)];
      // It passes an edge here, such as a doorpost: a little to that side the wall would be right behind you. So it gives way
      // already, the more the closer. Along a flat wall there is no need, for that one never comes all at once.
      if (gap > last + 0.004 && closing) {
        const width = 0.5 + at * 0.2;
        if (last < width) open = min(open, at + (far - at) * smooth(last / width));
        closing = false;
      } else if (gap < last) [closing, at] = [true, d];
      last = gap;
      d += clamp(gap * 0.8, 0.06, 0.3);
    }
    return [min(open, hill), far, hill < open];
  }

  /** Above the ground and the waves, without a corner where they begin. */
  private over(at: THREE.Vector3, time: number): number {
    const land = ground(at.x, at.z);
    const floor = land < 0 ? max(swell(at.x, at.z, time), 0) + 0.3 : land + 0.34;
    // Over a slope, but not up a cliff: there `free` brings it in.
    return min(softMax(at.y, floor, 0.5), land < 0 ? 1e6 : at.y + 2.2);
  }

  /** How much higher it has to be so that no wave stands between it and a swimmer. It looks a moment ahead, for a breaker comes quickly. */
  private waves(p: Player, head: number, time: number): number {
    const { eye } = this;
    let most = 0;
    for (const soon of [0, 0.3, 0.6]) for (let k = 0.18; k < 1.2; k += 0.14) {
      const [x, z] = [p.x + (eye.x - p.x) * k, p.z + (eye.z - p.z) * k];
      if (landHeight(x, z) < 0) most = max(most, (swell(x, z, time + soon) + 0.22 - head - (eye.y - head) * k) / k);
    }
    return min(most, 1.5);
  }

  /** Lamps are drawn and not solid: under one that hangs, over one that stands low. */
  private dazzled(p: Player): number {
    const { eye } = this;
    let by = 0;
    for (const l of LAMPS) {
      const flat = hypot(l.x - eye.x, l.z - eye.z);
      if (flat > 2 || abs(l.y - eye.y) > 1.3) continue;
      const near = smooth((2 - flat) / 1.1) * smooth((1.3 - abs(l.y - eye.y)) / 0.4);
      const to = l.y - p.y > 1.9 && eye.y < l.y + 0.3 ? min(0, l.y - 0.95 - eye.y) : max(0, l.y + 0.9 - eye.y);
      if (abs(to * near) > abs(by)) by = to * near;
    }
    return by;
  }

  /** A tree or a post where the camera wants to be: it passes by on the side it is on. */
  private dodge(yaw: number, skip: Solid[], fresh: boolean, dt: number): void {
    const { eye, dodged } = this;
    const [sx, sz] = [cos(yaw), -sin(yaw)];
    let [most, by] = [0, undefined as Solid | undefined];
    let way = 1;
    // Two looks, because each finds only what is close to it.
    const [ax, az] = [sin(yaw) * 1.3, cos(yaw) * 1.3];
    for (const o of [...near(eye.x + ax, eye.z + az), ...near(eye.x - ax, eye.z - az)]) {
      if (isBig(o) || o.bounce || skip.includes(o) || eye.y < o.y0 - 0.3 || eye.y > o.y1 + 0.3) continue;
      const [dx, dz] = [eye.x - o.x, eye.z - o.z];
      const along = abs(dx * sin(yaw) + dz * cos(yaw));
      const side = dx * sx + dz * sz;
      const r = o.r || hypot(o.hx, o.hz);
      // Round a torch in a wider curve, or its fire would fill the picture.
      const need = r + (o.r && LAMPS.some((l) => abs(l.x - o.x) + abs(l.z - o.z) < 0.1) ? 0.75 : 0.3);
      if (along > r + 1.7 || abs(side) > need) continue;
      const to = o === dodged.o && abs(side) < need * 0.8 ? dodged.way : sign(side) || 1;
      const shift = (need - side * to) * smooth((r + 1.7 - along) / 1.4);
      if (shift > most) [most, by, way] = [shift, o, to];
    }
    dodged.o = by;
    dodged.way = way;
    this.aside = fresh ? most * way : this.aside + (most * way - this.aside) * ease(by ? 16 : 6, dt);
    // Never through a wall.
    if (this.aside) this.aside = sign(this.aside) * this.beside(eye, sx * sign(this.aside), sz * sign(this.aside), abs(this.aside), skip, true);
    eye.x += sx * this.aside;
    eye.z += sz * this.aside;
  }

  /** Air all round a point, at least so much. */
  private clear(x: number, y: number, z: number, skip: Solid[]): boolean {
    if (y < ground(x, z) + SKIN) return false;
    for (const o of near(x, z)) if (gapTo(o, x, y, z) < SKIN && !skip.includes(o)) return false;
    for (const o of movable) if (abs(o.x - x) < 2 && abs(o.z - z) < 2 && gapTo(o, x, y, z) < SKIN) return false;
    for (const o of this.panes) if (gapTo(o, x, y, z) < SKIN && !skip.includes(o)) return false;
    for (const r of this.roofs) if (roofGap(r, x, y, z) < SKIN) return false;
    return true;
  }

  /** The last word: brings a point back towards one that is certainly in the open, until it is so itself. Returns how much of the way is left. */
  private free(from: THREE.Vector3, at: THREE.Vector3, p: Player, skip: Solid[] = NONE): number {
    if (p.status === 'ghost') { this.out(at); return 1; }
    if (this.clear(at.x, at.y, at.z, skip)) return 1;
    const [dx, dy, dz] = [at.x - from.x, at.y - from.y, at.z - from.z];
    const long = hypot(dx, dy, dz);
    const step = 0.05 / max(long, 0.05);
    let bad = 1;
    let k = 1 - step;
    while (k > 0 && !this.clear(from.x + dx * k, from.y + dy * k, from.z + dz * k, skip)) { bad = k; k -= step; }
    k = max(0, k);
    // As near to the wall as it goes, or it would move in steps.
    for (let i = 0; i < 5; i++) { const mid = (k + bad) / 2; if (this.clear(from.x + dx * mid, from.y + dy * mid, from.z + dz * mid, skip)) k = mid; else bad = mid; }
    at.set(from.x + dx * k, from.y + dy * k, from.z + dz * k);
    // Not even your head is in the open, as when you squeeze under a floor.
    if (k < 0.01 && !this.clear(at.x, at.y, at.z, NONE)) this.out(at);
    return k;
  }

  /** Ghosts drift through walls. Their eyes leave each one by the nearest side. */
  private out(at: THREE.Vector3): void {
    for (let i = 0; i < 4; i++) {
      const o = near(at.x, at.z).find((q) => gapTo(q, at.x, at.y, at.z) < SKIN);
      if (!o) break;
      const [dx, dz] = [at.x - o.x, at.z - o.z];
      const need = SKIN + 0.01;
      if (o.y1 - at.y < 0.7) at.y = o.y1 + need;
      else if (o.r) { const d = hypot(dx, dz) || 1; at.x = o.x + (dx / d) * (o.r + need); at.z = o.z + (dz / d) * (o.r + need); }
      else {
        let [lx, lz] = [dx * o.cos - dz * o.sin, dx * o.sin + dz * o.cos];
        if (o.hx - abs(lx) < o.hz - abs(lz)) lx = (sign(lx) || 1) * (o.hx + need); else lz = (sign(lz) || 1) * (o.hz + need);
        at.x = o.x + lx * o.cos + lz * o.sin;
        at.z = o.z - lx * o.sin + lz * o.cos;
      }
    }
    at.y = max(at.y, ground(at.x, at.z) + SKIN);
  }

  // --- Your own eyes ------------------------------------------------------------------------------------------

  private own(world: World, p: Player, pose: CameraPose, body: Pick<Person, 'cycle' | 'kick'> | undefined, big: boolean, fresh: boolean, dt: number, time: number): THREE.Vector3 {
    const sway = swaying();
    const low = p.pose === Pose.dive || p.pose === Pose.slide || p.status === 'down';
    const high = low ? 0.5 : p.pose === Pose.low ? 0.72 : p.guise === SUNK ? 0.5 - p.y : p.pose === Pose.swim ? 1.36 : big ? 2.3 - 2.05 * sunk(p.under ?? 0) : 1.5;
    this.high = fresh ? high : this.high + (high - this.high) * ease(12, dt);
    // Stairs lift you in steps, and your eyes glide after. A slope takes them along at once.
    const rose = p.y - this.lastY;
    this.lastY = p.y;
    const most = p.grounded ? (0.75 * p.speed + 0.7) * dt : 1e3;
    if (!fresh) this.step += clamp(rose, -most, most) - rose;
    this.step = fresh ? 0 : clamp(this.step * exp(-13 * dt), -0.8, 0.8);

    const walking = p.grounded && p.status === 'up' && !low && sway ? min(1, p.speed / 5) : 0;
    this.gait += (walking - this.gait) * ease(9, dt);
    // A landing pushes you down and your knees bring you back.
    if (p.grounded && this.fell < -2 && sway) this.sink = max(this.sink, 0) + min(1.7, -this.fell * 0.16);
    this.fell = p.grounded ? 0 : min(this.fell, p.vy);
    // In small steps: with a long frame a spring this stiff would swing further each time, without end.
    for (let left = dt; left > 1e-5; left -= 1 / 240) {
      const s = min(left, 1 / 240);
      this.sink += (-this.dip * 150 - this.sink * 19) * s;
      this.dip += this.sink * s;
    }
    const turned = wrap(pose.yaw - this.yaw) / max(dt, 0.004);
    this.yaw = pose.yaw;
    const strafe = p.vx * cos(pose.yaw) - p.vz * sin(pose.yaw);
    const lean = sway ? clamp(strafe * 0.002 + turned * 0.0012, -0.018, 0.018) : 0;
    this.lean += (lean - this.lean) * ease(6, dt);
    // Two steps up and down for each sway from side to side, and slow breath when you stand.
    // Your own feet count them, so the sound, your view and what you hold agree. The weight sinks just after a foot lands.
    const step = (body?.cycle ?? 0) * Math.PI * 2 - 0.35;
    const bounce = (abs(sin(step)) - 0.6) * (big ? 0.06 : 0.036) * this.gait + (sway ? sin(time * 1.5) * 0.006 * (1 - this.gait) : 0) - this.dip;
    const aside = sin(step) * (big ? 0.035 : 0.018) * this.gait;
    // Swings, punches and throws move your view a little.
    const ahead = (big ? 0.38 : 0.24) + (sway ? body?.kick?.ahead ?? 0 : 0);

    // Whoever stands nose to nose with you must not end up inside your head.
    let [px, py, pz] = [0, 0, 0];
    let stoop = 0;
    // Only while he strikes. Walking past somebody never steers his view.
    this.struck = p.windup > 0 ? 0 : this.struck + dt;
    for (const o of world.players) {
      if (o === p || o.status !== 'up' || o.hiding >= 0 || p.status === 'ghost') continue;
      // Nearer than this only cloth, or a hat, would fill the picture.
      const need = o.role === 'killer' ? 1.55 : big ? 1.75 : 1.15;
      const [ox, oz] = [p.x + sin(pose.yaw) * ahead - o.x, p.z + cos(pose.yaw) * ahead - o.z];
      const d = hypot(ox, oz);
      // Small people close by are below the picture, so his eyes follow them down.
      if (big && this.struck < 0.4 && d < 3.4 && abs(p.y - o.y) < 1.8 && -(ox * sin(pose.yaw) + oz * cos(pose.yaw)) > 0.6 * d) {
        stoop = max(stoop, clamp(Math.atan2(p.y + 2 - o.y - 0.95, d + 0.2) - pose.pitch - 0.12, 0, 0.4) * min(1, (3.4 - d) / 0.8));
      }
      if (d >= need || d < 0.01 || abs(p.y - o.y) > 1.8) continue;
      // Friends at your side or back do not move your view, only one before your eyes.
      const before = -(ox * sin(pose.yaw) + oz * cos(pose.yaw)) / d;
      const by = (min(need - d, 0.65) / d) * (o.role === 'killer' ? 1 : clamp(before * 2, 0, 1));
      [px, pz] = [px + ox * by, pz + oz * by];
      // The killer bends down to whoever is within his reach. Otherwise only a hat shows under the edge.
      if (big) py = min(py, -0.45 * clamp(before * 2, 0, 1) * min(1, (need - d) / 0.6));
    }
    this.stoop += (stoop - this.stoop) * ease(stoop > this.stoop ? 9 : 4, dt);
    const { push } = this;
    const least = min(1, 0.65 / max(0.01, hypot(px, pz)));
    [px, pz] = [px * least, pz * least];
    const quick = ease(14, dt);
    push.x += (px - push.x) * quick;
    push.y += (py - push.y) * quick;
    push.z += (pz - push.z) * quick;

    const y = p.y + this.step + this.high + bounce + push.y + (p.pose === Pose.swim ? swell(p.x, p.z, time) : 0);
    const chest = p.y + (this.high < 1 ? 0.32 : big ? 1.5 : 0.9);
    HEAD.set(p.x, chest, p.z);
    // Up to the head first, under whatever hangs there. Then forward to the eyes.
    const skip = this.around(p, chest);
    NECK.set(p.x, p.status === 'ghost' ? y : this.ceiling(p, min(chest, y), y, skip), p.z);
    // Pulled up over an edge, your chest goes right through it. Your eyes go round.
    if (skip.length && p.hiding < 0) this.out(NECK);
    else this.free(HEAD, NECK, p, skip);
    OWN.set(NECK.x + sin(pose.yaw) * ahead + cos(pose.yaw) * aside + push.x, NECK.y, NECK.z + cos(pose.yaw) * ahead - sin(pose.yaw) * aside + push.z);
    const kept = this.free(NECK, OWN, p, skip);
    if (skip.length && p.hiding < 0 && !this.clear(OWN.x, OWN.y, OWN.z, NONE)) this.out(OWN);
    // Back out slowly, so a post beside you is no blow on the nose.
    this.ahead = fresh ? kept : min(kept, this.ahead + dt * 5);
    if (this.ahead < kept) OWN.lerpVectors(NECK, OWN, this.ahead / kept);
    // Never under the ground or the sea, however you are thrown.
    const bed = ground(OWN.x, OWN.z);
    const sea = bed < 0 ? max(0, swell(OWN.x, OWN.z, time)) : -99;
    // Between the water and the planks of a pier there is less room.
    OWN.y = max(OWN.y, bed + 0.2, sea + (sea > -9 && !this.clear(OWN.x, sea + 0.22, OWN.z, NONE) ? 0.1 : 0.22));
    return OWN;
  }

  /**
   * The camera looks past you, so what is under the dot lies a little to the right of where you look yourself. This finds
   * out how far off it is, and what your body has to aim at to hit it.
   */
  private aim(world: World, p: Player, pose: CameraPose, big: boolean, fresh: boolean, dt: number): void {
    const { eye, lead, back } = this;
    // Seen from aside, the dot is on the picture and the hands are on the crank.
    if (back === 0 || p.hiding >= 0 || p.limp > 0 || (this.apart && this.square)) { lead.yaw = lead.pitch = 0; return; }
    const tilt = this.tilt + this.bow + this.duck * (1 - smooth(this.square));
    const flat = cos(tilt);
    const yaw = pose.yaw + this.swing * smooth(this.square);
    const [fx, fy, fz] = [sin(yaw) * flat, -sin(tilt), cos(yaw) * flat];
    const from = this.square > 0.5 ? 0.3 : this.zoom + 0.9;
    let far = 40;
    for (const o of world.players) {
      if (o === p || o.hiding >= 0 || (o.status !== 'up' && o.status !== 'down')) continue;
      const [ox, oz] = [o.x - eye.x, o.z - eye.z];
      const d = (ox * sin(yaw) + oz * cos(yaw)) / max(0.3, flat);
      const y = eye.y + fy * d - o.y;
      if (d > from && d < far && abs(ox * cos(yaw) - oz * sin(yaw)) < 0.8 && y > -0.5 && y < (o.role === 'killer' ? 3.2 : 2.3)) far = d;
    }
    for (let d = from; d < far; ) {
      const [x, y, z] = [eye.x + fx * d, eye.y + fy * d, eye.z + fz * d];
      let gap = max(0, y - landHeight(x, z)) * 0.8;
      for (const o of near(x, z)) if (!o.bounce) gap = min(gap, gapTo(o, x, y, z));
      if (gap < 0.05) { far = d; break; }
      d += clamp(gap, 0.12, 1.2);
    }
    // Before a lock the dot lies on its plates or drums, not on the edge of the counter before them: from aside that would be two plates off.
    const works = this.square > 0.5 && !this.apart && !this.kept?.low && this.kept?.turn !== undefined ? this.kept : undefined;
    if (works) {
      const [ox, oz] = [sin(works.turn!), cos(works.turn!)];
      const down = -(fx * ox + fz * oz);
      if (down > 0.2) far = clamp(((eye.x - works.x) * ox + (eye.z - works.z) * oz) / down, 0.3, 6);
    }
    // In steps of the same share, so near things do not whip your body round.
    this.depth = fresh ? far : this.depth * (far / this.depth) ** ease(12, dt);
    const own = p.y + (big ? 2.3 : p.pose === Pose.low ? 0.8 : 1.5);
    const [tx, ty, tz] = [eye.x + fx * this.depth - p.x, eye.y + fy * this.depth - own, eye.z + fz * this.depth - p.z];
    const most = (big ? 0.8 : 0.5) + 0.9 * this.square;
    lead.yaw = clamp(wrap(Math.atan2(tx, tz) - pose.yaw), -most, most) * back;
    lead.pitch = clamp(-Math.atan2(ty, hypot(tx, tz)) - pose.pitch, -0.6, 0.6) * back;
  }

  // --- The picture --------------------------------------------------------------------------------------------------

  private point(p: Player, pose: CameraPose, body: Pick<Person, 'cycle' | 'kick'> | undefined, dip: number, dt: number, time: number): void {
    const { camera: cam, back } = this;
    const sway = swaying();
    // Running widens the view a touch.
    this.rush += ((p.speed > RUNS && p.status === 'up' && sway ? 1 : 0) - this.rush) * ease(4, dt);
    // Upright phones show little to the sides, so they get more above and below.
    const fov = min(100, (cam.aspect < 1 ? settings.fov + 6 + (this.apart ? 18 * smooth(this.square) : 0) : settings.fov - 12 * back) + this.rush * 4);
    if (abs(cam.fov - fov) > 0.02) {
      cam.fov = fov;
      cam.updateProjectionMatrix();
    }
    this.shake = max(0, this.shake - dt * 1.6);
    // Without a swing back: down at once, home in a quarter of a second.
    for (let left = dt; left > 1e-5; left -= 1 / 120) {
      const h = min(left, 1 / 120);
      this.knock += (-this.bend * 300 - this.knock * 34.6) * h;
      this.bend += this.knock * h;
    }
    const jolt = sway ? this.shake * this.shake * 0.1 : 0;
    cam.position.copy(this.eye);
    cam.position.y -= dip * (1 - back);
    // Behind you it is still: no steps and no breath in the picture, only blows.
    let tilt = pose.pitch + (this.tilt + this.bow + this.duck * (1 - smooth(this.square)) - pose.pitch) * back;
    if (this.apart) tilt += (this.level - tilt) * 0.93 * smooth(this.square) * back;
    const kick = sway ? body?.kick : undefined;
    // Blows turn the picture and never move the eye, or a hit with your back to a wall would show you what is behind it.
    TURN.set(-tilt - (sway ? this.bend : 0) - this.stoop * (1 - back) - (kick?.pitch ?? 0) + sin(time * 53 + 1) * jolt * 0.22, pose.yaw + this.swing * smooth(this.square) * back + Math.PI + sin(time * 41) * jolt * 0.22,
      (this.lean + (kick?.roll ?? 0) + sin((body?.cycle ?? 0) * Math.PI * 2 - 0.35) * 0.0035 * this.gait) * (1 - back) + sin(time * 37) * jolt * 0.25, 'YXZ');
    cam.quaternion.setFromEuler(TURN);
  }
}

const NONE: Solid[] = [];
/** Shares of the usual distance to your side that it tries. */
const SHARES = [1, 0.55, 0.1, -0.5];
const [SHOULDER, HEAD, NECK, OWN] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
const TURN = new THREE.Euler();
