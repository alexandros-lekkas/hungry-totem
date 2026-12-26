/**
 * What you hold, through your own eyes: no hands, only the thing itself, low on the right. Each thing hangs from the
 * camera with its own weight: heavy ones sit lower, come later when you turn and swing slower.
 * Places are given from the eye: +x right, +y up, +z ahead.
 */
import * as THREE from 'three';
import { isAsked } from '../sim/weight';
import type { Grasp } from './grasp';
import type { ItemKind, Player } from '../sim/game';
import { clamp, floorHeight } from '../sim/island';
import { Pose, angleBetween, climbing, WALK } from '../sim/move';
import { HELD, type Body as Shape } from './bodies';
import { OwnArms } from './ownarms';
import { openHand } from './signs';
import { OwnSigns } from './ownsigns';
import { makeItem } from './things';
import { Spring, beat, step, type Motion } from './motion';
import { ownHold, toySide } from './toyhand';
import { swell } from './sea';
import { GUN_WAY, gunKick, gunWay } from './musket';

const { sin, abs, min, max, exp, PI } = Math;
const vec = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const FINGERS = typeof matchMedia !== 'undefined' && matchMedia('(hover: none) and (pointer: coarse)').matches;

// --- How each thing is held --------------------------------------------------------------------------------------

/** Food fits in one hand. */
export type Snack = 'coconut' | 'fish';
interface Way {
  /** Where its middle is: 1 is the right or the upper edge of the picture. Then metres ahead. */
  at: readonly [x: number, y: number, ahead: number];
  /** Its longest side, in metres. */
  long: number;
  /** Pitch, yaw and roll at rest. */
  turn: readonly [number, number, number];
  /** 0 weighs nothing, 1 takes both arms. */
  heavy: number;
}
const LANTERN: Way = { at: [0.57, -0.28, 0.96], long: 1, turn: [0, 0, 0], heavy: 0.3 };
const WAYS: Partial<Record<ItemKind, Way>> = {
  'fuel can': { at: [0.56, -0.74, 1.02], long: 0.52, turn: [-0.12, 3.62, 0.08], heavy: 0.85 },
  battery: { at: [0.56, -0.74, 1.04], long: 0.47, turn: [-0.12, 3.5, 0.1], heavy: 1 },
  propeller: { at: [0.56, -0.7, 1.0], long: 0.54, turn: [0.1, 3.5, 0.25], heavy: 0.6 },
  totem: { at: [0.58, -0.6, 1.06], long: 0.51, turn: [-0.12, -0.25, 0], heavy: 0.9 },
  cake: { at: [0.5, -0.56, 1.0], long: 0.56, turn: [0.16, 0.3, 0], heavy: 0.5 },
  coconut: { at: [0.54, -0.88, 0.7], long: 0.21, turn: [0.3, 0.9, 0.2], heavy: 0.1 },
  fish: { at: [0.54, -0.78, 0.74], long: 0.33, turn: [0.15, 0.35, 0.5], heavy: 0.12 },
  bandage: { at: [0.42, -0.62, 0.62], long: 0.2, turn: [0.5, 0.5, 0.15], heavy: 0.1 },
  powder: { at: [0.42, -0.62, 0.66], long: 0.22, turn: [0.2, 0.5, 0.1], heavy: 0.1 },
  musket: GUN_WAY,
};
const PLAIN = WAYS['fuel can']!;

/**
 * Killers' weapons: seconds from the blow, the grip (as `at` above), the way it points, and the way its back or its
 * striking face turns. The grip stays at or under the edge of the picture, where the fist would be.
 */
