/**
 * How bodies move. The host and the player's own browser both run movePlayer, so it must give
 * the same answer in both: no randomness, no clock, nothing the guest has not been told.
 */
import { EDGE, PIER_SIZE, ROOFS, STEP, alongPier, clamp, dist, fits, floorAt, floorHeight, gapTo, landHeight, movable, pushOut, roofAt, solidsAt, inlandAt, type Vec2 } from './island';
import { atan2, cos, hypot, sin } from './exact';
import { isAsked } from './deal';
import type { Quat } from './props';
import { rise } from './trees';
import { uses } from './gadgets';
import { PULL, TURNS, seatOf, theGun } from './shot';
import { SEA_PACE, SUNK, masked } from './gimmick';
import { DRAIN, WEARY, carriedBy, type Current } from './current';

export type Role = 'survivor' | 'traitor' | 'killer';
export type Status = 'up' | 'down' | 'ghost' | 'escaped';

export const Pose = { stand: 0, dive: 1, slide: 2, rise: 3, climb: 4, swim: 5, low: 6, hang: 7, kick: 8, barrel: 11, fly: 12, haul: 9 } as const;
/** Hanging from an edge or on the way up. */
export const climbing = (p: { pose: number }) => p.pose === Pose.climb || p.pose === Pose.hang || p.pose === Pose.haul;

export interface Input {
  /** Movement in world directions, length 0 to 1. */
  mx: number;
  mz: number;
  /** Where the camera looks. */
  yaw: number;
  pitch: number;
  sprint: boolean;
  jump: boolean;
  /** E is held down. */
  use: boolean;
  /** Holding on to something. Letting go throws it. */
  grab: boolean;
  /** Playing in first person: the body faces where the camera looks. */
  first: boolean;
  /** These are true only on the tick the key was pressed. */
  tapUse: boolean;
  act: boolean;
  feed: boolean;
  drop: boolean;
  lantern: boolean;
  /** R is held down: what is in the pocket (gadgets.ts). */
  gadget: boolean;
  /** The number of an emote (emotes.ts), only on the tick it was chosen. */
  emote: number;
  /** Their island is built and they see it. */
  here: boolean;
}

export const idleInput = (yaw = 0): Input => ({
  mx: 0, mz: 0, yaw, pitch: 0, sprint: false, jump: false, use: false, grab: false, first: false,
  tapUse: false, act: false, feed: false, drop: false, lantern: false, gadget: false, emote: 0, here: false,
});

/** Everything movement needs. */
export interface Mover extends Vec2 {
  y: number;
  vx: number;
  vy: number;
  vz: number;
  /** The way the body faces. It turns towards where you walk. */
  yaw: number;
  /** The way the camera faces. */
  aim: number;
  stamina: number;
  tired: boolean;
  /** Seconds since stamina was last spent. */
  rest: number;
  speed: number;
  stun: number;
  status: Status;
  role: Role;
  hiding: number;
  /** In the basket of the balloon (balloon.ts): it takes them along. */
  seat?: number;
  carry: number;
  /** How fast you go with what you carry: less than 1 when it is too heavy for one. */
  load?: number;
  /** The number of the kind from the pocket that is switched on (gadgets.ts), or 0. */
  using?: number;
  /** What the killer passes for right now (gimmick.ts). */
  guise?: number;
  /** What the totem asks (weight.ts). An answer must not turn the body, or everybody could see which one it was. */
  deal?: number;
  /** What the hands hold on to: a prop's number, or PERSON + a player's id, or -1. AIMS: the musket is at the cheek. */
  grip: number;
  heldBy: number;
  grounded: boolean;
  /** Time left to jump after walking off an edge, and to remember an early press. */
  coyote: number;
  buffer: number;
  jumpHeld: boolean;
  /** Time left facing the camera instead of the way you walk. */
  face: number;
  pose: number;
  poseTime: number;
  /** How high the edge in their hands is. In the air: SPENT once they have pushed off a wall. */
  ledge: number;
  /** Knocked over: physics has the body until this runs out. */
  limp: number;
  q: Quat;
  /** The musket: ticks until it goes off, and below zero until the hands are steady again. */
  fuse: number;
}

/** `guise` from here on, so many of them: he lies there as a thing (gimmick.ts). */
export const POSED = 90;
export const SHAPES = 4;
/** A strike out of that is a leap: this fast ahead and up, some two metres in all. */
const SPRING = 6.5;
const SPRING_UP = 4;
export const PERSON = 1000;
/** In `grip`, which everybody is told anyway: so a friend and the killer see it, and it costs no message. */
export const AIMS = -2;
/** Ticks from the spark to the shot, and from the shot until the hands are steady. */
export const FUSE = 24;
export const KICKED = 40;
const KICK = 4.5;
/** Seconds the kick holds you up. */
export const JOLT = 0.16;

/** Falling is quicker than rising, and letting go of the key early cuts a jump short. */
const RISE = 23;
const FALL = 30;
const CUT = 38;
const JUMP = 7.85;
const TURN = 9.4;
const LOW = 0.72;
/** Things up to this high are stepped over without a jump: logs, stumps, beds. */
const VAULT = 0.76;
/** One push off a wall for each time in the air: up, away from it, and what it costs in breath. */
const KICK_UP = 5.5;
const KICK_OUT = 4.6;
const KICK_COST = 14;
const SPENT = -99;
/** An edge at least this far above the feet is hung from first. */
const ARMS = 0.8;
/** Under the umbrella: how fast one sinks and goes, and how hard it brakes. */
export const SINK = 2.3;
const GLIDE = 5.6;
const BRAKE = 85;
const sails = (p: Mover) => !p.grounded && p.vy <= 0 && uses(p, 'umbrella');
type Hands = { role: Role; guise?: number };
/** The killer's own arms. Behind a friend's face he climbs as that friend would, or everybody could see it. */
const heavy = (p: Hands) => p.role === 'killer' && !masked(p);
/** Halfway between two ticks, so that host and guest count the same one. The killer is heavy. */
const hangs = (p: Hands) => (heavy(p) ? 0.392 : 0.175);
/** Ground steeper than this is a wall. A little less steep, and you slide back down. */
const CLIFF = 1.8;
const SLIDE = 1.55;

export const radiusOf = (p: { role: Role }) => (p.role === 'killer' ? 0.52 : 0.35);
export const heightOf = (p: { role: Role }) => (p.role === 'killer' ? 2.55 : 1.6);
/**
 * How far above the feet the hands find an edge, in the air: as far as they are seen to reach. What they touch they hold, tired or not,
 * straight or askew, early or late. No edge is out of the killer's reach that a survivor gets to off a wall.
 */
const reachOf = (p: Hands) => (heavy(p) ? 2.5 : 1.75);
/** The same with something in the arms: one hand holds it, the other one the edge. Not what is too heavy for one. */
const handFree = (p: Mover) => p.grip < 0 && (p.carry < 0 || (!heavy(p) && (p.load ?? 1) >= 1));
/** In a friend's face he lies as high in the water as that friend. */
/** Whoever is down lies in the water, not a metre under it, or nobody would find them. */
const floatOf = (p: Mover) => (p.role === 'killer' && !masked(p) ? -1.7 : p.status === 'down' ? -0.4 : -1.05);

