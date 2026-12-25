/**
 * The Hermit among plants: one more plant with something in it (its leaves are in lair.ts). It closes over him, breathes, parts towards whoever
 * looks, walks a few steps when he does, and flies apart when he leaps. One draw while it stands, one while it flies, one for what stays in his beard.
 */
import * as THREE from 'three';
import { landHeight } from '../sim/island';
import { surface } from './kit';
import { caught, lair, torn, type Kind, type Part } from './lair';
import { PLAIN } from './surface';

/** Leaves that fly. */
const TORN = PLAIN ? 22 : 40;
/** Seconds the torn leaves fly and lie, and how long some of them stay in his beard. */
const LIES = 9;
const KEEPS = 30;
/** Seconds the bush walks with him before it falls off him, if he only walks. */
export const WALKS = 0.85;
/** Then it stands up to his height, so that only his feet are seen below it. */
const TALL = 1.32;
const RAISED = 0.52;
/** Where his eyes are in it: from the middle, and from the ground. */
const DEEP = 0.68;
const EYES = 1.3;
/** So far it has risen round his knees before he is gone. */
const RISEN = 0.4;
const { sin, cos, min, max, abs, PI, exp } = Math;
const round = (a: number) => Math.atan2(sin(a), cos(a));

export interface Lurk {
  /** `in`: he is gone in it. `soon`: he stands still among plants and will be. `out`: neither. */
  is: 'in' | 'soon' | 'out';
  /** He runs or strikes: it flies apart at once. */
  leaps: boolean;
  /** These are his own eyes: nothing to be seen. */
  inside: boolean;
  /** His own screen, over his shoulder. */
  mine: boolean;
  x: number; y: number; z: number;
}
interface Loose { at: THREE.Vector3; v: THREE.Vector3; tilt: THREE.Euler; spin: THREE.Vector3; size: number; down: boolean }

export class Thicket {
  readonly root = new THREE.Group();
  readonly bush: THREE.Mesh;
  /** Hangs on his head bone (guise.ts puts it there), so it is only shown while he is himself. */
  readonly caught: THREE.Mesh;
  /** Which way his face looks, from above, and how far he has shut his eyes: 0 open, 1 shut. */
  gaze = 0;
  /** How far it is closed over him, 0 to 1. */
  grown = 0;
  private torn: THREE.InstancedMesh;
  private loose: Loose[];
  private parts: Part[] = [];
  private from: Float32Array = new Float32Array();
  private facing: Float32Array = new Float32Array();
  /** How far each part has moved aside. */
  private aside = new Float32Array();
  private flown = 99;
  private kept = 99;
  private walked = 99;
  private was = false;
  private hand = 0;
  /** It stands another way round at every place, and at some it has a flower. */
  private round = 0;
  private flower = false;
  private hop = 1;
  private last = { x: 0, z: 0 };
  /** Standing up, 0 to 1. */
  private up = 0;
  private step = 0;
  private count = 0;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private s = new THREE.Vector3();

  constructor() {
    this.bush = new THREE.Mesh(new THREE.BufferGeometry(), surface);
    this.torn = new THREE.InstancedMesh(torn(), surface, TORN);
    this.torn.frustumCulled = false;
    this.caught = new THREE.Mesh(caught(), surface);
    this.caught.visible = false;
    this.bush.receiveShadow = this.torn.receiveShadow = this.caught.receiveShadow = true;
    this.loose = Array.from({ length: TORN }, () => ({ at: new THREE.Vector3(), v: new THREE.Vector3(), tilt: new THREE.Euler(), spin: new THREE.Vector3(), size: 1, down: false }));
    this.root.add(this.bush, this.torn);
    this.clear();
  }

  /** Its leaves take a moment to make, so only a match with the Hermit in it does, before it begins. */
  prepare(): void {
    if (this.parts.length) return;
    const { geometry, parts } = lair(PLAIN);
    this.parts = parts;
    this.aside = new Float32Array(parts.length);
    const { position, normal } = geometry.attributes as Record<string, THREE.BufferAttribute>;
    this.from = position.array.slice() as Float32Array;
    this.facing = normal.array.slice() as Float32Array;
    position.setUsage(THREE.DynamicDrawUsage);
    normal.setUsage(THREE.DynamicDrawUsage);
    this.bush.geometry = geometry;
  }