type Moment = number[];
const RESTS: Record<string, Moment> = {
  fisherman: [0.8, -1.06, 0.82, -0.1, 0.86, 0.42, 0.9, 0.2, -0.3],
  hermit: [0.84, -1.16, 0.92, -0.02, 0.8, 0.62, -0.85, 0.05, 0.5],
  clown: [0.88, -1.22, 1.0, 0.0, 0.76, 0.66, -0.8, 0.0, 0.6],
  // No weapon but his own arm: here the palm, the way the claw points, and its back.
  junkman: [0.56, -0.55, 0.98, -0.3, 0.52, 0.8, -0.62, 0.62, -0.48],
};
const SWINGS: Record<string, Moment[]> = {
  // A flat rake right across at the height of a belly, point first. The hand stays on its side.
  fisherman: [
    [-0.3, 0.8, -0.98, 0.8, 0.3, 0.8, 0.5, 0.9, -0.3, -0.2],
    [-0.15, 0.78, -0.96, 0.86, 0.3, 0.95, -0.06, 0.62, -0.4, -0.66],
    [-0.05, 0.82, -0.94, 0.86, 0.42, 0.9, -0.2, 0.4, -0.4, -0.84],
    [-0.012, 0.58, -0.92, 0.86, 0.22, 0.62, 0.74, 0.8, 0.0, -0.4],
    // The hit stops it here for a moment, on whoever stands before you.
    [0.02, 0.3, -0.95, 0.88, -0.44, 0.42, 0.8, 0.95, 0.1, 0.3],
    [0.04, 0.26, -0.96, 0.88, -0.52, 0.38, 0.76, 0.85, 0.1, 0.45],
    [0.1, 0.14, -1.0, 0.8, -0.86, 0.14, 0.5, 0.5, 0.1, 0.86],
    [0.2, 0.0, -1.06, 0.66, -0.97, 0.0, 0.1, 0.1, 0.1, 1],
    [0.38, 0.4, -1.5, 0.7, -0.2, 0.5, 0.8, 0.8, 0.5, 0.1],
  ],
  // From over his right shoulder down across you to the left knee.
  hermit: [
    [-0.3, 0.78, -1.02, 0.86, 0.12, 0.92, 0.36, -0.8, 0.1, 0.5],
    // Laid back over the shoulder, where the clown's stands upright.
    [-0.15, 0.6, -1.0, 0.94, 0.4, 0.9, 0.02, -0.7, 0.4, 0.5],
    [-0.05, 0.58, -0.98, 0.94, 0.54, 0.82, -0.16, -0.65, 0.5, 0.55],
    [-0.012, 0.46, -0.96, 0.92, 0.2, 0.76, 0.62, -0.8, 0.0, 0.4],
    [0.02, 0.32, -1.0, 0.92, -0.42, 0.38, 0.82, -0.74, -0.6, -0.1],
    [0.04, 0.29, -1.02, 0.91, -0.49, 0.3, 0.82, -0.7, -0.64, -0.2],
    [0.1, 0.1, -1.04, 0.86, -0.84, -0.12, 0.54, -0.45, -0.78, -0.4],
    [0.17, 0.0, -1.12, 0.84, -0.94, -0.18, 0.3, -0.3, -0.75, -0.55],
    [0.34, 0.46, -1.5, 0.8, -0.1, 0.5, 0.86, -0.75, -0.4, 0.3],
  ],
  // Both hands, out of the top of your view and straight down into the ground. It stays there, then drags.
  clown: [
    [-0.3, 0.68, -1.24, 0.95, 0, 0.9, 0.42, -0.7, 0.0, 0.7],
    // Never nearer than this, or the wide view would blow its head up.
    [-0.16, 0.44, -0.98, 1.0, 0.04, 0.99, 0.06, -0.3, 0.0, 0.95],
    [-0.05, 0.36, -0.94, 1.0, 0.02, 0.99, -0.1, -0.2, 0.1, 0.97],
    [-0.012, 0.22, -0.94, 0.94, -0.08, 0.78, 0.62, -0.15, -0.66, 0.7],
    [0.02, 0.12, -1.06, 0.98, -0.12, 0.34, 0.93, -0.1, -0.98, 0.18],
    [0.04, 0.12, -1.08, 0.98, -0.12, 0.24, 0.96, -0.1, -1, 0.08],
    [0.09, 0.13, -1.18, 0.96, -0.14, -0.27, 0.95, -0.1, -0.95, -0.27],
    // Down in the earth, then the hand hauls it out to the side.
    [0.26, 0.21, -1.06, 0.94, -0.16, -0.24, 0.95, -0.2, -0.95, -0.25],
    [0.42, 0.42, -0.98, 0.94, -0.3, -0.1, 0.94, -0.5, -0.8, -0.2],
    [0.6, 0.72, -1.3, 0.96, -0.1, 0.5, 0.84, -0.7, -0.4, 0.45],
  ],
  // The claw comes up beside his eye, open, and rakes down across you.
  junkman: [
    [-0.3, 0.68, -0.6, 0.95, -0.08, 0.75, 0.65, -0.3, 0.6, -0.7],
    [-0.15, 0.68, -0.24, 0.9, 0.0, 0.95, 0.3, -0.3, 0.3, -0.9],
    [-0.05, 0.7, -0.16, 0.86, 0.1, 0.98, 0.12, -0.3, 0.12, -0.95],
    [-0.012, 0.5, -0.2, 0.98, -0.12, 0.75, 0.65, -0.35, 0.6, -0.7],
    [0.02, 0.2, -0.36, 1.08, -0.34, 0.2, 0.92, -0.4, 0.9, -0.2],
    [0.05, 0.08, -0.45, 1.06, -0.46, 0.0, 0.88, -0.35, 0.95, 0.0],
    [0.1, -0.12, -0.66, 1.0, -0.6, -0.12, 0.78, -0.3, 0.95, 0.2],
    [0.2, -0.2, -1.0, 0.92, -0.62, -0.1, 0.76, -0.3, 0.95, 0.2],
    [0.36, 0.4, -1.4, 0.9, -0.2, 0.45, 0.85, -0.3, 0.8, -0.4],
  ],
  // The fisherman throws his hook: drawn back at the edge of the picture, then underarm and gone. The hand stays below.
  cast: [
    [-0.55, 0.82, -1.04, 0.84, -0.08, 0.88, 0.34, 0.9, 0.1, -0.25],
    [-0.36, 0.9, -0.86, 0.9, 0.12, 0.95, -0.2, 0.9, 0, 0.15],
    [-0.1, 0.94, -0.8, 0.92, 0.18, 0.92, -0.34, 0.9, -0.05, 0.25],
    [-0.03, 0.84, -0.76, 0.94, 0.06, 0.8, 0.5, 0.92, 0, -0.1],
    [0.02, 0.5, -0.66, 1.1, -0.16, 0.22, 0.96, 0.95, 0.2, 0.1],
    // Empty now: from here the rope runs out of it, and is pulled in once it holds.
    [0.12, 0.6, -1.04, 0.92, -0.1, 0.4, 0.9, 0.95, 0.2, 0],
    [0.24, 0.62, -1.1, 0.9, -0.1, 0.6, 0.8, 0.95, 0.2, 0],
    [0.42, 0.72, -1.14, 0.8, -0.1, 0.8, 0.6, 0.92, 0.2, -0.1],
  ],
};
/** Into a bush and out again with whoever sits there: seconds, then grip and direction as above. The handle stays under the edge. */
const RAKE: Moment[] = [
  [0, 0.7, -1.06, 0.86, -0.1, 0.8, 0.6],
  [0.05, 0.46, -1.06, 1.12, -0.36, 0.42, 0.84],
  [0.13, 0.36, -1.06, 1.16, -0.4, 0.3, 0.88],
  // It holds: he hauls.
  [0.24, 0.58, -1.12, 0.84, -0.22, 0.62, 0.74],
  [0.36, 0.84, -1.18, 0.74, -0.04, 0.84, 0.5],
];
/** Your own hands, seen from the eye: seconds, the palm (right for the right hand, up, ahead) and the way its back looks. */
const PUNCH: Moment[] = [
  // Low at your right and drawn back, for two pictures.
  [0, 0.2, -0.2, 0.27, 0.75, 0.65, 0],
  [0.03, 0.19, -0.18, 0.25, 0.8, 0.6, 0],
  // Straight to the middle, a little too far, and there it stays.
  [0.06, 0.055, -0.121, 0.34, 0.4, 0.95, 0],
  [0.08, 0.021, -0.096, 0.395, 0.3, 1, 0],
  [0.14, 0.024, -0.101, 0.384, 0.32, 1, 0],
  // The way back takes its time.
  [0.24, 0.105, -0.17, 0.335, 0.55, 0.85, 0],
  [0.36, 0.22, -0.36, 0.28, 0.75, 0.65, 0],
];
/** When the fist is out of sight again. */
const PUNCHED = 0.36;
/** When it lands, and where in your view: the star of your own blow bursts there, just over the knuckles. */
export const LANDS = 0.062;
export const LANDS_AT: readonly [number, number, number] = [0.021, 0.002, -0.395];
/** Resting in the water, palms down: where the hand is, the way its fingers point, its back, and the forearm behind it (each x, y, ahead), and how far the fingers close. */
const FLOAT: Moment = [0.3, -0.225, 0.54, -0.2, 0.12, 1, 0.1, 1, -0.12, -0.42, 0.14, 0.8, 0.12];
/** One stroke, from 0 to 1, in step with the one others see: over the water, in flat, press out and back. */
const STROKE: Moment[] = [
  // On its way forward, loose and a little closed, the elbow first.
  [0, 0.33, -0.18, 0.54, -0.4, -0.2, 1, 0.25, 1, 0.2, -0.5, 0, 0.8, 0.2],
  // Reached out, long, and you see the back of the hand.
  [0.25, 0.14, -0.17, 0.76, -0.12, 0.24, 1, 0.08, 1, -0.24, -0.28, 0.08, 1, 0.03],
  // It tips over and takes hold of the water, and the elbow goes out and up.
  [0.38, 0.18, -0.19, 0.74, -0.05, -0.42, 1, 0.05, 1, 0.42, -0.38, 0.02, 1, 0],
  [0.56, 0.34, -0.25, 0.6, -0.2, -0.85, 0.75, 0.15, 0.75, 0.85, -0.6, -0.1, 0.7, 0],
  [0.75, 0.46, -0.43, 0.4, -0.1, -0.7, 0.8, 0.15, 0.8, 0.7, -0.5, -0.08, 0.7, 0.08],
  [0.88, 0.43, -0.3, 0.42, -0.35, -0.4, 1, 0.25, 1, 0.4, -0.5, -0.04, 0.8, 0.22],
  [1, 0.33, -0.18, 0.54, -0.4, -0.2, 1, 0.25, 1, 0.2, -0.5, 0, 0.8, 0.2],
];
/** How much one reaches with this stroke, and the next: they are never all alike. */
const REACHES = [0, 0.4, 1, 0.1, 0.55, -0.3, 0.9];
const HEFT: Record<string, number> = { fisherman: 0.3, hermit: 0.6, clown: 1, junkman: 0.45 };
/** How long the blow lasts, and when the weapon is back at rest. */
const BACK = 0.86;

// --- Drawing over the world --------------------------------------------------------------------------------------

/** So near to your own lantern a thing would shine like noon in a dark wood: it gives back only this much of the light. */
export const NEAR_LIGHT = 0.4;
/** Paints one thing darker, not its likes: it gets its own copy of its materials, and its old ones back at 1. */
function shade(thing: THREE.Object3D, light: number): void {
  thing.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const own = o.userData as { full?: THREE.MeshStandardMaterial; dim?: THREE.MeshStandardMaterial };
    if (light >= 1) { if (own.full) o.material = own.full; return; }
    if (o.material !== own.dim) {
      if (!(o.material instanceof THREE.MeshStandardMaterial) || o.material.transparent) return;
      if (own.full !== o.material) {
        own.dim?.dispose();
        const { onBeforeCompile, customProgramCacheKey } = own.full = o.material;
        own.dim = Object.assign(own.full.clone(), { onBeforeCompile, customProgramCacheKey });
      }
      o.material = own.dim!;
    }
    own.dim!.color.copy(own.full!.color).multiplyScalar(light);
  });
}

