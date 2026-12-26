/**
 * Where you look from: over your own right shoulder, or your own eyes.
 *
 * From behind, the camera hangs on a line from a point beside your head, so you stand a little left of the middle and see
 * what is before you. It comes closer in a room, before a clue, and when somebody hunts you. How far back it goes changes gradually with how much
 * room there is, so it draws nearer before a wall reaches it and nothing jumps. It slides aside for a tree. Whatever comes
 * of all that, the last step takes it out of anything solid. tools/eyes.mjs looks at every frame of whole matches.
 *
 * Walls do not push it into your neck: with your back to one it stays where it is, and the wall is not drawn (cut.ts).
 * Looking along a wall it slides beside it instead. Where it stands depends only on where you stand and look, so it cannot flutter.
 */
import * as THREE from 'three';
import { BOARDS, CAGE, inCage } from '../sim/vaulthouse';
import { BLOCKS, DECOR, HIDING_SPOTS, LAMPS, LOCKS, MAP, PIER_SIZE, ROOFS, SPOTS, STREAMS, clearLine, landHeight, movable, solidsAt, type Block, type Decor, type Roof, type Solid } from '../sim/island';
import type { Player, World } from '../sim/game';
import { Emote } from '../sim/emotes';
import { nooseOf } from '../sim/noose';
import { AIMS, canTouch, climbing, Pose, RUNS } from '../sim/move';
import { DOT } from '../dot';
import { settings, swaying } from '../settings';
import type { Person } from './person';
import { swell } from './sea';
import { HIMSELF, SUNK, posing } from '../sim/gimmick';
import { GHOST_EYE } from '../sim/offer';
import { sunk } from '../sim/bored';
import { UP, perchOf, trunkOf } from '../sim/trees';
import { CUTS, type Plane } from './cut';
import { pierWood, stoneGap, stonesNear } from './lie';

export interface CameraPose {
  yaw: number;
  pitch: number;
  first: boolean;
}

/** Nothing solid comes nearer than this: the picture starts 6 cm in front of the eye, and its corners are 10 cm off. */
const SKIN = 0.13;
/** Your own eyes keep further off a wall: the frame of a window stands out 11 cm from it, and you look at it from the side. */
const FRAMES = 0.24;
/** Seconds from your own eyes to behind your back, or home again. */
const SWITCH = 0.34;
/** Seconds until the camera is at your shoulder when you aim. How much nearer it is then, and how much narrower the view. */
const [SIGHTS, NEARER, NARROWER] = [0.2, 0.44, 0.32];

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

/** Metres to the skin of a pitched roof, as `roof` in buildings.ts draws it: its ridge runs along `w`, sagging a little. The attic under it is air. */
function roofGap(r: Roof, x: number, y: number, z: number): number {
  const [dx, dz] = [x - r.x, z - r.z];
  const [s, c] = [sin(r.turn), cos(r.turn)];
  const [a, b] = [abs(dx * c - dz * s), abs(dx * s + dz * c)];
  const out = max(a - r.w / 2, b - r.d / 2, r.y - 0.1 - y);
  const slope = (2 * r.h) / r.d;
  const v = 1 - min(1, (2 * b) / r.d), u = min(1, (2 * a) / r.w);
  const high = r.h * v + 0.12 * (1 - v) * (1 - v) - min(0.42, r.w * 0.034) * (1 - u * u) * (0.25 + 0.75 * v);
  // Shingles lie on it, none under it.
  const skin = abs(y - r.y - high - 0.04) / hypot(1, slope) - 0.1;
  return out > 0 ? hypot(out, max(0, skin)) : skin;
}

