/**
 * The animals of the island. They are only for looks: nothing here is part of the match or sent to anyone.
 *
 * They must never give anybody away. So they notice you, and other people only while you can plainly see
 * those people yourself (see `noticed`). They never look at who has which role, who is hiding, or anything
 * your own screen does not show. Bushes and other hiding places never hold any animals either.
 */
import * as THREE from 'three';
import { Pose, RUNS } from '../sim/move';
import type { Player, World } from '../sim/game';
import { Moths } from '../sim/moths';
import {
  BLOCKS, BOAT, DECOR, HIDING_SPOTS, LAMPS, LAVA, MAP, PIER, PIER_SIZE, PLACES, ROOFS, STREAMS,
  clamp, clearLine, isBlocked, landHeight, makeRng, noise, pavedAt, pierPoint, roofAt, smooth, solidsAt, walled, type Decor, type Vec2,
} from '../sim/island';
import { BEASTS, type Beast } from './beasts';
import { beastOf, crafted } from './crafts';
import { hide } from './hide';
import { Flutter, GLASS } from './flutter';
import { MARK, Marks, MOTE, Motes } from './motes';
import { Row, minded, rowsOf } from './perches';
import { Probe } from './probe';
import { swell } from './sea';
import { LEVEL, quality } from './quality';
import { PLAIN } from './surface';

const { PI, abs, ceil, atan2, cos, exp, hypot, max, min, sin } = Math;
const TAU = PI * 2;
const wrap = (a: number) => a - TAU * Math.round(a / TAU);
const ease = (rate: number, dt: number) => 1 - exp(-rate * dt);

/** How many of each can be drawn at once, and from how far. */
const MOST: Record<Beast, number> = { crab: 8, owl: 4, parrot: 3, gull: 8, frog: 7, rat: 4, bat: 20, monkey: 3, dragonfly: 6, fish: 2, liana: 12, pad: 14 };
const SEEN: Record<Beast, number> = { crab: 32, owl: 44, parrot: 36, gull: 64, frog: 26, rat: 24, bat: 75, monkey: 52, dragonfly: 26, fish: 46, liana: 46, pad: 30 };
/** Round shadow under the ones that sit or walk. */
const SHADOW: Partial<Record<Beast, number>> = { crab: 0.44, owl: 0.26, parrot: 0.2, gull: 0.24, frog: 0.25, rat: 0.2 };

interface Person extends Vec2 {
  y: number;
  /** Metres a second. */
  speed: number;
  /** Which way they look, and what they are doing. */
  aim: number;
  low: boolean;
  air: boolean;
  lamp: boolean;
  /** Everyone can see who that is. */
  killer: boolean;
}

export class Animal {
  x = 0;
  y = 0;
  z = 0;
  yaw = 0;
  pitch = 0;
  roll = 0;
  /** Stretch up and down, for landing and breathing. */
  tall = 1;
  size = 1;
  state = 'idle';
  /** Seconds in this state, and until something happens. */
  t = 0;
  wait = 0;
  shown = true;
  joints = new Float32Array(8);
  tint = new THREE.Color(1, 1, 1);
  home: Vec2 & { y: number };
  from = new THREE.Vector3();
  to = new THREE.Vector3();
  way = 0;
  speed = 0;
  /** How deep in the sand. */
  deep = 0;
  /** Steps taken, for the legs. */
  stride = 0;
  /** How upset it is. */
  fuss = 0;
  /** Seconds until it catches a neighbour's fright. */
  alarm = 0;
  /** How quiet it keeps, from 0 to 1, when the island holds its breath. */
  still = 0;
  /** Speed of the stretching, and of a sway. */
  squash = 0;
  lean = 0;
  next = 0;
  /** The lily pad under a frog. */
  seat?: Animal;
  taken = false;
  /** The gulls beside this one. */
  row?: Row;
  fly = new THREE.Vector3();
  private rush = new Float32Array(8);
  /** For pictures: stay put. */
  held = false;
  blinkAt = 0;

  constructor(readonly kind: Beast, x: number, y: number, z: number, readonly seed: number) {
    this.home = { x, y, z };
    Object.assign(this, { x, y, z });
    this.yaw = seed * TAU;
    this.wait = seed * (kind === 'owl' || kind === 'parrot' ? 0.5 : 4);
    this.blinkAt = seed * 5;
  }

  become(state: string, wait = 0): void {
    this.state = state;
    this.t = 0;
    this.wait = wait;
  }

  /** Turn joint `i` (1 to 8) towards a value. */
  bend(i: number, to: number, k = 1): void {
    this.joints[i - 1] += (to - this.joints[i - 1]) * k;
  }

  /** The same with weight: it speeds up, goes a little too far and settles. */
  spring(i: number, to: number, stiff: number, drag: number, dt: number): void {
    const { joints, rush } = this;
    for (let k = 0; k < 2; k++) {
      rush[i - 1] = (rush[i - 1] + ((to - joints[i - 1]) * stiff * dt) / 2) / (1 + (drag * dt) / 2);
      joints[i - 1] += (rush[i - 1] * dt) / 2;
    }
  }

  set(i: number, to: number): void {
    this.joints[i - 1] = to;
    this.rush[i - 1] = 0;
  }

  stretch(to: number, stiff: number, drag: number, dt: number): void {
    this.squash = (this.squash + (to - this.tall) * stiff * dt) / (1 + drag * dt);
    this.tall = clamp(this.tall + this.squash * dt, 0.45, 1.5);
  }
}

interface Watch {
  you: Person;
  /** You a quarter of a second ago. */
  before: Person;
  /** You, and everyone you can plainly see. */
  noticed: Person[];
  dt: number;
  time: number;
  dice: () => number;
}

const nearest = (a: Vec2, list: Person[]): [Person | undefined, number] => {
  let [best, d] = [undefined as Person | undefined, Infinity];
  for (const p of list) {
    const e = hypot(p.x - a.x, p.z - a.z);
    if (e < d) [best, d] = [p, e];
  }
  return [best, d];
};

/** A flying hop from one place to another. Returns true at the end. */
function leap(a: Animal, long: number, high: number): boolean {
  const t = min(1, a.t / long);
  a.x = a.from.x + (a.to.x - a.from.x) * t;
  a.z = a.from.z + (a.to.z - a.from.z) * t;
  a.y = a.from.y + (a.to.y - a.from.y) * t + 4 * high * t * (1 - t);
  return t >= 1;
}

function blink(a: Animal, dt: number, dice: () => number, shut = 0): void {
  a.blinkAt -= dt;
  if (a.blinkAt < 0) a.blinkAt = 1.5 + dice() * 5;
  a.bend(8, a.blinkAt < 0.13 ? 1 : shut, ease(45, dt));
}

// --- Crabs ---------------------------------------------------------------------------------------------

const sandy = (x: number, z: number) => {
  const h = landHeight(x, z);
  return h > 0.4 && h < 1.75 && !solidsAt(x, z).some((o) => hypot(o.x - x, o.z - z) < (o.r || max(o.hx, o.hz)) + 0.5 && o.y1 > h);
};

/** Walk up to one and it puts its fists up and boxes, backing away. Run at one and it bolts and digs itself in. */
function crab(a: Animal, { noticed, dt, time, dice }: Watch, toss: (x: number, z: number, size: number, y: number) => void): void {
  const [who, d] = nearest(a, noticed);
  // One that runs sets off its neighbours, a moment later.
  const caught = a.alarm > 0 && (a.alarm -= dt) <= 0;
  // It sets off nobody else in turn, or the whole beach would dig in.
  if (caught) a.alarm = -1;
  const bolt = who && (caught || d < 1.5 || (who.speed > RUNS && d < 6.5) || (who.killer && d < 10));
  const still = a.still > 0.5;
  let go = 0;
  let [left, right] = [0.12 + 0.1 * sin(time * 1.3 + a.seed * 9), 0.2 + 0.12 * sin(time * 1.1 + a.seed * 5)];
  let nip = 0.12 + 0.1 * max(0, sin(time * 2.1 + a.seed * 20));
  let stalks = sin(time * 0.9 + a.seed * 12) * 0.12;
  let shut = 0;
  // It walks round to face you, as fast as its legs can.
  let round = 0;
  const face = (rate: number) => {
    if (!who) return;
    round = clamp(wrap(atan2(who.x - a.x, who.z - a.z) - a.yaw) * rate, -7, 7);
    a.yaw += round * dt;
  };
  const up = a.state === 'idle' || a.state === 'scuttle' || a.state === 'box';
  if (a.state === 'idle') {
    a.deep += (0 - a.deep) * ease(7, dt);
    // Now and then it waves its big claw at nobody.
    if (a.seed > 0.4 && sin(time * 0.31 + a.seed * 30) > 0.72) right = 0.9 + 0.55 * sin(time * 7);
    if (a.t > a.wait && !still) {
      a.way = dice() < 0.5 ? -1 : 1;
      a.become('scuttle', 0.4 + dice() * 1.1);
      a.speed = 0.9 + dice() * 0.9;
    }
  } else if (a.state === 'scuttle') {
    go = a.speed;
    if (a.t > a.wait) a.become('idle', 0.6 + dice() * 3.5);
  } else if (a.state === 'box') {
    // Fists up. Jabs with one and then the other, hopping from side to side, and gives ground.
    face(8);
    a.deep += (0 - a.deep) * ease(7, dt);
    const beat = a.t * 4.2 + a.seed * 9;
    a.way = sin(beat * 0.5) > 0 ? 1 : -1;
    go = who && d < 2.3 ? 1.5 : 0.85 * abs(cos(beat * 0.5));
    // A few quick ones, then it keeps its guard up and only jabs now and again.
    const jab = (k: number) => (a.t < 2.3 || (a.t + a.seed * 3) % 2.7 < 0.9 ? max(0, sin(beat + k)) ** 6 : 0);
    left = 1.05 - 0.75 * jab(0);
    right = 1.2 - 0.85 * jab(PI);
    nip = 0.5 * max(jab(0), jab(PI)) + 0.15;
    stalks = -0.12;
    // A lantern in its face: one claw goes up over its eyes.
    const lit = who?.lamp && d < 3.6;
    a.fuss = clamp(a.fuss + (lit ? dt * 5 : -dt), 0, 1);
    if (lit) {
      // It flinches first.
      // Then it peeps out from under its claw, now and again.
      const peep = smooth(sin(a.t * 2.1 + a.seed * 9) * 3 - 1.4);
      [left, right, nip, shut] = [0.5 + 0.06 * sin(a.t * 23), 0.42 + 0.9 * peep + 0.03 * sin(a.t * 31), 0.25 * peep, 0.6 - 0.55 * peep];
      go = a.fuss < 1 ? 2.6 : 0;
      stalks = 0.35;
    }
    if (d > 5.2 || !who) a.become('idle', 0.8);
  } else if (a.state === 'flee') {
    go = 3.8 * smooth(a.t / 0.12);
    left = right = 1.15;
    if (a.t > a.wait) a.become('dig');
  } else if (a.state === 'dig') {
    // Turn round to face whoever it is, wriggle down, and pull the claws in last.
    face(9);
    a.yaw += sin(a.t * 38) * 0.05;
    left = right = max(-0.5, 1.15 - 9 * a.t);
    nip = 0;
    // Down in three jerks, and sand flies at each.
    const was = a.deep;
    a.deep = min(1, max(a.deep, 0.3 * smooth((a.t - 0.12) / 0.17) + 0.33 * smooth((a.t - 0.45) / 0.17) + 0.37 * smooth((a.t - 0.78) / 0.17)));
    a.roll += cos(a.t * 30) * 5 * (1 - a.deep * 0.5) * dt;
    if ((was < 0.06 && a.deep >= 0.06) || (was < 0.36 && a.deep >= 0.36) || (was < 0.69 && a.deep >= 0.69)) toss(a.x, a.z, 0.55 * a.size, landHeight(a.x, a.z));
    if (a.t > 1.2) a.become('under', 4 + dice() * 5);
  } else {
    // Only the eyes stick out, until you come right up to them.
    const hide = (who && d < 2.4) || still;
    a.deep += ((hide ? 1.45 : a.t > 1.2 ? 0.9 : 1.2) - a.deep) * ease(hide ? 13 : 3, dt);
    left = right = -0.5;
    nip = 0;
    if ((who && d < 6.5) || still) a.t = min(a.t, 2);
    if (a.t > a.wait) a.become('idle', 1);
  }
  if (up && bolt) {
    const out = atan2(a.x - who.x, a.z - who.z) + (dice() - 0.5) * 0.8;
    a.way = abs(wrap(out - PI / 2 - a.yaw)) < abs(wrap(out + PI / 2 - a.yaw)) ? 1 : -1;
    a.from.x = out - (a.way * PI) / 2;
    // Only a run or the killer frightens the neighbours too.
    if (!caught) a.alarm = who.speed > RUNS || who.killer ? 0 : -1;
    a.become('flee', 0.6 + dice() * 0.5);
  } else if (up && still) {
    a.become('dig');
    a.t = 0.35;
  } else if (up && a.state !== 'box' && who && d < 4.4) a.become('box');
  if (a.state === 'flee') a.yaw += wrap(a.from.x - a.yaw) * ease(14, dt);
  if (go && a.held === false) {
    // Sideways, as crabs do. A boxer also steps back.
    const m = a.yaw + (a.way * PI) / 2 + (a.state === 'box' && d < 2.3 ? a.way * 1.1 : 0);
    const [nx, nz] = [a.x + sin(m) * go * dt, a.z + cos(m) * go * dt];
    if (sandy(nx + sin(m) * 0.3, nz + cos(m) * 0.3) && hypot(nx - a.home.x, nz - a.home.z) < 9) [a.x, a.z] = [nx, nz];
    else if (a.state === 'flee') a.become('dig');
    else if (a.state !== 'box') {
      a.way *= -1;
      a.yaw += (dice() - 0.5) * 1.4;
    }
  }
  const walks = go || abs(round) > 1;
  a.stride += (go * 8 * (a.way || 1) + (go ? 0 : round * 4.5)) * dt;
  const pace = a.stride + a.seed * 9;
  a.spring(1, walks ? sin(pace) * 0.42 : 0, 420, 34, dt);
  a.bend(2, walks ? max(0, cos(pace)) * 0.5 : 0, ease(24, dt));
  a.bend(3, walks ? max(0, -cos(pace)) * 0.5 : 0, ease(24, dt));
  a.spring(4, left, 190, 14, dt);
  a.spring(5, right, 130, 11, dt);
  a.bend(6, nip, ease(20, dt));
  // The eyes swing on their stalks when it stops.
  a.spring(7, stalks - (a.deep > 0.6 ? 0.1 : 0), 90, 7, dt);
  // It lies along the slope, so every foot is on the sand.
  const slope = (landHeight(a.x + cos(a.yaw) * 0.3, a.z - sin(a.yaw) * 0.3) - landHeight(a.x - cos(a.yaw) * 0.3, a.z + sin(a.yaw) * 0.3)) / 0.6;
  a.roll += (slope + (go ? sin(pace) * 0.04 - a.way * min(0.1, go * 0.03) : 0) - a.roll) * ease(12, dt);
  a.y = landHeight(a.x, a.z) + (go ? abs(sin(pace)) * 0.02 : 0) - 0.02 - a.deep * 0.4 * a.size;
  a.pitch = (a.state === 'box' ? -0.13 : 0) - (landHeight(a.x + sin(a.yaw) * 0.3, a.z + cos(a.yaw) * 0.3) - landHeight(a.x - sin(a.yaw) * 0.3, a.z - cos(a.yaw) * 0.3)) / 0.6;
  blink(a, dt, dice, a.state === 'under' && still ? 1 : shut);
}