/** Metres a second. */
export const WALK = 4.4;
export const KILLER_WALK = 4.7;
/** Out of breath after a run, a survivor walks this much slower until he has some back. */
const WINDED = 0.3;
/** Out of breath, nobody runs again before this much of it is back: a third. */
export const WIND = 34;
/** Faster than this counts as running: for ears, tracks, animals, the music and the computer players. */
export const RUNS = 5.6;
/** With something in your arms both paces are slower, and so is the line between them. */
export const runs = (p: { speed: number; carry: number }) => p.speed > (p.carry >= 0 ? 4.4 : RUNS);

export function topSpeed(p: Mover, sprint: boolean, bloodMoon: boolean): number {
  if (p.status === 'down') return 0.8;
  // In a friend's face he walks exactly like that friend.
  let v = p.role !== 'killer' ? (sprint ? 7 : WALK - WINDED * clamp((60 - p.stamina) / 40, 0, 1)) : masked(p) ? WALK : (sprint ? 6.6 : KILLER_WALK) * (bloodMoon ? 1.15 : 1);
  if (p.carry >= 0) v *= 0.82;
  if (p.carry >= 0 || p.role === 'killer') v *= p.load ?? 1;
  if (p.grip >= 0) v *= 0.7;
  // Behind an open umbrella nobody runs.
  if (uses(p, 'umbrella') && p.grounded) v *= 0.72;
  // Nobody runs with a burning fuse at their cheek.
  if (p.fuse > 0) v *= 0.45;
  else if (p.grip === AIMS) v *= 0.55;
  if (p.heldBy >= 0) v *= 0.35;
  return v;
}

const towards = (from: number, to: number, step: number) => (Math.abs(to - from) <= step ? to : from + Math.sign(to - from) * step);
export const angleBetween = (from: number, to: number) => {
  const d = (to - from) % (Math.PI * 2);
  return d > Math.PI ? d - Math.PI * 2 : d < -Math.PI ? d + Math.PI * 2 : d;
};

function setPose(p: Mover, pose: number): void {
  if (p.pose === pose) return;
  p.pose = pose;
  p.poseTime = 0;
}

/** Where the keys push this tick, and the size of the body that goes there. */
interface Go {
  dx: number;
  dz: number;
  wants: number;
  radius: number;
  height: number;
  dt: number;
}

export function movePlayer(p: Mover, input: Input, dt: number, bloodMoon: boolean, frozen: boolean): void {
  p.aim = input.yaw;
  p.stun = Math.max(0, p.stun - dt);
  p.poseTime += dt;
  p.rest += dt;
  // F as an answer to the totem shows nobody that it was F.
  p.face = input.act || (input.feed && !isAsked(p.deal ?? 0)) || input.emote ? 0.45 : Math.max(0, p.face - dt);
  const pressed = input.jump && !p.jumpHeld;
  p.jumpHeld = input.jump;
  // Pressed while climbing or reeling, it waits until you can.
  if (pressed) p.buffer = 0.12;
  else if (!climbing(p) && p.stun <= 0) p.buffer = Math.max(0, p.buffer - dt);
  p.coyote = Math.max(0, p.coyote - dt);
  if (p.hiding >= 0 || p.status === 'escaped' || p.seat) {
    p.vx = p.vy = p.vz = p.speed = 0;
    if (p.hiding >= 0) rise(p);
    return;
  }
  // Someone or something else is moving this body.
  if (p.limp > 0 || (p.heldBy >= 0 && p.status === 'down')) {
    p.speed = 0;
    setPose(p, Pose.stand);
    return;
  }
  if (p.status === 'up' && p.pose === Pose.barrel) return sit(p, dt);
  if (p.status === 'up' && p.pose === Pose.fly) return soar(p, dt);
  if (p.fuse) burn(p);
  const length = Math.min(1, hypot(input.mx, input.mz));
  const wants = !frozen && p.stun <= 0 && length > 0.05 ? length : 0;
  const dx = wants ? input.mx / hypot(input.mx, input.mz) : 0;
  const dz = wants ? input.mz / hypot(input.mx, input.mz) : 0;
  if (p.status === 'ghost') return drift(p, dx * wants, dz * wants, dt);

  const radius = radiusOf(p);
  const tall = heightOf(p);
  const upright = p.status === 'up';
  const free = !frozen && p.stun <= 0 && upright;

  if (p.ledge === SPENT && p.grounded) p.ledge = 0;
  if (sails(p) && (p.pose === Pose.dive || p.pose === Pose.kick)) setPose(p, Pose.stand);

  // --- What the body is doing ---
  if (p.pose === Pose.hang && !hang(p, dx * wants, dz * wants, dt)) return;
  if (p.pose === Pose.haul) return haul(p, dt, wants ? topSpeed(p, input.sprint && !p.tired, bloodMoon) * wants : 1.6, radius);
  if (p.pose === Pose.climb) return climb(p, dt, wants ? topSpeed(p, input.sprint && !p.tired, bloodMoon) * wants : 3, radius);
  const flat = p.pose === Pose.dive || p.pose === Pose.slide;
  stance(p, flat, upright, wants, dx, dz, radius);
  const height = p.role === 'killer' ? (p.pose === Pose.low ? LOW : tall) : flat || p.pose === Pose.low || !upright ? LOW : tall;

  const go: Go = { dx, dz, wants, radius, height, dt };

  // Nobody runs backwards. Looking over your shoulder costs you speed.
  const facing = input.first ? dx * sin(p.aim) + dz * cos(p.aim) : 1;
  const sprinting = wants > 0.1 && input.sprint && !p.tired && upright && !flat && p.pose !== Pose.low && p.grip !== AIMS && facing > -0.5;
  // Pressing against a wall or a crate costs no breath, only going fast does.
  const pace = Math.min(p.pose === Pose.swim ? 2.4 : 9, topSpeed(p, false, bloodMoon));
  const sea = carriedBy(p);
  tire(p, sprinting && hypot(p.vx, p.vz) > pace * 1.05, sea.deep, dt);

  const swimming = p.pose === Pose.swim;
  const top = steer(p, go, sprinting, facing, bloodMoon, sea);

  // --- Which way to face ---
  const looking = p.face > 0 || p.grip >= 0 || p.grip === AIMS || (p.grounded && uses(p, 'umbrella'));
  if (input.first && !flat) p.yaw = p.aim;
  else if (!flat && p.pose !== Pose.kick && (looking || wants)) {
    const want = looking ? p.aim : atan2(dx, dz);
    const turn = angleBetween(p.yaw, want);
    p.yaw += clamp(turn, -TURN * dt * (looking ? 1.6 : 1), TURN * dt * (looking ? 1.6 : 1));
  }

  // --- Jumping and diving ---
  if (free && input.act && p.grounded && (p.guise ?? 0) >= POSED && p.guise! < POSED + SHAPES) spring(p);
  if (free && p.buffer > 0 && !flat && !swimming && mayKick(p, go)) kick(p, go);
  else if (free && pressed && !flat && !swimming && mayDive(p, go)) dive(p, dx, dz, wants);
  // Swimming or wading, whoever goes on against the pier or the boat gets out by themselves.
  const wet = swimming || (p.y < -0.2 && p.grounded && !flat && atPier(p));
  if (free && wet && ((swimming && pressed) || (wants > 0.3 && atPier(p))) && climbOut(p, dx, dz, wants)) return;
  if (free && p.buffer > 0 && !flat && (p.grounded || p.coyote > 0) && p.pose !== Pose.low) {
    p.vy = swimming ? 5 : JUMP;
    p.grounded = false;
    p.coyote = p.buffer = 0;
    if (swimming) setPose(p, Pose.stand);
  }

  // --- Go ---
  const { x: fromX, z: fromZ } = p;
  const came = hypot(p.vx, p.vz);
  const wall = travel(p, go, sea);
  // Going towards an edge is enough to take hold of it, and so is jump held down before one.
  const edge = free && !p.grounded && !flat && !swimming && handFree(p) && (wants || (input.jump && p.ledge !== SPENT)) ? findEdge(p, wants ? dx : sin(p.yaw), wants ? dz : cos(p.yaw), radius) : 0;
  if (edge === 2) return;
  // With the hands nearly there, nobody is steered round it.
  if (wall && !edge && free && wants && !flat && !swimming) {
    const moved = hypot(p.x - fromX, p.z - fromZ);
    if (p.grounded) graze(p, wall, go, came);
    meetWall(p, wall, go, top, moved < top * 0.3 * dt);
  }

  fall(p, dt, radius, height);
  p.speed = hypot(p.vx, p.vz);
}

