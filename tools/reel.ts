/** Ordered frames of every move from the side and the front, and numbers for foot slide, popping and cost. Driven by tools/strips.mjs. */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { makeItem, makeLantern } from '../src/render/models';
import { Motion } from '../src/render/motion';
import { Person, bodiesReady, lookKey, makeBody } from '../src/render/person';
import type { Player } from '../src/sim/game';

type Mood = Parameters<Person['update']>[3];
interface Move {
  who: string[];
  secs: number;
  /** The part that is shown. */
  show?: [number, number];
  /** Which way they face at the start. */
  yaw?: number;
  /** Width of the picture in metres. */
  wide?: number;
  /** Seen through your own eyes. */
  fp?: boolean;
  /** Camera stays put instead of following. */
  fixed?: boolean;
  setup?: (ps: Player[]) => void;
  step: (ps: Player[], t: number, dt: number) => void;
  mood?: (i: number, t: number, ps: Player[]) => Mood;
  look?: (t: number) => { yaw: number; pitch: number };
  /** How high the ground is, for hills and stairs. */
  ground?: (x: number, z: number) => number;
}

const angle = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
/** Speeds up and slows down the way the game does. */
function go(p: Player, dt: number, v: number, way = p.yaw, grip = v ? 28 : 32): void {
  const ex = Math.sin(way) * v - p.vx;
  const ez = Math.cos(way) * v - p.vz;
  const k = Math.min(1, ((p.grounded ? grip : grip * 0.3) * dt) / (Math.hypot(ex, ez) || 1));
  p.vx += ex * k;
  p.vz += ez * k;
}
function face(p: Player, dt: number, way: number): void {
  p.yaw += Math.max(-9.4 * dt, Math.min(9.4 * dt, angle(p.yaw, way)));
}
/** Moves and falls. */
function live(p: Player, dt: number, floor = 0): void {
  p.aim = p.yaw;
  p.x += p.vx * dt;
  p.z += p.vz * dt;
  p.poseTime += dt;
  p.stun = Math.max(0, p.stun - dt);
  p.windup = Math.max(0, p.windup - dt);
  p.speed = Math.hypot(p.vx, p.vz);
  if (p.grounded) return;
  p.vy -= 25 * dt;
  p.y += p.vy * dt;
  if (p.y > floor || p.vy > 0) return;
  p.y = floor;
  p.vy = 0;
  p.grounded = true;
}
const jump = (p: Player, v = 7.75) => { p.vy = v; p.grounded = false; };
const pose = (p: Player, n: number) => { if (p.pose !== n) { p.pose = n; p.poseTime = 0; } };
const once = (t: number, at: number, dt: number) => t >= at && t - dt < at;
const Q = new THREE.Quaternion();
const E = new THREE.Euler();
/** Thrown about the way physics does it. */
function tumble(p: Player, dt: number, t: number, way: number, back: boolean): void {
  if (!p.grounded) {
    p.vy -= 22 * dt;
    p.y += p.vy * dt;
    p.x += p.vx * dt;
    p.z += p.vz * dt;
    if (p.y < 0.02 && p.vy < 0) { p.vy *= -0.2; p.y = 0.02; p.vx *= 0.4; p.vz *= 0.4; if (Math.abs(p.vy) < 0.6) p.grounded = true; }
  } else { p.vx *= 0.85; p.vz *= 0.85; p.vy = 0; p.x += p.vx * dt; p.z += p.vz * dt; }
  const lean = Math.min(1.5, t * 5) * (back ? -1 : 1);
  Q.setFromEuler(E.set(lean, p.yaw, Math.min(0.35, t) * Math.sin(way + 0.6), 'YXZ'));
  p.q = Q.toArray() as Player['q'];
  p.speed = 0;
}
function knock(p: Player, way: number, power = 6): void {
  p.limp = 1;
  p.y += p.role === 'killer' ? 0.66 : 0.44;
  p.grounded = false;
  p.vx = Math.sin(way) * power;
  p.vz = Math.cos(way) * power;
  // As in the game: a tackled killer hardly leaves the ground.
  p.vy = p.role === 'killer' ? 2.5 : 5;
}
const stand = (ps: Player[], t: number, dt: number) => { void t; for (const p of ps) { go(p, dt, 0); live(p, dt); } };
const walk = (v: number) => (ps: Player[], _t: number, dt: number) => { for (const p of ps) { go(p, dt, v); live(p, dt); } };
const S = ['0', '2', '5', '7', '4', '3', '6', '1'];
const lit = (ps: Player[]) => { for (const p of ps) p.lantern = true; };
const FLAT = (_x: number, _z: number, y: number) => (y > 1.9 ? 2 : 0);
/** Along ground that goes up and down, as the game puts them on it. */
const over = (v: number, ground: (x: number, z: number) => number) => ({ ground, step: (ps: Player[], _t: number, dt: number) => { for (const p of ps) { go(p, dt, v); live(p, dt); p.y += (ground(p.x, p.z) - p.y) * Math.min(1, 18 * dt); } } });
const HILL = (_x: number, z: number) => Math.max(0, z - 3) * 0.36;
const DOWNHILL = (_x: number, z: number) => -Math.max(0, z - 3) * 0.36;
const STAIRS = (_x: number, z: number) => Math.max(0, Math.floor((z - 3) / 0.42)) * 0.2;
/** Down into the sea and up again: the water is at 0. */
const SHORE = (_x: number, z: number) => -Math.max(0, Math.min(1.5, (z - 3) * 0.3, (17 - z) * 0.3));
const KILLERS = ['fisherman', 'clown', 'hermit'];