/** Draws a thing in front of the whole world, so what you hold never sticks into a wall. It keeps its light and shape. */
export function inFront(thing: THREE.Object3D, on: boolean, light = 1): void {
  if (!!thing.userData.inFront === on) return;
  thing.userData.inFront = on;
  if (on ? light < 1 : !thing.userData.leaving) shade(thing, on ? light : 1);
  thing.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const gl = (r: THREE.WebGLRenderer) => r.getContext();
    if (o.userData.asMade === undefined) o.userData.asMade = [o.onBeforeRender, o.onAfterRender, o.frustumCulled];
    const [before, after, culled] = o.userData.asMade as [typeof o.onBeforeRender, typeof o.onAfterRender, boolean];
    o.frustumCulled = on ? false : culled;
    o.onBeforeRender = !on ? before : (...a) => { before.apply(o, a); gl(a[0]).depthRange(0, 0.02); };
    o.onAfterRender = !on ? after : (...a) => { after.apply(o, a); gl(a[0]).depthRange(0, 1); };
  });
}

/** The middle of a thing and its longest side, as it was made. */
interface Size { middle: THREE.Vector3; long: number; wide: number; side?: THREE.Vector3 }
const [BOX, PART] = [new THREE.Box3(), new THREE.Box3()];
export function sizeOf(thing: THREE.Object3D): Size {
  let size = thing.userData.size as Size | undefined;
  if (size) return size;
  // Only what is solid and to be seen, wherever the thing is right now.
  thing.updateWorldMatrix(true, true);
  const back = thing.matrixWorld.clone().invert();
  BOX.makeEmpty();
  thing.traverseVisible((o) => {
    if (!(o instanceof THREE.Mesh) || o.geometry instanceof THREE.InstancedBufferGeometry || (o.material as THREE.Material).transparent) return;
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    BOX.union(PART.copy(o.geometry.boundingBox!).applyMatrix4(BASIS.multiplyMatrices(back, o.matrixWorld)));
  });
  if (BOX.isEmpty()) return { middle: vec(), long: 0.6, wide: 0.3 };
  const side = BOX.getSize(X);
  size = { middle: BOX.getCenter(vec()), long: max(side.x, side.y, side.z), wide: side.x, side: side.clone() };
  return (thing.userData.size = size);
}

// --- Weight -----------------------------------------------------------------------------------------------------

/** What the body does to anything it holds, this frame. */
interface Body {
  /** How fast you look round and up, radians a second. */
  turn: number; nod: number;
  /** Where you are in your steps: a foot lands at every PI. How much you walk, and how much of that is running. */
  gait: number; pace: number; run: number;
  /** Metres a second into the ground, this very frame. */
  landed: number;
  /** Upward speed while in the air. */
  vy: number;
  breath: number;
  shake: number;
}

/** One held thing: comes up from below, and is late for everything by its own weight. */
class Weight {
  readonly at = vec();
  readonly turn = new THREE.Quaternion();
  up = 0;
  private rise: Spring;
  private x: Spring; private y: Spring; private z: Spring;
  private side: Spring; private nod: Spring;
  constructor(readonly heavy: number) {
    const quick = 14 - heavy * 6;
    this.rise = new Spring(0, 13 - heavy * 3.5, 0.68 + heavy * 0.14);
    this.x = new Spring(0, quick, 0.62);
    this.y = new Spring(0, quick, 0.5);
    this.z = new Spring(0, quick, 0.7);
    this.side = new Spring(0, quick * 0.8, 0.42);
    this.nod = new Spring(0, quick * 0.85, 0.5);
  }
  show(on: boolean, dt: number): number { return (this.up = clamp(this.rise.step(on ? 1 : 0, dt), 0, 1.06)); }
  set(v: number): void { this.rise.x = this.up = v; this.rise.v = 0; }
  /** Forget all swaying. */
  calm(): void { for (const s of [this.x, this.y, this.z, this.side, this.nod]) s.x = s.v = 0; }
  /** Something pushes it: metres a second. */
  push(x: number, y: number, z: number): void { this.x.v += x; this.y.v += y; this.z.v += z; }

  /** Works out `at` and `turn`, seen from the eye. `much` is less while something else moves it. */
  carry(x: number, y: number, z: number, [pitch, yaw, roll]: readonly [number, number, number], b: Body, dt: number, much = 1): void {
    const { heavy } = this;
    // The feet move it, a little later the heavier it is, and over to that side. What is light hops along with each step;
    // what is heavy drops with it and is slow to come up. Running, everything pumps.
    const late = b.gait - 0.3 - heavy * 0.5;
    const since = (((late / PI) % 1) + 1) % 1;
    const thump = (1 - exp(-since * 22)) * exp(-since * 4.2);
    const lift = (Math.sqrt(sin(late) ** 2 + 0.05) - 0.66) * (1 - heavy * 0.45) - (thump - 0.2) * heavy * 1.5;
    const tall = (0.013 + heavy * 0.027 + b.run * (0.019 + heavy * 0.016)) * b.pace;
    const wide = (0.008 + heavy * 0.032 + b.run * (0.02 + heavy * 0.012)) * b.pace;
    if (b.landed) { this.y.v -= min(1.5, b.landed * (0.13 + heavy * 0.05)); this.nod.v += min(1.6, b.landed * 0.16); }
    const lag = 0.021 + heavy * 0.011;
    const dx = this.x.step(clamp(b.turn * lag, -0.17, 0.17), dt);
    const dy = this.y.step(clamp(b.nod * lag, -0.12, 0.12) - clamp(b.vy * 0.007, -0.05, 0.05), dt);
    const dz = this.z.step(0, dt);
    const roll2 = this.side.step(clamp(b.turn * 0.05, -0.3, 0.3), dt);
    const nod2 = this.nod.step(clamp(-b.nod * 0.035, -0.2, 0.2), dt);
    this.at.set(
      x + (dx + sin(late) * wide + b.shake) * much,
      y + (dy + lift * tall + b.breath * (1 + heavy * 0.4) - b.run * b.pace * (0.035 + heavy * 0.02)) * much - max(0, 1 - this.up) * (0.62 + heavy * 0.2) * z,
      z + dz - abs(dx) * 0.3 + Math.cos(late * 2) * b.run * b.pace * 0.022 * (1 - heavy * 0.5) * much,
    );
    const lean = sin(late) * (0.03 + heavy * 0.04 + b.run * 0.03) * b.pace;
    this.turn.setFromEuler(E.set(pitch + (nod2 + lift * 0.05 * b.pace + b.breath * 1.2) * much - (1 - min(1, this.up)) * 0.7, yaw - (roll2 * 0.5 + lean) * much, roll - (roll2 + lean) * much, 'YXZ'));
  }
}

const [X, Y, Z, P] = [vec(), vec(), vec(), vec()];
const BASIS = new THREE.Matrix4();
const TO = new THREE.Quaternion();
const INV = new THREE.Quaternion();
const Q = new THREE.Quaternion();
const E = new THREE.Euler();
const NONE = [0, 0, 0] as const;
/** Where your eyes are, in the world. */
export const EYE_AT = vec();
const GOAL = new Array<number>(9).fill(0);

// --- Your own eyes -----------------------------------------------------------------------------------------------

/** Something small on its way between the ground, your hand and a mouth. */
interface Passing { kind: ItemKind; t: number; at: THREE.Vector3; turn: THREE.Quaternion; to?: THREE.Vector3 }
const isSnack = (kind: ItemKind): kind is Snack => kind === 'coconut' || kind === 'fish';

export class FirstPerson {
  readonly root = new THREE.Group();
  /** Where the lantern hangs, the middle of a load and of the food, in the person's own space. */
  readonly lantern = vec();
  readonly load = vec();
  readonly snack = vec();
  /** The fist that holds what came out of the pocket (toyhand.ts). */
  readonly toy = vec();
  /** How a load is turned, in the person's own space, and how long it looks. */
  readonly loadTurn = new THREE.Quaternion();
  loadLong = 0.5;
  /** What your view does by itself: metres ahead, then pitch and roll. */
  readonly kick = { ahead: 0, pitch: 0, roll: 0 };
  /** The lantern is out. */
  get lit(): boolean { return this.lamp.up > 0.03; }

