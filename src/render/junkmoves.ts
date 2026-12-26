/** What only the Junkman's body does: he limps on a pail, his lamp swings after him, and he folds up behind a part and bursts out of it. */
import * as THREE from 'three';
import { C, step } from './motion';
import { ALL_BONES } from './weights';

const { PI, exp, max, min, round, sin } = Math;
const TAU = PI * 2;
type Pose = Float32Array | number[];

/** He gets off the pail sooner than off the boot: so much faster his steps go while he stands on it, running even more. */
export const hurry = (cyc: number, fast: number): number => 1 + (0.12 + 0.14 * fast) * sin(cyc * TAU);

/** On top of walking. Half a round on the pail, which does not give: he goes up over it like a cart over a stone. Then he falls onto the boot. */
export function limps(w: Pose, neck: number, cyc: number, going: number, fast: number): void {
  const a = cyc * TAU;
  const on = sin(a) * going;
  const pail = max(0, on), boot = max(0, -on);
  // Just come down on the boot: everything sinks after it.
  const late = (cyc - 0.5) / 0.22;
  const thud = late > 0 && late < 1 ? sin(late * PI) * going : 0;
  const k = 1 - 0.4 * fast;
  w[C.hy] += (0.022 * pail - 0.03 * thud) * k;
  w[C.hx] += (0.035 * pail - 0.03 * boot) * k;
  w[C.hr] += (0.09 * boot - 0.07 * pail) * k;
  w[C.cr] += (-0.1 * boot + 0.05 * pail) * k;
  w[C.cp] += 0.13 * thud * k;
  w[C.cw] += 0.1 * (boot - pail) * k;
  // The claw is so heavy that it comes a quarter of a round late and pulls the shoulder along, the empty glove hangs behind and flaps.
  const calm = (1 - fast) * going;
  const claw = sin(a - 0.35), glove = sin(a - 2.6);
  w[C.rz] += (0.19 * claw + 0.05) * calm;
  w[C.ry] -= (0.05 * thud + 0.03 * max(0, -claw)) * calm;
  w[C.cw] += 0.12 * claw * calm;
  w[C.lz] += (0.07 * glove - 0.05 + 0.03 * sin(2 * a)) * calm;
  w[C.ly] += 0.05 * thud * calm;
  if (fast * going <= 0) return;
  // Running, he throws himself forward and catches himself again: the claw goes out ahead over the boot, into the ground, and he drags himself past it on the pail.
  const f = fast * going;
  const to = (c: number, v: number) => { w[c] += (v - w[c]) * f; };
  const ahead = sin(a - 2.9);
  w[C.hp] += (0.2 + 0.1 * boot) * f;
  w[C.cp] += (0.14 + 0.16 * boot - 0.08 * pail) * f;
  w[C.np] -= 0.42 * f;
  w[C.cw] += 0.34 * ahead * f;
  w[C.cr] += 0.1 * ahead * f;
  w[C.hy] += (0.045 * sin(a - 3.5) - 0.02) * f;
  to(C.rx, -0.34 - 0.08 * max(0, -ahead));
  to(C.ry, neck - 0.32 + 0.15 * max(0, sin(a - 2.1)) + 0.36 * max(0, sin(a - 2.9)));
  to(C.rz, 0.34 + 0.5 * ahead);
  to(C.lx, 0.52 + 0.05 * pail);
  to(C.ly, neck - 0.5 + 0.13 * sin(2 * a + 0.8));
  to(C.lz, -0.36 + 0.12 * sin(a - 1.2));
}

/** What every step does to the can on his back: it is thrown off his shoulder and drops onto it again. */
export function bangs(cyc: number, going: number, fast: number): number {
  const hit = (from: number, much: number) => { const t = ((cyc - from + 1) % 1) / 0.16; return t < 1 ? much * sin(t * PI) : 0; };
  return -(hit(0.02, 0.5) + hit(0.54, 0.8)) * (0.16 + 0.44 * fast) * going;
}

/** Right after the rattle, before the blow is on its way: the claw shoots out in front, open, and the rest hangs on behind. `t`: seconds since. */
export function springs(w: Pose, neck: number, t: number): void {
  const k = 1 - step(0.2, 0.34, t);
  if (k <= 0) return;
  const out = step(0, 0.09, t);
  const to = (c: number, v: number) => { w[c] += (v - w[c]) * k; };
  to(C.hp, 0.5); to(C.cp, 0.25); to(C.cw, 0.55); to(C.np, -0.5);
  to(C.rx, -0.1); to(C.ry, neck - 0.1 + 0.3 * out); to(C.rz, 0.3 + 0.5 * out);
  to(C.lx, 0.6); to(C.ly, neck - 0.2); to(C.lz, -0.4);
}