export const MOVES: Record<string, Move> = {
  idle: { who: ['2'], secs: 11, show: [1, 10.8], step: stand },
  'idle-lantern': { who: ['5'], secs: 11, show: [1, 10.8], step: stand, setup: lit },
  walk: { who: ['4'], secs: 3, show: [1.5, 1.5 + 0.47], step: walk(4.4) },
  run: { who: ['0'], secs: 3, show: [1.5, 1.5 + 0.37], step: walk(7) },
  'run-lantern': { who: ['7'], secs: 3, show: [1.5, 1.5 + 0.37], step: walk(7), setup: lit },
  uphill: { who: ['0'], secs: 3, show: [1.5, 2.5], ...over(4.4, HILL) },
  downhill: { who: ['3'], secs: 3, show: [1.5, 2.5], ...over(4.4, DOWNHILL) },
  'run-uphill': { who: ['6'], secs: 3, show: [1.5, 2.5], ...over(6.5, HILL) },
  'run-steep': { who: ['0'], secs: 3, show: [1.5, 2.5], ...over(5.2, (_x, z) => Math.max(0, z - 3) * 0.55) },
  'run-steep-down': { who: ['3'], secs: 3, show: [1.5, 2.5], ...over(6.5, (_x, z) => -Math.max(0, z - 3) * 0.55) },
  'killer-uphill': { who: ['fisherman'], secs: 4, show: [1.5, 2.5], ...over(4.7, HILL) },
  stairs: { who: ['2'], secs: 3, show: [1.5, 2.5], ...over(4.4, STAIRS) },
  friends: { who: ['2', '0', '6'], secs: 11, show: [1, 10], wide: 3.4, setup: ([a, b, c]) => { a.x = -0.95; a.yaw = 0.7; c.x = 0.95; c.yaw = -0.8; b.z = 0.75; b.yaw = 2.6; }, step: stand, mood: (i, t, ps) => ({ scared: 0, look: ps[(i + 1 + (Math.floor(t / 4) % 2)) % 3] }) },
  'into-water': { who: ['3'], secs: 4, show: [0.9, 3.4], step: ([p], t, dt) => { pose(p, t > 1.2 && t < 2.8 ? 5 : 0); go(p, dt, p.pose === 5 ? 2.4 : 5, p.yaw, p.pose === 5 ? 8 : 28); live(p, dt); } },
  wade: {
    who: ['3'], secs: 8.5, show: [0.6, 8], ground: SHORE, step: ([p], _t, dt) => {
      const bed = SHORE(p.x, p.z);
      pose(p, bed < -0.95 && (p.pose === 5 || bed < -1.05) ? 5 : 0);
      go(p, dt, p.pose === 5 ? 2.4 : bed < -0.35 ? 2.6 : 4, p.yaw, p.pose === 5 ? 8 : 28);
      live(p, dt);
      p.y += ((p.pose === 5 ? -1.05 : bed) - p.y) * Math.min(1, 18 * dt);
    },
  },
  'pick-up': { who: ['1'], secs: 2.6, show: [0.9, 2.2], step: ([p], t, dt) => { if (once(t, 1, dt)) p.carry = 1; go(p, dt, t > 1.6 ? 4 : 0); live(p, dt); } },
  creep: { who: ['3'], secs: 4, show: [1.5, 2.6], step: walk(1.4) },
  start: { who: ['0'], secs: 1.6, show: [0.95, 1.55], step: ([p], t, dt) => { go(p, dt, t > 1 ? 7 : 0); live(p, dt); } },
  stop: { who: ['0'], secs: 2.4, show: [1.42, 2.3], step: ([p], t, dt) => { go(p, dt, t > 1.5 ? 0 : 7); live(p, dt); } },
  'turn-on-spot': { who: ['6'], secs: 2.6, show: [0.8, 2.3], fixed: true, step: ([p], t, dt) => { if (t > 0.9) p.yaw += angle(p.yaw, 0.3 + Math.PI) * Math.min(1, 5 * dt); p.aim = p.yaw; go(p, dt, 0); live(p, dt); } },
  'turn-back': { who: ['0'], secs: 2.4, show: [1.4, 2.2], wide: 4, fixed: true, step: ([p], t, dt) => { const w = t > 1.5 ? Math.PI : 0; face(p, dt, w); go(p, dt, 7, w); live(p, dt); p.aim = w; } },
  curve: { who: ['7'], secs: 3, show: [1.5, 2.3], step: ([p], t, dt) => { face(p, dt, t * 2.6); go(p, dt, 7, p.yaw); live(p, dt); } },
  strafe: { who: ['3'], secs: 3, show: [1.5, 2], step: ([p], _t, dt) => { go(p, dt, 4, p.yaw + Math.PI / 2); live(p, dt); } },
  backwards: { who: ['3'], secs: 3, show: [1.5, 2], step: ([p], _t, dt) => { go(p, dt, 4, p.yaw + Math.PI); live(p, dt); } },
  jump: { who: ['0'], secs: 2.4, show: [0.95, 1.95], step: ([p], t, dt) => { go(p, dt, 5); if (once(t, 1, dt)) jump(p); live(p, dt); } },
  'jump-still': { who: ['5'], secs: 2.6, show: [0.95, 2.05], step: ([p], t, dt) => { go(p, dt, 0); if (once(t, 1, dt)) jump(p); live(p, dt); } },
  fall: { who: ['1'], secs: 3, show: [0.3, 1.9], wide: 3, setup: ([p]) => { p.y = 8; }, step: ([p], t, dt) => { if (once(t, 0.4, dt)) { p.grounded = false; p.vy = 0; } go(p, dt, t > 0.4 && p.y > 0 ? 3 : 0); live(p, dt); } },
  dive: {
    who: ['0'], secs: 3.4, show: [0.98, 2.75], wide: 2.6, step: ([p], t, dt) => {
      if (once(t, 1, dt)) jump(p);
      if (once(t, 1.25, dt)) { pose(p, 1); p.vx = Math.sin(p.yaw) * 8.5; p.vz = Math.cos(p.yaw) * 8.5; p.vy = Math.max(p.vy, 2.6); }
      if (p.pose === 0) go(p, dt, t > 2.4 ? 0 : 7);
      const up = !p.grounded;
      live(p, dt);
      if (p.pose === 1 && up && p.grounded) pose(p, 2);
      if (p.pose === 2) { const v = p.speed; const k = Math.max(0, v - 7.5 * dt) / (v || 1); p.vx *= k; p.vz *= k; if (p.poseTime > 0.9 || v < 1.4) pose(p, 3); }
      if (p.pose === 3) { go(p, dt, 0.5); if (p.poseTime > 0.32) pose(p, 0); }
    },
  },
  climb: {
    who: ['7'], secs: 2.6, show: [0.85, 2], wide: 2.8, step: ([p], t, dt) => {
      if (once(t, 0.9, dt)) jump(p);
      if (p.pose === 0 && t > 0.9 && p.y > 0.75 && p.y < 1.9) { pose(p, 4); p.ledge = 2; p.vx = p.vz = p.vy = 0; }
      if (p.pose === 4) { p.y += 3.6 * dt; p.poseTime += dt; if (p.y >= 1.96) { p.y = 2; p.vx = Math.sin(p.yaw) * 3; p.vz = Math.cos(p.yaw) * 3; p.grounded = true; pose(p, 6); } return; }
      if (p.pose === 6 && p.poseTime > 0.15) pose(p, 0);
      go(p, dt, 0);
      live(p, dt, p.pose === 6 ? 2 : 0);
    },
  },
  duck: { who: ['2'], secs: 3, show: [1.5, 2.2], step: ([p], t, dt) => { pose(p, t < 1 ? 0 : 6); go(p, dt, 2.2); live(p, dt); } },
  swim: { who: ['3'], secs: 4, show: [2, 3], setup: ([p]) => { p.pose = 5; }, step: ([p], _t, dt) => { p.pose = 5; go(p, dt, 2.4, p.yaw, 8); live(p, dt); } },
  tread: { who: ['5'], secs: 4, show: [2, 3.4], step: ([p], _t, dt) => { p.pose = 5; go(p, dt, 0); live(p, dt); } },
  carry: { who: ['1'], secs: 3, show: [1.5, 1.98], setup: ([p]) => { p.carry = 1; }, step: walk(3.6) },
  'carry-still': { who: ['4'], secs: 7, show: [1, 6.5], setup: ([p]) => { p.carry = 1; }, step: stand },
  throw: { who: ['6'], secs: 2, show: [0.94, 1.6], setup: ([p]) => { p.carry = 1; }, step: ([p], t, dt) => { if (once(t, 1, dt)) p.carry = -1; go(p, dt, 0); live(p, dt); } },
  'throw-food': { who: ['3'], secs: 2, show: [0.94, 1.6], setup: ([p]) => { p.food = 2; }, step: ([p], t, dt) => { if (once(t, 1, dt)) p.food = 1; go(p, dt, 0); live(p, dt); } },
  punch: { who: ['1'], secs: 2, show: [0.96, 1.9], step: ([p], t, dt) => { if (once(t, 1, dt) || once(t, 1.4, dt)) p.swings++; go(p, dt, 0); live(p, dt); } },
  'punch-run': { who: ['7'], secs: 2, show: [0.96, 1.7], step: ([p], t, dt) => { if (once(t, 1, dt) || once(t, 1.36, dt)) p.swings++; go(p, dt, 5); live(p, dt); } },
  // From as far as the game allows, and close up.
  ...Object.fromEntries(([['punch-far', 1.42], ['punch-near', 0.95]] as [string, number][]).map(([name, far]) => [name, {
    who: ['1', '0'], secs: 2.2, show: [0.96, 2.1], wide: 2.6, setup: ([a, b]: Player[]) => { a.z = -far / 2; b.z = far / 2; b.yaw = Math.PI; },
    step: ([a, b]: Player[], t: number, dt: number) => {
      if (once(t, 1, dt) || once(t, 1.5, dt)) { a.swings++; b.vz += 4; b.stun = 0.12; }
      go(a, dt, 0); live(a, dt); go(b, dt, 0, b.yaw, b.stun > 0 ? 12 : 32); live(b, dt);
    },
    mood: (i: number, _t: number, ps: Player[]) => ({ scared: 0, look: ps[1 - i], world: { players: ps } as never }),
  } satisfies Move])),
  grab: { who: ['0'], secs: 3, show: [0.9, 2.1], step: ([p], t, dt) => { if (once(t, 1, dt)) p.grip = 3; go(p, dt, t > 1.3 ? 4 : 0); live(p, dt); } },
  'hit-front': { who: ['4'], secs: 2, show: [0.95, 1.6], step: ([p], t, dt) => { go(p, dt, 0, p.yaw, p.stun > 0 ? 12 : 32); if (once(t, 1, dt)) { p.vz -= Math.cos(p.yaw) * 4; p.vx -= Math.sin(p.yaw) * 4; p.stun = 0.12; } live(p, dt); } },
  'hit-side': { who: ['4'], secs: 2, show: [0.95, 1.6], step: ([p], t, dt) => { go(p, dt, 0, p.yaw, p.stun > 0 ? 12 : 32); if (once(t, 1, dt)) { p.vz -= Math.sin(p.yaw) * 4; p.vx += Math.cos(p.yaw) * 4; p.stun = 0.12; } live(p, dt); } },
  'hit-back': { who: ['4'], secs: 2, show: [0.95, 1.6], step: ([p], t, dt) => { go(p, dt, 0, p.yaw, p.stun > 0 ? 12 : 32); if (once(t, 1, dt)) { p.vz += Math.cos(p.yaw) * 4; p.vx += Math.sin(p.yaw) * 4; p.stun = 0.12; } live(p, dt); } },
  'knocked-over': {
    who: ['5'], secs: 3.6, show: [0.95, 3], wide: 2.8, step: ([p], t, dt) => {
      if (once(t, 1, dt)) knock(p, p.yaw + Math.PI, 5);
      if (p.limp > 0) { tumble(p, dt, t - 1, 0, true); if (t > 2) { p.limp = 0; p.y = 0; p.stun = 0.15; } } else { go(p, dt, 0); live(p, dt); }
    },
  },
  'fall-forward': {
    who: ['7'], secs: 3.6, show: [0.95, 3], wide: 2.8, step: ([p], t, dt) => {
      if (once(t, 1, dt)) knock(p, p.yaw, 5);
      if (p.limp > 0) { tumble(p, dt, t - 1, 0, false); if (t > 2) { p.limp = 0; p.y = 0; p.stun = 0.15; } } else { go(p, dt, 0); live(p, dt); }
    },
  },
  'down-crawl': {
    who: ['3'], secs: 7, show: [1.9, 6.4], wide: 2.6, step: ([p], t, dt) => {
      if (once(t, 1, dt)) { knock(p, p.yaw + Math.PI, 4); p.status = 'down'; }
      if (p.limp > 0) { tumble(p, dt, t - 1, 0, true); if (t > 2) { p.limp = 0; p.y = 0; } } else { go(p, dt, t > 3.4 && t < 6 ? 0.8 : 0); live(p, dt); }
    },
  },
  'help-up': {
    who: ['3', '6'], secs: 6.2, show: [0.8, 6], wide: 3, setup: ([a, b]) => { a.status = 'down'; a.z = 0.45; b.z = -0.55; b.yaw = 0; a.yaw = 2.85; },
    step: ([a, b], t, dt) => { b.hold = t > 1 && t < 4.5 ? t - 1 : 0; if (once(t, 4.5, dt)) a.status = 'up'; for (const p of [a, b]) { go(p, dt, 0); live(p, dt); } },
    mood: (i, _t, ps) => ({ scared: 0, look: ps[1 - i] }),
  },
  carried: {
    mood: (i) => ({ scared: 0, lifting: i === 0 }),
    who: ['1', '5'], secs: 3, show: [1.5, 1.98], wide: 2.8, setup: ([a, b]) => { a.grip = 1001; b.status = 'down'; b.heldBy = 0; },
    step: ([a, b], _t, dt) => {
      go(a, dt, 2.8); live(a, dt);
      Object.assign(b, { x: a.x, z: a.z, y: a.y + 1.62, yaw: a.yaw + Math.PI / 2 });
      const [h, s] = [b.yaw / 2, Math.SQRT1_2];
      b.q = [-Math.cos(h) * s, Math.sin(h) * s, Math.sin(h) * s, Math.cos(h) * s];
    },
  },
  held: { who: ['0', '4'], secs: 3, show: [1.2, 2.6], wide: 2.8, setup: ([a, b]) => { a.grip = 1001; b.heldBy = 0; b.z = 1.05; }, step: stand },
  hide: { who: ['2'], secs: 3, show: [0.96, 2.7], wide: 3, step: ([p], t, dt) => { if (once(t, 1, dt)) { p.hiding = 0; p.z += 1; } if (once(t, 1.9, dt)) { p.hiding = -1; p.z += 1; } if (p.hiding < 0) { go(p, dt, 0); live(p, dt); } } },
  scared: { who: ['2'], secs: 6, show: [1, 5.8], step: stand, mood: () => ({ scared: 0.9, look: { x: 2.5, y: 0, z: 3 } }) },
  'scared-run': { who: ['5'], secs: 4, show: [1.5, 3.2], step: walk(7), mood: (_i, _t, [p]) => ({ scared: 0.9, look: { x: p.x + 0.5, y: 0, z: p.z - 4 } }) },
  tired: { who: ['4'], secs: 4, show: [1.5, 3.2], setup: ([p]) => { p.stamina = 5; p.tired = true; }, step: stand },
  talk: { who: ['6'], secs: 6, show: [1, 5.6], setup: ([p]) => { p.carry = 1; }, step: stand, mood: () => ({ scared: 0, act: 'talk' }) },
  win: { who: ['0', '5'], secs: 5, show: [1, 4], wide: 2.8, setup: ([a, b]) => { a.x = -0.55; b.x = 0.55; }, step: stand, mood: (_i, t) => ({ scared: 0, act: t > 1 ? 'win' : undefined }) },
  lose: { who: ['4', '2'], secs: 5, show: [1, 4], wide: 2.8, setup: ([a, b]) => { a.x = -0.55; b.x = 0.55; }, step: stand, mood: (_i, t) => ({ scared: 0, act: t > 1 ? 'lose' : undefined }) },
  ghost: { who: ['6'], secs: 7, show: [2, 6.5], setup: ([p]) => { p.status = 'ghost'; p.y = 0.8; p.grounded = false; }, step: ([p], t, dt) => { const v = t < 3.2 ? 0 : t < 5.2 ? 6 : 0; p.vx += (Math.sin(p.yaw) * v - p.vx) * 4 * dt; p.vz += (Math.cos(p.yaw) * v - p.vz) * 4 * dt; p.x += p.vx * dt; p.z += p.vz * dt; p.speed = Math.hypot(p.vx, p.vz); p.vy = 0; } },
};
for (const k of KILLERS) {
  const swing = (p: Player, t: number, dt: number, v: number) => {
    if (once(t, 1, dt)) p.windup = 0.3;
    const was = p.windup;
    go(p, dt, v);
    live(p, dt);
    if (was > 0 && p.windup <= 0) p.swings++;
  };
  Object.assign(MOVES, {
    [`${k}-idle`]: { who: [k], secs: 11, show: [1, 10.6], step: stand },
    [`${k}-start-stop`]: { who: [k], secs: 4, show: [0.9, 3.4], step: ([p], t, dt) => { go(p, dt, t > 1 && t < 2.3 ? 6.6 : 0); live(p, dt); } },
    [`${k}-walk`]: { who: [k], secs: 4, show: [2, 2.66], step: walk(4.7) },
    [`${k}-run`]: { who: [k], secs: 4, show: [2, 2.6], step: walk(6.6) },
    [`${k}-swing`]: { who: [k], secs: 2.6, show: [0.96, 2.1], wide: 4.4, step: ([p], t, dt) => swing(p, t, dt, 0) },
    [`${k}-swing-run`]: { who: [k], secs: 2.6, show: [0.96, 2.1], wide: 4.4, step: ([p], t, dt) => swing(p, t, dt, 5) },
    // The blow on somebody, at the usual distance and as close as bodies get.
    ...Object.fromEntries(([['lands', 1.75], ['lands-near', 1.05]] as [string, number][]).map(([name, far]) => [`${k}-${name}`, {
      who: [k, '4'], secs: 2.4, show: [1.18, 1.9], wide: 3.2, setup: ([a, b]: Player[]) => { a.z = -0.6; b.z = far - 0.6; b.yaw = Math.PI; },
      step: ([a, b]: Player[], t: number, dt: number) => {
        const was = a.swings;
        swing(a, t, dt, 0);
        if (a.swings > was) { knock(b, 0, 9.5); b.vy = 5.2; }
        if (b.limp > 0) tumble(b, dt, Math.max(0, t - 1.3), 0, true); else { go(b, dt, 0); live(b, dt); }
      },
      mood: (i: number, _t: number, ps: Player[]) => ({ scared: i, look: ps[1 - i], world: { players: ps } as never }),
    } satisfies Move])),
    [`${k}-stunned`]: { who: [k], secs: 4, show: [0.9, 3.4], step: ([p], t, dt) => { if (once(t, 1, dt)) { p.stun = 2; p.vz -= 2.5; } go(p, dt, 0, p.yaw, 12); live(p, dt); } },
    [`${k}-win`]: { who: [k], secs: 5, show: [1, 4.4], step: stand, mood: (_i, t) => ({ scared: 0, act: t > 1.2 ? 'win' : undefined }) },
    [`${k}-hit`]: { who: [k], secs: 2, show: [0.95, 1.7], step: ([p], t, dt) => { if (once(t, 1, dt)) p.vz -= 2.2; go(p, dt, 0, p.yaw, 12); live(p, dt); } },
    [`fp-${k}-swing`]: { who: [k], secs: 2.6, show: [0.96, 2.1], fp: true, step: ([p], t, dt) => swing(p, t, dt, 0) },
    [`fp-${k}-walk`]: { who: [k], secs: 3, show: [1.5, 2.1], fp: true, step: walk(4.7) },
  } satisfies Record<string, Move>);
}
Object.assign(MOVES, {
  'killer-knocked': { who: ['fisherman'], secs: 4, show: [0.95, 3.4], wide: 5, step: ([p], t, dt) => { if (once(t, 1, dt)) knock(p, p.yaw + Math.PI, 4); if (p.limp > 0) { tumble(p, dt, t - 1, 0, true); if (t > 2.4) { p.limp = 0; p.y = 0; p.stun = 0.15; } } else { go(p, dt, 0); live(p, dt); } } },
  'killer-hunt': { who: ['hermit'], secs: 9, show: [1, 8.8], step: stand, mood: () => ({ scared: 0, act: 'search' }) },
  'killer-win': { who: ['clown'], secs: 5, show: [1, 4.4], step: stand, mood: (_i, t) => ({ scared: 0, act: t > 1.2 ? 'win' : undefined }) },
  'killer-lose': { who: ['fisherman'], secs: 5, show: [1, 4.4], step: stand, mood: (_i, t) => ({ scared: 0, act: t > 1.2 ? 'lose' : undefined }) },
  'fp-idle': { who: ['0'], secs: 6, show: [1, 5.6], fp: true, setup: lit, step: stand },
  'fp-walk': { who: ['0'], secs: 3, show: [1.5, 1.98], fp: true, setup: lit, step: walk(4.4) },
  'fp-run': { who: ['4'], secs: 3, show: [1.5, 1.88], fp: true, setup: lit, step: walk(7) },
  'fp-stop': { who: ['4'], secs: 3, show: [1.45, 2.6], fp: true, setup: lit, step: ([p], t, dt) => { go(p, dt, t > 1.5 ? 0 : 7); live(p, dt); } },
  'fp-turn': { who: ['0'], secs: 3, show: [0.95, 2.2], fp: true, setup: lit, look: (t) => ({ yaw: t < 1 ? 0 : t < 1.4 ? (t - 1) * 4 : 1.6, pitch: 0 }), step: ([p], t, dt) => { p.yaw = p.aim = t < 1 ? 0 : t < 1.4 ? (t - 1) * 4 : 1.6; go(p, dt, 0); live(p, dt); } },
  'fp-look': { who: ['0'], secs: 5, show: [0.95, 4.6], fp: true, setup: lit, look: (t) => ({ yaw: 0, pitch: Math.sin((t - 1) * 1.7) * 0.9 }), step: stand },
  'fp-punch': { who: ['1'], secs: 2, show: [0.96, 1.9], fp: true, step: ([p], t, dt) => { if (once(t, 1, dt) || once(t, 1.4, dt)) p.swings++; go(p, dt, 0); live(p, dt); } },
  'fp-punch-lantern': { who: ['3'], secs: 2, show: [0.96, 1.9], fp: true, setup: lit, step: ([p], t, dt) => { if (once(t, 1, dt) || once(t, 1.4, dt)) p.swings++; go(p, dt, 0); live(p, dt); } },
  'fp-jump': { who: ['0'], secs: 2.6, show: [0.98, 2], fp: true, setup: lit, step: ([p], t, dt) => { go(p, dt, 5); if (once(t, 1, dt)) jump(p); live(p, dt); } },
  'fp-carry': { who: ['4'], secs: 3, show: [1.5, 1.98], fp: true, setup: ([p]) => { p.carry = 1; }, step: walk(4.4) },
  'fp-throw': { who: ['4'], secs: 2, show: [0.94, 1.6], fp: true, setup: ([p]) => { p.carry = 1; }, step: ([p], t, dt) => { if (once(t, 1, dt)) p.carry = -1; go(p, dt, 0); live(p, dt); } },
  'fp-grab': { who: ['0'], secs: 3, show: [0.9, 2.1], fp: true, step: ([p], t, dt) => { if (once(t, 1, dt)) p.grip = 3; go(p, dt, t > 1.3 ? 4 : 0); live(p, dt); } },
  'fp-swim': { who: ['0'], secs: 4, show: [2, 3], fp: true, step: ([p], _t, dt) => { p.pose = 5; go(p, dt, 2.4, p.yaw, 8); live(p, dt); } },
} satisfies Record<string, Move>);