// --- Birds that watch you ----------------------------------------------------------------------------------

/**
 * The owl's head goes right round after you. A lantern makes its eyes shrink to dots, running makes it puff up,
 * and when the island goes quiet it pulls itself thin, like a broken branch.
 */
function owl(a: Animal, { you, dt, time, dice }: Watch): void {
  const [dx, dz] = [you.x - a.x, you.z - a.z];
  const d = hypot(dx, dz);
  const reach = 2.75;
  let look = a.way;
  let nod = 0.08;
  if (a.still > 0.1) {
    // It looks at you and nowhere else, so nobody takes it for a signpost.
    a.way = clamp(wrap(atan2(dx, dz) - a.yaw), -reach, reach);
    a.t = 0;
  } else if (d < 26) {
    look = wrap(atan2(dx, dz) - a.yaw);
    // The head only goes so far round. Then it has to whip all the way back the other way.
    if (abs(look) > reach) look = Math.sign(a.joints[0] || 1) * reach;
    nod = clamp(atan2(a.y + 0.5 - you.y - 1.4, d), -0.3, 0.75);
    // It turns in short, sudden moves, a little behind you.
    if (abs(look - a.way) > 0.13 && a.t > a.wait) {
      a.way = look;
      a.t = 0;
      a.wait = 0.22 + dice() * 0.35;
    }
  } else if (a.t > a.wait) {
    a.way = (dice() - 0.5) * 3.4;
    a.t = 0;
    a.wait = 1.5 + dice() * 4;
  }
  const near = smooth((7 - d) / 3);
  const puff = you.speed > RUNS && d < 11 ? 1 : 0;
  a.fuss += (puff - a.fuss) * ease(puff ? 9 : 0.9, dt);
  const fuss = a.fuss * (1 - a.still);
  // All clear: it sinks back at once, shakes its feathers out and blinks.
  if (a.still - a.from.x > dt * 0.5) a.from.y = 1;
  else if (a.from.y && a.still < a.from.x && a.still < 0.85) [a.from.y, a.speed, a.blinkAt] = [0, 1.1, 0.12];
  a.from.x = a.still;
  a.speed = max(0, a.speed - dt);
  const shake = a.speed > 0 && a.speed < 0.75 ? sin((0.75 - a.speed) / 0.75 * PI) : 0;
  const glare = you.lamp ? smooth((9 - d) / 4) : 0;
  a.spring(1, a.way, 210, 19, dt);
  a.spring(2, nod * (1 - a.still) - fuss * 0.1, 120, 13, dt);
  a.spring(3, near * 0.1 + fuss * (0.75 + 0.05 * sin(time * 31)) + shake * (0.35 + 0.15 * sin(time * 42)), 130, 11, dt);
  a.bend(6, sin(time * 0.7 + a.seed * 9) * 0.08 - fuss * 0.4, ease(8, dt));
  a.bend(7, clamp(glare * 0.68 - fuss * 0.25 + a.still * 0.7, -0.25, 0.7), ease(a.still > 0.1 ? 14 : 6, dt));
  a.pitch += (near * 0.12 + fuss * 0.2 - a.pitch) * ease(6, dt);
  // Stands on one foot and then the other when it has been stared at for long.
  a.roll = sin(time * 0.5 + a.seed * 20) * 0.03 * (1 - a.still);
  // Frightened, it shoots up in a moment and then does not move at all, eyes wide.
  a.roll += sin(time * 42) * 0.09 * shake;
  const thin = a.from.y ? smooth(a.still / 0.35) : 0;
  a.stretch(1 + 0.22 * thin - 0.1 * fuss - 0.07 * shake + sin(time * 1.6 + a.seed * 9) * 0.012 * (1 - thin), 120 + 260 * thin, 11 + 12 * thin, dt);
  if (thin > 0.5) a.blinkAt = max(a.blinkAt, 1);
  blink(a, dt, dice, thin ? -0.1 * thin : glare * 0.3);
}

/** The parrot does what you do: ducks when you duck, hops when you jump, trots on the spot when you walk. */
function parrot(a: Animal, { you, before, dt, time, dice }: Watch): void {
  const [dx, dz] = [you.x - a.x, you.z - a.z];
  const d = hypot(dx, dz);
  const copy = d < 16 && a.still < 0.5 ? 1 : 0;
  const look = d < 24 ? wrap(atan2(dx, dz) - a.yaw) : sin(time * 0.4 + a.seed * 9) * 1.2;
  // It shuffles round when you go behind its back.
  if (copy && abs(look) > 1.7) a.yaw += Math.sign(look) * 2.2 * dt * abs(sin(time * 9));
  if (a.t > a.wait) {
    a.way = clamp(look, -1.9, 1.9);
    a.t = 0;
    a.wait = 0.12 + dice() * 0.5;
  }
  // It copies a moment late, and gathers itself before it jumps.
  if (a.lean > 0) {
    a.lean -= dt;
    if (a.lean <= 0) [a.speed, a.squash] = [2.3, 2.5];
  } else if (copy && before.air && a.stride <= 0 && a.speed === 0) a.lean = 0.12;
  if (a.lean <= 0) a.speed -= 9 * dt;
  a.stride = max(0, a.stride + a.speed * dt);
  if (a.stride === 0) {
    if (a.speed < -0.5) a.squash = -4.2;
    a.speed = 0;
  }
  const duck = copy && before.low ? 1 : 0;
  a.deep += (duck - a.deep) * ease(16, dt);
  a.y = a.home.y + a.stride - a.deep * 0.06;
  const trot = copy * clamp(before.speed / 4, 0, 1.6);
  const step = time * (before.speed > RUNS ? 22 : 14);
  a.spring(1, a.still > 0.5 ? a.joints[0] : a.way, 320, 21, dt);
  a.spring(2, (d < 10 ? 0.15 : 0) + duck * 0.3 + trot * 0.2 * sin(step), 200, 16, dt);
  a.spring(3, a.stride > 0 ? 1.1 + sin(time * 45) * 0.5 : before.speed > RUNS ? copy * 0.22 : 0, 260, 17, dt);
  a.bend(6, a.stride > 0 ? 0.8 : sin(time * 0.9 + a.seed * 9) * 0.1 - trot * 0.12 * sin(step) + duck * 0.35, ease(18, dt));
  a.y += trot * 0.04 * abs(sin(step * 0.5));
  a.roll = trot * 0.17 * sin(step * 0.5);
  a.stretch(a.lean > 0 ? 0.76 : duck ? 0.78 : 1 - 0.18 * a.still + trot * 0.05 * sin(step), a.lean > 0 ? 500 : 210, 13, dt);
  blink(a, dt, dice, a.still * 0.5);
}

// --- Gulls ----------------------------------------------------------------------------------------------------