  private lamp = new Weight(LANTERN.heavy);
  private hug = new Weight(1);
  private bite = new Weight(0.1);
  private blade: Weight;
  private loaded?: ItemKind;
  private now: number[] = [];
  private yaw = NaN;
  private pitch = 0;
  private pace = 0;
  private run = 0;
  /** As in motion.ts. */
  private puffed = 0;
  private fresh = true;
  private food: Partial<Record<Snack, THREE.Object3D>> = {};
  private had = -1;
  private passing?: Passing;
  private things = new Map<ItemKind, THREE.Object3D>();
  private look = 0;
  private hit = 0;
  private late = 0;
  private asked = 0;
  private after = 0;
  private struck = false;
  private punched = 9;
  private quick = 0;
  private trail?: Trail;
  /** The hook is out on its rope, as the rope says. */
  away = false;
  private thrown = false;
  /** Seconds since the last reach into a bush. */
  private raked = 9;
  rake(): void { this.raked = 0; }
  /** A lantern that was not there before comes up into the hand. */
  unpacks = false;
  /** Dazed, until it has quite worn off. */
  private dazed = false;
  /** Seconds since the trick was last used, and what was left to wait for it. */
  private deed = 9;
  private wait = NaN;
  /** Where a trap comes from: below the picture, in the hand you do not see. In the person's own space. */
  readonly under = vec();
  /** Where the hook was let go, in the person's own space. */
  readonly let = vec();
  private arms?: OwnArms;
  private signs = new OwnSigns();
  private wet = 0;
  /** Crawling: how far the hands are on the ground, and which one pulls. */
  private prone = 0;
  private pull = 0;

  /** The Junkman's own right arm, held as others hold a weapon. */
  private claw?: THREE.Mesh;

  constructor(private key: string, private weapon?: THREE.Mesh, private shape?: Shape) {
    if (key === 'junkman') {
      this.weapon = this.claw = new THREE.Mesh(new THREE.BufferGeometry(), HELD);
      this.claw.frustumCulled = this.claw.visible = false;
    }
    this.blade = new Weight(HEFT[key] ?? 0.5);
  }

  /** Out of sight. */
  hide(): void {
    this.root.visible = false;
    this.fresh = true;
    if (this.weapon) inFront(this.weapon, false);
    if (this.claw) this.claw.visible = false;
  }

  /** The swing bit into something: it sticks for a moment. */
  jar(): void {
    if (!this.struck && this.punched > 0.2) return;
    const { heavy } = this.blade;
    this.hit = this.weapon ? 0.05 + heavy * 0.07 : 0.05;
    // It bites, and the handle kicks back into the hand.
    this.blade.push(0.35 - heavy * 0.3, 0.5 + heavy * 0.5, -0.7);
  }

  /** Your fist landed: it throws your own view back a little. Off with the rest of the shaking. */
  lands(): void {
    this.felt = 0;
    this.kick.pitch -= 0.016;
    this.kick.ahead -= 0.05;
  }
  private felt = 9;

  /** What is being carried. A new thing starts from below. */
  take(kind: ItemKind): Way {
    const way = WAYS[kind] ?? PLAIN;
    if (this.loaded !== kind) {
      this.loaded = kind;
      this.hug = new Weight(way.heavy);
    }
    return way;
  }

  /** Something small went from the ground into your hand, or out of it into a mouth (`to`). Places are in the world. */
  pass(kind: ItemKind, at: THREE.Vector3, turn: THREE.Quaternion, to?: THREE.Vector3): void {
    this.passing = { kind, t: 0, at: at.clone(), turn: turn.clone(), to: to?.clone() };
  }