const { min, max } = Math;
const DT = 1 / 60;
interface Inner { bones: THREE.Bone[]; rest: THREE.Vector3[]; f: { ankle: number[] }; size: number }
const NAMES = ['hips', 'chest', 'head', 'armL', 'armR', 'foreL', 'foreR', 'thighL', 'thighR', 'shinL', 'shinR', 'footL', 'footR'];

export function cast(m: Move) {
  const people = m.who.map((k, i) => {
    const killer = Number.isNaN(Number(k));
    const p = {
      id: i, role: killer ? 'killer' : 'survivor', look: Number(k), status: 'up', x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: m.yaw ?? 0, aim: m.yaw ?? 0, speed: 0, hp: 3, food: 0, stamina: 100, rest: 9, tired: false,
      grounded: true, pose: 0, poseTime: 0, limp: 0, q: [0, 0, 0, 1], heldBy: -1, hiding: -1, carry: -1, grip: -1, stun: 0, windup: 0, swings: 0, hold: 0, face: 0, ledge: 0, lantern: false, safe: 0, cooldown: 0, bleed: 0,
    } as unknown as Player;
    return { p, person: new Person(makeBody(lookKey(p, k as 'clown')), killer) };
  });
  m.setup?.(people.map((a) => a.p));
  return people;
}

