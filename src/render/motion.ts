/**
 * How people move. It reads what the match says about a person and works out where every joint goes. Nothing here
 * changes the match.
 *
 * Every frame a pose is built as a row of numbers (the channels below). When a person starts doing something else, the
 * gap between the old pose and the new one is kept and shrinks away on its own, so nothing ever snaps. Feet are placed
 * in the world and stay there until the leg lifts them.
 */
import type { FeelingName } from './faces';
import * as THREE from 'three';
import { BOAT, clamp } from '../sim/island';
import { uses } from '../sim/gadgets';
import { PERSON, Pose, OVER, angleBetween, atWall, climbing, reach } from '../sim/move';
import { Emote } from '../sim/emotes';
import { reachOf, struckBy } from '../sim/prowl';
import type { GameEvent, Player, SoundName, World } from '../sim/game';
import { HIMSELF } from '../sim/gimmick';
import { Acting } from './emotes';
import type { Frame } from './outfits';
import { Startle, banged, type Jolt } from './startle';
import { WAKES } from '../sim/musket';
import { flyFor } from '../sim/balloon';
import { since, throws, toyArm } from './toyarm';
import { dazed, gunArms, kneel } from './gunpose';
import { bangs, hurry, limps, springs } from './junkmoves';
import { Labour } from './toil';
import type { Grasp } from './grasp';

const { sin, cos, abs, atan2, min, max, hypot, exp, PI } = Math;
const TAU = PI * 2;

