/** How people stand with a musket: carried, aimed, loaded, and what a shot does to whoever it hits. No models here. */
import * as THREE from 'three';
import { AIMS, KICKED } from '../sim/move';
import { KNEEL } from '../sim/musket';
import type { Player } from '../sim/game';
import { C, step } from './motion';

const { sin, cos, exp, min } = Math;
const vec = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

/** Places on the model (tools/things/musket.ts). */
export const MUZZLE = vec(0, 0.052, 0.77);
/** What its cock turns about, and how far it falls. */
export const COCK = vec(-0.073, 0.026, -0.03);
export const FALLS = 0.62;
export const PAN = vec(-0.075, 0.065, 0.03);
export const WRIST = vec(0, -0.028, -0.13);

/** Seconds since the shot, or a long time. */
export const sinceShot = (p: { fuse: number }) => (p.fuse < 0 ? (KICKED + p.fuse) / 60 : 9);
/** How hard it still kicks, 1 to 0. */
export const kicked = (p: { fuse: number }) => { const t = sinceShot(p); return t < 2 ? min(1, t / 0.025) * exp(-t * 7.5) : 0; };
/** First the powder goes in, until this many seconds have gone. */
export const POUR = 1.35;
/** One push of the ramrod, 0 up to 1 down. */
export const plunge = (ram: number) => { if (ram < POUR) return 0; const u = ((ram - POUR) * 1.15) % 1; return step(0, 0.32, u) * (1 - step(0.45, 1, u)); };

interface Arms {
  want: Float32Array;
  hand(s: number, x: number, y: number, z: number): void;
  handTo(s: number, x: number, y: number, z: number): void;
}
/** Up at the cheek: aimed, burning, or just gone off. */
export const atCheek = (p: { fuse: number; grip: number }) => p.grip === AIMS || p.fuse > 0 || p.fuse < -KICKED * 0.35;
/** What the arms do with it: aimed, rammed, across the chest, or over the shoulder on the run. Returns its name. */
export function gunArms(m: Arms, p: Player, n: number, run: number, time: number, bob: number): string {
  const { want: w } = m;
  const kick = kicked(p);
  if (atCheek(p)) {
    // Cheek on the wood, left shoulder first, one foot behind.
    const [up, flat] = [-sin(p.tilt), cos(p.tilt)];
    const shake = p.fuse > 0 ? 0.004 * sin(time * 47) : 0;
    w[C.cw] -= 0.42;
    w[C.cp] += 0.1 - 0.34 * kick;
    w[C.hp] += 0.05 - 0.1 * kick;
    w[C.hz] -= 0.05 * kick;
    const [rx, ry, rz] = [-0.13, n - 0.03 + 0.05 * kick + shake, 0.3 - 0.22 * kick];
    m.handTo(1, rx, ry, rz);
    m.handTo(0, rx + 0.045, ry + 0.05 + 0.47 * up + 0.3 * kick, rz + 0.47 * flat - 0.03 * kick);
    w[C.nr] -= 0.2;
    w[C.np] += 0.1 - 0.35 * kick + p.tilt * 0.6;
    w[C.nw] = 0.06;
    w[C.er] = 1.5;
    w[C.el] = 0.5;
    return 'gun-aim';
  }
  if (p.ram > 0.25) {
    const down = plunge(p.ram);
    w[C.hp] += 0.12 + 0.05 * down;
    w[C.cp] += 0.14 + 0.1 * down;
    w[C.hy] -= 0.02 + 0.025 * down;
    w[C.np] += 0.14;
    w[C.nw] = -0.4;
    // The muzzle leans away from him, so the whole arm shows, and the fist goes along the barrel.
    m.handTo(0, -0.27, 0.79, 0.45);
    m.handTo(1, -0.36 - (p.ram < POUR ? 0.07 : 0), 1.42 - 0.2 * down, 0.62 - 0.055 * down);
    w[C.er] = 1.3;
    return 'gun-ram';
  }
  // Across the chest in both hands, clear of faces, hats, hoods and bags. Lower where they stand.
  const low = run > 0.55 ? 0 : 0.05;
  m.hand(1, -0.23, n - 0.44 - low + bob, 0.27);
  m.hand(0, 0.09, n - 0.24 - low * 1.6 + bob, 0.34);
  w[C.er] = 0.7;
  w[C.el] = 0.4;
  if (run > 0.55) {
    w[C.cw] *= 0.45;
    return 'gun-run';
  }

  return 'gun-ready';
}

/** Whoever is shot goes down on one knee, holds his belly, sways, and pushes himself up again at the end. */
export function kneel(m: Arms, waist: number, p: Player, n: number, time: number, both: boolean): string {
  const { want: w } = m;
  // It takes him down hard and lets him up slowly.
  const down = step(0.0, 0.7, p.stun);
  const hit = step(KNEEL - 0.45, KNEEL, p.stun);
  const sway = sin(time * 2.1) * down;
  w[C.hy] -= waist * 0.56 * down;
  w[C.hz] -= 0.05 * down;
  w[C.hp] += 0.16 * down - 0.4 * hit;
  w[C.cp] += 0.62 * down - 1.0 * hit;
  w[C.cr] += 0.13 * sway;
  w[C.cw] -= 0.16 * down;
  // The head comes up to look at whoever did it, and sinks again.
  w[C.np] += (0.34 * step(0.7, 1.3, p.stun) - 0.1 + 0.16 * sin(time * 2.6)) * down - 0.6 * hit;
  w[C.nr] += 0.14 * sway;
  w[C.nw] = 0;
  // Left foot flat in front, right knee on the ground behind.
  w[C.fz] += 0.42 * down;
  w[C.gz] -= 0.36 * down;
  w[C.gy] += 0.07 * down;
  w[C.gp] += 1.15 * down;
  if (!both) m.handTo(0, 0.06, n - 0.62 - 0.12 * down, 0.3);
  w[C.el] = 1.2;
  // The weapon is what he leans on.
  m.handTo(1, -0.36, n - 0.86 * down - 0.3 * (1 - down), 0.36);
  // Well out: closer in, the Hermit's forearm finds no place beside his own leg and shivers.
  w[C.er] = 1.4;
  w[C.wp] = 0.95;
  w[C.ww] = -0.35;
  return 'kneel';
}

/** A friend who was shot sits on the ground, legs out in front, one hand to the head, which goes round and round. */
export function dazed(m: Arms, waist: number, p: Player, n: number, time: number): string {
  const { want: w } = m;
  const down = step(0.08, 0.4, p.stun);
  const c = time * 5.5;
  w[C.hy] -= waist * 0.66 * down;
  w[C.hz] -= 0.18 * down;
  w[C.hp] -= 0.22 * down;
  w[C.cp] += 0.34 * down;
  w[C.hr] += 0.07 * down * sin(c);
  w[C.np] += (0.12 + 0.24 * cos(c)) * down;
  w[C.nr] += 0.36 * down * sin(c);
  w[C.nw] = 0;
  w[C.fz] += 0.5 * down;
  w[C.gz] += 0.42 * down;
  w[C.fx] += 0.07 * down;
  w[C.gx] -= 0.07 * down;
  w[C.fp] -= 0.9 * down;
  w[C.gp] -= 0.9 * down;
  m.hand(1, -0.16, n + 0.12 - 0.3 * (1 - down), 0.2);
  m.handTo(0, 0.42, n - 0.28 - (waist * 0.66 + 0.25) * down, -0.2 * down);
  w[C.er] = 1.3;
  return 'dazed';
}