/** In the cannon: its barrel follows the eyes, slowly. */
function sit(p: Mover, dt: number): void {
  p.yaw += clamp(angleBetween(p.yaw, p.aim), -TURNS * dt, TURNS * dt);
  p.vx = p.vy = p.vz = p.speed = p.buffer = 0;
  p.grounded = true;
  const g = theGun();
  if (g) Object.assign(p, seatOf(g, p.yaw));
}

/** Shot out of it: nothing steers a body up there. The way was found free before (shot.ts). */
function soar(p: Mover, dt: number): void {
  const from = p.y;
  p.vy -= PULL * dt;
  p.x += p.vx * dt;
  p.y += p.vy * dt;
  p.z += p.vz * dt;
  p.speed = hypot(p.vx, p.vz);
  p.grounded = false;
  p.buffer = 0;
  if (p.vy > 0) return;
  const floor = floorHeight(p.x, p.z, from, 0.3);
  if (p.y > floor) return;
  p.y = floor;
  p.vx *= 0.34;
  p.vz *= 0.34;
  p.vy = 0;
  p.grounded = true;
  p.stun = Math.max(p.stun, 0.4);
  setPose(p, Pose.stand);
}

/** The fuse burns whatever you do, and the kick pushes you back. */
function burn(p: Mover): void {
  p.face = Math.max(p.face, 0.3);
  if (p.fuse < 0) return void p.fuse++;
  if (--p.fuse > 0) return;
  p.fuse = -KICKED;
  p.vx -= sin(p.aim) * KICK;
  p.vz -= cos(p.aim) * KICK;
  p.stun = Math.max(p.stun, JOLT);
}

/** Gets up from a slide, and ducks under low things, such as the top of a window. */
function stance(p: Mover, flat: boolean, upright: boolean, wants: number, dx: number, dz: number, radius: number): void {
  // Jump cuts a slide short.
  // These times lie halfway between two ticks, so that host and guest count the same one.
  if (p.pose === Pose.slide && (p.poseTime > 0.908 || p.speed < 1.4 || (p.poseTime > 0.458 && p.buffer > 0))) setPose(p, Pose.rise);
  if (p.pose === Pose.rise && p.poseTime > 0.325) setPose(p, Pose.stand);
  // Slid in under something: stay down.
  if (p.pose === Pose.rise && upright && ducks(p, 0, 0, radius)) setPose(p, Pose.low);
  if (p.pose === Pose.kick && !p.grounded && p.poseTime < 0.258) return;
  if (!flat && p.pose !== Pose.swim && p.pose !== Pose.rise) {
    const cramped = upright && (ducks(p, 0, 0, radius) || (wants > 0 && ducks(p, dx * 0.45, dz * 0.45, radius)));
    setPose(p, cramped ? Pose.low : Pose.stand);
  }
}

/** In the air, with free hands and room ahead. Just before landing, the press is kept for the next jump instead. */
function mayDive(p: Mover, { dx, dz, wants, radius }: Go): boolean {
  if (p.grounded || p.coyote > 0 || p.carry >= 0 || p.grip >= 0 || p.stamina <= 8 || p.vy > JUMP || uses(p, 'umbrella')) return false;
  const below = p.y - floorHeight(p.x, p.z, p.y, radius);
  return (p.vy > -2 || below > Math.max(0.7, p.vy * -0.13)) && (!wants || open(p, p.x + dx * 0.6, p.z + dz * 0.6, radius, LOW));
}

/** Speeds up, slows down and turns along the ground, in water and in the air. Returns the speed aimed for. */
function steer(p: Mover, { dx, dz, wants, radius, dt }: Go, sprinting: boolean, facing: number, bloodMoon: boolean, sea: Current): number {
  const swimming = p.pose === Pose.swim;
  let top = topSpeed(p, sprinting, bloodMoon) * wants;
  if (swimming) top = p.guise === SUNK ? SEA_PACE * wants : Math.min(top, sprinting ? 3.6 : sea.deep && p.tired ? WEARY : 2.4);
  else if (sails(p)) top = GLIDE * wants;
  else if (p.pose === Pose.low) top = Math.min(top, p.grounded ? 3 : 5);
  else if (p.pose === Pose.rise) top *= 0.3;
  else if (p.grounded && p.y < -0.35) top = p.guise === SUNK ? SEA_PACE * wants : top * 0.65;
  if (facing < 0) top += (Math.min(top, 3.7) - top) * Math.min(1, facing * -2);
  if (wants && p.grounded && !swimming && heavyAhead(p, dx, dz, radius)) top = Math.min(top, p.role === 'killer' ? 4 : 2.9);
  let push = 0;
  if (p.grounded && p.y - landHeight(p.x, p.z) < 0.05) {
    const { gx, gz, steep } = steepness(p.x, p.z);
    top *= 1 - 0.32 * clamp(gx * dx + gz * dz, 0, 1.2);
    if (steep > SLIDE) {
      push = (steep - SLIDE + 0.2) * 26 * dt;
      p.vx -= (gx / steep) * push;
      p.vz -= (gz / steep) * push;
    }
  }
  if (p.pose === Pose.dive || p.pose === Pose.slide) {
    if (p.pose === Pose.slide) {
      slow(p, 7.5 * dt);
      // You can lean into a bend a little.
      if (wants) {
        const v = hypot(p.vx, p.vz);
        const way = atan2(p.vx, p.vz);
        p.yaw = way + clamp(angleBetween(way, atan2(dx, dz)), -1.5 * dt, 1.5 * dt);
        p.vx = sin(p.yaw) * v;
        p.vz = cos(p.yaw) * v;
      }
    }
  } else {
    const speeding = top > 0;
    // Turning round bites harder than setting off, so changes of mind feel crisp.
    let grip = !speeding ? 35 : p.vx * dx + p.vz * dz < 0 ? 40 : 31;
    if (swimming) grip = 8;
    else if (sails(p)) grip = speeding ? 6 : 1.5;
    else if (!p.grounded) grip *= p.pose === Pose.kick && hypot(p.vx, p.vz) > 3 ? 0.05 : speeding ? 0.3 : 0.15;
    else if (p.stun > 0) grip = 12;
    // Being dragged, your feet hardly hold.
    else if (p.heldBy >= 0) grip = 10;
    if (push) grip *= 0.35;
    const ex = dx * top - p.vx;
    const ez = dz * top - p.vz;
    const e = hypot(ex, ez);
    const step = Math.min(1, (grip * dt) / (e || 1));
    p.vx += ex * step;
    p.vz += ez * step;
  }
  return top;
}