const FOLD = 1.62;
/** Asleep on a post. It opens one eye for whoever comes near, and goes up with its whole row (perches.ts). */
function gull(a: Animal, { noticed, dt, time, dice }: Watch): void {
  const [who, d] = nearest(a, noticed);
  const level = who && abs(who.y - a.home.y) < 5;
  let [fold, roll, turn, nod, shut, legs, tall] = [FOLD, -1.15, 0, 0, 0, 0, 1];
  const row = a.row!;
  if (a.alarm > 0 && a.state !== 'away' && a.state !== 'crouch' && (a.alarm -= dt) <= 0) a.become('crouch', 0.24);
  if (a.state === 'idle') {
    // Head sunk right down on its back.
    [turn, nod, shut] = [a.seed > 0.5 ? 1.2 : -1.2, 0.34, 1];
    tall = 0.84 + sin(time * 1.4 + a.seed * 9) * 0.025;
    if (level && d < (who.speed > RUNS ? 10 : 7.5)) a.become('awake', 1.6 + dice());
  } else if (a.state === 'awake') {
    if (who) turn = clamp(wrap(atan2(who.x - a.x, who.z - a.z) - a.yaw), -2.4, 2.4);
    nod = 0.12;
    // It leans to look at you, then shuffles on the spot.
    tall = 1.06;
    a.roll = sin(a.t * 9) * 0.07 * max(0, 1 - a.t);
    if (d > 7 && a.t > a.wait + 2) a.become('idle');
  } else if (a.state === 'crouch') {
    // Down first, then up.
    [tall, fold, roll] = [0.66, 0.5, 0.7];
    if (a.t > a.wait) {
      a.alarm = 0;
      // All of a row turn the same way round, each at its own pace.
      a.way = row.way + (a.seed - 0.5) * 0.7;
      a.lean ||= a.size;
      a.speed = 8 + dice() * 3;
      a.become('away', a.speed + 2.1);
    }
  } else {
    // Out over the water in a wide loop, again and again, and down once it is quiet.
    const t = a.t;
    if (row.up && t > a.wait - 4.2) [a.wait, a.alarm] = [a.wait + a.speed, 0];
    const long = a.wait;
    const loop = clamp((t - 0.3) / a.speed, 0, (long - 2.1) / a.speed);
    const around = loop * TAU;
    // Low and close together, so it shows from the beach and between the trees.
    const wide = 8;
    const [fx, fz] = [sin(a.way), cos(a.way)];
    const out = wide * (1 - cos(around));
    const side = wide * 0.8 * sin(around);
    const [px, pz] = [a.x, a.z];
    a.x = a.home.x + fx * out + fz * side;
    a.z = a.home.z + fz * out - fx * side;
    const up = smooth(t / 3) * smooth((long - t) / 4);
    const beat = sin(t * 13);
    a.y = a.home.y + up * (4.6 + a.seed * 1.8) + max(0, sin(min(1, t / 0.7) * PI)) * 0.45 - beat * 0.05 * smooth(t);
    const moved = hypot(a.x - px, a.z - pz);
    if (moved > 0.002) {
      const heading = atan2(a.x - px, a.z - pz);
      a.roll += (clamp(wrap(heading - a.yaw) * -5, -0.6, 0.6) - a.roll) * ease(3, dt);
      a.yaw += wrap(heading - a.yaw) * ease(8, dt);
    }
    fold = 0;
    legs = 1.5;
    // One of them cries every few seconds, for as long as they are up.
    a.fuss = row.up && t > 3 && (t + a.seed * 24) % 24 < 0.5 ? 1 : 0;
    const glide = sin(t * 0.9) > 0.2 && t > 3 && t < long - 3;
    roll = glide ? 0.16 + sin(t * 2) * 0.05 : 0.2 + beat * 0.75;
    // Wings spread wide: larger than one would think of the ball on the post.
    a.size = a.lean * (1 + 0.35 * up);
    a.pitch = -0.4 * smooth(t / 0.3) * smooth((3 - t) / 2);
    // Legs out and wings back to brake.
    if (t > long - 0.8) [legs, a.pitch, roll] = [-0.3, -0.5 * smooth((t - long + 0.8) / 0.4), 0.6 + beat * 0.4];
    if (t >= long) {
      Object.assign(a, { ...a.home, roll: 0, pitch: 0, squash: -3 });
      a.fuss = 0;
      a.become('awake', 3);
    }
  }
  a.spring(1, turn, 110, 14, dt);
  a.spring(2, nod, 110, 14, dt);
  a.spring(3, roll, a.state === 'away' ? 900 : 160, a.state === 'away' ? 50 : 15, dt);
  a.spring(4, fold, 150, 17, dt);
  a.bend(5, legs, ease(8, dt));
  a.stretch(tall, 170, 13, dt);
  blink(a, dt, dice, shut);
}

// --- Frogs -----------------------------------------------------------------------------------------------------

/** How high the water stands at a spot: a stream or its pool, else the sea and the swamp, which are at nought. */
function waterAt(x: number, z: number): number {
  let [y, near] = [0, Infinity];
  for (const line of STREAMS) for (let i = 0; i < line.length; i++) {
    // It falls evenly from one point of the line to the next.
    const [p, q] = [line[i], line[i + 1] ?? line[i]];
    const [dx, dz] = [q.x - p.x, q.z - p.z];
    const t = clamp(((x - p.x) * dx + (z - p.z) * dz) / (dx * dx + dz * dz || 1), 0, 1);
    const d = hypot(p.x + dx * t - x, p.z + dz * t - z);
    if (d < near && d < (p.w + (q.w - p.w) * t) * 0.5 + 0.4) [y, near] = [max(0, p.y + (q.y - p.y) * t), d];
  }
  return y;
}

/** A singer with a throat like a balloon. It hops off from feet, sits and stares at a lantern, and falls silent when it should. */
function frog(a: Animal, w: Watch, pads: Animal[], mates: Animal[], ripple: (x: number, z: number, size: number, y?: number) => void): void {
  const { noticed, dt, time, dice } = w;
  const [who, d] = nearest(a, noticed);
  // `next` is the height of the water it is in or beside.
  const { seat } = a;
  const wet = !seat && landHeight(a.x, a.z) < a.next - 0.06;
  // Songs come in rounds, and stop at once.
  const song = max(0, sin(time * 0.8 + a.seed * 40)) > 0.35 && a.still < 0.3 && a.state === 'idle' && !wet ? sin(time * 5.5 + a.seed * 9) * 0.5 + 0.5 : 0;
  let tall = 1 + song * 0.05;
  if (a.state === 'hop') {
    const k = min(1, a.t / a.wait);
    const done = leap(a, a.wait, 0.5);
    // Legs trail out straight behind and swing forward again to land.
    const kick = sin(min(1, k * 1.15) * PI) ** 0.7;
    a.set(1, kick * 1.7);
    a.set(2, -kick * 2.5);
    a.set(4, kick * 0.9);
    a.pitch = -0.6 * cos(k * PI) * min(1, k * 8);
    tall = 1.12;
    if (done) {
      a.pitch = 0;
      a.squash = -4.6;
      a.next = waterAt(a.x, a.z);
      const splash = !seat && landHeight(a.x, a.z) < a.next - 0.06;
      if (seat) {
        // The pad goes under a little, and rocks.
        seat.lean -= 1.5;
        ripple(a.x, a.z, 0.7, a.next);
      }
      if (splash) ripple(a.x, a.z, 0.8, a.next);
      a.become('idle', splash ? 5 + dice() * 6 : a.speed-- > 0 ? 0.16 : 3 + dice() * 9);
    }
  } else if (a.state === 'crouch' && a.still > 0.05 && !(who && d < 1.4)) {
    // Not now.
    if (a.seat) a.seat.taken = false;
    a.seat = pads.find((p) => p.taken && hypot(p.x - a.x, p.z - a.z) < 0.25);
    a.speed = 0;
    a.become('idle', 3);
  } else if (a.state === 'crouch') {
    // Gathers itself, then goes.
    tall = 0.66;
    a.yaw += wrap(atan2(a.to.x - a.x, a.to.z - a.z) - a.yaw) * ease(26, dt);
    a.spring(1, -0.25, 200, 20, dt);
    if (a.t > a.wait) {
      a.from.set(a.x, a.y, a.z);
      if (wet) ripple(a.x, a.z, 0.45, a.next);
      // It kicks the pad away as it goes.
      const old = pads.find((p) => p.taken && p !== seat && hypot(p.x - a.x, p.z - a.z) < 0.25);
      if (old) [old.taken, old.lean] = [false, -1.1];
      a.squash = 3;
      a.become('hop', 0.36 + hypot(a.to.x - a.x, a.to.z - a.z) * 0.11);
    }
  } else {
    for (const i of [1, 2, 4]) a.spring(i, 0, 260, 20, dt);
    // In the water only the eyes and the top of the head show.
    const y = wet ? a.next + swell(a.x, a.z, time) - 0.19 - a.still * 0.12 - (a.t < 1.6 ? 0.2 * smooth((1.6 - a.t) / 0.7) : 0) : seat ? seat.y + 0.03 : landHeight(a.x, a.z);
    a.y += (y - a.y) * ease(wet ? 6 : 30, dt);
    // Dazzled by a lantern, it only turns to stare, until you nearly step on it.
    const dazed = who?.lamp && who.speed < RUNS && d < 6;
    if (dazed && a.still < 0.5) a.yaw += clamp(wrap(atan2(who.x - a.x, who.z - a.z) - a.yaw), -1, 1) * ease(3, dt);
    // Somebody who stands still is soon forgotten.
    const scared = who && d < (dazed ? 1.5 : who.speed > RUNS ? 5 : who.speed > 0.5 ? 2.8 : 1.1) && (a.still < 0.05 || d < 1.4);
    tall = tall * (1 - a.still * 0.24);
    if (scared && a.speed <= 0) {
      a.speed = 2;
      a.wait = min(a.wait, a.t + 0.05);
      // The others nearby follow, one after another.
      for (const m of mates) if (m !== a && m.state === 'idle' && hypot(m.x - a.x, m.z - a.z) < 3) m.wait = min(m.wait, m.t + 0.35 + dice() * 0.4);
    }
    if (a.still > 0.05 && !scared) a.wait = max(a.wait, a.t + 1.5);
    if (a.t > a.wait && !(dazed && !scared)) {
      const out = scared ? atan2(a.x - who.x, a.z - who.z) : dice() * TAU;
      let best = -9;
      let on: Animal | undefined;
      // Nobody else there, or on the way there.
      const free = (x: number, z: number) => mates.every((m) => m === a || hypot((m.state === 'idle' ? m : m.to).x - x, (m.state === 'idle' ? m : m.to).z - z) > 0.9);
      for (const p of pads) {
        const far = hypot(p.x - a.x, p.z - a.z);
        if (p.taken || far < 0.4 || far > 2.6 || !free(p.x, p.z)) continue;
        const score = 1.4 + dice() - (scared ? abs(wrap(atan2(p.x - a.x, p.z - a.z) - out)) : 0);
        if (score > best) {
          [best, on] = [score, p];
          a.to.set(p.x, p.y + 0.03, p.z);
        }
      }
      for (let i = 0; i < 9; i++) {
        const turn = out + (dice() - 0.5) * (scared ? 1.9 : 6);
        const far = 0.7 + dice() * (scared ? 1.1 : 0.6);
        const [x, z] = [a.x + sin(turn) * far, a.z + cos(turn) * far];
        const h = landHeight(x, z);
        const pool = waterAt(x, z);
        const deep = pool - h;
        if (deep > 0.7 || !free(x, z) || abs(h - a.y) > 0.9 || hypot(x - a.home.x, z - a.home.z) > 6 || solidsAt(x, z).some((o) => o.y1 > h + 0.1 && hypot(o.x - x, o.z - z) < (o.r || max(o.hx, o.hz)) + 0.3)) continue;
        const score = (deep > 0.06 ? (scared ? 1 : -0.8) : 0) + dice() - (scared ? abs(wrap(turn - out)) : 0);
        if (score > best) {
          [best, on] = [score, undefined];
          a.to.set(x, deep > 0.06 ? pool - 0.2 : h, z);
        }
      }
      if (best > -9) {
        // `taken` keeps the old pad for the kick, see above.
        a.seat = on;
        if (on) on.taken = true;
        a.become('crouch', scared ? 0.09 : 0.22);
      }
      else a.become('idle', 1);
    }
  }
  a.stretch(tall, 260, 14, dt);
  a.spring(3, song * 0.75 + (a.still > 0.5 ? 0 : 0.05 * (1 + sin(time * 9 + a.seed * 9))), 170, 13, dt);
  a.bend(7, a.still > 0.3 ? 0.6 : who?.lamp && d < 6 ? 0.55 : 0, ease(a.still > 0.3 ? 14 : 5, dt));
  // Flat as a stone, with its eyes wide open.
  if (a.still > 0.3) a.blinkAt = max(a.blinkAt, 1);
  blink(a, dt, dice);
}

/** Floats, and dips under whoever lands on it. */
function pad(a: Animal, dt: number, time: number): void {
  a.lean += (-a.deep * 70 - a.lean * 5) * dt;
  a.deep += a.lean * dt;
  a.y = a.next + swell(a.x, a.z, time) + 0.035 + a.deep * 0.4;
  a.pitch = a.deep * 0.9 + sin(time * 0.9 + a.seed * 9) * 0.02;
  a.roll = sin(time * 0.7 + a.seed * 20) * 0.02;
}

// --- Rats --------------------------------------------------------------------------------------------------------