/** Metres from the middle of a locker to just before its doors. */
const PEEP = 0.72;
/** The canvas over a circus is only drawn (`bigtop` in landmarks.ts): how high it hangs so far from the king pole, and where it ends. */
const EDGE = 10.9;
const canvas = (r: number): number => { const v = clamp((r - 0.25) / (EDGE - 0.25), 0, 1); return v < 0.55 ? 11.4 - 4.7 * (1 - (1 - v / 0.55) ** 2.1) : 6.7 - 2.25 * ((v - 0.55) / 0.45) ** 1.25; };
/** Metres to it. Between the ropes it sags by half a metre at the edge: all of that counts as cloth. */
function tentGap(t: { x: number; y: number; z: number }, x: number, y: number, z: number): number {
  const r = hypot(x - t.x, z - t.z), high = canvas(r), up = y - t.y;
  const skin = max(high - 0.52 * min(1, r / EDGE) - up, up - high) * 0.85;
  return r > EDGE ? hypot(r - EDGE, max(0, skin)) : skin;
}
/** What is only drawn, and stops nobody, but would hide a riddle: boxes round its middle, x, y, z from and to. */
const DRAWN: Partial<Record<Decor['kind'], number[][]>> = {
  // The posts and curtains of both gates.
  bigtop: [-1, 1].flatMap((a) => [-1, 1].map((b) => [b * 2 - 0.95, 0, a * 10.7 - 0.45, b * 2 + 0.95, 4.4, a * 10.7 + 0.45])),
  trampoline: [[-1.7, 0, -1.7, 1.7, 0.75, 1.7]],
  hammock: [[-1.75, 0.55, -0.55, 1.75, 1.75, 0.55]],
  rowboat: [[-0.85, 0, -1.8, 0.85, 1.05, 1.8]],
  wreck: [[-2.5, 0, -5.6, 2.5, 4.2, 9]],
  dummy: [[-0.45, 0, -0.45, 0.45, 1.5, 0.45]],
  dead: [[-0.3, 0, -0.3, 0.3, 4, 0.3]],
  tree: [[-1.4, 2, -1.4, 1.4, 6, 1.4]],
  lamp: [[-0.15, 0, -0.15, 0.6, 3, 0.15]],
};
const drawnAt = (d: Decor, x: number, y: number, z: number): boolean => {
  const [dx, dz, s, c] = [(x - d.x) / d.scale, (z - d.z) / d.scale, sin(d.turn), cos(d.turn)];
  const [a, b, h] = [dx * c - dz * s, dx * s + dz * c, (y - d.y) / d.scale];
  return DRAWN[d.kind]!.some((o) => a > o[0] && a < o[3] && h > o[1] && h < o[4] && b > o[2] && b < o[5]);
};
const blockAt = (b: Block, x: number, y: number, z: number, pad = 0): boolean => {
  if (abs(y - b.y) > b.hy + pad) return false;
  const [dx, dz, s, c] = [x - b.x, z - b.z, sin(b.turn), cos(b.turn)];
  return abs(dx * c - dz * s) < b.hx + pad && abs(dx * s + dz * c) < b.hz + pad;
};
/** Ways to look down at a riddle, best first: how far round from behind you, how far off, and how high. */
const VIEWS = [0.8, 0.45, 1.25, 1.7].flatMap((aside) => [1, -1].flatMap((way) => [[2.4, 3.4], [2, 3.1], [1.6, 2.8], [1.1, 3.3], [1.9, 2.3]].map(([far, up]) => ({ aside: aside * way, far, up }))));
const FRONT = new THREE.Vector3();
const DOOR = new THREE.Vector3();
/** Water near you that runs over land: both ends of each piece. */
let brooks: [a: typeof STREAMS[number][number], b: typeof STREAMS[number][number]][] = [];
/** All of these within two metres more than is asked for, so that not every picture goes through the whole island. */
const round = { x: 1e9, z: 0, from: HIDING_SPOTS, brooks, lockers: HIDING_SPOTS, roofs: ROOFS, tents: DECOR, drawn: [] as Decor[], lamps: LAMPS, blocks: [] as Block[], stones: stonesNear(1e9, 0, 0), wood: [] as Solid[] };
const nearby = (x: number, z: number): void => {
  // A new island brings a new list.
  if (abs(round.x - x) < 2 && abs(round.z - z) < 2 && round.from === HIDING_SPOTS) return;
  const by = (o: { x: number; z: number }, r: number) => abs(o.x - x) < r + 2 && abs(o.z - z) < r + 2;
  Object.assign(round, {
    x, z, from: HIDING_SPOTS,
    brooks: STREAMS.flatMap((line) => line.slice(1).map((b, i) => [line[i], b] as [typeof b, typeof b])).filter(([a]) => by(a, 14)),
    lockers: HIDING_SPOTS.filter((h) => h.kind === 'locker' && by(h, 9)),
    roofs: ROOFS.filter((r) => by(r, 16)),
    tents: DECOR.filter((d) => d.kind === 'bigtop' && by(d, 18)),
    drawn: DECOR.filter((d) => DRAWN[d.kind] && by(d, 18)),
    lamps: LAMPS.filter((l) => by(l, 8)),
    blocks: BLOCKS.filter((b) => by(b, 8 + max(b.hx, b.hz))),
    stones: stonesNear(x, z, 14),
    wood: pierWood().filter((o) => by(o, 9)),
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
  // The cloth of the beach umbrellas (landmarks.ts).
  for (const o of DECOR) if (o.kind === 'umbrella') boards.push({ x: o.x, z: o.z, y0: o.y + 3.5 * o.scale, y1: o.y + 4.4 * o.scale, r: 1.6 * o.scale, hx: 0, hz: 0, sin: 0, cos: 1, bounce: 0 });
  return boards;
}

/** With `turn`, the way its front looks, the camera goes straight before it. With `low` it lies at your feet, and the camera looks past you at it. */
/** `from`: it stands there instead, with you in the picture, and looks at the thing while you look at `hand`. */
interface Mark { x: number; y: number; z: number }
export interface Regard { x: number; y: number; z: number; turn?: number; low?: boolean; marks?: Mark[]; from?: { x: number; y: number; z: number }; hand?: { x: number; z: number } }

/**
 * On a small screen your own body would take up half of it: how many times as far back, and metres higher. Upright also: how many degrees more
 * one sees, and by how much of the height the dot lies above the middle, for below it are the thumbs. `tall`: 1 on an upright phone, 0 on anything as wide as high.
 */
export const FRAME = { back: 1, up: 0, wide: 0, high: 0, tall: 0 };

/** 1 with the killer at your heels, nothing beyond 13 m. Only of one you could see yourself. */
function threat(world: World, p: Player): number {
  if (p.role === 'killer' || p.status !== 'up' || world.killerWait > 0) return 0;
  const k = world.players.find((q) => q.role === 'killer');
  return k && k.status === 'up' && k.hiding < 0 && k.guise === HIMSELF && !(k.under > 0) ? smooth((13 - hypot(k.x - p.x, k.z - p.z)) / 7) : 0;
}

/** A wall, a cupboard or a ceiling as the camera meets it: `n` looks to your side of it. How far it goes along and up, and how much it counts. */
interface Face { n: THREE.Vector3; d: number; from: number; to: number; y0: number; y1: number; tall: boolean; e: number; roof: boolean; parts: Solid[]; open?: [number, [number, number, number]] }
/** Beside a wall it stays this far off, and nearer than `GONE` the wall is not drawn. */
const BESIDE = 0.22;
const GONE = 0.09;
/** From here on, between looking along a wall and having your back to it, the camera goes through. As sines: 24 and 58 degrees. */
const THROUGH = (s: number) => smooth((s - 0.4) / 0.45);
const RAYS = 9;
/** Higher than any hall: under that one is in a room. */
const HALL = 11;
/** Further along a wall than this nobody looks. */
const REACH = 14;
/** Does the way from here, as long as it is, go through this wall? */
function crosses(o: Solid, x: number, z: number, dx: number, dz: number): boolean {
  let from = 0, to = 0.98;
  const ex = x - o.x, ez = z - o.z;
  // Along its length, then across it. Asked thousands of times a second, so it makes no lists.
  for (let i = 0; i < 2; i++) {
    const p = i ? ex * o.sin + ez * o.cos : ex * o.cos - ez * o.sin, v = i ? dx * o.sin + dz * o.cos : dx * o.cos - dz * o.sin, h = i ? o.hz : o.hx;
    if (abs(v) < 1e-9) { if (abs(p) > h) return false; continue; }
    const a = (-h - p) / v, b = (h - p) / v;
    from = max(from, min(a, b));
    to = min(to, max(a, b));
    if (from >= to) return false;
  }
  return true;
}
const sq = (x: number) => x * x;
/** Metres from the middle of a trunk to the eyes of whoever sits in the tree. */
const LOOKOUT = 1.2;

export class Eye {
  /** What is not drawn this time. */
  readonly cuts: Plane[] = [];
  private faces: Face[] = [];
  private roof5?: number;
  private walls?: Solid[];
  private talls = new Map<Solid[], Solid[]>();
  /** Do walls give way? For survivors. The killer and the dead have the camera walls push. */
  private gives = false;
  /** How far off your body it is in the end. */
  private off = 3;
  /** How far behind a wall it stands, and that gliding. */
  private past = 0;
  private away = 0;
  /** How far walls move it: to the front, to the left and up. It glides, for nothing it could touch on the way is drawn. */
  private moved = new THREE.Vector3();
  /** 0 through your own eyes, 1 from behind. */
  private back = 0;
  private turn = 0;
  private squeezed = false;
  private eye = new THREE.Vector3(1e6, 0, 0);
  private shake = 0;
  /** Over your head: what the camera circles. */
  private pivot = new THREE.Vector3(1e6, 0, 0);
  private zoom = 0;
  /** Metres to the right of you, how much of a room you are in, how hunted you are, how close you look at something: each glides. */
  private side = 0;
  private indoors = 0;
  private hunted = 0;
  /** 1 with the musket at your cheek, and that eased. */
  private raised = 0;
  private sight = 0;
  private drawn = 1;
  /** How much slower the mouse turns for it, so that the dot crosses the picture as quickly as ever (input.ts). */
  slow = 1;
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
  /** Which of the VIEWS of a riddle it has, how much that shows, and where you stood when it was chosen. */
  private view = { of: undefined as Mark[] | undefined, k: 0, shows: 0, x: 0, z: 0 };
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
  /** And how much higher your own eyes stay, clear of the wave before them. */
  private bob = 0;
  /** How far it has risen over the wood of the pier, and come nearer before it. */
  private hop = 0;
  private draw = 0;
  private soon = { x: 0, y: 0 };
  /** How far a lamp right before the lens moves it up or down. */
  private glare = 0;
  /** 1 with somebody within the killer's reach. */
  private strike = 0;
  /** Somebody feeds him to the totem: further out and aside, or their own back would be all they see of it. */
  feast = false;
  private wider = 0;
  /** 1 with your back right to a wall: then it looks down on you from above instead of out of your own head. */
  private cramp = 0;
  /** 1 in a small room, with the camera right behind your head: an upright phone sees wider there. */
  private snug = 0;
  /** Seconds you have been at rest, and where you looked before. */
  private still = 0;
  private faced = 0;
  private nodded = 0;
  /** Pushed in while you rest: it does not try the same wall again until you move. */
  private tight = false;
  /** How fast you go sideways, softly. */
  private aslant = 0;
  private dodged = { o: undefined as Solid | undefined, way: 1 };
  /** How fast it goes to your other side, and round a trunk, and how you run: it makes way for what will be there in a moment. */
  private drift = { side: 0, aside: 0 };
  private pace = { x: 0, z: 0 };
  /** Like a glide, but it gathers speed first instead of starting with a jerk. */
  private sway(of: 'side' | 'aside', to: number, rate: number, fresh: boolean, dt: number): number {
    const { drift } = this;
    const [was, w] = [this[of], 2 * rate];
    if (fresh) { drift[of] = 0; return to; }
    drift[of] = (drift[of] + w * w * dt * (to - was)) / (1 + w * dt) ** 2;
    return was + drift[of] * dt;
  }
  private near = false;
  /** Your own eyes. */
  private high = 1.5;
  private step = 0;
  private stepSpeed = 0;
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
  /** How far you have come out of your tree with your head. */
  private nested = 0;
  private lookout = new THREE.Vector3();
  private bole = { x: 0, z: 0 };
  private door = new THREE.Vector3();

  constructor(private camera: THREE.PerspectiveCamera) {}

  /** 1 with a roof over the camera too, or with it right behind him. Before a house he stands under the eaves, but the camera under the sky: that is no room. */
  private roofed = 0;
  /** How much the walls of a room press the killer's broad back into the middle of the picture, 0 to 1. */
  get pressed(): number { return this.big ? this.back * smooth((1 - abs(this.side)) / 0.45) * (1 - this.peep) * smooth(min(this.indoors, this.roofed) * 2) : 0; }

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

  /** Thrown over: how far your head has gone with it. x is down, y towards your left shoulder. */
  private reel = { x: 0, y: 0, vx: 0, vy: 0 };
  /** To which side it went, and whether you lay a frame ago. */
  private lies = 0;
  private lay = false;
  private falls = 0;
  /** Whoever helps you up bends over you with their face above the picture: how far you look up for it. Worked out once,
   *  when they begin, so that your own hand on the mouse still moves the view as it always does. */
  private lifts = 0;
  private brow = 0;
  private helps = -1;
  private faceOf(world: World, p: Player, pitch: number, dt: number): void {
    const by = p.status !== 'down' || p.heldBy >= 0 || p.limp > 0 ? undefined
      : world.players.find((q) => q !== p && q.role !== 'killer' && q.status === 'up' && q.hold > 0 && hypot(q.x - p.x, q.z - p.z) < 2 && abs(q.y - p.y) < 1.2);
    const id = by ? by.id : -1;
    if (by && id !== this.helps) {
      const half = (this.camera.fov * Math.PI) / 360;
      this.lifts = clamp(Math.atan2(by.y + 1.65 - p.y - 0.5, max(0.6, hypot(by.x - p.x, by.z - p.z))) - half * 0.85 + pitch, 0, 0.4);
    }
    this.helps = id;
    this.brow += ((by ? this.lifts : 0) - this.brow) * ease(3.5, dt);
  }

  /** Who has you over the shoulder, and for how long yet your eyes may only glide after a change of that. */
  private held = -1;
  private glides = 0;
  /** How far your head leans back: while you pull yourself up, and as long as a wall is in front of you up there. */
  private shy = 0;
  private climbed = 9;
  private walled = false;
  private saw = new THREE.Vector3();
  /** Crawling and being carried go in pulls and steps of their own. */
  private pull = 0;
  private haul = 0;
  /** Coming up from the ground, which takes longer than getting up from a slide. */
  private rises = false;

  /** A blow takes your head along, the ground stops it, and you come up slowly. */
  private tumble(p: Player, yaw: number, fresh: boolean, dt: number): void {
    const { reel } = this;
    const flies = p.limp > 0;
    const sway = swaying() ? 1 : 0.25;
    if (flies && !this.lay) {
      const v = max(1, hypot(p.vx, p.vz));
      const [on, side] = [(p.vx * sin(yaw) + p.vz * cos(yaw)) / v, (p.vx * cos(yaw) - p.vz * sin(yaw)) / v];
      this.lies = (side > 0 ? 1 : -1) * (0.2 + 0.16 * abs(side)) * sway;
      // Thrown back you see the sky, thrown on your face the ground.
      reel.vx += clamp(on * 7.5, -5.5, 7) * sway;
      reel.vy += this.lies * 18;
    }
    // Down with a thud.
    if (flies && this.falls < -2.5 && p.vy > -1) {
      this.sink = max(this.sink, 0) + min(1.4, -this.falls * 0.14) * sway;
      reel.vy += this.lies * 4;
      reel.vx += 0.5 * sway;
    }
    this.falls = flies ? p.vy : 0;
    // Hands on the ground, then the knees: you look down once on the way up.
    if (this.lay && !flies && p.status === 'up') reel.vx += 2 * sway;
    if (flies || p.status === 'down') this.rises = true;
    else if (this.high > 1.35) this.rises = false;
    this.lay = flies;
    if (fresh) reel.x = reel.y = reel.vx = reel.vy = 0;
    // The horizon is level again within half a second, or people get sick.
    for (let left = dt; left > 1e-5; left -= 1 / 120) {
      const h = min(left, 1 / 120);
      reel.vx += (-reel.x * 90 - reel.vx * 16) * h;
      reel.vy += (-reel.y * 90 - reel.vy * 16) * h;
      reel.x += reel.vx * h;
      reel.y += reel.vy * h;
    }
  }

  /** Through your own eyes: your body is not there, only what you hold. */
  get inside(): boolean {
    return this.back < 0.25;
  }

  /** How much you lie on the ground and see it from there, 0 to 1. */
  get prone(): number {
    return this.rises ? (1 - this.back) * smooth(clamp((1.25 - this.high) / 0.6, 0, 1)) : 0;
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
    // Hiding is easier to follow from outside. Blows, falls and crawling are not: your eyes stay in your head.
    if (!p) return;
    const forced = still || p.hiding >= 0 || !!nooseOf(world, p) || posing(p) || p.status === 'escaped' || p.emote >= (p.status === 'ghost' ? Emote.wave : Emote.shiver);
    const outside = forced || !pose.first;
    const big = (this.big = p.role === 'killer');
    // Put down somewhere else: the camera is simply there.
    const fresh = hypot(this.pivot.x - p.x, this.pivot.z - p.z) > 4 || abs(this.lastY - p.y) > 5;
    const previous = this.turn;
    this.turn = fresh ? +outside : clamp(previous + (outside ? dt : -dt) / SWITCH, 0, 1);
    this.back = smooth(this.turn);
    this.raised = fresh ? 0 : clamp(this.raised + ((p.grip === AIMS ? 1 : -1) * dt) / SIGHTS, 0, 1);
    this.sight = smooth(this.raised);
    nearby(p.x, p.z);
    brooks = round.brooks.filter(([a]) => abs(a.x - p.x) < 14 && abs(a.z - p.z) < 14);
    lockers = round.lockers.filter((h) => abs(h.x - p.x) < 9 && abs(h.z - p.z) < 9)
      .map((h) => ({ x: h.x, z: h.z, y0: h.y, y1: h.y + 2.24, r: 0, hx: 0.58, hz: 0.47, sin: sin(h.turn), cos: cos(h.turn), bounce: 0 }));
    this.roofs = round.roofs.filter((r) => abs(r.x - p.x) < 16 && abs(r.z - p.z) < 16);
    // Your own eyes may lean out.
    this.panes = this.back > 0 ? this.windows(p, fresh) : [];

    this.roof5 = this.walls = undefined;
    this.talls.clear();
    // In the sea, beside the pier, its deck is no ceiling and the sky stays.
    this.gives = CUTS.most > 0 && !big && p.status !== 'ghost' && p.pose !== Pose.swim;
    this.faces = this.gives && this.back > 0 ? this.around4(p) : [];
    this.behind(world, p, pose, big, fresh, dt, time);
    // Measure the full third-person view every time, even while looking through our eyes.
    // Otherwise coming closer would keep us there. Give the shoulder a little more room on the way out.
    const free = !forced && !pose.first && p.status === 'up' && !p.limp && p.pose !== Pose.swim && !this.square;
    const distance = this.eye.distanceTo(FRONT.set(p.x, p.y + (big ? 2.2 : p.pose === Pose.low ? 0.85 : 1.45), p.z));
    this.squeezed = free && distance < (big ? 1.65 : 1.18) + (!fresh && this.squeezed ? 0.36 : 0);
    const close = this.squeezed || (free && !!this.kept && this.kept.turn === undefined && !this.kept.low);
    if (close) {
      this.turn = fresh ? 0 : max(0, previous - dt / SWITCH);
      this.back = smooth(this.turn);
    }
    this.panes = [];
    this.mine = !big && p.status !== 'ghost';
    const own = this.own(world, p, pose, body, big, fresh, dt, time);
    this.mine = false;
    const { eye } = this;
    if (this.back < 1) {
      eye.lerp(own, 1 - this.back);
      if (this.back > 0) this.free(own, eye, p);
      const land = ground(eye.x, eye.z);
      eye.y = max(eye.y, land < 0 ? max(0, swell(eye.x, eye.z, time)) + 0.2 : land + SKIN);
    }
    this.cut(p, fresh, dt);
    this.point(p, pose, body, dip, dt, time);
    this.raise(still);
    this.aim(world, p, pose, big, fresh, dt);
  }

  // --- Over your back ---------------------------------------------------------------------------------------

  private behind(world: World, p: Player, pose: CameraPose, big: boolean, fresh: boolean, dt: number, time: number): void {
    const { pivot, eye } = this;
    const lying = p.limp > 0 || p.status === 'down';
    // From inside a barrel or a bush, and lying down, you see yourself from above instead of the floor.
    const locker = HIDING_SPOTS[p.hiding]?.kind === 'locker' ? HIDING_SPOTS[p.hiding] : undefined;
    // Up a tree you look out over the bushes, and down at whoever passes.
    const nest = !!perchOf(p.hiding);
    const down = lying ? max(pose.pitch, 0.42) : p.hiding >= 0 && !locker && !nest ? max(pose.pitch, 0.12) : clamp(pose.pitch, -0.6, 1.1);
    // You look exactly where the mouse says. Only when that changes by itself, as when you fall, it glides.
    const bound = lying ? 1 : p.hiding >= 0 && !locker && !nest ? 2 : 0;
    if (bound !== this.bound || (this.back === 0 && this.turn === 0)) this.nod = this.back > 0 ? this.tilt - down : pose.pitch - down;
    this.bound = bound;
    this.nod = fresh ? 0 : this.nod * exp(-6 * dt);
    // How long you have stood still, looking the same way. Every bit you go or turn takes some of it back.
    const turn = fresh ? 0 : abs(wrap(pose.yaw - this.faced));
    this.still = fresh ? 0 : clamp(this.still + dt - (hypot(p.x - this.was.x, p.y - this.was.y, p.z - this.was.z) + turn + abs(pose.pitch - this.nodded)) * 7, 0, 1.6);
    if (this.still < 1) this.tight = false;
    this.faced = pose.yaw;
    this.nodded = pose.pitch;
    const cramp = smooth(1.25 - (this.gives ? this.off : this.zoom + abs(this.side) * 0.8) / (big ? 3 : 1.7)) * (1 - 0.7 * this.indoors * (1 - FRAME.tall)) * (1 - this.sight);
    // Upright a head this near fills the picture from side to side: in a small room too it looks down over it.
    // Lifted, the camera finds room, comes down, is squeezed again. So with you at rest it may still rise but no longer come down, and stays.
    this.cramp = fresh || lying || p.hiding >= 0 ? 0 : this.cramp + (cramp - this.cramp) * ease(5, dt) * (cramp < this.cramp ? 1 - smooth((this.still - 1) / 0.5) : 1);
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
    const chest = base + (lying ? 0.35 : posing(p) ? 0.6 : big ? 1.7 : 1);
    // Lower with him at your heels, higher in a room, where you would cover those before you. Aiming too: a wide hat must not hide him.
    this.wider = fresh ? 0 : this.wider + ((this.feast && !big && !lying ? 1 - 0.6 * this.indoors : 0) - this.wider) * ease(5, dt);
    const want = base + (big ? 2.85 - 0.4 * this.indoors : 1.66 - 0.14 * this.hunted * (1 - this.sight) + 0.18 * this.sight + 0.2 * this.indoors + FRAME.up + 0.5 * this.wider) - (lying ? 0.75 : posing(p) ? 1.3 : p.pose === Pose.low ? 0.5 : 0) + (big ? 0.9 : 0.75) * this.cramp;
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
    const far = max(1.15, FRAME.back * usual * (1 - 0.17 * this.indoors) * (1 - 0.24 * this.hunted * (1 - this.sight)) * (1 - NEARER * this.sight) * (1 - 0.55 * this.intent) * (1 - (0.18 + 0.1 * FRAME.tall) * this.strike) * (1 + 0.22 * this.wider));
    // To the right as far as there is room.
    const [sx, sz] = [-cos(pose.yaw), sin(pose.yaw)];
    // Never so far aside that the dot cannot be on his prey: his body has to turn to it.
    const wide = hides ? 0 : lying ? 0.3 : min(prey ? 0.6 * max(at, 1.2) : 9, big ? (world.killerLook === 'clown' ? 1.7 : 1.45) * (1 + 0.45 * this.strike) : p.status === 'ghost' ? GHOST_EYE : 0.62) * clamp(0.3 + this.camera.aspect * 0.55 + (big ? 0.15 * FRAME.tall : 0), 0.5, 1) * (1 - 0.18 * this.indoors) + (big ? 0 : 0.22 * this.intent + 0.32 * this.sight + 1.15 * this.wider);
    const wall = this.beside(pivot, sx, sz, max(wide, this.side), skip);
    // Running past a trunk or a corner it is out of the way before that is at your side.
    const { pace } = this;
    const step = fresh ? 0 : min(1, 9 * dt / max(hypot(mx, mz), 1e-6)) / max(dt, 1e-3);
    pace.x = glide(pace.x, mx * step, 8);
    pace.z = glide(pace.z, mz * step, 8);
    let soon = wall;
    if (hypot(pace.x, pace.z) > 1.5) for (const t of big ? LATER : SOON) {
      const then = this.beside(AHEAD.set(pivot.x + pace.x * t, pivot.y, pivot.z + pace.z * t), sx, sz, max(wide, this.side), skip);
      // You run at a wall, not past it.
      if (!then) break;
      soon = min(soon, then);
    }
    // Behind a wall it stays off those at your sides, or one of them would hide half the room: then it looks over your other shoulder.
    this.away = glide(this.away, this.past, 6);
    const off = min(1.15, this.away * 0.8);
    const least = off > 0.05 && !lying && !hides ? -max(0, this.beside(pivot, -sx, -sz, 1.8, skip) - off) : -9;
    const most = off > 0.05 && !lying && !hides ? max(wall < wide ? wall : this.beside(pivot, sx, sz, 1.8, skip), 0) - off : 9;
    let beside = most < least ? (most + least) / 2 : clamp(min(soon, wide), least, most);
    const turned = beside;
    // Past a big trunk at your side it goes over behind you before that is where the camera is.
    let best = 0;
    // Not beside a house: there it would hang on to the wall.
    const housed = this.roofs.some((r) => hypot(r.x - p.x, r.z - p.z) < max(r.w, r.d) / 2 + 5);
    if (beside) for (const share of SHARES) {
      const air = this.lane(pivot, sx * wide * share, sz * wide * share, fx, fy, fz, far, skip);
      if (air > best) [best, beside] = [air, min(soon, wide * share)];
      // It makes way early, but once it has, a little room is enough: over to his other shoulder is a long way.
      if (air >= (share === 1 || housed || !big ? 0.5 : 0.3)) break;
    }
    if (off > 0.05) beside = turned;
    // Beside a wall that gives way it may glide there, for `slide` holds the camera off it.
    const goes = this.sway('side', beside, beside < this.side ? (big ? 5.5 : 7) : this.gives && off > 0.05 ? 5 : 2.5, fresh, dt);
    if (this.gives) this.side = goes;
    else this.side = clamp(goes, this.side < 0 || beside < 0 ? -this.beside(pivot, -sx, -sz, this.gives ? max(wide / 2, 1.2) : wide / 2, skip) : 0, wall);
    if (this.side !== goes) this.drift.side = 0;
    SHOULDER.set(pivot.x + sx * this.side, pivot.y, pivot.z + sz * this.side);
    const [open, hard, slope] = this.reach(SHOULDER, fx, fy, fz, far, skip);
    if (fresh) this.zoom = open;
    // Aiming, it goes in and out with the gun, and not at its own pace. Out no further than there is room.
    const drawn = 1 - NEARER * this.sight, scale = drawn / this.drawn;
    this.drawn = drawn;
    if (scale < 1) this.zoom = max(min(this.zoom, open), this.zoom * scale);
    else if (scale > 1) this.zoom = max(this.zoom, min(this.zoom * scale, open));
    // In quickly, out slowly, never through a wall. Before a slope it has time, for it rises over that anyway.
    // Beside the edge of something it has to hurry only when the line to it swings that way: when you turn, or go sideways. As you run straight
    // past a tree nothing comes before it all at once.
    // A trunk you run into throws you aside from one picture to the next. The camera must not leap with it, so that counts little by little.
    this.aslant = fresh ? 0 : glide(this.aslant, min(1.5, abs(mx * sx + mz * sz) / max(dt, 1e-3)), big ? 1e3 : 4);
    const swings = smooth((this.aslant + (1.5 * turn) / max(dt, 1e-3)) / 1.5);
    this.zoom = min(hard, this.zoom + max((open - this.zoom) * ease(open < this.zoom ? (slope ? 16 : 6 + 34 * swings) : this.tight ? 0 : 2.6, dt), -(slope ? 26 : 6 + 20 * swings) * dt));
    eye.set(SHOULDER.x - fx * this.zoom, SHOULDER.y - fy * this.zoom, SHOULDER.z - fz * this.zoom);
    eye.add(slip);
    if (this.gives) this.slide(p, eye, fx, fy, fz, pose.yaw, fresh, dt);
    // Over the heads of friends who walk behind you, not so high that you leave the picture yourself.
    let rise = 0;
    for (const o of world.players) {
      if (o === p || o.hiding >= 0 || (o.status !== 'up' && o.status !== 'down') || eye.y < o.y) continue;
      const near = smooth((2.2 - hypot(eye.x - o.x, eye.z - o.z)) / 1.1);
      if (near) rise = max(rise, near * (o.y + (o.status === 'down' ? 0.6 : o.role === 'killer' ? 2.7 : 1.75) + 0.4 - eye.y));
    }
    this.lift = fresh ? 0 : this.lift + (min(rise, 1) - this.lift) * ease(5, dt);
    eye.y += this.lift;
    // Over the lamp posts of the pier, and in front of its crane.
    if (round.wood.length || this.hop || this.draw) {
      const [hop, draw] = lying || hides ? [0, 0] : this.pastWood(p, chest);
      // Softly at both ends.
      this.soon.x = glide(this.soon.x, hop, 11);
      this.soon.y = glide(this.soon.y, draw, 9);
      this.hop = glide(this.hop, this.soon.x, 11);
      this.draw = glide(this.draw, this.soon.y, 9);
      if (this.hop + this.draw + this.soon.x + this.soon.y < 1e-3) this.hop = this.draw = this.soon.x = this.soon.y = 0;
      eye.lerp(pivot, this.draw);
    }
    const plain = eye.y;
    eye.y = this.over(eye, time) + this.hop;
    this.crest = fresh ? 0 : glide(this.crest, swims ? this.waves(p, base + 1.15, time) : 0, swims ? 6 : 2);
    eye.y += this.crest;
    // With somebody right before him he looks down at them, or they would drop out of the picture when they fall.
    const nod = lock?.low ? Math.atan2(this.front.y - lock.y, hypot(this.front.x - lock.x, this.front.z - lock.z)) - 0.19 - 0.6 * this.cramp : 0;
    this.bow = glide(this.bow, lying || hides ? 0 : lock?.marks && this.flank ? nod + 0.19 + 0.6 * this.cramp - this.tilt : lock?.low ? max(0, nod) : 0.2 * smooth((3.4 - at) / 1.6) + clamp((eye.y - plain) / max(1.6, this.zoom) - 0.12, 0, 0.45) * smooth((1 - this.tilt) / 0.5), 6);
    // Squeezed against a wall it nods until head and shoulders are in the picture. A cap at the lower edge is nobody.
    // The killer nods to whoever stands before him.
    const [who, high] = prey ? [prey, prey.y + (prey.status === 'down' ? 0.3 : 0.8)] : [p, base + (p.pose === Pose.low ? 0.75 : 1.25)];
    const under = Math.atan2(eye.y - high, max(0.15, (who.x - eye.x) * sin(pose.yaw) + (who.z - eye.z) * cos(pose.yaw)));
    this.duck = glide(this.duck, (big && !prey) || lying || hides || p.pose === Pose.swim || (this.near && !big) ? 0 : clamp(under - this.tilt - this.bow - this.camera.fov * 0.0052, 0, big ? 0.6 : 0.44) * (1 - this.sight), this.near && !big ? 2.5 : 7);
    const low = under - this.tilt - this.bow - this.duck;
    // Where not even that helps it is better not there at all for a moment.
    this.capped = !big && !lying && !hides && p.pose !== Pose.swim && low > this.camera.fov * (this.capped ? 0.0086 : 0.0095);
    this.dodge(pose.yaw, skip, fresh, dt);
    // Never quicker than a nod.
    const glare = lying ? 0 : this.dazzled(p) * (1 - this.indoors);
    this.glare = fresh ? glare : this.glare + clamp((glare - this.glare) * ease(13, dt), -3.6 * dt, 3.6 * dt);
    eye.y += this.glare;
    const kept = this.free(pivot, eye, p, skip);
    if (kept < 1) {
      this.zoom *= kept;
      this.tight = this.still >= 1;
    }
    this.off = hypot(eye.x - p.x, eye.z - p.z);
    if (big) this.roofed = glide(this.roofed, this.off < 2 || this.ceiling(eye, chest, roof, NONE) < roof ? 1 : 0, 4);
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
    // Up a tree the trunk is at your back whichever way you turn: you look out between the leaves, and frame what you see with them.
    const tree = perchOf(p.hiding);
    this.nested = fresh ? (tree ? 1 : 0) : clamp(this.nested + (tree && p.poseTime > UP - 0.3 ? dt / 0.5 : -dt / 0.22), 0, 1);
    if (tree) {
      const { x, z } = this.bole = trunkOf(tree);
      this.lookout.set(x + sin(pose.yaw) * LOOKOUT, p.y + 0.62, z + cos(pose.yaw) * LOOKOUT);
    }
    if (this.nested) this.round(eye, smooth(this.nested));
  }

  /** Where what lies at your feet is seen from: over the shoulder with room, so far aside that your body is not before it. */
  private beyondYou(r: Regard, p: Player, base: number, first: boolean, skip: Solid[]): void {
    const [dx, dz] = [p.x - r.x, p.z - r.z];
    const wide = Math.asin(min(0.8, 0.62 / max(0.5, hypot(dx, dz))));
    const from = Math.atan2(dx, dz);
    HEAD.set(p.x, base + 1.25, p.z);
    // The shoulder it has it keeps, as long as there is any room.
    const was = first || !this.flank ? 1 : this.flank;
    // What wants thinking is seen from above, whole, with nothing of you before it.
    if (r.marks && this.overRiddle(r, r.marks, p, base, from, skip)) { this.flank = VIEWS[this.view.k].aside > 0 ? 1 : -1; return; }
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

  /** From above, where it shows the most of it. Keeps what it has until something comes before that. */
  private overRiddle(r: Regard, marks: Mark[], p: Player, base: number, from: number, skip: Solid[]): boolean {
    const { view } = this;
    const put = (k: number) => { const { aside, far, up } = VIEWS[k]; FRONT.set(r.x + sin(from + aside) * far, base + up, r.z + cos(from + aside) * far); };
    const shows = (k: number): number => {
      put(k);
      if (!this.clear(FRONT.x, FRONT.y, FRONT.z, NONE) || round.drawn.some((d) => drawnAt(d, FRONT.x, FRONT.y, FRONT.z))) return 0;
      // Nor in a hanging lamp, or the cord over it.
      if (round.lamps.some((l) => hypot(l.x - FRONT.x, l.z - FRONT.z) < 0.55 && FRONT.y > l.y - 0.55 && FRONT.y < l.y + 3)) return 0;
      // Beams, shingles and nets hang a little way off walls and roofs.
      if (round.blocks.some((b) => blockAt(b, FRONT.x, FRONT.y, FRONT.z, 0.3)) || this.roofs.some((q) => roofGap(q, FRONT.x, FRONT.y, FRONT.z) < 0.35)) return 0;
      const sees = (m: Mark) => this.seesFrom(FRONT, m.x, m.y, m.z, skip, true);
      return sees(marks[0]) ? 1 + marks.slice(1).filter(sees).length + (this.seesFrom(FRONT, HEAD.x, HEAD.y + 0.3, HEAD.z, skip, true) ? 0.5 : 0) : 0;
    };
    const all = marks.length + 0.5, same = view.of === marks;
    const now = same && view.shows ? shows(view.k) : 0;
    if (now === all || (same && now >= view.shows && hypot(p.x - view.x, p.z - view.z) < 0.3)) return put(view.k), true;
    let [best, k] = [now, view.k];
    for (let i = 0; i < VIEWS.length && best < all; i++) { const n = shows(i); if (n > best) [best, k] = [n, i]; }
    Object.assign(view, { of: marks, k, shows: best, x: p.x, z: p.z });
    if (best) put(k);
    return best > 0;
  }

  /** Room for the camera, and nothing between it and there. `drawn`: nor anything that is only drawn. */
  private seesFrom(from: THREE.Vector3, x: number, y: number, z: number, skip: Solid[], drawn = false): boolean {
    if (!this.clear(from.x, from.y, from.z, NONE)) return false;
    const [dx, dy, dz] = [x - from.x, y - from.y, z - from.z];
    const n = Math.ceil(hypot(dx, dy, dz) / 0.15);
    for (let i = 0; i < n; i++) {
      const [ax, ay, az] = [from.x + (dx * i) / n, from.y + (dy * i) / n, from.z + (dz * i) / n];
      for (const o of near(ax, az)) if (!o.bounce && !(i && skip.includes(o)) && gapTo(o, ax, ay, az) < (i ? 0.03 : SKIN)) return false;
      for (const o of this.panes) if (gapTo(o, ax, ay, az) < 0.03) return false;
      for (const q of this.roofs) if (roofGap(q, ax, ay, az) < 0.03) return false;
      if (drawn && (round.drawn.some((d) => drawnAt(d, ax, ay, az)) || round.lamps.some((l) => abs(l.y - ay) < 0.3 && hypot(l.x - ax, l.z - az) < 0.25) || round.blocks.some((b) => blockAt(b, ax, ay, az)) || round.tents.some((t) => tentGap(t, ax, ay, az) < 0.03))) return false;
    }
    return true;
  }

  // --- Walls that give way -----------------------------------------------------------------------------------------------

  /** Flat things the camera slides along or goes through. Trunks, posts and rocks push it as ever. */
  private yields = (o: Solid): boolean => this.gives && !o.r;

  /** Every flat face near you that looks your way. Pieces of one wall count as one, doors and windows and all. */
  private around4(p: Player): Face[] {
    const list: Face[] = [];
    const reach = 5;
    const chest = p.y + (p.limp > 0 || p.status === 'down' ? 0.35 : 1);
    const add = (nx: number, nz: number, d: number, at: number, half: number, o: Solid, e: number) => {
      const tall = o.y1 - o.y0 > 1.7;
      list.push({ n: new THREE.Vector3(nx, 0, nz), d, from: at - half, to: at + half, y0: o.y0, y1: o.y1, tall, e, roof: false, parts: [o] });
    };
    const seen = new Set<Solid>();
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const o of near(p.x + a * 2.5, p.z + b * 2.5)) if (!o.r && !o.bounce) seen.add(o);
    for (const o of this.panes) seen.add(o);
    for (const o of seen) {
      const [dx, dz] = [p.x - o.x, p.z - o.z];
      const [u, v] = [dx * o.cos - dz * o.sin, dx * o.sin + dz * o.cos];
      const [au, av] = [abs(u) - o.hx, abs(v) - o.hz];
      if (max(au, av) > reach || (max(o.hx, o.hz) < 0.3 && o.y1 - o.y0 < 1.7)) continue;
      // Over your head: it keeps under it.
      if (o.y0 > chest) {
        if (min(o.hx, o.hz) > 0.6 && au < 3 && av < 3) list.push({ n: new THREE.Vector3(0, -1, 0), d: -o.y0, from: -1e3, to: 1e3, y0: o.y0, y1: o.y1, tall: false, e: o.y0 - chest, roof: true, parts: [o] });
        else if (o.y0 > chest + 2) continue;
        if (min(o.hx, o.hz) > 0.6) continue;
      }
      if (o.y1 < p.y + 0.3 || max(au, av) < -0.02) continue;
      // The side of it you are on. Of a piece of wall beside a door that is its face, even when you stand past its end. Level with that face it is the end.
      const wall = min(o.hx, o.hz) < 0.45 && max(o.hx, o.hz) > min(o.hx, o.hz) * 1.3;
      const across = wall && (o.hx < o.hz ? au : av) > 0.12 ? o.hx < o.hz : au > av;
      if (across) add(sign(u) * o.cos, -sign(u) * o.sin, sign(u) * (o.x * o.cos - o.z * o.sin) + o.hx, o.x * o.sin + o.z * o.cos, o.hz, o, au);
      else add(sign(v) * o.sin, sign(v) * o.cos, sign(v) * (o.x * o.sin + o.z * o.cos) + o.hz, o.x * o.cos - o.z * o.sin, o.hx, o, av);
    }
    for (const f of list) if (!f.roof) {
      // All measured along the same way, whichever box it came from.
      const half = (f.to - f.from) / 2, o = f.parts[0];
      const along = o.x * f.n.z - o.z * f.n.x;
      [f.from, f.to] = [along - half, along + half];
    }
    // One wall again out of its pieces. A door between two of them is part of it.
    list.sort((a, b) => a.from - b.from);
    const walls: Face[] = [];
    // A bench in line with a wall is no part of it, what is under and over a window is.
    const thin = (f: Face) => f.parts.every((o) => min(o.hx, o.hz) < 0.45);
    for (const f of list) {
      const w = f.roof ? undefined : walls.find((q) => !q.roof && q.n.dot(f.n) > 0.9999 && abs(q.d - f.d) < 0.09 && f.from < q.to + 3.3 && ((f.tall && q.tall) || (thin(f) && thin(q))));
      if (!w) { walls.push(f); continue; }
      w.to = max(w.to, f.to);
      w.y0 = min(w.y0, f.y0);
      w.y1 = max(w.y1, f.y1);
      w.tall ||= f.tall;
      w.parts.push(...f.parts);
      w.e = min(w.e, f.e);
    }
    // The skin of a roof with you under it.
    for (const r of this.roofs) {
      const [dx, dz] = [p.x - r.x, p.z - r.z], [s, c] = [sin(r.turn), cos(r.turn)];
      if (abs(dx * c - dz * s) > r.w / 2 || abs(dx * s + dz * c) > r.d / 2 || chest > r.y + r.h) continue;
      const slope = (2 * r.h) / r.d, l = hypot(1, slope);
      for (const w of [1, -1]) {
        const n = new THREE.Vector3((-w * slope * s) / l, -1 / l, (-w * slope * c) / l);
        const d = n.x * r.x + n.y * (r.y + r.h) + n.z * r.z + 0.12;
        const e = n.x * p.x + n.y * chest + n.z * p.z - d;
        if (e > 0) walls.push({ n, d, from: -1e3, to: 1e3, y0: r.y, y1: r.y + r.h, tall: false, e, roof: true, parts: NONE });
      }
    }
    return walls.sort((a, b) => a.e - b.e);
  }

  /** How much a face matters for a camera there: 1 behind it, 0 well past its end or over it. */
  private counts(f: Face, x: number, y: number, z: number): number {
    if (f.roof) {
      if (!f.parts.length) return 1;
      const o = f.parts[0], [dx, dz] = [x - o.x, z - o.z];
      return smooth(1.2 - max(abs(dx * o.cos - dz * o.sin) - o.hx, abs(dx * o.sin + dz * o.cos) - o.hz) / 0.5);
    }
    // Where the way from you to it goes through.
    const { pivot } = this;
    const [a, b] = [pivot.x * f.n.x + pivot.z * f.n.z - f.d, x * f.n.x + z * f.n.z - f.d];
    const k = a - b > 0.01 ? clamp(a / (a - b), 0, 1) : 1;
    const [cx, cy, cz] = [pivot.x + (x - pivot.x) * k, pivot.y + (y - pivot.y) * k, pivot.z + (z - pivot.z) * k];
    const t = cx * f.n.z - cz * f.n.x;
    return smooth(1.15 - max(f.from - t, t - f.to, 0) / 0.6) * smooth(1.1 - max(f.y0 - cy, cy - f.y1 - 0.15, 0) / 0.5);
  }

  /** So near it may come to you before it goes through a wall. */
  private comfort = 1.7;

  /** 1 on a doorstep under a roof, 0 two steps away from it. */
  private doorway(p: Player): number {
    let much = 0;
    for (const f of this.faces) {
      if (f.roof || !f.tall || f.e > 2) continue;
      const t = p.x * f.n.z - p.z * f.n.x;
      if (t < f.from || t > f.to) continue;
      // In no piece of it, and with one over your head or on both sides of you.
      if (f.parts.some((o) => o.y0 < p.y + 1 && abs(t - o.x * f.n.z + o.z * f.n.x) < (o.hx > o.hz ? o.hx : o.hz) + 0.02)) continue;
      much = max(much, smooth((2 - f.e) / 1.5));
    }
    return much;
  }

  /** Beside a wall it stays on your side. The more of your back you turn to it, the further it goes through. */
  private slide(p: Player, at: THREE.Vector3, fx: number, fy: number, fz: number, yaw: number, fresh: boolean, dt: number): void {
    const { moved, pivot } = this;
    const [x0, y0, z0] = [at.x, at.y, at.z];
    BACK.set(-fx, -fy, -fz);
    // In a doorway it is close to you already, before and after the step, or one would look into the room through a hole far off.
    const wide = hypot(x0 - pivot.x, z0 - pivot.z), narrow = this.comfort * 0.7;
    if (wide > narrow) at.lerp(pivot, (1 - narrow / wide) * this.doorway(p));
    for (const f of this.faces) {
      let D = at.x * f.n.x + at.y * f.n.y + at.z * f.n.z - f.d;
      if (D >= BESIDE) continue;
      const count = this.counts(f, at.x, at.y, at.z);
      const flat = f.n.y < -0.9 ? 1 : hypot(BACK.x, BACK.z) || 1;
      const s = -(BACK.x * f.n.x + BACK.y * f.n.y + BACK.z * f.n.z) / flat;
      // With your back to it it comes closer first, and goes through only for what is then missing.
      const [far, own] = [hypot(at.x - pivot.x, at.z - pivot.z), pivot.x * f.n.x + pivot.y * f.n.y + pivot.z * f.n.z - f.d];
      if (!f.roof && own > BESIDE && far > this.comfort) {
        at.lerp(pivot, (1 - max((own - BESIDE) / (own - D), this.comfort / far)) * THROUGH(s) * count);
        D = at.x * f.n.x + at.y * f.n.y + at.z * f.n.z - f.d;
      }
      at.addScaledVector(f.n, max(BESIDE - D, 0) * (1 - THROUGH(s)) * count);
      // Far behind it one would look through a small hole: it stays close to the wall, straight towards you.
      const behind = f.d - at.x * f.n.x - at.y * f.n.y - at.z * f.n.z;
      const near = 0.75;
      if (behind > near && own > 0) at.lerp(pivot, ((behind - near) * 0.8 * count) / (behind + own));
    }
    this.fit(p, at, yaw);
    const [dx, dz, s, c] = [at.x - x0, at.z - z0, sin(yaw), cos(yaw)];
    BACK.set(dx * s + dz * c, at.y - y0, dx * c - dz * s);
    if (fresh) moved.copy(BACK);
    else moved.addScaledVector(BACK.sub(moved), min(ease(11, dt), (7 * dt) / (BACK.length() + 1e-6)));
    at.set(x0 + moved.x * s + moved.z * c, y0 + moved.y, z0 + moved.x * c - moved.z * s);
  }

  /**
   * Behind a wall one looks into the room as through a hole, and past its edges there is nothing to see. So it moves along the wall
   * and nearer to you until little of that is in the picture. A few places are weighed against each other and it takes the middle
   * of the good ones: never one or the other, so it does not jump.
   */
  private fit(p: Player, at: THREE.Vector3, yaw: number): void {
    const { pivot, camera } = this;
    const side = (f: Face, x: number, y: number, z: number) => x * f.n.x + y * f.n.y + z * f.n.z - f.d;
    const walls = this.faces.filter((f) => !f.roof && f.tall && f.e > 0.05);
    const holes = walls.filter((f) => side(f, at.x, at.y, at.z) < 0.5 && this.counts(f, at.x, at.y, at.z) > 0.3).slice(0, 4);
    if (!holes.length) return;
    const sides = holes.map((f) => this.opening(p, f, min(0.34, f.e * 0.6)));
    const roof = this.sky(p) + 0.3;
    const [s, c] = [sin(yaw), cos(yaw)];
    const high = Math.tan((camera.fov * Math.PI) / 360), wide = high * camera.aspect;
    const dark = (x: number, y: number, z: number): number => {
      let [out, over] = [0, 0];
      for (let i = -RAYS; i <= RAYS; i++) {
        const k = (i / RAYS) * wide, [vx, vz] = [s - c * k, c + s * k];
        let [from, last] = [0, -1];
        for (let j = 0; j < holes.length; j++) {
          const f = holes[j], D = side(f, x, y, z);
          if (D >= 0) continue;
          const v = vx * f.n.x + vz * f.n.z, t = v > 1e-4 ? -D / v : 1e3;
          if (t > from) [from, last] = [t, j];
        }
        if (last < 0) continue;
        const f = holes[last], u = (x + vx * from) * f.n.z - (z + vz * from) * f.n.x - (p.x * f.n.z - p.z * f.n.x);
        if (from > 50 || u > sides[last][1] || u < -sides[last][0]) out++;
        else if (i === 0) over = clamp((y + (high - 0.12) * from - roof) / (2 * high * from), 0, 1);
      }
      const w = out / (2 * RAYS + 1);
      return w + over - w * over;
    };
    const first = dark(at.x, at.y, at.z);
    if (!first) return;
    let [sum, along, closer] = [0, 0, 0];
    for (let i = -4; i <= 4; i++) for (let k = 0; k < 5; k++) {
      const [a, b] = [i * 0.35, k * 0.15];
      const [x, y, z] = [at.x + (pivot.x - at.x) * b - c * a, at.y + (pivot.y - at.y) * b, at.z + (pivot.z - at.z) * b + s * a];
      const [mx, mz] = [p.x - x, p.z - z], deep = max(mx * s + mz * c, 0.1), off = abs(mz * s - mx * c) / (deep * wide);
      let bad = sq(max(dark(x, y, z) - 0.03, 0) / 0.1) + sq(a / 1.3) * 0.5 + sq(b / 0.5) * 0.5 + sq(max(off - 0.5, 0) / 0.12) + sq(max(1 - deep, 0) / 0.2);
      // Not into another wall on the way.
      for (const f of walls) { const D = side(f, x, y, z); if (D < BESIDE && side(f, at.x, at.y, at.z) > 0 && this.counts(f, x, y, z) > 0.3) bad += sq((BESIDE - D) / 0.12); }
      const w = exp(-bad * 4);
      sum += w; along += w * a; closer += w * b;
    }
    if (sum < 1e-9) return;
    const much = smooth(first * 14);
    [along, closer] = [(along / sum) * much, (closer / sum) * much];
    at.lerp(pivot, closer);
    at.x -= c * along;
    at.z += s * along;
  }

  /** The ceiling of the room, or far up where there is none. */
  private sky(p: Player): number {
    if (this.roof5 === undefined) { this.roof5 = this.ceiling(p, p.y + 1, p.y + HALL, NONE, 0.5); if (this.roof5 >= p.y + HALL) this.roof5 = 1e3; }
    return this.roof5;
  }

  /** Whole walls near you, which hide what is behind them. */
  private hiding(p: Player): Solid[] {
    if (this.walls) return this.walls;
    const all = new Set<Solid>();
    for (let a = -6; a <= 6; a++) for (let b = -6; b <= 6; b++) for (const o of near(p.x + a * 2, p.z + b * 2)) if (!o.r && !o.bounce && max(o.hx, o.hz) > 0.85 && o.y1 - o.y0 > 1.6 && o.y0 < p.y + 1.5 && o.y1 > p.y + 1.5) all.add(o);
    return (this.walls = [...all]);
  }

  /** What is tall enough there to end a wall, at the height of your head. */
  private tall(p: Player, x: number, z: number): Solid[] {
    const all = solidsAt(x, z);
    let some = this.talls.get(all);
    if (!some) this.talls.set(all, (some = [...all, ...lockers.filter((o) => hypot(o.x - p.x, o.z - p.z) < REACH + 3)].filter((o) => !o.r && o.y1 - o.y0 > 1.7 && o.y0 < p.y + 1.5 && o.y1 > p.y + 1.5)));
    return some;
  }

  /** How far before a wall the cut is: at its face as the camera reaches it, then further in, past boards, frames and beams. */
  private inset(f: Face): number {
    const { eye } = this;
    const full = min(0.34, f.e * 0.6), first = min(0.2, full);
    return first + (full - first) * smooth((GONE - (eye.x * f.n.x + eye.y * f.n.y + eye.z * f.n.z - f.d)) / 0.4);
  }

  /**
   * How far along a wall one may look in through it, to the left and right of you as you look at its face from behind, and how high
   * whatever ends it is. Only what your own head has in sight: not past a wall that stands between, or it would show who is there.
   */
  private opening(p: Player, f: Face, inset: number): [number, number, number] {
    if (f.open?.[0] === inset) return f.open[1];
    f.open = [inset, this.look(p, f, inset)];
    return f.open[1];
  }
  private look(p: Player, f: Face, inset: number): [number, number, number] {
    const k = f.d + inset - p.x * f.n.x - p.z * f.n.z;
    let [x0, z0] = [p.x + f.n.x * k, p.z + f.n.z * k];
    let high = 0;
    // Where walls meet at a blunt angle another one may stand before the place right beside you: then from the first place you see.
    const walls = this.hiding(p).filter((o) => !f.parts.includes(o));
    // Room to the next one: right where the cut is, and a little before and behind it, or one could look through the end of a door post there.
    const room = (u: number): [number, number] => {
      let [gap, y] = [1.5, 0];
      for (const l of [0.05 - inset, 0, 0.1]) {
        const [x, z] = [x0 + f.n.x * l + f.n.z * u, z0 + f.n.z * l - f.n.x * u];
        for (const o of this.tall(p, x, z)) if (!f.parts.includes(o)) { const g = gapTo(o, x, p.y + 1.5, z); if (g < gap) [gap, y] = [g, o.y1]; }
      }
      return [gap, y];
    };
    let first = 0;
    for (let i = 0; i < 40; i++) {
      const u = (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.2;
      if (walls.some((o) => crosses(o, p.x, p.z, x0 + f.n.z * u - p.x, z0 - f.n.x * u - p.z)) || room(u)[0] < 0.05) continue;
      first = u;
      break;
    }
    x0 += f.n.z * first;
    z0 -= f.n.x * first;
    const side = (way: number) => {
      const [tx, tz] = [f.n.z * way, -f.n.x * way];
      let end = REACH;
      for (let d = 0; d < end; ) {
        const [gap, y] = room(way * d);
        if (gap < 0.03) { end = max(0, d + gap - 0.04); high = max(high, y); break; }
        d += max(gap, 0.05);
      }
      // From your head to the cut: the first place a wall hides. Where it begins is found to the centimetre, so that it does not flicker.
      for (const o of walls) {
        const shut = (u: number) => crosses(o, p.x, p.z, x0 + tx * u - p.x, z0 + tz * u - p.z);
        let from = 0, to = -1;
        for (let u = 0; u <= end; u += u < 3 ? 0.2 : 0.5) { if (shut(u)) { to = u; break; } from = u; }
        if (to < 0 && end < REACH && shut(end)) to = end;
        if (to < 0) continue;
        if (to > 0) for (let i = 0; i < 6; i++) { const m = (from + to) / 2; if (shut(m)) to = m; else from = m; }
        end = max(0, min(end, to > 0 ? from - 0.04 : 0));
        high = max(high, o.y1);
      }
      return end < REACH ? end : 1e3;
    };
    const [left, right] = [side(-1), side(1)];
    return [left - first, right + first, high];
  }

  /**
   * Where a wall is not drawn somebody else is there whole or not at all: nobody is ever cut open. You see whoever your own head has in
   * sight, and always whoever could lay hands on you, so no killer strikes from nowhere. One rule for all, or it would tell a friend
   * from who only looks like one. Undefined: no such wall is near them.
   */
  shows(p: Player, o: Player): boolean | undefined {
    const { cuts } = this;
    const big = o.role === 'killer', y = o.y + (o.limp > 0 || o.status === 'down' ? 0.4 : big ? 1.4 : 1);
    let off = 9;
    for (const { normal: n, at } of cuts) off = min(off, (o.x - at.x) * n.x + (y - at.y) * n.y + (o.z - at.z) * n.z);
    if (off > (big ? 1.6 : 1.2)) return undefined;
    // On your side of it. A trunk or a mast may have gone with the wall: whoever stands behind that is not there, unless your own head sees them.
    if (off >= 0) return this.airTo(this.camera.position, o, y) || this.airTo(FOOT.set(p.x, p.y + 1.4, p.z), o, y);
    if (this.nears(p, o)) return true;
    // Their middle and both shoulders.
    const far = hypot(o.x - p.x, o.z - p.z) || 1, [sx, sz] = [((o.z - p.z) / far) * 0.25, ((p.x - o.x) / far) * 0.25];
    return [0, 1, -1].some((w) => this.openTo(p, o.x + sx * w, y, o.z + sz * w));
  }
  /** Does nothing at all stand between here and their middle or one of their shoulders? */
  private airTo(from: THREE.Vector3, o: Player, y: number): boolean {
    const [dx, dy, dz] = [o.x - from.x, y - from.y, o.z - from.z], far = hypot(dx, dz) || 1, n = Math.ceil(hypot(far, dy) / 0.1);
    return [0, 1, -1].some((w) => {
      const [ex, ez] = [dx + (dz / far) * 0.25 * w, dz - (dx / far) * 0.25 * w];
      for (let i = 1; i < n; i++) {
        const [x, h, z] = [from.x + (ex * i) / n, from.y + (dy * i) / n, from.z + (ez * i) / n];
        if (near(x, z).some((q) => !q.bounce && gapTo(q, x, h, z) < 0)) return false;
      }
      return true;
    });
  }
  /** From your own head, past everything that stands. */
  private openTo(p: Player, x: number, y: number, z: number): boolean {
    const [dx, dy, dz] = [x - p.x, y - p.y - 1.4, z - p.z], n = Math.ceil(hypot(dx, dz) / 0.5);
    for (let i = 0; i <= n; i++) for (const o of near(p.x + (dx * i) / n, p.z + (dz * i) / n)) {
      const h = p.y + 1.4 + (dy * i) / n;
      if (!o.r && !o.thin && o.y0 < h && o.y1 > h && crosses(o, p.x, p.z, dx, dz)) return false;
    }
    return true;
  }
  /** Nobody wants to see somebody from within. But whoever could hit you is there until the lens is truly in them. */
  hides(p: Player | undefined, o: Player): boolean {
    if (!this.isIn(o)) return false;
    const { x, z } = this.camera.position;
    return !(p && this.gives && p.status === 'up' && o.role === 'killer' && hypot(x - o.x, z - o.z) > 0.5 && this.nears(p, o));
  }
  /** The way a blow goes (prowl.ts), and further than any. */
  private nears = (p: Player, o: Player): boolean => hypot(o.x - p.x, o.z - p.z) < 4.5 && canTouch(o, p);

  /** Behind something that is not drawn from here. */
  private gone(x: number, y: number, z: number): boolean {
    for (const f of this.faces) if (x * f.n.x + y * f.n.y + z * f.n.z - f.d < GONE && this.counts(f, x, y, z) > 0.3) return true;
    return false;
  }

  /** Which walls are not drawn from where it stands now, and how far the room goes behind each. */
  private cut(p: Player, fresh: boolean, dt: number): void {
    const { cuts, eye } = this;
    const old = cuts.splice(0);
    this.past = 0;
    if (this.inside || this.peep > 0.5 || p.status === 'ghost' || (this.apart && this.square > 0.5)) return;
    const D = (f: Face) => eye.x * f.n.x + eye.y * f.n.y + eye.z * f.n.z - f.d;
    const gone = this.faces.filter((f) => f.e > 0.05 && D(f) < GONE && this.counts(f, eye.x, eye.y, eye.z) > 0.3).sort((a, b) => D(a) - D(b));
    // Of two that look the same way the nearer one to you takes the other along.
    const need = gone.filter((f) => !gone.some((g) => g !== f && g.n.dot(f.n) > 0.9999 && (g.d > f.d || (g.d === f.d && gone.indexOf(g) < gone.indexOf(f))))).slice(0, CUTS.most);
    for (const f of need) if (!f.roof) this.past = max(this.past, -D(f));
    for (const f of need) {
      const inset = this.inset(f);
      FOOT.set(p.x, p.y + 1.3, p.z);
      FOOT.addScaledVector(f.n, f.d + inset - FOOT.dot(f.n));
      const was = old.find((q) => q.normal.dot(f.n) > 0.99 && abs(q.normal.dot(q.at) - f.d - inset) < 0.35);
      const plane: Plane = { normal: f.n, at: FOOT.clone(), left: 1e3, right: 1e3, top: 1e3, bottom: 1e3, ends: [1e3, 1e3], high: 1e3 };
      const top = this.sky(p);
      if (!f.roof) {
        const open = this.opening(p, f, inset);
        const side = (way: number) => {
          const own = open[way > 0 ? 1 : 0];
          const [tx, tz] = [f.n.z * way, -f.n.x * way];
          // Another wall is gone there, and the look comes in from that side. The dark boards of this one end there in any case, or they would stand in the room.
          const g = need.find((q) => q !== f && q.n.x * tx + q.n.z * tz < -0.2);
          if (g) { const end = (FOOT.x * g.n.x + FOOT.z * g.n.z - g.d - this.inset(g)) / -(g.n.x * tx + g.n.z * tz); plane.ends[way > 0 ? 1 : 0] = end; if (end < own) return 1e3; }
          return own;
        };
        // Its own coordinates run along (n.z, -n.x), as in cut.ts.
        [plane.right, plane.left] = [side(1), side(-1)];
        // Never before yourself: where the look at you comes through is open.
        const [mine, off] = [D(f) - inset, p.x * f.n.x + p.z * f.n.z - f.d - inset];
        if (mine < 0 && off > 0) {
          const k = mine / (mine - off), u = (eye.x + (p.x - eye.x) * k - FOOT.x) * f.n.z - (eye.z + (p.z - eye.z) * k - FOOT.z) * f.n.x;
          if (plane.right < u + 0.3) plane.right = u + 0.3;
          if (plane.left < 0.3 - u) plane.left = 0.3 - u;
        }
        plane.top = need.some((g) => g.roof) ? 1e3 : top + 0.3 - FOOT.y;
        // Under the open sky what stands there is no higher than the wall that ends it.
        if (top >= 1e3) plane.high = open[2] + 0.3 - FOOT.y;
        plane.bottom = 1.6;
        // Opens as you walk past the end of a wall, closes at once.
        if (was && !fresh) for (const k of ['left', 'right'] as const) if (plane[k] > was[k]) plane[k] = min(plane[k], was[k] + max(was[k], 0.5) * 6 * dt + dt);
      }
      cuts.push(plane);
    }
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
  private ceiling(p: { x: number; z: number }, from: number, want: number, skip: Solid[], wide = 0.2): number {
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
      for (const t of round.tents) gap = min(gap, tentGap(t, x, y, z));
      for (const o of round.stones) gap = min(gap, stoneGap(o, x, y, z));
      if (gap < SKIN + 0.12) return max(0, d - 0.05);
    }
    return want;
  }

  /** How much air there is round a line behind you, at most half a metre. */
  private lane(from: THREE.Vector3, ax: number, az: number, fx: number, fy: number, fz: number, far: number, skip: Solid[]): number {
    let air = 0.5;
    for (let d = 0; d <= far && air > 0; d += 0.4) {
      const [x, y, z] = [from.x + ax - fx * d, from.y - fy * d, from.z + az - fz * d];
      for (const o of near(x, z)) if (isBig(o) && !skip.includes(o) && !this.yields(o)) air = min(air, gapTo(o, x, y, z));
      if (!this.gives) for (const o of this.panes) air = min(air, gapTo(o, x, y, z));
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
      for (const o of near(x, z)) if (isBig(o) && !skip.includes(o) && !this.yields(o)) gap = min(gap, gapTo(o, x, y, z));
      for (const s of round.stones) gap = min(gap, stoneGap(s, x, y, z));
      if (!this.gives) {
        for (const o of this.panes) gap = min(gap, gapTo(o, x, y, z));
        for (const r of this.roofs) gap = min(gap, roofGap(r, x, y, z));
        for (const t of round.tents) gap = min(gap, tentGap(t, x, y, z));
      }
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

  /** The wood of the pier is drawn and not solid. How far the camera has to rise so that none of it stands between it and your chest, and what
   *  share of the way it has to come nearer before what is too tall for that. Both grow with how much it is in the way, so nothing jumps. */
  private pastWood(p: Player, chest: number): [hop: number, draw: number] {
    const { eye } = this;
    const [ux, uz] = [eye.x - p.x, eye.z - p.z];
    const long = hypot(ux, uz);
    let [hop, draw] = [0, 0];
    if (long > 0.6) for (const o of round.wood) {
      const [dx, dz] = [o.x - p.x, o.z - p.z];
      const along = (dx * ux + dz * uz) / long;
      // Before you, beyond the camera, or beside the way to it.
      const aside = o.r - abs(dx * uz - dz * ux) / long;
      const much = smooth((along - 0.25) / 0.4) * smooth((long + o.r + 0.45 - along) / 0.35);
      if (!much || aside < -1.1) continue;
      const k = min(1, along / long);
      const at = chest + (eye.y - chest) * k;
      if (at > o.y1 + 0.3 || at < o.y0 - 0.3) continue;
      const need = (o.y1 + 0.25 - at) / k;
      if (o.y1 < PIER_SIZE.top + 2) hop = max(hop, much * smooth((aside + 0.55) / 0.4) * min(need, 1.5));
      else draw = max(draw, much * smooth((aside + 1.1) / 0.6) * smooth((along - 0.7) / 0.3) * smooth((at - o.y0 + 0.3) / 0.3) * clamp(1 - (along - o.r - 0.35) / long, 0, 0.8));
    }
    return [hop, draw];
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
    // Two looks, because each finds only what is close to it. And as you run, one at what will be there in a moment.
    const [ax, az] = [sin(yaw) * 1.3, cos(yaw) * 1.3];
    // Not in a house: posts stand on both sides there, and it would go from one to the other.
    const { pace } = this, runs = hypot(pace.x, pace.z) > 1.5 && this.indoors < 0.3;
    const found = [...near(eye.x + ax, eye.z + az), ...near(eye.x - ax, eye.z - az)];
    if (runs) for (const o of near(eye.x + pace.x * 0.3, eye.z + pace.z * 0.3)) if (!found.includes(o)) found.push(o);
    for (const o of found) for (const t of runs ? DODGES : NOW) {
      if (isBig(o) || o.bounce || skip.includes(o) || eye.y < o.y0 - 0.3 || eye.y > o.y1 + 0.3 || this.gone(o.x, eye.y, o.z)) continue;
      const [dx, dz] = [eye.x + pace.x * t - o.x, eye.z + pace.z * t - o.z];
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
    this.aside = this.sway('aside', most * way, by ? 8 : 4, fresh, dt);
    // Never through a wall. Asked for the whole way at once: asked for each step it would stop, start again and never rest.
    if (this.aside && !this.gone(eye.x, eye.y, eye.z)) this.aside = sign(this.aside) * min(abs(this.aside), this.beside(eye, sx * sign(this.aside), sz * sign(this.aside), max(most, abs(this.aside)), skip, true));
    eye.x += sx * this.aside;
    eye.z += sz * this.aside;
  }

  /** Air all round a point, at least so much. */
  /** While it works out your own eyes. */
  private mine = false;
  private clear(x: number, y: number, z: number, skip: Solid[]): boolean {
    if (this.gone(x, y, z)) return true;
    if (y < ground(x, z) + SKIN) return false;
    for (const o of near(x, z)) if (gapTo(o, x, y, z) < (this.mine && !o.r && isBig(o) && o.y1 > y && o.y0 < y ? FRAMES : SKIN) && !skip.includes(o)) return false;
    for (const o of movable) if (abs(o.x - x) < 2 && abs(o.z - z) < 2 && gapTo(o, x, y, z) < SKIN) return false;
    for (const o of this.panes) if (gapTo(o, x, y, z) < SKIN && !skip.includes(o)) return false;
    for (const r of this.roofs) if (roofGap(r, x, y, z) < SKIN) return false;
    for (const t of round.tents) if (tentGap(t, x, y, z) < SKIN) return false;
    for (const s of round.stones) if (stoneGap(s, x, y, z) < SKIN) return false;
    return true;
  }

  /** How much of the way out between the leaves you have your head, for the leaves. */
  get outlook(): number { return smooth((this.nested - 0.6) / 0.4); }

  /** The eye goes round the trunk to where you look out, never through it. */
  private round(eye: THREE.Vector3, k: number): void {
    const [ax, az] = [eye.x - this.bole.x, eye.z - this.bole.z];
    const [bx, bz] = [this.lookout.x - this.bole.x, this.lookout.z - this.bole.z];
    const from = Math.atan2(ax, az);
    let turn = Math.atan2(bx, bz) - from;
    turn -= Math.PI * 2 * Math.round(turn / (Math.PI * 2));
    // Straight behind it has to choose a side and keep to it.
    if (turn < -2.7) turn += Math.PI * 2;
    const [at, far] = [from + turn * k, hypot(ax, az) * (1 - k) + LOOKOUT * k];
    eye.set(this.bole.x + sin(at) * far, eye.y + (this.lookout.y - eye.y) * k, this.bole.z + cos(at) * far);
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
    const thrown = p.limp > 0;
    const turns = thrown !== this.lay;
    this.tumble(p, pose.yaw, fresh, dt);
    this.faceOf(world, p, pose.pitch, dt);
    const low = thrown || p.pose === Pose.dive || p.pose === Pose.slide || p.status === 'down';
    const high = low ? (thrown ? (big ? 0.6 : 0.42) : 0.5) : p.pose === Pose.low ? 0.72 : p.guise === SUNK ? 0.5 - p.y : p.pose === Pose.swim ? 1.36 : p.pose === Pose.barrel ? 1.8 : big ? 2.3 - 2.05 * sunk(p.under ?? 0) : 1.5;
    this.high = fresh ? high : this.high + (high - this.high) * ease(thrown ? 7 : this.rises ? 5 : 12, dt);
    // Stairs lift you in steps, and your eyes glide after. A slope takes them along at once.
    const rose = p.y - this.lastY;
    this.lastY = p.y;
    // Pulling yourself up starts and ends softly, and lying down or getting up moves your feet, not your eyes.
    const most = turns || climbing(p) ? 0 : p.grounded ? min(0.1, (0.75 * p.speed + 0.7) * dt) : 1e3;
    // A riser moves the feet all at once. Absorb the whole step, then catch up with a critically
    // damped spring. Letting even one frame of slope speed through gave a kick on every stair.
    if (fresh) this.step = this.stepSpeed = 0;
    else {
      // Keep following a fall into the landing, before the knees take the weight.
      if (p.grounded && this.fell < -2) this.step += clamp(rose, -most, most) - rose;
      else this.step -= rose * (most ? smooth(abs(rose) / most - 1) : 1);
      const rate = 26, decay = exp(-rate * dt);
      const change = (this.stepSpeed + rate * this.step) * dt;
      this.step = clamp((this.step + change) * decay, -0.8, 0.8);
      this.stepSpeed = (this.stepSpeed - rate * change) * decay;
    }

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
    // Whoever pulls themselves up leans back, or the wall behind it would fill the picture.
    this.climbed = climbing(p) ? 0 : this.climbed + dt;
    this.shy = fresh ? 0 : this.shy + (((this.climbed < 0.7 || this.walled) && !big ? 1 : 0) - this.shy) * ease(this.climbed ? 3 : 9, dt);
    const ahead = (big ? 0.38 : 0.24) - 0.36 * this.shy + (sway ? body?.kick?.ahead ?? 0 : 0);

    // Over a friend's shoulder: behind their head and a little to its left, and their steps are yours.
    const porter = p.status === 'down' && p.heldBy >= 0 ? world.players[p.heldBy] : undefined;
    if (p.status !== 'down') this.pull = 0;
    this.pull += (porter ? porter.speed * 3.4 : p.status === 'down' ? p.speed * 4.2 : 0) * dt;
    const pace = !sway ? 0 : porter ? min(1, porter.speed / 3) * 0.04 : p.status === 'down' && !thrown ? min(1, p.speed) * 0.035 : 0;
    this.haul += (pace - this.haul) * ease(6, dt);
    const drag = this.haul * (abs(sin(this.pull)) - 0.6);

    // Whoever stands nose to nose with you must not end up inside your head.
    let [px, py, pz] = [0, 0, 0];
    let stoop = 0;
    // Only while he strikes. Walking past somebody never steers his view.
    this.struck = p.windup > 0 ? 0 : this.struck + dt;
    for (const o of world.players) {
      if (o === p || o === porter || o.status !== 'up' || o.hiding >= 0 || p.status === 'ghost') continue;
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

    const y = p.y + this.step + this.high + bounce + drag + push.y - (porter ? 0.12 : 0) + (p.pose === Pose.swim ? swell(p.x, p.z, time) : 0);
    const chest = p.y + (this.high < 1 ? 0.32 : big ? 1.5 : 0.9);
    HEAD.set(p.x, chest, p.z);
    // Up to the head first, under whatever hangs there. Then forward to the eyes.
    const skip = this.around(p, chest);
    NECK.set(p.x, p.status === 'ghost' ? y : this.ceiling(p, min(chest, y), y, skip), p.z);
    // Pulled up over an edge, your chest goes right through it. Your eyes go round.
    if (skip.length && p.hiding < 0) this.out(NECK);
    else this.free(HEAD, NECK, p, skip);
    // Nearer to the middle on an upright phone, or their head would be outside the narrow picture.
    const past = this.camera.aspect < 1 ? 0.17 : 0.34;
    if (porter) OWN.set(NECK.x - sin(porter.yaw) * 0.62 + cos(porter.yaw) * past, NECK.y, NECK.z - cos(porter.yaw) * 0.62 - sin(porter.yaw) * past);
    else OWN.set(NECK.x + sin(pose.yaw) * ahead + cos(pose.yaw) * aside + push.x, NECK.y, NECK.z + cos(pose.yaw) * ahead - sin(pose.yaw) * aside + push.z);
    this.walled = this.shy > 0.3 && !this.clear(NECK.x + sin(pose.yaw) * 0.24, NECK.y, NECK.z + cos(pose.yaw) * 0.24, NONE);
    const kept = this.free(NECK, OWN, p, skip);
    if (skip.length && p.hiding < 0 && !this.clear(OWN.x, OWN.y, OWN.z, NONE)) this.out(OWN);
    // Back out slowly, so a post beside you is no blow on the nose.
    this.ahead = fresh ? kept : min(kept, this.ahead + dt * 5);
    if (this.ahead < kept) OWN.lerpVectors(NECK, OWN, this.ahead / kept);
    // Lifted up or let down, your eyes go there. They are not simply there.
    const has = porter ? p.heldBy : -1;
    if (has !== this.held) this.glides = 1.5;
    this.held = has;
    const way = OWN.distanceTo(this.saw), far = (8 + hypot(p.vx, p.vy, p.vz)) * dt;
    if (this.glides > 0 && !fresh && this.back < 1 && way > far) OWN.lerpVectors(this.saw, OWN, far / way);
    // Over once it has caught up; the first moments wait for a body that a guest sees move a little later.
    this.glides = way <= far && this.glides < 1.25 ? 0 : this.glides - dt;
    this.saw.copy(OWN);
    // Never under the ground or the sea, however you are thrown.
    const bed = ground(OWN.x, OWN.z);
    const sea = bed < 0 ? max(0, swell(OWN.x, OWN.z, time)) : -99;
    // Between the water and the planks of a pier there is less room.
    OWN.y = max(OWN.y, bed + 0.2, sea + (sea > -9 && !this.clear(OWN.x, sea + 0.22, OWN.z, NONE) ? 0.1 : 0.22));
    // Swimming, the water just ahead and on both sides must not rise before them either. Up at once, down gently.
    let clear = 0;
    if (p.pose === Pose.swim && p.guise !== SUNK && this.clear(OWN.x, OWN.y + 0.4, OWN.z, NONE)) {
      const [fx, fz] = [sin(pose.yaw), cos(pose.yaw)];
      for (const [on, side] of WAVE_AT) clear = max(clear, swell(OWN.x + fx * on + fz * side, OWN.z + fz * on - fx * side, time) + 0.3 - OWN.y);
    }
    this.bob = fresh ? clear : this.bob + (clear - this.bob) * ease(clear > this.bob ? 30 : 7, dt);
    OWN.y += this.bob;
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
    const from = this.square > 0.5 ? 0.3 : (!this.gives ? this.zoom : max(0.3, ((p.x - eye.x) * sin(yaw) + (p.z - eye.z) * cos(yaw)) / max(0.3, flat))) + 0.9;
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
      if (this.gone(x, y, z)) gap = 0.3;
      else for (const o of near(x, z)) if (!o.bounce) gap = min(gap, gapTo(o, x, y, z));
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

  /** The dot above the middle, by moving the picture and not the view: straight lines stay straight, and what one aims at stays under it. Before a lock and in your own eyes it is in the middle. */
  private raise(still: boolean): void {
    const { camera: cam } = this;
    const high = still ? 0 : FRAME.high * this.back * (1 - smooth(this.square)) * (1 - this.peep);
    // The reel, the show and the last picture have a place of their own for it.
    if (high === DOT.high && (!high || cam.view?.enabled)) return;
    DOT.high = high;
    if (high) cam.setViewOffset(cam.aspect, 1, 0, high, cam.aspect, 1);
    else cam.clearViewOffset();
  }

  private point(p: Player, pose: CameraPose, body: Pick<Person, 'cycle' | 'kick'> | undefined, dip: number, dt: number, time: number): void {
    const { camera: cam, back } = this;
    const sway = swaying();
    // Running widens the view a touch.
    this.rush += ((p.speed > RUNS && p.status === 'up' && sway ? 1 : 0) - this.rush) * ease(4, dt);
    // Upright phones show little to the sides, so they get more above and below.
    this.snug += (smooth((2.4 - this.off) / 1.1) * this.indoors - this.snug) * ease(3, dt);
    const wide = min(FRAME.tall ? 106 : 100, (cam.aspect < 1 ? settings.fov + 6 + (FRAME.wide + 10 * FRAME.tall * this.snug) * back * (1 - smooth(this.square)) * (1 - this.peep) + (this.apart ? 18 * smooth(this.square) : 0) : settings.fov - 12 * back) + this.rush * 4 + (this.gives ? 6 * back * this.indoors : 0));
    const fov = wide * (1 - NARROWER * this.sight);
    this.slow = Math.tan((fov * Math.PI) / 360) / Math.tan((wide * Math.PI) / 360);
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
    TURN.set(-tilt - (sway ? this.bend : 0) - (this.stoop + this.reel.x - this.brow) * (1 - back) - (kick?.pitch ?? 0) + sin(time * 53 + 1) * jolt * 0.22, pose.yaw + this.swing * smooth(this.square) * back + Math.PI + sin(time * 41) * jolt * 0.22,
      (this.lean + this.reel.y + sin(this.pull) * this.haul * 0.45 + (kick?.roll ?? 0) + sin((body?.cycle ?? 0) * Math.PI * 2 - 0.35) * 0.0035 * this.gait) * (1 - back) + sin(time * 37) * jolt * 0.25, 'YXZ');
    cam.quaternion.setFromEuler(TURN);
  }
}

const NONE: Solid[] = [];
const [BACK, FOOT] = [new THREE.Vector3(), new THREE.Vector3()];
/** Where it looks for what you run past: so many seconds ahead. */
const [SOON, LATER] = [[0.12, 0.24, 0.36], [0.12, 0.24, 0.36, 0.48]];
const AHEAD = new THREE.Vector3();
const [NOW, DODGES] = [[0], [0, 0.12, 0.24, 0.36]];
/** Shares of the usual distance to your side that it tries. */
const SHARES = [1, 0.55, 0.1, -0.5];
/** Where a swimmer's eyes look for the wave: metres ahead and aside. */
const WAVE_AT = [[0, 0], [0.45, 0], [0.25, 0.35], [0.25, -0.35]] as const;
const [SHOULDER, HEAD, NECK, OWN] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
const TURN = new THREE.Euler();