/** Moves the body and stops it at walls, in steps short enough not to pass through any. Returns the last wall touched. */
function travel(p: Mover, { dt, radius, height }: Go, sea: Current): Vec2 | undefined {
  const steps = Math.ceil((hypot(p.vx, p.vz) * dt) / 0.2) || 1;
  const { x: fromX, z: fromZ } = p;
  let wall: Vec2 | undefined;
  for (let i = 0; i < steps; i++) {
    const { x, z } = p;
    // The water moves, and the swimmer in it.
    p.x += ((p.vx + sea.x) * dt) / steps;
    p.z += ((p.vz + sea.z) * dt) / steps;
    wall = undefined;
    for (let n = 0; n < 3; n++) {
      const hit = n < 2 ? pushOut(p, radius, height, p.grip) : p.pose === Pose.swim ? undefined : cliff(p, x, z);
      if (!hit) continue;
      wall = hit;
      const into = p.vx * hit.x + p.vz * hit.z;
      if (into >= 0) continue;
      p.vx -= hit.x * into;
      p.vz -= hit.z * into;
    }
  }
  seaEnds(p, fromX, fromZ);
  return wall;
}

function tire(p: Mover, sprinting: boolean, deep: boolean, dt: number): void {
  // An energy drink (drink.ts): for now nothing makes them tired.
  if (uses(p, 'drink')) { p.stamina = Math.min(100, p.stamina + 60 * dt); p.tired = false; p.rest = 0; return; }
  if (sprinting || deep) {
    p.stamina -= ((sprinting ? (p.role === 'killer' ? 12 : 15) : 0) + (deep ? DRAIN : 0)) * dt;
    p.rest = 0;
  } else if (p.rest > 0.8) p.stamina += 20 * dt;
  p.stamina = clamp(p.stamina, 0, 100);
  if (p.stamina <= 0) p.tired = true;
  else if (p.stamina >= WIND) p.tired = false;
}

/** Running past a trunk, a post or the end of a wall takes no more than a little speed: you go round it. Along a wall it does. */
function graze(p: Mover, wall: Vec2, { dx, dz, radius, height }: Go, came: number): void {
  const into = -(dx * wall.x + dz * wall.z);
  const v = hypot(p.vx, p.vz);
  // Not so fast to the side that you shoot past the doorway.
  const keep = Math.min(came * 0.95, 4.5 / into);
  if (into < 0.2 || v < 0.3 || v >= keep) return;
  // It fades in, so that a rounding error on the way to a guest stays a small one.
  const go = v + (keep - v) * clamp((came - 2.5) / 1.5, 0, 1) * clamp((0.99 - into) / 0.03, 0, 1);
  const [x, z] = [p.vx / v, p.vz / v];
  for (const d of [0.3, 0.6, 0.9, 1.2]) {
    if (!open(p, p.x + x * d, p.z + z * d, radius, height)) return;
    if (!open(p, p.x + x * d - wall.x * 0.3, p.z + z * d - wall.z * 0.3, radius, height)) continue;
    p.vx = x * go;
    p.vz = z * go;
    return;
  }
}

/** Pressing against something: climb it, step over it, or slip past its edge. */
function meetWall(p: Mover, wall: Vec2, go: Go, top: number, wedged: boolean): void {
  const { dx, dz, radius, height } = go;
  const into = -(dx * wall.x + dz * wall.z);
  if (!p.grounded) {
    // Off to one side of a window: find the hole.
    if (into > 0.75) slip(p, wall, { ...go, height: p.role === 'killer' ? height : LOW }, top);
    return;
  }
  if (into > 0.6 && grabLedge(p, wall, radius, VAULT, 0.12)) return;
  // Wedged between two things, the last one touched may not be the one in the way.
  const ahead = { x: -dx, z: -dz };
  if (wedged && grabLedge(p, ahead, radius, VAULT, 0.12)) return;
  if (wedged || into > 0.75) slip(p, into > 0.75 ? wall : ahead, go, top);
}

function slow(p: Mover, by: number): void {
  const v = hypot(p.vx, p.vz);
  const keep = v > by ? (v - by) / v : 0;
  p.vx *= keep;
  p.vz *= keep;
}

/** Up off the ground and at them, where he looks. */
function spring(p: Mover): void {
  p.yaw = p.aim;
  p.vx = sin(p.aim) * SPRING;
  p.vz = cos(p.aim) * SPRING;
  p.vy = SPRING_UP;
  p.grounded = false;
  p.coyote = p.buffer = 0;
}

function dive(p: Mover, dx: number, dz: number, wants: number): void {
  if (wants) p.yaw = atan2(dx, dz);
  const v = clamp(hypot(p.vx, p.vz) + 2.2, 6.8, 9);
  p.vx = sin(p.yaw) * v;
  p.vz = cos(p.yaw) * v;
  // It lifts a jump, but does not undo a long fall.
  p.vy = p.vy > -2 ? Math.max(p.vy, 2.6) : p.vy + 4.6;
  p.stamina = Math.max(0, p.stamina - 14);
  p.rest = 0;
  p.buffer = 0;
  setPose(p, Pose.dive);
}

/** Which way the land rises here, and how steeply. */
function steepness(x: number, z: number): { gx: number; gz: number; steep: number } {
  const gx = (landHeight(x + 0.4, z) - landHeight(x - 0.4, z)) / 0.8;
  const gz = (landHeight(x, z + 0.4) - landHeight(x, z - 0.4)) / 0.8;
  return { gx, gz, steep: hypot(gx, gz) };
}

/** Land too steep to stand on holds you like a wall. Returns the way it faces. */
function cliff(p: Mover, fromX: number, fromZ: number): Vec2 | undefined {
  const rise = landHeight(p.x, p.z) - p.y;
  if (rise < 0.02) return undefined;
  const { gx, gz, steep } = steepness(p.x, p.z);
  if (steep < CLIFF) return undefined;
  const wall = { x: -gx / steep, z: -gz / steep };
  // Back out to where the ground is at your feet, but no further than you came.
  const by = Math.min(rise / steep, hypot(p.x - fromX, p.z - fromZ));
  p.x += wall.x * by;
  p.z += wall.z * by;
  return wall;
}