  /** `eye` is the camera, already where it will be this frame. */
  update(p: Player, m: Motion, person: THREE.Object3D, eye: THREE.PerspectiveCamera, dt: number, time: number, snack: Snack): void {
    const { root, kick, fresh } = this;
    EYE_AT.copy(eye.position);
    root.visible = true;
    // --- The body ---
    const way = Z.set(0, 0, -1).applyQuaternion(eye.quaternion);
    const yaw = Math.atan2(way.x, way.z);
    const pitch = Math.asin(clamp(-way.y, -1, 1));
    if (fresh) { this.yaw = yaw; this.pitch = pitch; }
    const h = max(dt, 0.004);
    const big = m.isKiller;
    const ground = p.grounded && p.status === 'up' && p.pose !== Pose.swim ? 1 : 0;
    const swim = p.pose === Pose.swim ? 1 : 0;
    this.pace += (ground * min(1, p.speed / WALK) - this.pace) * (1 - exp(-9 * dt));
    this.run += (ground * step(4.7, 6.5, p.speed) - this.run) * (1 - exp(-7 * dt));
    this.puffed = (this.puffed + m.panting * 3.6 * dt) % (PI * 2);
    const body: Body = {
      turn: clamp(angleBetween(this.yaw, yaw) / h, -7, 7), nod: clamp((pitch - this.pitch) / h, -5, 5),
      gait: swim ? time * 2.1 : m.cycle * PI * 2, pace: max(this.pace, swim * 0.8), run: this.run,
      landed: m.landed, vy: ground || swim ? 0 : p.vy,
      breath: sin(time * 1.6 + this.puffed) * (0.0065 + 0.008 * m.panting),
      shake: sin(time * 43) * 0.003 * m.afraid,
    };
    this.yaw = yaw;
    this.pitch = pitch;
    INV.copy(person.quaternion).invert();
    root.quaternion.copy(INV).multiply(eye.quaternion);
    root.position.copy(eye.position).sub(person.position).applyQuaternion(INV).divide(person.scale);

    // --- The picture: how far it reaches at one metre ---
    const tall = Math.tan((eye.fov * PI) / 360);
    const wide = min(tall * eye.aspect, 1.42);
    const upright = eye.aspect < 1;
    // Thumbs and their buttons need the corner of a phone.
    const inX = FINGERS && !upright ? 0.85 : 1;
    // Upright there is little room to the side: everything is further off, and what is short sits above the thumbs.
    const far = upright ? 1.5 : 1;
    const [px, py] = [(x: number, z: number) => x * wide * inX * z, (y: number, z: number) => y * tall * z];

    // --- A swing, a punch or a throw moves your whole view ---
    if (this.hit > 0) { this.hit -= dt; this.late += dt; } else this.late = max(0, this.late - dt * 0.5);
    const raw = m.swingTime(p);
    const t = raw > 0 ? max(0.02, raw - this.late) : raw;
    this.felt += dt;
    let [ahead, nod, tilt] = [0, 0, 0];
    if (big) {
      const wind = step(-0.3, -0.08, t) * (1 - step(-0.02, 0.05, t));
      const cut = step(-0.03, 0.06, t) * (1 - step(0.12, 0.55, t));
      const flat = this.key === 'fisherman' ? 1 : this.key === 'hermit' || this.key === 'junkman' ? 0.55 : 0.08;
      ahead = -0.08 * wind + 0.2 * cut;
      nod = -0.022 * wind + 0.052 * cut * (1.35 - flat);
      tilt = 0.026 * wind * flat - 0.05 * cut * flat;
      if (m.throwing) {
        // Leaning back, into the throw, and a tug as the rope comes tight.
        const tug = step(0.17, 0.24, t) * (1 - step(0.26, 0.5, t));
        [ahead, nod, tilt] = [ahead - 0.1 * tug, 0.7 * nod - 0.022 * tug, tilt * 0.5];
      }
      const { raked } = this;
      this.raked += dt;
      if (raked < 0.6) {
        const into = step(0, 0.05, raked) * (1 - step(0.13, 0.22, raked));
        const haul = step(0.13, 0.24, raked) * (1 - step(0.27, 0.6, raked));
        ahead += 0.16 * into - 0.14 * haul;
        nod += 0.05 * into - 0.028 * haul;
        tilt += 0.03 * haul;
      }
      // Dazed, his head drops and rolls to one side and back.
      if (!m.throwing && p.stun > 0.3 && !this.dazed) { this.dazed = true; this.blade.push(-0.5, -0.9, 0.3); }
      if (m.throwing || p.stun < 0.12) this.dazed = false;
      if (this.dazed) { nod += 0.075; tilt += 0.05 * sin(time * 5.2); }
      // Setting a trap, he bends down to it.
      this.deed = p.trick > this.wait + 5 ? 0 : this.deed + dt;
      this.wait = p.trick;
      if (this.key === 'hermit') nod += 0.15 * step(0, 0.2, this.deed) * (1 - step(0.34, 0.75, this.deed));
    } else if (m.punch < 0.36) {
      // The shoulder goes first: a short lunge, then back on your heels.
      const out = step(-0.02, 0.06, m.punch) * (1 - step(0.09, 0.34, m.punch));
      ahead = 0.16 * out;
      nod = 0.02 * out;
      tilt = (m.fist ? -1 : 1) * 0.022 * out;
      const back = 1 - step(0.03, 0.17, this.felt);
      ahead -= 0.13 * back;
      nod -= 0.045 * back;
      tilt *= 1 + 0.6 * back;
    } else if (m.toss < 0.34) {
      const out = 1 - step(0.06, 0.34, m.toss);
      nod = 0.018 * out;
      ahead = 0.08 * out;
    }
    if (p.fuse < 0) [ahead, nod, tilt] = gunKick(p);
    // A load pulls your whole view a little to each side and down with every step.
    const load = p.carry >= 0 ? (WAYS[this.loaded ?? 'fuel can'] ?? PLAIN).heavy * this.pace : 0;
    nod += load * 0.007 * (0.5 - abs(sin(body.gait - 0.7)));
    tilt += load * 0.0075 * sin(body.gait - 0.5);
    const follow = 1 - exp(-34 * dt);
    const was = kick.ahead;
    kick.ahead += (ahead - kick.ahead) * follow;
    kick.pitch += (nod - kick.pitch) * follow;
    kick.roll += (tilt - kick.roll) * follow;
    // What you hold is late for all of it.
    const shove = -(kick.ahead - was) * 9;
    if (!big && m.punch < this.punched) for (const w of [this.lamp, this.bite]) w.push(0.25, -0.5, 0);
    this.punched = m.punch;

    // --- What is in hand ---
    const up = p.status === 'up' && p.limp <= 0;
    const free = up && p.carry < 0 && p.grip < 0;
    const swims = up && p.pose === Pose.swim;
    const tucked = swims || climbing(p) || p.pose === Pose.dive || p.pose === Pose.slide || p.pose === Pose.rise || p.pose === Pose.barrel;
    const lit = p.lantern && free && !tucked && !big && p.hold <= 0;
    if (fresh) {
      for (const w of [this.lamp, this.hug, this.bite, this.blade]) w.calm();
      this.lamp.set(lit && !this.unpacks ? 1 : 0);
      if (this.unpacks) this.after = 0.22;
      this.unpacks = false;
      this.hug.set(p.carry >= 0 ? 1 : 0);
      // Back on his feet he brings it up again.
      this.blade.set(big && free && !m.lying ? 1 : 0);
      this.bite.set(0);
      this.had = p.food;
      this.look = 0;
    }
    // Food you just found comes up to be seen. With the lantern in hand it then goes back into a pocket.
    const { passing } = this;
    if (p.food > this.had) { this.look = 1.5; this.bite.set(0); this.bite.calm(); }
    if (p.food < this.had) { this.look = 0; this.bite.set(0); }
    this.had = p.food;
    this.look -= dt;

    const out = (a: THREE.Vector3, from: THREE.Vector3) => a.set(from.x, from.y, -from.z).applyQuaternion(root.quaternion).add(root.position);
    const put = (w: Weight, at: Way['at'], turn: Way['turn']) => {
      w.push(0, 0, shove);
      const z = at[2] * far;
      w.carry(px(at[0] * (upright ? 1.15 : 1), z), upright ? 0.17 * tall * z * (w === this.lamp ? -1 : w === this.hug ? -3.9 : -2) : py(at[1], z), z, turn, body, dt);
    };
    // The lantern waits until what you let go is out of its way.
    this.after = p.carry >= 0 ? 0.24 : max(0, this.after - dt);
    this.lamp.show(lit && !this.after, dt);
    // The totem asks you something: down with it, or it hangs before the face that asks, and before what the face does next.
    this.asked = isAsked(p.deal) ? 1.3 : max(0, this.asked - dt);
    put(this.lamp, this.asked ? [LANTERN.at[0], LANTERN.at[1] - 0.75, LANTERN.at[2]] : LANTERN.at, NONE);
    out(this.lantern, this.lamp.at);
    out(this.under, X.set(px(-0.3, 1), py(-1.7, 1), 1));

    if (p.carry < 0) { this.hug.set(0); this.loaded = undefined; } else {
      const hold = this.loaded === 'musket' ? gunWay(p, dt) : WAYS[this.loaded ?? 'fuel can'] ?? PLAIN;
      this.hug.show(!(climbing(p) && p.pose !== Pose.climb), dt);
      put(this.hug, hold.at, hold.turn);
      out(this.load, this.hug.at);
      this.loadLong = hold.long;
      this.loadTurn.copy(root.quaternion).multiply(this.hug.turn);
    }

    const eats = p.food > 0 && free && !tucked && !big && p.hold <= 0 && (!p.lantern || this.look > 0) && !(passing && !passing.to && isSnack(passing.kind));
    this.bite.show(eats, dt);
    const dish = WAYS[snack]!;
    // With the lantern out it comes up beside it.
    put(this.bite, [p.lantern ? dish.at[0] * 0.42 : dish.at[0], dish.at[1] - (p.lantern ? 0.1 : 0), dish.at[2]], dish.turn);
    out(this.snack, this.bite.at);
    for (const kind of ['coconut', 'fish'] as const) {
      const on = kind === snack && this.bite.up > 0.03;
      let thing = this.food[kind];
      if (on && !thing) {
        thing = this.food[kind] = makeItem(kind);
        person.add(thing);
        inFront(thing, true);
      }
      if (!thing) continue;
      thing.visible = on;
      if (!on) continue;
      const { middle, long } = sizeOf(thing);
      const k = dish.long / long;
      thing.scale.setScalar(k);
      thing.quaternion.copy(root.quaternion).multiply(this.bite.turn);
      thing.position.copy(this.snack).sub(X.copy(middle).multiplyScalar(k).applyQuaternion(thing.quaternion));
    }
    this.eye = eye;
    if (this.claw && !this.claw.parent) person.add(this.claw);
    if (this.weapon) this.wield(this.weapon, m, t, free && !tucked, body, shove, dt, time, (x, z) => px(x, z * far), (y, z) => py(y, z * far), far);
    this.things.forEach((o) => (o.visible = false));
    if (passing) {
      const { kind, to } = passing;
      passing.t += dt;
      let thing = this.things.get(kind);
      if (!thing) {
        this.things.set(kind, (thing = makeItem(kind)));
        person.add(thing);
        inFront(thing, true);
      }
      const { at, turn, long } = WAYS[kind] ?? dish;
      const { middle, long: whole } = sizeOf(thing);
      const mine = P.set(px(at[0] * (p.lantern ? 0.42 : 1) * (upright ? 1.15 : 1), at[2] * far), py(at[1], at[2] * far) + body.breath, at[2] * far);
      const u = passing.t / (to ? 0.2 : 0.24);
      // Into the hand it slows down, into a mouth it gets faster. A bandage or powder is looked at for a moment, then put away.
      const k = clamp(to ? 1 - u * u : 1 - (1 - min(1, u)) ** 2, 0, 1);
      const away = to || isSnack(kind) ? 0 : step(0.5, 0.78, passing.t);
      mine.y -= away * 0.42;
      const there = Y.copy(to ?? passing.at).sub(person.position).applyQuaternion(INV).divide(person.scale);
      out(X, mine);
      const mid = X.lerp(there, 1 - k);
      if (to) mid.y += 0.12 * sin(min(1, u) * PI);
      const size = (long / whole) * k + (1 - k) * (to ? 0.6 : 1);
      TO.copy(root.quaternion).multiply(Q.setFromEuler(E.set(turn[0] - away * 0.6, turn[1], turn[2], 'YXZ')));
      thing.quaternion.copy(INV).multiply(passing.turn).slerp(TO, k);
      if (to) thing.quaternion.copy(TO);
      thing.scale.setScalar(size);
      thing.position.copy(mid).sub(Z.copy(middle).multiplyScalar(size).applyQuaternion(thing.quaternion));
      thing.visible = true;
      if (u >= 1 && (to || isSnack(kind) || away >= 1)) {
        this.passing = undefined;
        // The food you now hold is the very one that came up.
        if (!to && kind === snack && free && !tucked) this.bite.set(1);
      }
    }
    this.cling(p, person, dt, clamp(px(1, 1) / 0.92, 0.55, 1));
    this.reach(p, m, up, swims, body, dt, time, px(1, 1), upright, eye.position.y - person.position.y);
    this.fresh = false;
  }