/** The pose. Angles are radians, turned in the order yaw, pitch, roll. Places are in the body's own metres. */
export const C = {
  /** Hips: place, then turn. Leaning forward is a positive pitch. */
  hx: 0, hy: 1, hz: 2, hp: 3, hw: 4, hr: 5,
  /** Chest, turned on top of the hips. */
  cp: 6, cw: 7, cr: 8,
  /** Head, turned from upright, not from the chest, so it stays level. */
  np: 9, nw: 10, nr: 11,
  /** Hands, as places on a body standing straight: they follow the chest. */
  lx: 12, ly: 13, lz: 14, rx: 15, ry: 16, rz: 17,
  /** The weapon, turned from the chest. */
  wp: 18, ww: 19, wr: 20,
  /** Ankles, from the ground under the body. */
  fx: 21, fy: 22, fz: 23, gx: 24, gy: 25, gz: 26,
  /** Feet: toes down, then toes out. */
  fp: 27, gp: 28, fw: 29, gw: 30,
  /** How far the elbows stick out. */
  el: 31, er: 32,
} as const;
export const CHANNELS = 33;
type Row = Float32Array;

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const step = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const ease = (rate: number, dt: number) => 1 - exp(-rate * dt);
const hash = (n: number) => { const s = sin(n * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };
const frac = (v: number) => v - Math.floor(v);

/** Follows a target with weight. `bounce` below 1 overshoots. */
export class Spring {
  v = 0;
  constructor(public x = 0, private quick = 12, private bounce = 0.7) {}
  step(to: number, dt: number): number {
    for (let left = dt; left > 1e-5; left -= 0.009) {
      const h = min(left, 0.009);
      this.v += ((to - this.x) * this.quick * this.quick - 2 * this.bounce * this.quick * this.v) * h;
      this.x += this.v * h;
    }
    return this.x;
  }
}

/** What someone feels, worked out from the whole match. */
export interface Mood {
  /** 0 calm, 1 terrified. */
  scared: number;
  /** Something worth looking at, in the world. */
  look?: { x: number; y?: number; z: number };
  act?: 'talk' | 'win' | 'lose' | 'search';
  /** What they look at made a noise just now: heads turn at once. */
  start?: boolean;
  /** Has their picture taken: nobody looks at their feet meanwhile. */
  posed?: boolean;
  /** The killer in front of them has his weapon up. */
  duck?: boolean;
  /** The person in these hands is lying down. */
  lifting?: boolean;
  /** Whom they help up, or who helps them. Not always who they look at. */
  tend?: Player;
  /** Sits on something this high over the floor (finale.ts). */
  bench?: number;
  /** Goes up the boards on a trunk, and has come this far. */
  boards?: number;
  /** For faces.ts: the match, and how loud this person is heard speaking, 0 to 1. */
  world?: World;
  loud?: number;
  /** What makes them start, in the picture it begins (startle.ts). */
  jolt?: Jolt;
  /** Your own body, seen from behind: its arms must not hide what everybody jumps at. */
  own?: boolean;
  /** The face they make, whatever else goes on (show.ts). */
  face?: FeelingName;
}

/** A replay knows what is coming: the face somebody makes right now, by their place (reel/cut.ts). Never in a match. */
export interface Filmed extends World { feels?: Partial<Record<number, FeelingName>> }

const moods = new WeakMap<Player, Mood>();
/** Whoever helps somebody up is drawn a little beside where the rules have them (person.ts). Here is how far. */
export const beside = new WeakMap<object, { x: number; z: number }>();
const HERE = { x: 0, z: 0 };
/** Whom somebody is helping up: the same one the rules choose. */
const patient = (world: World, p: Player) => (p.hold > 0 && p.role !== 'killer' && p.status === 'up' ? world.players.find((q) => q.status === 'down' && q !== p && q.heldBy < 0 && q.limp <= 0 && reach(p, q) < 2.2) : undefined);
/** Loud things, and how far off heads turn for them. */
const LOUD: Partial<Record<SoundName, number>> = { snap: 16, clang: 14, gatefall: 16, wreck: 16, bars: 13, gate: 10, crack: 11, honk: 18, yell: 18, splash: 11, hit: 14, bounce: 10, thud: 11, punch: 9, cough: 6, fit: 20, unlock: 9, rattle: 8, engine: 9 };
const noises: { x: number; z: number; far: number; at: number }[] = [];
/** Everything the match lets people hear also turns heads. */
export function heard(e: GameEvent): void {
  banged(e);
  if (e.type !== 'sound' || !LOUD[e.name]) return;
  noises.push({ x: e.x, z: e.z, far: LOUD[e.name]!, at: performance.now() });
  if (noises.length > 6) noises.shift();
}
/** Voice chat hears this person, so loud: the mouth goes with it, and the hands unless they are afraid. Nothing shows on the killer. */
export function speaking(mood: Mood, p: Player, loud?: number): void {
  if (p.role === 'killer') return;
  mood.loud = loud;
  if (mood.scared < 0.5) mood.act ??= 'talk';
}
/** Reads the match for one person. Who is the traitor never shows. */
export function moodOf(world: World, p: Player, talking: boolean): Mood {
  let m = moods.get(p);
  if (!m) moods.set(p, (m = { scared: 0 }));
  m.scared = 0;
  m.look = m.act = m.loud = m.start = m.duck = undefined;
  m.world = world;
  m.face = (world as Filmed).feels?.[p.id];
  m.own = false;
  m.tend = p.status === 'down' ? world.players.find((q) => patient(world, q) === p) : patient(world, p);
  m.lifting = world.players[p.grip - PERSON]?.status === 'down';
  const hunter = world.players.find((q) => q.role === 'killer');
  if (world.phase === 'over') {
    const away = world.players.some((q) => q.status === 'escaped');
    m.act = (p === hunter) === away ? 'lose' : 'win';
    return m;
  }
  const near = (q: { x: number; z: number }) => hypot(q.x - p.x, q.z - p.z);
  if (p === hunter) {
    let best = 15;
    for (const q of world.players) {
      if (q === p || q.hiding >= 0 || q.status === 'ghost' || q.status === 'escaped') continue;
      const d = near(q);
      if (d < best && abs(angleBetween(p.yaw, Math.atan2(q.x - p.x, q.z - p.z))) < 1.2) { best = d; m.look = q; }
    }
    if (!m.look) m.act = 'search';
    return m;
  }
  // Under water or in the leaves he is nobody's fright: their hands and eyes would point at him.
  if (hunter && hunter.status === 'up' && world.killerWait <= 0 && (hunter.guise ?? HIMSELF) === HIMSELF) {
    const d = near(hunter);
    if (d < 13 && abs(hunter.y - p.y) < 6) {
      m.scared = clamp(1.25 - d / 11, 0, 1);
      m.look = hunter;
      m.duck = hunter.windup > 0 && d < 3.8 && abs(angleBetween(p.aim, Math.atan2(hunter.x - p.x, hunter.z - p.z))) < 1.4;
    }
  }
  const totem = world.items.find((i) => i.kind === 'totem');
  if (totem && talking && (totem.holder === p.id || (totem.holder === -1 && near(totem) < 4)) && m.scared < 0.5) {
    m.act = 'talk';
    m.look = totem.holder === p.id ? undefined : totem;
  }
  if (m.look) return m;
  if (p.hold <= 0) for (const n of noises) {
    // Nobody turns for their own noise, and not everybody in the same moment.
    const d = near(n);
    const since = (performance.now() - n.at) / 1000 - 0.12 - (p.id % 4) * 0.09;
    if (d > 1.2 && d < n.far && since > 0 && since < 1.7) { m.look = n; m.start = true; }
  }
  if (m.look) return m;
  let best = p.hold > 0 ? 3 : 6;
  // Eyes go from one friend to the next, not always to the closest.
  const turn = Math.floor(world.time / 2.9 + p.id * 0.37);
  for (const q of world.players) {
    if (q === p || q.hiding >= 0 || q.status === 'escaped' || (q.status === 'ghost' && p.status !== 'ghost')) continue;
    // Whoever waves, falls or fights is worth more than whoever stands closest.
    const d = near(q) + 2 * hash(turn * 5 + p.id * 17 + q.id) - (q.emote || q.limp > 0 || q.status === 'down' ? 5 : q.speed > 3 ? 2.5 : 0);
    if (d < best && (p.hold <= 0 || q.status === 'down')) { best = d; m.look = q; }
  }
  return m;
}

/** What makes one walk differ from another. Pairs are walking, then running flat out. */
interface Gait {
  top: number;
  /** Metres for two steps. */
  stride: [number, number];
  /** Metres a foot stays on the ground behind and ahead of the body. */
  stance: [number, number];
  lift: [number, number];
  crouch: [number, number];
  bob: [number, number];
  /** Side to side. */
  sway: [number, number];
  hunch: [number, number];
  lean: [number, number];
  /** How wide the feet stand. */
  wide: number;
  toes: number;
  roll: number;
}
const PEOPLE: Gait = {
  top: 6.6, stride: [1.15, 2.55], stance: [0.46, 0.66], lift: [0.07, 0.3], crouch: [0.018, 0.05], bob: [0.012, 0.04], sway: [0.03, 0.012],
  hunch: [0.03, 0.1], lean: [0.05, 0.2], wide: 0.92, toes: 0.13, roll: 0.05,
};
const GAITS: Record<string, Gait> = {
  // Heavy and patient. Rolls from one leg to the other like a boat.
  fisherman: { top: 4.2, stride: [1.32, 2.2], stance: [0.6, 0.72], lift: [0.08, 0.2], crouch: [0.02, 0.05], bob: [0.03, 0.05], sway: [0.07, 0.04], hunch: [0.24, 0.36], lean: [0.06, 0.24], wide: 1.02, toes: 0.17, roll: 0.1 },
  // Upright, light on his feet, far too cheerful.
  clown: { top: 4.2, stride: [1.38, 2.3], stance: [0.56, 0.68], lift: [0.15, 0.24], crouch: [0.0, 0.03], bob: [0.034, 0.06], sway: [0.05, 0.03], hunch: [0.02, 0.12], lean: [0.0, 0.15], wide: 0.95, toes: 0.12, roll: 0.08 },
  // Bent under what he carries, on one boot and one pail.
  junkman: { top: 4.2, stride: [1.2, 2.1], stance: [0.6, 0.72], lift: [0.05, 0.16], crouch: [0.05, 0.08], bob: [0.035, 0.06], sway: [0.085, 0.055], hunch: [0.46, 0.58], lean: [0.1, 0.28], wide: 1.1, toes: 0.12, roll: 0.13 },
  // Low like an ape, head pushed forward.
  hermit: { top: 4.2, stride: [1.22, 2.05], stance: [0.58, 0.72], lift: [0.06, 0.18], crouch: [0.05, 0.085], bob: [0.022, 0.055], sway: [0.055, 0.045], hunch: [0.4, 0.55], lean: [0.1, 0.3], wide: 1.12, toes: 0.2, roll: 0.09 },
};

/**
 * How a body travels at each speed, as rows that are blended: speed in body heights' metres a second, metres for two
 * steps, share of that a foot is down, lift of the foot, crouch, lean, arm swing, arm rest angle, elbow, hip turn,
 * shoulder turn, hunch.
 */
type Row12 = readonly number[];
const W = { v: 0, stride: 1, duty: 2, lift: 3, crouch: 4, lean: 5, arm: 6, rest: 7, elbow: 8, hips: 9, chest: 10, hunch: 11 } as const;
const WAYS: Record<string, Row12[]> = {
  people: [
    [0, 0.55, 0.64, 0.04, 0.012, 0, 0.08, 0.02, 0.24, 0.04, 0.07, 0.03],
    [1.2, 0.85, 0.6, 0.05, 0.018, 0.01, 0.22, 0.02, 0.3, 0.06, 0.13, 0.03],
    [2.4, 1.28, 0.4, 0.08, 0.03, 0.04, 0.28, -0.14, 0.55, 0.07, 0.15, 0.035],
    // A brisk walk: these legs are too short for one without air between the steps, so the body above them stays upright.
    [4.4, 2.3, 0.18, 0.095, 0.016, 0.065, 0.27, -0.17, 0.48, 0.08, 0.15, 0.035],
    // Flat out: longer, folded knees, elbows up.
    [7, 2.75, 0.175, 0.225, 0.038, 0.26, 0.46, -0.42, 1.17, 0.095, 0.21, 0.06],
  ],
  // Slow, heavy, upright. Boots stay low.
  fisherman: [
    [0, 0.7, 0.64, 0.05, 0.01, 0, 0.05, 0.02, 0.18, 0.04, 0.06, 0.08],
    [1.2, 1.05, 0.56, 0.05, 0.018, 0.005, 0.12, 0.02, 0.2, 0.06, 0.1, 0.08],
    [3.03, 1.9, 0.3, 0.095, 0.055, 0.03, 0.18, 0.02, 0.25, 0.095, 0.16, 0.08],
    [4.3, 2.6, 0.195, 0.125, 0.065, 0.21, 0.36, 0, 0.72, 0.11, 0.2, 0.12],
  ],
  // Glides. Nothing above the waist gives the steps away.
  clown: [
    [0, 0.7, 0.64, 0.03, 0.0, 0, 0.05, 0, 0.3, 0.03, 0.03, 0.0],
    [1.2, 1.05, 0.56, 0.035, 0.016, 0.0, 0.1, 0, 0.3, 0.06, 0.06, 0.0],
    [3.03, 1.74, 0.31, 0.1, 0.05, 0.005, 0.12, 0, 0.3, 0.105, 0.18, 0.0],
    [4.3, 2.5, 0.195, 0.1, 0.06, 0.28, 0.15, 0, 0.3, 0.12, 0.24, 0.02],
  ],
  // Heavy and low, and always about to fall over.
  junkman: [
    [0, 0.72, 0.64, 0.045, 0.035, 0.02, 0.05, 0.05, 0.25, 0.04, 0.07, 0.24],
    [1.2, 1.05, 0.56, 0.05, 0.045, 0.03, 0.12, 0.05, 0.28, 0.07, 0.13, 0.24],
    [3.03, 1.95, 0.29, 0.1, 0.085, 0.09, 0.24, 0.03, 0.35, 0.12, 0.22, 0.25],
    [4.3, 2.7, 0.185, 0.135, 0.1, 0.25, 0.34, 0.02, 0.5, 0.14, 0.27, 0.28],
  ],
  // A long low lope.
  hermit: [
    [0, 0.75, 0.62, 0.05, 0.035, 0.02, 0.06, 0.06, 0.3, 0.05, 0.08, 0.2],
    [1.2, 1.1, 0.54, 0.06, 0.045, 0.03, 0.14, 0.06, 0.32, 0.07, 0.13, 0.2],
    [3.03, 2.1, 0.275, 0.11, 0.09, 0.09, 0.26, 0.04, 0.39, 0.125, 0.23, 0.21],
    [4.3, 2.95, 0.175, 0.145, 0.11, 0.26, 0.36, 0.02, 0.55, 0.15, 0.28, 0.25],
  ],
};

/** Moments of a swing: seconds from the hit, then hips (z, y, pitch, yaw), chest (pitch, yaw, roll), hand, weapon. */
type Beat = number[];
const SWINGS: Record<string, Beat[]> = {
  // A wide hook from far behind the shoulder, right across and past the other side.
  fisherman: [
    [-0.3, -0.02, -0.02, 0, -0.15, 0.1, -0.35, 0, -0.5, -0.45, 0.1, 0, -1.2, 0.8],
    [-0.14, -0.08, -0.07, -0.12, -0.38, -0.08, -1.0, 0.12, -0.62, -0.02, -0.2, -0.55, -2.0, 1.4],
    [-0.055, -0.08, -0.08, -0.12, -0.38, -0.08, -1.08, 0.12, -0.6, 0.02, -0.26, -0.55, -2.15, 1.4],
    [0.02, 0.1, -0.05, 0.22, 0.12, 0.2, 0.15, 0.06, -0.26, -0.24, 0.55, 0.05, -0.1, 1.4],
    [0.1, 0.14, -0.08, 0.28, 0.34, 0.2, 0.62, 0.14, 0.19, -0.42, 0.54, 0.25, 0.6, 1.25],
    [0.22, 0.12, -0.09, 0.26, 0.36, 0.2, 0.62, 0.17, 0.21, -0.48, 0.58, 0.45, 0.45, 0.6],
    [0.42, 0.07, -0.06, 0.18, 0.22, 0.2, 0.45, 0.12, 0.04, -0.55, 0.54, 0.45, 0.3, 0.4],
  ],
  // Both hands, up on his toes, then straight down into the ground, where it stays a moment.
  clown: [
    [-0.3, 0, 0, 0, -0.1, 0, -0.1, 0, -0.18, -0.1, 0.3, -1.2, -0.8, 0],
    [-0.15, 0.0, -0.05, -0.06, 0, -0.32, 0, 0, -0.07, 0.4, 0.08, -2.35, 0, 0],
    [-0.055, 0.01, -0.06, -0.07, 0, -0.4, 0, 0, -0.07, 0.42, 0.0, -2.65, 0, 0],
    [0.02, 0.06, -0.06, 0.3, 0, 0.26, 0, 0, -0.07, -0.22, 0.52, 0.05, 0, 0],
    [0.09, 0.09, -0.15, 0.48, 0, 0.42, 0, 0, -0.07, -0.52, 0.5, 0.62, 0, 0],
    [0.17, 0.07, -0.1, 0.36, 0, 0.3, 0, 0, -0.07, -0.37, 0.5, 0.16, 0, 0],
    [0.3, 0.08, -0.15, 0.46, 0, 0.42, 0, 0, -0.07, -0.54, 0.48, 0.64, 0, 0],
    [0.46, 0.04, -0.08, 0.25, 0, 0.2, 0, 0, -0.1, -0.44, 0.42, 0.2, -0.4, 0],
  ],
  // The claw, from over the shoulder.
  junkman: [
    [-0.3, -0.04, -0.04, -0.05, -0.2, -0.1, -0.4, 0.05, -0.55, 0.35, 0.25, 0, 0, 0],
    [-0.14, -0.1, -0.06, -0.16, -0.35, -0.22, -0.8, 0.15, -0.5, 0.6, -0.05, 0, 0, 0],
    [-0.05, -0.1, -0.05, -0.18, -0.36, -0.26, -0.85, 0.17, -0.46, 0.64, -0.1, 0, 0, 0],
    [0.02, 0.12, -0.07, 0.3, 0.15, 0.3, 0.25, 0, -0.12, -0.05, 0.72, 0, 0, 0],
    [0.09, 0.15, -0.14, 0.4, 0.25, 0.4, 0.55, -0.1, 0.16, -0.55, 0.66, 0, 0, 0],
    [0.2, 0.1, -0.12, 0.34, 0.25, 0.34, 0.55, -0.1, 0.24, -0.68, 0.48, 0, 0, 0],
    [0.45, 0.04, -0.07, 0.18, 0.1, 0.2, 0.25, -0.04, 0.05, -0.72, 0.4, 0, 0, 0],
  ],
  // One arm, from over the shoulder down across the body.
  hermit: [
    [-0.3, -0.03, -0.05, 0.05, -0.18, 0.14, -0.28, 0.04, -0.5, -0.5, 0.12, 0.1, -0.3, 0.5],
    [-0.2, -0.05, -0.07, -0.02, -0.28, 0.04, -0.62, 0.1, -0.52, -0.2, 0.0, -0.7, -0.5, 0.45],
    [-0.1, -0.08, -0.05, -0.14, -0.32, -0.16, -0.82, 0.17, -0.45, 0.32, -0.14, -2.0, -0.5, 0.35],
    [-0.045, -0.08, -0.05, -0.16, -0.32, -0.2, -0.85, 0.18, -0.44, 0.38, -0.18, -2.45, -0.5, 0.35],
    [0.02, 0.1, -0.07, 0.28, 0.12, 0.24, 0.2, 0, -0.2, -0.16, 0.58, -0.1, 0.05, 0.45],
    [0.08, 0.13, -0.15, 0.4, 0.22, 0.36, 0.5, -0.1, -0.04, -0.52, 0.56, 0.5, 0.2, 0.5],
    [0.15, 0.1, -0.1, 0.31, 0.2, 0.26, 0.46, -0.08, -0.04, -0.39, 0.55, 0.1, 0.2, 0.5],
    [0.27, 0.13, -0.17, 0.44, 0.22, 0.4, 0.5, -0.1, -0.06, -0.54, 0.54, 0.5, 0.18, 0.5],
    [0.38, 0.06, -0.14, 0.3, 0.16, 0.26, 0.4, -0.08, -0.1, -0.5, 0.48, 0.42, 0.1, 0.45],
    [0.5, 0.02, -0.07, 0.14, 0.06, 0.16, 0.2, -0.03, -0.18, -0.5, 0.4, 0.36, 0, 0.25],
  ],
  // The fisherman's trick: whirled behind the head, then cast overarm.
  cast: [
    [-0.55, -0.02, -0.02, 0, -0.2, 0, -0.4, 0, -0.52, -0.1, 0, -0.8, -1.2, 0.4],
    [-0.36, -0.1, -0.06, -0.22, -0.4, -0.2, -0.9, 0.1, -0.5, 0.3, -0.3, -1.6, -2.6, 0.2],
    [-0.09, -0.13, -0.09, -0.3, -0.45, -0.26, -1.15, 0.14, -0.44, 0.38, -0.4, -1.3, -2.9, 0.1],
    [0.02, 0.1, -0.04, 0.25, 0.1, 0.2, 0.25, 0, -0.2, 0.12, 0.56, -0.2, 0, 0],
    [0.14, 0.15, -0.07, 0.36, 0.2, 0.26, 0.45, 0, -0.12, -0.1, 0.62, 0.1, 0, 0],
    [0.4, 0.1, -0.06, 0.22, 0.12, 0.2, 0.3, 0, -0.16, -0.24, 0.58, 0.1, 0, 0],
  ],
};
/** Which channels a beat fills, in order. Hand heights count from the neck, and hip height from where it is. */
const BEAT = [C.hz, C.hy, C.hp, C.hw, C.cp, C.cw, C.cr, C.rx, C.ry, C.rz, C.wp, C.ww, C.wr];

/** A smooth line through the moments. */
export function beat(list: Beat[], t: number, n: number): number {
  let i = 0;
  while (i < list.length - 2 && list[i + 1][0] < t) i++;
  const [a, b, before, after] = [list[i], list[i + 1], list[max(0, i - 1)], list[min(list.length - 1, i + 2)]];
  const h = b[0] - a[0];
  const u = clamp((t - a[0]) / h, 0, 1);
  // Never past the two moments it runs between by more than a little.
  const slope = (p: Beat, q: Beat) => ((q[n] - p[n]) / (q[0] - p[0] || 1)) * h;
  const [m0, m1] = [slope(before, b) * 0.8, slope(a, after) * 0.8];
  const u2 = u * u;
  const u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * a[n] + (u3 - 2 * u2 + u) * m0 + (3 * u2 - 2 * u3) * b[n] + (u3 - u2) * m1;
}

/** How far the killers' shoes were modelled turned out from their bones: taken back, so that `toes` is what one sees. */
export const TURNED: Record<string, number> = { fisherman: 0.26, clown: 0.34, hermit: 0.4 };

/** A swinging foot, toes down, at a walk, at a run, and going backwards or sideways. */
const TOES: Beat[] = [[0, 0.5, 0.85, 0.1], [0.28, 0.46, 1.05, 0.2], [0.6, 0.1, 0.45, 0.1], [0.86, -0.26, -0.1, 0], [1, -0.24, -0.1, 0]];

interface Foot {
  /** The sole's place in the world. */
  x: number; y: number; z: number;
  yaw: number;
  pitch: number;
  /** Height above the ground while it swings. */
  up: number;
  down: boolean;
  /** What is left of the height it had in the air or in the water. */
  over: number;
  /** How far it goes to the side to pass the other shoe. */
  aside: number;
  /** How far through its swing. */
  u: number;
  /** Where the swing began and ends, from the body. */
  ax: number; az: number;
  bx: number; bz: number;
  /** The same place in the world. */
  tx: number; tz: number;
  /** How far it goes on or stops short to stand on a stair. */
  step: number;
  long: number;
  /** How steep the ground under it is, uphill ahead of the toes, radians. */
  hill: number;
  /** The same from side to side, up towards the left. */
  tilt: number;
  /** Where the ankle is with the shoe flat on that ground, from the body. */
  flat: number;
}

const Q1 = new THREE.Quaternion();
const Q2 = new THREE.Quaternion();
const Q3 = new THREE.Quaternion();
const V1 = new THREE.Vector3();
const V2 = new THREE.Vector3();
const UPWARD = new THREE.Vector3();
const E1 = new THREE.Euler();
const Q4 = new THREE.Quaternion();
const FROM = new THREE.Matrix4();
const M1 = new THREE.Matrix4();
const ONE = new THREE.Vector3(1, 1, 1);
const NONE = new THREE.Quaternion();
const turn = (q: THREE.Quaternion, x: number, y: number, z: number) => q.setFromEuler(E1.set(x, y, z, 'YXZ'));

/** The heavy end of each weapon, from the fist: along the handle from and to, then across it. */
const HEADS: Record<string, [number, number, number, number]> = { clown: [0.54, 0.88, -0.25, 0.25], hermit: [0.54, 0.88, -0.25, 0.25], fisherman: [0.3, 0.64, -0.4, 0.1], junkman: [0, 0.06, -0.2, 0.02] };

/** The other end of the handle. */
const BUTT = -0.25;

/** Helper and friend pull at the same moments, by how long the button has been held: a try, then one that counts. When, how long, how hard. */
const PULLS = [[0.45, 1.2, 0.65], [2.1, 2.2, 1.15]];
const heave = (held: number) => PULLS.reduce((sum, [at, long, hard]) => sum + hard * step(0, 0.32, (held - at) / long) * (1 - step(0.5, 1, (held - at) / long)), 0);

/** Seconds a helper goes on pulling after the friend can stand. */
const AID = 1.8;

/** Seconds it takes to get up from the ground. */
export const RISE = 1.1;

/** The lens, for `mood.look`: that takes the feet of whoever is looked at, so it is given a face's height lower, or everybody would look over it. `down`: how far the ground is moved. */
export const lensFor = (down: number, killer: boolean): number => -down - (killer ? 1.1 : 1.3);

/** The Junkman, from where he looks to where his claw comes down. */
const round = (a: number): number => Math.sign(a) * (abs(a) < 1.35 ? abs(a) : max(0.8, 2.7 - abs(a)));

export class Motion {
  /** The finished pose. */
  readonly pose: Row = new Float32Array(CHANNELS);
  /** How stretched the trunk is, and how open the eyes are. */
  tall = 1;
  lid = 1;
  /** Whom the killer's blow goes to: how far to turn, and how far to lean in (or back), in his own metres. */
  private to = { turn: 0, lean: 0, on: false };
  /** Whom the claw comes down on. It follows them until it is there, wherever his body turns meanwhile. */
  private mark?: Player;
  /** Seconds since the last punch, swing or throw. */
  punch = 9;
  strike = 9;
  toss = 9;
  /** What was switched on a moment ago (toyhand.ts). */
  private toyed = 0;
  /** What was thrown was small, with one hand. */
  overarm = false;
  /** Shot: down on one knee. */
  private floored = false;
  /** What is carried is the musket (musket.ts). */
  gun = false;
  /** What the arms are doing. */
  get busy(): string { return this.arms; }
  /** Both hands are on the weapon. */
  twoHanded = false;
  /** Half the width of what is carried, where the hands are. */
  girth = 0.16;
  /** How much lower and further ahead than usual the hands hold it. `turn`: the left one that much further, the right one less. `reach`: the right one has its own place, `right`, seen from the body. */
  readonly holds = { low: 0, ahead: 0, turn: 0, reach: false, right: new THREE.Vector3() };
  /** A crate, keg, log or ball in both hands: the place for each hand, seen from the body in its own metres. */
  readonly lifts = { on: false, to: [new THREE.Vector3(), new THREE.Vector3()] };
  /** How far the belly comes out to the front. */
  belly = 0;
  /** From the ankle to the tip of the shoe. */
  toe = 0.2;
  get crawls(): boolean { return this.body === 'crawl'; }
  /** How hard the feet hit the ground this very frame, in metres a second. */
  landed = 0;
  cast = 9;
  /** 0 the left hand, 1 the right. */
  fist = 1;
  /** Counts every foot that lands, for dust and sound. */
  steps = 0;
  /** Loose cloth and packs: how far each trails, forward and sideways. Hair has its own (hair.ts). */
  readonly cloth = [new Spring(0, 11, 0.32), new Spring(0, 11, 0.32)];
  readonly pack = [new Spring(0, 19, 0.32), new Spring(0, 19, 0.32)];

  /** Which way the body itself is turned. Getting up, that is the way it lies, and only then the way they look (person.ts). */
  heading = 0;
  /** What is left of the turn from lying to standing, or back, of hips and head, and for how long it has been going. */
  private rolls = [new THREE.Quaternion(), new THREE.Quaternion()];
  private rolling = 9;
  /** Lifted or put down by somebody, not thrown over by a blow. */
  private handed = false;
  /** What they say without words. */
  readonly acting: Acting;
  /** What makes them start, and how far that lifts them off the ground, in metres. */
  readonly startle = new Startle();
  leap = 0;
  readonly want: Row = new Float32Array(CHANNELS);
  private gap: Row = new Float32Array(CHANNELS);
  private gapV: Row = new Float32Array(CHANNELS);
  private speedOf: Row = new Float32Array(CHANNELS);
  private feet: Foot[];
  private g: Gait;
  private cyc = Math.random();
  private body = '';
  private arms = '';
  private blend = 13;
  private vx = 0;
  private vz = 0;
  private slowX = 0;
  private slowZ = 0;
  private lastX = 0;
  private lastZ = 0;
  private lastVy = 0;
  private lastYaw = 0;
  private spinning = 0;
  private atX = 0;
  private atZ = 0;
  private lean = new Spring(0, 14, 0.7);
  private roll = new Spring(0, 11, 0.62);
  private dip = new Spring(0, 14, 0.72);
  /** Sitting back into a stop. */
  private brake = new Spring(0, 18, 0.85);
  private hitP = new Spring(0, 12, 0.5);
  private hitR = new Spring(0, 12, 0.4);
  /** A fist lands on the chest: chest and head jerk in this very picture. `x`, `z` is the way it goes, seen from the body. */
  takes(x: number, z: number): void {
    this.hitP.x += 0.16 * z;
    this.hitP.v += 3.2 * z;
    this.hitR.x -= 0.1 * x;
    this.hitR.v -= 2.4 * x;
  }
  private lookW = new Spring(0, 9, 0.9);
  private lookP = new Spring(0, 9, 0.9);
  private fear = 0;
  private low = 0;
  private duck = 0;
  private going = 0;
  private run = 0;
  private pant = 0;
  /** How far the breath is ahead for having run. Added up, because the speed changes. */
  private puffed = 0;
  private air = 0;
  private upFor = 9;
  private swings = -1;
  private food = -1;
  private held = false;
  /** What a long fall still has them pay for. */
  private crash = 0;
  private paid = 0;
  /** Seconds since something was picked up. */
  private got = 0;
  private casting = false;
  private rag: { x: number; y: number; z: number; vx: number; vy: number; vz: number }[] = [];
  private killer: boolean;
  private clown: boolean;
  private seed: number;
  /** Where the ground is under a foot. */
  private way: number[] = new Array<number>(12).fill(0);
  private pace = 0;
  /** Reads the table at this speed. */
  private findWay(speed: number, dt: number): void {
    this.pace += (speed - this.pace) * ease(16, dt);
    const list = WAYS[this.killer ? this.key : 'people'];
    let i = 0;
    while (i < list.length - 2 && list[i + 1][0] < this.pace) i++;
    const t = clamp((this.pace - list[i][0]) / (list[i + 1][0] - list[i][0]), 0, 1.15);
    for (let n = 0; n < 12; n++) this.way[n] = lerp(list[i][n], list[i + 1][n], t);
    // Longer legs, longer steps.
    this.way[W.stride] *= clamp((this.leg / (this.killer ? 0.37 : 0.41)) ** (this.killer ? 0.6 : 0.9), this.killer ? 0.85 : 0.74, 1.2);
  }
  static ground: (x: number, z: number, y: number, stairs?: number) => number = (_x, _z, y) => y;
  /** From 0 to 1: they walk on stairs. */
  stairs = 0;

  /** What their hands work on, and where the lantern is meanwhile. */
  readonly labour = new Labour();
  /** From shoulder to hand. */
  get long(): number { const { shoulder: a, elbow: b, hand: c } = this.f; return hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) + hypot(c[0] - b[0], c[1] - b[1], c[2] - b[2]); }

  constructor(readonly f: Frame, private key: string, readonly size: number) {
    this.killer = key in GAITS;
    if (this.killer && key !== 'clown') this.lean = new Spring(0, 8.5, 0.6);
    this.clown = key === 'clown';
    this.acting = new Acting(f, key, this.killer);
    this.g = GAITS[key] ?? PEOPLE;
    this.seed = hash(key.length * 7 + key.charCodeAt(0));
    this.feet = [0, 1].map(() => ({ x: 0, y: 0, z: 0, yaw: 0, pitch: 0, up: 0, over: 0, aside: 0, down: true, u: 1, ax: 0, az: 0, bx: 0, bz: 0, tx: 0, tz: 0, step: 0, long: 0.2, hill: 0, tilt: 0, flat: 0 }));
    this.rag = [0, 1, 2, 3].map(() => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 }));
  }

  /** How far a foot leans over to lie on a hill that rises to one side. */
  tilt(s: number): number { return this.body === 'ground' ? this.feet[s].tilt : 0; }
  get isKiller(): boolean { return this.killer; }
  get cycle(): number { return this.cyc; }
  get panting(): number { return this.pant; }
  /** From 0 to 1 while a body rolls over from how it fell. */
  get settled(): number { return step(0.3, 0.9, this.rolling); }
  /** How flat they swim, 0 to 1. */
  get flat(): number { return this.prone; }
  /** At speed the swing foot clears the ground without moving the hips. */
  get inStride(): number { return this.body === 'ground' ? step(2, 4, this.pace) * (1 - this.stairs) : 0; }
  /** Lies, or is just getting up. */
  get lying(): boolean { return this.body === 'loose' || this.body === 'crawl' || this.rolling < 1.2; }
  get afraid(): number { return this.fear; }
  /** Whether the killer's trick, not a swing, is under way. */
  get throwing(): boolean { return this.casting || this.cast < 0.6; }
  /** Seconds from the moment of the hit: below zero while winding up. */
  swingTime(p: Player): number {
    const t = this.clockOf(p) - this.behind;
    if (p.windup > 0 || this.throwing || t < 0) return t;
    // On a body it stops for three frames, then goes through with the rest.
    return this.struck > 8 || t > 0.2 ? t : t < 0.07 ? 0.02 + 0.1 * t : lerp(0.027, 0.2, (t - 0.07) / 0.13);
  }
  private struck = 9;
  /** Where the arm was in the blow a picture ago, and by how much it is behind the rules now. */
  private blow = 9;
  private behind = 0;
  private clockOf(p: Player): number { return p.windup > 0 ? -p.windup : this.throwing ? this.cast : this.strike; }
  /** Seconds in which a shove may still show, how much of it has, and how dazed they were a picture ago. */
  private shoved = 0;
  private shoveX = 0;
  private shoveZ = 0;
  private stunned = 0;
  private won = 0;
  private cower = 0;

  get leg(): number {
    return this.f.hip[1] - this.f.ankle[1];
  }

  /** Forget the past: this person was somewhere else, or could not be seen. */
  restart(p: Player, root: THREE.Object3D): void {
    this.body = this.arms = '';
    this.vx = this.slowX = this.lastX = p.vx;
    this.vz = this.slowZ = this.lastZ = p.vz;
    this.lastVy = p.vy;
    this.lastYaw = p.yaw;
    this.swings = p.swings;
    this.food = p.food;
    this.held = p.carry >= 0 || p.grip >= 0;
    this.casting = p.windup > 0.32;
    this.upFor = 9;
    this.atX = root.position.x;
    this.atZ = root.position.z;
    this.aid = this.shoved = 0;
    this.duck = this.low = p.pose === Pose.low ? 1 : 0;
    for (const s of [0, 1]) {
      const o = this.feet[s];
      const k = s ? -1 : 1;
      o.x = root.position.x + cos(p.yaw) * k * this.f.ankle[0] * this.size;
      o.z = root.position.z - sin(p.yaw) * k * this.f.ankle[0] * this.size;
      o.y = root.position.y;
      o.yaw = p.yaw;
      o.down = true;
      o.u = 1;
      o.up = o.pitch = o.hill = o.tilt = 0;
    }
  }

  /** Goes on with the same pose, measured from somewhere else. */
  moved(p: Player): void {
    this.vx = this.slowX = this.lastX = p.vx;
    this.vz = this.slowZ = this.lastZ = p.vz;
    this.lastYaw = p.yaw;
  }

  /** Busy over their head with the balloon's burner or its rope (1), or in front of them with the radio (0.4). */
  private tends = 0;

  /** `root` is already where the body is this frame. */
  update(p: Player, root: THREE.Object3D, mood: Mood, dt: number, time: number, first: boolean): void {
    const { size, g, f, want } = this;
    this.under = root;
    this.pose[C.wp] += this.raised;
    const fresh = !this.body;
    if (fresh) this.restart(p, root);
    const loose = p.limp > 0 || (p.status === 'down' && p.heldBy >= 0);
    const hung = (p as { hung?: number }).hung ?? 0;
    const snared = ((p as { snared?: number }).snared ?? 0) > 0;

    // --- Speed and push, seen from the body ---
    const [s0, c0] = [sin(p.yaw), cos(p.yaw)];
    let jx = p.vx - this.lastX;
    let jz = p.vz - this.lastZ;
    const jolt = hypot(jx, jz);
    this.lastX = p.vx;
    this.lastZ = p.vz;
    this.vx += (p.vx - this.vx) * ease(32, dt);
    this.vz += (p.vz - this.vz) * ease(32, dt);
    this.slowX += (p.vx - this.slowX) * ease(8, dt);
    this.slowZ += (p.vz - this.slowZ) * ease(8, dt);
    const ahead = (this.vx * s0 + this.vz * c0) / size;
    const side = (this.vx * c0 - this.vz * s0) / size;
    const pushA = clamp(((p.vx - this.slowX) * s0 + (p.vz - this.slowZ) * c0) / size, -5, 5);
    const pushS = clamp(((p.vx - this.slowX) * c0 - (p.vz - this.slowZ) * s0) / size, -5, 5);
    const speed = hypot(ahead, side);
    this.spinning += (clamp(angleBetween(this.lastYaw, p.yaw) / max(dt, 0.004), -12, 12) - this.spinning) * ease(14, dt);
    this.lastYaw = p.yaw;
    this.run += (clamp((speed - 1.2) / (g.top - 1.2), 0, 1) ** 1.8 - this.run) * ease(12, dt);
    this.going += (min(1, speed / 0.9) - this.going) * ease(13, dt);
    const { run, going } = this;
    const still = 1 - going;
    const tired = p.role !== 'killer' && p.status === 'up' ? clamp(1 - p.stamina / 45, 0, 1) : 0;
    this.pant += (max(tired, run * 0.25) - this.pant) * ease(2.5, dt);
    this.puffed = (this.puffed + this.pant * 5.2 * dt) % TAU;
    this.fear += ((mood.scared ?? 0) - this.fear) * ease(5, dt);
const tends = p.hold > 0 && mood.world?.out && flyFor(mood.world, p);
    this.tends = tends ? (tends === 'call' || tends === 'mend' ? 0.4 : 1) : 0;

    // --- What is going on ---
    this.toss += dt;
    const holding = p.carry >= 0 || p.grip >= 0;
    if (this.held && !holding && !loose) { this.toss = 0; this.overarm = false; }
    this.got = p.carry >= 0 ? this.got + dt : 0;
    this.held = holding;
    if (this.food >= 0 && p.food < this.food) { this.toss = 0; this.overarm = true; }
    // Thrown out of the pocket: the same arm.
    if (this.toyed && p.using !== this.toyed && p.gadget < 0 && throws(this.toyed)) { this.toss = 0; this.overarm = true; }
    this.toyed = p.using;
    since(p, time);
    this.food = p.food;
    if (p.swings !== this.swings) {
      this.swings = p.swings;
      // A cast counts as a swing in the match. Give it only its own follow-through.
      if (this.killer && this.casting) this.cast = 0;
      else if (this.killer) {
        this.strike = 0;
        // Did it land on somebody? Then the weapon stops at them for a moment.
        this.struck = 9;
        for (const q of mood.world?.players ?? []) {
          const off = beside.get(q) ?? HERE;
          const [x, z] = [q.x + off.x - p.x, q.z + off.z - p.z];
          if (q !== p && q.limp > 0.6 && q.hiding < 0 && abs(q.y - p.y) < 1.6 && abs(angleBetween(p.yaw, Math.atan2(x, z))) < 1.5) this.struck = min(this.struck, hypot(x, z) / size);
        }
        if (this.struck > 2.6) this.struck = 9;
      } else {
        // The hand with the lantern keeps holding it.
        this.fist = p.lantern ? 0 : this.punch < 0.75 ? 1 - this.fist : 1;
        this.punch = 0;
        // If the nearest one stands further off than the arm is long, they step in. Nothing gives away who hides.
        let nearest = 1.75;
        this.lunge = 0;
        for (const q of mood.world?.players ?? []) {
          const [x, z] = [q.x - p.x, q.z - p.z];
          const d = hypot(x, z);
          if (q === p || q.status !== 'up' || q.hiding >= 0 || d >= nearest || abs(q.y - p.y) > 1 || abs(angleBetween(p.yaw, Math.atan2(x, z))) > 1.2) continue;
          nearest = d;
          this.lunge = clamp((d - 0.62) / size, 0, 0.6);
        }
      }
    }
    if (p.windup > 0.32) this.casting = true;
    if (p.windup <= 0) this.casting = false;
    if (this.killer) {
      // A shot puts him on one knee even in the middle of recovering from a blow.
      this.floored = p.stun > 0.8 || (this.floored && p.stun > 0.2);
      if (this.floored) this.strike = this.cast = 9;
      this.takeAim(p, mood.world, dt);
    }
    this.punch += dt;
    this.strike += dt;
    this.cast += dt;
    // Friends get twenty pictures a second, and the fastest part of a blow is shorter than that. The arm goes through it all the
    // same, only quicker.
    const blow = this.clockOf(p);
    this.behind = blow > this.blow && blow < this.blow + 0.2 ? max(0, blow - this.blow - 2 * dt) : 0;
    this.blow = blow - this.behind;
    const flatOut = p.pose === Pose.dive || p.pose === Pose.slide;
    // Something shoved this body: it did not do that by itself. Friends see the shove spread over a few pictures: then they are
    // dazed first, and the speed follows.
    if (!(p.stun > this.stunned + 0.04 && p.stun < 0.3 && !snared)) this.shoved = max(0, this.shoved - dt);
    else [this.shoved, this.shoveX, this.shoveZ] = [0.1, 0, 0];
    this.stunned = p.stun;
    this.shoveX += jx;
    this.shoveZ += jz;
    const at1 = jolt > 1.2 + 34 * dt;
    if (!fresh && !loose && p.status === 'up' && p.hiding < 0 && !flatOut && !climbing(p) && (at1 || (this.shoved > 0 && hypot(this.shoveX, this.shoveZ) > 1.6))) {
      if (!at1) [jx, jz] = [this.shoveX, this.shoveZ];
      this.shoved = 0;
      const jolt = hypot(jx, jz);
      const [bz, bx] = [(jx * s0 + jz * c0) / size, (jx * c0 - jz * s0) / size];
      const hard = 5.2 / max(3, hypot(bx, bz));
      this.hitP.v += bz * hard * 0.95;
      this.hitR.v -= bx * hard * 1.2;
      // One foot is thrown out to catch the body, the other follows.
      const far = clamp(jolt * 0.055, 0, 0.26) / jolt;
      this.offX2 = jx * far * 1.35;
      this.offZ2 = jz * far * 1.35;
      this.catcher = abs(bx) > 0.8 ? (bx > 0 ? 0 : 1) : 1 - this.catcher;
      this.dip.v += 0.5;
    }
    const grounded = p.grounded || p.status === 'ghost';
    this.landed = grounded && this.air > 0.06 && this.lastVy < -1 ? -this.lastVy : 0;
    this.dip.v += min(5.6, this.landed * 0.62) * clamp(this.leg / 0.48, 0.5, 1);
    if (this.landed > 11) {
      this.crash = clamp((this.landed - 9) / 9, 0, 1);
      this.hitP.v += 3.2 * this.crash;
    }
    else this.crash = max(0, this.crash - dt * (speed > 2 ? 2.2 : 0.85));
    this.air = grounded ? 0 : this.air + dt;
    this.lastVy = p.vy;
    if (loose) [this.helped, this.lastHold] = [false, 0];
    else if (p.status === 'down') this.helped = true;
    // Whoever dives lies on the belly and gets up alone, whatever happened the last time they were down.
    if (flatOut) this.supine = this.helped = false;
    this.upFor = loose || p.status === 'down' ? 0 : this.upFor + dt * (speed > 2 ? 1.5 : 1) * (this.killer ? 0.75 : 1);

    let mode = 'ground';
    if (loose) mode = 'loose';
    else if (hung) mode = 'hung';
    else if (p.status === 'ghost') mode = 'ghost';
    else if (p.status === 'down') mode = 'crawl';
    else if (climbing(p)) mode = 'climb';
    else if (p.pose === Pose.swim) mode = 'swim';
    else if (p.pose === Pose.barrel) mode = 'stuffed';
    else if (p.pose === Pose.dive) mode = 'dive';
    else if (p.pose === Pose.slide) mode = 'slide';
    // Shot by a friend: first sits there for a moment.
    else if (!this.killer && p.stun > 0.2 && p.grounded) mode = 'ground';
    else if (p.pose === Pose.rise || this.upFor < RISE) mode = 'rise';
    else if (p.pose === Pose.kick && !grounded) mode = 'kick';
    else if (!grounded && this.air > 0.03) mode = 'air';
    Object.assign(this.at, { x: root.position.x, y: root.position.y, z: root.position.z, yaw: p.yaw });
    this.acting.follow(p, dt, mood.world);
    mood.jolt = this.killer ? undefined : this.startle.update(p, mood.world, dt, !!mood.world && mood.face === 'scream');
    if (mode === 'ground') mode = mood.bench ? 'bench' : Acting.whole(p) || mode;

    const was = this.body;
    // Moved by something other than their own legs, as into a hiding place: the feet come along.
    const [wentX, wentZ] = [root.position.x - this.atX - p.vx * dt, root.position.z - this.atZ - p.vz * dt];
    this.atX = root.position.x;
    this.atZ = root.position.z;
    if (hypot(wentX, wentZ) > 0.03 * size + hypot(p.vx, p.vz) * dt) for (const o of this.feet) { o.x += wentX; o.z += wentZ; }
    if (mode === 'ground' && was !== 'ground' && !fresh) this.landFeet(root, p, was);
    // Up from one knee or the seat, they step back from where the feet are.
    else if (mode === 'ground' && (this.arms === 'kneel' || this.arms === 'dazed') && p.stun <= (this.killer ? 0.2 : 0.17)) this.landFeet(root, p, this.arms);

    this.stand();
    // The sea lies at 0. With the feet on the bottom they push the water before them; from swimming they rise slowly.
    this.wade += ((mode === 'ground' ? clamp((-p.y / size - 0.12) / 0.6, 0, 1) : 0) - this.wade) * ease(8, dt);
    this.swam = mode === 'swim' ? this.swam + dt : 0;
    this.prone = mode === 'swim' ? clamp(speed / 2, 0, 1) * step(0, 0.8, this.swam) : this.prone * exp(-3.4 * dt);
    // The head and shoulders gather speed as they duck or stand up under a ledge.
    const crouch = ease(this.killer ? 14 : 18, dt);
    this.duck += ((p.pose === Pose.low && mode === 'ground' ? 1 : 0) - this.duck) * crouch;
    this.low += (this.duck - this.low) * (this.killer ? 1 : crouch);
    this.findWay(speed, dt);
    // Into a start and back against a stop, from the ankles.
    const lean = this.lean.step(this.way[W.lean] * clamp(ahead / (speed + 0.1), -0.6, 1) + (pushA > 0 ? min(0.17, pushA * 0.085) : pushA * (this.killer && !this.clown ? 0.02 : 0.05)), dt);
    const roll = this.roll.step(-pushS * 0.03 - (side / g.top) * 0.03, dt);
    const dip = clamp(this.dip.step(0, dt), -0.05, 0.24);
    const hitP = this.hitP.step(0, dt);
    const hitR = this.hitR.step(0, dt);
    const gaze = this.look(p, mood, root, dt, time, loose, still);

    // --- The whole body ---
    if (mode === 'ground') {
      this.stepFeet(p, root, dt, speed);
      const spin = min(1, abs(this.spinning) / 9) * step(0.15, 0.6, run);
      // Low into the turn at once, up again over the first two or three steps.
      this.swerve += (spin - this.swerve) * ease(spin > this.swerve ? 14 : 3.6, dt);
      this.bent += (this.way[W.elbow] - this.bent) * ease(this.way[W.elbow] > this.bent ? 16 : 3.4, dt);
      const sit = this.brake.step(clamp(-pushA * (this.killer ? 0.024 : 0.02), 0, this.killer && !this.clown ? 0.08 : 0.072), dt);
      // The hips drop and the chest goes back over them.
      this.walk(p, lean - sit * (this.killer && !this.clown ? 0.6 : 2.6), roll, dip + sit + min(0.03, abs(pushS) * 0.011) + (this.killer ? 0.055 : 0.1) * this.swerve, time, ahead, side);
      want[C.hp] += 0.14 * this.swerve * run;
      if (this.killer) {
        // His weight leaves before the feet do, and goes on after they have stopped.
        const big = this.clown ? 0.5 : 1;
        const x = this.heave.step(big * (pushA > 0 ? min(0.075, pushA * 0.032) : min(0.4, -pushA * 0.1)), dt);
        const late = this.after.step(x, dt);
        want[C.hz] += 0.5 * min(0.045, x);
        want[C.hp] += 1.1 * x;
        want[C.cp] += 2.4 * late;
        want[C.np] -= 1.1 * late;
        want[C.hy] -= 0.35 * abs(late);
      }
      if (this.low > 0.01) {
        want[C.hy] -= 0.2 * this.low * (f.waist / 0.65);
        want[C.hp] += 0.42 * this.low;
        want[C.cp] += 0.72 * this.low;
        want[C.hz] -= 0.06 * this.low;
        want[C.lz] += 0.12 * this.low;
        want[C.rz] += 0.12 * this.low;
      }
      this.paid += (step(0, 0.55, this.crash) - this.paid) * ease(16, dt);
      const { paid } = this;
      if (paid > 0.004) {
        want[C.hy] -= 0.24 * paid;
        want[C.hp] += 0.62 * paid;
        want[C.cp] += 0.42 * paid;
        want[C.hz] -= 0.1 * paid;
        want[C.np] -= 0.1 * paid;
        // Winded: the back heaves, the head hangs and comes up last.
        const puff = sin(time * 5.4) * step(0.3, 0.8, paid) * (1 - run);
        want[C.cp] += 0.05 * puff;
        want[C.hy] += 0.008 * puff;
        want[C.np] += (0.22 * step(0.5, 0.9, this.crash) - 0.03 * puff) * (1 - run);
        for (const h of [C.lx, C.rx]) { want[h + 1] += 0.1 * paid; want[h + 2] += 0.16 * paid; }
        // One hand catches the rest of it.
        const prop = step(0.35, 0.8, paid) * (1 - run);
        want[C.cr] += 0.16 * prop;
        want[C.cw] += 0.2 * prop;
        want[C.np] += 0.14 * prop;
        this.prop = prop;
      }
    } else if (mode === 'air') { this.fly(p, ahead, side, lean, roll, time); this.feel(p, dt); }
    else if (mode === 'hung') { this.hang(p, hung, time); this.tuck((p as { tucked?: number }).tucked ?? 0); }
    else if (mode === 'dive' || mode === 'slide') this.dive(p, time, mode === 'slide');
    else if (mode === 'rise') this.rise(p, mood);
    else if (mode === 'stuffed') this.stuffed(time);
    else if (mode === 'climb') mood.boards === undefined ? (p.pose === Pose.climb ? this.climb(p) : this.haul(p), this.cling(p)) : this.boards(mood.boards / size);
    else if (mode === 'kick') this.kick(p, root, dt);
    else if (mode === 'swim') this.swim(p, dt, time, roll);
    else if (mode === 'crawl') this.crawl(p, dt, speed, time, mood.world ? mood.tend : mood.look, mood.world);
    else if (mode === 'ghost') this.ghost(ahead, side, time);
    else if (mode === 'sit' || mode === 'dance') this.lamp(p, 0, 0);
    else if (mode === 'bench') this.perch(mood.bench! / size);
    else this.flop(p, root, dt, was !== 'loose', time);

    // --- The head ---
    if (mode !== 'loose' && mode !== 'crawl') {
      const level = mode === 'dive' || mode === 'slide' || mode === 'swim' ? 0.45 : 1;
      want[C.nw] += clamp(gaze.w, -1.25, 1.25) * level;
      want[C.np] += clamp(gaze.p, -0.6, 0.7) * level;
      want[C.cw] += clamp(gaze.w, -1, 1) * 0.3 * still * level;
    }
    if (mode !== 'ground' || this.paid <= 0.004) this.prop = 0;
    if (this.prop > 0) {
      // The second hand only for the hardest falls, and it leaves the ground first.
      for (const s of p.lantern || this.killer ? [0] : [0, 1]) {
        const h = s ? C.rx : C.lx;
        const k = s ? step(0.55, 1, this.prop) : this.prop;
        const [x, y, z] = [want[h], want[h + 1], want[h + 2]];
        this.handTo(s, s ? -0.2 : 0.24, 0.05, s ? 0.36 : 0.32);
        want[h] = lerp(x, want[h], k);
        want[h + 1] = lerp(y, want[h + 1], k);
        want[h + 2] = lerp(z, want[h + 2], k);
      }
    }
    want[C.hp] += hitP * 0.45;
    want[C.cp] += hitP * 0.75;
    this.late[0] += (hitP - this.late[0]) * ease(20, dt);
    this.late[1] += (hitR - this.late[1]) * ease(15, dt);
    want[C.np] += this.late[0] * 1.7;
    want[C.hr] += hitR * 0.6;
    want[C.cr] += hitR * 1.3;
    want[C.nr] += this.late[1] * 2;
    want[C.cw] += hitR * 0.5;
    want[C.nw] -= hitR * 0.6;
    if (!this.killer && mode === 'ground' && p.carry < 0 && p.grip < 0) {
      // Arms stay where they were while the body is knocked from under them.
      const flung = min(0.5, abs(hitP) + abs(hitR));
      for (const s of p.lantern ? [0] : [0, 1]) {
        const h = s ? C.rx : C.lx;
        want[h] += (s ? -1 : 1) * 0.42 * flung + hitR * 0.4;
        want[h + 1] += 0.75 * flung;
        want[h + 2] -= hitP * 0.8;
      }
    }

    // --- What the arms are busy with ---
    let busy = '';
    if (p.emote && (mode === 'ground' || mode === 'bench' || mode === 'sit' || mode === 'dance' || mode === 'ghost')) {
      if (mode === 'ground') this.lamp(p, 0, 0);
      this.acting.pose(this, p, time);
      if (mode === 'ghost' && p.emote !== Emote.sit) this.tail(ahead, time);
      busy = `emote${p.emote}`;
    } else if (mode === 'ground' || mode === 'bench' || mode === 'air' || mode === 'ghost') busy = this.work(p, mood, time, first, snared, mode === 'air', dt);
    // The left hand has the umbrella: over the head, or before the chest.
    if (uses(p, 'umbrella') && (mode === 'air' || mode === 'ground')) {
      const up = mode === 'air';
      want[C.lx] = up ? 0.1 : 0.12;
      want[C.lx + 1] = f.shoulder[1] + (up ? 0.34 : -0.06);
      want[C.lx + 2] = up ? 0.1 : 0.34;
      want[C.el] = up ? 0.3 : 0.8;
      if (up) for (const a of [C.fz, C.gz]) want[a] += 0.09 * sin(time * 2.2 + a);
    }
    this.leap = 0;
    if (!this.killer && !first && mode === 'ground' && this.startle.much > 0.01) busy = this.start(p, busy, !!mood.own);
    if (mode === 'ground' && !first) this.labour.after(this, p, root, busy);
    // Thrown over, he holds the hammer with one hand: he cannot reach the handle wherever it flies. On a stone the other one holds on.
    if (this.clown && !(this.grasp && mode === 'climb') && !p.emote && p.carry < 0 && p.grip < 0 && busy !== 'win' && busy !== 'stun' && busy !== 'toil' && mode !== 'loose' && mode !== 'rise') { this.secondHand(p); this.twoHanded = true; } else this.twoHanded = false;

    // --- From one thing to the next without a jump ---
    const quick = busy === 'punch' || busy === 'swing' || busy === 'cast' || busy === 'throw';
    if (!fresh && (mode !== was || (loose && this.rolling === 0))) this.carryOver(0, CHANNELS, mode === 'loose' ? 16 : mode === 'kick' ? 60 : mode === 'climb' ? 26 : mode === 'sit' ? 6.5 : mode === 'dive' ? 17 : was === 'loose' ? (mode === 'rise' ? 13 : 7.5) : was === 'swim' ? 5 : was === 'climb' ? 12 : mode === 'ground' && was === 'air' ? 18 : 12, was === 'swim');
    else if (!fresh && busy !== this.arms) {
      if (quick) this.carryOver(0, CHANNELS, busy === 'punch' || busy === 'throw' ? 34 : 15, true);
      else if (busy === 'jump') this.carryOver(0, CHANNELS, 30, true);
      else this.carryOver(0, CHANNELS, this.arms === 'swing' || this.arms === 'cast' ? 8 : 11);
    }
    // The hands are ahead of the body, and hold on from the first moment.
    if (this.grasp && mode === 'air') this.reachOut(p);
    if (this.grasp && mode === 'climb' && mode !== was && !fresh) for (const c of [C.lx, C.rx]) for (const i of [0, 1, 2]) this.gap[c + i] = this.gapV[c + i] = 0;
    this.body = mode;
    this.arms = busy;
    // On one knee or on the seat the feet leave their places, and slide there.
    this.settle(dt, mode === 'ground' && busy !== 'kneel' && busy !== 'dazed');
    if (mode === 'ground') this.reachDown(dt);
    if (this.killer) this.clear(p, root, dt);
    this.tall = clamp(1 + (mode === 'loose' ? 0 : -dip * 0.35) + this.breath(time) * (0.006 + 0.012 * this.pant), 0.88, 1.06);
    const shut = p.status === 'down' ? 0.4 : loose ? 0.18 : this.killer && p.stun > WAKES ? 0.03 : p.stun > 0 || abs(hitP) + abs(hitR) > 0.12 ? 0.35 : mood.act === 'lose' ? 0.55
      : sin(time * 0.83 + p.id * 1.9) > 0.988 ? 0.08 : quick ? 0.72 : 1 + 0.16 * this.fear - 0.15 * tired;
    this.lid += (shut - this.lid) * ease(26, dt);
    this.trail(pushA, pushS, ahead, side, p.vy, dt, loose);
  }

  /**
   * A body that falls or gets up is measured from another root from now on: lying the way it fell, or upright. The pose stays where
   * it is in the world.
   */
  rebase(at: THREE.Vector3, turned: THREE.Quaternion, root: THREE.Object3D, hands: THREE.Vector3[], handed = false): void {
    const { pose: w, size } = this;
    FROM.compose(V1.copy(root.position), root.quaternion, ONE).invert().multiply(M1.compose(at, turned, ONE));
    for (const i of [C.hx, C.fx, C.gx]) {
      V1.set(w[i], w[i + 1], w[i + 2]).multiplyScalar(size).applyMatrix4(FROM).divideScalar(size);
      [w[i], w[i + 1], w[i + 2]] = [V1.x, V1.y, V1.z];
    }
    for (const h of hands) h.multiplyScalar(size).applyMatrix4(FROM).divideScalar(size);
    Q4.setFromRotationMatrix(FROM);
    for (const i of [C.hp, C.np]) {
      E1.setFromQuaternion(turn(Q1, w[i], w[i + 1], w[i + 2]).premultiply(Q4), 'YXZ');
      [w[i], w[i + 1], w[i + 2]] = [E1.x, E1.y, E1.z];
    }
    for (const [pitch, yaw] of [[C.fp, C.fw], [C.gp, C.gw]]) {
      E1.setFromQuaternion(turn(Q1, w[pitch], w[yaw], 0).premultiply(Q4), 'YXZ');
      [w[pitch], w[yaw]] = [E1.x, E1.y];
    }
    this.speedOf.fill(0);
    this.handed = handed;
    this.rolling = 0;
  }

  /** Hips and head turn the shortest way from how they lay, all at once. */
  private rollOver(dt: number): void {
    const { pose, want, gap, gapV, speedOf } = this;
    this.rolling += dt;
    const k = 1 - exp(-(this.body === 'loose' && !this.handed ? 16 : (this.handed ? 12 : 9) * step(-0.02, 0.22, this.rolling)) * dt);
    this.rolls.forEach((q, n) => {
      const i = n ? C.np : C.hp;
      q.slerp(NONE, k);
      E1.setFromQuaternion(turn(Q1, want[i], want[i + 1], want[i + 2]).premultiply(q), 'YXZ');
      [E1.x, E1.y, E1.z].forEach((v, j) => {
        speedOf[i + j] = 0;
        pose[i + j] = v;
        gap[i + j] = gapV[i + j] = 0;
      });
    });
  }

  // --- Blending -----------------------------------------------------------------------------------------

  /** Keeps the gap between where the body was and where it should now be. */
  private carryOver(from: number, to: number, rate: number, still = false): void {
    const { pose, want, gap, gapV, speedOf } = this;
    for (let i = from; i < to; i++) {
      let d = pose[i] - want[i];
      if ((i >= C.wp && i <= C.wr) || (i >= C.hp && i <= C.hr) || (i >= C.np && i <= C.nr) || i >= C.fp && i <= C.gw) d = angleBetween(0, d);
      gap[i] = d;
      gapV[i] = still && !(this.swam === 0 && this.prone > 0.05 && i >= C.fx && i <= C.gw) ? 0 : clamp(speedOf[i], -6, 6) * 0.5;
    }
    this.blend = rate;
    if (this.rolling < 1.2) this.rolls.forEach((q, n) => {
      const j = n ? C.np : C.hp;
      q.copy(turn(Q2, want[j], want[j + 1], want[j + 2])).invert().premultiply(turn(Q1, pose[j], pose[j + 1], pose[j + 2]));
    });
  }

  private settle(dt: number, planted: boolean): void {
    const { pose, want, gap, gapV, speedOf } = this;
    for (let i = 0; i < CHANNELS; i++) {
      const foot = i >= C.fx && i <= C.gw;
      // Straight out of the water the feet go on from where they trailed.
      const wet = foot && this.body === 'ground' && this.prone > 0.05;
      if (planted && foot && !wet) gap[i] = gapV[i] = 0;
      // Exact answer for something pulled back as fast as it can be without swinging past.
      // Get both hands to the ledge before the chest comes over it.
      const reach = !this.killer && this.body === 'climb' && i >= C.lx && i <= C.rz;
      const k = wet ? 14 : reach ? 37 : this.blend;
      const drop = exp(-k * dt);
      const b = gapV[i] + k * gap[i];
      const x = (gap[i] + b * dt) * drop;
      gapV[i] = (gapV[i] - k * b * dt) * drop;
      gap[i] = x;
      const now = want[i] + x;
      speedOf[i] = (now - pose[i]) / max(dt, 0.004);
      pose[i] = now;
    }
    if (this.rolling < 1.2) this.rollOver(dt);
  }

  // --- Standing, walking and running ----------------------------------------------------------------------

  private breath(time: number): number {
    return sin(time * (this.killer ? 1.5 : 1.9) + (this.killer ? 0 : this.puffed) + this.seed * 9);
  }

  /** The pose everything starts from: standing easy. */
  private stand(): void {
    const { want: w, f } = this;
    w.fill(0);
    w[C.hy] = f.waist - 0.06 - this.g.crouch[0];
    for (const s of [0, 1]) {
      const k = s ? -1 : 1;
      const [h, a] = [s ? C.rx : C.lx, s ? C.gx : C.fx];
      w[h] = k * (f.hand[0] - (this.killer ? 0.02 : 0.035));
      w[h + 1] = f.hand[1] + 0.02;
      w[h + 2] = f.hand[2] + 0.05;
      w[a] = k * f.ankle[0];
      w[a + 1] = f.ankle[1];
      w[s ? C.gw : C.fw] = k * this.g.toes;
      w[s ? C.er : C.el] = 0.7;
    }
    this.restWeapon();
  }

  private restWeapon(): void {
    const { want: w, key, f } = this;
    if (key === 'fisherman') { w[C.wp] = 0.35; w[C.ww] = -0.72; w[C.wr] = 0.32; }
    if (key === 'hermit') { w[C.wp] = 0.18; w[C.ww] = -0.35; w[C.wr] = 0; }
    if (key !== 'clown') return;
    // Across the chest, head up past the right shoulder.
    w[C.wp] = -0.6;
    w[C.ww] = -1.45;
    w[C.rx] = -0.2;
    w[C.ry] = f.neck - 0.4;
    w[C.rz] = 0.32;
  }

  /** The other hand on a long handle. */
  private secondHand(p: Player): void {
    const { want: w } = this;
    const apart = p.windup > 0 || this.strike < 0.5 ? 0.24 : 0.42;
    const flat = cos(w[C.wp]);
    w[C.lx] = w[C.rx] - sin(w[C.ww]) * flat * apart;
    w[C.ly] = w[C.ry] + sin(w[C.wp]) * apart;
    w[C.lz] = w[C.rz] - cos(w[C.ww]) * flat * apart;
  }

  /**
   * Walking and running from the moments of a real step: contact, down, passing, up. Below half the time on the ground
   * per foot there is a moment in the air, and the body is lowest over the foot instead of highest.
   */
  private walk(p: Player, lean: number, roll: number, dip: number, time: number, ahead: number, side: number): void {
    const { want: w, f, going: m, fear, way, key } = this;
    const still = 1 - m;
    const duty = way[W.duty];
    const a = this.cyc * TAU;
    const forwards = clamp(ahead / (hypot(ahead, side) + 0.2), -1, 1);
    const lead = cos(a) * m * forwards;
    const breath = this.breath(time);
    const sway = time * (this.killer ? 0.55 : 0.8) + this.seed * 20 + p.id * 2.1;
    const shift = Math.tanh((this.killer ? 3.2 : 2) * sin(sway + 0.9 * sin(sway * 0.37))) * still * (1 - fear * 0.6);
    // 0 when the body passes over a foot, half way to the next at 0.5. Weight drops fast and rises slowly.
    const q = frac(2 * this.cyc - duty + 0.06);
    const q2 = q - 0.045 * sin(TAU * q);
    const flight = max(0, 0.5 - duty) * way[W.stride] / max(this.pace, 0.6);
    const soar = step(0.5, 0.36, duty);
    const quiet = !this.killer ? 0.68 : key === 'clown' ? 0.12 : key === 'fisherman' ? 0.62 : key === 'hermit' ? 0.8 : 1;
    // As high as a body falls in that time, so nobody floats and nobody bounces.
    const up = min(0.027, 0.75 * flight * flight) + 0.007;
    const bob = m * quiet * (soar > 0 ? -cos(TAU * q2) * lerp(-0.008, up, soar) : cos(TAU * q2) * 0.008);
    // The side that carries.
    const over = cos(a - PI * duty) * m;
    const narrow = this.killer ? (key === 'fisherman' ? 0.04 : key === 'hermit' ? 0.034 : 0.024) : lerp(0.02, 0.008, soar) * 1.2;
    w[C.hx] = over * narrow + shift * 0.056 - roll * 0.12;
    w[C.hy] = f.waist - 0.06 - way[W.crouch] + bob - dip - abs(shift) * 0.016 - fear * 0.03 + breath * 0.003 * still;
    w[C.hz] = -dip * 0.15;
    const pant = this.pant * 0.26 * still * (1 - fear);
    // Into a hill, and back from one going down.
    w[C.hp] = lean + dip * 0.45 + fear * 0.04 + (this.hill < 0 ? this.hill * 0.4 : 0.6 * max(this.hill, this.grade)) * m * forwards;
    w[C.hw] = -lead * way[W.hips] - this.spinning * 0.024;
    // The hip over the lifted leg hangs a little lower.
    w[C.hr] = over * (this.killer ? 0.035 : 0.03) + shift * 0.075 + roll;
    w[C.cp] = way[W.hunch] + breath * (0.02 + 0.037 * this.pant) + dip * 1.2 + fear * 0.12 + pant - bob * 0.5;
    w[C.cw] = shift * 0.07 + lead * (way[W.hips] + way[W.chest] * 0.6) + this.spinning * 0.026;
    w[C.cr] = -over * (this.killer ? 0.02 : 0.032) - shift * 0.1 - roll * 0.4;
    // Across a hill the upper leg needs room: hips up and over that way, shoulders level.
    const slope = (this.feet[0].tilt + this.feet[1].tilt) / 2;
    if (abs(slope) > 0.01) {
      w[C.hy] += 0.7 * abs(Math.tan(slope)) * f.ankle[0];
      w[C.hr] += 0.4 * slope;
      w[C.cr] -= 0.35 * slope;
    }
    // The head stays level and looks where it looks.
    w[C.np] = lean * 0.25 + dip * 0.6 + pant * 0.6 + breath * 0.006;
    // It turns before the body does.
    w[C.nw] = this.spinning * 0.11;
    w[C.nr] = roll * 0.2 - shift * 0.025;
    if (this.clown) w[C.nr] += 0.13 * sin(time * 0.4);

    const fast = step(3.2, 4.2, this.pace);
    for (const s of [0, 1]) {
      const k = s ? -1 : 1;
      // An arm swings with the other leg, a little late, and the forearm later still.
      const swing = (lag: number) => -cos(a - lag) * k * m * forwards;
      const load = this.killer && s && !this.clown ? (key === 'fisherman' ? lerp(0.5, 1, fast) : 0.5) : 1;
      const open = way[W.rest] + swing(0.35) * way[W.arm] * load + pant * 0.6;
      const bend = this.bent + (0.1 + way[W.elbow] * 0.16) * swing(0.95) * load + breath * 0.02;
      this.dangle(s, open, bend, lerp(0.42, 0.3, soar) + dip * 0.8);
      w[(s ? C.ry : C.ly)] -= dip * 0.3;
      w[s ? C.er : C.el] = lerp(0.6, 0.35, soar);
    }
    const { wade, prone } = this;
    // Out of the water the hands come down in front, not past the shoulders.
    if (prone > 0.01) for (const s of [0, 1]) {
      const h = s ? C.rx : C.lx;
      w[h] += (s ? -1 : 1) * 0.35 * prone;
      w[h + 1] -= 0.35 * prone;
      w[s ? C.er : C.el] += 1.6 * prone;
      w[h + 2] += 0.35 * prone;
    }
    if (wade > 0.01) {
      // Chest first, the shoulders take turns, hands held up out of the water.
      w[C.hp] += ((0.38 + 0.5 * max(0, -this.hill)) * m + 0.4 * prone) * wade;
      w[C.cp] += 0.07 * m * wade;
      w[C.np] -= 0.3 * prone * wade;
      w[C.hy] -= 0.05 * prone * wade;
      w[C.np] -= 0.2 * m * wade;
      w[C.cw] += lead * 0.45 * wade;
      w[C.hr] += over * 0.08 * wade;
      for (const s of [0, 1]) {
        const h = s ? C.rx : C.lx;
        const swing = cos(a - 0.5) * (s ? 1 : -1) * m;
        const k = wade * (this.killer ? 0.35 : 0.85);
        w[h] = lerp(w[h], (s ? -1 : 1) * (0.47 + 0.03 * sin(time * 1.9 + s)), k);
        w[h + 1] = lerp(w[h + 1], f.neck - 0.16 + 0.07 * swing, k);
        w[h + 2] = lerp(w[h + 2], 0.18 - 0.2 * swing, k);
      }
    }
    if (key === 'fisherman') {
      // Running, the hook comes up in front, level whatever the body does, ready to strike.
      w[C.wp] = lerp(w[C.wp] + lead * 0.05, -0.1 - w[C.hp] - w[C.cp], fast) - max(0, this.hill) * 1.2 * (1 - fast);
      w[C.ww] -= (w[C.hw] + w[C.cw]) * 0.6 * fast;
      w[C.ry] += 0.07 + max(0, this.hill) * 0.4;
    }
    if (key === 'hermit') {
      // One hand near the head of the hammer keeps it off the ground.
      const drop = cos(TAU * q2 - 1.3) * m;
      w[C.ry] += 0.04 + 0.03 * fast - 0.012 * drop;
      w[C.rz] += 0.04;
      w[C.wp] = -0.36 + 0.24 * still - 0.08 * fast + lead * 0.1 + 0.06 * drop - max(0, this.hill) * 1.2;
      w[C.ww] = -0.22 + 0.08 * cos(a - 0.8) * m;
    }
    if (key === 'junkman') limps(w, f.neck, this.cyc, m * max(0, forwards), fast);
    if (this.clown) {
      this.restWeapon();
      // The long handle comes after the shoulders.
      w[C.wp] += lead * 0.05 + 0.22 * fast;
      w[C.ww] += 0.15 * cos(a - 0.9) * m;
      w[C.ry] += 0.022 * cos(TAU * q2 - 1.2) * m;
    }
  }

  /** A hanging arm: how far it swings ahead, how much the elbow bends, how far it stands off the body. */
  private dangle(s: number, open: number, bend: number, out: number): void {
    const { f } = this;
    const k = s ? -1 : 1;
    const upper = hypot(f.elbow[0] - f.shoulder[0], f.elbow[1] - f.shoulder[1], f.elbow[2] - f.shoulder[2]);
    const fore = hypot(f.hand[0] - f.elbow[0], f.hand[1] - f.elbow[1], f.hand[2] - f.elbow[2]);
    const [ex, ey, ez] = [f.shoulder[0] + sin(out) * upper, f.shoulder[1] - cos(out) * cos(open) * upper, f.shoulder[2] + cos(out) * sin(open) * upper];
    const inward = out * 0.55 - bend * 0.2;
    this.hand(s, k * (ex + sin(inward) * fore), ey - cos(inward) * cos(open + bend) * fore, ez + cos(inward) * sin(open + bend) * fore);
  }

  /** Feet stay where they are put. A leg lifts one, carries it ahead and puts it down where the body will be. */
  private stepFeet(p: Player, root: THREE.Object3D, dt: number, speed: number): void {
    const { g, f, size, run, feet, want: w } = this;
    const wideWay = speed > 0.3 ? abs(p.vx * cos(p.yaw) - p.vz * sin(p.yaw)) / (speed * size) : 0;
    const small = (1 - 0.3 * wideWay) * (p.carry >= 0 ? 0.86 : 1) * (this.low > 0.5 ? 0.75 : 1);
    const { way } = this;
    const rose = root.position.y - this.level;
    this.level = root.position.y;
    this.grade += ((speed > 0.45 && abs(rose) < 0.3 ? clamp(rose / (speed * size * dt), 0, 0.6) : 0) - this.grade) * ease(6, dt);
    const ground = (x: number, z: number) => Motion.ground(x, z, root.position.y, this.stairs);
    // Shorter steps on a hill, or the leg behind stretches.
    this.hill += (((feet[0].hill * cos(angleBetween(p.yaw, feet[0].yaw)) + feet[1].hill * cos(angleBetween(p.yaw, feet[1].yaw))) / 2) - this.hill) * ease(8, dt);
    // The foot also lands further ahead and leaves sooner, or the hips have to sink to reach it.
    // Stairs are flat under each foot, so there the body tells how steep it is.
    const [climb, drop] = [clamp(max(this.hill, 0.9 * this.grade), 0, 0.6), clamp(-this.hill, 0, 0.6)];
    const stride = way[W.stride] * small * (1 - (this.killer ? 1.1 : 0.7) * climb - 0.7 * drop) * (1 - 0.24 * this.wade);
    const duty = way[W.duty];
    const stance = stride * duty;
    const soar = step(0.5, 0.26, duty);
    // A foot lands a little ahead of the body and leaves further behind it.
    const front = lerp(0.48, 0.38, soar) + 0.7 * climb + 0.2 * drop;
    const moving = speed > 0.45;
    const turnRate = (speed * dt) / stride;
    // The step into a punch is over as soon as the punch.
    // So is the step a killer takes into his blow. The clown needs both feet under him.
    const blow = this.killer && !this.clown ? this.swingTime(p) : 9;
    const stamp = blow > -0.17 && blow < 0.4;
    // A quick turn needs a short first step, or the other shoe is trapped behind it.
    const quick = this.punch < 0.2 && this.lunge > 0.08 ? 0.12 : lerp(0.27, 0.15, step(2, 7, abs(this.spinning)));
    const [sy, cy] = [sin(p.yaw), cos(p.yaw)];
    const [rx, rz] = [root.position.x, root.position.z];
    if (moving && this.wait) {
      // Set off with the foot that is further back.
      const behind = (o: Foot) => (o.x - rx) * p.vx + (o.z - rz) * p.vz;
      const s = !feet[0].down ? 0 : !feet[1].down ? 1 : behind(feet[0]) <= behind(feet[1]) ? 0 : 1;
      this.cyc = duty + 0.01 + (s ? 0.5 : 0);
    }
    this.wait = !moving;
    // A foot in the air changes over from walking to standing still, not from one frame to the next.
    this.flow += ((moving ? 1 : 0) - this.flow) * ease(12, dt);
    // Just stopped: the feet come together at once.
    this.halt = moving ? 1 : max(0, this.halt - dt / 0.8);
    const { flow } = this;
    // On stairs he takes even steps, or he jerks at each.
    if (moving) this.cyc = frac(this.cyc + turnRate * (this.key === 'junkman' ? lerp(hurry(this.cyc, step(3.2, 4.2, this.pace)), 1, step(0.1, 0.5, this.grade)) : 1));
    const [wx, wz] = speed > 0.05 ? [this.vx / (speed * size), this.vz / (speed * size)] : [0, 0];
    // Heavy boots and long shoes tip less.
    const flick = this.clown ? 0.5 : this.killer ? 0.66 : lerp(0.66, 1, step(4.8, 6.5, this.pace));
    const { braced, stoops } = this.labour;
    const kneel = p.hold > 0 && p.role !== 'killer' && !stoops && !this.tends;
    // Nobody stands with both feet in line for long: now and then one of them finds a new place.
    const turnOut = moving || kneel || braced || this.fear > 0.3 ? 0 : 1;
    this.rest += dt * (this.killer ? 0.1 : 0.2);
    this.offX2 *= exp(-2.6 * dt);
    this.offZ2 *= exp(-2.6 * dt);
    for (const s of [0, 1]) {
      const o = feet[s];
      const other = feet[1 - s];
      const k = s ? -1 : 1;
      const lp = frac(this.cyc + (s ? 0.5 : 0));
      const settled = 0.2 * (hash(Math.floor(this.rest + s * 0.5) * 7.3 + this.seed * 50 + s * 3.1) - 0.5);
      // Where this foot belongs under a body standing still.
      const nx = k * f.ankle[0] * g.wide * (lerp(1, 0.86, run) + 0.55 * this.swerve + (braced && !moving ? 0.25 : 0)) * size;
      const nz = (kneel ? (s ? -0.2 : 0.14) : braced && !moving ? (s ? -0.1 : 0.12) : stamp && !moving ? (s ? -0.06 : 0.27) : this.punch < 0.7 && !this.killer ? (s === this.fist ? -0.07 : 0.07 + (this.punch < 0.34 ? 0.95 * this.lunge : 0)) : this.toss < 0.6 && !this.killer ? (s ? -0.1 : 0.12) : turnOut * settled) * size;
      const thrown = s === this.catcher ? 1 : 0.25;
      const [hx, hz] = [cy * nx + sy * nz + this.offX2 * thrown, -sy * nx + cy * nz + this.offZ2 * thrown];
      const far = hypot(o.x - rx - hx, o.z - rz - hz);
      // Turning on the spot, heavy feet are put down where the body will face, or long shoes end up on top of each other.
      const early = this.killer ? clamp(this.spinning * 0.26, -0.75, 0.75) * (1 - this.flow) : 0;
      const [ex2, ez2] = [hx * cos(early) + hz * sin(early), hz * cos(early) - hx * sin(early)];
      // How far out of place, in radians or as good as: a killer's feet are judged by where he is turning to, so that they take turns.
      const [off, offOther] = this.killer && !moving
        ? [max(abs(angleBetween(o.yaw, p.yaw + early + k * g.toes)), (5.8 * hypot(o.x - rx - ex2, o.z - rz - ez2)) / size), abs(angleBetween(other.yaw, p.yaw + early - k * g.toes))] : [0, 0];
      if (o.down) {
        const due = moving ? (lp > duty && lp < duty + (1 - duty) * 0.45) || far > stance * size * 0.62 + 0.08 * size || ((other.down || other.u > 0.3) && abs(angleBetween(o.yaw, p.yaw + k * g.toes)) > 0.7)
          : other.down && (this.killer ? off > (abs(this.spinning) > 0.5 ? 0.2 : 0.32) && (this.spinning * k > -0.4 || off > offOther + 0.1 || offOther < 0.16)
            : far > 0.055 * size || abs(angleBetween(o.yaw, p.yaw + k * g.toes)) > 0.32);
        // When both feet want to move, let the inside one open the turn.
        const wait = !this.killer && !moving && s === 0 && this.spinning < -2 && abs(angleBetween(other.yaw, p.yaw - g.toes)) > 0.32;
        if (due && !wait) {
          Object.assign(o, { down: false, u: 0, ax: o.x - rx, az: o.z - rz, bx: hx + wx * stance * size * front, bz: hz + wz * stance * size * front });
          o.long = moving ? clamp(((1 - duty) * stride) / max(speed, 0.5), 0.12, 0.6) : stamp ? 0.18 : this.killer ? 0.42 : quick;
        }
      }
      let toe = 0;
      o.over *= exp(-16 * dt);
      if (!o.down) {
        const left = 1 - o.u;
        const du = o.u === 0 ? 1e-4 : clamp(moving ? (lp > duty ? (turnRate * left) / max(1 - lp, 0.02) : dt / (this.killer ? 0.3 : 0.2)) : dt / (stamp ? 0.18 : this.killer ? lerp(0.42, 0.26, max(min(1, abs(this.spinning) / 2.2) * 0.75, this.halt)) : quick), dt / 0.7, dt / (moving ? max(0.13, 0.72 * o.long) : 0.09));
        // Out of the water the legs come down one after the other, still heavy.
        o.u += du * (1 - 0.75 * this.prone * (s === 1 ? 1 : 0.55));
        const { u } = o;
        // Slowing down, the foot reaches out in front to brake.
        const out = moving ? stance * size * front : 0.04;
        const brake = moving ? 0 : 1;
        const [tx, tz] = [ex2 + wx * out + this.vx * 0.05 * brake, ez2 + wz * out + this.vz * 0.05 * brake];
        const follow = ease(20, dt);
        o.bx += (tx - o.bx) * follow;
        o.bz += (tz - o.bz) * follow;
        const [wasX, wasZ] = [o.x, o.z];
        // Where it will come down. The last moments before that it no longer follows a body that turns away.
        const left2 = moving ? (du > 0.001 ? min(o.long, (max(0, 1 - u) / du) * dt) : o.long) : 0;
        // Braking, it still comes back under a body that has stopped short.
        const late2 = this.killer && !moving ? 0.12 : 0;
        const hold = 1 - step(0.8 + late2, 0.9 + late2 * 0.7, u);
        const [gx, gz] = [rx + o.bx + p.vx * left2, rz + o.bz + p.vz * left2];
        // Nobody kicks into the next step: a bit further back, or up onto it.
        if (moving && u < 0.75) {
          const toe = this.tip * size;
          const base = ground(gx, gz);
          const into = (d: number) => ground(gx + sin(o.yaw) * d, gz + cos(o.yaw) * d) - base > 0.1;
          let to = 0;
          if (into(toe)) {
            let from = 0;
            to = toe;
            for (let i = 0; i < 4; i++) { const m = (from + to) / 2; if (into(m)) to = m; else from = m; }
            to = toe - to < 0.17 * size ? to - toe : to + 0.05 * size;
          }
          o.step += (to - o.step) * ease(22, dt);
        }
        o.tx += (gx + sin(o.yaw) * o.step - o.tx) * hold;
        o.tz += (gz + cos(o.yaw) * o.step - o.tz) * hold;
        // A long shoe goes round the one that stands, not through it.
        if (this.killer && u < 0.9) {
          const need = this.besides(o.tx, o.tz, o.yaw, other, k, p.yaw + early);
          o.tx += cos(p.yaw + early) * k * need * hold;
          o.tz -= sin(p.yaw + early) * k * need * hold;
        }
        if (u >= 1) {
          // It touched down some moments before this frame.
          o.x = o.tx;
          o.z = o.tz;
          o.down = true;
          o.aside = 0;
          this.steps++;
          if (this.killer && moving) this.dip.v += this.key === 'fisherman' ? 0.2 : this.clown ? 0 : 0.05;
        } else {
          // Leaves the ground moving with it, swings through, and is already coming back when it lands.
          // At both ends it moves exactly with the ground, in between it swings through.
          const mid = lerp(step(0.14, 0.86, u), step(0.04, 0.9, u), flow);
          const [e, l] = [min(1, u / 0.26), max(0, (u - 0.72) / 0.28)];
          const drag = -o.long * (0.26 * (e * e * e - 2 * e * e + e) + 0.28 * (l * l * l - l * l) * flow);
          o.x = rx + lerp(o.ax, o.bx, mid) + this.vx * drag;
          o.z = rz + lerp(o.az, o.bz, mid) + this.vz * drag;
          // Up a hill a heavy leg is not held out in front, waiting for the body.
          const wait = this.killer ? climb : 0;
          const near = step(0.66 + 0.3 * wait, 0.9 + 0.12 * wait, u);
          if (this.killer) {
            const hurry = moving ? 2.4 + 0.35 * min(8, abs(this.spinning)) : 2.4;
            o.aside += clamp((this.besides(o.x, o.z, o.yaw, other, k, p.yaw + early) * step(0, 0.2, u) - o.aside) * ease(30, dt), -hurry * dt, hurry * dt);
            o.x += cos(p.yaw + early) * k * o.aside;
            o.z -= sin(p.yaw + early) * k * o.aside;
          }
          o.x += (o.tx - o.x) * near;
          o.z += (o.tz - o.z) * near;
        }
        const high = moving ? way[W.lift] * min(1, this.leg / (this.killer ? 0.37 : 0.41)) ** (1.6 - 2 * climb) * (1 + (this.killer ? -1 : 0.3) * min(climb, 0.4)) * (1 - (this.killer ? 0.3 : 0.8) * min(drop, 0.5)) * (1 + 0.5 * this.wade) : (this.killer ? 0.075 : 0.04) + 0.035 * min(1, abs(angleBetween(o.yaw, p.yaw)) + abs(this.spinning) * 0.3);
        // Low steps have to clear the ground at once, high ones have time to rise.
        const steep = moving ? step(0.1, 0.24, way[W.lift]) : 0;
        o.up = u >= 1 ? 0 : sin(PI * u ** lerp(0.82 - 0.22 * soar, 0.68, steep)) ** lerp(0.75, 0.92, steep) * high * size + o.over;
        const forwards = clamp((this.vx * sy + this.vz * cy) / (speed * size + 0.2), -0.3, 1);
        // The heel leaves first, the foot trails, passes level and lands heel first.
        toe = !moving ? (this.killer ? 0.3 * sin(TAU * min(1, u * 1.1)) * (1 - 0.4 * u) : 0.15 * sin(PI * u)) : (forwards > 0.3 ? lerp(beat(TOES, u, 1), beat(TOES, u, 2), soar) : beat(TOES, u, 3)) * flick;
        // The heavy ones come down on the heel and roll over the shoe.
        if (this.killer && moving && forwards > 0.3) toe -= (this.clown ? 0.03 : 0.17) * step(0.55, 0.85, u) * (1 - min(1, 2 * climb + 2 * drop));
        // In a turn it lands the way the body will face over it.
        o.yaw += angleBetween(o.yaw, p.yaw + early + clamp(this.spinning * 0.09, -0.6, 0.6) * (this.killer ? this.flow : 1) + k * g.toes * (1 - 0.4 * run)) * ease((moving ? 4 + 30 * u : 24) * step(0.06, 0.3, u) * (1 - step(0.8, 0.95, u)), dt);
        // Along a hill it rises as it goes, not after. Up a step it rises before it gets there.
        o.y += Math.tan(o.hill) * ((o.x - wasX) * sin(o.yaw) + (o.z - wasZ) * cos(o.yaw));
        const here = ground(o.x, o.z);
        const ahead = moving ? max(0, 1 - u) * o.long : 0;
        const [ex, ez] = [rx + o.bx + this.vx * ahead, rz + o.bz + this.vz * ahead];
        const there = ground(ex, ez);
        let floor = there - here > 0.1 + hypot(ex - o.x, ez - o.z) * abs(sin(o.hill)) * 1.15 ? there : here;
        // The toes go over the edge of a step, not through it.
        if (moving && u < 0.72) {
          const toe = ground(o.x + sin(o.yaw) * this.tip * size, o.z + cos(o.yaw) * this.tip * size);
          if (toe - here > 0.1 + this.tip * size * abs(Math.tan(o.hill)) * 1.15) floor = max(floor, toe);
        }
        o.y += (floor - o.y) * ease(moving ? lerp(8, 26, step(0, 0.35, u)) : 16, dt);
        // The sole lies on a hill. Steps are flat.
        const [ox, oz] = [sin(o.yaw) * 0.14 * size, cos(o.yaw) * 0.14 * size];
        const [toes, heel] = [ground(o.x + ox, o.z + oz) - here, here - ground(o.x - ox, o.z - oz)];
        // The edge of a step rises under one half of the sole only.
        const edge = abs(toes - heel) > 0.05 * size + 0.5 * abs(toes + heel);
        o.hill += ((edge ? 0 : Math.atan(clamp((toes + heel) / (0.28 * size), -0.75, 0.75))) - o.hill) * ease(24, dt);
        const [wx2, wz2] = [cos(o.yaw) * 0.08 * size, -sin(o.yaw) * 0.08 * size];
        const [left3, right3] = [ground(o.x + wx2, o.z + wz2) - here, here - ground(o.x - wx2, o.z - wz2)];
        const rim = abs(left3 - right3) > 0.04 * size + 0.5 * abs(left3 + right3);
        o.tilt += ((rim ? 0 : Math.atan(clamp((left3 + right3) / (0.16 * size), -0.7, 0.7))) - o.tilt) * ease(24, dt);
      } else {
        o.up = o.over;
        const twisted = angleBetween(p.yaw + k * g.toes, o.yaw);
        const most = (this.killer ? 1.15 : 1.05) + (moving && !other.down ? 0.4 : 0);
        if (abs(twisted) > most) {
          // Pivot on the ball in stride, on the heel at rest so the ankles cannot cross.
          const ball = !this.killer && !moving ? 0 : (this.tip - 0.06) * size;
          const round = twisted - Math.sign(twisted) * most;
          o.x += sin(o.yaw) * ball;
          o.z += cos(o.yaw) * ball;
          o.yaw -= round;
          o.x -= sin(o.yaw) * ball;
          o.z -= cos(o.yaw) * ball;
        }
        // Put down out of step, as in a turn: the heel comes up as the body leaves it behind.
        const late = (lp > duty + 0.1 || lp < duty * 0.5) && (o.x - rx) * this.vx + (o.z - rz) * this.vz < 0 ? clamp((far / (stance * 0.62 + 0.08) / size - 0.45) / 0.55, 0, 1) : 0;
        const push = late || clamp((lp / duty - 0.5) / 0.5, 0, 1);
        const forwards = clamp((this.vx * sy + this.vz * cy) / (speed * size + 0.2), 0, 1);
        if (moving && (late || lp < duty + 0.1)) toe = push * push * lerp(0.5, 0.85, soar) * flick * forwards;
        const floor = ground(o.x, o.z);
        o.y += (floor - o.y) * ease(30, dt);
      }
      if (kneel && s === 1 && o.down) toe = 0.75;
      // The heel behind a punch comes up.
      if (o.down && !moving && !this.killer && s === this.fist) toe = max(toe, 0.55 * step(0, 0.07, this.punch) * (1 - step(0.14, 0.4, this.punch)));
      if (o.down && !moving && s === 1 && blow < 0.6) toe = max(toe, 0.5 * step(-0.06, 0.06, blow) * (1 - step(0.3, 0.55, blow)));
      o.pitch += (toe - o.pitch) * ease(o.down ? (toe < o.pitch ? 34 : this.killer && o.pitch < 0 ? 15 : 26) : 26, dt);

      // From the sole to the ankle: the foot rolls over its ball, or lands on its heel.
      const bone = f.ankle[1];
      const pivot = o.pitch > 0 ? this.tip - 0.06 : -0.05;
      const [sp, cp] = [sin(o.pitch), cos(o.pitch)];
      const [sh, ch] = [sin(o.hill), cos(o.hill)];
      const [rise, push2] = [bone * cp + pivot * sp, bone * sp - pivot * cp + pivot];
      const dy = rise * ch + push2 * sh;
      const dz = push2 * ch - rise * sh;
      const lean = -bone * sin(o.tilt) * size;
      V1.set(o.x + sin(o.yaw) * dz * size + cos(o.yaw) * lean, o.y + o.up + dy * size, o.z + cos(o.yaw) * dz * size - sin(o.yaw) * lean);
      V1.sub(root.position).applyQuaternion(Q1.copy(root.quaternion).invert()).divideScalar(size);
      const at = s ? C.gx : C.fx;
      w[at] = V1.x;
      // Short legs cannot fold any further than this, a little more on the way up.
      // Over a tall step, leave room for the knee until the shoe has passed under it.
      const room = this.killer || o.down ? 0.1 : lerp(0.32, 0.1, step(0.04, 0.48, V1.z / this.leg));
      const most = f.hip[1] - way[W.crouch] - max(room * this.leg, 0.4 * this.leg - (0.5 * max(0, o.y - root.position.y)) / size) + o.over / size;
      const near = V1.y - most + 0.09;
      w[at + 1] = near > 0 ? most - 0.09 + 0.09 * Math.tanh(near / 0.09) : V1.y;
      w[at + 2] = V1.z;
      o.flat = (o.y - root.position.y) / size + bone * ch;
      w[s ? C.gp : C.fp] = o.pitch - o.hill;
      w[s ? C.gw : C.fw] = angleBetween(p.yaw, o.yaw);
    }
    // Standing with a foot out of place, the weight goes between the feet.
    if (!moving) {
      const mx = (w[C.fx] + w[C.gx]) / 2;
      const mz = (w[C.fz] + w[C.gz]) / 2;
      this.offX += (clamp(mx, -0.12, 0.12) * 0.5 - this.offX) * ease(8, dt);
      this.offZ += (clamp(mz, -0.12, 0.12) * 0.5 - this.offZ) * ease(8, dt);
    } else {
      this.offX *= 1 - ease(10, dt);
      this.offZ *= 1 - ease(10, dt);
    }
  }
  /** How far to the side a foot has to be to pass or stand beside the other shoe. */
  private besides(x: number, z: number, turn: number, other: Foot, k: number, yaw: number): number {
    // Neither stands, as in quick turns: both make way.
    const share = other.down ? 1 : 0.8;
    const { size } = this;
    const [sy, cy, mid] = [sin(yaw), cos(yaw), (this.tip / 2 - 0.02) * size];
    const [dx, dz] = [x + sin(turn) * mid - other.x - sin(other.yaw) * mid, z + cos(turn) * mid - other.z - cos(other.yaw) * mid];
    const long = this.tip + 0.05;
    const across = abs(sin(angleBetween(turn, other.yaw)));
    const need = (0.25 + 0.5 * (long - 0.25) * across) * size - (dx * cy - dz * sy) * k;
    // Whipped round further than that, it steps over instead.
    return share * max(0, need) * (other.down ? 1 - step(0.22, 0.42, need / size) : 1 - step(0.4, 0.6, need / size)) * (1 - step(0.75, 1.05, abs(dx * sy + dz * cy) / (long * size)));
  }
  private wait = true;
  /** 1 while walking, 0 while standing. */
  private flow = 0;
  /** 1 while walking, and going to 0 in the moments after a stop. */
  private halt = 0;
  /** Where a shove sends the feet, and which one goes first. */
  private offX2 = 0;
  private offZ2 = 0;
  private catcher = 0;
  private swerve = 0;
  private lead = 0;
  private prop = 0;
  private under!: THREE.Object3D;
  private rush = 0;
  private aid = 0;
  private aidX = 0;
  private patient = -1;
  private aidZ = 0;
  private rest = Math.random() * 40;
  private hill = 0;
  /** How deep they walk in water, how long they have swum, and how flat they lie in it: all but the time from 0 to 1. */
  private wade = 0;
  private swam = 0;
  private prone = 0;
  /** The killer's weight, and his chest after it. */
  private heave = new Spring(0, 7, 0.42);
  private after = new Spring(0, 6, 0.5);
  /** How steeply the body rises, on stairs as well. */
  private grade = 0;
  private level = 0;
  private offX = 0;
  private offZ = 0;

  /** Back on the ground: the feet carry on from wherever they are. */
  private landFeet(root: THREE.Object3D, p: Player, was: string): void {
    const { pose, size, feet, f } = this;
    let front = 0;
    const heights: number[] = [];
    for (const s of [0, 1]) {
      const at = s ? C.gx : C.fx;
      const o = feet[s];
      V1.set(pose[at], pose[at + 1], pose[at + 2]).multiplyScalar(size).applyQuaternion(root.quaternion).add(root.position);
      o.pitch = pose[s ? C.gp : C.fp];
      o.yaw = p.yaw + pose[s ? C.gw : C.fw];
      // From the ankle back to the sole, the way stepFeet goes from the sole to the ankle.
      const [bone, pivot] = [f.ankle[1], o.pitch > 0 ? this.tip - 0.06 : -0.05];
      const [sp, cp] = [sin(o.pitch), cos(o.pitch)];
      const back = (bone * sp - pivot * cp + pivot) * size;
      o.x = V1.x - sin(o.yaw) * back;
      o.z = V1.z - cos(o.yaw) * back;
      o.y = root.position.y;
      o.up = max(0, V1.y - root.position.y - (bone * cp + pivot * sp) * size);
      o.over = o.up;
      heights.push(o.up);
      const along = (o.x - root.position.x) * p.vx + (o.z - root.position.z) * p.vz;
      if (s === 0) front = along;
      else front = along > front ? 1 : 0;
    }
    const moving = hypot(p.vx, p.vz) > 0.45 * size;
    for (const s of [0, 1]) {
      const o = feet[s];
      o.down = was === 'air' || was === 'kick' ? (moving ? s === front : true) : heights[s] < 0.03 * size;
      if (o.down) { this.steps++; continue; }
      Object.assign(o, { u: 0, ax: o.x - root.position.x, az: o.z - root.position.z, bx: o.x - root.position.x, bz: o.z - root.position.z, long: was === 'swim' ? 0.34 : 0.2 });
    }
    this.cyc = front ? 0.52 : 0.02;
    this.wait = !moving;
  }

  /** Hips sink rather than let a planted foot be dragged along by a leg that is too short. */
  private reachDown(dt: number): void {
    const { pose: w, f, feet } = this;
    w[C.hx] += this.offX;
    w[C.hz] += this.offZ;
    // Leave room for the pelvis to roll over a planted boot, without lowering the idle pose.
    const long = this.leg * (this.killer ? 1.05 - 0.09 * this.flow : 1.05);
    let top = 9;
    for (const s of [0, 1]) {
      if (!feet[s].down) continue;
      const at = s ? C.gx : C.fx;
      const dx = w[at] - w[C.hx] - (s ? -1 : 1) * f.hip[0];
      const dz = w[at + 2] - w[C.hz];
      top = min(top, w[at + 1] + Math.sqrt(max(0.01, long * long - dx * dx - dz * dz)) + (f.waist - 0.06 - f.hip[1]));
    }
    const over = w[C.hy] - top;
    // Once low enough for this stride they stay there, or every step would bounce.
    this.sink += (clamp(over, 0, 0.13) - this.sink) * ease(over > this.sink ? (this.killer ? 34 : lerp(34, 9, this.inStride)) : this.pace > 1 ? 1.6 : 8, dt);
    w[C.hy] -= this.sink;
    const low = f.waist - 0.06 - f.hip[1];
    for (const s of [0, 1]) {
      const o = feet[s];
      if (o.down) continue;
      const at = s ? C.gx : C.fx;
      const [x, y, z] = [w[C.hx] + (s ? -1 : 1) * f.hip[0], w[C.hy] - low, w[C.hz] - low * sin(w[C.hp])];
      // A leg in the air never pulls quite straight.
      const far = hypot(w[at] - x, w[at + 1] - y, w[at + 2] - z) / this.leg;
      // Ease into the bend as the heel lifts. A straight leg snaps shut on the next frame.
      const liftOff = this.killer || this.prone > 0.05 ? 0 : this.flow * (1 - step(0.2, 0.52, o.u));
      const soft = 0.06 + 0.18 * liftOff;
      if (far > 1 - soft) {
        const keep = lerp(1, (1 - soft * exp((1 - soft - far) / soft)) / far, step(0, lerp(0.4, 0.085, liftOff), o.u));
        w[at] = x + (w[at] - x) * keep;
        w[at + 1] = y + (w[at + 1] - y) * keep;
        w[at + 2] = z + (w[at + 2] - z) * keep;
      }
      // The tip of the shoe stays off the ground, however little the leg folds.
      const bone = f.ankle[1];
      const lift = clamp(((w[at + 1] - o.flat) * cos(o.hill) + bone - 0.03) / hypot(bone, this.tip), 0, 1);
      const most = max(0, Math.asin(lift) - Math.atan2(bone, this.tip));
      const p = s ? C.gp : C.fp;
      w[p] = min(w[p] + o.hill, most) - o.hill;
    }
  }
  private sink = 0;
  /** From the ankle forward to the tip of the shoe. */
  private get tip(): number { return this.clown ? 0.42 : this.key === 'hermit' ? 0.33 : this.killer ? 0.3 : 0.24; }
  private bent = 0.3;

  /** A weapon lands on the ground, not under it. */
  private clear(p: Player, root: THREE.Object3D, dt: number): void {
    const { pose: w, f, size } = this;
    const [z0, z1, y0, y1] = HEADS[this.key];
    const up = UPWARD.set(0, 1, 0).applyQuaternion(Q3.copy(root.quaternion).invert());
    const hips = turn(Q1, w[C.hp], w[C.hw], w[C.hr]);
    V1.set(0, 0.12, 0).applyQuaternion(hips);
    const [cx, cy, cz] = [V1.x + w[C.hx], V1.y + w[C.hy], V1.z + w[C.hz]];
    const chest = Q2.copy(hips).multiply(turn(Q1, w[C.cp], w[C.cw], w[C.cr]));
    const lying = this.body === 'loose';
    if (lying && this.still > 0) {
      // Beside somebody who lies still it lies still too, whatever the chest does.
      const { fell, laid } = this;
      const on = Q3.copy(root.quaternion).multiply(chest);
      if (this.still <= dt * 1.01) {
        fell.copy(on).multiply(turn(Q1, w[C.wp], w[C.ww], w[C.wr]));
        V1.set(0, 0, 1).applyQuaternion(fell);
        // The hook on its side, a hammer on its head.
        const hook = this.key === 'fisherman';
        turn(laid, hook ? 0 : -0.3, Math.atan2(V1.x, V1.z), hook ? PI / 2 : 0);
      }
      Q1.copy(fell).slerp(laid, step(0, 0.2, this.still)).premultiply(on.invert());
      E1.setFromQuaternion(Q1, 'YXZ');
      [w[C.wp], w[C.ww], w[C.wr], this.raised] = [E1.x, E1.y, E1.z, 0];
      return;
    }
    // An arm is only so long.
    V2.set(-f.shoulder[0], f.shoulder[1], f.shoulder[2]);
    V1.set(w[C.rx], w[C.ry], w[C.rz]).sub(V2).clampLength(0, (this.body === 'loose' || this.body === 'rise' ? 1.12 : 1.4) * (hypot(f.elbow[0] - f.shoulder[0], f.elbow[1] - f.shoulder[1], f.elbow[2] - f.shoulder[2]) + hypot(f.hand[0] - f.elbow[0], f.hand[1] - f.elbow[1], f.hand[2] - f.elbow[2]))).add(V2);
    V1.y -= f.waist + 0.06;
    V1.applyQuaternion(chest);
    // May bite this deep.
    const hand = (root.position.y - Motion.ground(p.x, p.z, p.y)) / size + up.x * (V1.x + cx) + up.y * (V1.y + cy) + up.z * (V1.z + cz) + (lying ? -0.03 : 0.03);
    const low = (off: number) => {
      const q = turn(Q1, w[C.wp] - off, w[C.ww], w[C.wr]).premultiply(chest);
      const along = V1.set(0, 0, 1).applyQuaternion(q).dot(up);
      const across = V1.set(0, 1, 0).applyQuaternion(q).dot(up);
      return hand + min((lying ? BUTT : z0) * along, z1 * along) + min(y0 * across, y1 * across);
    };
    let need = 0;
    if (low(0) < 0) {
      let best = -9;
      for (let off = 0.2; off < 2.7; off += 0.2) {
        const l = low(off);
        if (l > best) { best = l; need = off; }
        if (l >= 0) break;
      }
      if (best >= 0) for (let a = need - 0.2, i = 0; i < 5; i++) { const m = (a + need) / 2; if (low(m) >= 0) need = m; else a = m; }
    }
    this.raised += (need - this.raised) * ease(need > this.raised ? 200 : 14, dt);
    w[C.wp] -= this.raised;
  }
  private raised = 0;
  /** How the weapon came down, and how it lies. */
  private fell = new THREE.Quaternion();
  private laid = new THREE.Quaternion();
  /** Down until a friend came. */
  private helped = false;
  /** The head comes after the blow. */
  private late = [0, 0];

  // --- Everything that is not walking ---------------------------------------------------------------------

  /** A place on a body standing straight, moved with the hips. */
  onHips(at: number, x: number, y: number, z: number): void {
    const { want: w, f } = this;
    V1.set(x, y - (f.waist - 0.06), z).applyQuaternion(turn(Q1, w[C.hp], w[C.hw], w[C.hr]));
    w[at] = V1.x + w[C.hx];
    w[at + 1] = V1.y + w[C.hy];
    w[at + 2] = V1.z + w[C.hz];
  }

  /** How high the ground is beside the body, from the ground under it. */
  floor(x: number, z: number): number {
    const { at, size } = this;
    const [s, c] = [sin(at.yaw), cos(at.yaw)];
    return (Motion.ground(at.x + (x * c + z * s) * size, at.z + (z * c - x * s) * size, at.y) - at.y) / size;
  }
  /** Where the body stands this frame. */
  private at = { x: 0, y: 0, z: 0, yaw: 0 };

  /** Puts a hand at a place given from the ground, whatever the chest does. */
  handTo(s: number, x: number, y: number, z: number): void {
    const { want: w, f } = this;
    const hips = turn(Q1, w[C.hp], w[C.hw], w[C.hr]);
    V1.set(0, 0.12, 0).applyQuaternion(hips);
    const [cx, cy, cz] = [V1.x + w[C.hx], V1.y + w[C.hy], V1.z + w[C.hz]];
    const chest = Q2.copy(hips).multiply(turn(Q1, w[C.cp], w[C.cw], w[C.cr])).invert();
    V1.set(x - cx, y - cy, z - cz).applyQuaternion(chest);
    const h = s ? C.rx : C.lx;
    w[h] = V1.x;
    w[h + 1] = V1.y + f.waist + 0.06;
    w[h + 2] = V1.z;
  }

  /** On a bench, hands on the knees. `high` is the top of the bench over the floor. */
  private perch(high: number): void {
    const { want: w, f, leg } = this;
    const hip = high + 0.14;
    w[C.hy] = hip + f.waist - 0.06 - f.hip[1];
    w[C.hz] = -0.03;
    w[C.cp] += 0.12;
    for (const s of [0, 1]) {
      const k = s ? -1 : 1;
      const a = s ? C.gx : C.fx;
      w[a] = k * (f.ankle[0] + 0.04);
      w[a + 1] = max(f.ankle[1], hip - leg * 0.72);
      w[a + 2] = leg * 0.6;
      w[s ? C.gp : C.fp] = 0.1;
      w[s ? C.gw : C.fw] = k * 0.2;
      this.handTo(s, k * (f.hip[0] + 0.05), hip + 0.1, leg * 0.48);
    }
  }

  private fly(p: Player, ahead: number, side: number, lean: number, roll: number, time: number): void {
    const { want: w, f } = this;
    const go = clamp(ahead / 5, -0.6, 1);
    const up = clamp(p.vy / 7.5, -1, 1);
    // Knees come up at the top and reach for the ground on the way down.
    const top = 1 - up * up;
    const rising = max(0, up);
    const falling = max(0, -up);
    // Long falls get wild arms.
    const shot = p.pose === Pose.fly;
    const long = shot ? 1 : clamp((-p.vy - 9) / 6, 0, 1);
    // The foot behind pushes off, the knee in front goes up.
    if (this.body !== 'air' && this.body !== 'kick') this.lead = abs(this.pose[C.fz] - this.pose[C.gz]) > 0.04 ? (this.pose[C.fz] > this.pose[C.gz] ? 0 : 1) : cos(this.cyc * TAU) > 0 ? 0 : 1;
    const { lead } = this;
    const push = rising * rising;
    w[C.hy] += 0.01 + 0.035 * push;
    w[C.hp] = lean * lerp(0.8, 0.45, falling) + 0.1 * go + 0.1 * top * go - 0.06 * falling;
    w[C.hr] = roll;
    w[C.cp] = 0.02 + 0.12 * rising + 0.14 * falling + this.g.hunch[0];
    w[C.cw] = (lead ? -1 : 1) * lerp(0.24, 0.06, falling) * go;
    w[C.np] = -0.08 * rising + 0.24 * falling;
    for (const s of [0, 1]) {
      const k = s ? -1 : 1;
      const [a, h] = [s ? C.gx : C.fx, s ? C.rx : C.lx];
      const front = s === lead ? 1 : 0;
      const kick = sin(time * 13 + s * PI) * (shot ? 0.13 : 0.06) * long;
      w[a] = k * f.ankle[0] * 0.95 + side * 0.01;
      w[a + 1] = f.ankle[1] + lerp(front ? 0.25 : 0.13, front ? 0.05 : 0.09, falling) - 0.15 * push * (1 - front) + 0.08 * push * front + (front ? 0.06 : 0.13) * top + kick;
      // The leg that pushed off is drawn in under the body at the top and is on its way through by the time the other lands.
      w[a + 2] = (front ? 0.12 + 0.09 * top * (1 - falling) + 0.1 * falling : -0.18 - 0.17 * push + 0.12 * falling) * go + (front ? 0.07 : -0.05) + kick;
      w[s ? C.gp : C.fp] = lerp(front ? 0.15 : 0.75 + 0.45 * push, front ? -0.12 : 0.45, falling);
      const swing = front ? -1 : 1;
      const flap = sin(time * 15 + s * 2.2) * (shot ? 0.24 : 0.1) * long;
      w[h] = k * (f.shoulder[0] + 0.1 + 0.07 * top + 0.05 * falling + 0.12 * long);
      w[h + 1] = f.shoulder[1] - 0.29 + (front ? 0.02 : 0.17) * push + 0.07 * top + 0.04 * falling + 0.27 * long + flap;
      w[h + 2] = 0.1 + 0.05 * falling + swing * (front ? 0.17 : 0.24) * go * (0.5 + 0.5 * up) + flap * k;
      w[s ? C.er : C.el] = 0.8;
    }
    if (this.killer) this.restWeapon();
  }

  /** In the cannon: both hands on its lip beside the chin, legs together. */
  private stuffed(time: number): void {
    const { want: w, f } = this;
    for (const s of [0, 1]) {
      const k = s ? -1 : 1;
      const [a, h] = [s ? C.gx : C.fx, s ? C.rx : C.lx];
      w[a] = k * 0.07;
      w[h] = k * 0.27;
      w[h + 1] = f.shoulder[1] - 0.1 + 0.01 * sin(time * 3 + s);
      w[h + 2] = 0.24;
      w[s ? C.er : C.el] = 0.9;
    }
  }

  /** Upside down by the left foot, which noose.ts holds in the air: here everything hangs upwards. A tug at the rope bends the body to it. */
  private hang(p: Player, since: number, time: number): void {
    const { want: w, f } = this;
    const wild = exp(-since * 0.9);
    const tug = this.killer ? 0 : max(0, sin(time * 6.5)) * (p.stun > 0 ? 1 : 0) * (1 - wild);
    // From when they were caught: the speed changes, and over the time of a whole match that would be a buzz.
    const kick = sin(since * (4 + 6 * wild));
    w[C.hy] += 0.03 - 0.05 * tug;
    w[C.hp] = 0.12 + 0.35 * tug;
    w[C.hr] = 0.1 * kick * wild - 0.07;
    w[C.cp] = 0.1 + 0.5 * tug - 0.25 * wild;
    w[C.cw] = 0.16 * sin(time * 1.9);
    w[C.np] = -0.3 + 0.2 * tug;
    w[C.fx] = 0.1;
    w[C.fx + 1] = f.ankle[1];
    w[C.fz] = 0;
    w[C.fp] = 0.7;
    // The free leg falls over, and kicks.
    w[C.gx] = -f.ankle[0] - 0.12 - 0.05 * kick;
    w[C.gx + 1] = f.ankle[1] + 0.34 + 0.08 * kick;
    w[C.gz] = 0.24 + 0.16 * kick * (0.4 + wild);
    w[C.gp] = 0.5;
    const high = f.shoulder[1];
    for (const s of [0, 1]) {
      const k = s ? -1 : 1;
      const flail = sin(since * (3 + 9 * wild) + s * 2.4) * (0.06 + 0.16 * wild);
      this.handTo(s, k * (0.24 + 0.12 * wild) + flail, high + 0.34 - 0.3 * tug, 0.1 + 0.18 * tug + flail);
      w[s ? C.er : C.el] = 0.8;
    }
    if (this.killer) this.restWeapon();
  }

  /** Let go by the rope: rolls up on the way down, the knees at the chest and the hands before the shins. */
  private tuck(much: number): void {
    if (!much) return;
    const { want: w, f } = this;
    const to = (i: number, v: number) => { w[i] = lerp(w[i], v, much); };
    to(C.hy, f.waist - 0.06 - 0.27 * (f.waist / 0.65));
    to(C.hz, -0.1);
    to(C.hp, 0.62);
    to(C.hr, 0);
    to(C.cp, 0.72);
    to(C.cw, 0);
    to(C.np, 0.3);
    to(C.fx, f.ankle[0]); to(C.fx + 1, f.ankle[1]); to(C.fz, 0.08); to(C.fp, 0.1);
    to(C.gx, -f.ankle[0]); to(C.gx + 1, f.ankle[1]); to(C.gz, -0.06); to(C.gp, 0.3);
    if (this.killer) return;
    const kept = [C.lx, C.lx + 1, C.lx + 2, C.rx, C.rx + 1, C.rx + 2].map((i) => w[i]);
    for (const s of [0, 1]) this.handTo(s, (s ? -1 : 1) * 0.26, f.ankle[1] + 0.3, 0.34);
    [C.lx, C.lx + 1, C.lx + 2, C.rx, C.rx + 1, C.rx + 2].forEach((i, n) => { w[i] = lerp(kept[n], w[i], much); });
  }

  private dive(p: Player, time: number, sliding: boolean): void {
    const { want: w, f } = this;
    const nose = sliding ? 0 : clamp(p.vy * 0.075, -0.34, 0.34);
    const t = p.poseTime;
    // The hands shoot out while one leg still pushes; then the legs trail and kick once.
    const off = sliding ? 0 : 1 - step(0.02, 0.2, t);
    const thud = sliding ? exp(-t * 7) : 0;
    const spent = sliding ? step(0.3, 0.75, t) : 0;
    // Nearly still: they look up and draw a knee in.
    const wake = sliding ? step(0.42, 0.85, t) : 0;
    w[C.hy] = sliding ? 0.18 + 0.06 * sin(clamp((t - 0.06) / 0.2, 0, 1) * PI) : 0.34;
    w[C.hp] = 1.46 - nose;
    w[C.cp] = sliding ? -0.02 + 0.2 * thud - 0.42 * spent : -0.14 + 0.2 * off;
    w[C.np] = (sliding ? -0.05 + 0.3 * thud + 0.29 * spent - 0.28 * wake : 0.4 - 0.25 * off) - nose;
    w[C.hr] = 0.05 * sin(this.seed * 40) + (sliding ? 0.1 * sin(t * 9) * exp(-t * 3) - 0.1 * wake : 0);
    w[C.cw] = 0.12 * sin(this.seed * 17) * (1 - off) + 0.16 * wake;
    w[C.nw] += -0.22 * wake;
    for (const s of [0, 1]) {
      const k = s ? -1 : 1;
      const rub = sliding ? sin(time * 34 + s * 2) * 0.01 * exp(-t * 3) : 0;
      const h = s ? C.rx : C.lx;
      w[h] = k * (sliding ? lerp(0.2, 0.27, spent) : 0.13 + 0.09 * off);
      w[h + 1] = f.neck + (sliding ? lerp(0.26, 0.06, spent) : 0.4 - 0.32 * off - 0.05 * s) + rub;
      w[h + 2] = sliding ? lerp(0.14, 0.2, spent) : 0.07 + 0.16 * off;
      if (spent > 0) {
        const [x, y, z] = [w[h], w[h + 1], w[h + 2]];
        this.handTo(s, k * 0.24, 0.05, 0.62 - 0.1 * wake * s);
        w[h] = lerp(x, w[h], spent);
        w[h + 1] = lerp(y, w[h + 1], spent);
        w[h + 2] = lerp(z, w[h + 2], spent);
      }
      const push = s ? off : 0;
      const kick = sliding ? 0 : k * 0.15 * sin(t * 12) * exp(-t * 2.2);
      const flop = sliding ? 0.09 * sin(clamp((t - 0.13 - 0.04 * s) / 0.2, 0, 1) * PI) : 0;
      const knee = s ? 0 : wake;
      this.onHips(s ? C.gx : C.fx, k * (f.ankle[0] + (sliding ? 0.09 : 0.03) + 0.13 * knee), f.ankle[1] + (s ? 0.02 : 0.09) * (1 - push) + 0.12 * flop + 0.24 * knee + (s ? 0 : 0.2 * off),
        (sliding ? lerp(-0.1, 0.07, step(0, 0.09, t)) : (s ? -0.05 : -0.17) * (1 - push)) + kick - flop + (s ? 0 : 0.2 * off) + 0.04 * knee);
      w[s ? C.gy : C.fy] = max(0.08, w[s ? C.gy : C.fy]);
      w[s ? C.gp : C.fp] = 2.1;
      w[s ? C.er : C.el] = 0.9;
    }
  }

  /**
   * From the ground to the feet. From the front: hands under the shoulders, a foot under the hips, and up. From the
   * back: they sit up, the hands push off behind, and the weight rolls over the feet.
   * Every place is worked out over the ground, for a body turned the way it lay.
   */
  private rise(p: Player, mood: Mood): void {
    const { want: w, f, size } = this;
    const t = p.pose === Pose.rise ? clamp(p.poseTime / 0.36, 0, 1) : clamp(this.upFor / RISE, 0, 1);
    // Whoever was down has long rolled over to crawl, however they fell.
    const supine = this.supine && !this.helped;
    const [s0, c0] = [sin(this.heading), cos(this.heading)];
    const seen = (x: number, y: number, z: number) => V2.set(x, y, z);
    const stand = f.waist - 0.06;
    let [hy, hz, hp] = [0, 0, 0];
    // The heavy ones heave themselves round over a fist and a knee, wait there, and only then push up.
    const heavy = this.killer && supine;
    const knee = heavy ? step(0.34, 0.62, t) * (1 - step(0.64, 0.9, t)) : 0;
    if (heavy) {
      const [half, up] = [step(0.02, 0.48, t), step(0.64, 1, t)];
      const turn = half * (1 - step(0.4, 0.68, t));
      hy = lerp(lerp(0.17, stand - 0.46 * this.leg, step(0.38, 0.68, t)) - 0.02 * step(0.58, 0.68, t) * (1 - up), stand - 0.09, up);
      hz = lerp(lerp(-0.34, -0.1, step(0.26, 0.62, t)), 0.07, up);
      hp = lerp(lerp(lerp(-1.35, -0.85, half), 0.85, step(0.26, 0.72, t)), 0.4, step(0.68, 1, t));
      w[C.cp] = lerp(0.1, 0.5, half) + 0.12 * knee;
      w[C.cw] = -0.75 * turn;
      w[C.cr] = 0.4 * turn;
      w[C.np] = lerp(lerp(-0.9, 0.05, step(0, 0.3, t)), 0.6, step(0.36, 0.68, t)) - 0.35 * step(0.8, 1, t);
    } else if (supine) {
      const over = step(0.4, 0.66, t);
      hy = lerp(0.17, stand - 0.09, step(0.54, 1, t));
      hz = lerp(-0.34, 0.07, over);
      hp = lerp(lerp(-1.35, 0.1, step(0.05, 0.54, t)), lerp(0.72, 0.4, step(0.7, 1, t)), step(0.44, 0.66, t));
      // The head comes first, then over one elbow.
      const elbow = step(0, 0.2, t) * (1 - step(0.38, 0.58, t));
      w[C.cp] = lerp(0.15, 0.42, step(0, 0.25, t)) + 0.12 * elbow;
      w[C.cw] = 0.55 * elbow;
      w[C.cr] = -0.32 * elbow;
      w[C.np] = lerp(lerp(-0.9, 0.05, step(0, 0.26, t)), 0.35, over);
    } else {
      const up = step(0.15, 1, t);
      // Whoever was pulled up this far does not sink back first.
      const held = this.helped ? 1 : 0;
      hy = lerp(0.2 + 0.2 * held, stand - 0.09, up);
      hz = lerp(-0.06, -0.03, up);
      hp = lerp(1.25 - 0.35 * held, 0.42, up);
      w[C.cp] = lerp(-0.1 - 0.3 * held, 0.42, up);
      w[C.np] = lerp(0.5 - 0.3 * held, 0.35, up);
    }
    w[C.hr] = heavy ? 0.3 * step(0.04, 0.28, t) * (1 - step(0.32, 0.54, t)) - 0.12 * knee : 0.12 * sin(step(0.15, 1, t) * PI);
    seen(0, hy, hz);
    w[C.hx] = V2.x;
    w[C.hy] = V2.y;
    w[C.hz] = V2.z;
    w[C.hp] = hp;
    // Beside the leg while he heaves himself up, not through it.
    if (this.clown) { w[C.wp] = -0.3; w[C.ww] = 0.6; }
    const floored = 1 - step(0.45, 0.8, t);
    for (const s of [0, 1]) {
      const k = s ? -1 : 1;
      const under = step(s ? 0.35 : 0.0, s ? 0.95 : 0.6, t);
      if (heavy) {
        // The right arm props, then its fist lands in front. The left hand catches him as he comes round, then goes to the knee.
        const [round, off] = [step(0.28, 0.48, t), step(0.7, 0.92, t)];
        if (s) seen(lerp(lerp(-0.36, -0.24, round), -0.36, off), lerp(0.05 + 0.3 * sin(round * PI), f.ankle[1] + 0.4, off), lerp(lerp(hz - 0.16, 0.42, round), 0.12, off));
        else {
          const [reach, on] = [step(0.12, 0.3, t), step(0.62, 0.76, t)];
          seen(lerp(lerp(0.36, 0.2, on), 0.34, off), lerp(lerp(0.05 + 0.12 * sin(reach * PI), f.ankle[1] + 0.62 * this.leg, on), f.ankle[1] + 0.4, off), lerp(lerp(lerp(hz, 0.34, reach), 0.26, on), 0.12, off));
        }
      } else if (supine) {
        const push = 1 - (s ? step(0.6, 0.84, t) : step(0.44, 0.62, t));
        seen(k * lerp(0.2, 0.3, push), lerp(f.ankle[1] + 0.32, 0.05 + (s ? 0 : 0.2 * step(0, 0.15, t) * (1 - step(0.2, 0.36, t))), push), lerp(0.2, hz - lerp(0.3, 0.2, step(0, 0.35, t)), push));
      } else {
        const on = s ? 1 - step(0.62, 0.92, t) : floored;
        seen(k * 0.2, lerp(f.ankle[1] + 0.32, 0.05, on), lerp(0.22, 0.36, on));
      }
      // A friend pulls at the near hand, and the heads stay out of each other's way.
      const by = this.helper(mood);
      if (by && this.helped) {
        if (!s) {
          const aside = sin(PI * step(0, 0.95, t));
          w[C.hx] -= 0.13 * aside;
          w[C.cr] += 0.16 * aside;
          w[C.np] -= 0.2 * aside;
        }
        const off = beside.get(by) ?? HERE;
        const [ax, az] = [(by.x + off.x - p.x) / size, (by.z + off.z - p.z) / size];
        const near = hypot(ax, az);
        const side = ax * c0 - az * s0;
        if (near < 1.7 && near > 0.2 && s === (side > 0 ? 0 : 1)) {
          const k2 = step(0.06, 0.24, t);
          const out = min(0.54, near * lerp(0.5, 0.6, step(0.2, 0.6, t))) / near;
          V1.copy(V2);
          seen(side * out, lerp(0.36, 0.6, step(0.1, 0.8, t)), (ax * s0 + az * c0) * out);
          V2.lerp(V1, 1 - k2);
        }
      }
      this.handTo(s, V2.x - (this.clown && s ? 0.2 : 0), V2.y, V2.z);
      const a = s ? C.gx : C.fx;
      if (heavy) {
        // The left foot is planted, the right leg goes under him, knee down.
        const [set, last] = [step(0.12, 0.42, t), step(0.64, 0.92, t)];
        const lift = 0.05 * sin(set * PI) + 0.04 * sin(last * PI);
        if (s) seen(-f.ankle[0], f.ankle[1] + 0.05 * knee + lift, lerp(lerp(0.14, -0.4, set), -0.1, last));
        else seen(f.ankle[0], f.ankle[1] + 0.05 * sin(set * PI), lerp(0.14, 0.16, set));
      } else if (supine) seen(k * (f.ankle[0] + 0.03 * (1 - under)), f.ankle[1] + 0.03 * sin(under * PI), lerp(0.14, s ? -0.1 : 0.1, under));
      else seen(k * (f.ankle[0] + 0.05 * (1 - under)), f.ankle[1] + 0.05 * sin(under * PI), lerp(this.helped ? (s ? -0.4 : -0.1) : -0.42, s ? -0.1 : 0.1, under));
      w[a] = V2.x;
      w[a + 1] = V2.y;
      w[a + 2] = V2.z;
      w[s ? C.gp : C.fp] = (heavy ? (s ? lerp(lerp(-0.1, 1.2, step(0.12, 0.42, t)), 0.4, step(0.64, 0.92, t)) : -0.1 * (1 - step(0.12, 0.4, t))) : supine ? lerp(-0.1, s ? 0.4 : 0, under) : lerp(this.helped && !s ? 0.5 : 1.3, s ? 0.4 : 0, under));
    }
  }

  /** Off a wall. The foot stays where it was set until the leg is straight, then the body flies on, stretched out. */
  private kick(p: Player, root: THREE.Object3D, dt: number): void {
    const { want: w, f, size, off } = this;
    const [sy, cy] = [sin(p.yaw), cos(p.yaw)];
    if (this.body !== 'kick') {
      // Up along it with the face to the wall, or away from it with the wall behind.
      off.away = p.vx * sy + p.vz * cy > 0;
      off.t = 0;
      // Knee to the chest: from there a leg has the longest way to push.
      const far = (off.away ? -1 : 1) * (p.role === 'killer' ? 0.42 : 0.27);
      off.x = root.position.x + sy * far;
      off.z = root.position.z + cy * far;
      off.y = root.position.y + (f.hip[1] + (off.away ? 0.04 : 0.1)) * size;
    } else off.t += dt;
    const { away, t } = off;
    // The other knee goes up, and that leg is the one in front from now on.
    const s0 = 1 - this.lead;
    const go = step(0, 0.1, t);
    const [dx, dz] = [off.x - root.position.x, off.z - root.position.z];
    const foot = [(dx * cy - dz * sy) / size, (off.y - root.position.y) / size, (dx * sy + dz * cy) / size];
    w[C.hy] += lerp(-0.1, 0.03, go);
    w[C.hz] = away ? lerp(-0.15, 0.02, go) : lerp(0.04, -0.03, go);
    w[C.hp] = away ? lerp(0.5, 0.3, go) : lerp(0.2, -0.06, go);
    w[C.cp] = away ? lerp(0.2, -0.2, go) : lerp(0.16, -0.16, go);
    w[C.np] = away ? -0.1 : lerp(-0.25, -0.5, go);
    for (const s of [0, 1]) {
      const k = s ? -1 : 1;
      const [a, h] = [s ? C.gx : C.fx, s ? C.rx : C.lx];
      if (s === s0) {
        // As far as a leg goes, and then it trails.
        const hip = [k * f.hip[0], f.hip[1] - f.waist + w[C.hy], w[C.hz]];
        const way = [foot[0] + k * f.ankle[0] - hip[0], foot[1] - hip[1], foot[2] - hip[2]];
        const long = hypot(way[0], way[1], way[2]);
        const most = min(1, (this.leg * 0.98) / long);
        const loose = step(0.1, 0.24, t);
        w[a] = lerp(hip[0] + way[0] * most, k * f.ankle[0], loose);
        w[a + 1] = lerp(hip[1] + way[1] * most, f.ankle[1] + (away ? 0.12 : 0.02), loose);
        w[a + 2] = lerp(hip[2] + way[2] * most, away ? -0.3 : -0.12, loose);
        w[s ? C.gp : C.fp] = away ? lerp(1.35, 0.9, loose) : lerp(-1.25, 0.7, step(0.05, 0.16, t));
      } else {
        w[a] = k * (f.ankle[0] + 0.02);
        w[a + 1] = f.ankle[1] + lerp(0.14, away ? 0.26 : 0.34, go);
        w[a + 2] = lerp(0, away ? 0.2 : 0.16, go);
        w[s ? C.gp : C.fp] = 0.25;
      }
      if (away) {
        w[h] = k * (f.shoulder[0] + lerp(0.12, 0.36, go));
        w[h + 1] = f.shoulder[1] + lerp(-0.25, 0.12, go);
        w[h + 2] = lerp(0.05, s === s0 ? 0.14 : -0.06, go);
      } else this.handTo(s, k * lerp(0.26, 0.19, go), lerp(f.shoulder[1] - 0.1, f.neck + 0.4, go), lerp(0.3, 0.2, go));
      w[s ? C.er : C.el] = lerp(0.8, 0.3, go);
    }
  }
  private readonly off = { away: false, t: 0, x: 0, y: 0, z: 0 };

  /** Up a trunk with boards on it: hand over hand, the other foot with each hand, close to the bark. */
  private boards(high: number): void {
    const { want: w, f } = this;
    // Two boards to a round, 0.47 m apart.
    const at = high / 0.94;
    w[C.hy] += -0.05 + 0.03 * cos(at * TAU * 2);
    w[C.hz] = 0.02;
    w[C.hp] = 0.1;
    w[C.hr] = 0.1 * sin(at * TAU);
    w[C.cr] = -0.13 * sin(at * TAU);
    w[C.cw] = 0.12 * sin(at * TAU);
    w[C.np] = -0.45;
    for (const s of [0, 1]) {
      const k = s ? -1 : 1;
      // Holds on while the body passes, then reaches past the other hand.
      const go = frac(at + s * 0.5);
      const reach = go < 0.62 ? 1 - go / 0.62 : step(0.62, 1, go);
      const off = go < 0.62 ? 0 : sin(((go - 0.62) / 0.38) * PI);
      this.handTo(s, k * 0.17, f.neck - 0.22 + 0.5 * reach, 0.34 - 0.1 * off);
      const foot = frac(at + s * 0.5 + 0.5);
      const lift = foot < 0.62 ? 1 - foot / 0.62 : step(0.62, 1, foot);
      const a = s ? C.gx : C.fx;
      w[a] = k * (f.ankle[0] + 0.05);
      w[a + 1] = f.ankle[1] + 0.32 * lift;
      w[a + 2] = 0.2 - 0.12 * (foot < 0.62 ? 0 : sin(((foot - 0.62) / 0.38) * PI));
      w[s ? C.gp : C.fp] = -0.25;
      w[s ? C.er : C.el] = 1;
    }
  }

  /** Jumping at a wall, both hands go up to it, and slide down it where there is no edge for them. */
  private feels = 0;
  private feel(p: Player, dt: number): void {
    this.feels = clamp(this.feels + (atWall(p) ? dt / 0.13 : -dt / 0.2), 0, 1);
    const much = step(0, 1, this.feels);
    if (!much) return;
    const { want: w, f } = this;
    w[C.np] -= 0.35 * much;
    w[C.cp] -= 0.06 * much;
    for (const s of [0, 1]) {
      const h = s ? C.rx : C.lx, was = [w[h], w[h + 1], w[h + 2]];
      this.handTo(s, (s ? -1 : 1) * 0.19, f.neck + 0.36 - 0.03 * s, 0.3);
      for (const i of [0, 1, 2]) w[h + i] = lerp(was[i], w[h + i], much);
    }
  }

  /** How far across the edge the body is, and where it was. */
  private over = 0;
  private overAt = [0, 0];
  /**
   * By the arms from hanging to standing: the elbows bend and drive back, one after the other they come over the edge with the chest,
   * the hands press down, a foot is set on top, and the legs do the rest.
   */
  private haul(p: Player): void {
    const { want: w, f, size } = this;
    const left = max(0, (p.ledge - p.y) / size);
    const u = clamp(1 - left / ((this.killer ? 1.93 : 1.53) / size), 0, 1);
    const hangs = p.pose === Pose.hang;
    const pull = step(0, 0.36, u), chest = step(0.26, 0.6, u), press = step(0.5, 0.74, u), foot = step(0.58, 0.82, u), stand = step(0.8, 1, u);
    // The first moment: the body swings in under the hands, sinks into the shoulders, and gathers.
    const since = p.poseTime / (this.killer ? 0.39 : 0.175);
    const swing = hangs ? 1 - step(0, 0.9, since) : 0;
    const give = hangs ? sin(PI * clamp(since, 0, 1)) : 0;
    // How far the wall is before the feet.
    this.over = p.ledge - p.y > OVER ? 0 : this.over + max(0, (p.x - this.overAt[0]) * sin(p.yaw) + (p.z - this.overAt[1]) * cos(p.yaw)) / size;
    this.overAt = [p.x, p.z];
    const wall = (this.killer ? 0.52 : 0.35) / size - this.over;
    const bow = chest * (1 - stand);
    // Short arms do not come up to the edge from there: the whole body hangs higher then.
    const high = f.neck + 0.34;
    w[C.hy] += max(0, left + 0.03 - high) * (1 - swing) - 0.05 * give + 0.05 * bow - 0.16 * foot * (1 - stand);
    w[C.hz] = -0.03 - 0.05 * give - 0.06 * bow + 0.07 * press * (1 - stand);
    w[C.hp] = 0.06 * pull - 0.26 * swing + 0.72 * bow;
    w[C.cp] = 0.12 * swing + 0.1 * give + 0.3 * bow;
    // One side is over the edge first.
    const first = bow * (1 - press) + 0.5 * pull * (1 - chest);
    w[C.cw] = -0.3 * first + 0.16 * foot * (1 - stand);
    w[C.cr] = 0.16 * first;
    w[C.hr] = -0.08 * first;
    // Eyes on the edge, then ahead over it.
    w[C.np] = -0.5 * (1 - chest) - 0.6 * bow * press + 0.2 * bow * (1 - press) + 0.04;
    w[C.nr] = -0.1 * first;
    const full = p.carry >= 0;
    for (const s of [0, 1]) {
      const k = s ? -1 : 1;
      const h = s ? C.rx : C.lx;
      if (s && full) {
        // What they carry stays under this arm.
        this.handTo(1, -(this.girth + 0.13), f.neck - 0.42 + 0.1 * bow, 0.1);
        w[C.er] = 0.9;
      } else {
        this.handTo(s, k * (0.2 + 0.05 * press), max(0.02, left + 0.03), wall + 0.07);
        // They leave the edge last, one after the other, and swing to the sides.
        const go = step(0.86 + 0.05 * s, 1.04, u);
        const rest = [k * (f.shoulder[0] + 0.12), f.shoulder[1] - 0.36, 0.1];
        for (const i of [0, 1, 2]) w[h + i] = lerp(w[h + i], rest[i], go);
        // Down along the ribs, out and back as the chest comes up, straight for the press.
        w[s ? C.er : C.el] = lerp(lerp(0.35, 1.25, pull), 0.7, press);
      }
      // One foot steps up the wall while the arms pull and is then set on the edge. The other pushes off, and follows.
      const a = s ? C.gx : C.fx, pitch = s ? C.gp : C.fp;
      const tread = s ? 0.1 + 0.2 * sin(PI * step(0.2, 0.6, u)) : 0.06 + 0.3 * pull;
      const up = s ? step(0.76, 0.97, u) : foot;
      const top = left + f.ankle[1];
      w[pitch] = lerp(lerp(-0.35 + 0.3 * pull, 0.55, s ? press : 0), 0, up) + 0.6 * swing;
      const flat = min(0.14, wall - this.toe * cos(w[pitch]));
      w[a] = k * (f.ankle[0] + 0.03 + 0.07 * bow);
      w[a + 1] = lerp(f.ankle[1] + tread + (0.05 + 0.05 * s) * swing + 0.06 * give, top, up) + (s ? 0.12 : 0.1) * sin(PI * up);
      w[a + 2] = lerp(flat - (0.3 + 0.12 * s) * swing, s ? 0.02 : max(0.1, wall + 0.12), up);
    }
    if (this.killer) this.restWeapon();
  }

  /** The stone they climb (person.ts). */
  grasp?: Grasp;
  /**
   * On a stone the hands hold on where they first took it, the body leans with its slope, and the feet tread on it.
   * Once over the edge it is as everywhere else.
   */
  private cling(p: Player): void {
    const { want: w, f, size, grasp } = this;
    if (!grasp) return;
    // From the edge of the rules, which `p` has where the hands are.
    const left = (p.ledge - p.y + grasp.down) / size, come = grasp.come(p) / size;
    const far = (y: number, cut = 0) => grasp.front((y - left) * size, cut) / size - come;
    const u = clamp(1 - (p.ledge - p.y) / (this.killer ? 1.93 : 1.53), 0, 1);
    const near = 1 - step(0.8, 1, u);
    if (!near) return;
    const hip = w[C.hy], neck = hip + f.neck - f.waist - 0.1;
    const slope = this.slant(left, hip, neck);
    // Nor does it swing in under an edge that is not there.
    if (w[C.hp] < 0) w[C.hp] *= 1 - min(1, slope * 3);
    // Already bent over the edge, it bends no further.
    const lean = max(0, slope - max(0, w[C.hp])) * near;
    w[C.hp] += lean;
    w[C.np] -= 0.6 * lean;
    for (const s of [0, 1]) {
      const k = s ? -1 : 1, a = s ? C.gx : C.fx;
      // The shoe that is not on top yet stays before the stone.
      const foot = far(w[a + 1] + 0.05) - this.toe * cos(w[s ? C.gp : C.fp]);
      w[a + 2] = lerp(w[a + 2], clamp(foot, w[C.hz] - 0.35, w[C.hz] + 0.45), near);
      if (s && p.carry >= 0) continue;
      const { y, z } = grasp.holds[s];
      const h = s ? C.rx : C.lx, was = [w[h], w[h + 1], w[h + 2]];
      const tip = grasp.slope(y, s + 1);
      this.handTo(s, k * 0.2, y / size + left + 0.03 + 0.03 * sin(tip), z / size - come - 0.03 * cos(tip));
      for (const i of [0, 1, 2]) w[h + i] = lerp(was[i], w[h + i], near);
    }
  }

  /** How far a body leans that lies against the stone, `left` under the edge. */
  private slant(left: number, hip: number, neck: number): number {
    const { size } = this, grasp = this.grasp!, edge = (grasp.holds[0].z + grasp.holds[1].z) / 2;
    const at = (y: number) => min(grasp.front((y - left) * size), edge) / size;
    return clamp(atan2(at(neck) - at(hip), neck - hip), 0, 0.6);
  }
  /** Before they take hold of a stone the hands go out to where they will. */
  private reachOut(p: Player): void {
    const { want: w, size } = this, grasp = this.grasp!, k = 1 - step(0, 0.16, grasp.then.in);
    if (!k) return;
    const lean = this.slant((grasp.then.at!.ledge - p.y) / size, w[C.hy], w[C.hy] + this.f.neck - this.f.waist - 0.1);
    w[C.hp] = lerp(w[C.hp], max(lean, w[C.hp]), k);
    w[C.np] -= 0.6 * lean * k;
    for (const s of p.carry >= 0 ? [0] : [0, 1]) {
      const at = grasp.hold(s, V2), x = at.x - p.x, z = at.z - p.z, h = s ? C.rx : C.lx, was = [w[h], w[h + 1], w[h + 2]];
      this.handTo(s, (x * cos(p.yaw) - z * sin(p.yaw)) / size, (at.y - p.y) / size + 0.03, (x * sin(p.yaw) + z * cos(p.yaw)) / size);
      for (const i of [0, 1, 2]) w[h + i] = lerp(was[i], w[h + i], k);
    }
  }

  private climb(p: Player): void {
    const { want: w, f, size } = this;
    const edge = (p.ledge - p.y) / size;
    // From hanging at arm's length to standing on it.
    const up = clamp(1 - edge / 1.25, 0, 1);
    const over = step(0.5, 1, up);
    w[C.hy] += -0.05 + 0.04 * sin(up * 9);
    w[C.hz] = -0.02 + 0.1 * over;
    w[C.hp] = lerp(-0.04, 0.62, over);
    w[C.cp] = lerp(0.02, 0.36, over);
    w[C.hw] = 0.16 * sin(up * 12);
    w[C.cw] = -0.22 * sin(up * 12);
    w[C.np] = lerp(-0.4, 0.2, over);
    const hold = min(edge + 0.03, f.neck + 0.36);
    // The hands have it, the body still comes: it swings in under them until the feet are at the wall.
    const hang = p.pose === Pose.hang ? 1 - step(0, this.killer ? 0.3 : 0.15, p.poseTime) : 0;
    const give = p.pose === Pose.hang ? sin(PI * clamp(p.poseTime / (this.killer ? 0.38 : 0.17), 0, 1)) : 0;
    w[C.hp] -= 0.3 * hang;
    w[C.hz] += 0.03 * hang - 0.05 * give;
    w[C.hy] -= 0.04 * give;
    w[C.cp] += 0.2 * hang;
    for (const s of [0, 1]) {
      const k = s ? -1 : 1;
      this.handTo(s, k * 0.2, max(hold, 0.02), 0.36 + 0.04 * over);
      const a = s ? C.gx : C.fx;
      // Feet walk up the wall, then one knee goes over the top.
      const tread = max(0, sin(up * 13 + s * PI));
      const first = s === 0 ? over : 0;
      w[a] = k * (f.ankle[0] + 0.03 + 0.05 * first);
      w[a + 1] = f.ankle[1] + 0.08 + 0.17 * tread + 0.14 * first;
      w[a + 2] = lerp(0.17, 0.06, tread) + 0.1 * first;
      w[s ? C.gp : C.fp] = lerp(-0.5, 0.2, tread) * (1 - first) + 0.7 * hang;
      // One foot finds the wall before the other, and both give a little.
      w[a + 1] += (0.05 + 0.05 * s) * hang + 0.1 * give;
      w[a + 2] -= (0.36 + 0.12 * s) * hang;
      // Toes stop at the wall, big boots too, until the knee is over it.
      const pitch = s ? C.gp : C.fp;
      w[a + 2] = min(w[a + 2], (this.killer ? 0.52 : 0.35) / size - this.toe * cos(w[pitch]) + 0.6 * first);
      w[s ? C.er : C.el] = lerp(1, 0.2, max(hang, give));
    }
  }

  private swim(p: Player, dt: number, time: number, roll: number): void {
    const { want: w, f } = this;
    const go = this.prone;
    // No two strokes alike: some longer, some quicker, a breath now and then.
    const vary = sin(time * 0.83 + this.seed * 31) * 0.6 + sin(time * 1.37 + this.seed * 17) * 0.4;
    this.cyc = frac(this.cyc + dt * lerp(0.75, 1.25 + 0.14 * vary, go));
    const a = this.cyc * TAU;
    // A narrow circle folds the forearm against the ribs on the return.
    // Follow this swimmer’s shoulder width and sweep out to the side above water.
    const reach = this.killer ? 0 : this.long * go;
    const float = sin(time * 1.7 + this.seed * 9) * 0.02;
    // Flat on the water: shoulders and back show, not only a head.
    w[C.hy] = lerp(f.waist - 0.09, 0.84, go) + float;
    w[C.hp] = lerp(0.1, 1.3, go);
    w[C.hz] = lerp(0, -0.12, go);
    w[C.hr] = roll + sin(a) * (this.killer ? 0.32 : 0.23) * go;
    w[C.cp] = lerp(0.06, -0.1, go);
    w[C.cw] = sin(a) * (this.killer ? 0.3 : 0.22) * go;
    w[C.np] = lerp(-0.08, -0.14, go);
    w[C.nr] = -sin(a) * 0.22 * go;
    w[C.nw] = -max(0, sin(a - 0.5)) * lerp(0.25, 0.85, step(-0.5, 0.3, vary)) * go;
    w[C.hz] += 0.05 * sin(2 * a + 0.8) * go;
    w[C.hy] += 0.025 * sin(2 * a) * go;
    for (const s of [0, 1]) {
      const k = s ? -1 : 1;
      const b = a + (s ? PI : 0);
      const h = s ? C.rx : C.lx;
      // Reach ahead, pull down past the chest, slip back out near the surface. Standing in the water, arms scull.
      const scull = time * 3.6 + (s ? 0 : 0.3);
      if (reach) {
        const recover = max(0, -sin(b));
        w[h] = k * (lerp(0.36 + 0.09 * cos(scull), f.shoulder[0], go) + reach * (0.23 + 0.44 * recover + 0.12 * max(0, -cos(b))));
        w[h + 1] = lerp(f.neck - 0.17 + 0.05 * sin(scull * 2), f.shoulder[1], go) + reach * (0.78 + 0.04 * vary * k) * cos(b);
        w[h + 2] = lerp(0.24 + 0.09 * sin(scull), 0.07, go) + reach * (0.7 - 0.24 * recover) * sin(b);
      } else {
        w[h] = lerp(k * (0.36 + 0.09 * cos(scull)), k * (0.24 + 0.1 * max(0, -cos(b))), go);
        w[h + 1] = lerp(f.neck - 0.17 + 0.05 * sin(scull * 2), f.neck - 0.02 + (0.35 + 0.05 * vary * k) * cos(b), go);
        w[h + 2] = lerp(0.24 + 0.09 * sin(scull), 0.03 + 0.34 * sin(b), go);
      }
      const kick = sin(time * 9.5 + s * PI) * go;
      const tread = time * 4.4 + s * PI;
      // Going in, the legs come up one after the other.
      const hang = 0.95 * go * (1 - (s ? step(0.05, 0.6, this.swam) : step(0.25, 1, this.swam)));
      this.onHips(s ? C.gx : C.fx, k * (f.ankle[0] + lerp(0.06 + 0.05 * cos(tread), 0, go)), f.ankle[1] + lerp(0.1 + 0.05 * sin(tread), 0.02, go) + this.leg * (1 - cos(hang)), lerp(0.07 * sin(tread), kick * (this.killer ? 0.17 : 0.215) - 0.02, go) + this.leg * sin(hang));
      w[s ? C.gp : C.fp] = lerp(0.5, 1.9, go) + kick * 0.2 - hang;
      // Both hands go in first.
      const first = 0.7 * (1 - step(0.25, 0.7, this.swam)) * go;
      w[h] = lerp(w[h], k * 0.16, first);
      w[h + 1] = lerp(w[h + 1], f.neck + 0.2, first);
      w[h + 2] = lerp(w[h + 2], 0.26, first);
      // The elbow leads the arm out of the water.
      w[s ? C.er : C.el] = 0.9 + 0.5 * max(0, -sin(b)) * go;
    }
    if (p.carry >= 0) {
      // What they carry floats ahead of them between both hands. The legs do the work, and the face stays out of the water.
      for (const i of [C.hr, C.cw, C.nr, C.nw]) w[i] *= 0.2;
      w[C.np] -= 0.3 * go;
      for (const s of [0, 1]) {
        // A musket lies across, out of the way of the arms.
        this.hand(s, this.gun ? (s ? -0.2 : 0.25) : (s ? -1 : 1) * (this.girth + 0.015), lerp(f.neck - 0.1, f.neck + 0.2, go) + (this.gun && !s ? 0.06 : 0), lerp(0.36, 0.1, go));
        w[s ? C.er : C.el] = 1;
      }
    }
    // Off the bottom with one leg, the other knee already drawn up.
    const off = 1 - step(0.05, 0.55, this.swam);
    if (off > 0) {
      w[C.hy] -= 0.07 * off + 0.1 * sin(PI * clamp(this.swam / 0.55, 0, 1));
      w[C.gz] -= 0.2 * off;
      w[C.fz] += 0.16 * off;
      w[C.fy] += 0.14 * off;
    }
    this.restWeapon();
  }

  /** Down but not out: hand over hand, dragging the rest along. */
  private crawl(p: Player, dt: number, speed: number, time: number, look: Mood['look'], world?: World): void {
    const { want: w, f } = this;
    const go = clamp(speed / 0.5, 0, 1);
    this.crept += (go - this.crept) * ease(6, dt);
    const m = this.crept;
    this.cyc = frac(this.cyc + (speed * dt) / 0.62);
    const a = this.cyc * TAU;
    const breath = sin(time * 2.6 + p.id);
    const flinch = max(0, sin(time * 0.9 + p.id * 2)) ** 6 * (1 - m);
    // Somebody stout lies higher.
    w[C.hy] = 0.17 + 1.1 * max(0, this.belly - 0.18) * this.settled + 0.012 * abs(sin(a)) * m;
    w[C.hz] = -0.12 + 0.02 * sin(a * 2) * m;
    w[C.hp] = 1.45;
    w[C.hw] = 0.16 * sin(a) * m;
    w[C.hr] = 0.12 * sin(a) * m;
    w[C.cp] = -0.4 + 0.05 * breath * (1 - m) + 0.05 * sin(a * 2) * m - 0.12 * flinch;
    w[C.cw] = -0.3 * sin(a) * m;
    w[C.np] = lerp(0.5 - 0.45 * flinch + 0.05 * breath, 0.18 + 0.06 * sin(a * 2), m);
    w[C.nw] = lerp(0.35 * sin(time * 0.5 + p.id), 0.16 * sin(a), m);
    w[C.nr] = -0.12 * (1 - m);
    for (const s of [0, 1]) {
      const k = s ? -1 : 1;
      const lp = frac(this.cyc + (s ? 0.5 : 0));
      // The hand holds the ground while the body is pulled past it.
      const pull = lp < 0.62;
      const u = pull ? lp / 0.62 : step(0, 1, (lp - 0.62) / 0.38);
      const reach = pull ? lerp(0.8, 0.8 - 0.62 * 0.62, u) : lerp(0.8 - 0.62 * 0.62, 0.8, u);
      this.handTo(s, k * lerp(s ? 0.2 : 0.26, 0.22, m), 0.055 + (pull ? 0 : 0.1 * sin(u * PI) * m), lerp(s ? 0.62 : 0.5, reach, m));
      const at = s ? C.gx : C.fx;
      const push = 0.5 - 0.5 * cos(a + (s ? 0 : PI));
      w[at] = k * (f.ankle[0] + 0.05 + 0.09 * push * m);
      // The toes drag along the ground, so the ankle is as high as the shoe is long. Laid flatter, the heel would go into the leg.
      const tuck = 1.8 - 0.35 * push * m;
      w[at + 1] = 0.005 + this.toe * sin(tuck);
      w[at + 2] = -0.56 + 0.25 * this.leg * push * m + (s ? 0.06 : 0);
      w[s ? C.gp : C.fp] = tuck;
      w[s ? C.er : C.el] = 1.1;
    }
    // Somebody is helping: one hand holds on to them, and the chest comes up with every pull.
    // Let go of, they sink back; the arm does not jump.
    if ((look as Partial<Player> | undefined)?.hold) this.friend = (look as Player).id ?? -1;
    const who = (look ?? (this.saved > 0.01 ? world?.players[this.friend] : undefined)) as Partial<Player> | undefined;
    const off = (who && beside.get(who)) ?? HERE;
    const near = who ? hypot(who.x! + off.x - p.x, who.z! + off.z - p.z) / this.size : 9;
    // The helper lets go a moment before the word comes that they are up: nobody sinks back for that.
    if (who?.hold) [this.lastHold, this.sinceHold] = [who.hold, 0];
    else this.sinceHold += dt;
    const held = who?.hold || (this.lastHold > 3.2 && this.sinceHold < 0.35 ? this.lastHold : 0);
    this.saved += ((held && near < 1.7 ? 1 : 0) - this.saved) * ease(7, dt);
    if (this.saved > 0.01 && who) {
      this.tug += (heave(held) - this.tug) * ease(18, dt);
      this.gain += (step(0.4, 3.4, held) - this.gain) * ease(6, dt);
      const pull = this.tug * this.saved;
      const gain = this.gain * this.saved;
      w[C.cp] -= 0.13 * pull + 0.26 * gain;
      w[C.hy] += 0.02 * pull + 0.09 * gain;
      // With the second pull they get a knee under them.
      const knee = step(0.5, 1, this.gain) * this.saved;
      w[C.hp] -= 0.14 * gain + 0.4 * knee;
      w[C.hy] += 0.15 * knee;
      w[C.hz] += 0.16 * knee;
      w[C.cp] += 0.34 * knee;
      w[C.fz] += 0.42 * knee;
      w[C.fy] = lerp(w[C.fy], 0.115, knee);
      w[C.fp] -= 1.15 * knee;
      w[C.gz] += 0.16 * knee;
      w[C.cr] += 0.05 * pull + 0.14 * this.saved;
      w[C.hx] -= 0.06 * this.saved;
      w[C.np] -= 0.3 * this.saved;
      const [ax, az] = [(who.x! + off.x - p.x) / this.size, (who.z! + off.z - p.z) / this.size];
      const [s0, c0] = [sin(this.heading), cos(this.heading)];
      const [side, ahead] = [ax * c0 - az * s0, ax * s0 + az * c0];
      const s = side > 0 ? 0 : 1;
      // The other hand stays on the ground, then pushes off the knee.
      const o = s ? C.lx : C.rx;
      const [ox, oy, oz] = [w[o], w[o + 1], w[o + 2]];
      this.handTo(1 - s, (s ? 1 : -1) * lerp(0.24, 0.17, knee), lerp(0.055, 0.3, knee), lerp(0.45, 0.02, knee));
      w[o] = lerp(ox, w[o], this.saved);
      w[o + 1] = lerp(oy, w[o + 1], this.saved);
      w[o + 2] = lerp(oz, w[o + 2], this.saved);
      const out = min(0.62, near * 0.62) / max(near, 0.1);
      const h = s ? C.rx : C.lx;
      const [x, y, z] = [w[h], w[h + 1], w[h + 2]];
      this.handTo(s, side * out + (s ? -0.06 : 0.06), 0.36 + 0.05 * pull, ahead * out);
      w[h] = lerp(x, w[h], this.saved);
      w[h + 1] = lerp(y, w[h + 1], this.saved);
      w[h + 2] = lerp(z, w[h + 2], this.saved);
    }
  }
  /** Who helped them up, as long as that matters. */
  private helper(mood: Mood): Mood['look'] { return mood.world ? mood.world.players[this.friend] : mood.look; }
  private friend = -1;
  private lastHold = 0;
  private sinceHold = 9;
  private crept = 0;
  private saved = 0;
  private tug = 0;
  private gain = 0;
  private lunge = 0;
  private still = 0;
  private fold = 0;
  private curl = new Spring(0, 13, 0.45);
  private smack = 0;
  private sat = 0;
  private nod = new Spring(0, 14, 0.35);
  private hop = new Spring(0, 13, 0.4);
  /** Fell on the back. */
  supine = false;

  private ghost(ahead: number, side: number, time: number): void {
    const { want: w, f } = this;
    const t = time * 1.5 + this.seed * 9;
    const go = clamp(ahead / 7, -0.5, 1);
    w[C.hy] += 0.03 + 0.05 * sin(t);
    w[C.hx] = 0.03 * sin(t * 0.6);
    w[C.hp] = 0.06 + 0.5 * go;
    w[C.hr] = -side * 0.05 + 0.05 * sin(t * 0.7);
    w[C.cp] = 0.08 + 0.05 * sin(t - 0.6);
    w[C.cw] = 0.1 * sin(t * 0.5);
    w[C.np] = 0.1 * go + 0.06 * sin(t - 1.2);
    w[C.nr] = 0.1 * sin(t * 0.7 - 0.8);
    for (const s of [0, 1]) {
      const k = s ? -1 : 1;
      const h = s ? C.rx : C.lx;
      w[h] = k * (0.27 + 0.03 * sin(t - 1 + s));
      w[h + 1] = f.waist + 0.17 + 0.05 * sin(t - 1.4 + s * 0.8) - 0.1 * max(0, go);
      w[h + 2] = 0.22 - 0.34 * max(0, go) + 0.03 * sin(t - 2);
    }
    this.tail(ahead, time);
  }

  /** The legs of a ghost hang together and follow it, also while it dances. */
  private tail(ahead: number, time: number): void {
    const { want: w, f } = this;
    const t = time * 1.5 + this.seed * 9;
    const go = clamp(ahead / 7, -0.5, 1);
    for (const s of [0, 1]) {
      const k = s ? -1 : 1;
      this.onHips(s ? C.gx : C.fx, k * 0.06 + 0.04 * sin(t - 1.8), f.ankle[1] + 0.05 + s * 0.035, -0.12 - 0.12 * go + 0.06 * sin(t - 2.2 + s * 0.5));
      w[s ? C.gp : C.fp] = 0.85 + 0.6 * max(0, go);
    }
  }

  /** Knocked over or carried: weight pulls on everything. */
  private flop(p: Player, root: THREE.Object3D, dt: number, begin: boolean, time: number): void {
    const { want: w, f, pose, rag } = this;
    const inv = Q2.copy(root.quaternion).invert();
    const down = V1.set(0, -1, 0).applyQuaternion(inv);
    const [gx, gy, gz] = [down.x, down.y, down.z];
    const drag = V1.set(-p.vx, -p.vy, -p.vz).multiplyScalar(0.07).applyQuaternion(inv);
    const [dx, dy, dz] = [clamp(drag.x, -0.9, 0.9), clamp(drag.y, -0.9, 0.9), clamp(drag.z, -0.9, 0.9)];
    w[C.hy] = f.waist - 0.06;
    // Over somebody's shoulder.
    const hung = p.heldBy >= 0 && p.status === 'down';
    // Flying, a body folds up. Lying, everything rests on the ground.
    const pace = hypot(p.vx, p.vy, p.vz);
    if (begin) {
      this.fold = this.sat = this.curl.x = this.curl.v = this.hop.x = this.hop.v = 0;
      // The blow takes the middle first. Chest and head stay behind for a moment.
      if (this.killer && !p.grounded) {
        this.curl.v = 13;
        this.nod.v += 9;
      }
      // A blow that throws people: they fold round it, the head whips, arms and legs stay behind.
      this.smack = this.killer ? 0 : step(5, 9, pace);
      const from = (p.vx * sin(p.yaw) + p.vz * cos(p.yaw)) / max(pace, 1) < 0 ? 1 : -0.7;
      this.curl.v += 15 * from * this.smack;
      this.nod.v += 13 * this.smack;
    }
    const fold = (this.fold += ((p.grounded || hung ? 0 : clamp(pace / 5, 0, 1) * (this.killer ? 0.8 : 1)) - this.fold) * ease(this.killer ? 20 : 12 + 22 * this.smack, dt));
    const lie = 1 - step(1, 3, pace);
    // Hitting something: chest and head whip on after the seat.
    const bang = clamp((this.rush - pace) - 0.6, 0, 6);
    this.rush = pace;
    this.curl.v += bang * (gz > 0 ? -0.9 : 0.9) * (this.killer ? 1.5 : 1);
    this.nod.v += bang * 1.5;
    this.hop.v = min(1.3, this.hop.v + bang * (this.killer ? 0.2 : 0.3));
    const hop = max(0, this.hop.step(0, dt));
    const nod = this.nod.step(0, dt);
    // Nothing under whoever is carried: arms and legs hang.
    const floor = hung ? p.y - 3 : Motion.ground(p.x, p.z, p.y);
    // A heavy one hardly leaves the ground: his heels drag and his knees give while the rest goes over.
    const drag2 = this.killer && !p.grounded ? 1 - step(0.2, 0.55, this.air) : 0;
    const buckle = this.killer && !p.grounded ? step(0, 0.09, this.air) * (1 - step(0.2, 0.5, this.air)) : 0;
    w[C.hz] -= 0.16 * buckle;
    w[C.hy] -= 0.1 * buckle;
    // Into the way it falls: knees up going backwards, hands out going forwards. The chest lands after the hips.
    const fwd = fold * clamp(-dz / 0.3, 0, 1);
    w[C.cp] = clamp(this.curl.step(gz * 0.2 + dz * 0.6 + 0.95 * (fold - fwd) - 0.1 * fwd, dt), -0.5, 1.05);
    // Winded: quick deep breaths.
    w[C.cp] += (this.killer ? 0.13 : 0.08) * lie * sin(time * (this.killer ? 5 : 7));
    // Then they stir: the head comes up, one knee is drawn in.
    this.still = p.limp > 0 && p.heldBy < 0 && lie > 0.5 ? this.still + dt : 0;
    const stir = step(0.12, 0.55, this.still);
    const back = gz < 0 ? 1 : 0;
    const heft = this.killer ? 2.4 : 1;
    w[C.cp] += 0.16 * heft * stir * back * (this.killer ? 0.75 + 0.45 * sin(this.still * 6 - 1.5) : 1);
    w[C.cw] = 0.12 * lie * sin(time * 1.1 + this.seed * 9);
    w[C.cr] = clamp(-gx * 0.2 - dx * 0.3, -0.4, 0.4) + 0.1 * heft * stir * sin(this.still * 5);
    w[C.np] = clamp(gz * 0.45 + dz * 0.6 + (gz > 0.3 ? -1.25 * max(lie, 1 - step(0.3, 0.9, (root.position.y - floor) / this.size)) * gz : 0) + nod * (gz > 0 ? -1 : 1), -0.95, 0.8) + (back ? 0.3 : -0.15) * stir * (0.7 + 0.3 * sin(time * 4));
    w[C.nr] = clamp(-gx * 0.45 - dx * 0.6, -0.6, 0.6) + 0.14 * stir * sin(time * 3.1);
    if (hung) {
      // The belly lies on the shoulder: hips and chest both hang down from there.
      w[C.hp] = -0.35;
      w[C.cp] = 0.95 + 0.06 * sin(time * 2.1);
      w[C.np] = 0.25;
    }
    // The seat sinks to the ground, the chest makes up for it.
    const seat = root.position.y - floor - w[C.hy] * gy * this.size;
    this.sat += (clamp(seat / this.size - 0.16, 0, 0.22) * max(lie * step(0.8, 0.5, seat), this.killer ? 0.8 * fold : 0) - this.sat) * ease(12, dt);
    w[C.hx] += gx * this.sat;
    w[C.hy] += gy * this.sat;
    w[C.hz] += gz * this.sat;
    w[C.cp] -= gz * this.sat * 1.5;
    w[C.hx] -= gx * hop;
    w[C.hy] -= gy * hop;
    w[C.hz] -= gz * hop;
    V2.set(w[C.hx], w[C.hy] + 0.12, w[C.hz]);
    const chest = turn(Q3, w[C.cp], w[C.cw], w[C.cr]);
    const arm = hypot(f.elbow[0] - f.shoulder[0], f.elbow[1] - f.shoulder[1]) * 1.9;
    for (let i = 0; i < 4; i++) {
      const s = i % 2;
      const k = s ? -1 : 1;
      const isArm = i < 2;
      const o = rag[i];
      const at = isArm ? (s ? C.rx : C.lx) : s ? C.gx : C.fx;
      if (begin) Object.assign(o, { x: pose[at], y: pose[at + 1], z: pose[at + 2], vx: 0, vy: 0, vz: 0 });
      if (begin && isArm) { o.vz += 7 * this.smack; o.vx += k * 5 * this.smack; o.vy += (s ? 3 : 5) * this.smack; }
      const [jx, jy, jz] = isArm ? [k * f.shoulder[0], f.shoulder[1], 0] : [k * f.hip[0], f.hip[1], 0];
      let [x, y, z] = isArm ? [k * 0.75 + gx * 0.7 + dx, 0.1 + gy * 0.7 + dy, 0.18 + gz * 0.7 + dz] : [k * 0.2 + gx * 0.45 + dx, -0.8 + gy * 0.45 + dy, (s ? 0.05 : 0.25) + gz * 0.45 + dz];
      // Over a shoulder the legs hang down along the chest, not out in front of the face.
      if (hung && !isArm) { y += 0.4 * max(0, gz); z += 0.7 * max(0, gz); }
      const wave = hung ? 0 : 0.42 * fold * sin(this.air * 8 + s * 2.1 + i);
      if (!isArm) { z += (s ? 1.75 : 0.85) * (fold - 0.75 * fwd) * (1 - drag2) + wave; x += 0.6 * wave; }
      else { y += 1.15 * fwd + 0.8 * wave; z += 0.55 * fwd + 0.35 * (fold - fwd) + wave; }
      const l = (isArm ? arm : this.leg * (lerp(s ? 0.9 : 0.94, s ? 0.66 : 0.78, fold * (1 - drag2)) - (s ? 0 : 0.24 * stir))) / (hypot(x, y, z) || 1);
      x = jx + x * l;
      y = jy + y * l;
      z = jz + z * l;
      // Hands go with the chest, feet do not.
      if (isArm) V1.set(x, y - f.waist - 0.06, z).applyQuaternion(chest).add(V2);
      else V1.set(x, y, z);
      const high = root.position.y - floor - (V1.x * gx + V1.y * gy + V1.z * gz) * this.size;
      const gapTo = clamp(high / this.size - (isArm ? 0.06 : 0.08), -0.5, 0.3);
      const sag = gapTo < 0 ? gapTo : max(gapTo * lie * step(0.7, 0.4, high), gapTo * (isArm ? 0 : drag2));
      V1.set(gx, gy, gz).multiplyScalar(sag);
      if (isArm) V1.applyQuaternion(Q1.copy(chest).invert());
      x += V1.x;
      y += V1.y;
      z += V1.z;
      if (!isArm && !this.killer) {
        // Nothing holds a leg up once the seat is down: it swings to the ground, as long as it was.
        const rest = lie * step(0.85, 0.55, seat / this.size) * max(0, high / this.size - 0.08 - sag);
        if (rest > 0) {
          x += gx * rest;
          y += gy * rest;
          z += gz * rest;
          // The hip has sunk with the seat.
          const [hx, hy, hz] = [jx + gx * this.sat, jy + gy * this.sat, jz + gz * this.sat];
          const fit = min(1, (this.leg * 0.92) / (hypot(x - hx, y - hy, z - hz) || 1));
          x = hx + (x - hx) * fit;
          y = hy + (y - hy) * fit;
          z = hz + (z - hz) * fit;
        }
      }
      if (isArm && !this.killer) {
        // Nor an arm: it comes down as far as its own shoulder, not through the body.
        V1.set(gx, gy, gz).applyQuaternion(Q1.copy(chest).invert());
        const over = (jx - x) * V1.x + (jy - y) * V1.y + (jz - z) * V1.z;
        const rest = lie * step(0.85, 0.55, seat / this.size) * clamp(high / this.size - 0.06 - sag, 0, max(0, over));
        if (rest > 0) {
          x += V1.x * rest;
          y += V1.y * rest;
          z += V1.z * rest + max(0, -k * V1.x) * min(1, rest * 4) * 0.2;
          const fit = min(1, arm / (hypot(x - jx, y - jy, z - jz) || 1));
          x = jx + (x - jx) * fit;
          y = jy + (y - jy) * fit;
          z = jz + (z - jz) * fit;
        }
      }
      // A killer's arms are heavy: they come after him and fall last.
      const [q, b] = isArm ? (this.killer ? [8, 0.5] : [11, 0.55]) : [12 + 10 * drag2, 0.65];
      for (let left = dt; left > 1e-5; left -= 0.01) {
        const h = min(left, 0.01);
        o.vx += ((x - o.x) * q * q - 2 * b * q * o.vx) * h;
        o.vy += ((y - o.y) * q * q - 2 * b * q * o.vy) * h;
        o.vz += ((z - o.z) * q * q - 2 * b * q * o.vz) * h;
        o.x += o.vx * h;
        o.y += o.vy * h;
        o.z += o.vz * h;
      }
      // Swinging on, it still stops at the ground.
      if (isArm) V1.set(o.x, o.y - f.waist - 0.06, o.z).applyQuaternion(chest).add(V2);
      else V1.set(o.x, o.y, o.z);
      const under = (root.position.y - floor) / this.size - (V1.x * gx + V1.y * gy + V1.z * gz) - (isArm ? 0.045 : 0.05);
      if (under < 0) {
        V1.set(gx, gy, gz);
        if (isArm) V1.applyQuaternion(Q1.copy(chest).invert());
        const into = o.vx * V1.x + o.vy * V1.y + o.vz * V1.z;
        V1.multiplyScalar(under * 0.5);
        o.x += V1.x;
        o.y += V1.y;
        o.z += V1.z;
        V1.multiplyScalar(max(0, into) / (under * 0.5));
        o.vx -= V1.x;
        o.vy -= V1.y;
        o.vz -= V1.z;
      }
      w[at] = o.x;
      w[at + 1] = o.y;
      w[at + 2] = o.z;
      if (!isArm) w[s ? C.gp : C.fp] = 0.5;
    }
  }

  // --- Looking ------------------------------------------------------------------------------------------------

  private look(p: Player, mood: Mood, root: THREE.Object3D, dt: number, time: number, loose: boolean, still: number): { w: number; p: number } {
    let w = clamp(angleBetween(p.yaw, p.aim), -1, 1) * (0.25 + 0.75 * still);
    let tip = 0;
    let quick = 9;
    const hunting = mood.act === 'search';
    // At their friends most of the time, then somewhere else.
    const met = still > 0.5 && hash(Math.floor(time * 0.4 + this.seed * 5) + p.id * 13) > 0.38;
    if (mood.look && !loose && (mood.scared > 0 || this.killer || p.hold > 0 || mood.start || (this.helped && this.upFor < 3.5) || met || still <= 0.4)) {
      const [x, z] = [mood.look.x - root.position.x, mood.look.z - root.position.z];
      const way = angleBetween(p.yaw, Math.atan2(x, z));
      const near = hypot(x, z);
      const eye = (this.killer ? 2.1 : 1.35) + root.position.y;
      const at = (mood.look.y ?? root.position.y) + (mood.scared > 0 ? 2 : p.hold > 0 ? 0.25 : this.killer ? 1.1 : 1.3);
      const down = clamp(Math.atan2(eye - at, max(near, 0.6)), -0.5, 0.6);
      if (mood.scared > 0) {
        // Running away, only a glance over the shoulder now and then.
        const peek = still > 0.5 ? 1 : step(0.68, 0.74, frac(time * 0.42 + this.seed)) * (1 - step(0.93, 1, frac(time * 0.42 + this.seed)));
        w = clamp(way, -1.25, 1.25) * peek;
        tip = down * peek;
        quick = 14;
      } else if (this.killer || p.hold > 0 || (this.helped && this.upFor < 3.5) || (mood.start && still > 0.3) || met) {
        if (mood.start) quick = 13;
        if (abs(way) < 2.2) { w = clamp(way, -1.15, 1.15); tip = down; }
      }
    } else if (!loose && (still > 0.4 || hunting)) {
      // Nothing special: eyes wander, rest, wander on.
      const slow = hunting ? 0.62 : this.killer ? 0.36 : 0.44;
      const n = time * slow + this.seed * 31 + p.id * 3.7;
      const wide = hunting ? 1.15 : 0.75;
      const h = hash(Math.floor(n) + this.seed * 77);
      w += h < 0.3 && !hunting ? 0 : (hash(Math.floor(n) * 3 + 5) * 2 - 1 > 0 ? 1 : -1) * wide * (0.45 + 0.55 * h);
      tip = (hash(Math.floor(n) * 5 + 2) - 0.4) * 0.3;
      if (hunting && this.key === 'hermit') tip += 0.1 * max(0, sin(time * 9)) * (frac(n) > 0.45 ? 1 : 0);
      quick = this.killer ? 5.5 : 8;
    }
    if (quick !== this.lookQuick) {
      this.lookQuick = quick;
      const [a, b] = [this.lookW, this.lookP];
      this.lookW = new Spring(a.x, quick, 0.85);
      this.lookP = new Spring(b.x, quick, 0.85);
      this.lookW.v = a.v;
      this.lookP.v = b.v;
    }
    if (this.glance && !loose && !mood.start && still > 0.5) w = lerp(w, sin(this.glance) * 1.3, min(1, abs(this.glance) * 1.4));
    this.glance = 0;
    GAZE.w = this.lookW.step(w, dt);
    GAZE.p = this.lookP.step(tip, dt);
    return GAZE;
  }
  private lookQuick = 9;

  // --- Hands and hitting ------------------------------------------------------------------------------------

  hand(s: number, x: number, y: number, z: number): void {
    const h = s ? C.rx : C.lx;
    this.want[h] = x;
    this.want[h + 1] = y;
    this.want[h + 2] = z;
  }

  /** The blow is drawn to whoever it will land on. On the way down it no longer looks for another. */
  private landing = false;
  /** Nobody was there any more when it came down. */
  private slipped = false;
  private takeAim(p: Player, world: Mood['world'], dt: number): void {
    const { to, size } = this;
    const claw = this.key === 'junkman';
    if (!claw || p.windup > 0 || this.strike > 0.05 || (this.mark && (this.mark.limp || hypot(this.mark.x - p.x, this.mark.z - p.z) < 0.5))) this.mark = undefined;
    // It lands now: on whoever has come before him at the last moment, and no more on whoever has just slipped behind him.
    if (claw && world && p.windup <= 0 && (this.landing || (!this.mark && this.strike < 0.02))) this.slipped = !(this.mark = struckBy(world, p, undefined, reachOf(world) + 0.5));
    this.landing = p.windup > 0;
    if ((p.windup > 0 || this.mark) && !this.casting) {
      const q = this.mark ?? (world ? struckBy(world, p, undefined, reachOf(world) + 0.5) : undefined);
      if (claw && p.windup > 0) this.mark = q;
      let [turned, lean] = [0, 0];
      if (q) {
        // The rules say whether it lands, and it comes down where they are seen.
        const off = beside.get(q) ?? HERE;
        const [x, z] = [q.x + off.x - p.x, q.z + off.z - p.z];
        const d = hypot(x, z);
        // He throws his whole body round after them.
        const far = claw ? 2.2 : 1.2;
        const way = Math.atan2(x, z);
        // Not quite round to those almost behind him: a step more and he does not hit them.
        turned = clamp(claw ? angleBetween(p.yaw, p.aim) + round(angleBetween(p.aim, way)) : angleBetween(p.yaw, way), -far, far);
        // Too far off: he only looks their way, or he would touch them and not hit.
        if (world && hypot(q.x - p.x, q.z - p.z) < reachOf(world) + (!claw ? 0 : p.windup <= 0 && to.lean > 0.3 ? 0.4 : 0.1)) lean = this.key === 'fisherman' ? clamp(d - 1.75, 0, 0.85) : claw ? clamp(d - 1.75, 0, 1.2) * (1 - 0.3 * clamp((d - 2.85) / 0.15, 0, 1)) : clamp(d - 2.4, 0, 0.5) - clamp(1.35 - d, 0, 0.4);
      }
      if (!to.on) [to.turn, to.lean] = [turned, lean / size];
      const k = 1 - exp((claw ? -45 : -20) * dt);
      to.turn += (turned - to.turn) * k;
      to.lean += (lean / size - to.lean) * k;
    }
    // They got away from it: the claw does not follow.
    else if (this.slipped && this.strike < 0.2 && !this.casting) to.turn *= exp(-45 * dt);
    to.on = p.windup > 0;
  }

  /** Seconds since the Junkman burst out of a part. */
  sprung = 9;

  /** What the arms do on top of standing, walking or jumping. Returns its name, so a change can be blended. */
  private work(p: Player, mood: Mood, time: number, first: boolean, snared: boolean, flying: boolean, dt: number): string {
    const { want: w, f, run, going, fear, key } = this;
    const n = f.neck;
    const a = this.cyc * TAU;
    const lead = cos(a) * going;
    const beatUp = sin(2 * a) * going;
    if (this.sprung < 0.34) springs(w, n, this.sprung += dt);
    if (this.killer) {
      const thrown = this.throwing;
      const t = this.swingTime(p);
      // The heaviest one takes his time to come back up.
      const rest = thrown ? 0.6 : this.key === 'fisherman' ? 0.95 : 1.1;
      if (t < rest) {
        const list = thrown ? SWINGS.cast : SWINGS[key];
        const end = list[list.length - 1][0];
        const k = 1 - step(rest > 0.6 ? 0.55 : end, rest, t);
        if (k > 0) {
          for (let i = 0; i < BEAT.length; i++) {
            const c = BEAT[i];
            const to = beat(list, clamp(t, list[0][0], end), i + 1) + (c === C.ry ? n : c === C.hy ? w[C.hy] : 0);
            // Hips first, then the chest, the arm last.
            w[c] = lerp(w[c], to, rest > 0.6 ? 1 - step(i < 4 ? end : i < 7 ? 0.48 : 0.55, i < 4 ? min(0.8, rest - 0.15) : i < 7 ? min(0.9, rest - 0.07) : rest, t) : k);
          }
          if (!thrown) {
            const { turn: away, lean } = this.to;
            const come = step(-0.16, 0.01, t) * (1 - step(0.2, 0.5, t));
            // Hips and chest share the turn. The step in is hips, back and arm.
            // Beyond what a back can do the hips do it alone.
            const back = clamp(away * 0.5, -0.6, 0.6);
            w[C.hw] += (away - back) * come;
            w[C.cw] += back * come;
            w[C.hx] += sin(away) * 0.6 * lean * come;
            w[C.hz] += cos(away) * 0.6 * lean * come;
            w[C.hp] += max(0, lean) * 0.25 * come;
            w[C.rz] += lean * 0.4 * come;
          }
          // The fisherman looks over the shoulder with the rope on it, not into it.
          w[C.np] += (key === 'fisherman' && !thrown ? lerp(0.12, -0.24, step(-0.02, 0.12, t)) : 0.12) * k;
          // Right before him, he makes room for his own arms.
          if (this.struck < 8 && p.windup <= 0) w[C.hz] -= clamp((this.key === 'fisherman' ? 1.15 : 1.35) - this.struck, 0, 0.24) * (1 - step(0.1, 0.4, this.strike));
          if (!this.clown) {
            // The empty hand takes aim, then is thrown back.
            const hit = step(-0.05, 0.14, t);
            const sag = step(0.14, 0.42, t);
            const reach = step(-0.3, -0.12, t) * (1 - hit);
            // The Junkman's lamp hangs there: his glove goes out to the side.
            if (key === 'junkman') this.hand(0, lerp(w[C.lx], 0.62, k * reach), lerp(w[C.ly], n - 0.25, k * reach), lerp(w[C.lz], lerp(0.2, -0.3, hit) + 0.2 * sag, k));
            else this.hand(0, lerp(w[C.lx], lerp(lerp(0.4, 0.52, hit) - 0.08 * sag, 0.22, reach), k), lerp(w[C.ly], n + lerp(lerp(-0.56, -0.64, hit) - 0.08 * sag, -0.26, reach), k), lerp(w[C.lz], lerp(lerp(0.2, -0.12, hit) + 0.14 * sag, 0.42, reach), k));
          }
          return thrown ? 'cast' : 'swing';
        }
      }
      if (this.floored) return kneel(this, f.waist, p, n, time, this.clown);
      if (p.stun > 0.3 || (this.arms === 'stun' && p.stun > 0.05)) {
        // Sees stars.
        const c = time * 3.1;
        const up = step(0.05, 0.5, p.stun);
        w[C.hx] += 0.1 * sin(c) * up;
        w[C.hz] += 0.07 * cos(c) * up;
        w[C.hy] -= (0.07 + 0.03 * sin(c * 2)) * up;
        w[C.hp] += (0.12 + 0.13 * cos(c)) * up;
        w[C.hr] += 0.13 * sin(c) * up;
        w[C.cp] += (0.2 + 0.1 * cos(c - 0.5)) * up;
        w[C.cr] += 0.12 * sin(c - 0.5) * up;
        w[C.np] += (0.22 + 0.24 * cos(c - 1)) * up;
        w[C.nr] += 0.4 * sin(c - 1) * up;
        w[C.nw] *= 1 - up;
        // The hand holds the side of the head and leaves the face free.
        if (key === 'junkman') this.hand(0, lerp(w[C.lx], 0.3, up), lerp(w[C.ly], n - 0.12, up), lerp(w[C.lz], 0.5, up));
        else this.hand(0, lerp(w[C.lx], 0.4, up), lerp(w[C.ly], n + 0.16, up), lerp(w[C.lz], 0.1, up) + 0.16 * sin(up * PI));
        w[C.el] = 1.3;
        if (this.clown) this.hand(1, -0.34, n - 0.52, 0.38);
        w[C.ry] -= 0.04;
        w[C.wp] = 0.8;
        w[C.ww] = this.clown ? -1.35 : -0.2;
        return 'stun';
      }
    }
    if (!this.killer && p.stun > 0.17) return dazed(this, f.waist, p, n, time);
    if (snared) {
      const tug = max(0, sin(time * 6.5));
      w[C.hp] += 0.35;
      w[C.cp] += 0.35 - 0.2 * tug;
      w[C.hy] -= 0.1 - 0.05 * tug;
      this.handTo(0, 0.12, 0.22 + 0.13 * tug, 0.16);
      this.handTo(1, -0.02, 0.24 + 0.13 * tug, 0.17);
      return 'snared';
    }
    if (this.punch < 0.62 && !this.killer) {
      const s = this.fist;
      const k = s ? -1 : 1;
      const t = this.punch;
      // Out in four frames, held for two, then back to the chin.
      const out = t < 0.075 ? step(-0.03, 0.075, t) : 1 - step(0.11, 0.34, t);
      // The arm is back first, the chest after it.
      const body = t < 0.075 ? out : 1 - step(0.17, 0.5, t);
      const guard = 1 - step(0.42, 0.62, t);
      const hookArm = this.fist === 0 && p.lantern ? 1 : 0;
      w[C.hw] += -k * 0.36 * out * guard;
      w[C.cw] += -k * (0.62 * body - 0.16 * (1 - body)) * guard;
      w[C.hp] += 0.2 * out;
      w[C.cp] += (0.1 + 0.06 * body) * guard;
      const go = this.lunge * (t < 0.075 ? out : 1 - step(0.16, 0.5, t));
      w[C.hz] += 0.12 * out + 0.62 * go;
      w[C.hp] += 0.26 * go;
      w[C.hy] -= 0.035 * guard + 0.05 * go;
      w[C.np] -= 0.06 * out;
      const h = s ? C.rx : C.lx;
      const [x, y, z] = [k * lerp(0.17, 0.03, out) + k * 0.12 * hookArm * sin(out * PI), n - 0.13 + (0.1 + 0.3 * go) * out, lerp(0.2, 0.62 + 0.3 * go, out)];
      w[h] = lerp(w[h], x, guard);
      w[h + 1] = lerp(w[h + 1], y, guard);
      w[h + 2] = lerp(w[h + 2], z, guard);
      w[s ? C.er : C.el] = lerp(0.7, 0.45 + 0.5 * out, guard);
      const o = s ? C.lx : C.rx;
      if (!(o === C.rx && p.lantern)) {
        w[o] = lerp(w[o], -k * 0.15, guard);
        w[o + 1] = lerp(w[o + 1], n - 0.15, guard);
        w[o + 2] = lerp(w[o + 2], 0.2 - 0.05 * out, guard);
      } else this.lamp(p, lead, beatUp);
      return 'punch';
    }
    if (p.grip >= PERSON) {
      // Someone over the shoulder, or someone struggling at arm's length.
      if (mood.lifting) {
        // The left arm lies over their legs, the shoulder pushes up under them, the other arm balances.
        this.hand(0, 0.2, n - 0.12 + beatUp * 0.012, 0.3);
        w[C.el] = 1.1;
        w[C.hr] -= 0.05;
        w[C.cr] -= 0.09;
        w[C.hp] += 0.08;
        w[C.cp] += 0.05;
        w[C.hy] -= 0.03;
        w[C.nr] += 0.1;
        return 'shoulder';
      }
    }
    if (p.grip >= 0) {
      const strain = sin(time * 5 + p.id) * 0.008;
      const { lifts } = this;
      w[C.hy] -= 0.03;
      if (lifts.on && p.grip < PERSON) {
        // Leaning back from the weight, the hands wherever the thing is.
        w[C.hp] -= 0.1 + 0.08 * run;
        w[C.cp] -= 0.02 + 0.1 * run;
        for (const s of [0, 1]) this.handTo(s, lifts.to[s].x, lifts.to[s].y, lifts.to[s].z);
      } else {
        w[C.hp] += -0.07 + 0.2 * run;
        w[C.cp] += 0.06;
        for (const s of [0, 1]) this.hand(s, (s ? -1 : 1) * (0.27 + strain), n - 0.2 + beatUp * 0.012, 0.5);
      }
      w[C.el] = w[C.er] = lifts.on && p.grip < PERSON ? 0.5 : 0.9;
      return 'grip';
    }
    if (p.carry >= 0 && this.gun && !this.killer) return gunArms(this, p, n, run, time, beatUp * 0.014 + this.breath(time) * 0.004);
    if (p.carry >= 0) {
      const talk = mood.act === 'talk' ? 1 : 0;
      const nod = talk * max(0, sin(time * 3.1)) * 0.12;
      for (const s of [0, 1]) this.hand(s, (s ? -1 : 1) * (this.girth + 0.015) + lead * 0.015, n - 0.29 - this.holds.low + 0.09 * talk + beatUp * 0.03 + this.breath(time) * 0.006, 0.345 + this.holds.ahead + (s ? -1 : 1) * this.holds.turn + 0.02 * talk);
      if (this.holds.reach) this.handTo(1, this.holds.right.x, this.holds.right.y, this.holds.right.z);
      // Down to it with the knees, then up with it.
      this.labour.jerk(this);
      const stoop = this.labour.loose < 1 || this.labour.lifts ? 0 : step(0, 0.13, this.got) * (1 - step(0.16, 0.55, this.got)) * (flying ? 0 : 1 - 0.6 * run);
      if (stoop > 0) {
        w[C.hy] -= 0.17 * stoop;
        w[C.hz] -= 0.07 * stoop;
        w[C.hp] += 0.42 * stoop;
        w[C.cp] += 0.3 * stoop;
        w[C.np] -= 0.1 * stoop;
        for (const h of [C.ly, C.ry]) w[h] = lerp(w[h], n - 0.62, stoop);
        for (const h of [C.lz, C.rz]) w[h] += 0.32 * stoop;
      }
      w[C.hp] -= 0.09 + 0.03 * run;
      w[C.cp] += 0.05 + talk * 0.08;
      w[C.cw] *= 0.45;
      w[C.hy] -= 0.02;
      w[C.np] += talk * 0.3 + nod;
      w[C.nr] += talk * 0.13 * sin(time * 1.1);
      // Elbows down at the sides, not out like wings.
      w[C.el] = w[C.er] = 0.4;
      return 'carry';
    }
    if (p.using && this.toss > 0.3 && toyArm(this, p, n, time, beatUp)) return 'toy';
    if (this.toss < 0.55) {
      const food = this.overarm;
      const t = this.toss;
      {
        const k = 1 - step(0.26, 0.55, t);
        const go = step(-0.03, 0.06, t);
        const down = step(0.07, 0.26, t);
        // Up on the toes as it leaves, then down after it.
        w[C.hz] += 0.13 * go * k;
        w[C.hy] += (0.025 * go * (1 - down) - 0.07 * down) * k;
        w[C.hp] += (0.16 + 0.14 * down) * go * k;
        w[C.cp] += (0.12 * go + 0.05 * down) * k;
        w[C.np] -= 0.22 * down * k;
        if (food) {
          const s = p.lantern && !this.killer ? 0 : 1;
          const g = s ? -1 : 1;
          w[C.cw] += -g * lerp(0.1, 0.75, down) * k;
          w[C.hw] += -g * 0.22 * down * k;
          const h = s ? C.rx : C.lx;
          w[h] = lerp(w[h], g * lerp(0.16, -0.06, down), k);
          w[h + 1] = lerp(w[h + 1], n + lerp(0.12, -0.36, down), k);
          w[h + 2] = lerp(w[h + 2], lerp(0.42, 0.4, down), k);
          if (s === 0) this.lamp(p, lead, beatUp);
        } else {
          for (const s of [0, 1]) {
            const h = s ? C.rx : C.lx;
            w[h] = lerp(w[h], (s ? -1 : 1) * lerp(0.17, 0.24, down), k);
            w[h + 1] = lerp(w[h + 1], n + lerp(-0.02, -0.34, down), k);
            w[h + 2] = lerp(w[h + 2], lerp(0.6, 0.42, down), k);
          }
        }
        return 'throw';
      }
    }
    if (p.heldBy >= 0) {
      const wild = sin(time * 11 + p.id);
      w[C.hp] -= 0.16;
      w[C.cr] += 0.14 * wild;
      w[C.cw] += 0.2 * sin(time * 7);
      w[C.nr] -= 0.1 * wild;
      for (const s of [0, 1]) this.hand(s, (s ? -1 : 1) * (0.34 + 0.04 * wild), n - 0.12 + 0.13 * sin(time * 11 + s * 2.4), 0.22 + 0.1 * sin(time * 9 + s * 3));
      return 'held';
    }
    const stood = this.upFor - RISE;
    const by = this.helper(mood);
    if (this.helped && stood < 0.8 && by && !this.killer && going < 0.4 && p.carry < 0) {
      // On their feet, they hold on a moment longer, until they are steady.
      const off = beside.get(by) ?? HERE;
      const [ax, az] = [(by.x + off.x - this.atX) / this.size, (by.z + off.z - this.atZ) / this.size];
      const [s0, c0] = [sin(p.yaw), cos(p.yaw)];
      const near = hypot(ax, az);
      if (near < 1.7 && near > 0.2) {
        const side = ax * c0 - az * s0;
        const s = side > 0 ? 0 : 1;
        const out = min(0.54, near * 0.6) / near;
        const k = 1 - step(0.2, 0.7, stood);
        const h = s ? C.rx : C.lx;
        const [x, y, z] = [w[h], w[h + 1], w[h + 2]];
        this.handTo(s, side * out, 0.62, (ax * s0 + az * c0) * out);
        w[h] = lerp(x, w[h], k);
        w[h + 1] = lerp(y, w[h + 1], k);
        w[h + 2] = lerp(z, w[h + 2], k);
        w[C.hp] += 0.2 * k;
        w[C.np] -= 0.15 * k;
        w[C.hr] += 0.05 * sin(stood * 9) * k;
      }
    }
    const whom = mood.world ? mood.tend : mood.look;
    if (p.hold > 0 && whom) {
      this.aid = AID;
      this.aidX = whom.x;
      this.aidZ = whom.z;
      this.patient = mood.tend?.id ?? -1;
    } else {
      this.aid = max(0, this.aid - dt);
      // Let go too early, or busy with something else by now: there is nobody to pull up.
      const q = mood.world?.players[this.patient];
      if (p.hold > 0 || (mood.world && (!q || q.status !== 'up' || q.limp > 0))) this.aid = 0;
    }
    if (this.aid > 0 && !this.killer && going < 0.4 && (p.hold > 0 || this.aid < AID)) {
      const [ax, az] = [(this.aidX - this.atX) / this.size, (this.aidZ - this.atZ) / this.size];
      const [s0, c0] = [sin(p.yaw), cos(p.yaw)];
      const far = hypot(ax, az) || 1;
      const reach = min(0.52, far) / far;
      const [ahead, side] = [clamp((ax * s0 + az * c0) * reach, 0.18, 0.55), clamp((ax * c0 - az * s0) * reach, -0.3, 0.3)];
      // Kneeling, both hands work on them. Then a pull, until they are up. Arms are short: the further away the friend, the more the
      // helper leans over, a head's width to the side.
      const lack = clamp(far * 0.5 - 0.3, 0, 0.3);
      const haul = p.hold > 0 ? 0 : step(0, 0.4, AID - this.aid) * step(0, 0.2, this.aid);
      // Up together with them, not before.
      const down = p.hold > 0 ? 1 : 1 - step(0.25, 1.1, AID - this.aid);
      this.tug += (heave(p.hold) - this.tug) * ease(18, dt);
      const pull = (this.tug * 1.3 - 0.5) * down;
      w[C.hy] -= 0.23 * down + 0.05 * haul * (1 - step(0.7, 1.2, AID - this.aid));
      w[C.hp] += (0.02 + 1.1 * lack - 0.1 * pull) * down + (0.16 + 0.6 * lack - 0.28 * step(0.2, 0.5, AID - this.aid) * step(0, 0.35, this.aid)) * haul;
      w[C.cp] += (0.04 - 0.16 * pull) * down;
      w[C.np] += (0.1 - 1.2 * lack) * down - 2.4 * lack * haul;
      w[C.cw] += 0.12 * sin(time * 2.2) * down;
      w[C.hx] -= (0.08 + 0.6 * lack) * down + (0.05 + 0.9 * lack) * haul;
      w[C.hr] += 0.05 * this.tug * down;
      w[C.hz] -= (0.25 - 0.5 * lack + 0.05 * pull) * down + (0.15 - 0.9 * lack) * haul;
      // One hand holds on. The other lets go as soon as they are off the ground.
      const grip = side > 0 ? 0 : 1;
      const free = p.hold > 0 ? 0 : step(0.8, 1.2, AID - this.aid);
      for (const s of [0, 1]) {
        const k = max(down, haul) * (s === grip ? 1 : 1 - free);
        const h = s ? C.rx : C.lx;
        const [x, y, z] = [w[h], w[h + 1], w[h + 2]];
        this.handTo(s, side + (s ? -0.1 : 0.1) * (s === grip ? 1 - 0.7 * haul : 1), lerp(0.36, 0.6, p.hold > 0 ? 0 : step(0.1, 0.85, AID - this.aid)) + 0.05 * pull, lerp(ahead - 0.05 * pull, ahead * min(1, (far * 0.41) / (reach * far)), haul));
        w[h] = lerp(x, w[h], k);
        w[h + 1] = lerp(y, w[h + 1], k);
        w[h + 2] = lerp(z, w[h + 2], k);
      }
      return 'aid';
    }
    if (this.labour.now && this.labour.now.is !== 'friend') return this.labour.pose(this, p, this.under, this.killer, going, time, dt);
    if (this.tends) {
      // One hand up at the cord, the other on the rim.
      const high = this.tends > 0.5;
      const pull = sin(time * (high ? 3.1 : 9));
      w[C.hp] += high ? -0.05 : 0.08;
      w[C.cp] += high ? -0.1 - 0.03 * pull : 0.12;
      // At the radio one hand cranks and the other holds the set.
      if (high) this.handTo(0, 0.16, 1.62 + 0.04 * pull, 0.3);
      else this.handTo(0, 0.2, 0.74 + 0.09 * pull, 0.42 + 0.08 * cos(time * 9));
      this.handTo(1, -0.2, high ? 0.6 : 0.78, 0.42);
      return 'help';
    }
    if (p.hold > 0) {
      // On one knee, both hands busy.
      const pull = sin(time * 5.2);
      w[C.hy] -= 0.17;
      w[C.hp] += 0.3 - 0.07 * pull;
      w[C.cp] += 0.3 - 0.08 * pull;
      w[C.hz] += 0.04 - 0.02 * pull;
      this.handTo(0, 0.13, 0.44 + 0.055 * pull, 0.5 - 0.03 * pull);
      this.handTo(1, -0.13, 0.42 + 0.055 * sin(time * 5.2 - 0.5), 0.47 - 0.03 * pull);
      return 'help';
    }
    if (mood.act === 'win' && !this.killer) {
      const beatIt = time * 7.5 + p.id;
      const hop = abs(sin(beatIt / 2 + 0.4));
      w[C.hy] += -0.1 + 0.1 * hop;
      w[C.cp] += -0.12;
      w[C.np] -= 0.22;
      w[C.cr] += 0.08 * sin(beatIt / 2);
      w[C.nr] += 0.1 * sin(beatIt / 2);
      for (const s of [0, 1]) this.hand(s, (s ? -1 : 1) * 0.31, n + 0.3 + 0.13 * sin(beatIt + s * 0.6), 0.08);
      w[C.el] = w[C.er] = 1.2;
      // Whoever has a lantern cheers with the other hand.
      this.lamp(p, 0, hop, 0.1);
      return 'win';
    }
    if (mood.act === 'lose' && !this.killer) {
      w[C.hy] -= 0.05;
      w[C.hp] += 0.08;
      w[C.cp] += 0.42 + 0.02 * this.breath(time);
      w[C.np] += 0.62;
      w[C.nw] = 0.24 * sin(time * 1.9 + p.id) * step(0.1, 0.5, sin(time * 0.6 + p.id) * 0.5 + 0.5);
      for (const s of [0, 1]) this.hand(s, (s ? -1 : 1) * 0.23, f.hand[1] + 0.0, 0.2);
      this.lamp(p, 0, 0, -0.12);
      return 'lose';
    }
    if (this.killer && mood.act === 'win') {
      if (this.clown) {
        // Takes a bow, arms wide.
        this.won = this.arms === 'win' ? this.won + dt : 0;
        const turn = frac(this.won * 0.33);
        const bow = step(0.16, 0.44, turn) * (1 - step(0.7, 0.96, turn));
        w[C.hp] += 0.62 * bow;
        w[C.cp] += 0.4 * bow - 0.1;
        w[C.hz] -= 0.1 * bow;
        w[C.np] += 0.7 * bow - 0.12;
        this.hand(0, 0.62, n - 0.22 + 0.12 * bow, 0.05);
        // The hammer goes round in front of him, not through him.
        const out = step(0.1, 0.42, this.won);
        this.hand(1, lerp(-0.4, -0.64, out), n - 0.2, lerp(0.46, 0.16, step(0.3, 0.6, this.won)));
        w[C.wp] = -1.1 + 0.5 * bow;
        w[C.ww] = lerp(-1.45, 0, out);
      } else if (key === 'hermit') {
        // Down for it, then the weight goes up, and up again; between two of them he heaves for breath and looks round.
        this.won = this.arms === 'win' ? this.won + dt : 0;
        const t = this.won;
        const got = step(0.22, 0.75, t);
        const f = frac(max(0, t - 0.3) / 2.6);
        const high = got * step(0, 0.17, f) * (1 - step(0.36, 0.66, f));
        const load = step(0, 0.2, t) * (1 - got) + got * step(0.8, 0.95, f) * (1 - step(0.97, 1, f)) * 0.6;
        const heave = sin(t * 5.2) * (1 - high);
        const shake = sin(t * 23) * 0.012 * high;
        w[C.hy] -= 0.05 + 0.1 * load - 0.03 * high;
        w[C.hp] += 0.16 * load - 0.06 * high;
        w[C.cp] += 0.22 * load - 0.42 * high + 0.07 * heave;
        w[C.np] += 0.1 * load - 0.35 * high - 0.05 * heave;
        w[C.nw] += 0.55 * sin(t * 1.3) * (1 - high);
        this.hand(0, 0.5, n - lerp(0.62, 0.42, high) + 0.02 * heave, 0.2 + 0.06 * high);
        this.hand(1, -0.58, n + lerp(-0.34, 0.3, high) - 0.14 * load + shake + 0.02 * heave, lerp(0.3, 0.16, high));
        w[C.wp] = lerp(-0.7, -1.1, high);
        w[C.ww] = lerp(0.35, 0.75, high);
      } else {
        const laugh = abs(sin(time * 5.4)) * step(0.2, 0.5, sin(time * 0.8) * 0.5 + 0.5);
        w[C.cp] += -0.2 + 0.09 * laugh;
        w[C.np] += -0.3 + 0.08 * laugh;
        w[C.hy] -= 0.02 * laugh;
        this.hand(1, -0.48, n + 0.36, 0.14);
        w[C.wp] = -1.25;
        w[C.ww] = 0.4;
      }
      return 'win';
    }
    if (this.killer && mood.act === 'lose') {
      const rage = sin(time * 19) * 0.012;
      w[C.hy] -= 0.05;
      w[C.cp] += 0.24;
      w[C.np] += 0.35 - 0.85 * step(0.55, 0.7, frac(time * 0.3));
      w[C.hx] += rage;
      this.hand(0, 0.44, n - 0.6, 0.24 + rage);
      if (!this.clown) this.hand(1, -0.44, n - 0.58, 0.24 - rage);
      return 'lose';
    }
    if (this.killer) return '';
    const calm = fear < 0.35;
    if (!calm || (this.arms === 'scared' && fear > 0.2)) {
      // Hardly more than breath: from behind, a body that rattles looks like a fault.
      const shake = sin(time * 11 + p.id) * 0.003;
      const near = (1 - going * 0.75) * step(0.15, 0.6, fear);
      const h = C.lx;
      w[h] = lerp(w[h], 0.07, near);
      w[h + 1] = lerp(w[h + 1], n - 0.11 + shake, near);
      w[h + 2] = lerp(w[h + 2], 0.23, near);
      // The weapon goes up: knees give, head between the shoulders, an arm over it.
      this.cower += ((mood.duck ? 1 : 0) - this.cower) * ease(mood.duck ? 16 : 6, dt);
      const low = this.cower;
      if (low > 0.01) {
        w[C.hy] -= 0.15 * low;
        w[C.hz] -= 0.09 * low;
        w[C.hp] += 0.1 * low;
        w[C.cp] += 0.32 * low;
        w[C.cw] -= 0.3 * low;
        w[C.np] += 0.3 * low;
        w[C.lx] = lerp(w[C.lx], 0.02, low);
        w[C.ly] = lerp(w[C.ly], n + 0.24, low);
        w[C.lz] = lerp(w[C.lz], 0.24, low);
        w[C.el] = lerp(w[C.el], 1.3, low);
      }
      if (p.lantern) this.lamp(p, lead, beatUp, 0.06 * near + shake);
      else {
        w[C.rx] = lerp(w[C.rx], -0.09, near);
        w[C.ry] = lerp(w[C.ry], n - 0.17 + shake, near);
        w[C.rz] = lerp(w[C.rz], 0.25, near);
      }
      return 'scared';
    }
    if (mood.act === 'talk') {
      const say = sin(time * 3.4);
      w[C.hp] += 0.12;
      w[C.np] += 0.1 * max(0, sin(time * 2.6));
      this.hand(0, 0.24 + 0.05 * say, n - 0.3 + 0.06 * sin(time * 3.4 + 1), 0.34);
      if (p.lantern) this.lamp(p, lead, beatUp);
      return 'talk';
    }
    const lift = first || flying || mood.posed ? 0 : this.habit(p, time, dt);
    if (p.lantern && !first) {
      this.lamp(p, lead, beatUp, lift);
      // Waiting, the arm gets tired and sinks, and sways a little.
      const slack = clamp(1 - abs(lift) * 9, 0, 1) * step(0.8, 1.6, this.eased);
      w[C.ry] -= 0.1 * slack;
      w[C.rz] -= (0.09 - 0.02 * sin(time * 0.9 + p.id)) * slack;
      w[C.rx] += 0.015 * sin(time * 1.3 + p.id * 2) * slack;
      w[C.er] = lerp(w[C.er], 0.6, slack);
      return flying ? 'lampAir' : 'lamp';
    }
    return '';
  }

  /** The whole body starts at something. Read from ten metres off in the dark, so all of it is large, and the lantern goes along. */
  private start(p: Player, busy: string, own: boolean): string {
    const { want: w, f, startle, going } = this;
    const what = startle.now;
    if (!what) return busy;
    const { t, much } = startle;
    const n = f.neck;
    const stays = (from: number, to: number) => (startle.hold ? 1 : 1 - step(from, to, t));
    const still = 1 - 0.7 * going;
    const arms = p.carry < 0 && busy !== 'punch' && busy !== 'throw';
    const put = (s: number, k: number, out: number, up: number, ahead: number, elbow: number) => {
      if (!arms) return;
      // Your own only half as high, and the lantern stays down beside you.
      if (own && s && p.lantern) [out, up, ahead, elbow] = [0.42, n - 0.55, 0.1, 0.5];
      else if (own) up -= 0.4;
      const h = s ? C.rx : C.lx;
      w[h] = lerp(w[h], (s ? -1 : 1) * out, k);
      w[h + 1] = lerp(w[h + 1], up, k);
      w[h + 2] = lerp(w[h + 2], ahead, k);
      w[s ? C.er : C.el] = lerp(w[s ? C.er : C.el], elbow, k);
    };
    if (what === 'jump') {
      // Off the ground with everything in the air, and then down small.
      const up = step(0, 0.09, t) * (1 - step(0.34, 0.6, t)) * much;
      const down = step(0.3, 0.42, t) * (1 - step(0.7, 0.95, t)) * much;
      this.leap = 0.2 * sin(PI * clamp((t - 0.03) / 0.3, 0, 1)) * still * much;
      w[C.hz] -= 0.1 * (up + down) * still;
      w[C.hy] -= (0.07 * up + 0.15 * down) * still;
      w[C.hp] += (0.16 * down - 0.14 * up) * still;
      w[C.cp] += 0.3 * down - 0.34 * up;
      w[C.np] += 0.16 * down - 0.2 * up;
      w[C.fw] += 0.25 * up;
      w[C.gw] -= 0.25 * up;
      put(0, up, 0.6, n + 0.3, 0.16, 1.3);
      // In the show he comes from that side, and the hand would hide his eyes.
      if (this.acting.left) put(1, up, 0.4, n - 0.16, 0.26, 1.6);
      else put(1, up, 0.6, n + 0.26, 0.2, 1.3);
    } else if (what === 'no') {
      // Both hands to the head, and the lantern beside it lights the face.
      const k = step(0, 0.2, t) * stays(1.35, 1.7) * much;
      const shake = sin(t * 9) * step(0.35, 0.6, t);
      w[C.hy] -= 0.1 * k * still;
      w[C.hz] -= 0.05 * k * still;
      w[C.cp] += (0.16 - 0.3 * (1 - step(0.1, 0.45, t))) * k;
      w[C.np] += 0.06 * k;
      w[C.nw] += 0.24 * shake * k;
      for (const s of [0, 1]) put(s, k, s && p.lantern ? 0.2 : 0.15, n + 0.2, 0.09, 2);
    } else if (what === 'cheer') {
      // Two jumps, a fist and the light up each time.
      const k = step(0, 0.12, t) * stays(1.25, 1.6) * much;
      const beat = max(0, sin((t - 0.06) * PI * 1.75));
      const pump = step(0.05, 0.8, beat);
      this.leap = 0.13 * beat * stays(1.15, 1.2) * still * k;
      w[C.hy] -= 0.09 * (1 - beat) * k * still;
      w[C.cp] -= 0.16 * pump * k;
      w[C.np] -= 0.22 * pump * k;
      put(0, k, 0.3, n + lerp(0.08, 0.5, pump), 0.1, 1);
      put(1, k, 0.42, n + lerp(-0.05, 0.52, pump), 0.14, 1);
    } else if (what === 'rub') {
      // Both hands on what the boar found, bent forward, and the head goes round.
      const k = step(0, 0.3, t) * much;
      w[C.cp] += 0.34 * k;
      w[C.np] -= 0.2 * k;
      w[C.nr] += 0.2 * sin(t * 2.6) * k;
      w[C.hz] += 0.05 * k;
      for (const s of [0, 1]) put(s, k, 0.19 + 0.03 * sin(t * 8 + s * 3), f.waist - 0.04 + 0.05 * sin(t * 8 + s * 3), -0.2, 1.5);
    } else if (what === 'stiff') {
      // Straight as a post, and only the knees give him away.
      const k = step(0, 0.15, t) * much;
      w[C.cp] -= 0.07 * k;
      w[C.hx] += 0.006 * sin(t * 41) * k;
      w[C.nr] += 0.012 * sin(t * 37) * k;
      for (const s of [0, 1]) put(s, k, f.shoulder[0] + 0.05, f.waist - 0.12, 0.02, 0.1);
    } else if (what === 'hang') {
      // Somebody has him by the wrist, and pulls.
      const k = step(0, 0.25, t) * much;
      const tug = max(0, sin(t * 3.4));
      w[C.cr] -= (0.16 + 0.05 * tug) * k;
      w[C.nr] += 0.2 * k;
      w[C.hx] -= 0.04 * k;
      put(0, k, 0.36, n + 0.52 + 0.05 * tug, 0.06, 0.1);
      put(1, k, 0.3, f.waist - 0.16, 0.1, 0.2);
    } else if (what === 'sorry') {
      const k = step(0, 0.25, t) * much;
      w[C.nr] += 0.16 * k;
      w[C.cp] += 0.06 * k;
      put(1, k, 0.16, n + 0.12 + 0.015 * sin(t * 9), -0.12, 2);
      put(0, k, 0.42, n - 0.36, 0.3, 0.6);
      if (arms) this.acting.palm(0, k);
    } else if (what === 'dust') {
      // Hands flat against each other before the chest, up and down past each other, and that was that.
      const k = step(0, 0.25, t) * (1 - step(2.1, 2.6, t)) * much;
      const rub = sin(t * 13) * (1 - step(1.7, 2, t));
      const open = step(1.7, 1.95, t);
      w[C.cp] += 0.05 * k;
      w[C.np] += 0.1 * k * (1 - open);
      for (const s of [0, 1]) {
        put(s, k, 0.055 + 0.2 * open, n - 0.2 + (s ? -0.07 : 0.07) * rub, 0.46, 1.1);
        if (arms) this.acting.edge(s, k);
      }
    } else if (what === 'up') {
      const k = step(0, 0.16, t) * much;
      w[C.cp] -= 0.08 * k;
      for (const s of [0, 1]) { put(s, k, 0.46, n + 0.2 + 0.012 * sin(t * 23 + s), 0.12, 0.9); if (arms) this.acting.show(s, k); }
    } else {
      // The light swings round to the boat at arm's length and stays there, the other hand asks: who did that?
      const k = step(0, 0.18, t) * stays(1.55, 1.9) * much;
      const swing = step(0.12, 0.6, t);
      const shrug = 0.5 + 0.5 * sin(t * 7.5);
      const side = startle.hold ? 0 : angleBetween(p.yaw, Math.atan2(BOAT.x - p.x, BOAT.z - p.z));
      const way = lerp(side > 0 ? -1.3 : 0.4, clamp(side, -1.9, 1.1), swing);
      w[C.nw] = lerp(w[C.nw], clamp(side, -0.9, 0.9) * swing + 0.3 * sin(t * 6) * step(0.8, 1, t), k);
      w[C.cw] += 0.5 * clamp(side, -1, 1) * swing * k;
      w[C.hp] += 0.1 * k * still;
      put(0, k, 0.66, n - 0.34 + 0.1 * shrug, 0.24, 0.5);
      if (p.lantern) put(1, k, -0.68 * sin(way), n + 0.12, 0.68 * Math.cos(way), 0.3);
      else put(1, k, 0.64, n - 0.34 + 0.1 * shrug, 0.26, 0.5);
      if (arms) for (const s of p.lantern ? [0] : [0, 1]) this.acting.palm(s, own ? k * 0.5 : k);
    }
    return what;
  }

  /** What people do while they wait: look round, look at their feet, a hand on the hip, a deep breath, rock on their heels. Returns how far the lantern is lifted. */
  private habit(p: Player, time: number, dt: number): number {
    const { want: w, f } = this;
    this.eased = clamp(this.eased + (this.going < 0.05 && p.hold <= 0 ? dt : -dt * 5), 0, 1.6);
    this.glance = 0;
    const calm = step(0.8, 1.6, this.eased);
    if (calm <= 0) return 0;
    const n = time / 3.7 + this.seed * 17 + p.id * 0.37;
    const u = frac(n) * 3.7;
    const kind = hash(Math.floor(n) * 7 + p.id * 31);
    const side = hash(Math.floor(n) * 3 + p.id) > 0.5 ? 1 : -1;
    const k = calm * step(0.1, 0.55, u) * (1 - step(2.1, 2.8, u));
    // The free arm is never quite still.
    w[C.lz] += 0.025 * sin(time * 1.1 + p.id) * calm;
    if (kind < 0.26) {
      this.glance = side * k;
      w[C.cw] += side * 0.3 * k;
      w[C.hw] += side * 0.1 * k;
      return 0.13 * k;
    }
    if (kind < 0.42) {
      w[C.np] += 0.4 * k;
      w[C.cp] += 0.1 * k;
      w[C.nr] += side * 0.08 * k;
      return 0.07 * k;
    }
    if (kind < 0.62) {
      const h = calm * step(0.1, 0.6, u) * (1 - step(3, 3.6, u));
      this.hand(0, lerp(w[C.lx], this.girth + 0.07, h), lerp(w[C.ly], f.waist + 0.05, h), lerp(w[C.lz], 0.05, h) + 0.1 * sin(h * PI));
      w[C.el] = lerp(w[C.el], 1.25, h);
      w[C.hx] += 0.03 * h;
      w[C.hr] += 0.05 * h;
      w[C.cr] -= 0.06 * h;
      return 0;
    }
    if (kind < 0.8) {
      const full = calm * step(0.1, 1, u) * (1 - step(1.3, 1.9, u));
      const out = calm * step(1.4, 2, u) * (1 - step(2.4, 3.3, u));
      w[C.cp] += -0.14 * full + 0.12 * out;
      w[C.np] += -0.16 * full + 0.12 * out;
      w[C.hy] += 0.008 * full - 0.02 * out;
      w[C.ly] += 0.03 * full - 0.02 * out;
      return 0.03 * full - 0.02 * out;
    }
    const rock = k * sin(u * 4.2);
    w[C.hz] += 0.035 * rock;
    w[C.hp] += 0.05 * rock;
    w[C.cp] -= 0.03 * rock;
    w[C.lz] -= 0.05 * rock;
    return 0;
  }
  private eased = 0;
  private glance = 0;

  /** The lantern goes in front, held steady, whatever the rest is doing. */
  private lamp(p: Player, lead: number, beatUp: number, high = 0): void {
    if (this.killer || !p.lantern) return;
    const { f, run, want: w } = this;
    this.hand(1, -(f.shoulder[0] + 0.12 - 0.02 * run), f.shoulder[1] - 0.22 + 0.05 * run + high + beatUp * 0.012, 0.27 + 0.03 * run + lead * 0.05);
    w[C.er] = 0.9;
  }

  // --- Cloth and packs -----------------------------------------------------------------------------------------

  private trail(pushA: number, pushS: number, ahead: number, side: number, vy: number, dt: number, loose: boolean): void {
    const k = loose ? 0.3 : 1;
    const beatUp = this.speedOf[C.hy];
    this.cloth[0].step(clamp((ahead * 0.035 + pushA * 0.07) * k + beatUp * 0.12, -0.5, 0.55), dt);
    this.cloth[1].step(clamp((-side * 0.035 - pushS * 0.07) * k - this.speedOf[C.hx] * 0.25, -0.45, 0.45), dt);
    const bang = this.key === 'junkman' ? bangs(this.cyc, this.going, step(3.2, 4.2, this.pace)) : 0;
    this.pack[0].step(clamp(-pushA * 0.03 * k - beatUp * 0.12 - clamp(vy, -9, 9) * 0.006, -0.2, 0.2) + bang, dt);
    this.pack[1].step(clamp(pushS * 0.03 * k + this.speedOf[C.cw] * 0.02 + this.spinning * 0.022, -0.24, 0.24), dt);
  }
}
const GAZE = { w: 0, p: 0 };