/** Is there room here only for someone bent double, such as in a window? */
function mustDuck(p: Mover, dx: number, dz: number, radius: number): boolean {
  const at = { x: p.x + dx, y: p.y, z: p.z + dz };
  return !fits(at, radius - 0.06, heightOf(p)) && fits(at, radius - 0.06, LOW);
}

/** The killer only ducks when he got up right under something: windows stay shut to him. */
const ducks = (p: Mover, dx: number, dz: number, radius: number) => mustDuck(p, dx, dz, radius)
  && (p.role !== 'killer' || (p.grounded && roofAt(p.x, p.z, p.y + LOW, radius) < p.y + heightOf(p)));

/** Is this the top of a wall, right under the roof? No hand gets in between: many roofs are only drawn, and one would drop through into the room. */
function roofed(x: number, z: number, top: number, room = 0.6): boolean {
  return ROOFS.some((r) => {
    if (top < r.y - room || top > r.y + 0.3) return false;
    const [s, c, dx, dz] = [sin(r.turn), cos(r.turn), x - r.x, z - r.z];
    return Math.abs(dx * c - dz * s) < r.w / 2 && Math.abs(dx * s + dz * c) < r.d / 2;
  });
}

/** In the air: takes hold of the nearest edge that way (2), a hand's breadth before the chest is at it, or says that this jump will get there (1). */
function findEdge(p: Mover, dx: number, dz: number, radius: number): number {
  const up = reachOf(p);
  const most = p.y + up + (p.vy > 0 ? (p.vy * p.vy) / (2 * RISE) : 0);
  const seen: { gap: number; deep: number; top: number; x: number; z: number }[] = [];
  for (const list of [solidsAt(p.x, p.z), movable]) for (const o of list) {
    if (o.bounce || o.id === p.grip || o.y1 < p.y + STEP || o.y1 > most) continue;
    const gap = gapTo(o, p.x, p.z);
    if (gap > radius + 0.25 || gap <= 0) continue;
    const x = (p.x - o.x) * o.cos - (p.z - o.z) * o.sin;
    const z = (p.x - o.x) * o.sin + (p.z - o.z) * o.cos;
    // Straight at the side they are nearest to. Round things have it everywhere.
    const [nx, nz] = o.r ? [x / (gap + o.r), z / (gap + o.r)] : [(x - clamp(x, -o.hx, o.hx)) / gap, (z - clamp(z, -o.hz, o.hz)) / gap];
    const wall = { x: nx * o.cos + nz * o.sin, z: nz * o.cos - nx * o.sin };
    if (dx * wall.x + dz * wall.z > -0.25) continue;
    // The top of a thin wall is no deeper than the wall.
    const thick = o.r || (Math.abs(nx) > Math.abs(nz) ? o.hx : o.hz);
    seen.push({ gap, deep: gap - radius + Math.min(0.3, thick), top: o.y1, ...wall });
  }
  seen.sort((a, b) => a.gap - b.gap);
  let soon = 0;
  for (const s of seen) {
    // Going up fast it is still coming nearer: a low one gets under the chest, a high one is hung from at the top of the jump.
    if (p.vy < (s.top > p.y + ARMS ? 1.2 : 4) && s.top <= p.y + up) { if (grabLedge(p, s, radius, up, s.deep)) return 2; }
    else if (ledgeAt(p, s, radius, s.top - p.y, s.deep) !== undefined) soon = 1;
  }
  // The edge of a rock face: as far in as there is ground to stand on.
  if (p.vy > 1.2 || landHeight(p.x + dx * (radius + 0.1), p.z + dz * (radius + 0.1)) < p.y + 0.3) return soon;
  return [0.3, 0.45].some((deep) => grabLedge(p, { x: -dx, z: -dz }, radius, up, deep)) ? 2 : soon;
}

/** How high the top of something is that you can pull yourself up onto, within `up` of your feet. */
function ledgeAt(p: Mover, wall: Vec2, radius: number, up: number, deep: number): number | undefined {
  const x = p.x - wall.x * (radius + deep);
  const z = p.z - wall.z * (radius + deep);
  const top = floorHeight(x, z, p.y + up - STEP, 0.1, p.grip);
  if (top < p.y + STEP || top > p.y + up + 0.001) return undefined;
  // Nor a locker in a hut: up there one would stand with the head in the roof.
  // The end of a trunk or a thin post holds only whoever nearly stands on it, or one would go from tree to tree. Not so the killer: he comes after you.
  if (!heavy(p) && top > p.y + 1.2 && solidsAt(x, z).some((o) => o.r > 0 && o.r < 0.7 && (o.r < 0.25 || o.y1 - o.y0 > 4.3 || roofed(x, z, top, 1.7)) && Math.abs(o.y1 - top) < 0.01)) return undefined;
  if (roofed(x, z, top)) return undefined;
  // Not a cupboard on the far side of the wall, the lower of two crates, or a foothold on a cliff.
  for (const d of [radius, radius + deep / 2, radius + deep]) if (pushOut({ x: p.x - wall.x * d, y: top, z: p.z - wall.z * d }, 0.1, LOW, p.grip)) return undefined;
  if (top <= landHeight(x, z) && steepness(x, z).steep > SLIDE) return undefined;
  if (roofAt(x, z, top + 0.05, radius) < top + (p.role === 'killer' ? 2.6 : LOW + 0.05)) return undefined;
  return top;
}

/** Takes hold of it. */
function grabLedge(p: Mover, wall: Vec2, radius: number, up: number, deep: number): boolean {
  const top = ledgeAt(p, wall, radius, up, deep);
  if (top === undefined) return false;
  p.ledge = top;
  p.yaw = atan2(-wall.x, -wall.z);
  // A stump or the edge of a deck hardly slows a runner: the first bit is one step up, as on stairs.
  if (p.grounded && up === VAULT) {
    p.y = Math.min(top - 0.05, p.y + 0.35);
    p.grounded = false;
  }
  p.vx = p.vz = p.vy = 0;
  setPose(p, !p.grounded && top - p.y > ARMS ? Pose.hang : Pose.climb);
  return true;
}

/** How high above the ground a jump and the arms get this body. */
export const armsOf = (p: Hands & { tired: boolean; ledge: number }) => (JUMP * JUMP) / (2 * RISE) + reachOf(p) - 0.12;