  /** Your own arms: only while you punch, swing or swim. They move all in one piece, from elbows you never see. */
  private reach(p: Player, m: Motion, up: boolean, swims: boolean, body: Body, dt: number, time: number, wide: number, upright: boolean, high: number): void {
    if (!this.arms && this.shape?.ready) {
      // Made with the first frame, behind the loading card, so the first blow does not stutter.
      this.arms = new OwnArms(this.key, this.shape.geometry, HELD);
      this.root.add(...this.arms.parts, this.arms.root);
    }
    const { arms, claw } = this;
    if (!arms) return;
    if (claw && !claw.geometry.index && arms.parts[1].geometry.index) claw.geometry = arms.parts[1].geometry;
    this.wet += ((swims ? 1 : 0) - this.wet) * (1 - exp(-(swims ? 5 : 9) * dt));
    // Down, you see your own hands on the ground, and they pull you along.
    const crawls = p.status === 'down' && p.heldBy < 0;
    this.pull = crawls ? this.pull + p.speed * 4.2 * dt : 0;
    this.prone += ((crawls && p.limp <= 0 ? 1 : 0) - this.prone) * (1 - exp(-7 * dt));
    if (!crawls) this.prone = 0;
    const big = m.isKiller;
    const swimming = this.wet > 0.02;
    const punching = up && !big && !swims && m.punch - this.late < PUNCHED;
    // A narrow picture brings the hands closer together.
    const near = clamp(wide / 0.92, 0.5, 1);
    const clings = this.hold > 0.04;
    const speaks = this.signs.update(p, dt) && up && !swimming && !clings;
    for (const s of [0, 1]) {
      const k = s ? 1 : -1;
      const to = arms.to[s];
      // Only the clown needs both hands for his hammer.
      const on = (clings && !(s && p.carry >= 0)) || (crawls ? this.prone > 0.05 : swimming ? !(s && p.carry >= 0) : big ? !!this.weapon && this.grip > 0.01 && !this.claw && (s === 1 || this.key === 'clown') : punching && s === m.fist);
      arms.show(s, false);
      if (speaks && this.signs.place(p, s, to, near, m.acting.five)) {
        arms.pose(s);
        arms.show(s, true);
        continue;
      }
      // Something small out of the pocket: a whole fist round it, beside the lantern.
      if (s === toySide(p) && up && !swimming && !clings && ownHold(p, to, k, near, upright, body, time)) {
        to.sign = undefined;
        arms.pose(s);
        arms.show(s, true);
        this.toy.copy(to.at).applyQuaternion(this.root.quaternion).add(this.root.position);
        continue;
      }
      to.sign = undefined;
      if (!on) continue;
      to.fist = !swimming && !crawls && !clings;
      if (clings) {
        // The hand stays where it holds on and you rise past it: first the arm hangs from it, then it presses down on it.
        to.at.copy(this.edge[s]).sub(this.eye!.position).applyQuaternion(Q.copy(this.eye!.quaternion).invert()).divideScalar(this.tall);
        // A stone slopes away, further than an arm is long: then the hand is seen before the very place.
        if (this.stone) to.at.clampLength(0, big ? 1.1 : 0.85);
        X.set(k * (big ? 0.44 : 0.3) * near, big ? -0.52 : -0.44, 0.04);
        to.at.y -= (1 - this.hold) * 0.5;
        to.ahead.copy(to.at).sub(X).normalize();
        // Hanging, the fingers lie over the edge and the palm is below it. Pressing, the hand is on top.
        to.at.y -= 0.085 * step(-0.5, 0.6, to.ahead.y);
        to.back.set(0, 1, 0.7 * step(-0.2, 0.5, to.ahead.y));
      } else if (crawls) {
        // One reaches over the ground while the other holds on to it. Never so far, nor so far down, that the end of the arm shows.
        const go = clamp(p.speed / 0.8, 0, 1);
        const b = (((this.pull / (PI * 2) + (s ? 0.5 : 0)) % 1) + 1) % 1;
        const [there, lift] = b < 0.36 ? [step(0, 0.36, b), sin((b / 0.36) * PI)] : [1 - (b - 0.36) / 0.64, 0];
        const rest = s ? 0.87 : 0.77;
        const ahead = rest + (0.66 + 0.22 * there - rest) * go;
        const down = 0.045 - high + 0.1 * lift * go - (1 - this.prone) * 0.3;
        const [sn, cs] = [sin(min(0.1, this.pitch)), Math.cos(min(0.1, this.pitch))];
        to.at.set(k * ((s ? 0.2 : 0.27) - 0.04 * there * go) * near, down * cs + ahead * sn, down * sn - ahead * cs);
        to.back.set(k * 0.12, cs, sn);
        // The elbow lies on the ground too, further out.
        const [low, behind] = [down + 0.03, ahead - 0.5];
        to.ahead.copy(to.at).sub(X.set(k * (s ? 0.42 : 0.36) * near, low * cs + behind * sn, low * sn - behind * cs));
      } else if (swimming) {
        // The same strokes as everybody else sees: one hand reaches while the other presses. Standing still, both scull.
        const go = clamp(p.speed / 2, 0, 1);
        const b = (((m.cycle + (s ? 0.5 : 0)) % 1) + 1) % 1;
        const scull = time * 3.6 + (s ? 0 : 0.3);
        for (let i = 0; i < 13; i++) GOAL[i] = FLOAT[i] + (beat(STROKE, b, i + 1) - FLOAT[i]) * go;
        const idle = 1 - go;
        GOAL[0] += 0.055 * Math.cos(scull) * idle;
        GOAL[1] += 0.012 * sin(scull * 2) * idle;
        GOAL[2] += 0.04 * sin(scull) * idle;
        // Sculling, the hand leans the way it goes.
        GOAL[6] += 0.35 * Math.cos(scull) * idle;
        // Some strokes go further out, and in a hurry they press deeper. Nothing at the ends, where one becomes the next.
        const n = Math.floor(m.cycle + (s ? 0.5 : 0)) + s * 3;
        const much = REACHES[((n % 7) + 7) % 7] * go;
        const [far, deep] = [sin(clamp(b / 0.56, 0, 1) * PI) ** 2, sin(clamp((b - 0.3) / 0.6, 0, 1) * PI) ** 2];
        GOAL[0] += -0.03 * much * far + 0.04 * much * deep;
        GOAL[1] += 0.02 * much * far - 0.05 * deep * clamp(p.speed - 2, 0, 1);
        GOAL[2] += 0.07 * much * far;
        const low = (1 - this.wet) * 0.5 + max(0, -this.pitch) * 0.3;
        to.at.set(k * GOAL[0] * near + body.turn * 0.012, GOAL[1] - low + body.breath, -GOAL[2] * (upright ? 1.2 : 1));
        to.fore = (to.fore ?? vec()).set(k * GOAL[9] * (upright ? 1.6 : 1), GOAL[10] + low, -GOAL[11]);
        // Keep the near elbow below the eye. A level forearm crosses the
        // whole view when the wrist comes in towards the nose.
        if (!big) {
          to.fore.y += 0.32 * go;
          to.fore.x *= 1 - 0.24 * go;
          to.at.z *= 1 - 0.12 * go;
        }
        to.ahead.set(k * GOAL[3], GOAL[4], -GOAL[5]);
        to.back.set(k * GOAL[6], GOAL[7], -GOAL[8]);
        to.curl = GOAL[12];
        // The hand that opens and closes comes with its own file. Until it is here, one in one piece does.
        if (openHand() && !this.claw) to.sign = 'open';
        else to.ahead.copy(to.fore);
        // A hand over the water with its forearm under a wave looks torn off, so the whole arm comes up as far as it needs.
        const over = (back: number) => { X.copy(to.fore!).setLength(-back).add(to.at).applyQuaternion(this.eye!.quaternion).add(this.eye!.position); return X.y - swell(X.x, X.z, time); };
        const sunk = max(0, 0.05 - over(0.1), 0.05 - over(0.2), 0.05 - over(0.3), 0.04 - over(0.42));
        const lift = min(0.3, sunk) * step(-0.22, 0, over(-0.04));
        this.lifts[s] += (lift - this.lifts[s]) * (1 - exp(-(lift > this.lifts[s] ? 45 : 12) * dt));
        to.at.y += this.lifts[s];
      } else if (big) {
        const g = this.grip;
        const { at, tip } = this;
        // Up along the handle from below, and down again after.
        to.at.copy(at).addScaledVector(tip, (s ? 0 : -0.33) - (1 - g) * 0.34);
        to.at.y -= (1 - g) * 0.3;
        X.copy(tip).multiplyScalar(k);
        Y.copy(to.at).sub(Z.set(k * 0.42, -0.62, 0.1));
        // The arm stays low, whatever the handle does, so its elbow is never seen. The fist closes round the handle.
        to.ahead.copy(Y.normalize()).addScaledVector(X, -0.45 * Y.dot(X)).normalize();
        to.ahead.y = max(0.5, to.ahead.y);
        to.back.crossVectors(to.ahead.normalize(), X);
      } else {
        for (let i = 0; i < 6; i++) GOAL[i] = beat(PUNCH, clamp(m.punch - this.late, 0, PUNCHED), i + 1);
        to.at.set(k * GOAL[0] * (upright ? 0.75 : 1), GOAL[1] - (upright ? 0.05 : 0), -GOAL[2] * (upright ? 1.25 : 1));
        to.back.set(k * GOAL[3], GOAL[4], -GOAL[5]);
        // The elbow is beside you and behind your eyes, so you look along the arm: a fist, and hardly any arm.
        to.ahead.copy(to.at).sub(X.set(k * 0.17, -0.31, 0.12));
      }
      arms.pose(s);
      arms.show(s, true);
    }
    // In the water they dip under its surface. Otherwise no wall may cut them.
    for (const part of [...arms.parts, ...arms.root.children]) inFront(part, this.wet < 0.5);
  }
  /** Hands on an edge: how firmly (0 is not), where each of them is in the world, and the edge they are for. */
  private hold = 0;
  private edge = [vec(), vec()];
  private held = '';
  private tall = 1;
  /** The stone they climb (person.ts). */
  stone?: Grasp;
  private cling(p: Player, person: THREE.Object3D, dt: number, near: number): void {
    const on = (climbing(p) || !!this.stone) && p.status === 'up';
    this.hold = this.fresh ? 0 : clamp(this.hold + (on ? dt / 0.09 : -dt / 0.12), 0, 1);
    this.tall = person.scale.x;
    if (!on) { this.held = ''; return; }
    if (this.stone) { this.held = ''; this.edge.forEach((at, s) => { this.stone!.hold(s, at, true).y += 0.04; }); return; }
    const key = `${p.ledge.toFixed(2)} ${p.yaw.toFixed(1)}`;
    if (key === this.held) return;
    this.held = key;
    const [sn, cs] = [sin(p.yaw), Math.cos(p.yaw)];
    // As far ahead as the edge really is, for each hand by itself, for few walls are met straight.
    const far = (side: number) => {
      for (let d = 0.2; d < 1; d += 0.04) if (abs(floorHeight(p.x + sn * d - cs * side, p.z + cs * d + sn * side, p.ledge + 0.05, 0.02) - p.ledge) < 0.08) return d;
      return 0;
    };
    const mid = far(0) || 0.4;
    const wide = 0.21 * this.tall * near;
    this.edge.forEach((at, s) => {
      const side = s ? wide : -wide, d = (far(side) || mid) + (near < 0.8 ? 0.09 : 0.03);
      at.set(p.x + sn * d - cs * side, p.ledge + 0.04, p.z + cs * d + sn * side);
    });
  }
  private eye?: THREE.Camera;
  private lifts = [0, 0];
  /** Where a weapon is held and the way it points, seen from the eye, and how firmly the hands are on it. */
  private at = vec();
  private tip = vec();
  private grip = 0;