  clear(): void {
    this.grown = 0;
    this.flown = this.kept = this.walked = 99;
    this.was = false;
    this.bush.visible = this.torn.visible = this.caught.visible = false;
  }

  update(k: Lurk, cam: { x: number; z: number }, dt: number, time: number): void {
    if (k.is !== 'out') this.prepare();
    const { bush } = this;
    const far = Math.hypot(cam.x - k.x, cam.z - k.z);
    const there = k.is === 'in';
    if (this.was && !there && this.grown > 0.3) this.walked = 0;
    // Whoever leaps bursts out of it. Whoever only walks off takes it along for a few steps, on two feet. Not on his own screen, where it would stand before his eyes.
    if (this.walked < 99) {
      this.walked += dt;
      if (there) this.walked = 99;
      else if (k.leaps || k.mine || this.walked > WALKS) this.burst(k);
    }
    this.was = there;
    const walks = this.walked < 99;
    const want = there || walks ? 1 : k.is === 'soon' ? RISEN : 0;
    this.grown = want > this.grown ? min(want, this.grown + dt * (there ? 3.2 : 1.1)) : max(want, this.grown - dt * 2.4);

    if (this.flown < 99) this.fly(dt, there);
    this.kept += dt;
    this.caught.visible = this.kept < KEEPS && !there && !k.inside;

    bush.visible = this.grown > 0 && !k.inside;
    if (!bush.visible) { this.last.x = k.x; this.last.z = k.z; return; }
    // On his own screen it lies open: he looks out over it.
    const look = Math.atan2(cam.x - k.x, cam.z - k.z);
    if (this.count === 0 || this.grown < 0.05) {
      this.gaze = this.hand = look;
      const luck = abs(sin(Math.floor(k.x) * 12.99 + Math.floor(k.z) * 78.23) * 43758.5) % 1;
      this.round = luck * PI * 2;
      this.flower = luck * 10 % 1 < 0.35;
    }
    this.gaze += round(look - this.gaze) * (1 - exp(-5 * dt));
    // The hand lets go only when it has to, and then runs after him on its fingers.
    const off = round(this.gaze + 0.5 - this.hand);
    if (abs(off) > 0.9) this.hop = 0;
    if (this.hop < 1) { this.hop = min(1, this.hop + dt * 2.2); this.hand += off * (1 - exp(-7 * dt)); }

    const went = Math.hypot(k.x - this.last.x, k.z - this.last.z);
    this.last.x = k.x; this.last.z = k.z;
    this.step += min(went, 0.3) * 4.4;
    const strides = walks ? 1 : min(1, went / max(dt, 0.001) / 0.6);
    // Up over his shoulders in the same moment as he is seen, or he stands there without a head.
    this.up = walks ? 1 : 0;
    const lift = walks ? RAISED * this.up : 0.05 * strides * abs(sin(this.step));
    bush.position.set(k.x, k.y + lift + (walks ? 0.07 * abs(sin(this.step)) : 0), k.z);
    bush.rotation.set(0, 0, 0);
    if (k.mine && !walks) bush.scale.set(1.35, 0.56, 1.35); else bush.scale.setScalar(1 + (TALL - 1) * this.up);
    bush.rotation.z = (walks ? 0.13 : 0.04 * strides) * sin(this.step);
    // What stands still far off need not be worked out every time.
    this.count++;
    if (far > 24 && this.grown === want && this.count % 6) return;
    this.pose(k.mine, far, dt, time, walks ? 1 : strides);
  }

  /** It walks: he is still in it, though everybody may see him. */
  get walks(): boolean { return this.walked < 99 && this.bush.visible; }
  /** Where his eyes are, deep between the leaves. */
  eyes(out: THREE.Vector3): THREE.Vector3 {
    const { position: p, scale } = this.bush;
    return out.set(p.x + sin(this.gaze) * DEEP * scale.x, p.y + EYES * scale.y, p.z + cos(this.gaze) * DEEP * scale.z);
  }