/** Where to stand to pull yourself up to `p`, over the edge that lies in this direction from there. For the ways of computer players. */
export function holds(p: Vec2 & { y: number }, d: Vec2, radius: number, tall: number, up: number): (Vec2 & { y: number }) | undefined {
  // The last bit of floor before the edge, where the hands go.
  let edge = 0;
  while (edge < 0.7 && Math.abs(floorHeight(p.x + d.x * (edge + 0.1), p.z + d.z * (edge + 0.1), p.y, 0.1) - p.y) < 0.05) edge += 0.1;
  if (edge >= 0.7) return undefined;
  const hand = { x: p.x + d.x * (edge - 0.2), z: p.z + d.z * (edge - 0.2), y: p.y };
  if (roofed(hand.x, hand.z, p.y) || pushOut({ ...hand }, 0.1, LOW) || roofAt(hand.x, hand.z, p.y + 0.05, radius) < p.y + tall + 0.15) return undefined;
  for (let far = radius + 0.05; far < radius + 0.6; far += 0.15) {
    const foot = { x: p.x + d.x * (edge + far), z: p.z + d.z * (edge + far), y: 0 };
    foot.y = floorHeight(foot.x, foot.z, p.y - STEP - 0.1, radius);
    if (p.y - foot.y > up || foot.y < -0.7) continue;
    if (fits(foot, radius - 0.02, Math.max(tall, p.y - foot.y + 0.6))) return foot;
  }
  return undefined;
}

/** The nearest flat wall within `far` of the middle of the body, tall and wide enough for a foot, and the way it faces. Trunks, posts and loose things are none. */
function wallAt(p: Mover, far: number): (Vec2 & { top: number }) | undefined {
  let wall: (Vec2 & { top: number }) | undefined;
  for (const o of solidsAt(p.x, p.z)) {
    if (o.r || o.bounce || o.id !== undefined || o.y0 > p.y + 0.5 || o.y1 < p.y + 0.9) continue;
    const gap = gapTo(o, p.x, p.z);
    if (gap >= far || gap < 0) continue;
    const x = (p.x - o.x) * o.cos - (p.z - o.z) * o.sin;
    const z = (p.x - o.x) * o.sin + (p.z - o.z) * o.cos;
    const ends = Math.abs(x) - o.hx > Math.abs(z) - o.hz;
    // Past its corner, or no wider than a post.
    if (ends ? o.hz < 0.35 || Math.abs(z) > o.hz : o.hx < 0.35 || Math.abs(x) > o.hx) continue;
    far = gap;
    const [nx, nz] = ends ? [Math.sign(x), 0] : [0, Math.sign(z)];
    wall = { x: nx * o.cos + nz * o.sin, z: nz * o.cos - nx * o.sin, top: o.y1 };
  }
  return wall;
}

/** In the air before a wall that is higher than the chest, with the face to it: the hands go to it, whether they find an edge or slide down. */
export const atWall = (p: Mover): boolean => {
  if (p.grounded || p.carry >= 0 || p.grip >= 0 || (p.pose !== Pose.stand && p.pose !== Pose.kick) || p.ledge === SPENT && p.pose === Pose.stand) return false;
  const wall = wallAt(p, radiusOf(p) + 0.3);
  return !!wall && wall.top > p.y + 1.1 && sin(p.yaw) * wall.x + cos(p.yaw) * wall.z < -0.55;
};

/** Before an edge that one jump does not reach and a push off the wall does: the moment to be told of it. */
export function tooHigh(p: Mover): boolean {
  const wall = !heavy(p) && p.grounded && p.carry < 0 ? wallAt(p, 0.7) : undefined;
  return !!wall && wall.top - p.y > 3.1 && wall.top - p.y < 3.4 && sin(p.yaw) * wall.x + cos(p.yaw) * wall.z < -0.7 && !roofed(p.x - wall.x, p.z - wall.z, wall.top);
}

/** Off the wall: once for each time in the air, with free hands and breath left. Along a wall the same key is a dive. */
function mayKick(p: Mover, { dx, dz, wants, radius }: Go): boolean {
  if (heavy(p) || p.grounded || p.coyote > 0 || p.ledge === SPENT || p.carry >= 0 || p.grip >= 0 || p.heldBy >= 0 || p.tired || p.stamina < KICK_COST || p.pose !== Pose.stand) return false;
  const wall = wallAt(p, radius + 0.22);
  return !!wall && Math.abs(wants ? dx * wall.x + dz * wall.z : sin(p.yaw) * wall.x + cos(p.yaw) * wall.z) > 0.35;
}

/** A foot against the wall. Pressing on towards it you go up along it, to an edge that was too high. Otherwise up and away, sideways where you want. */
function kick(p: Mover, { dx, dz, wants, radius }: Go): void {
  const wall = wallAt(p, radius + 0.22)!;
  const up = wants > 0 && dx * wall.x + dz * wall.z < 0;
  const out = up ? 1 : KICK_OUT;
  const along = (dz * wall.x - dx * wall.z) * wants * (up ? 1 : 4.4);
  p.vx = wall.x * out - wall.z * along;
  p.vz = wall.z * out + wall.x * along;
  // Pushed early or late, it is always enough for an edge it is meant for, and never for the top of a house.
  const meant = up && wall.top - floorHeight(p.x, p.z, p.y, radius) < 3.4;
  p.vy = meant ? clamp(Math.sqrt(2 * RISE * Math.max(0, wall.top - p.y - 1.45)), KICK_UP, 8.6) : KICK_UP;
  p.yaw = up ? atan2(-wall.x, -wall.z) : atan2(p.vx, p.vz);
  p.stamina -= KICK_COST;
  p.rest = p.buffer = 0;
  p.ledge = SPENT;
  setPose(p, Pose.kick);
}

/** From this far below the edge the chest comes over it. */
export const OVER = 0.72;
/** Out of breath, or with something in the other arm, everything on the wall takes longer. */
const effort = (p: Mover) => (heavy(p) ? 0.7 : 1) * (p.tired ? 0.7 : 1) * (p.carry >= 0 ? 0.8 : 1);

/** By the hands from an edge for a moment, coming to arm's length, then up. Whoever pulls back lets go. True once it goes up. */
function hang(p: Mover, dx: number, dz: number, dt: number): boolean {
  p.vx = p.vy = p.vz = p.speed = 0;
  if (dx * sin(p.yaw) + dz * cos(p.yaw) < -0.4) {
    p.ledge = SPENT;
    p.buffer = 0;
    setPose(p, Pose.stand);
    return false;
  }
  const low = p.ledge - (heavy(p) ? 1.93 : 1.53);
  p.y = p.y > low ? Math.max(low, p.y - 0.7 * dt) : Math.min(low, p.y + 1.3 * dt);
  nearer(p, dt);
  // Halfway between two ticks here too.
  if (p.poseTime < hangs(p) + (p.tired ? 0.15 : 0)) return false;
  setPose(p, Pose.haul);
  return true;
}

/** The hands had it before the chest was there: the body swings in to the wall. */
function nearer(p: Mover, dt: number): void {
  const [x, z] = [p.x + sin(p.yaw) * 1.6 * dt, p.z + cos(p.yaw) * 1.6 * dt];
  if (landHeight(x, z) > p.y + 0.3 || !open(p, x, z, radiusOf(p), heightOf(p))) return;
  p.x = x;
  p.z = z;
}