/** Runs a move without drawing it, and measures it. */
function measure(m: Move) {
  Motion.ground = m.ground ?? FLAT;
  const people = cast(m);
  const ps = people.map((a) => a.p);
  const soles = people.map(() => [0, 1].map(() => ({ on: false, x: 0, z: 0, by: 0, slid: 0, steps: [] as number[] })));
  const last = people.map(() => [] as THREE.Vector3[]);
  const move = people.map(() => [] as THREE.Vector3[]);
  let jump = 0; let jumpAt = ''; let jerk = 0; let jerkAt = '';
  const span = [[9, -9], [9, -9]];
  const pt = new THREE.Vector3();
  for (let n = 0; n * DT < m.secs; n++) {
    const t = n * DT;
    m.step(ps, t, DT);
    people.forEach(({ p, person }, i) => {
      person.first = false;
      person.update(p, DT, t, m.mood?.(i, t, ps));
      const inner = person as unknown as Inner;
      if (t < 0.4 || !person.root.visible) { last[i] = []; move[i] = []; for (const s of soles[i]) s.on = false; return; }
      const [heel, ball] = [-0.05, person.root.scale.x > 1 ? 0.14 : 0.09];
      for (const s of [0, 1]) {
        const sole = soles[i][s];
        let low = Infinity; let by = 0; let x = 0; let z = 0;
        [heel, ball].forEach((d, k) => {
          pt.set(0, -inner.f.ankle[1], d).applyMatrix4(inner.bones[11 + s].matrixWorld);
          if (m.ground) pt.y -= m.ground(pt.x, pt.z);
          if (pt.y < low - 0.004) { low = pt.y; by = k; x = pt.x; z = pt.z; }
        });
        const on = low < 0.022 && p.limp <= 0 && p.status === 'up' && p.pose !== 5;
        if (on && sole.on && by === sole.by) sole.slid += Math.hypot(x - sole.x, z - sole.z);
        if (!on && sole.on) { sole.steps.push(sole.slid); sole.slid = 0; }
        Object.assign(sole, { on, x, z, by });
      }
      if (i === 0 && t > 1.5) [0, 2].forEach((b, j) => { const y = inner.bones[b].position.y * inner.size; span[j] = [min(span[j][0], y), max(span[j][1], y)]; });
      inner.bones.slice(0, 13).forEach((b, j) => {
        // Over the ground, not seen from the root: that one turns at once when somebody falls or gets up.
        const now = new THREE.Vector3().setFromMatrixPosition(b.matrixWorld).sub(pt.set(p.x, 0, p.z));
        const was = last[i][j];
        if (was) {
          const d = now.clone().sub(was);
          const l = d.length();
          if (l > jump) { jump = l; jumpAt = `${NAMES[j]}@${t.toFixed(2)}`; }
          if (move[i][j]) {
            const k = d.distanceTo(move[i][j]);
            if (k > jerk) { jerk = k; jerkAt = `${NAMES[j]}@${t.toFixed(2)}`; }
          }
          move[i][j] = d;
        }
        last[i][j] = now;
      });
    });
  }
  const all = soles.flat().flatMap((s) => (s.on ? [...s.steps, s.slid] : s.steps));
  const cm = (v: number) => Math.round(v * 1000) / 10;
  return { steps: all.length, slide: cm(all.reduce((a, b) => a + b, 0) / (all.length || 1)), worst: cm(Math.max(0, ...all)), jump: cm(jump), jumpAt, jerk: cm(jerk), jerkAt, hips: cm(span[0][1] - span[0][0]), head: cm(span[1][1] - span[1][0]) };
}