  private wield(w: THREE.Mesh, m: Motion, t: number, on: boolean, body: Body, shove: number, dt: number, time: number, px: (x: number, z: number) => number, py: (y: number, z: number) => number, far: number): void {
    const { blade, now, root } = this;
    // Thrown is thrown: nothing in the hand until the rope has brought it back, then it comes up again from below.
    const empty = this.away || (m.throwing && t > 0);
    if (empty) blade.set(1);
    else if (this.thrown) blade.set(0);
    this.thrown = empty;
    if (!empty) blade.show(on, dt);
    const rest = RESTS[this.key];
    const list = m.throwing ? SWINGS.cast : SWINGS[this.key];
    const end = list[list.length - 1][0];
    const busy = t < BACK ? (1 - step(end - 0.04, BACK, t)) * step(list[0][0] - 0.02, list[0][0] + 0.1, t) : 0;
    const h = GOAL;
    for (let i = 0; i < 9; i++) h[i] = busy ? rest[i] + (beat(list, clamp(t, list[0][0], end), i + 1) - rest[i]) * busy : rest[i];
    // Running, he carries it higher, and it pumps with his steps: across at every other one, down at each.
    const runs = body.run * body.pace * (1 - busy);
    if (runs > 0.01) {
      const late = body.gait - 0.5 - blade.heavy * 0.4;
      const beats = abs(sin(late)) - 0.6;
      h[0] -= (0.1 + 0.05 * sin(late)) * runs;
      h[1] += (0.2 + 0.08 * blade.heavy + 0.1 * beats) * runs;
      h[3] -= (0.1 + 0.16 * sin(late)) * runs;
      h[5] += (0.12 + 0.2 * beats) * runs;
    }
    // Dazed: the arm gives way, and the head of it sinks across the picture and wavers.
    const weak = this.dazed ? 1 : 0;
    if (weak) { h[0] -= 0.1; h[1] += this.key === 'fisherman' ? 0.24 : 0.16; h[3] = -0.62 + 0.12 * sin(time * 5.2 - 0.6); h[4] = 0.16 + 0.05 * sin(time * 3.1); h[5] = 0.76; }
    const { raked } = this;
    const rakes = raked < 0.6 ? 1 - step(0.34, 0.6, raked) : 0;
    if (rakes) for (let i = 0; i < 6; i++) h[i] += (beat(RAKE, min(raked, 0.36), i + 1) + (i === 1 ? (this.key === 'fisherman' ? 0.24 : this.claw ? 0.45 : 0) : 0) - h[i]) * rakes;
    // One hand sets the trap, so the hammer sinks with him.
    if (this.key === 'hermit') h[1] -= 0.2 * step(0, 0.18, this.deed) * (1 - step(0.36, 0.7, this.deed));
    const k = this.fresh || !now.length ? 1 : 1 - exp(-(busy > 0.5 || rakes > 0.5 ? 60 : weak ? 9 : 15) * dt);
    for (let i = 0; i < 9; i++) now[i] = (now[i] ?? 0) + (h[i] - (now[i] ?? 0)) * k;
    // Out of the blow it still carries some speed.
    if (t > 0 && !this.struck) blade.push(-0.5, -0.4, 0);
    this.struck = t > 0 && t < BACK;
    const calm = 1 - busy * 0.85;
    blade.push(0, 0, shove * calm);
    blade.carry(px(now[0], now[2]), py(now[1], now[2]), now[2] * far, NONE, body, dt, calm);
    P.set(blade.at.x, blade.at.y, -blade.at.z);
    this.at.copy(P);
    P.applyQuaternion(root.quaternion).add(root.position);
    w.position.copy(P);
    this.lantern.copy(P);
    if (!empty) this.let.copy(P);
    // The rope runs out from under the edge of the picture, never from a loose end in it.
    else this.lantern.set(px(0.62, 1), py(-1.3, 1), -1).applyQuaternion(root.quaternion).add(root.position);
    Z.set(now[3], now[4], -now[5]).normalize();
    Y.set(now[6], now[7], -now[8]);
    Y.addScaledVector(Z, -Y.dot(Z)).normalize();
    X.crossVectors(Y, Z);
    w.quaternion.copy(root.quaternion).multiply(blade.turn).multiply(TO.setFromRotationMatrix(BASIS.makeBasis(X, Y, Z)));
    this.tip.set(now[3], now[4], -now[5]).normalize().applyQuaternion(blade.turn);
    this.grip = on && !m.throwing ? step(list[0][0] - 0.05, list[0][0] + 0.2, t) * (1 - step(end - 0.06, end + 0.2, t)) : 0;
    w.visible = blade.up > 0.03 && !empty && !!w.geometry.index;
    inFront(w, true);
    // --- A soft smear behind the blow ---
    if (!this.trail) { this.trail = new Trail(); w.parent!.add(this.trail.mesh); }
    const reach = this.key === 'fisherman' ? [0.3, 0.62] : this.claw ? [0.02, 0.3] : [0.42, 0.84];
    const fast = m.throwing || !w.visible ? 0 : step(-0.03, 0.02, t) * (1 - step(0.09, 0.2, t));
    this.quick += (fast - this.quick) * (1 - exp(-40 * dt));
    this.trail.update(w, reach[0], reach[1], this.quick, dt);
  }
}