/** Up by the arms: a strong pull, slow where the elbows turn over and the chest comes across the edge, then a push, a knee and the feet. */
function haul(p: Mover, dt: number, v: number, radius: number): void {
  const left = p.ledge - p.y;
  p.vx = p.vy = p.vz = p.speed = 0;
  if (left >= OVER) nearer(p, dt);
  p.y = Math.min(p.ledge + 0.02, p.y + (2.1 + 2.2 * Math.min(1, (left - 0.6) * (left - 0.6))) * effort(p) * dt);
  // Across the edge with the chest, and not let go before there is something under the feet.
  if (left < OVER) {
    const at = { x: p.x + sin(p.yaw) * 1.45 * effort(p) * dt, y: p.ledge, z: p.z + cos(p.yaw) * 1.45 * effort(p) * dt };
    if (!pushOut({ ...at }, radius - 0.02, LOW, p.grip)) Object.assign(p, { x: at.x, z: at.z });
    else if (p.y > p.ledge) p.poseTime += 9;
  }
  if (p.y < p.ledge + 0.019 || (p.poseTime < 1.9 && floorHeight(p.x, p.z, p.ledge, radius) < p.ledge - 0.3)) return;
  p.vx = sin(p.yaw) * v;
  p.vz = cos(p.yaw) * v;
  p.grounded = false;
  p.coyote = 0.15;
  setPose(p, p.role !== 'killer' && ducks(p, sin(p.yaw) * 0.45, cos(p.yaw) * 0.45, radius) ? Pose.low : Pose.stand);
}

/** Is a crate, keg or log being pushed along? */
function heavyAhead(p: Mover, dx: number, dz: number, radius: number): boolean {
  return movable.some((o) => {
    if (o.id === undefined || o.id === p.grip || o.y1 <= p.y + STEP || o.y0 > p.y + 1) return false;
    const x = o.x - p.x;
    const z = o.z - p.z;
    const d = hypot(x, z);
    return d < radius + (o.r || Math.min(o.hx, o.hz)) + 0.3 && x * dx + z * dz > 0.85 * d;
  });
}

/** Walking straight into the edge of a doorway or a trunk: go round it, if that takes only a small step aside. */
function slip(p: Mover, wall: Vec2, { dx, dz, radius, height }: Go, top: number): void {
  const right = { x: -wall.z, z: wall.x };
  const lean = dx * right.x + dz * right.z;
  const v = p.vx * right.x + p.vz * right.z;
  // Nearly dead centre, keep to the side already chosen, or a thin post holds you for ever.
  const going = Math.abs(v) > 0.3 && (Math.abs(lean) < 0.5 || v * lean > 0);
  const first = (going ? v : lean) < 0 ? -1 : 1;
  const near = [0.2, 0.4, 0.6, 0.85];
  const tries = going ? [...near.map((d) => d * first), ...near.map((d) => d * -first)] : near.flatMap((d) => [d * first, d * -first]);
  for (const d of tries) {
    const x = p.x + right.x * d;
    const z = p.z + right.z * d;
    if (!open(p, x, z, radius, height) || !open(p, x - wall.x * 0.4, z - wall.z * 0.4, radius, height)) continue;
    const side = Math.sign(d);
    const add = side * Math.max(side * v, Math.min(top * 0.6, 4.2)) - v;
    p.vx += right.x * add;
    p.vz += right.z * add;
    return;
  }
}

const open = (p: Mover, x: number, z: number, radius: number, height: number) => !pushOut({ x, z, y: p.y }, radius - 0.02, height, p.grip);

/** In the water beside the pier or the boat. Here swimming on is enough to get out, also over the rails. */
function atPier(p: Mover): boolean {
  const { out, side } = alongPier(p);
  return out > -2 && out < PIER_SIZE.length + 2 && side > -4 && side < 7;
}

/** From the water onto a pier or a rock, even when it hangs over your head. */
function climbOut(p: Mover, dx: number, dz: number, wants: number): boolean {
  const sx = wants ? dx : sin(p.yaw);
  const sz = wants ? dz : cos(p.yaw);
  const high = atPier(p) ? PIER_SIZE.top + 1.05 : p.y + 2.5;
  for (const d of [0.1, 0.45, 0.8, 1.1]) {
    if (d > radiusOf(p) + 0.5) break;
    const top = floorHeight(p.x + sx * d, p.z + sz * d, high - STEP, 0.1, p.grip);
    if (top < p.y + 1.2 || top > high) continue;
    // Not up into a railing or a crate on the deck.
    if (pushOut({ x: p.x, y: top, z: p.z }, radiusOf(p) - 0.02, LOW, p.grip)) continue;
    p.ledge = top;
    p.yaw = atan2(sx, sz);
    p.buffer = 0;
    p.vx = p.vy = p.vz = 0;
    p.grounded = false;
    setPose(p, Pose.climb);
    return true;
  }
  return false;
}

function climb(p: Mover, dt: number, v: number, radius: number): void {
  // Quick over a log, slower over a wall.
  p.y += (3.4 + 2.6 * clamp(1.2 - (p.ledge - p.y), 0, 1)) * (heavy(p) ? 0.7 : 1) * dt;
  p.vx = p.vy = p.vz = p.speed = 0;
  if (p.y < p.ledge - 0.04) return;
  // Out of the water at the pier: over the edge before letting go, or whoever is slow drops back in.
  if (atPier(p) && p.poseTime < 3 && floorHeight(p.x, p.z, p.ledge, radius) < p.ledge - 0.5) {
    p.y = p.ledge + 0.02;
    p.x += sin(p.yaw) * 3 * dt;
    p.z += cos(p.yaw) * 3 * dt;
    return;
  }
  p.y = p.ledge + 0.02;
  p.vx = sin(p.yaw) * v;
  p.vz = cos(p.yaw) * v;
  p.grounded = false;
  p.coyote = 0.15;
  setPose(p, p.role !== 'killer' && ducks(p, sin(p.yaw) * 0.45, cos(p.yaw) * 0.45, radius) ? Pose.low : Pose.stand);
}