/** Milliseconds of work for one person in one frame, with eight busy people. */
function cost(): number {
  const people = cast({ who: ['0', '1', '2', '3', '4', '5', '6', 'fisherman'], secs: 0, step: stand });
  let spent = 0;
  for (let n = 0; n < 1800; n++) {
    const t = n * DT;
    people.forEach(({ p }, i) => {
      if (n % 90 === i * 7) p.swings++;
      go(p, DT, [0, 4, 7, 2, 7, 4, 0, 4.3][(i + Math.floor(t / 3)) % 8]);
      if (p.grounded && n % 130 === i * 9) jump(p);
      live(p, DT);
    });
    const a = performance.now();
    for (const { p, person } of people) person.update(p, DT, t);
    if (n > 300) spent += performance.now() - a;
  }
  return spent / 1500 / people.length;
}

/** The numbers alone, for tools/gait.mjs: no browser and no graphics card. */
export async function gait(names: string[]) {
  Motion.ground = (_x, _z, y) => (y > 1.9 ? 2 : 0);
  for (const n of names) for (const k of MOVES[n].who) makeBody(k);
  while (!bodiesReady()) await new Promise((done) => setTimeout(done, 30));
  return names.map((name) => ({ name, ...measure(MOVES[name]) }));
}

export async function strips(): Promise<void> {
  Motion.ground = (_x, _z, y) => (y > 1.9 ? 2 : 0);
  for (const k of [...S, ...KILLERS]) makeBody(k);
  while (!bodiesReady()) await new Promise((done) => setTimeout(done, 30));
  const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  r.toneMapping = THREE.ACESFilmicToneMapping;
  r.toneMappingExposure = 1.15;
  r.shadowMap.enabled = true;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#7f8b98');
  scene.environment = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment()).texture;
  scene.environmentIntensity = 0.8;
  const sun = new THREE.DirectionalLight('#ffe7c8', 2.6);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5 });
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(200, 200).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#66705c', roughness: 1 }));
  floor.receiveShadow = true;
  scene.add(floor);
  // Lines half a metre apart, so a foot that slides can be seen.
  const lines = new THREE.GridHelper(200, 400, '#4b5444', '#4b5444');
  lines.position.y = 0.004;
  scene.add(lines);
  // Moving pictures get fewer lines, which keeps the files small.
  const far = new THREE.GridHelper(200, 200, '#566050', '#566050');
  far.position.y = 0.004;
  far.visible = false;
  scene.add(far);
  const calm = (on: boolean) => { far.visible = on; lines.visible = !on; };
  const posts = new THREE.Group();
  for (let i = 0; i < 60; i++) {
    const a = i * 2.4;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.4, 5), new THREE.MeshStandardMaterial({ color: '#4c5a55' }));
    post.position.set(Math.sin(a) * (9 + (i % 7) * 3), 2.5, Math.cos(a) * (9 + (i % 7) * 3));
    posts.add(post);
  }
  scene.add(posts);
  const cam = new THREE.PerspectiveCamera(14, 1, 0.05, 200);
  const sheet = document.querySelector('canvas')!;
  const c = sheet.getContext('2d')!;

  const STEADY = /walk|^run|(clown|hermit|fisherman)-run$|lantern|strafe|backwards|curve|creep|^carry$/;
  /** For moving pictures: every frame of a move at 25 a second, from one place, or through your own eyes. */
  const film = (name: string) => {
    const m = MOVES[name];
    const [w, h] = m.fp ? [480, 270] : [480, 400];
    r.setSize(w, h, false);
    calm(true);
    posts.visible = true;
    const people = cast(m);
    const ps = people.map((a) => a.p);
    const lamps = people.map(() => makeLantern());
    const part = makeItem('fuel can');
    scene.add(...people.map((a) => a.person.root), ...lamps, part);
    const big = m.who.some((k) => KILLERS.includes(k));
    const wide = (m.wide ?? (big ? 3.5 : 2.1)) * 1.25;
    const steady = !m.fixed && STEADY.test(name);
    const [from, to] = steady ? [1.5, 1.5 + (big ? 2.4 : 2)] : [max(0, (m.show?.[0] ?? 0) - 0.25), min(m.secs, (m.show?.[1] ?? m.secs) + 0.35)];
    let eyes = big ? 2.3 : 1.5;
    const shots: string[] = [];
    const eye = new THREE.Vector3();
    const D = 0.01;
    for (let k = 0; k * D < to; k++) {
      const t = k * D;
      m.step(ps, steady ? min(t, 1.4 + (t % 0.1)) : t, D);
      const [a] = ps;
      const look = m.look?.(t) ?? { yaw: a.yaw, pitch: 0 };
      if (m.fp) {
        eyes += ((big ? 2.3 : a.pose === 5 ? 1.32 : 1.5) - eyes) * 0.12;
        const ahead = big ? 0.42 : 0.27;
        cam.fov = 72;
        eye.set(a.x + Math.sin(look.yaw) * ahead, a.y + eyes, a.z + Math.cos(look.yaw) * ahead);
        cam.position.copy(eye);
        cam.lookAt(eye.x + Math.sin(look.yaw) * Math.cos(look.pitch), eye.y - Math.sin(look.pitch), eye.z + Math.cos(look.yaw) * Math.cos(look.pitch));
      }
      people.forEach(({ p, person }, i) => {
        person.first = !!m.fp;
        person.view = cam;
        person.update(p, D, t, m.mood?.(i, t, ps));
        lamps[i].visible = person.lampOut ?? (p.lantern && person.root.visible && p.carry < 0);
        if (p.carry >= 0) person.hold?.(part, p.yaw, 'fuel can');
        part.visible = p.carry >= 0;
        lamps[i].position.copy(person.handAt);
        if (person.lampTurn) lamps[i].quaternion.copy(person.lampTurn);
      });
      if (t < from || k % 4) continue;
      const [mx, mz] = m.fixed ? [0, name === 'turn-back' ? 10.4 : 0] : [ps.reduce((n, p) => n + p.x, 0) / ps.length, ps.reduce((n, p) => n + p.z, 0) / ps.length];
      sun.position.set(mx + 3, 7, mz + 4);
      sun.target.position.set(mx, 0, mz);
      cam.aspect = w / h;
      if (!m.fp) {
        cam.fov = 20;
        const away = wide / 2 / Math.tan((10 * Math.PI) / 180) / cam.aspect;
        const high = (wide / cam.aspect) * 0.42 + (name.startsWith('jump') || name === 'fall' ? a.y * 0.5 : 0);
        cam.position.set(mx + Math.sin(0.95) * away, high + away * 0.12, mz + Math.cos(0.95) * away);
        cam.lookAt(mx, high, mz);
      }
      cam.updateProjectionMatrix();
      r.render(scene, cam);
      shots.push(r.domElement.toDataURL('image/jpeg', 0.92));
    }
    scene.remove(...people.map((a) => a.person.root), ...lamps, part);
    return shots;
  };

  /** Several people doing one thing each, side by side: from the side, from the front, and as another player sees them. */
  const compare = (names: string[]) => {
    const list = names.map((n) => MOVES[n]);
    const [w, h] = [Math.floor(720 / list.length), 220];
    r.setPixelRatio(1);
    r.setSize(w, h, false);
    sheet.width = w * list.length;
    sheet.height = h * 3;
    posts.visible = false;
    calm(true);
    const casts = list.map((m) => cast(m));
    const lamps = casts.map(() => makeLantern());
    scene.add(...lamps, ...casts.flat().map((a) => a.person.root));
    const shots: string[] = [];
    const D = 0.01;
    const [m] = list;
    const steady = STEADY.test(names[0]);
    const [from, to] = steady ? [1.5, 3.3] : [max(0, m.show![0] - 0.25), m.show![1] + 0.35];
    Motion.ground = m.ground ?? FLAT;
    const part = makeItem('fuel can');
    part.visible = names[0] === 'pick-up';
    part.position.set(0, 0, 0.42);
    const fly = new THREE.Vector3();
    scene.add(part);
    const way = new THREE.PlaneGeometry(6, 24, 1, 1200).rotateX(-Math.PI / 2).translate(0, 0, 8);
    const at = way.getAttribute('position');
    if (m.ground) for (let i = 0; i < at.count; i++) at.setY(i, m.ground(at.getX(i), at.getZ(i)));
    way.computeVertexNormals();
    const path = new THREE.Mesh(way, floor.material);
    path.receiveShadow = true;
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#3f6f86', transparent: true, opacity: 0.55, roughness: 0.4 }));
    if (names[0] === 'wade') scene.add(sea);
    floor.visible = !m.ground;
    if (m.ground) scene.add(path);
    for (let k = 0; k * D < to; k++) {
      const t = k * D;
      casts.forEach((people, i) => {
        list[i].step(people.map((a) => a.p), steady ? min(t, 1.4) : t, D);
        const ps = people.map((a) => a.p);
        people.forEach(({ p, person }, j) => { person.first = false; person.update(p, D, t, list[i].mood?.(j, t, ps)); });
        const [{ p, person }] = people;
        // Lies on the ground, is carried, or flies.
        if (p.carry >= 0) { person.hold?.(part, p.yaw, 'fuel can'); fly.set(0, 3, 6); part.visible = true; }
        else if (names[i] === 'throw' && fly.z > 0) { part.position.addScaledVector(fly, D); part.rotation.x += 5 * D; fly.y -= 18 * D; if (part.position.y <= 0) { part.position.y = 0.12; part.rotation.x = Math.PI / 2; fly.set(0, 0, 0); } }
        lamps[i].visible = p.lantern;
        lamps[i].position.copy(person.handAt);
        if (person.lampTurn) lamps[i].quaternion.copy(person.lampTurn);
      });
      if (t < from || k % 4) continue;
      casts.forEach((people, i) => {
        casts.forEach((c2, j) => { for (const a of c2) a.person.root.visible = i === j; lamps[j].visible = i === j && c2[0].p.lantern; });
        const [{ p }] = people;
        const big = p.role === 'killer';
        const wide = m.wide ?? (big ? 3.9 : 2.3);
        const [x, z] = m.fixed && names[0] !== 'turn-back' ? [0, 0] : people.length > 1 ? [0, 0] : [p.x, p.z];
        const y = m.ground ? people[0].person.root.position.y : 0;
        sun.position.set(x + 3, 7, z + 4);
        sun.target.position.set(x, 0, z);
        cam.aspect = w / h;
        for (const [row, way] of [Math.PI / 2, 0.1, -2.5].entries()) {
          const game = row === 2;
          cam.fov = game ? 60 : 16;
          const away = game ? (big ? 5.2 : 3.6) : wide / 2 / Math.tan((8 * Math.PI) / 180);
          cam.position.set(x + Math.sin(way) * away, y + (game ? 1.7 : wide * 0.42 + away * 0.06), z + Math.cos(way) * away);
          cam.lookAt(x, y + (game ? (big ? 1.2 : 0.8) : wide * 0.42), z);
          cam.updateProjectionMatrix();
          r.render(scene, cam);
          c.drawImage(r.domElement, i * w, row * h);
        }
      });
      shots.push(sheet.toDataURL('image/jpeg', 0.92));
    }
    floor.visible = true;
    way.dispose();
    scene.remove(sea, path, part, ...lamps, ...casts.flat().map((a) => a.person.root));
    return shots;
  };

  const strip = (name: string) => {
    const m = MOVES[name];
    const [cols, rows, w, h] = m.fp ? [4, 3, 480, 270] : [7, 2, 280, 290];
    const n = cols * rows;
    sheet.width = cols * w;
    sheet.height = rows * h * (m.fp ? 1 : 2);
    r.setPixelRatio(1);
    r.setSize(w, h, false);
    posts.visible = !!m.fp;
    calm(false);
    const people = cast(m);
    const ps = people.map((a) => a.p);
    const lamps = people.map(({ p }) => { const l = makeLantern(); l.visible = p.lantern; return l; });
    scene.add(...people.map((a) => a.person.root), ...lamps);
    const box = makeItem('fuel can');
    const crate = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.7, 0.7), new THREE.MeshStandardMaterial({ color: '#7c5f3d' }));
    const wall = new THREE.Mesh(new THREE.BoxGeometry(3, 2, 2), new THREE.MeshStandardMaterial({ color: '#6b6258' }));
    wall.position.set(0, 1, 1.38);
    wall.visible = name === 'climb';
    scene.add(box, crate, wall);
    const [from, to] = m.show ?? [0, m.secs];
    const big = m.who.some((k) => KILLERS.includes(k));
    const wide = m.wide ?? (big ? 3.5 : 2.1);
    let shot = 0;
    let eyes = big ? 2.3 : 1.5;
    for (let k = 0; k * DT < m.secs + 0.05 && shot < n; k++) {
      const t = k * DT;
      m.step(ps, t, DT);
      const look = m.look?.(t) ?? { yaw: ps[0].yaw, pitch: 0 };
      if (m.fp) {
        const [a] = ps;
        const ahead = big ? 0.42 : 0.27;
        eyes += ((big ? 2.3 : a.pose === 5 ? 1.32 : 1.5) - eyes) * 0.2;
        cam.fov = 72;
        cam.aspect = w / h;
        cam.updateProjectionMatrix();
        cam.position.set(a.x + Math.sin(look.yaw) * ahead, a.y + eyes, a.z + Math.cos(look.yaw) * ahead);
        cam.lookAt(cam.position.x + Math.sin(look.yaw) * Math.cos(look.pitch), cam.position.y - Math.sin(look.pitch), cam.position.z + Math.cos(look.yaw) * Math.cos(look.pitch));
      }
      people.forEach(({ p, person }, i) => {
        person.first = !!m.fp;
        person.view = cam;
        person.update(p, DT, t, m.mood?.(i, t, ps));
        const lamp = lamps[i];
        lamp.visible = person.lampOut && person.root.visible;
        if (i === 0 && p.carry >= 0) person.hold(box, p.yaw, 'fuel can');
        lamp.position.copy(person.handAt);
        lamp.quaternion.copy(person.lampTurn);
      });
      if (t < from + ((to - from) * shot) / (n - 1) - 1e-6) continue;
      const [a] = ps;
      box.visible = a.carry >= 0;
      crate.visible = a.grip >= 0 && a.grip < 1000;
      if (crate.visible) crate.position.set(a.x + Math.sin(a.yaw) * 1.05, a.y + 1.05, a.z + Math.cos(a.yaw) * 1.05);
      const mx = m.fixed ? 0 : ps.reduce((s, p) => s + p.x, 0) / ps.length;
      const mz = m.fixed ? (name === 'turn-back' ? 10.4 : 0) : name === 'climb' ? 0.2 : ps.reduce((s, p) => s + p.z, 0) / ps.length;
      sun.position.set(mx + 3, 7, mz + 4);
      sun.target.position.set(mx, 0, mz);
      const [col, row] = [shot % cols, Math.floor(shot / cols)];
      const draw = (y: number, label: string) => {
        r.render(scene, cam);
        c.drawImage(r.domElement, col * w, y * h);
        c.fillStyle = '#ffffffcc';
        c.font = '15px sans-serif';
        c.fillText(`${shot + 1}  ${label}${(t - from).toFixed(2)} s`, col * w + 8, y * h + 18);
        c.strokeStyle = '#00000055';
        c.strokeRect(col * w + 0.5, y * h + 0.5, w, h);
      };
      if (m.fp) {
        draw(row, '');
      } else {
        cam.fov = 14;
        cam.aspect = w / h;
        cam.updateProjectionMatrix();
        const away = wide / 2 / Math.tan((7 * Math.PI) / 180) / cam.aspect;
        const high = (wide / cam.aspect) * 0.42 + (name === 'climb' ? 0.55 : name === 'fall' ? 0 : 0);
        const y = name === 'fall' || name.startsWith('jump') ? ps[0].y * 0.6 : 0;
        for (const [view, way] of [['side ', Math.PI / 2], ['front ', 0.12]] as const) {
          cam.position.set(mx + Math.sin(way) * away, high + y + away * 0.09, mz + Math.cos(way) * away);
          cam.lookAt(mx, high + y, mz);
          draw(row + (way < 1 ? rows : 0), view);
        }
      }
      shot++;
    }
    scene.remove(...people.map((a) => a.person.root), ...lamps, box, crate, wall);
    return sheet.toDataURL('image/jpeg', 0.9);
  };
  Object.assign(window, { moveNames: Object.keys(MOVES), strip, film, compare, measure: (name: string) => measure(MOVES[name]), cost });
  document.body.dataset.ready = '1';
}