/** They run back and forth along a wall. A walker makes one sit up and beg to know who you are; a light nails it to the spot. */
function rat(a: Animal, { noticed, dt, time, dice }: Watch): void {
  const [who, d] = nearest(a, noticed);
  const level = who && abs(who.y - a.y) < 2.5;
  const line = a.to.clone().sub(a.from);
  const long = max(0.1, hypot(line.x, line.z));
  const lit = level && who.lamp && d < 5.5;
  const bolt = level && (d < 2.2 || (who.speed > RUNS && d < 7) || (lit && a.fuss > 0.7) || (who.killer && d < 10));
  let go = 0;
  let sit = 0;
  a.fuss = lit && a.state === 'stare' ? a.fuss + dt : a.state === 'gone' ? 0 : a.fuss;
  if (a.state === 'run') {
    go = 2.1 * smooth(a.t / 0.18);
    if (a.t > a.wait) a.become('sniff', 0.7 + dice() * 2.4);
  } else if (a.state === 'flee') go = 5.2 * smooth((a.t - 0.1) / 0.15);
  else if (a.state === 'sniff') {
    sit = a.seed > 0.35 && a.wait > 1.4 ? 1 : 0.15;
    if (a.t > a.wait) a.become('run', 0.4 + dice() * 1.2);
  } else if (a.state === 'stare') {
    sit = lit ? 0.5 : 1;
    if (!level || d > 6.5) a.become('run', 0.5);
  } else if (a.t > a.wait && !(level && d < 5) && a.still < 0.3) {
    a.become('run', 0.5 + dice());
    a.way = a.speed > 0.5 ? -1 : 1;
  }
  const out = a.state === 'run' || a.state === 'sniff' || a.state === 'stare';
  if (out && (bolt || a.still > 0.5)) {
    // Away from you, unless there is nobody to run from.
    if (who) a.way = ((who.x - a.x) * line.x + (who.z - a.z) * line.z) / long > 0 ? -1 : 1;
    a.become('flee');
  } else if (out && a.state !== 'stare' && level && d < 5.2) a.become('stare');
  // `speed` is how far along the wall it is, from 0 to 1.
  a.speed += (a.way * go * dt) / long;
  if (go && (a.speed <= 0 || a.speed >= 1)) {
    a.speed = clamp(a.speed, 0, 1);
    a.become('gone', a.state === 'flee' ? 7 + dice() * 8 : 1 + dice() * 5);
  }
  a.shown = a.state !== 'gone';
  a.x = a.from.x + line.x * a.speed;
  a.z = a.from.z + line.z * a.speed;
  a.yaw += wrap((a.state === 'stare' && who ? atan2(who.x - a.x, who.z - a.z) : atan2(line.x * a.way, line.z * a.way)) - a.yaw) * ease(a.state === 'stare' ? 9 : 18, dt);
  if (lit && a.state === 'stare') a.yaw += sin(time * 70) * 0.05;
  // Small as it slips in and out of its hole.
  a.size = 0.25 + 0.75 * smooth((min(a.speed, 1 - a.speed) * long) / 0.35);
  a.stride += go * dt * 9;
  const pace = a.stride;
  a.bend(1, go ? sin(pace) * 0.75 : 0, ease(30, dt));
  a.spring(2, sit > 0.8 ? 0.4 + sin(time * 17) * 0.06 : go ? 0 : sin(time * 17) * 0.07 - 0.1, 220, 15, dt);
  a.spring(5, go || a.state === 'stare' ? 0 : sin(a.t * 2.4 + a.seed * 9) * 0.6, 160, 14, dt);
  a.bend(3, sin(go ? pace * 0.5 : time * 1.1) * 0.35, ease(12, dt));
  a.bend(4, sin((go ? pace * 0.5 : time * 1.1) - 1.2) * 0.6, ease(12, dt));
  a.bend(7, lit ? 0.6 : 0, ease(9, dt));
  // Up on its hind legs, with a wobble.
  a.lean += (-sit * 0.95 - (go ? sin(pace) * 0.12 : 0) - a.pitch) * 190 * dt;
  a.lean *= exp(-15 * dt);
  a.pitch += a.lean * dt;
  a.y = a.from.y + max(0, sin(pace)) * (go ? 0.05 : 0) + max(0, sin(-a.pitch)) * 0.12;
  a.stretch(1 + (go > 3 ? -0.12 : 0) + sit * 0.06, 200, 13, dt);
  blink(a, dt, dice);
}

// --- Monkeys ----------------------------------------------------------------------------------------------------------

/** Where a monkey's hands are on a liana that hangs from `h`, swung out by `h.sway` towards `h.dir`. */
const grip = (h: Hold, out: THREE.Vector3) => out.set(h.x + sin(h.dir) * sin(h.sway) * h.long, h.y - cos(h.sway) * h.long, h.z + cos(h.dir) * sin(h.sway) * h.long);
const hands = new THREE.Vector3();
const HANG = 0.86;

/** Hangs on a liana and stares. Winds up before it swings to the next, and holds a hand over its eyes in the light. */
function monkey(a: Animal, { you, dt, time, dice }: Watch, holds: Hold[]): void {
  const d = hypot(you.x - a.x, you.z - a.z);
  const here = holds[a.way];
  here.by = a;
  const hang = HANG * a.size;
  const look = atan2(you.x - a.x, you.z - a.z);
  if (a.state === 'swing') {
    const t = min(1, a.t / a.wait);
    a.x = a.from.x + (a.to.x - a.from.x) * t;
    a.z = a.from.z + (a.to.z - a.from.z) * t;
    // Thrown, so it flies in a true arc.
    a.y = a.from.y + (a.to.y - a.from.y) * t + 4 * a.speed * t * (1 - t);
    a.yaw += wrap(atan2(a.to.x - a.from.x, a.to.z - a.from.z) - a.yaw) * ease(9, dt);
    a.pitch += (0.55 - 0.9 * t - a.pitch) * ease(9, dt);
    a.roll *= exp(-6 * dt);
    a.spring(2, PI - 0.5 + 0.5 * t, 200, 16, dt);
    a.spring(3, PI * smooth((t - 0.15) / 0.5) + 0.2, 200, 16, dt);
    a.spring(5, -1.1 * sin(t * PI), 110, 10, dt);
    a.spring(6, 0.9 * sin(t * TAU), 60, 6, dt);
    a.spring(1, 0, 90, 12, dt);
    if (t >= 1) {
      holds[a.next].by = undefined;
      // All that speed goes into the new liana.
      here.dir = atan2(a.to.x - a.from.x, a.to.z - a.from.z);
      here.sway = 0;
      here.push = min(1.9, (hypot(a.to.x - a.from.x, a.to.z - a.from.z) / a.wait / here.long) * 0.5);
      a.become('idle', dice() < 0.45 && d < 34 && d > 11 ? 0.9 : 3 + dice() * 7);
    }
  } else {
    if (a.state === 'pump') {
      // Back, and then forward with all its weight.
      const target = a.t < 0.55 ? -0.5 : 0.75;
      here.push += (target - here.sway) * 34 * dt;
      if (a.t > 0.6 && here.sway > 0.42) {
        const next = a.next;
        const to = holds[next];
        a.from.set(a.x, a.y, a.z);
        a.to.set(to.x, to.y - to.long, to.z).sub(HAND.set(-0.235 * a.size, hang, 0).applyEuler(TURN.set(0, here.dir, 0, 'YXZ')));
        // `next` keeps the old one, to let go of when it lands.
        [a.next, a.way] = [a.way, next];
        a.speed = 0.35 + a.from.distanceTo(a.to) * 0.1;
        a.become('swing', 0.5 + a.from.distanceTo(a.to) * 0.075);
        return;
      }
    }
    grip(here, hands);
    // The body trails a little behind the hands.
    a.lean += (here.sway - a.lean) * ease(5, dt);
    const side = wrap(here.dir - a.yaw);
    a.pitch = -a.lean * 0.9 * cos(side);
    a.roll = a.lean * 0.9 * sin(side) + sin(time * 1.1 + a.seed * 9) * 0.04 * (1 - a.still);
    // Its hand is up and to the left of it, and that is what stays on the liana.
    HAND.set(-0.235 * a.size, hang, 0).applyEuler(TURN.set(a.pitch, a.yaw, a.roll, 'YXZ'));
    a.x = hands.x - HAND.x;
    a.y = hands.y - HAND.y;
    a.z = hands.z - HAND.z;
    const glare = you.lamp && d < 11 && a.state === 'idle' ? 1 : 0;
    a.spring(2, PI - 0.02, 150, 15, dt);
    a.spring(3, glare ? 2.15 : a.still > 0.5 ? PI - 0.3 : 0.25 + sin(time * 1.3 + a.seed * 9) * 0.2 - a.lean * 0.8, 110, 12, dt);
    a.spring(4, glare ? 1.15 : a.still * 0.3, 110, 12, dt);
    a.spring(5, -0.3 + sin(time * 1.7) * 0.15 - a.lean * 0.7 - a.still * 0.9, 70, 7, dt);
    a.spring(6, sin(time * 1.2) * 0.35 + a.lean * 0.8, 40, 5, dt);
    if (d < 32 && a.state === 'idle') {
      const turn = wrap(look - a.yaw);
      a.yaw += clamp(turn, -1, 1) * ease(1.4 * (1 - a.still), dt);
      if (a.still < 0.5) a.spring(1, clamp(turn, -1.4, 1.4), 150, 13, dt);
      // Tips its head to one side now and then, thinking about you.
      a.bend(7, clamp((a.y - you.y - 1) / max(3, d), 0, 0.6), ease(5, dt));
    }
    if (a.state === 'idle' && a.still < 0.5 && (a.t > a.wait || d < 5 || (you.speed > RUNS && d < 15 && a.t > 0.8)) && abs(time - swung) > 1.6) {
      // Keeps its distance, but does not like to lose sight of you.
      let low = Infinity;
      for (const n of here.next) {
        // Never two on one liana.
        if (holds[n].by && holds[n].by !== a) continue;
        const e = abs(hypot(holds[n].x - you.x, holds[n].z - you.z) - 13) + dice() * 6;
        if (e < low) [low, a.next] = [e, n];
      }
      if (low < Infinity) {
        // One at a time. The others watch.
        swung = time;
        holds[a.next].by = a;
        here.dir = atan2(holds[a.next].x - here.x, holds[a.next].z - here.z);
        a.become('pump');
      }
    }
  }
  blink(a, dt, dice, a.still * 0.6);
}
const HAND = new THREE.Vector3();
const TURN = new THREE.Euler();
/** When a monkey last let go. */
let swung = -9;
interface Hold extends Vec2 {
  y: number;
  next: number[];
  /** The liana: its length, how far it swings, which way and how fast. */
  long: number;
  sway: number;
  dir: number;
  push: number;
  /** The monkey on it, or on its way to it. */
  by?: Animal;
}

// --- Dragonflies ---------------------------------------------------------------------------------------------------------