  /** Puts every leaf where it is now: how far it has closed, how it breathes, and aside if it is between his eyes and whoever looks. */
  private pose(mine: boolean, far: number, dt: number, time: number, rush: number): void {
    const { position, normal } = this.bush.geometry.attributes as Record<string, THREE.BufferAttribute>;
    const [P, N] = [position.array as Float32Array, normal.array as Float32Array];
    const { from, facing } = this;
    // From far off it is a plant like any other. Closer by the leaves make room for his eyes.
    const near = min(1, max(0, (17 - far) / 4.5));
    const slow = 0.5 - 0.5 * cos(time * 1.25);
    // It never stands quite still. That is the sign.
    const twitch = sin(time * 0.8) > 0.72 ? 1 : 0;
    this.parts.forEach((o, i) => {
      const { kind } = o;
      const t = min(1, max(0, (this.grown - o.late * 0.62) / 0.38));
      // A little too far, and back.
      const shut = t < 1 ? t * t * (3 - 2 * t) + 0.16 * sin(t * PI) : 1;
      const mask = kind === 'dark' || kind === 'face';
      let [turn, tip, size] = [0, 0, max(0.0001, shut)];
      if (kind === 'face') {
        turn = this.gaze;
        tip = 0.03 * sin(time * 1.25 + i) * slow;
        if (mine || this.grown < RISEN + 0.1) size = 0.0001;
      } else if (kind === 'finger') {
        turn = this.hand;
        // One finger after the other taps, or all of them run.
        const beat = this.hop < 1 ? sin(time * 26 + i * 1.7) : max(0, sin(time * 1.7 - (i % 5) * 0.35) - 0.86) * 4;
        tip = -0.3 * max(0, beat);
        size *= mine || this.walked < 99 ? 0.0001 : min(1, max(0.0001, (9.5 - far) / 2));
      } else if (kind === 'dark') {
        size *= (mine ? 0.0001 : 1) * (1 + 0.035 * slow);
      } else {
        const loose = WEIGHT[kind];
        tip = (1 - shut) * 1.35 + loose * (0.075 * slow + 0.045 * sin(time * 2.1 + i) * 0.6 + twitch * 0.05 * sin(time * 31 + i * 2) + rush * 0.14 * sin(time * 24 + i * 1.9));
        // Only what grows at the height of his eyes has to.
        const w = ROOM[kind] * near * (kind === 'broad' && o.root.y < 0.75 ? 0.15 : kind === 'small' && o.root.y < 0.95 ? 0.1 : 1);
        const side = round(o.way + this.round - this.gaze);
        const goes = mine ? 0 : (side < 0 ? -1 : 1) * w * (1 - abs(side) / PI);
        this.aside[i] += (goes - this.aside[i]) * (1 - exp(-7 * dt));
        turn = this.aside[i] + this.round;
        if (kind === 'flower' && !this.flower) size = 0.0001;
        if (mine) { tip += OPEN[kind]; if (o.root.y > 0.75) size = 0.0001; }
      }
      if (mask && !shut) size = 0.0001;
      // Outwards about its own root, then round the middle.
      const [c, s] = [cos(turn), sin(turn)];
      const way = kind === 'face' || kind === 'finger' ? 0 : o.way;
      const [ax, az] = [cos(way), -sin(way)];
      const [ct, st] = [cos(tip), sin(tip)];
      const { x: rx, y: ry, z: rz } = o.root;
      // One turn for the whole leaf, as nine numbers. Written out, because this runs for every point in every picture.
      const [u, w1] = [1 - ct, az * st];
      const [a00, a01, a02] = [ct + ax * ax * u, -w1, ax * az * u];
      const [a10, a11, a12] = [w1, ct, -ax * st];
      const [a20, a21, a22] = [ax * az * u, ax * st, ct + az * az * u];
      const m00 = a00 * c + a20 * s, m01 = a01 * c + a21 * s, m02 = a02 * c + a22 * s;
      const m20 = a20 * c - a00 * s, m21 = a21 * c - a01 * s, m22 = a22 * c - a02 * s;
      const px = rx * c + rz * s, pz = rz * c - rx * s;
      for (let v = o.from * 3, end = o.to * 3; v < end; v += 3) {
        const x = (from[v] - rx) * size, y = (from[v + 1] - ry) * size, z = (from[v + 2] - rz) * size;
        P[v] = m00 * x + m01 * y + m02 * z + px;
        P[v + 1] = a10 * x + a11 * y + a12 * z + ry;
        P[v + 2] = m20 * x + m21 * y + m22 * z + pz;
        const nx = facing[v], ny = facing[v + 1], nz = facing[v + 2];
        N[v] = m00 * nx + m01 * ny + m02 * nz;
        N[v + 1] = a10 * nx + a11 * ny + a12 * nz;
        N[v + 2] = m20 * nx + m21 * ny + m22 * nz;
      }
    });
    position.needsUpdate = normal.needsUpdate = true;
  }