function fall(p: Mover, dt: number, radius: number, height: number): void {
  const from = p.y;
  const float = floatOf(p);
  if (p.pose === Pose.swim) {
    const bed = floorHeight(p.x, p.z, p.y, radius);
    p.y += (float - p.y) * Math.min(1, 7 * dt);
    p.vy = 0;
    p.grounded = true;
    p.y = Math.max(p.y, bed);
    if (bed > float + 0.15) setPose(p, Pose.stand);
    return;
  }
  const floor = floorAt(p.x, p.z, from, radius, p.grip);
  // Up to the chin counts too: standing there you could neither jump out nor climb a pier.
  if (floor.y < float + 0.1 && p.vy <= 0 && p.y <= float + 0.1) {
    setPose(p, Pose.swim);
    p.vx *= 0.6;
    p.vz *= 0.6;
    return;
  }
  // Follow the ground down slopes and stairs instead of skipping off them.
  if (p.grounded && p.vy <= 0 && p.y - floor.y < 0.45) {
    p.y = floor.y;
    p.vy = 0;
  } else {
    if (p.grounded && p.vy <= 0) p.coyote = 0.15;
    p.grounded = false;
    const cut = p.vy > 2.5 && p.vy < JUMP && !p.jumpHeld && p.pose === Pose.stand;
    // The pull changes exactly at 2.5 or 0 m/s, even inside a tick: otherwise a rounding error on the way to a guest changes a whole tick.
    const pull = p.vy <= 0 ? FALL : cut ? CUT : RISE;
    const edge = p.vy <= 0 ? -40 : cut ? 2.5 : 0;
    const next = p.vy - pull * dt;
    p.vy = Math.max(-40, next >= edge ? next : edge - ((edge - next) / pull) * (cut ? RISE : FALL));
    // The umbrella takes the speed away softly, or a guest who hears of it late would jump.
    if (sails(p) && p.vy < -SINK) p.vy = Math.min(-SINK, p.vy + BRAKE * dt);
    p.y += p.vy * dt;
    const roof = roofAt(p.x, p.z, from + height - 0.15, radius);
    if (p.y + height > roof - 0.01) {
      // Never quite touching: a hair higher and the ceiling would count as a wall, and throw you out of the house.
      p.y = roof - height - 0.01;
      p.vy = Math.min(0, p.vy);
    }
    // Jumping uphill, the hill still comes up to meet you.
    if (p.vy > 0) p.y = Math.max(p.y, landHeight(p.x, p.z));
    if (p.vy > 0 || p.y > floor.y) return;
    p.y = floor.y;
    p.vy = 0;
    p.grounded = true;
    if (p.pose === Pose.dive) setPose(p, Pose.slide);
  }
  if (floor.bounce && p.status === 'up') {
    p.vy = floor.bounce;
    p.grounded = false;
    p.coyote = 0;
    if (p.pose === Pose.slide) setPose(p, Pose.stand);
  }
}

/** The sea is only so big. Swimming along its edge, or back from beyond it, always works. */
/** Beyond the edge of the map it is ever further from land, or the sea would have no end there. */
const fromLand = (x: number, z: number) => inlandAt(x, z) - Math.max(0, Math.abs(x) - EDGE + 1) - Math.max(0, Math.abs(z) - EDGE + 1);
function seaEnds(p: Mover, fromX: number, fromZ: number): void {
  const now = fromLand(p.x, p.z);
  const most = Math.min(-28, fromLand(fromX, fromZ));
  if (now >= most) return;
  const gx = fromLand(p.x + 0.5, p.z) - fromLand(p.x - 0.5, p.z);
  const gz = fromLand(p.x, p.z + 0.5) - fromLand(p.x, p.z - 0.5);
  const n = hypot(gx, gz);
  if (n < 0.01) return void Object.assign(p, { x: fromX, z: fromZ, vx: 0, vz: 0 });
  const by = (most - now) / n;
  p.x += (gx / n) * by;
  p.z += (gz / n) * by;
  const out = Math.min(0, (p.vx * gx + p.vz * gz) / n);
  p.vx -= (gx / n) * out;
  p.vz -= (gz / n) * out;
}

function drift(p: Mover, dx: number, dz: number, dt: number): void {
  const grip = 4 * dt;
  p.vx += (dx * 9 - p.vx) * grip;
  p.vz += (dz * 9 - p.vz) * grip;
  const { x, z } = p;
  p.x += p.vx * dt;
  p.z += p.vz * dt;
  seaEnds(p, x, z);
  p.y += (Math.max(0, landHeight(p.x, p.z)) + 0.8 - p.y) * grip;
  p.speed = hypot(p.vx, p.vz);
  if (p.speed > 0.5) p.yaw = towards(0, angleBetween(p.yaw, atan2(p.vx, p.vz)), TURN * dt) + p.yaw;
}

const lain = (p: { guise?: number }) => (p.guise ?? -1) >= POSED && p.guise! < POSED + SHAPES;
/** People ease apart instead of standing inside each other. Soft, so nobody can plug a doorway. Through the Junkman as a part they walk as through any part. */
export function jostle(people: Mover[], dt: number): void {
  const solid = people.filter((p) => p.status === 'up' && p.limp <= 0 && p.hiding < 0 && p.heldBy < 0 && !climbing(p) && p.pose < Pose.barrel && !lain(p));
  solid.forEach((a, i) => {
    for (const b of solid.slice(i + 1)) {
      if (Math.abs(a.y - b.y) > 1.4 || a.grip >= PERSON || b.grip >= PERSON) continue;
      const d = dist(a, b);
      const over = radiusOf(a) + radiusOf(b) + 0.05 - d;
      if (over <= 0) continue;
      // Straight on top of each other: any direction, but the same one every time.
      const x = d > 0.01 ? (b.x - a.x) / d : 1;
      const z = d > 0.01 ? (b.z - a.z) / d : 0;
      const by = Math.min(over, 2.4 * dt);
      // The heavier one hardly moves.
      const share = a.role === b.role || (a.role !== 'killer' && b.role !== 'killer') ? 0.5 : a.role === 'killer' ? 0.1 : 0.9;
      a.x -= x * by * share;
      a.z -= z * by * share;
      b.x += x * by * (1 - share);
      b.z += z * by * (1 - share);
    }
  });
}

/** Pulls whoever is held by the arm to the hands of `by`. */
export function dragged(p: Mover, by: Mover, dt: number): void {
  const to = holdPoint(by);
  p.vx += ((to.x - p.x) * 60 + (by.vx - p.vx) * 12) * dt;
  p.vz += ((to.z - p.z) * 60 + (by.vz - p.vz) * 12) * dt;
}

/** Where held things float: in front of the chest. */
export function holdPoint(p: Mover): { x: number; y: number; z: number } {
  const big = p.role === 'killer';
  const out = big ? 1.45 : 1.05;
  return { x: p.x + sin(p.yaw) * out, y: p.y + (big ? 1.7 : 1.05), z: p.z + cos(p.yaw) * out };
}

/** Something thrown the way the camera looks. The hands always add a little `lift`, so a level throw still flies. */
export function aimed(p: Mover, pitch: number, force: number, lift: number): { vx: number; vy: number; vz: number } {
  const flat = cos(pitch) * force;
  return { vx: sin(p.aim) * flat, vy: lift - sin(pitch) * force, vz: cos(p.aim) * flat };
}

/** How far in front of you, up to `most`, a hand can reach before it meets a wall. */
export function handRoom(p: Mover, most: number): number {
  let out = 0;
  while (out < most && open(p, p.x + sin(p.aim) * (out + 0.1), p.z + cos(p.aim) * (out + 0.1), 0.24, heightOf(p) * 0.8)) out += 0.1;
  return Math.min(out, most);
}

/** Can an arm or a hammer get from one body to the other, with no wall between? Windows are open. */
export function canTouch(a: Vec2 & { y: number }, b: Vec2): boolean {
  const n = Math.ceil(dist(a, b) / 0.12);
  for (let i = 1; i < n; i++) if (!fits({ x: a.x + ((b.x - a.x) * i) / n, y: a.y + 0.75, z: a.z + ((b.z - a.z) * i) / n }, 0.02, 0.5)) return false;
  return true;
}

/** Distance that also counts height, so floors above and below are out of reach. */
export const reach = (a: Vec2 & { y: number }, b: Vec2 & { y: number }) => dist(a, b) + Math.max(0, Math.abs(a.y - b.y) - 1.4);