/** Darts, stops dead, darts. Stand still and one comes to look you in the eye. */
function dragonfly(a: Animal, { you, noticed, dt, time, dice }: Watch, frogs: Animal[]): void {
  const [who, d] = nearest(a, noticed);
  const calm = you.speed < 0.4 && hypot(you.x - a.home.x, you.z - a.home.z) < 8;
  a.fuss = calm ? a.fuss + dt : 0;
  // In the hush it comes down to its own spot and holds its wings still.
  if (a.still > 0.2) {
    a.to.set(a.home.x, a.home.y - 0.5, a.home.z);
    // Never on a frog.
    const f = frogs.find((f) => hypot(f.x - a.to.x, f.z - a.to.z) < 0.7);
    if (f) {
      const out = atan2(a.to.x - f.x, a.to.z - f.z);
      a.to.set(f.x + sin(out) * 0.75, a.to.y + 0.1, f.z + cos(out) * 0.75);
    }
    a.become('rest', 1.5);
  } else if (a.t > a.wait || (who && who.speed > 1 && d < 2.2 && a.t > 0.25)) {
    if (calm && a.fuss > 2.5 && a.seed > 0.55) {
      const w = you.aim + (dice() - 0.5) * 0.7;
      a.to.set(you.x + sin(w) * 2, you.y + 1.3 + dice() * 0.25, you.z + cos(w) * 2);
      a.become('look', 1.2 + dice() * 1.6);
    } else {
      const [r, w] = [dice() * 3.2, dice() * TAU];
      a.to.set(a.home.x + sin(w) * r, a.home.y + dice() * 0.9, a.home.z + cos(w) * r);
      a.become('dart', 0.7 + dice() * 2.6);
    }
  }
  // A real push and a real brake, so it overshoots and hangs there rocking.
  const [ex, ey, ez] = [a.to.x - a.x, a.to.y + sin(time * 3 + a.seed * 20) * 0.03 - a.y, a.to.z - a.z];
  a.fly.x += (ex * 60 - a.fly.x * 9) * dt;
  a.fly.y += (ey * 60 - a.fly.y * 9) * dt;
  a.fly.z += (ez * 60 - a.fly.z * 9) * dt;
  // Round you, not through your face.
  const [nx, nz] = [a.x - you.x, a.z - you.z];
  const near = hypot(nx, nz) || 1;
  const shove = max(0, 1.7 - near) * 90 * dt;
  a.fly.x += (nx / near) * shove;
  a.fly.z += (nz / near) * shove;
  a.x += a.fly.x * dt;
  a.y += a.fly.y * dt;
  a.z += a.fly.z * dt;
  const v = hypot(a.fly.x, a.fly.z);
  const heading = a.state === 'look' && v < 1.5 ? atan2(you.x - a.x, you.z - a.z) : atan2(a.fly.x, a.fly.z);
  if (v > 0.5 || a.state === 'look') a.yaw += wrap(heading - a.yaw) * ease(16, dt);
  a.pitch += (min(0.7, v * 0.09) - a.pitch) * ease(12, dt);
  // Too fast to follow, so it shivers between two places.
  a.joints[0] = 0.1 + sin(time * 71 + a.seed * 50) * 0.5 * (1 - a.still);
  a.joints[1] = 0.1 - sin(time * 71 + a.seed * 50) * 0.5 * (1 - a.still);
  a.spring(3, -0.1 + sin(time * 1.9 + a.seed * 9) * 0.15 + min(0.4, v * 0.06), 90, 8, dt);
}

// --- Bats -------------------------------------------------------------------------------------------------------------------

function bat(a: Animal, { you, dt, time }: Watch): void {
  if (a.state === 'loop') {
    // One or two that always circle somewhere high.
    const w = time * a.speed + a.seed * TAU;
    const r = a.way * (1 + 0.3 * sin(w * 0.37 + a.seed * 9));
    const [px, pz] = [a.x, a.z];
    a.x = a.home.x + sin(w) * r;
    a.z = a.home.z + cos(w * 1.13) * r;
    a.y = a.home.y + sin(w * 2.3) * 1.3 + sin(time * 5 + a.seed * 9) * 0.18;
    const heading = atan2(a.x - px, a.z - pz);
    const turn = wrap(heading - a.yaw);
    a.roll += (clamp(turn * -9, -0.7, 0.7) - a.roll) * ease(4, dt);
    a.yaw += turn * ease(10, dt);
  } else if (a.state === 'burst') {
    a.shown = a.t > 0;
    if (a.t > a.wait) {
      a.shown = false;
      a.become('idle');
      return;
    }
    if (a.t > 0) {
      const k = a.t / a.wait;
      // Down out of the leaves, low across the way in front, then up and off.
      const turn = a.way + sin(a.t * 2.3 + a.seed * 20) * 0.7;
      const heading = turn + a.from.x * smooth(a.t / 2);
      const v = a.speed * (0.3 + 0.7 * smooth(a.t / 0.6));
      a.x += sin(heading) * v * dt;
      a.z += cos(heading) * v * dt;
      a.y += (a.t < 0.8 && !a.from.z ? (landHeight(a.x, a.z) + 2.3 + a.seed * 1.6 - a.y) * 3.2 * smooth(a.t / 0.2) : 3.4 * smooth(a.from.z ? 1 : (a.t - 0.8) / 1.5)) * dt + sin(a.t * 9 + a.seed * 40) * 1.6 * dt;
      a.y = max(a.y, landHeight(a.x, a.z) + 1.9 + a.seed * 0.9);
      // Past you, never in your face.
      const [nx, nz] = [a.x - you.x, a.z - you.z];
      const near = hypot(nx, nz) || 1;
      const shove = max(0, 4.4 - near) * 7 * dt;
      a.x += (nx / near) * shove;
      a.z += (nz / near) * shove;
      a.roll = clamp(cos(a.t * 2.3 + a.seed * 20) * -0.55, -0.6, 0.6);
      a.yaw = heading;
      a.pitch += ((a.t < 0.7 ? 0.45 : -0.3) - a.pitch) * ease(7, dt);
      a.size = a.from.y * smooth(a.t / 0.18) * smooth((1 - k) / 0.2);
    }
  } else {
    a.shown = false;
    return;
  }
  const beat = time * 17 + a.seed * 60;
  a.joints[0] = 0.15 + sin(beat) * 0.85;
  a.joints[1] = -0.25 + sin(beat - 1.1) * 0.6;
  a.joints[2] = 0.1;
}

// --- Lianas -------------------------------------------------------------------------------------------------------------------

function liana(a: Animal, h: Hold, dt: number, time: number): void {
  h.push += (-h.sway * 11 - h.push * 0.55) * dt;
  h.sway += h.push * dt;
  // Its mesh hangs a metre down from the origin, and is stretched to length.
  a.tall = h.long;
  a.yaw = h.dir;
  a.pitch = -h.sway + sin(time * 0.7 + a.seed * 9) * 0.02;
}

/** Half the boat, and room for a fish beside it. */
const HULL = { long: 4.1, wide: 2.3 };

// --- Fish that jump ----------------------------------------------------------------------------------------------------------

function fish(a: Animal, { time, dice }: Watch, ripple: (x: number, z: number, size: number) => void): void {
  if (a.state === 'hop') {
    a.shown = true;
    const k = min(1, a.t / a.wait);
    const done = leap(a, a.wait, a.speed);
    a.pitch = -1.1 * cos(k * PI);
    a.roll = sin(k * PI) * 0.5 * (a.seed > 0.5 ? 1 : -1);
    a.bend(1, sin(a.t * 26) * 0.5, 1);
    a.bend(2, sin(a.t * 26 - 1) * 0.8, 1);
    if (done) {
      ripple(a.x, a.z, 1.7);
      a.become('idle', 6 + dice() * 9);
    }
  } else {
    a.shown = false;
    if (a.t > a.wait) {
      const out = 5 + dice() * (PIER_SIZE.length + 2);
      const side = (dice() < 0.5 ? -1 : 1) * (4.2 + dice() * 4);
      const p = pierPoint(out, side);
      const q = pierPoint(out + (dice() - 0.5) * 2.4, side + (dice() - 0.5) * 2);
      if (landHeight(p.x, p.z) > -0.9 || landHeight(q.x, q.z) > -0.9) return void a.become('idle', 0.2);
      a.from.set(p.x, swell(p.x, p.z, time) - 0.25, p.z);
      a.to.set(q.x, swell(q.x, q.z, time) - 0.25, q.z);
      a.yaw = atan2(q.x - p.x, q.z - p.z);
      a.speed = 1 + dice() * 0.6;
      ripple(p.x, p.z, 1.1);
      a.become('hop', 0.85 + a.speed * 0.2);
    }
  }
}

// --- All of them together ------------------------------------------------------------------------------------------------------

interface Pen {
  mesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.Material>;
  a: THREE.InstancedBufferAttribute;
  b: THREE.InstancedBufferAttribute;
  /** How many are drawn in this frame. */
  n: number;
}

const person = (p: Player): Person => ({
  // Whoever smells of the totem startles them like a runner.
  x: p.x, y: p.y, z: p.z, speed: p.mark > 1 ? max(p.speed, 5.5) : p.speed, aim: p.aim, low: p.pose === Pose.low || p.hiding >= 0, air: !p.grounded && p.vy > 1, lamp: p.lantern && p.status === 'up' && p.hiding < 0 && p.role !== 'killer', killer: p.role === 'killer',
});

/** So many moths leave a lantern together. */
const STRING = 14;
/** So many places are kept for those that stay with a lantern. */
const NEAR = 12;

export class Creatures {
  readonly root = new THREE.Group();
  animals: Animal[] = [];
  private pens = new Map<string, Pen>();
  private motes = new Motes();
  /** What they know about the last part. */
  private moths = new Moths();
  /** Those that stay at the lanterns. */
  private flutter = new Flutter();
  /** Where a string of them left from: it comes after you softly, not with every swing of your hand. */
  private left: (THREE.Vector3 | undefined)[] = [];
  /** How far they can fly from each player's lantern before something stands in the way. */
  private room: number[] = [];
  private marks = new Marks();
  private holds: Hold[] = [];
  /** Trees that bats sleep in. */
  roosts: (Vec2 & { y: number; rest: number })[] = [];
  private flock: Animal[] = [];
  private pads: Animal[] = [];
  private frogs: Animal[] = [];
  private crabs: Animal[] = [];
  private rows: Row[] = [];
  private perch = 0;
  private hush = 0;
  private dice = makeRng(1);
  private you: Person = { x: 0, y: 0, z: 0, speed: 0, aim: 0, low: false, air: false, lamp: false, killer: false };
  /** From 0 to 1: the killer is near enough for you to hear your own heart. */
  private dread = 0;
  private others: Person[] = [];
  private trail: (Person & { at: number })[] = [];
  private look = 0;
  private place = new THREE.Object3D();
  private ahead = new THREE.Vector3();

  constructor() {
    this.root.add(this.marks.mesh, this.motes.mesh);
    this.place.rotation.order = 'YXZ';
  }