/** The lamp on its hook, in the world: a weight on a string, hardly slowed down, so it goes on when he stops. */
export class Lamp {
  private bob = new THREE.Vector3(NaN);
  private was = new THREE.Vector3();
  private lastStep = 0;
  private hook = new THREE.Vector3();
  private way = new THREE.Vector3();
  private go = new THREE.Vector3();
  private back = new THREE.Quaternion();
  private turn = new THREE.Quaternion();
  private static readonly DOWN = new THREE.Vector3(0, -1, 0);

  /** `at`: the hook. `root`: the whole body's turn. `head`: the head's, seen from the root. Gives the lamp's turn, seen from the root. */
  update(at: THREE.Vector3, root: THREE.Quaternion, head: THREE.Quaternion, dt: number, to: THREE.Quaternion): void {
    const { bob, was, hook, way, go, back, turn } = this;
    const long = 0.38;
    if (!(bob.distanceTo(at) < 2)) {
      bob.copy(at).addScaledVector(Lamp.DOWN, long);
      was.copy(bob);
      hook.copy(at);
    }
    back.copy(root).invert();
    const n = max(1, min(40, round(dt / 0.008)));
    const h = dt / n;
    const keep = exp(-0.75 * h);
    go.copy(at).sub(hook).divideScalar(n);
    // The last displacement represents a velocity over the previous substep.
    // Carry that speed through a change in frame rate, including a paused frame.
    const scale = this.lastStep > 0 ? h / this.lastStep : 1;
    if (h > 0) this.lastStep = h;
    for (let i = 0; h > 0 && i < n; i++) {
      hook.add(go);
      way.copy(bob).sub(was).multiplyScalar(i ? keep : keep * scale);
      was.copy(bob);
      bob.add(way);
      bob.y -= 9.8 * h * h;
      way.copy(bob).sub(hook).normalize().applyQuaternion(back);
      // Not into his own chest, and never over the top.
      way.z = max(way.z, -0.3);
      way.y = min(way.y, -0.8);
      way.normalize();
      bob.copy(hook).addScaledVector(way.applyQuaternion(root), long);
    }
    way.copy(bob).sub(hook).normalize().applyQuaternion(back);
    // It looks where his head looks, and hangs as it likes.
    turn.set(0, head.y, 0, head.w).normalize();
    to.setFromUnitVectors(Lamp.DOWN, way).multiply(turn);
  }
}

/** Seconds until he is a part, a man again, and a man again with his claw in somebody's face. */
export const [FOLDS, RISES, BURSTS] = [0.8, 0.45, 0.24];
/** Seconds after which dust covers him going in. */
export const HIDES = 0.3;
/** When each bone goes, 0 to 1: hips, chest, head, arms, fore arms, legs, shins, feet (left, right), then cloth, lamp and pack. */
const DOWN_IN = [0.3, 0.34, 0.12, 0.42, 0.16, 0.62, 0.02, 0.24, 0.24, 0.16, 0.16, 0.08, 0.08, 0.3, 0.05, 0.34, 0.4, 0.2, 0.55, 0.1, 0.28, 0.28, 0.2, 0.2];
/** The claw first, the glove on its cable last. */
const UP_OUT = [0.26, 0.08, 0.24, 0.45, 0.06, 0.62, 0, 0.4, 0.4, 0.5, 0.5, 0.55, 0.55, 0.28, 0.36, 0.1, 0.35, 0.06, 0.55, 0.03, 0.36, 0.36, 0.45, 0.45];
const TURN = new THREE.Quaternion();
const [Y, AT] = [new THREE.Vector3(0, 1, 0), new THREE.Vector3()];

/** Draws every bone into one point, or lets it out again. `u` runs from 0 to 1, `to` is that point seen from the root. */
export function folds(bones: THREE.Bone[], to: THREE.Vector3, u: number, out: boolean): void {
  const when = out ? UP_OUT : DOWN_IN;
  for (let b = 0; b < min(bones.length, ALL_BONES); b++) {
    const t = step(when[b], when[b] + 0.38, u);
    const gone = out ? 1 - t : t * t;
    const bone = bones[b];
    if (gone > 0) {
      // In a curl, and not straight, so that it winds round the part.
      const curl = out ? 0 : 1.6 * sin(gone * PI) * 0.35;
      AT.copy(bone.position).sub(to).multiplyScalar(1 - gone).applyQuaternion(TURN.setFromAxisAngle(Y, curl));
      bone.position.copy(to).add(AT);
      bone.quaternion.premultiply(TURN.setFromAxisAngle(Y, curl + 2.4 * gone * (out ? 0 : 1)));
    }
    // What bursts out comes a little too big.
    const over = out && (b === 4 || b === 6 || b === 17 || b === 19) ? 0.35 * sin(min(1, t) * PI) : 0;
    bone.scale.setScalar(max(0.02, 1 - gone + over));
  }
}