  /** Its leaves fly off him, and some stay. */
  private burst(k: Lurk): void {
    this.walked = 99;
    this.grown = 0;
    this.flown = this.kept = 0;
    this.torn.position.set(k.x, k.y, k.z);
    this.loose.forEach((o, i) => {
      const a = i * 2.39996;
      const h = (i + 0.5) / TORN;
      const push = 1.4 + Math.random() * 3.4;
      o.at.set(sin(a) * 0.55, 0.25 + h * 1.5, cos(a) * 0.55);
      o.v.set(sin(a) * push, 1 + Math.random() * 3.4, cos(a) * push);
      o.spin.set(Math.random() * 12 - 6, Math.random() * 8 - 4, Math.random() * 12 - 6);
      o.tilt.set(Math.random() * 6, a, Math.random() * 6);
      o.size = 0.26 + 0.34 * Math.random() ** 1.5;
      o.down = false;
    });
  }

  private fly(dt: number, there: boolean): void {
    this.flown += there ? max(dt, (LIES - 0.8 - this.flown) * min(1, dt * 6)) : dt;
    this.torn.visible = this.flown < LIES;
    if (!this.torn.visible) { this.flown = 99; return; }
    const { m, q, s } = this;
    const { position: p } = this.torn;
    const left = min(1, (LIES - this.flown) / 1.2);
    this.loose.forEach((o, i) => {
      if (!o.down) {
        // They shoot out, then rock down like leaves.
        o.v.y = max(-1.15, o.v.y - 8 * dt);
        o.v.x *= exp(-2 * dt);
        o.v.z *= exp(-2 * dt);
        const rock = o.v.y < 0 ? 0.7 * cos(this.flown * 4 + i) : 0;
        o.at.addScaledVector(o.v, dt);
        o.at.x += rock * dt * sin(i);
        o.at.z += rock * dt * cos(i);
        const calm = o.v.y < 0 ? 0.35 : 1;
        o.tilt.x += o.spin.x * dt * calm;
        o.tilt.y += o.spin.y * dt * calm;
        o.tilt.z += o.spin.z * dt * calm;
        const ground = max(landHeight(p.x + o.at.x, p.z + o.at.z), p.y - 0.4) - p.y + 0.03 + (i % 5) * 0.004;
        if (o.at.y < ground && o.v.y < 0) {
          o.at.y = ground;
          o.tilt.set(0.12 * sin(i), i * 1.3, 0.12 * cos(i * 2));
          o.down = true;
        }
      }
      this.torn.setMatrixAt(i, m.compose(o.at, q.setFromEuler(o.tilt), s.setScalar(max(0.0001, o.size * left))));
    });
    this.torn.instanceMatrix.needsUpdate = true;
  }
}

/** How much each kind stirs, how far it makes room for his eyes, and how far it lies back on his own screen. */
const WEIGHT: Record<Kind, number> = { dark: 0, fern: 0.7, broad: 1, small: 0.8, crown: 1, vine: 0.4, flower: 0.5, face: 0, finger: 0 };
const ROOM: Record<Kind, number> = { dark: 0, fern: 0.05, broad: 0.5, small: 0.42, crown: 0.4, vine: 0.5, flower: 0.5, face: 0, finger: 0 };
const OPEN: Record<Kind, number> = { dark: 0, fern: 0.1, broad: 0.15, small: 0.1, crown: 0.3, vine: 0.4, flower: 0.4, face: 0, finger: 0 };