  /** Bodies are made the first time an island is, behind the loading screen. */
  private pen(kind: Beast, rough: boolean): Pen {
    const key = rough ? `${kind}-` : kind;
    let pen = this.pens.get(key);
    if (!pen) {
      const n = MOST[kind];
      const g = beastOf(kind, rough);
      const [a, b] = [0, 1].map(() => new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage));
      g.setAttribute('turnA', a).setAttribute('turnB', b);
      const mesh = new THREE.InstancedMesh(g, hide as THREE.Material, n);
      mesh.setColorAt(0, new THREE.Color(1, 1, 1));
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.count = 0;
      this.root.add(mesh);
      this.pens.set(key, (pen = { mesh, a, b, n: 0 }));
    }
    return pen;
  }

  /** Milliseconds the last search for homes took. */
  took = 0;

  /** Finds a home for everybody. `built` is the land with its houses and its pier, `shapeOf` the shape of a piece of scenery. */
  build(built: THREE.Object3D, shapeOf: (kind: Decor['kind'], far: boolean) => THREE.BufferGeometry): void {
    for (const _ of this.raise(built, shapeOf));
  }

  /** The same in small steps, so the loading screen can keep moving. */
  *raise(built: THREE.Object3D, shapeOf: (kind: Decor['kind'], far: boolean) => THREE.BufferGeometry): Generator<void | Promise<void>, void> {
    yield crafted();
    const steps = this.homes(built, shapeOf);
    this.took = 0;
    for (;;) {
      const from = performance.now();
      const { done } = steps.next();
      this.took += performance.now() - from;
      if (done) return;
      yield;
    }
  }

  private *homes(built: THREE.Object3D, shapeOf: (kind: Decor['kind'], far: boolean) => THREE.BufferGeometry): Generator<void, void> {
    for (const kind of BEASTS) for (const rough of [false, true]) {
      this.pen(kind, rough);
      yield;
    }
    const rng = makeRng(MAP * 7 + 5);
    this.dice = makeRng(MAP + 99);
    const some = <T,>(list: readonly T[], n: number): T[] => {
      const pool = [...list];
      return Array.from({ length: min(n, pool.length) }, () => pool.splice(Math.floor(rng() * pool.length), 1)[0]);
    };
    const list: Animal[] = [];
    const add = (kind: Beast, x: number, y: number, z: number, more: Partial<Animal> = {}) => {
      const a = Object.assign(new Animal(kind, x, y, z, rng()), more);
      a.size *= 0.9 + rng() * 0.25;
      const shade = 0.85 + rng() * 0.3;
      a.tint.setRGB(shade * (0.95 + rng() * 0.1), shade * (0.92 + rng() * 0.16), shade * (0.95 + rng() * 0.1));
      list.push(a);
      return a;
    };
    const place = (name: string) => PLACES.find((p) => p.name === name);
    const far = (list: Vec2[], x: number, z: number, d: number) => list.every((o) => hypot(o.x - x, o.z - z) > d);

    // Things to sit on, found by feeling for the top of what is really there.
    built.updateMatrixWorld(true);
    const solid: THREE.Mesh[] = [];
    built.traverse((o) => void (o instanceof THREE.Mesh && o.name !== 'furniture' && !(o instanceof THREE.InstancedMesh) && !(o.material instanceof THREE.ShaderMaterial) && solid.push(o)));
    const probe = new Probe();
    yield* probe.learn(solid);
    const top = (x: number, z: number, from = 40) => probe.hit(solid, new THREE.Vector3(x, from, z))?.y ?? landHeight(x, z);
    /** On a piece of scenery, at a spot measured from its middle. */
    const topOf = (o: Decor, x: number, z: number, up = false) => {
      const m = new THREE.Mesh(shapeOf(o.kind, false), hide);
      m.position.set(o.x, o.y, o.z);
      m.rotation.y = o.turn;
      m.scale.setScalar(o.scale);
      m.updateMatrixWorld();
      return probe.hit([m], m.localToWorld(new THREE.Vector3(x, up ? 4.5 : 30, z)), up);
    };

    // Crabs in twos and threes along the beach.
    for (let a = 0; a < TAU; a += 0.115 + rng() * 0.12) {
      for (let r = 260, seen = 0; r > 40 && !seen; r -= 0.7) {
        const [x, z] = [cos(a) * r, sin(a) * r];
        const h = landHeight(x, z);
        if (h < 0.42) continue;
        seen = 1;
        for (let i = 0, n = 1 + Math.floor(rng() * 3); i < n; i++) {
          const inland = rng() * 4;
          const [px, pz] = [x - cos(a) * inland + (rng() - 0.5) * 6 * sin(a), z - sin(a) * inland + (rng() - 0.5) * 6 * -cos(a)];
          if (sandy(px, pz) && !isBlocked(px, pz) && far(HIDING_SPOTS, px, pz, 1.8)) add('crab', px, landHeight(px, pz), pz, { size: 0.72 + rng() * 0.3 });
        }
      }
    }

    yield;
    // Gulls asleep on the posts of the pier, where there is no lantern.
    const posts: (Vec2 & { y: number; side: number })[] = [];
    for (let z = 0.6; z < PIER_SIZE.length; z += 3.6) for (const side of [-1.98, 1.98]) {
      const p = pierPoint(z, side);
      if (!far(LAMPS, p.x, p.z, 1.1)) continue;
      const y = top(p.x, p.z);
      if (y < PIER_SIZE.top + 0.3 || y > PIER_SIZE.top + 1.1 || Array.from({ length: 49 }, (_, k) => top(p.x + ((k % 7) - 3) * 0.07, p.z + (Math.floor(k / 7) - 3) * 0.07)).some((h) => h > y + 0.2)) continue;
      posts.push({ ...p, y, side });
      yield;
    }
    for (const p of some(posts, 5)) add('gull', p.x, p.y, p.z, { yaw: PIER.yaw + (p.side * PI) / 3.7 + (rng() - 0.5) });
    for (const o of DECOR.filter((o) => o.kind === 'rowboat')) {
      const p = topOf(o, 0, 0.3);
      if (p) add('gull', p.x, p.y, p.z);
    }

    yield;
    // Owls on roofs, lamp posts, pillars and the great totem. Parrots nearer the sea.
    const coast = [place('Beach Club'), place('Fishing Village')].filter((p) => !!p);
    for (const r of ROOFS) {
      if (rng() > 0.72) continue;
      yield;
      const along = r.w >= r.d ? [sin(r.turn + PI / 2), cos(r.turn + PI / 2), r.w] : [sin(r.turn), cos(r.turn), r.d];
      const off = (rng() - 0.5) * along[2] * 0.6;
      // Feel across the ridge for the highest line.
      let best = { x: 0, y: -9, z: 0 };
      for (let s = -0.6; s <= 0.61; s += 0.15) {
        const [x, z] = [r.x + along[0] * off + along[1] * s, r.z + along[1] * off - along[0] * s];
        const y = top(x, z);
        if (y > best.y) best = { x, y, z };
      }
      if (best.y > r.y + r.h * 0.5) add(coast.some((p) => hypot(p.x - r.x, p.z - r.z) < p.flat + 4) ? 'parrot' : 'owl', best.x, best.y - 0.02, best.z);
    }
    DECOR.filter((o) => o.kind === 'lamp').forEach((o, i) => {
      if (i % 2) return;
      const p = topOf(o, 0, 0.22);
      // Every island has parrots, village or not.
      if (p) add(i % 6 === 2 && list.filter((a) => a.kind === 'parrot').length < 3 ? 'parrot' : 'owl', p.x, p.y, p.z, { size: 0.92, yaw: o.turn });
    });
    for (const o of [...some(DECOR.filter((o) => o.kind === 'pillar'), 2), ...DECOR.filter((o) => o.kind === 'tiki')]) {
      const p = topOf(o, 0, 0);
      if (p) add(o.kind === 'tiki' ? 'parrot' : 'owl', p.x, p.y, p.z);
    }

    yield;
    // Frogs and dragonflies by fresh water: the swamp if there is one, and the pools and slow bends of the stream.
    const swamp = place('Swamp');
    const reeds = DECOR.filter((o) => o.kind === 'reeds');
    const wet: (Vec2 & { r: number; frogs: number; flies: number })[] = swamp ? [{ ...swamp, r: 17, frogs: 9, flies: 6 }] : [];
    const bends = STREAMS.flat().filter((q) => q.w > 1.4 && q.y > 0.4 && landHeight(q.x, q.z) < q.y);
    // Land all round, so no surf comes in.
    const calm = (x: number, z: number, y: number) => y > 0.4 || [0, 1, 2, 3, 4, 5, 6, 7].filter((k) => [4, 8, 12].some((d) => landHeight(x + sin(k * 0.785) * d, z + cos(k * 0.785) * d) > 0.25)).length > 6;
    const fall = place('Waterfall');
    if (fall) wet.push({ x: fall.x, z: fall.z, r: 8, frogs: 5, flies: 4 });
    for (const q of some(bends, 14)) if (wet.length < (swamp ? 4 : 5) && far(wet, q.x, q.z, 24)) wet.push({ x: q.x, z: q.z, r: 5, frogs: 4, flies: 2 });
    for (const pond of wet) {
      // Lily pads in the shallows, a few together, and a frog on every other one. The rest sit on the bank.
      let frogs = 0;
      for (let tries = 0; frogs < pond.frogs && tries < 220; tries++) {
        const [a, r] = [rng() * TAU, rng() * pond.r];
        const [x, z] = [pond.x + sin(a) * r, pond.z + cos(a) * r];
        const [h, by] = [landHeight(x, z), waterAt(x, z)];
        const deep = by - h;
        const clear = (px: number, pz: number, room: number) => !solidsAt(px, pz).some((o) => o.y1 > by - 0.1 && hypot(o.x - px, o.z - pz) < (o.r || max(o.hx, o.hz)) + room);
        if (deep > (tries < 120 ? 0.28 : 0.12) && deep < 2 && calm(x, z, by) && clear(x, z, 0.5) && far(reeds, x, z, 0.95) && far(list, x, z, 2.2)) {
          for (let k = 0; k < 3; k++) {
            const [px, pz] = k ? [x + sin(a + k * 2.2) * (0.75 + rng() * 0.5), z + cos(a + k * 2.2) * (0.75 + rng() * 0.5)] : [x, z];
            if (waterAt(px, pz) - landHeight(px, pz) < 0.08 || !clear(px, pz, 0.4) || !far(reeds, px, pz, 0.8) || abs(waterAt(px, pz) - by) > 0.05) continue;
            const leaf = add('pad', px, waterAt(px, pz), pz, { next: waterAt(px, pz), size: k ? 0.7 + rng() * 0.3 : 1.05, taken: !k });
            if (!k) add('frog', px, by, pz, { size: 0.95 + rng() * 0.45, next: by, seat: leaf });
          }
          frogs++;
        } else if (tries > 60 && deep < 0 && deep > -0.5 && [0, 1, 2, 3, 4, 5, 6, 7].some((k) => waterAt(x + sin(k * 0.785) * 1.1, z + cos(k * 0.785) * 1.1) - landHeight(x + sin(k * 0.785) * 1.1, z + cos(k * 0.785) * 1.1) > 0.1) && !isBlocked(x, z) && far(list, x, z, 1.8)) {
          add('frog', x, h, z, { size: 0.95 + rng() * 0.45, next: by });
          frogs++;
        }
      }
      for (let i = 0; i < (PLAIN ? pond.flies / 2 : pond.flies); i++) {
        const [a, r] = [rng() * TAU, rng() * pond.r * 0.8];
        const [x, z] = [pond.x + sin(a) * r, pond.z + cos(a) * r];
        const o = add('dragonfly', x, max(waterAt(x, z), landHeight(x, z)) + 0.6 + rng() * 0.6, z, { size: 0.95 });
        o.to.set(o.x, o.y, o.z);
      }
    }

    yield;
    // Rats along the walls of the big empty buildings.
    for (const name of ['Old Hotel', 'Hospital', 'Chapel', 'Temple']) {
      const p = place(name);
      if (!p) continue;
      const slab = BLOCKS.filter((b) => hypot(b.x - p.x, b.z - p.z) < 2 && b.y < landHeight(p.x, p.z) + 1).sort((a, b) => b.hx * b.hz - a.hx * a.hz)[0];
      if (!slab) continue;
      const floor = slab.y + slab.hy;
      const at = (x: number, z: number) => ({ x: slab.x + x * cos(slab.turn) + z * sin(slab.turn), z: slab.z - x * sin(slab.turn) + z * cos(slab.turn) });
      const [ix, iz] = [slab.hx - 0.86, slab.hz - 0.86];
      const open = (q: Vec2) => !solidsAt(q.x, q.z).some((o) => {
        if (o.y1 < floor + 0.06 || o.y0 > floor + 0.3) return false;
        const [dx, dz] = [q.x - o.x, q.z - o.z];
        if (o.r) return hypot(dx, dz) < o.r + 0.05;
        return abs(dx * o.cos - dz * o.sin) < o.hx + 0.05 && abs(dx * o.sin + dz * o.cos) < o.hz + 0.05;
      });
      const runs: [Vec2, Vec2][] = [];
      for (const [x0, z0, x1, z1] of [[-ix, -iz, ix, -iz], [-ix, iz, ix, iz], [-ix, -iz, -ix, iz], [ix, -iz, ix, iz]]) {
        const n = Math.ceil(hypot(x1 - x0, z1 - z0) / 0.2);
        let start = -1;
        for (let i = 0; i <= n; i++) {
          const free = i < n && open(at(x0 + ((x1 - x0) * i) / n, z0 + ((z1 - z0) * i) / n));
          if (free && start < 0) start = i;
          if (!free && start >= 0) {
            // Each end goes a little way in under whatever is there.
            const [s, e] = [max(0, start - 1) / n, i / n];
            if ((i - start) * 0.2 > 2.2) runs.push([at(x0 + (x1 - x0) * s, z0 + (z1 - z0) * s), at(x0 + (x1 - x0) * e, z0 + (z1 - z0) * e)]);
            start = -1;
          }
        }
      }
      for (const [s, e] of some(runs, name === 'Old Hotel' ? 4 : 2)) {
        const a = add('rat', s.x, floor, s.z, { state: 'gone', way: 1 });
        a.from.set(s.x, floor, s.z);
        a.to.set(e.x, floor, e.z);
      }
    }

    yield;
    // Monkeys, and the bats' trees, in the thick of the jungle.
    const tall = DECOR.filter((o) => o.kind === 'jungle');
    this.holds = tall.map((o): Hold => {
      const p = topOf(o, 1.9, 0.5, true);
      const [x, y, z] = [p?.x ?? o.x, p ? p.y + 0.35 : 0, p?.z ?? o.z];
      return { x, y, z, next: [], long: clamp(y - landHeight(x, z) - 3.5, 0.6, 2.6), sway: 0, dir: 0, push: 0 };
    });
    this.holds.forEach((h, i) => {
      if (h.y) this.holds.forEach((k, j) => i !== j && k.y && hypot(h.x - k.x, h.z - k.z) < 12.5 && abs(h.y - k.y) < 4 && h.next.push(j));
    });
    const lively = this.holds.map((h, i) => ({ h, i })).filter(({ h }) => h.next.length > 2);
    for (const { h, i } of some(lively, 9)) add('monkey', h.x, h.y - h.long - 1, h.z, { way: i, size: 1.05 });
    // Every tree they can reach has a liana.
    for (const { h, i } of lively) add('liana', h.x, h.y, h.z, { way: i }).size = 1;
    this.roosts = tall.filter(() => rng() < 0.4).map((o) => ({ x: o.x, y: o.y + 7.6 * o.scale, z: o.z, rest: 0 }));

    this.flock = Array.from({ length: PLAIN ? 9 : 16 }, () => add('bat', 0, -50, 0, { shown: false }));
    for (const p of PLACES) {
      if (!['Lighthouse', 'Ruins', 'Old Hotel', 'Giant Totem', 'Circus', 'Radio Tower'].includes(p.name)) continue;
      for (let i = 0; i < 2; i++) add('bat', p.x, landHeight(p.x, p.z) + 10 + rng() * 3, p.z, { state: 'loop', way: 9 + rng() * 6, speed: 0.55 + rng() * 0.25, size: 1.15 });
    }
    for (let i = 0; i < 2; i++) {
      const p = pierPoint(18, 6);
      add('fish', p.x, -3, p.z, { shown: false, size: 1.5, wait: 2 + i * 6 });
    }
    this.animals = list;
    this.pads = list.filter((a) => a.kind === 'pad');
    this.frogs = list.filter((a) => a.kind === 'frog');
    this.crabs = list.filter((a) => a.kind === 'crab');
    this.rows = rowsOf(list.filter((a) => a.kind === 'gull'));
    for (const row of this.rows) {
      // Pale as the moon, or the mist has them.
      for (const b of row.birds as Animal[]) [b.row, b.size] = [row, b.size * 1.15], b.tint.multiplyScalar(1.7);
      // Out to sea.
      const { x, z } = row.birds[0];
      row.way = hypot(x - BOAT.x, z - BOAT.z) < 30 ? PIER.yaw : atan2(x, z);
    }
    this.perch = 0;
    this.buildMotes(rng, far);
    this.others = [];
    this.hush = 6;
  }

  private buildMotes(rng: () => number, far: (list: Vec2[], x: number, z: number, d: number) => boolean): void {
    const { motes } = this;
    motes.clear();
    this.flutter.clear();
    this.left = [];
    const wild = DECOR.filter((o) => (o.kind === 'jungle' || o.kind === 'fern' || o.kind === 'flower') && landHeight(o.x, o.z) > 1.6);
    const middles: Vec2[] = [];
    for (let i = 0, tries = 0; i < (PLAIN ? 34 : 60) && tries < 900; tries++) {
      const o = wild[Math.floor(rng() * wild.length)];
      if (!o || !far(middles, o.x, o.z, 15) || (LAVA && hypot(LAVA.x - o.x, LAVA.z - o.z) < 30) || noise(o.x / 34, o.z / 34) < 0.35) continue;
      middles.push(o);
      i++;
      for (let k = 0, n = PLAIN ? 9 : 17 + Math.floor(rng() * 9); k < n; k++) {
        const [a, r] = [rng() * TAU, 0.6 + rng() * 5];
        const [x, z] = [o.x + sin(a) * r, o.z + cos(a) * r];
        motes.add(MOTE.firefly, x, landHeight(x, z) + 0.45 + rng() * rng() * 2.6, z, 0.85 + rng() * 0.5, rng());
      }
    }
    // Eyes in the undergrowth. Never in or beside anything a person can hide in.
    const cover = DECOR.filter((o) => (o.kind === 'fern' || o.kind === 'flower') && far(HIDING_SPOTS, o.x, o.z, 5) && pavedAt(o.x, o.z) < 0.05 && landHeight(o.x, o.z) > 1.4);
    const used: Vec2[] = [];
    for (let i = 0; i < 1100 && used.length < 95 && cover.length; i++) {
      const o = cover[Math.floor(rng() * cover.length)];
      if (!far(used, o.x, o.z, 11)) continue;
      used.push(o);
      // Beside the plant, not in the middle of its leaves.
      const w = rng() * TAU;
      const [x, z] = [o.x + sin(w) * 0.75 * o.scale, o.z + cos(w) * 0.75 * o.scale];
      motes.add(MOTE.eyes, x, landHeight(x, z) + 0.46 + rng() * 0.16, z, 0.85 + rng() * 0.4, rng());
    }
    for (const l of LAMPS) {
      if (LAVA && hypot(l.x - LAVA.x, l.z - LAVA.z) < 5) continue;
      for (let k = 0, n = PLAIN ? 2 : 3 + Math.floor(rng() * 3); k < n; k++) if (k < 3) motes.add(MOTE.moth, l.x, l.y, l.z, 0.8 + rng() * 0.5, rng());
    }
    motes.done();
  }

  /** Two or three at your lantern, and at the nearest of your friends'. */
  private circling(world: World, me: number, lanterns: THREE.Object3D[], eye: THREE.Vector3, dt: number, time: number): void {
    const near = this.lamps;
    near.length = 0;
    for (let i = 0; i < lanterns.length; i++) if (world.players[i] && (lanterns[i].visible || this.flutter.busy(i, time)) && (i === me || hypot(lanterns[i].position.x - eye.x, lanterns[i].position.z - eye.z) < 22)) near.push(i);
    const far = (i: number) => (i === me ? -1 : hypot(lanterns[i].position.x - eye.x, lanterns[i].position.z - eye.z));
    near.sort((a, b) => far(a) - far(b));
    let slot = Motes.LOOSE - NEAR;
    for (const i of near) {
      const many = PLAIN ? 2 : 3;
      if (slot + many > Motes.LOOSE - (PLAIN ? NEAR / 2 : 0)) break;
      const p = world.players[i];
      const l = lanterns[i];
      const at = this.flame.set(0, -GLASS, 0).applyQuaternion(l.quaternion).add(l.position);
      const hush = this.dread * smooth((12 - hypot(at.x - this.you.x, at.z - this.you.z)) / 1.5);
      for (const m of this.flutter.step({
        id: i, at, lit: l.visible, runs: p.speed > RUNS, shaken: p.limp > 0 || p.stun > 0,
        body: { x: p.x, y: p.y, z: p.z, tall: p.pose === Pose.low ? 0.9 : 1.75 },
      }, many, dt, time, hush)) {
        const d = hypot(m.x - at.x, m.y - at.y, m.z - at.z);
        const k = m.beat / (hypot(m.hx, m.hy, m.hz) || 1);
        this.motes.loose(slot++, m.x, m.shown > 0 ? m.y : -99, m.z, (0.9 + m.seed * 0.3) * smooth(m.shown), m.seed, 1 / (1 + 5 * d * d), m.hx * k, m.hy * k, m.hz * k);
      }
    }
    while (slot < Motes.LOOSE) this.motes.loose(slot++, 0, -99, 0, 0, 0, 0, 0, 0, 0);
  }
  private lamps: number[] = [];
  private flame = new THREE.Vector3();

  /** Bats come out of a tree, low across the way of whoever woke them. */
  burst(tree: Vec2 & { y: number }, by: Person): void {
    const { dice } = this;
    const back = atan2(by.x - tree.x, by.z - tree.z);
    this.flock.forEach((b, i) => {
      const [w, r] = [back + (dice() - 0.5) * 2.4, 1.2 + dice() * 1.8];
      const [x, z] = [tree.x + sin(w) * r, tree.z + cos(w) * r];
      Object.assign(b, { x, z, y: min(tree.y - 1, landHeight(x, z) + 6.5) - dice() * 1.6, way: by.aim + (dice() - 0.5) * 1.9, speed: 6 + dice() * 3.5, pitch: 0.3 });
      b.become('burst', 4 + dice() * 1.6);
      b.t = -i * 0.05 - dice() * 0.12;
      b.from.set((dice() - 0.5) * 1.6, 1.15 + dice() * 0.45, 0);
    });
  }

  /** A flock goes up out of the trees near a spot and circles away over the leaves, to be seen from far. Not while one is flying already. */
  scare(x: number, z: number): boolean {
    for (const row of this.rows) if (row.birds.some((b) => hypot(b.x - x, b.z - z) < 45)) row.rise({ x, z }, this.now, this.dice);
    const near = (o: Vec2) => hypot(o.x - x, o.z - z);
    const tree = this.roosts.reduce<(typeof this.roosts)[number] | undefined>((best, o) => (near(o) < (best ? near(best) : 25) ? o : best), undefined);
    if (!tree || this.flock.some((b) => b.state === 'burst')) return false;
    const { dice } = this;
    this.flock.forEach((b, i) => {
      const w = dice() * TAU;
      Object.assign(b, { x: tree.x + sin(w) * 1.5, z: tree.z + cos(w) * 1.5, y: tree.y + dice() * 1.5, way: w, speed: 4 + dice() * 3, pitch: -0.3 });
      b.become('burst', 4.5 + dice() * 2);
      b.t = -i * 0.06 - dice() * 0.15;
      b.from.set((dice() - 0.5) * 3, 1.5 + dice() * 0.5, 1);
    });
    return true;
  }

  /** Who the animals may react to: you, and anyone standing or running in plain view of you. */
  private notice(world: World, me: number, camera: THREE.Camera): void {
    const mine = world.players[me];
    const { you } = this;
    const eye = camera.position;
    if (mine) Object.assign(you, person(mine), mine.status === 'ghost' && { speed: 0, lamp: false });
    if (this.look > 0) return;
    this.look = 0.2;
    this.others = world.players.filter((p) => {
      if (p === mine || p.status !== 'up' || p.hiding >= 0 || p.pose === Pose.low || (p.speed < 3 && !(p.mark > 1))) return false;
      const [dx, dz] = [p.x - eye.x, p.z - eye.z];
      const d = hypot(dx, dz);
      return d < 20 && (dx * this.ahead.x + dz * this.ahead.z) / d > 0.75 && clearLine({ x: eye.x, z: eye.z, y: eye.y - 1.3 }, p);
    }).map(person);
  }

  private rested = 0;
  private now = 0;
  update(world: World, me: number, camera: THREE.Camera, lanterns: THREE.Object3D[], dt: number, time: number): void {
    if (!this.animals.length) return;
    // Weak machines: every other picture. What glows and flutters moves in all of them.
    if (LEVEL === 'low' && dt > 0 && !this.rested) {
      this.rested = dt;
      // Whoever circles a lantern goes along with it in every picture, or it shakes.
      this.circling(world, me, lanterns, camera.position, dt, time);
      return this.motes.update(time, dt, this.you, camera.position, this.dread);
    }
    const passed = dt;
    dt += this.rested;
    this.rested = 0;
    // Their springs shake when a step is long, so on a slow machine they take several short ones.
    const steps = clamp(ceil(dt / 0.05 - 1e-6), 1, 4);
    const short = min(dt / steps, 0.05);
    dt = short * steps;
    camera.getWorldDirection(this.ahead);
    const flat = hypot(this.ahead.x, this.ahead.z) || 1;
    const [ax, az] = [this.ahead.x / flat, this.ahead.z / flat];
    this.look -= dt;
    this.notice(world, me, camera);
    const { you, dice, marks } = this;
    this.now = time;
    if ((this.perch -= dt) < 0) {
      this.perch = 0.2;
      const about = world.phase === 'play' ? world.players.filter(minded) : [];
      for (const row of this.rows) row.step(about, time, dice);
    }
    this.trail.push({ ...you, at: time });
    while (this.trail.length > 1 && (this.trail[1].at < time - 0.25 || this.trail[0].at > time)) this.trail.shift();
    const w: Watch = { you, before: this.trail[0], noticed: [you, ...this.others], dt: short, time, dice };
    const eye = camera.position;
    marks.begin();
    const ripple = (x: number, z: number, size: number, y = 0) => marks.ripple(x, z, size, time, y);
    const toss = (x: number, z: number, size: number, y: number) => marks.ripple(x, z, size, time, y, MARK.crumbs);

    // Everything within 12 m of you holds its breath while the killer is within 22 m, the same as your own heartbeat.
    // It says nothing about where. Round the killer it is always so.
    const mine = world.players[me];
    const danger = mine && world.phase === 'play' && (mine.role === 'killer' || (world.killerWait <= 0 && mine.status !== 'ghost' && world.players.some((p) => p.role === 'killer' && hypot(p.x - mine.x, p.z - mine.z) < 22)));
    this.dread = clamp(this.dread + (danger ? dt * 1.4 : -dt * 0.35), 0, 1);

    this.hush -= dt;
    if (this.hush < 0) {
      for (const p of w.noticed) {
        if (p.speed < RUNS) continue;
        const tree = this.roosts.find((r) => r.rest < time && hypot(r.x - p.x, r.z - p.z) < 11 && abs(wrap(atan2(r.x - p.x, r.z - p.z) - p.aim)) < 0.9);
        if (!tree) continue;
        tree.rest = time + 120;
        this.hush = 16 + dice() * 14;
        this.burst(tree, p);
        break;
      }
    }

    const counts = new Map<Beast, number>();
    const sight = PLAIN ? 0.7 : quality.now.reach;
    for (const pen of this.pens.values()) pen.n = 0;
    for (const a of this.animals) {
      const reach = SEEN[a.kind] * sight;
      const [dx, dz] = [a.x - eye.x, a.z - eye.z];
      const d = hypot(dx, dz);
      if (d > reach + 6 && a.state !== 'burst' && a.state !== 'away' && !(a.kind === 'gull' && (a.alarm > 0 || a.state === 'crouch'))) continue;
      for (let left = dt > 0 ? steps - 1 : -1; left >= 0; left--) {
        w.time = time - left * short;
        a.t += short;
        a.still = this.dread * smooth((12 - hypot(a.x - you.x, a.z - you.z)) / 1.5 + 0.3);
        if (a.held) blink(a, short, dice);
        else if (a.kind === 'crab') {
          crab(a, w, toss);
          // They keep out of each other's way.
          for (const b of this.crabs) {
            const [px, pz] = [a.x - b.x, a.z - b.z];
            const e = hypot(px, pz);
            if (b !== a && e < 3.5 && a.state === 'flee' && a.t < 0.05 && a.alarm === 0 && b.alarm <= 0) b.alarm = 0.14 + e * 0.07;
            if (b === a || e > 1.1 || a.state === 'under') continue;
            const k = ((1.1 - e) / max(e, 0.05)) * (b.deep > 0.3 ? 14 : 5) * short;
            if (sandy(a.x + px * k, a.z + pz * k)) [a.x, a.z] = [a.x + px * k, a.z + pz * k];
          }
        }
        else if (a.kind === 'owl') owl(a, w);
        else if (a.kind === 'parrot') parrot(a, w);
        else if (a.kind === 'gull') gull(a, w);
        else if (a.kind === 'frog') frog(a, w, this.pads, this.frogs, ripple);
        else if (a.kind === 'pad') pad(a, short, w.time);
        else if (a.kind === 'rat') rat(a, w);
        else if (a.kind === 'monkey') monkey(a, w, this.holds);
        else if (a.kind === 'dragonfly') dragonfly(a, w, this.frogs);
        else if (a.kind === 'bat') bat(a, w);
        else if (a.kind === 'liana') liana(a, this.holds[a.way], short, w.time);
        else fish(a, w, ripple);
      }
      if (!a.shown || d > reach || (d > 3 && dx * ax + dz * az < d * 0.25)) continue;
      const n = counts.get(a.kind) ?? 0;
      // The last places are for lianas with a monkey on them.
      if (n >= MOST[a.kind] - (a.kind === 'liana' && !this.holds[a.way].by ? 6 : 0)) continue;
      counts.set(a.kind, n + 1);
      // The simple body further off, or for everyone on a weak machine.
      const pen = this.pen(a.kind, d > 9 * sight * a.size || (PLAIN && d > 4));
      const i = pen.n++;
      const wide = a.kind === 'liana' ? 1 : a.size * (1 + (1 - a.tall) * 0.8);
      // Fades by shrinking, right at the edge of what is drawn.
      // And those that fly do, right before your eyes.
      const edge = smooth((reach - d) / 3) * (a.kind === 'dragonfly' || a.kind === 'bat' ? smooth((hypot(d, a.y - eye.y) - 0.6) / 0.7) : a.kind === 'gull' || a.kind === 'parrot' || a.kind === 'owl' ? smooth((hypot(d, a.y - eye.y) - 0.7) / 0.7) : 1);
      this.place.position.set(a.x, a.y, a.z);
      this.place.rotation.set(a.pitch, a.yaw, a.roll);
      this.place.scale.set(wide * edge, a.size * a.tall * edge, wide * edge);
      this.place.updateMatrix();
      pen.mesh.setMatrixAt(i, this.place.matrix);
      pen.mesh.setColorAt(i, a.tint);
      (pen.a.array as Float32Array).set(a.joints.subarray(0, 4), i * 4);
      (pen.b.array as Float32Array).set(a.joints.subarray(4), i * 4);
      const under = SHADOW[a.kind];
      if (under && a.state !== 'away' && d < 24) {
        const ground = a.state === 'hop' ? landHeight(a.x, a.z) : a.kind === 'crab' ? landHeight(a.x, a.z) : a.y;
        if (ground > -0.05) marks.add(a.kind === 'crab' && a.deep > 0.3 ? MARK.sand : MARK.shade, a.x, ground, a.z, under * a.size * (a.kind === 'crab' ? 1 + a.deep * 0.25 : 1), a.yaw, a.kind === 'crab' && a.deep > 0.3 ? smooth(a.deep) : 0.62 * smooth((24 - d) / 6), a.kind === 'crab' || a.kind === 'frog');
      }
    }
    for (const { mesh, a, b, n } of this.pens.values()) {
      mesh.count = n;
      mesh.visible = mesh.count > 0;
      if (!mesh.visible) continue;
      mesh.instanceMatrix.needsUpdate = mesh.instanceColor!.needsUpdate = a.needsUpdate = b.needsUpdate = true;
    }

    // Shadows of fish going round and round the pier. They scatter from anyone at the edge.
    const mid = pierPoint(PIER_SIZE.length * 0.62);
    if (hypot(mid.x - eye.x, mid.z - eye.z) < 46) {
      const [ks, kc] = [sin(PIER.yaw), cos(PIER.yaw)];
      // Round the boat, never under its boards.
      const round = (p: Vec2): Vec2 => {
        const [dx, dz] = [p.x - BOAT.x, p.z - BOAT.z];
        const [along, side] = [(dx * ks + dz * kc) / HULL.long, (dx * kc - dz * ks) / HULL.wide];
        const far = max(0.05, hypot(along, side));
        const k = (far ** 6 + 1) ** (1 / 6) / far;
        return { x: BOAT.x + (along * ks * HULL.long + side * kc * HULL.wide) * k, z: BOAT.z + (along * kc * HULL.long - side * ks * HULL.wide) * k };
      };
      for (let i = 0; i < (PLAIN ? 4 : 9); i++) {
        const s = ((i * 0.618) % 1) + 0.05;
        const turn = time * (0.1 + s * 0.09) * (i % 3 ? 1 : -1) + i * 2.4;
        const at = (t: number) => pierPoint(PIER_SIZE.length * 0.66 + cos(t) * (5.5 + s * 5), sin(t) * (3.6 + s * 4.5) + sin(t * 3 + i) * 0.7);
        const [p, q] = [round(at(turn)), round(at(turn + (i % 3 ? 0.03 : -0.03)))];
        const push = smooth((3 - hypot(p.x - you.x, p.z - you.z)) / 3) * 1.6;
        const out = atan2(p.x - you.x, p.z - you.z);
        const { x, z } = round({ x: p.x + sin(out) * push, z: p.z + cos(out) * push });
        const deep = -landHeight(x, z);
        if (deep > 0.8) marks.add(MARK.fish, x, swell(x, z, time) + 0.1, z, 0.55 + s * 0.5, atan2(q.x - p.x, q.z - p.z), 0.8 * smooth((deep - 0.8) / 0.8), false, i);
      }
    }
    marks.end(time, camera);

    // Moths come to lanterns too.
    let slot = 0;
    this.moths.step(world);
    // Now and then a string of them leaves for the last part. The killer has no eye for it.
    const show = mine?.role === 'killer' ? [] : world.players.filter((p) => lanterns[p.id]?.visible && hypot(p.x - you.x, p.z - you.z) < 30).sort((a, b) => hypot(a.x - you.x, a.z - you.z) - hypot(b.x - you.x, b.z - you.z));
    for (const p of show) {
      const f = this.moths.at(world, p);
      if (!f || slot + STRING > Motes.LOOSE - NEAR) { this.left[p.id] = undefined; continue; }
      const l = (this.left[p.id] ??= lanterns[p.id].position.clone()).lerp(lanterns[p.id].position, 1 - Math.exp(-4 * dt));
      const far = clamp(hypot(l.x - eye.x, l.z - eye.z) / 6, 1, 2.6);
      // Under a roof they stay low, so that they get out by a door or a window. At a wall they stop, flutter against it and fade.
      const climb = roofAt(l.x, l.z, l.y, 0.3) < l.y + 7 ? 0.45 : 1.75;
      const high = (x: number, z: number, out: number) => max(l.y + 0.2 + smooth(out / 4.5) * climb, landHeight(x, z) + 0.9 + smooth(out / 4.5) * (climb - 0.75));
      let room = 0.2;
      for (; room < 14; room += 0.25) {
        const [x, z] = [l.x + sin(f.way) * (room + 0.25), l.z + cos(f.way) * (room + 0.25)];
        if (walled(x, high(x, z, room), z, 0.2)) break;
      }
      // Shorter at once, longer little by little: somebody walks past a doorpost.
      room = this.room[p.id] = f.t < 0.3 ? room : min(room, (this.room[p.id] ?? 0) + 9 * dt);
      for (let k = 0; k < STRING; k++) {
        const t = f.t - k * 0.12;
        if (t < 0 || t > 2.4) continue;
        // Half a turn round the lamp, then away one behind the other, climbing over everybody's head: a string that points.
        const go = max(0, t - 0.45);
        const free = 0.35 + go * (3.2 + go * 1.9);
        const out = min(free, room);
        // Those at a wall crowd there, some higher and some lower.
        const held = smooth((free - out) / 0.8);
        const way = f.way + (1 - smooth(t / 0.5)) * (k % 2 ? 2.2 : -2.2) + sin(t * 5 + k * 2.1) * (0.05 + held * 0.3) / (1 + out);
        const [x, z] = [l.x + sin(way) * out, l.z + cos(way) * out];
        const [hx, hz] = [sin(way + (1 - smooth(t / 0.5)) * (k % 2 ? -1.3 : 1.3)), cos(way + (1 - smooth(t / 0.5)) * (k % 2 ? -1.3 : 1.3))];
        const y = high(x, z, out) + sin(t * 8 + k * 1.7) * 0.07 + held * sin(k * 2.4 + t * 5) * 0.28;
        // A friend's are larger the further off he is, or nobody would see them. My own grow small as they go, and so show the way.
        this.motes.loose(slot++, x, y, z, (2 + out * 0.25 * smooth((far - 1) * 3)) * far * smooth(t / 0.2) * (1 - smooth((t - 2) / 0.4)) * (1 - smooth((free - out - 3) / 2)), (k * 0.61 + 0.2) % 1, 1.8 + out * 0.2, hx * 0.94, 0.34, hz * 0.94);
      }
    }
    while (slot < Motes.LOOSE - NEAR) this.motes.loose(slot++, 0, -99, 0, 0, 0, 0, 0, 0, 0);
    this.circling(world, me, lanterns, eye, passed, time);
    this.motes.update(time, dt, you, eye, this.dread);
  }
}