/** The air a blow leaves behind: a band between two points of the weapon, over the last tenth of a second. */
const LONG = 9;
class Trail {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private spots = new Float32Array(LONG * 6);
  constructor() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.spots, 3));
    const uv: number[] = [];
    const index: number[] = [];
    for (let i = 0; i < LONG; i++) {
      uv.push(i / (LONG - 1), 0, i / (LONG - 1), 1);
      if (i) index.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1);
    }
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(index);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide, uniforms: { much: { value: 0 } },
      vertexShader: 'varying vec2 at; void main() { at = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec2 at; uniform float much;
        void main() {
          float old = clamp(at.x, 0.0, 1.0);
          float a = (1.0 - old) * (1.0 - old) * smoothstep(0.0, 0.35, old) * smoothstep(0.0, 0.7, at.y) * smoothstep(1.0, 0.8, at.y);
          gl_FragColor = vec4(vec3(0.17, 0.2, 0.28), a * much * 0.34);
        }`,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    this.mesh.visible = false;
  }
  /** How much of a second has gone since the last kept place. */
  private age = 0;
  update(w: THREE.Object3D, from: number, to: number, much: number, dt: number): void {
    const { spots, mesh } = this;
    const was = mesh.visible;
    mesh.visible = much > 0.02;
    mesh.material.uniforms.much.value = much;
    this.age += dt;
    const keep = was ? (this.age > 0.008 ? 1 : 0) : LONG;
    if (keep) this.age = 0;
    if (keep === 1) spots.copyWithin(6, 0, (LONG - 1) * 6);
    const write = (i: number) => {
      P.set(0, 0, from).applyQuaternion(w.quaternion).add(w.position).toArray(spots, i * 6);
      P.set(0, 0, to).applyQuaternion(w.quaternion).add(w.position).toArray(spots, i * 6 + 3);
    };
    write(0);
    if (keep === LONG) for (let i = 1; i < LONG; i++) write(i);
    // It fades by the way gone, not by the count of places: they pile up where a hit stops the weapon, and that end would be cut off hard.
    const uv = mesh.geometry.getAttribute('uv') as THREE.BufferAttribute;
    const way = (i: number) => Math.hypot(spots[i * 6 + 3]! - spots[i * 6 - 3]!, spots[i * 6 + 4]! - spots[i * 6 - 2]!, spots[i * 6 + 5]! - spots[i * 6 - 1]!);
    let all = 0;
    for (let i = 1; i < LONG; i++) all += way(i);
    for (let i = 0, gone = 0; i < LONG; i++) {
      if (i) gone += way(i);
      const old = all > 1e-4 ? gone / all : 1;
      uv.setX(i * 2, old);
      uv.setX(i * 2 + 1, old);
    }
    uv.needsUpdate = true;
    mesh.geometry.getAttribute('position').needsUpdate = true;
  }
}

// --- Letting go ----------------------------------------------------------------------------------------------------

/** A thing on its way out of your hands. The game lets it go in front of your chest; you see it leave from where you held it. */
interface Leaving { set?: boolean; t: number; long: number; at: THREE.Vector3; turn: THREE.Quaternion; scale: number }
/**
 * Draws a thing that has just left your own hands, until it is where the game has it. Down it goes low and to the side,
 * a throw goes quickly. False when it is not under way.
 */
export function leaving(thing: THREE.Object3D, item: { x: number; y: number; z: number; q: readonly number[]; hot: number }, mine: boolean, dt: number, set = false): boolean {
  const { userData } = thing;
  if (userData.inFront && mine) userData.leaving = { set, t: 0, long: set ? 0.55 : item.hot > 0.5 ? 0.26 : 0.5, at: thing.position.clone(), turn: thing.quaternion.clone(), scale: thing.scale.x } satisfies Leaving;
  const go = userData.leaving as Leaving | undefined;
  if (!go) return false;
  go.t += dt;
  const u = go.t / go.long;
  if (u >= 1) { userData.leaving = undefined; thing.scale.setScalar(1); shade(thing, 1); return false; }
  // A throw is off at once. Put down, it falls from where you held it, and only near the ground goes to where the game has it.
  const falls = go.long === 0.5;
  const k = falls ? u * u : go.long < 0.4 ? u * (2 - u) : u * u * (3 - 2 * u);
  shade(thing, min(0.999, NEAR_LIGHT + (1 - NEAR_LIGHT) * k));
  P.set(item.x, item.y, item.z);
  // Put down, it never rises before your eyes: it sinks from the hand at once.
  const down = go.long > 0.4;
  thing.position.lerpVectors(go.at, P, k);
  // A trap comes up from below first, just into view, and is laid before your feet.
  if (go.set) thing.position.y += 0.5 * sin(PI * min(1, u * 1.15)) * (1 - u);
  else if (down) thing.position.y = go.at.y + (min(P.y, go.at.y) - go.at.y) * min(1, k * 1.4);
  thing.quaternion.slerpQuaternions(go.turn, TO.set(item.q[0], item.q[1], item.q[2], item.q[3]), down ? k * k * k : k);
  if (falls) thing.position.y = max(min(P.y, go.at.y), go.at.y - 4.9 * go.t * go.t) * (1 - k) + min(P.y, go.at.y) * k;
  // It never looks bigger than it did in your hand: it grows only as fast as it gets further away.
  const grown = clamp((go.scale * thing.position.distanceTo(EYE_AT)) / go.at.distanceTo(EYE_AT), 0.8 * go.scale, 1);
  thing.scale.setScalar(grown + (1 - grown) * u ** 8);
  return true;
}
