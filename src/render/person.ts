/** People: puts a body on its bones and holds what they hold. How they move is in motion.ts. */
import { makeGarland } from './flowers';
import { Mark } from './weight';
import * as THREE from 'three';
import type { ItemKind, Player } from '../sim/game';
import { PERSON, Pose, angleBetween, climbing, radiusOf } from '../sim/move';
import { clamp, floorHeight, landHeight, pushOut, type LooseKind } from '../sim/island';
import { UP as CLIMBS, perchOf } from '../sim/trees';
import { deckAt } from './bridges';
import { ARM, CHEST, FOOT, FORE, HEAD, HIPS, KILLER_SCALE, SHIN, THIGH } from './mould';
import { layOnWave } from './swimmer';
import { ARMED, LOOSE, sways, untie, type Body } from './bodies';
import { Face } from './faces';
import { FirstPerson, NEAR_LIGHT, inFront, sizeOf, type Snack } from './firstperson';
import { C, Motion, beside, step, TURNED, type Mood } from './motion';
import { Lamp, folds } from './junkmoves';
import { proportion, type Frame } from './outfits';
import type { V } from './sculpt';
import { Signs } from './signs';
import { settle } from './still';
import { PLAIN, rimmed } from './surface';
import { CHEAP, roomFor, thrifty } from './thrift';
import { BETWEEN, HAIR, HALF, PACK, SKIRT, finished } from './weights';
import { Hair } from './hair';
import { LOCK, LOCKS } from './locks';
import { Grasp, type Build } from './grasp';
import { Girth } from './girth';
import { GunHold } from './musket';
import { stuff as CORD } from './things';
import { toySide } from './toyhand';
import { AWAY, Cord, LIFT, faceAt, seatAt, type Desk } from './toil';
import { makeBadge } from './badge';
import type { Thing } from '../wardrobe';

export { heard, moodOf, type Mood } from './motion';
export { inFront } from './firstperson';
export { bodiesReady, lookKey, makeBody, sculptAhead, type Body } from './bodies';

/** Side 0 is the left hand (+x), side 1 the right. */
const sideOf = (v: V, side: number): THREE.Vector3 => new THREE.Vector3(side ? -v[0] : v[0], v[1], v[2]);

export function pivots(f: Frame): THREE.Vector3[] {
  const list = [new THREE.Vector3(0, f.waist - 0.06, 0), new THREE.Vector3(0, f.waist + 0.06, 0), new THREE.Vector3(0, f.neck, 0)];
  for (const joint of [f.shoulder, f.elbow, f.hip, f.knee, f.ankle]) for (const s of [0, 1]) list.push(sideOf(joint, s));
  list.push(new THREE.Vector3(0, f.waist, 0), new THREE.Vector3(0, f.neck + 0.16, 0), new THREE.Vector3(0, f.neck - 0.12, -0.12));
  // The bones that turn half as far sit in the same joints.
  for (const joint of [f.shoulder, f.elbow, f.hip, f.knee]) for (const s of [0, 1]) list.push(sideOf(joint, s));
  // Locks turn where what they hang on does (hair.ts).
  if (LOOSE) for (let n = 0; n < LOCKS; n++) list.push(list[n < 5 ? HEAD : CHEST].clone());
  return list;
}

// --- Drawing ------------------------------------------------------------------------------------------

const vec = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const ease = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
const UP = vec(0, 1);
const DOWN = vec(0, -1);
const EULER = new THREE.Euler();
const turnOf = (q: THREE.Quaternion, x: number, y: number, z: number) => q.setFromEuler(EULER.set(x, y, z, 'YXZ'));
// Room to work in, so nothing is made anew every frame.
const [HIP_Q, CHEST_Q, HEAD_Q, SPIN, TMP_Q, FOOT_Q] = Array.from({ length: 6 }, () => new THREE.Quaternion());
/** Where the middle of the left hand goes on a thing, seen from the thing: `at`, and `out` times half the thickness of the hand. The right one is its mirror. */
type Grip = { at: [number, number, number]; out: [number, number, number] };
/** `low` and `ahead`: how much lower and further out than usual the arms hold it. `right`: the right hand has a place of its own, unless it has the lantern. */
const GRIPS: Partial<Record<ItemKind, Grip & { low: number; ahead?: number; right?: [number, number, number] }>> = {
  // The right hand round its handle.
  'fuel can': { at: [0.24, 0.45, 0], out: [0.95, -0.4, 0], low: 0.14, right: [-0.1, 0.79, 0] },
  battery: { at: [0.261, 0.14, -0.03], out: [1, 0, 0], low: 0.13 },
  // Behind its two lower blades.
  propeller: { at: [0.25, 0.25, -0.07], out: [0, 0, -0.68], low: 0.14 },
  // Under the plate.
  cake: { at: [0.24, 0, -0.03], out: [0, -0.45, 0], low: 0.31, ahead: 0.11 },
  // By its back edges, held off the knees.
  totem: { at: [0.45, 0.53, -0.293], out: [0, 0, -1], low: 0, ahead: 0.05 },
};
/** The same for what is pushed and lifted (`heave`). `deep`: half its depth. `up`: drawn that much higher, or short arms would not get below it. */
const LIFTS: Record<LooseKind, Grip & { deep: number; up?: number }> = {
  crate: { at: [0.28, -0.425, -0.36], out: [0, -0.9, 0], deep: 0.42, up: 0.13 },
  keg: { at: [0.29, -0.16, -0.248], out: [0.66, 0, -0.55], deep: 0.4 },
  powderkeg: { at: [0.312, -0.14, -0.251], out: [0.35, 0, -0.29], deep: 0.36 },
  log: { at: [0.34, -0.225, -0.225], out: [0, -0.4, -0.4], deep: 0.28 },
  ball: { at: [0.358, -0.147, -0.347], out: [0.39, -0.16, -0.38], deep: 0.45 },
};
const [HIP_AT, CHEST_AT, NECK_AT, FROM, TO, POLE, LINE, JOINT, TIP, WAY, CENTRE, KEPT] = Array.from({ length: 12 }, () => vec());
const [SHOULDER, LOCAL, LAMP] = Array.from({ length: 3 }, () => vec());
const BACK_Q = new THREE.Quaternion();
const [OVER, AXIS, WAS_AT, SKY] = [vec(), vec(), vec(), vec()];
const WAS_TURN = new THREE.Quaternion();
const CALM: Mood = { scared: 0 };
/** How far from a friend on the ground whoever helps them is drawn at least, in metres. */
const BESIDE = 0.68;
/** The upper bone of each limb. */
const LIMBS = [THIGH, THIGH + 1, ARM, ARM + 1];
/** How fast a knee or elbow may go round, in metres a second for somebody of normal size. */
const SWING = 3;
/** An elbow and a knee close no further than this, in radians between the two halves. */
const SHUT = [0.62, 0.68];
/** The shortest a standing leg may get, as a part of its length. */
const FOLD = 0.55;
/** How far a knee stays above the lower ankle at least, in metres: about as deep as kneeling. */
const KNEE = -0.02;
/** The shortest an arm with a lantern gets while it hangs, as a part of its length. */
const LAMP_ARM = 0.8;

Motion.ground = (x, z, y, stairs = 0) => {
  // On stairs a foot stands up to two steps higher or lower than the body.
  const at = floorHeight(x, z, y - 0.1 + 0.4 * stairs, 0.12);
  return Math.abs(at - y) < 0.5 + 0.4 * stairs ? deckAt(x, z, at) : y;
};

/** People's shadows. With everything else's they would change its shader back and forth in every picture. */
const SHADE = new THREE.MeshDepthMaterial({ side: THREE.BackSide });

export const EYE = new THREE.MeshStandardMaterial({ color: '#e2e0dc', emissive: '#ffffff', emissiveIntensity: 0.18, roughness: 1 });
// An even white, as drawn: the whole oval takes the light of its middle, or one half goes grey like a bead.
EYE.onBeforeCompile = (s) => {
  s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n  normal = normalize(mix(normal, vec3(0.0, 0.3, 0.95), 0.88));');
};
const GLOW = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.3, 1.2, 1.0), fog: false });
/** The Junkman's one eye, behind wire: dim, and bright only when he has seen somebody or strikes. */
const [LOW, HIGH] = [new THREE.Color(0.32, 0.98, 0.6), new THREE.Color(0.85, 2.1, 1.35)];
const HUNTS: ReadonlySet<string> = new Set(['hunting', 'flare', 'strike']);
const GHOST = rimmed(new THREE.MeshStandardMaterial({ color: '#bfe0ff', emissive: '#6fa8e8', emissiveIntensity: 0.5, transparent: true, opacity: 0.38, depthWrite: false }), 1.5);
/** Drawn just before a ghost, only as depth: so its far side and what lies under the clothes do not shine through. */
const SHELL = rimmed(new THREE.MeshStandardMaterial({ colorWrite: false, transparent: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2 }), 1.5);
/** Your own body in your own view: it only throws a shadow. */
const UNSEEN = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, fog: false });

/** Metres within which hair moves. */
const SWAYS = CHEAP ? 14 : 25;
/** How far their feet would stand under the bough they sit on. */
const BOUGH = 0.5;
/** Seconds until somebody who fell is turned the way they look. */
const LAY = 1;
/** Seconds it takes to slip into a hiding place. */
const SNEAK = 0.34;
/** And to come out again. */
const CREEP = 0.42;

/** After everything solid, the sky too (sky.ts), so that it shows through him. */
const LAST = 11;

const BELT = new THREE.Euler();
/** What was made lying down, on its end. */
const UPRIGHT = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
const ON_END = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2);

export class Person {
  readonly root = new THREE.Group();
  /** How much of a killer is left in the dark, 1 for all of him. */
  sink(left: number): void {
    this.body.material.userData.sunk.value = left;
    if (this.weapon) ARMED.userData.sunk.value = left;
  }
  /** Where the lantern hangs from, in the world, and how it hangs: it swings with its own weight. */
  readonly handAt = vec();
  /** His hook is out on its rope. */
  hookOut = false;
  /** Has only just come to be: what is in hand comes up from below. */
  unpacks = false;
  readonly lampTurn = new THREE.Quaternion();
  readonly overhead = vec();
  /** The food that comes out next. */
  snack: Snack = 'coconut';
  /** Whether the lantern is out, and what your own view does on a swing, a punch or a throw. */
  lampOut = false;
  get kick(): FirstPerson['kick'] | undefined { return this.first ? this.own?.kick : undefined; }
  /** Where food leaves your view, in the world. */
  readonly snackAt = vec();
  /** Seen through this person's own eyes: only what they hold shows, hanging from `view`. */
  first = false;
  /** The camera, already where it will be this frame. */
  view?: THREE.PerspectiveCamera;
  /** Whether `view` is really where the picture is taken from. */
  watched = false;
  /** Counts the feet that land. */
  get steps(): number { return this.motion.steps; }
  /** Where they are in their steps: one foot lands at 0, the other at 0.5. */
  get cycle(): number { return this.motion.cycle; }
  /** How far the lantern swings out from under the hand, in metres. */
  readonly lean = vec();

  /** Wears the flowers of the last show (src/garland.ts). */
  wears = false;
  /** Their light is out, and the flowers must not give them away. */
  dark = false;
  private flowers?: THREE.Mesh;
  /** They come down from above: how much of the way is left, 1 to 0. */
  private falls = 0;
  /** What they have earned, a pin on their clothes (src/wardrobe.ts). */
  badge?: Thing;
  private pinned?: THREE.Mesh;
  /** It comes towards them: how much of the way is left, 1 to 0. */
  private comes = 0;
  /** Pinned on while everybody looks. */
  receive(thing: Thing): void {
    this.badge = thing;
    this.comes = 1;
  }
  private pin(dt: number): void {
    if (this.badge && this.pinned?.name !== this.badge && this.body.ready) {
      this.pinned?.removeFromParent();
      this.bones[CHEST].add((this.pinned = makeBadge(this.badge, this.body.geometry, this.f.neck, this.rest[CHEST])));
      // On a card all of them is drawn in front of the world. What is new has to be told so, though they have as many parts as before.
      this.root.userData.inFront = false;
    }
    const { pinned } = this;
    if (!pinned) return;
    // Ghosts have nothing on.
    pinned.visible = !!this.badge && !this.first && !this.ghost;
    this.comes = Math.max(0, this.comes - dt / 0.45);
    pinned.scale.setScalar(1 + this.comes * this.comes * 5);
  }
  /**
   * Low can be chosen while playing: hair settles onto head and chest, then its bones leave the skeleton, and nothing is worked out for
   * them. When it moves again the bones come back at rest. The shape is everybody's who looks the same, so it follows them again only
   * a picture later, when all have them. Says whether the locks are there.
   */
  private sway(dt: number): boolean {
    this.tied = clamp(this.tied + (sways() ? -1 : 1) * (dt / 0.3), 0, 1);
    const { skeleton } = this.mesh;
    const [had, has] = [skeleton.bones.length > LOCK, this.tied < 1];
    if (had !== has) {
      const locks = this.bones.slice(LOCK);
      if (has) this.root.add(...locks);
      else this.root.remove(...locks);
      skeleton.bones = has ? this.bones : this.bones.slice(0, LOCK);
      skeleton.boneInverses = has ? this.inverse : this.inverse.slice(0, LOCK);
      this.hair!.still();
    }
    if (had === has) untie(this.mesh.geometry, has);
    else if (!has) untie(this.mesh.geometry, false);
    return has;
  }
  /** Back towards what they hang on. */
  private tie(much: number): void {
    for (let n = 0; n < LOCKS; n++) {
      const [lock, on] = [this.bones[LOCK + n], this.bones[n < 5 ? HEAD : CHEST]];
      lock.position.lerp(on.position, much);
      lock.quaternion.slerp(on.quaternion, much);
    }
  }
  /** Flowers on the hair hold it, or curls would swing through them: the top not at all, the rest a tenth as far. */
  private press(sits: number): void {
    const head = this.bones[HEAD];
    for (let n = 0; n < 5; n++) {
      const [lock, much] = [this.bones[LOCK + n], (n === 4 ? 1 : 0.9) * sits];
      lock.position.lerp(head.position, much);
      lock.quaternion.slerp(head.quaternion, much);
    }
  }

  private mesh: THREE.SkinnedMesh;
  private bones: THREE.Bone[];
  private rest: THREE.Vector3[];
  private inverse: THREE.Matrix4[];
  /** For arms and legs: which way each bone points at rest, and how long it is. */
  /** One arm holds what they carry while the other pulls them up. */
  private tucks = 0;
  private along: { way: THREE.Vector3; long: number }[] = [];
  weapon?: THREE.Mesh;
  private own?: FirstPerson;
  private signs?: Signs;
  private face: Face;
  private lamp?: THREE.MeshBasicMaterial;
  private swings?: Lamp;
  /** The Junkman on his way into a part or out of it: how far, 0 to 1, and where it lies in the world. */
  fold?: { u: number; out: boolean; at: THREE.Vector3 };
  private folded = false;
  /** How bright that eye is, 0 to 1. */
  private flare = 0;
  private mark?: Mark;
  private size: number;
  /** Turns a shoe that was modelled pointing outward back to its bone. */
  private straight = [1, -1].map(() => new THREE.Quaternion());
  private f: Frame;
  motion: Motion;
  private hair?: Hair;
  /** How far the locks are back in one piece with the head, 0 to 1: at 1 they are out of the skeleton too. */
  private tied = 0;
  private hands = [vec(), vec()];
  /** Where each knee and elbow pointed a frame ago, and points now, seen from hips or chest. */
  private bends = LIMBS.map(() => [vec(NaN), vec(NaN)]);
  private swing = 0;
  /** How far out the body reaches, so hands and what they hold stay outside. */
  private girth?: Girth;
  /** Whether the left hand holds the weapon too, 0 to 1. */
  private both = 0;
  private lastY = NaN;
  /** Metres a second the ground under them rises. */
  private climbs = 0;
  /** From the flat steps of a bridge to its drawn boards, in metres, and how much of that counts: nothing in the air. */
  private lift = 0;
  private lifted = 0;
  private centre = vec();
  private spin = new THREE.Quaternion();
  private loosened = false;
  /** Who carries them. */
  private by = -1;
  private up = 9;
  private started = false;
  private sneak = -1;
  /** Where they hid, and how long ago they began to come out. */
  private den = { x: 0, y: 0, z: 0 };
  private out = CREEP;
  private door = { x: 0, z: 0 };
  private ghost = false;
  /** A borrowed face that slips, 0 to 1 (guise.ts). */
  slip = 0;
  private shell?: THREE.Mesh;
  private bob = vec();
  private bobWas = vec();
  private wasFirst = false;
  private hungFirst = false;
  private handWas = vec();
  /** The thing just picked up, on its way from where it lay into your view. */
  private gun = new GunHold();
  private grab: { thing?: THREE.Object3D; age: number; at: THREE.Vector3; turn: THREE.Quaternion; scale: number } = { age: 9, at: vec(), turn: new THREE.Quaternion(), scale: 1 };

  constructor(private body: Body, private killer: boolean) {
    this.f = finished(body.outfit);
    this.size = killer ? KILLER_SCALE : 1;
    this.straight.forEach((q, s) => q.setFromAxisAngle(UP, (s ? 1 : -1) * (TURNED[body.key] ?? 0)));
    this.motion = new Motion(this.f, body.key, this.size);
    const { hook, strap } = body.outfit;
    // The bone of the hair carries his lamp, if he has one.
    if (LOOSE && !hook) this.hair = new Hair(body.key, this.size);
    this.rest = pivots(this.f);
    if (hook) this.rest[HAIR].set(...hook);
    if (strap) this.rest[PACK].set(...strap);
    this.bones = this.rest.map(() => new THREE.Bone());
    for (let b = ARM; b < FOOT; b++) {
      const s = (b - ARM) % 2;
      const end = b < FORE ? this.rest[b + 2] : b < THIGH ? sideOf(this.f.hand, s) : this.rest[b + 2];
      const way = end.clone().sub(this.rest[b]);
      this.along[b] = { long: way.length(), way: way.normalize() };
    }
    this.inverse = this.rest.map((r) => new THREE.Matrix4().makeTranslation(-r.x, -r.y, -r.z));
    this.mesh = new THREE.SkinnedMesh(body.geometry, body.material);
    this.mesh.customDepthMaterial = SHADE;
    if (killer) this.mesh.renderOrder = LAST;
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    roomFor(this.mesh, 1, 2.6);
    thrifty(this.mesh, 0.35);
    this.root.visible = false;
    this.root.add(this.mesh, ...this.bones);
    this.mesh.bind(new THREE.Skeleton(this.bones, this.inverse), new THREE.Matrix4());
    this.root.scale.setScalar(this.size);
    const e = body.outfit.eyes;
    this.face = new Face(body, body.key === 'junkman' ? (this.lamp = GLOW.clone()) : e.glow ? GLOW : EYE, proportion(body.outfit, [0, e.y, 0], true)[1] - this.f.neck, this.f.neck, killer);
    this.bones[HEAD].add(this.face.eyes);
    if (hook) {
      this.bones[HAIR].add(this.face.eyes);
      this.face.eyes.position.add(this.rest[HEAD]).sub(this.rest[HAIR]);
      this.swings = new Lamp();
    }
    if (!killer) this.motion.acting.mouth = () => this.face.lips();
    if (!killer) this.mark = new Mark(this.root, this.face.eyes, body.material, sideOf(this.f.hand, 0));
    if (body.weapon) {
      this.weapon = new THREE.Mesh(body.weapon, ARMED);
      this.weapon.renderOrder = LAST;
      this.weapon.castShadow = true;
      thrifty(this.weapon);
      this.root.add(this.weapon);
    }
  }

  /** The flowers are put on their head while everybody looks. */
  crown(): void {
    this.wears = true;
    this.falls = 1;
  }
  /** The hands for a dance, before there is one. In small steps, as in signs.ts. */
  *limber(p: Player): Generator<boolean | void> {
    if (!this.body.ready || p.status !== 'up') return;
    this.signs ??= new Signs(this.body.key, this.body.geometry, this.mesh, this.f);
    yield* this.signs.ahead(this.motion.acting.dances(p));
  }
  /** Made ahead of time, some ten milliseconds on a slow computer, so that nothing stops when they come down. */
  sew(): void {
    if (this.body.ready) makeGarland(this.body.geometry, this.f.neck, this.rest[HEAD]);
  }
  private adorn(dt: number): void {
    if (this.wears && !this.flowers && this.body.ready) this.bones[HEAD].add((this.flowers = makeGarland(this.body.geometry, this.f.neck, this.rest[HEAD])));
    const { flowers } = this;
    if (!flowers) return;
    // Your own head is not in your own picture, and ghosts have nothing on.
    flowers.visible = this.wears && !this.dark && !this.first && !this.ghost;
    if (!this.falls) return;
    this.falls = Math.max(0, this.falls - dt / 0.55);
    flowers.position.copy(this.rest[HEAD]).negate();
    flowers.position.y += this.falls * this.falls * 0.95;
  }

  /** Before this person is dropped: their own shapes leave the graphics card. */
  dispose(): void {
    this.face.dispose();
    this.lamp?.dispose();
    this.mark?.dispose();
    this.mesh.skeleton.dispose();
    this.cord?.mesh.geometry.dispose();
    this.cord?.mesh.removeFromParent();
    this.stained?.geometry.dispose();
    (this.stained?.material as THREE.Material | undefined)?.dispose();
  }

  get head(): THREE.Object3D { return this.bones[HEAD]; }
  /** Hangs something on the head, made where the head was sculpted. */
  wear(o: THREE.Object3D): void {
    o.position.copy(this.rest[HEAD]).negate();
    this.bones[HEAD].add(o);
  }
  /** Head and hair out of sight, with the eyes: he has them in a bush. */
  tuck(on: boolean): void {
    for (const b of [HEAD, HAIR]) this.bones[b]?.scale.setScalar(on ? 0.001 : 1);
  }
  get ready(): boolean {
    return this.body.ready;
  }

  get triangles(): number {
    return (this.body.geometry.index?.count ?? 0) / 3;
  }

  /** Measures the body, some 10 ms. True when there was something to do. */
  fit(): boolean {
    if (this.girth || !this.body.ready) return false;
    this.girth = Girth.of(this.body.geometry, this.f, this.body.outfit.eyes.z * (this.body.outfit.build?.head ?? 1));
    this.motion.belly = this.girth.belly;
    this.motion.toe = this.girth.toe;
    this.face.ahead();
    return true;
  }

  /** `most`: the longest step it takes, more for somebody who rested meanwhile. */
  update(p: Player, dt: number, time: number, mood: Mood = CALM, most = 0.05): void {
    this.fit();
    // Speeds are divided by it.
    dt = Math.max(0.0005, Math.min(dt, most));
    const given = p;
    const tree = perchOf(p.hiding);
    if (tree) {
      // Up a tree they are there for everybody to see, as far as the leaves let them.
      this.sneak = -1;
      this.out = CREEP;
      const up = p.poseTime < CLIMBS;
      mood = { ...mood, boards: up ? p.y - tree.y : undefined, bench: up ? undefined : BOUGH };
      p = { ...p, hiding: -1, pose: up ? Pose.climb : Pose.stand, y: up ? p.y : p.y - BOUGH, grounded: !up, lantern: false, emote: 0 };
    }
    if (p.hiding < 0) {
      // Out of a hiding place, still bent low.
      if (this.sneak >= 0) this.out = -0.05;
      this.sneak = -1;
    } else {
      if (this.sneak < 0) {
        this.sneak = this.started ? 0 : SNEAK;
        Object.assign(this.door, { x: this.centre.x, z: this.centre.z });
      }
      this.sneak += dt;
      Object.assign(this.den, { x: p.x, y: p.y, z: p.z });
      this.out = CREEP;
    }
    const slipping = p.hiding >= 0 && this.sneak < SNEAK && !this.first;
    // Friends see them turn round on the way out, all within three pictures: not before that.
    if (this.out < 0) this.out += dt;
    const visible = (p.status !== 'escaped' || p.emote > 0 || p.seat > 0) && (p.hiding < 0 || slipping) && (this.out >= 0 || this.first);
    this.root.visible = visible && this.body.ready;
    if (this.wears || this.flowers) this.adorn(dt);
    if (this.badge || this.pinned) this.pin(dt);
    if (!visible) {
      this.started = false;
      this.own?.hide();
      return;
    }
    if (slipping) {
      // Ducks and slips in from where they stood.
      const k = step(-0.04, SNEAK, this.sneak);
      const { door } = this;
      p = { ...p, x: door.x + (p.x - door.x) * k, z: door.z + (p.z - door.z) * k, pose: Pose.low, grounded: true };
      p.vx = (p.x - this.centre.x) / dt;
      p.vz = (p.z - this.centre.z) / dt;
    }
    if (this.out < CREEP) {
      const was = this.out;
      this.out += dt * (p.limp > 0 ? 3 : 1);
      if (Math.hypot(p.x - this.den.x, p.z - this.den.z) > 3 || this.first) this.out = CREEP;
      else {
        const [a, k] = [step(0, CREEP, was), step(0, CREEP, this.out)];
        const { den } = this;
        p = { ...p, x: den.x + (p.x - den.x) * k, z: den.z + (p.z - den.z) * k, vx: p.vx + ((p.x - den.x) * (k - a)) / dt, vz: p.vz + ((p.z - den.z) * (k - a)) / dt, pose: p.pose === Pose.stand && this.out < CREEP * 0.75 ? Pose.low : p.pose };
      }
    }
    const { labour } = this.motion;
    // With a slow line a guest knows that they carry before the part is seen to go: empty arms do not rise.
    this.bare = p.carry < 0 ? 0 : this.bare + dt;
    if (!this.first && mood.world && p.carry >= 0 && !this.grab.thing && this.bare < 0.5) p = { ...p, carry: -1 };
    if (this.first || !mood.world) labour.forget(); else labour.see(mood.world, p, dt);
    p = this.toWork(this.giveWay(p, mood, dt), dt);
    // A bridge is drawn as one smooth line through the steps of the rules.
    if (p.grounded && !(p.limp > 0)) this.lift = deckAt(p.x, p.z, p.y) - p.y;
    this.lifted = this.started ? clamp(this.lifted + (p.grounded ? dt : -dt) * 8, 0, 1) : 1;
    if (this.lift && this.lifted && !(p.limp > 0)) p = { ...p, y: p.y + this.lift * this.lifted };
    p = this.toStone(p, dt);
    this.runs = p.speed > 1;
    WAY.copy(this.root.position);
    this.place(p, dt);
    if (labour.lifts && labour.part.run) {
      // Snatched up on the run: it comes along as soon as a hand has it, or they would be long gone.
      WAY.subVectors(this.root.position, WAY).multiplyScalar(labour.part.got < 0 ? 0 : step(0, 0.08, labour.part.t - labour.part.got));
      labour.part.at.add(WAY);
      this.grab.at.add(WAY);
    } else if (labour.lifts && this.runs) {
      // One ahead comes along as soon as they reach it: they neither run over it nor leave it up in the air downhill.
      const { at, t } = labour.part;
      WAY.subVectors(this.root.position, WAY).multiplyScalar(Math.max(step(0, 0.02, t - LIFT[0]), 1 - step(0.5, 0.8, Math.hypot(at.x - this.root.position.x, at.z - this.root.position.z))));
      at.add(WAY);
      this.grab.at.add(WAY);
    }
    if (!this.first && mood.world) labour.carry(p, this.root, this.arrived, dt, Motion.ground);
    this.motion.update(p, this.root, mood, dt, time, this.first);
    this.root.position.y += this.motion.leap * this.size;

    const loose = p.limp > 0 || (p.status === 'down' && p.heldBy >= 0);
    this.face.feeling.slip = this.slip;
    this.face.update(p, mood, dt, time, this.motion.lid, this.first, p.status === 'ghost');
    if (this.lamp) {
      const want = p.stun > 0 || p.limp > 0 ? 0 : p.windup > 0 ? 1 : HUNTS.has(this.face.feeling.name) ? 0.75 : 0;
      // Up like a match, down like a coil.
      this.flare += (want - this.flare) * (1 - Math.exp(-(want > this.flare ? 16 : 2.2) * dt));
      this.lamp.color.lerpColors(LOW, HIGH, this.flare);
      this.face.eyes.userData.shine = 0.95 + 0.75 * this.flare;
    }
    this.mark?.update(p, dt, time);
    // Weak machines go without your own shadow.
    this.mesh.castShadow = !this.ghost;
    this.mesh.visible = !(this.first && (this.ghost || PLAIN));
    if (this.shell) this.shell.visible = this.ghost && this.mesh.visible;
    // Through your own eyes only the shadow of your body is there.
    if (!this.ghost) this.mesh.material = this.first ? UNSEEN : this.mark?.skin ?? this.body.material;
    this.grab.age += dt;
    if (p.carry < 0) this.grab.thing = this.grip = undefined;
    if (p.grip < 0 || p.grip >= PERSON) { this.motion.lifts.on = false; this.fetched = 0; }
    this.stain(p.paint ?? 0);
    if (this.first && this.view) {
      this.pose(p, dt, time, loose);
      if (!this.own) this.root.add((this.own = new FirstPerson(this.body.key, this.weapon, this.body)).root);
      this.own.away = this.hookOut;
      if (this.unpacks) this.own.unpacks = true;
      this.unpacks = false;
      this.own.update(p, this.motion, this.root, this.view, dt, time, this.snack);
      this.lampOut = this.own.lit;
      settle(this.root);
      this.handAt.copy(this.own.lantern).applyMatrix4(this.root.matrixWorld);
      this.overhead.copy(this.own.load).applyMatrix4(this.root.matrixWorld);
      this.snackAt.copy(this.own.snack).applyMatrix4(this.root.matrixWorld);
    } else {
      this.own?.hide();
      this.lampOut = p.lantern && !this.killer && p.status === 'up' && (p.carry < 0 || labour.lamp !== 'hand') && p.grip < 0 && !loose;
      this.pose(p, dt, time, loose);
      if (this.fold || this.folded) {
        this.folded = !!this.fold;
        this.root.updateMatrixWorld();
        if (this.fold) folds(this.bones, this.root.worldToLocal(WAY.copy(this.fold.at)), this.fold.u, this.fold.out);
        else for (const b of this.bones) b.scale.setScalar(1);
      }
      settle(this.root);
      this.palm(1, this.handAt).applyMatrix4(this.root.matrixWorld);
      if (labour.lamp !== 'hand') this.handAt.lerp(labour.spot, labour.rests);
      this.pull(mood, p);
      const { grip } = this;
      if (grip && this.girth) {
        // By the hands themselves, not the wrists.
        const wide = grip.at[0] + grip.out[0] * this.girth.fist;
        this.palm(0, this.overhead);
        const own = grip.right;
        const now = own ? this.overhead.x : (this.overhead.x - this.palm(1, WAY).x) / 2;
        const { holds } = this.motion;
        const alone = labour.away > 0 || this.tucks > 0;
        holds.turn = alone || own ? 0 : clamp(holds.turn + (WAY.z - this.overhead.z) * 0.1, -0.1, 0.1) || 0;
        if (alone) this.spread *= 0.8;
        else this.spread = clamp(this.spread + (wide - now) * 0.2, -0.2, 0.2) || 0;
        holds.reach = !!own && !alone;
        if (own) {
          this.overhead.x -= wide;
          const to = WAY.set(own[0], own[1] - grip.at[1] - grip.out[1] * this.girth.fist, own[2] - grip.at[2] - grip.out[2] * this.girth.fist).divideScalar(this.size).add(this.overhead);
          const off = this.astray[1].add(LINE.copy(to).sub(this.palm(1, TO)).multiplyScalar(alone || labour.lifts ? 0 : 0.25)).clampLength(0, 0.25);
          if (off.x + off.y + off.z < 9) holds.right.copy(to).add(off);
          else off.set(0, 0, 0);
        } else this.overhead.lerp(WAY, 0.5);
      } else this.overhead.copy(this.hands[0]).add(this.hands[1]).multiplyScalar(0.5);
      // One hand is at the lantern: the other has the load to itself.
      if (p.carry >= 0 && labour.away > 0) this.overhead.lerp(WAY.set(-this.motion.girth - 0.015, 0, 0).applyQuaternion(CHEST_Q).add(grip ? this.palm(0, TO) : this.hands[0]), Math.min(1, labour.away * 1.6));
      this.tucks = clamp(this.tucks + (p.carry >= 0 && climbing(p) && p.pose !== Pose.climb ? dt / 0.12 : -dt / 0.16), 0, 1);
      if (this.tucks) this.overhead.lerp(WAY.set(-0.05, -0.02, 0).applyQuaternion(CHEST_Q).add(this.hands[1]), this.tucks);
      this.overhead.applyMatrix4(this.root.matrixWorld);
    }
    this.near();
    this.hang(p, dt);
    if (!this.mending && !this.whole() && Number.isFinite(given.x + given.y + given.z + given.vx + given.vz + given.yaw)) {
      // Once more in the same picture, or lamp and camera would catch it.
      this.mending = true;
      this.mend();
      this.update(given, dt, time, mood, most);
      this.mending = false;
      return;
    }
    if (p.status === 'ghost' && !this.ghost) this.haunt();
    if (p.status !== 'ghost' && this.ghost) this.comeBack();
  }

  /**
   * The rules let you help from anywhere near, also from right on top of a friend, and a friend who crawls comes through your legs.
   * So whoever helps is drawn a step beside them. Never into a wall or over an edge, and never in their own eyes.
   */
  private giveWay(p: Player, mood: Mood, dt: number): Player {
    const { give } = this;
    const friend = p.hold > 0 && p.role !== 'killer' && !this.first ? mood.tend : undefined;
    const { labour } = this.motion;
    // Also to a part they pick up. On the run they hold back for it until a hand has it, and catch up after.
    const work: { x: number; z: number; room: number; desk?: Desk } | undefined = labour.now?.room ? labour.now : labour.lifts && (p.speed < 1 || (labour.part.run && labour.part.got < 0)) ? { x: labour.part.at.x, z: labour.part.at.z, room: labour.part.run ? 0.6 : 0.9 } : undefined;
    let [x, z] = [0, 0];
    if (friend) {
      this.given = 0;
      this.tended = friend;
      // The nearest part of them, from the hips to the head.
      const [sin, cos] = [Math.sin(friend.yaw), Math.cos(friend.yaw)];
      const along = clamp((p.x - friend.x) * sin + (p.z - friend.z) * cos, -0.35, 0.45);
      let [dx, dz] = [p.x - friend.x - sin * along, p.z - friend.z - cos * along];
      const near = Math.hypot(dx, dz);
      // Right on top of them: to the side they are on already.
      if (near < 0.12) { const s = dx * cos - dz * sin < 0 ? -1 : 1; [dx, dz] = [cos * s, -sin * s]; } else { dx /= near; dz /= near; }
      const lack = clamp(BESIDE - near, 0, 0.35);
      const at = { x: p.x + dx * lack, y: p.y, z: p.z + dz * lack };
      if (!this.menaced(p, mood, dt) && lack && !pushOut(at, 0.28, 1.2) && Math.abs(floorHeight(at.x, at.z, p.y, 0.3) - p.y) < 0.3) [x, z] = [at.x - p.x, at.z - p.z];
    } else if (work && !this.killer && !this.first) {
      // The rules let you work from two metres off, arms do not. So they are drawn where their hands reach it, if the way there is free.
      const job = work;
      this.tended = undefined;
      this.stays = true;
      const [dx, dz] = [job.x - p.x, job.z - p.z];
      const near = Math.hypot(dx, dz) || 1;
      let go = 0;
      const safe = !this.menaced(p, mood, dt, 14);
      const seat = job.desk && seatAt(job.desk, p, this.f.shoulder[0] * this.size, this.motion.long * this.size);
      if (safe && seat) [x, z] = [seat.x - p.x, seat.z - p.z];
      else if (safe) {
        const want = clamp(near - job.room * clamp(this.motion.long / 0.48, 0.8, 1.1), -0.25, AWAY);
        let y = p.y;
        for (let n = 1; n <= 4; n++) {
          const at = { x: p.x + (dx / near) * want * (n / 4), y, z: p.z + (dz / near) * want * (n / 4) };
          const floor = floorHeight(at.x, at.z, y, 0.3);
          if (Math.abs(floor - y) > 0.3 || pushOut({ ...at, y: floor }, 0.24, 1.2)) break;
          y = floor;
          go = want * (n / 4);
        }
      }
      if (!job.desk) [x, z] = [(dx / near) * go, (dz / near) * go];
    } else if (this.stays && p.speed < 0.5 && p.status === 'up' && !(p.limp > 0) && !this.first && !this.menaced(p, mood, dt, 14)) [x, z] = [give.x, give.z];
    else {
      this.stays = false;
      // They stay there while the friend rises. After that only as long as the rules still have the two in one another.
      this.given += dt;
      const q = this.tended;
      if (q && p.speed < 0.5 && p.status === 'up' && !(p.limp > 0) && !this.first) {
        const [gx, gz] = [p.x + give.x - q.x, p.z + give.z - q.z];
        if (this.menaced(p, mood, dt)) this.tended = undefined;
        else if (this.given < 1.1 || (q.status === 'up' && Math.hypot(p.x - q.x, p.z - q.z) < 0.6 && Math.hypot(gx, gz) < 1.4)) [x, z] = [give.x, give.z];
        else this.tended = undefined;
      } else this.tended = undefined;
    }
    const [dx, dz] = [x - give.x, z - give.z];
    const far = Math.hypot(dx, dz);
    this.arrived = true;
    if (!far && !give.x && !give.z) return p;
    const k = this.first || !this.started || far < 0.002 ? 1 : Math.min(1, ((p.limp > 0 || this.menace > 0 ? 3 : work ? Math.min(labour.now ? 2.2 : 3 + (p.speed > 1 ? p.speed + 4 : 0), 0.3 + (labour.now ? 5 : 9) * far) : Math.min(p.speed > 1 ? 2 : 1, 0.15 + 4 * far)) * dt) / far);
    this.arrived = far * (1 - k) < 0.12;
    give.x += dx * k;
    give.z += dz * k;
    beside.set(p, give);
    // Level with the floor there, also on a hill.
    const y = this.stays && p.grounded ? p.y + clamp(Motion.ground(p.x + give.x, p.z + give.z, p.y) - Motion.ground(p.x, p.z, p.y), -0.9, 0.9) : p.y;
    return { ...p, x: p.x + give.x, y, z: p.z + give.z, vx: p.vx + (dx * k) / dt, vz: p.vz + (dz * k) / dt };
  }
  /** Seconds since the rules gave them something to carry. */
  private bare = 9;
  /** Drawn beside where the rules have them, since they worked there. */
  private stays = false;
  /** They stand where they work. */
  private arrived = true;
  private readonly stone = new Grasp();
  private build?: Build;
  private readonly off = { ahead: 0, down: 0, yaw: 0, held: false };
  /** The rules have a stone wider and higher than it is drawn. So whoever climbs it is drawn where it is, and on top comes back little by little. */
  private toStone(p: Player, dt: number): Player {
    const { off, stone: grasp, size } = this;
    const by = (this.build ??= { side: 0.2 * size, hip: this.f.hip[1] * size, shoulder: this.f.shoulder[1] * size, arm: this.motion.long * size, room: this.killer ? 0.5 : 0.34 });
    const able = p.status === 'up' && !(p.limp > 0) && !perchOf(p.hiding);
    const holds = able && climbing(p) && p.ledge > 0 && grasp.on(p, by, p.y - landHeight(p.x, p.z) - 0.1), on = holds && !this.first;
    if (holds) grasp.rise(1 - (p.ledge - p.y) / (this.killer ? 1.93 : 1.53));
    const near = able && !p.grounded && p.pose === Pose.stand && p.grip < 0 && (p.carry < 0 || !this.killer) && grasp.soon(p, dt, radiusOf(p), by, landHeight), soon = near && !this.first;
    if (this.own) this.own.stone = holds || (near && grasp.then.in < 0.09) ? grasp : undefined;
    this.motion.grasp = on || soon ? grasp : undefined;
    if (!on && !soon && !off.ahead && !off.down) return p;
    if (this.first || !this.started || p.limp > 0) off.ahead = off.down = 0;
    else if (on) {
      off.yaw = p.yaw;
      off.held = true;
      off.ahead += clamp(this.toward(p) - off.ahead, -3 * dt, (p.pose === Pose.hang ? 7 : 3) * dt);
      off.down += clamp(grasp.down - off.down, -3 * dt, (p.pose === Pose.hang ? 7 : 3) * dt);
    } else if (soon) {
      // On the way there already, or they would be beside the stone when the hands close.
      const { at, in: left } = grasp.then, k = dt / (left + dt);
      off.yaw = at!.yaw;
      off.held = false;
      off.ahead += clamp((Math.min(this.toward(at!), 0.35) - off.ahead) * k, -3 * dt, 7 * dt);
      off.down += clamp((Math.min(grasp.down, 0.35) - off.down) * k, -3 * dt, 7 * dt);
    } else {
      // Turned away at the last moment, they are back at once.
      const back = (p.windup > 0 || !off.held ? 4 : 1.6) * dt;
      off.ahead = Math.max(0, off.ahead - back);
      off.down -= clamp(off.down, off.held ? -dt : -back, off.held ? dt : back);
    }
    return { ...p, x: p.x + Math.sin(off.yaw) * off.ahead, y: p.y - off.down, z: p.z + Math.cos(off.yaw) * off.ahead, ledge: on ? p.ledge - grasp.down : p.ledge };
  }
  /** How far ahead of the rules somebody on a stone is drawn. */
  private toward(p: Player): number {
    const { stone, size, killer } = this;
    return stone.ahead(p, p.y - stone.down - p.ledge + this.f.hip[1] * size, killer ? 0.5 : 0.34, step(0.55, 1, 1 - (p.ledge - p.y) / (killer ? 1.93 : 1.53)));
  }
  /** Turned to what their hands are on. */
  private toWork(p: Player, dt: number): Player {
    const { labour } = this.motion;
    const { part } = labour;
    // On the run they turn back as soon as they have it, and never to what they run into.
    const lifts = labour.lifts && (p.speed < 1 || (part.run && labour.lifted <= 0.5));
    const now = labour.now ?? (lifts ? part.at : undefined);
    const at = labour.now?.desk ? faceAt(labour.now.desk, p, this.f.shoulder[0] * this.size) : now;
    let to = at && !this.first ? angleBetween(p.yaw, Math.atan2(at.x - p.x, at.z - p.z)) : 0;
    if (lifts && p.speed > 1) to = clamp(to, -2.6, 2.6);
    // Once done they stay as they stood, until they go.
    if (now || this.first || p.speed > 0.4 || p.limp > 0) this.turned += angleBetween(this.turned, to) * (this.first ? 1 : ease(labour.now ? 9 : lifts ? (p.speed > 1 ? 28 : 20) : 12, dt));
    return Math.abs(this.turned) < 1e-3 ? p : { ...p, yaw: p.yaw + this.turned };
  }
  private turned = 0;
  private runs = false;
  private mending = false;
  /** Every number of the pose is one. A single one that is not would stay for good, and nobody would see this body again. */
  private whole(): boolean {
    let sum = this.raised + this.root.position.x + this.root.position.y + this.root.position.z + this.root.quaternion.w + this.handAt.x + this.handAt.y + this.handAt.z + this.lean.y;
    for (const n of this.motion.pose) sum += n;
    for (const b of this.bones) sum += b.position.x + b.quaternion.w;
    return Number.isFinite(sum);
  }
  /** Begins anew with everything it remembers from picture to picture. */
  private mend(): void {
    const { belly, toe, steps, gun, girth } = this.motion;
    this.motion = Object.assign(new Motion(this.f, this.body.key, this.size), { belly, toe, steps, gun, girth });
    this.gun = new GunHold();
    if (this.own) this.root.remove(this.own.root);
    this.own = undefined;
    this.started = false;
    this.lastY = NaN;
    this.climbs = this.lift = this.lifted = this.raised = this.both = this.bed = this.give.x = this.give.z = 0;
    this.tended = undefined;
    this.grab.age = 9;
    this.weapon?.quaternion.identity();
    this.bones.forEach((b, i) => {
      b.position.copy(this.rest[i]);
      b.quaternion.identity();
      b.scale.setScalar(1);
    });
  }
  /** A killer close by has his weapon up. Then they are drawn where the rules have them, so what looks like a hit is one. */
  private menaced(p: Player, mood: Mood, dt: number, far = 4.5): boolean {
    const k = mood.world?.players.find((q) => q.role === 'killer');
    if (k && k.windup > 0 && Math.hypot(k.x - p.x, k.z - p.z) < far) this.menace = 0.6;
    else this.menace = Math.max(0, this.menace - dt);
    return this.menace > 0;
  }
  private menace = 0;
  private readonly give = { x: 0, z: 0 };
  private given = 9;
  private tended?: Player;

  /** Spares the card what nobody sees of them. */
  private near(): void {
    const cam = this.watched && !this.first ? this.view?.position : undefined;
    // Whoever stands close covers much: drawn first, so the card does not colour what is behind them.
    this.mesh.renderOrder = cam && !this.ghost && cam.distanceTo(this.centre) < 8 ? -3 : this.killer ? LAST : 0;
    this.face.turned(cam && !this.ghost ? cam : undefined, this.bones[HEAD].matrixWorld.elements);
  }

  /** A fist lands on this body, going that way in the world. Only drawn. */
  takes(x: number, z: number): void {
    const [s, c] = [Math.sin(this.root.rotation.y), Math.cos(this.root.rotation.y)];
    this.motion.takes(x * c - z * s, x * s + z * c);
  }
  /** Your own fist lands. */
  lands(): void { this.own?.lands(); }

  /** Something small comes into your hand, or leaves it for a mouth, through your own eyes. */
  pass(...how: Parameters<FirstPerson['pass']>): void { this.own?.pass(...how); }

  /**
   * A crate, keg, log or ball they hold, wherever the rules have it: the hands go to it. A small one is drawn nearer than it is,
   * or nobody could reach it. It slides there and, let go, back.
   */
  heave(thing: THREE.Object3D, kind: LooseKind): void {
    const { lifts, belly } = this.motion;
    if (!this.fetched) for (const v of this.astray) v.set(0, 0, 0);
    this.fetched = this.first ? 0 : Math.min(1, this.fetched + 0.08);
    lifts.on = !this.first;
    if (this.first) return;
    const { at, out, deep, up = 0 } = LIFTS[kind];
    LOCAL.copy(thing.position).sub(this.root.position).applyQuaternion(TMP_Q.copy(this.root.quaternion).invert());
    const flat = Math.hypot(LOCAL.x, LOCAL.z) || 1;
    const near = Math.min(flat, deep + Math.max(0.34, belly + 0.12) * this.size);
    const by = (near - flat) * this.fetched;
    thing.position.add(WAY.set(LOCAL.x / flat, 0, LOCAL.z / flat).multiplyScalar(by).applyQuaternion(this.root.quaternion));
    thing.position.y += up * this.fetched;
    LOCAL.y += up * this.fetched;
    LOCAL.z += (LOCAL.z / flat) * by;
    const fist = this.girth?.fist ?? 0.08;
    for (const s of [0, 1]) {
      const to = lifts.to[s].set((s ? -1 : 1) * (at[0] / this.size + out[0] * fist), (LOCAL.y + at[1]) / this.size + out[1] * fist, (LOCAL.z + at[2]) / this.size + out[2] * fist);
      // What the hand missed it by goes on top the next time.
      const off = this.astray[s].add(WAY.copy(to).sub(this.palm(s, TO)).multiplyScalar(0.25)).clampLength(0, 0.25);
      if (off.x + off.y + off.z < 9) to.add(off);
      else off.set(0, 0, 0);
    }
  }
  private readonly astray = [vec(), vec()];
  private fetched = 0;
  /** How the thing in the arms is held, and how much wider the arms have to go for the hands to be at its sides. */
  private grip?: Grip & { right?: [number, number, number] };
  private spread = 0;

  /** On its way from where it lay into the hands: round the body, never through it. */
  private bring(thing: THREE.Object3D, got: number, kind: ItemKind): void {
    const { at } = this.grab, { x, z } = this.root.position, to = thing.position;
    const [a, b] = [Math.atan2(at.x - x, at.z - z), Math.atan2(to.x - x, to.z - z)];
    const [far, near] = [Math.hypot(at.x - x, at.z - z), Math.hypot(to.x - x, to.z - z)];
    const [turn, long] = [a + angleBetween(a, b) * got, far + (near - far) * got];
    to.set(x + Math.sin(turn) * long, at.y + (to.y - at.y) * got, z + Math.cos(turn) * long);
    // On the run hands and eyes follow it round.
    const { part } = this.motion.labour;
    if (!part.run) return;
    this.between(thing, kind);
    // It goes when the first hand has it, or is as near as it gets on the run, or when a slow line showed it too late.
    const off = Math.min(...[0, 1].map((s) => { const palm = this.palm(s, WAY).applyMatrix4(this.root.matrixWorld); return Math.hypot(palm.x - part.at.x, palm.z - part.at.z); })) - part.wide * this.size - (this.girth?.fist ?? 0.05);
    if (part.got < 0 && part.t > 0 && (off < 0.05 || part.late > 0 || (part.t > 0.08 && off > part.off))) part.got = part.t;
    part.off = off;
  }
  /** The point between the two places where the hands take it. */
  private between(thing: THREE.Object3D, kind: ItemKind): void {
    const { at } = this.motion.labour.part, { middle } = sizeOf(thing);
    at.copy(middle).applyQuaternion(thing.quaternion).add(thing.position);
    at.y = thing.position.y + (GRIPS[kind]?.at[1] ?? middle.y * 0.7);
  }
  /** Puts what this person carries into their hands, or low in their own view. */
  hold(thing: THREE.Object3D, yaw: number, kind: ItemKind): void {
    // The body may still stand turned to where the part lay.
    if (!this.first) yaw += this.turned;
    // The totem turns in the arms by itself (stare.ts).
    const turned: number = thing.userData.turned ?? 0;
    inFront(thing, this.first, NEAR_LIGHT);
    const { middle, long, wide } = sizeOf(thing);
    this.motion.gun = kind === 'musket';
    if (!this.first && this.grab.thing !== thing) {
      const near = thing.position.distanceTo(this.root.position) < 4.5; // With a slow line they are well past it.
      Object.assign(this.grab, { thing, age: near ? 0 : 9, scale: 1 });
      this.grab.at.copy(thing.position);
      this.grab.turn.copy(thing.quaternion);
      const { part } = this.motion.labour;
      this.between(thing, kind);
      part.wide = clamp(wide / 2, 0.12, 0.3) / this.size;
      part.t = near ? 0 : 9;
      // What lies behind them or far off takes a little longer: they turn and step to it first.
      const [px, pz] = [part.at.x - this.root.position.x, part.at.z - this.root.position.z];
      part.got = -1;
      part.off = 9;
      part.run = this.runs && Math.abs(angleBetween(yaw, Math.atan2(px, pz))) > 0.7;
      part.late = this.runs ? (part.run ? 0.2 * step(2.2, 3.4, Math.hypot(px, pz)) : 0) : 0.16 * step(0.5, 2.4, Math.abs(angleBetween(yaw, Math.atan2(px, pz)))) + 0.12 * step(1, 2, Math.hypot(px, pz));
    }
    const grip = GRIPS[kind];
    if (this.grip !== grip) { this.grip = grip; this.spread = this.motion.holds.turn = 0; this.motion.holds.reach = false; this.astray[1].set(0, 0, 0); }
    this.motion.girth = grip ? grip.at[0] + grip.out[0] * (this.girth?.fist ?? 0) + this.spread : clamp(wide / 2, 0.12, 0.27);
    this.motion.holds.low = grip?.low ?? 0;
    this.motion.holds.ahead = (grip?.ahead ?? 0) + (grip ? Math.max(0, this.motion.belly - 0.2) : 0);
    if (this.first && this.own) {
      const { grab } = this;
      if (grab.thing !== thing) {
        Object.assign(grab, { thing, age: thing.position.distanceTo(this.root.position) < 4 ? 0 : 9, scale: thing.scale.x });
        grab.at.copy(thing.position);
        grab.turn.copy(thing.quaternion);
      }
      // Every time: it may have been picked up while the camera was behind.
      this.own.take(kind);
      const k = step(0, 0.34, grab.age);
      thing.scale.setScalar(this.own.loadLong / long);
      thing.quaternion.copy(this.root.quaternion).multiply(this.own.loadTurn);
      if (turned) thing.quaternion.premultiply(TMP_Q.setFromAxisAngle(UP, turned));
      if (k < 1) {
        // Up from where it lay, in one pull.
        thing.scale.setScalar(grab.scale + (thing.scale.x - grab.scale) * k);
        thing.quaternion.slerpQuaternions(grab.turn, TMP_Q.copy(thing.quaternion), k);
        thing.position.copy(this.overhead).sub(WAY.copy(middle).multiply(thing.scale).applyQuaternion(thing.quaternion)).lerp(grab.at, 1 - k);
        return;
      }
    } else if (this.motion.gun) {
      this.gun.place(thing, this.root, this.hands, this.motion.busy, this.grab.age === 0 || this.grab.age > 9);
      const got = this.motion.labour.lifts ? this.motion.labour.lifted : step(0.1, 0.3, this.grab.age);
      if (got < 1) {
        this.bring(thing, got, kind);
        thing.quaternion.slerpQuaternions(this.grab.turn, TMP_Q.copy(thing.quaternion), got);
      }
      return;
    } else {
      thing.scale.setScalar(1);
      thing.quaternion.setFromAxisAngle(UP, yaw + turned);
    }
    if (grip && this.girth && !this.first) {
      const { at, out } = grip;
      const [up, ahead] = [at[1] + out[1] * this.girth.fist, at[2] + out[2] * this.girth.fist];
      // Under one arm it is the middle that counts.
      WAY.set(Math.sin(yaw) * ahead, up, Math.cos(yaw) * ahead);
      if (this.tucks) WAY.lerp(TO.copy(middle).applyQuaternion(thing.quaternion), this.tucks);
      thing.position.copy(this.overhead).sub(WAY);
    } else {
      thing.position.copy(this.overhead).sub(WAY.copy(middle).multiply(thing.scale).applyQuaternion(thing.quaternion));
      if (!this.first) thing.position.add(WAY.set(Math.sin(yaw) * 0.05, 0, Math.cos(yaw) * 0.05));
    }
    // Not into the ground while they are still bent over it.
    if (!this.first && this.motion.labour.lifts) thing.position.y = Math.max(thing.position.y, Math.min(this.grab.at.y, this.root.position.y));
    // It lies where it lay until the hands are there.
    const got = this.first ? 1 : this.motion.labour.loose < 1 ? step(0, 0.2, this.grab.age) : this.motion.labour.lifts ? this.motion.labour.lifted : step(0.15, 0.32, this.grab.age);
    if (got < 1) {
      this.bring(thing, got, kind);
      thing.quaternion.slerpQuaternions(this.grab.turn, TMP_Q.copy(thing.quaternion), got);
    }
  }

  /** How much larger than usual a fist is: what it holds grows with it, or it would be lost in there. */
  get bigFist(): number { return this.first ? 1 : clamp((this.girth?.fist ?? 0) / 0.075, 1, 1.45); }
  /** The middle of the fist that holds what came out of the pocket, in the world. */
  toyAt(p: Player, out: THREE.Vector3): THREE.Vector3 {
    return (this.first && this.own ? out.copy(this.own.toy) : this.palm(toySide(p), out)).applyMatrix4(this.root.matrixWorld);
  }

  /** Hangs something small at the left hip, clear of the lantern. */
  belt(thing: THREE.Object3D, scale: number, across?: number): void {
    // Behind the hip, where neither the hand nor the forearm swings, and outside the coat. What is long goes `across` the back, leaning so much.
    const { f, girth } = this;
    const { middle, side = WAY.set(0.2, 0.2, 0.2) } = sizeOf(thing);
    const bag = girth?.bag;
    // Made lying down: it hangs on its end.
    const lies = across === undefined && Math.max(side.x, side.z) > side.y * 1.6;
    const [half, thick] = [((lies ? Math.max(side.x, side.z) : side.y) * scale) / 2, ((lies ? side.y : side.z) * scale) / 2];
    let on = HIPS;
    if (across === undefined) {
      const turn = bag ? 2.3 : 2.78;
      const [x, z] = [Math.sin(turn), Math.cos(turn)];
      const y = f.waist - 0.03 - half * 0.35;
      const far = (girth?.out(y - half, y + half, x, z) ?? 0.16) + thick + 0.02;
      LOCAL.set(x * far, y, z * far);
      TMP_Q.setFromEuler(BELT.set(0.08, turn, -0.08, 'YXZ'));
    } else {
      on = bag ? PACK : CHEST;
      const y = f.waist + (f.neck - f.waist) * 0.4;
      LOCAL.set(0, y, -(bag?.back ?? (girth?.out(y - 0.12, y + 0.12, 0, -1) ?? 0.14)) - Math.min(thick, 0.05));
      TMP_Q.setFromEuler(BELT.set(0, Math.PI, across, 'YXZ'));
    }
    if (lies) TMP_Q.multiply(side.x > side.z ? ON_END : UPRIGHT);
    const bone = this.bones[on];
    thing.position.copy(LOCAL.sub(this.rest[on])).applyMatrix4(bone.matrixWorld);
    thing.quaternion.copy(this.root.quaternion).multiply(bone.quaternion).multiply(TMP_Q);
    thing.scale.setScalar(scale * this.size);
    thing.position.sub(WAY.copy(middle).multiply(thing.scale).applyQuaternion(thing.quaternion));
  }

  /** Clamped between the left cheek and the shoulder, its front to the head: for what one speaks into with both hands full. */
  cheek(thing: THREE.Object3D, scale: number): void {
    const head = this.bones[HEAD];
    const { side = WAY.set(0.2, 0.2, 0.1) } = sizeOf(thing);
    const r = this.girth?.skull ?? 0.2;
    thing.position.set(r * 0.8 + (side.z * scale) / 2, -0.1, r * 0.5).applyMatrix4(head.matrixWorld);
    thing.quaternion.copy(this.root.quaternion).multiply(head.quaternion).multiply(TMP_Q.setFromEuler(BELT.set(-0.25, -Math.PI / 2 - 0.35, 0, 'YXZ')));
    thing.scale.setScalar(scale * this.size);
  }

  /** The same body, from now on measured from somewhere else: the boat it leapt into (finale.ts). */
  moved(p: Player): void {
    this.centre.set(p.x, p.y + 0.8 * this.size, p.z);
    this.lastY = p.y;
    this.climbs = 0;
    this.motion.moved(p);
  }

  /** The swing of this killer hit something. */
  jar(): void {
    this.own?.jar();
  }

  /** Where the whole body is, and which way up. */
  /** Up and down stairs a body follows a line over the steps, not every step of its own. */
  private overSteps(p: Player, dt: number): number {
    const speed = Math.hypot(p.vx, p.vz);
    if (speed > 0.5 && Math.abs(p.y - this.stood) > 0.02 + 0.8 * speed * dt) this.stairs = 1;
    else this.stairs = Math.max(0, this.stairs - dt / 0.6);
    this.stood = p.y;
    this.motion.stairs = step(0, 0.5, this.stairs) * step(0.5, 1.5, speed);
    if (this.stairs === 0 || speed < 0.5) return p.y;
    const [x, z, r] = [p.vx / speed, p.vz / speed, radiusOf(p)];
    let [sum, all] = [0, 0];
    for (const way of [-1, 1]) {
      let y = p.y;
      for (let i = 0; i < 5; i++) {
        const at = floorHeight(p.x + x * way * i * 0.11, p.z + z * way * i * 0.11, y, r);
        if (y - at < 0.45) y = at;
        const much = i ? 5 - i : 2.5;
        sum += y * much;
        all += much;
      }
    }
    return p.y + (sum / all - p.y) * this.motion.stairs;
  }
  private stairs = 0;
  private stood = NaN;

  private place(p: Player, dt: number): void {
    const { size } = this;
    const loose = p.limp > 0 || (p.status === 'down' && p.heldBy >= 0);
    // Stairs and small steps are smoothed, falls are not.
    if (!Number.isFinite(this.lastY) || Math.abs(p.y - this.lastY) > 0.9 || !this.started) { this.lastY = p.y; this.climbs = 0; }
    if (p.grounded && !loose) {
      // Follows a slope without falling behind it, or feet sink into every hill.
      const high = this.overSteps(p, dt);
      const n = Math.max(1, Math.round(dt / 0.008));
      for (let i = 0; i < n; i++) {
        const h = dt / n;
        const gap = high - this.lastY;
        this.climbs = clamp(this.climbs + gap * 256 * h, -5, 5);
        this.lastY += (this.climbs + gap * 32) * h;
      }
    } else {
      this.lastY = p.y;
      this.climbs = 0;
      this.stood = NaN;
    }
    const middle = 0.8 * size;
    CENTRE.set(p.x, loose ? p.y + (this.killer ? 0.54 : 0.36) : this.lastY + middle, p.z);
    if (loose) SPIN.set(p.q[0], p.q[1], p.q[2], p.q[3]);
    else SPIN.setFromAxisAngle(UP, (this.motion.heading = this.facing(p, dt)));
    // Lifted or put down, a body that lies is somewhere else and the other way round at once. It gets there like one that falls.
    const by = loose ? p.heldBy : -1;
    const turned = this.started && (loose !== this.loosened || by !== this.by);
    const was = this.loosened;
    this.loosened = loose;
    this.by = by;
    if (!this.started || this.centre.distanceTo(CENTRE) > 5) {
      this.started = true;
      this.centre.copy(CENTRE);
      this.spin.copy(SPIN);
      this.up = 9;
      this.lay = NaN;
      this.motion.restart(p, this.root);
      this.hair?.still();
      this.bob.set(NaN, 0, 0);
      // Limbs do not come from where they were.
      for (const v of [...this.hands, ...this.bends.flat()]) v.x = NaN;
    }
    if (loose) {
      this.spin.slerp(SPIN, turned ? 1 : ease(40, dt));
      CENTRE.y += this.bedded(p, dt);
      this.centre.y += (CENTRE.y - this.centre.y) * ease(p.heldBy >= 0 ? 14 : 34, dt);
      this.up = 0;
    } else {
      // From lying to standing is one pose turning into the next (motion.ts). The root itself is upright at once.
      this.up += dt;
      this.spin.copy(SPIN);
      this.centre.y = CENTRE.y;
    }
    this.centre.x = CENTRE.x;
    this.centre.z = CENTRE.z;
    if (turned) {
      WAS_AT.copy(this.root.position);
      WAS_TURN.copy(this.root.quaternion);
    }
    this.root.quaternion.copy(this.spin);
    this.root.position.set(0, -middle, 0).applyQuaternion(this.spin).add(this.centre);
    if (turned) this.motion.rebase(WAS_AT, WAS_TURN, this.root, this.hands, by >= 0 || (loose && was));
  }

  /** How much higher a body must lie, so that neither head nor shoulder is in the ground. */
  private bedded(p: Player, dt: number): number {
    if (this.up > 0) this.bed = 0;
    if (p.heldBy >= 0) return (this.bed = 0);
    const ground = Motion.ground(p.x, p.z, p.y);
    let deep = -1;
    for (const b of [HEAD, ARM, ARM + 1]) deep = Math.max(deep, ground + 0.12 * this.size - WAY.copy(this.bones[b].position).multiplyScalar(this.size).applyQuaternion(this.root.quaternion).add(this.root.position).y);
    return (this.bed = clamp(this.bed + deep * ease(20, dt), 0, 0.6));
  }
  private bed = 0;

  /** Onto the wave, once the body has moved. */
  ride(p: Player, time: number): void {
    layOnWave(this.root, this.bones[HEAD].position, -p.y, this.motion.heading, this.motion.flat, this.size, time);
  }

  /** Which way the body is turned: the way they look, but for a moment after a fall the way they lie. */
  private facing(p: Player, dt: number): number {
    if (this.up === 0) {
      WAY.set(0, 1, 0).applyQuaternion(this.spin);
      this.motion.supine = LINE.set(0, 0, 1).applyQuaternion(this.spin).y > 0.35;
      // From the back they sit up and look at their feet. From the belly, and whoever stays down, they look where the head is.
      const way = this.motion.supine && p.status !== 'down' ? -1 : 1;
      this.lay = Math.hypot(WAY.x, WAY.z) > 0.3 ? Math.atan2(WAY.x * way, WAY.z * way) : NaN;
    }
    const now = this.up + dt;
    if (now > LAY || Number.isNaN(this.lay)) return p.yaw;
    return this.lay + angleBetween(this.lay, p.yaw) * step(0.3, LAY, now);
  }
  /** Which way they lay. */
  private lay = NaN;

  /** From the row of numbers to bones. */
  private pose(p: Player, dt: number, time: number, loose: boolean): void {
    const { f, rest, motion: m } = this;
    // Your own view starts afresh.
    this.swing = this.first || this.wasFirst ? 99 : SWING * dt;
    for (const [was, now] of this.bends) was.copy(now);
    const w = m.pose;
    // Only a hint of squash, or cloth and limbs come apart.
    const tall = clamp(m.tall, 0.97, 1.03);
    const wide = 1 / Math.sqrt(tall);
    turnOf(HIP_Q, w[C.hp], w[C.hw], w[C.hr]);
    HIP_AT.set(w[C.hx], w[C.hy], w[C.hz]);
    // Over a few frames, or a foot that lets go throws the whole body up.
    const room = loose ? 0 : this.room(w);
    this.raised = loose ? 0 : this.raised + clamp(room - this.raised, -2 * dt, 2 * dt);
    HIP_AT.y += this.raised;
    this.set(HIPS, HIP_AT, HIP_Q);
    CHEST_Q.copy(HIP_Q).multiply(turnOf(TMP_Q, w[C.cp], w[C.cw], w[C.cr]));
    CHEST_AT.set(0, 0.12 * tall, 0).applyQuaternion(HIP_Q).add(HIP_AT);
    this.set(CHEST, CHEST_AT, CHEST_Q);
    this.bones[CHEST].scale.set(wide, tall, wide);
    this.bones[HIPS].scale.set(wide, tall, wide);
    this.bones[SKIRT].scale.copy(this.bones[HIPS].scale);
    this.bones[PACK].scale.copy(this.bones[CHEST].scale);
    NECK_AT.set(0, (f.neck - f.waist - 0.06) * tall, 0).applyQuaternion(CHEST_Q).add(CHEST_AT);
    // A body lying any way up turns its head with itself.
    // In a face that slips it hangs to one side, as no friend holds it.
    turnOf(HEAD_Q, w[C.np], w[C.nw], w[C.nr] + 0.42 * this.slip);
    this.set(HEAD, NECK_AT, HEAD_Q);
    this.loose(SKIRT, HIP_AT, HIP_Q, HIPS, m.cloth);
    this.set(HAIR, this.at(TO, rest[HAIR], HEAD, HEAD_Q, NECK_AT), HEAD_Q);
    if (this.swings && !this.first) this.swings.update(WAY.copy(TO).multiplyScalar(this.size).applyQuaternion(this.root.quaternion).add(this.root.position), this.root.quaternion, HEAD_Q, dt, this.bones[HAIR].quaternion);
    // Their owner sees none of it, nor does anybody far off.
    if (this.hair && this.sway(dt)) {
      const seen = !this.first && !(this.watched && this.view && this.view.position.distanceTo(this.centre) > SWAYS);
      this.hair.update(this.root, this.bones, dt, time, p.pose === Pose.swim, seen);
      if (this.flowers?.visible) this.press(1 - this.falls);
      if (this.tied) this.tie(this.tied);
    }
    this.loose(PACK, CHEST_AT, CHEST_Q, CHEST, m.pack);
    this.shove();

    const flat = clamp((w[C.hp] - 0.5) / 0.6, 0, 1);
    for (const s of [0, 1]) {
      const k = s ? -1 : 1;
      // Legs.
      this.at(FROM, rest[THIGH + s], HIPS, HIP_Q, HIP_AT);
      const a = s ? C.gx : C.fx;
      TO.set(w[a], w[a + 1], w[a + 2]);
      const toes = w[s ? C.gw : C.fw];
      // A knee always bends to the front of its own leg, so it never flips when the foot swings up behind.
      LINE.copy(TO).sub(FROM).normalize();
      POLE.set(k * (this.size > 1 ? 0.03 : 0.12) + Math.sin(toes) * (this.size > 1 ? 0.9 : 0.6), LINE.z, -LINE.y);
      if (flat > 0) POLE.lerp(WAY.set(k * 0.35, 0, 1).applyQuaternion(HIP_Q), flat);
      if (loose) POLE.set(k * 0.3, 0, 1);
      this.bend(THIGH + s, SHIN + s, FROM, TO, POLE, HIP_Q);
      this.set(FOOT + s, TIP, turnOf(FOOT_Q, w[s ? C.gp : C.fp], toes, m.tilt(s)).multiply(this.straight[s]));
    }
    // How low they may go, seen from the root.
    let low: number | undefined;
    if (m.lying && p.heldBy < 0) {
      SKY.copy(UP).applyQuaternion(BACK_Q.copy(this.root.quaternion).invert());
      low = (Motion.ground(p.x, p.z, p.y) - this.root.position.y) / this.size;
    }
    // Arms, the right one first: the left may have to follow what it holds.
    for (const s of [1, 0]) {
      const k = s ? -1 : 1;
      const h = s ? C.rx : C.lx;
      this.at(TO, WAY.set(w[h], w[h + 1], w[h + 2]), CHEST, CHEST_Q, CHEST_AT);
      const hand = this.hands[s];
      if (this.wasFirst || !Number.isFinite(hand.x)) hand.copy(TO);
      else hand.lerp(TO, loose ? 1 : ease(m.swingTime(p) < 0.3 || m.punch < 0.3 ? 110 : 42, dt));
      this.shoulder(s, hand);
      if (s && this.lampOut && !loose && m.labour.lamp === 'hand' && !m.labour.picks) {
        // A lantern is heavy: its arm hangs with a soft bend, also where it is longer than most.
        const long = LAMP_ARM * (this.along[ARM].long + this.along[FORE].long);
        const [flat, drop] = [Math.hypot(hand.x - SHOULDER.x, hand.z - SHOULDER.z), SHOULDER.y - hand.y];
        if (flat < long) hand.y -= Math.max(0, Math.sqrt(long * long - flat * flat) - drop) * step(0, 0.12, drop);
      }
      this.clear(hand, 0.05, k, true);
      if (!s) this.grasp(hand, dt);
      POLE.set(k * w[s ? C.er : C.el], -0.38, -0.72).applyQuaternion(CHEST_Q);
      this.bend(ARM + s, FORE + s, SHOULDER, hand, POLE, CHEST_Q);
      // An arm that is raised so high that its elbow would come through the hat goes up less.
      for (let i = 0; i < 3; i++) {
        const over = this.girth?.over(LOCAL.copy(JOINT).sub(NECK_AT).applyQuaternion(BACK_Q.copy(HEAD_Q).invert()).add(rest[HEAD])) ?? 0;
        if (over <= 0) break;
        hand.add(WAY.set(0, -over * 1.4, 0).applyQuaternion(HEAD_Q));
        POLE.set(k * w[s ? C.er : C.el], -0.38, -0.72).applyQuaternion(CHEST_Q);
        this.bend(ARM + s, FORE + s, SHOULDER, hand, POLE, CHEST_Q);
      }
      // On the way back to the handle the body gives way little by little.
      const holds = s ? 0 : step(0.2, 0.95, this.both);
      if (holds < 1) {
        KEPT.copy(hand);
        this.freeElbow(s, hand);
        if (holds > 0) this.bend(ARM + s, FORE + s, SHOULDER, hand.lerp(KEPT, holds), POLE, CHEST_Q);
      }
      if (low !== undefined) {
        // Not through the ground they lie on: the hand comes up, the elbow turns out.
        const deep = low + 0.05 + ((this.girth?.fist ?? 0.05) - 0.05) * m.settled - hand.dot(SKY);
        const sunk = low + 0.05 - JOINT.dot(SKY);
        if (deep > 0) hand.addScaledVector(SKY, deep);
        if (deep > 0 || sunk > 0) {
          POLE.set(k * w[s ? C.er : C.el], -0.38, -0.72).applyQuaternion(CHEST_Q).addScaledVector(SKY, 14 * Math.max(0, sunk) + 2 * Math.max(0, deep));
          this.bend(ARM + s, FORE + s, SHOULDER, hand, POLE, CHEST_Q);
        }
      }
      // The fist closes on what they work at, wherever it has turned to by now.
      const { at, k: much } = m.labour.aim[s];
      if (much > 0 && this.girth && !loose && !this.first) {
        const goal = LAMP.copy(at).sub(this.palm(s, WAY)).multiplyScalar(much).add(WAY);
        for (let i = 0; i < 4; i++) {
          hand.copy(TIP).add(goal).sub(this.palm(s, WAY));
          // Round with a crank the elbow is out and down, or it would flip where the arm points inwards and up.
          (m.labour.now?.desk ? POLE.set(k, -0.9, 0.1) : POLE.set(k * w[s ? C.er : C.el], -0.38, -0.72)).applyQuaternion(CHEST_Q);
          this.bend(ARM + s, FORE + s, SHOULDER, hand, POLE, CHEST_Q);
        }
      }
      hand.copy(TIP);
      if (s && this.weapon) this.wield(this.weapon, p);
    }
    for (const [i, [a, b]] of BETWEEN.entries()) {
      const half = this.bones[HALF + i];
      half.position.copy(this.bones[b].position);
      half.quaternion.slerpQuaternions(this.bones[a].quaternion, this.bones[b].quaternion, 0.5);
    }
    // An emote may want another hand than the one they were made with.
    const says = m.acting.signs;
    // A ghost keeps its own hand: what hides its far side has that one, and another would leave a hole.
    if (this.signs || says[0] || says[1]) (this.signs ??= new Signs(this.body.key, this.body.geometry, this.mesh, f)).update(says, !this.first && !this.ghost, this.bones, this.hands, CHEST_Q);
    this.wasFirst = this.first;
  }

  /** The weapon lies in the right fist. */
  private wield(held: THREE.Mesh, p: Player): void {
    const w = this.motion.pose;
    held.visible = p.carry < 0 && p.grip < 0;
    held.quaternion.copy(CHEST_Q).multiply(turnOf(TMP_Q, w[C.wp], w[C.ww], w[C.wr]));
    this.palm(1, held.position);
  }

  private stained?: THREE.SkinnedMesh;
  /** Pale paint on both hands, for everybody to see: their own skin a second time, only the hands of it. */
  private stain(left: number): void {
    if (left > 0 && !this.stained && this.girth) {
      const { geometry: g, skeleton } = this.mesh;
      const [at, bone, much, index] = [g.getAttribute('position'), g.getAttribute('skinIndex'), g.getAttribute('skinWeight'), g.index];
      const hands = [0, 1].map((s) => ({ elbow: new THREE.Vector3().setFromMatrixPosition(skeleton.boneInverses[FORE + s].clone().invert()), way: new THREE.Vector3(...this.girth!.fists[s]) }));
      const v = new THREE.Vector3();
      const on = (i: number) => {
        for (let k = 0; k < 4; k++) {
          const s = bone.getComponent(i, k) - FORE;
          if ((s === 0 || s === 1) && much.getComponent(i, k) > 0.6) return v.fromBufferAttribute(at, i).sub(hands[s].elbow).dot(hands[s].way) / hands[s].way.lengthSq() > 0.78;
        }
        return false;
      };
      const list: number[] = [];
      const n = index ? index.count : at.count;
      for (let i = 0; i < n; i += 3) {
        const tri = [0, 1, 2].map((k) => (index ? index.getX(i + k) : i + k));
        if (tri.every(on)) list.push(...tri);
      }
      const own = new THREE.BufferGeometry();
      for (const name of ['position', 'normal', 'skinIndex', 'skinWeight']) own.setAttribute(name, g.getAttribute(name));
      own.setIndex(list);
      this.stained = new THREE.SkinnedMesh(own, new THREE.MeshStandardMaterial({ color: '#d9e2c4', roughness: 0.7, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }));
      this.stained.bind(skeleton, this.mesh.bindMatrix);
      this.stained.frustumCulled = false;
      this.stained.receiveShadow = true;
      this.mesh.parent!.add(this.stained);
    }
    if (!this.stained) return;
    this.stained.visible = left > 0 && !this.first && !this.ghost && this.mesh.visible;
    // It wears off towards the end.
    (this.stained.material as THREE.MeshStandardMaterial).opacity = 0.85 * Math.min(1, left / 12);
  }

  /** The middle of a closed hand. */
  private palm(s: number, out: THREE.Vector3): THREE.Vector3 {
    const fore = this.bones[FORE + s];
    return this.girth ? out.fromArray(this.girth.fists[s]).applyQuaternion(fore.quaternion).add(fore.position) : out.copy(this.hands[s]);
  }

  /** Both hands in the world, as they are drawn. Through your own eyes, where they would come up. */
  fists(out: THREE.Vector3[]): THREE.Vector3[] {
    if (this.first && this.view) {
      out.forEach((v, s) => v.set(s ? 0.3 : -0.3, -0.34, -0.75).applyMatrix4(this.view!.matrixWorld));
      return out;
    }
    out.forEach((v, s) => this.palm(s, v).applyMatrix4(this.root.matrixWorld));
    return out;
  }

  /** Where you let go of your hook, in the world. */
  get letGo(): THREE.Vector3 | undefined { return this.own && this.root.localToWorld(this.own.let.clone()); }
  /** You reach into a hiding place. */
  rake(): void { this.own?.rake(); }

  /** Where a trap comes from that you set yourself: below your own view. */
  fromBelow(thing: THREE.Object3D): void {
    if (!this.own) return;
    thing.position.copy(this.own.under).applyMatrix4(this.root.matrixWorld);
    thing.quaternion.copy(this.root.quaternion);
  }

  /** The other hand closes round the handle, where it can reach it. */
  private grasp(hand: THREE.Vector3, dt: number): void {
    const held = this.weapon;
    // It lets go at once, and comes back to the handle without a jump.
    this.both += Math.min(((held?.visible && this.motion.twoHanded ? 1 : 0) - this.both) * ease(12, dt), dt * 4);
    if (!held || !this.girth || this.both < 0.01) return;
    // The handle runs along z, the head of the weapon at the far end.
    WAY.set(0, 0, 1).applyQuaternion(held.quaternion);
    const most = (this.along[ARM].long + this.along[FORE].long) * 0.985;
    // Always behind the first hand: a hand that comes from elsewhere does not change sides on its way.
    let at = clamp(LINE.copy(hand).sub(held.position).dot(WAY), -0.46, 0);
    const side = -1;
    // A place too far off is given up for one nearer the first hand: where the handle leaves the arm's reach.
    LINE.copy(held.position).sub(SHOULDER);
    const [mid, reach] = [-LINE.dot(WAY), (most - 0.05) ** 2 - LINE.lengthSq()];
    at = side * Math.max(0.13, Math.min(Math.abs(at), side * mid + Math.sqrt(Math.max(0, mid * mid + reach))));
    TO.copy(held.position).addScaledVector(WAY, at);
    // The wrist is a little before the middle of the fist.
    hand.lerp(TO.addScaledVector(LINE.copy(TO).sub(SHOULDER).normalize(), this.along[FORE].long - Math.hypot(...this.girth!.fists[0])), step(0, 1, this.both));
  }

  /** A raised arm takes its shoulder along, up and in, as collar bones do. */
  private shoulder(s: number, hand: THREE.Vector3): void {
    this.at(SHOULDER, this.rest[ARM + s], CHEST, CHEST_Q, CHEST_AT);
    LOCAL.copy(hand).sub(SHOULDER).applyQuaternion(BACK_Q.copy(CHEST_Q).invert()).normalize();
    const up = step(-0.1, 1, LOCAL.y);
    const long = this.along[ARM].long;
    WAY.set((s ? 1 : -1) * 0.1 * up, 0.2 * up, 0.06 * clamp(LOCAL.z, 0, 1)).multiplyScalar(long).applyQuaternion(CHEST_Q);
    SHOULDER.add(WAY);
  }

  /** Moves a point out of the trunk, the head and the legs. Hands also go round the brim of a hat. */
  private clear(point: THREE.Vector3, room: number, k: number, hand = false): void {
    const { girth } = this;
    if (!girth) return;
    for (const [bone, q, at] of [[CHEST, CHEST_Q, CHEST_AT], [HIPS, HIP_Q, HIP_AT], [HEAD, HEAD_Q, NECK_AT]] as const) {
      LOCAL.copy(point).sub(at).applyQuaternion(BACK_Q.copy(q).invert()).add(this.rest[bone]);
      if (!(bone === HEAD ? girth.head(LOCAL, room, hand) : girth.trunk(LOCAL, room, bone === HIPS, k))) continue;
      point.copy(LOCAL.sub(this.rest[bone]).applyQuaternion(q).add(at));
    }
  }

  /** Elbow and forearm stay outside the body too: the hand gives way a little, or the elbow turns out. */
  private freeElbow(s: number, hand: THREE.Vector3): void {
    if (!this.girth) return;
    const k = s ? -1 : 1;
    for (let i = 0; i < 3; i++) {
      LAMP.copy(JOINT).lerp(TIP, 0.45);
      const [x, y, z] = [LAMP.x, LAMP.y, LAMP.z];
      this.clear(LAMP, 0.035, k);
      LAMP.x -= x; LAMP.y -= y; LAMP.z -= z;
      const deep = LAMP.length();
      if (deep < 0.004) return;
      hand.addScaledVector(LAMP, 1.1);
      this.clear(hand, 0.05, k, true);
      // From where it points now, the further the deeper it is: a touch does not throw it to the other side.
      POLE.copy(LAMP).multiplyScalar(1 / deep).add(WAY.set(k * 0.6, -0.3, -0.3).applyQuaternion(CHEST_Q)).multiplyScalar(Math.min(1, deep / 0.05));
      POLE.add(WAY.copy(this.bends[2 + s][1]).applyQuaternion(CHEST_Q));
      this.bend(ARM + s, FORE + s, SHOULDER, hand, POLE, CHEST_Q);
    }
  }

  /** Where a point of the resting body is now. */
  private at(out: THREE.Vector3, rest: THREE.Vector3, bone: number, q: THREE.Quaternion, at: THREE.Vector3): THREE.Vector3 {
    return out.copy(rest).sub(this.rest[bone]).multiply(this.bones[bone].scale).applyQuaternion(q).add(at);
  }

  private raised = 0;
  /** How much higher the hips must be, or a leg that stands is folded so tightly that the knee comes through the clothes. */
  private room(w: ArrayLike<number>): number {
    const low = Math.min(w[C.fx + 1], w[C.gx + 1]);
    // Whoever crawls drags the toes, with the ankles well above the ground.
    const ground = this.motion.crawls ? Math.min(low, 0.12) : low;
    let up = 0;
    for (const s of [0, 1]) {
      const a = s ? C.gx : C.fx;
      this.at(FROM, this.rest[THIGH + s], HIPS, HIP_Q, HIP_AT);
      const most = FOLD * (this.along[THIGH + s].long + this.along[SHIN + s].long);
      const flat = Math.hypot(w[a] - FROM.x, w[a + 2] - FROM.z);
      const stands = step(0.22, 0.04, w[a + 1] - low);
      if (flat < most) up = Math.max(up, (Math.sqrt(most * most - flat * flat) + w[a + 1] - FROM.y) * stands);
      // Nor may the knee of a leg that is left behind go through the ground. In swimming the legs lie far behind.
      const back = FROM.z - w[a + 2];
      if (back < 0.05 || stands <= 0) continue;
      const [upper, lower] = [this.along[THIGH + s].long, this.along[SHIN + s].long];
      const under = (more: number): boolean => {
        const hip = FROM.y + more;
        const drop = hip - w[a + 1];
        const long = Math.min(Math.hypot(back, drop), (upper + lower) * 0.998);
        const along = (upper * upper - lower * lower + long * long) / (2 * long);
        return hip - (along * drop + Math.sqrt(Math.max(0, upper * upper - along * along)) * back) / long < ground + KNEE;
      };
      let more = 0;
      if (under(0)) for (let half = 0.15; half > 0.001; half /= 2) if (under(more + half)) more += half;
      up = Math.max(up, more * stands * step(0.05, 0.15, back) * step(0.8, 0.6, back / (upper + lower)));
    }
    return up;
  }

  private loose(bone: number, _at: THREE.Vector3, q: THREE.Quaternion, on: number, [pitch, roll]: Motion['cloth']): void {
    const b = this.bones[bone];
    this.at(b.position, this.rest[bone], on, q, this.bones[on].position);
    b.quaternion.copy(q).multiply(turnOf(TMP_Q, pitch.x, 0, roll.x));
  }

  /** A head that leans back pushes the bag on the back away, about its lower edge, so that the bed on it is never in the head. */
  private shove(): void {
    const load = this.girth?.load;
    if (!load || this.killer) return;
    const [b, rest] = [this.bones[PACK], this.rest[PACK]];
    // The middle of the head, seen from the chest.
    const back = BACK_Q.copy(CHEST_Q).invert();
    TO.set(0, load.head - this.f.neck, 0).applyQuaternion(HEAD_Q).add(NECK_AT).sub(CHEST_AT).applyQuaternion(back).add(this.rest[CHEST]);
    const [y, z, half] = load.top;
    const [fy, fz] = load.foot;
    const near = Math.min(half, Math.abs(TO.x));
    const free = Math.sqrt(Math.max(0, load.free ** 2 - (Math.abs(TO.x) - near) ** 2));
    let turn = 0;
    // A quarter of the bag stays with the chest (weights.ts).
    for (let step = 0.4; step > 0.01; step /= 2) {
      const [c, s] = [Math.cos(turn + step), Math.sin(turn + step)];
      const [h, d] = [y - fy, z - fz];
      const [ny, nz] = [0.25 * y + 0.75 * (fy + h * c + d * s), 0.25 * z + 0.75 * (fz - h * s + d * c)];
      if (Math.hypot(ny - TO.y, nz - TO.z) < free) turn += step;
    }
    if (!turn) return;
    // Nor does it bounce towards the head.
    turn += clamp(this.motion.pack[0].x, 0, turn);
    b.quaternion.multiply(TMP_Q.setFromAxisAngle(WAY.set(1, 0, 0), -turn));
    this.at(b.position, WAY.set(0, fy, fz), CHEST, CHEST_Q, CHEST_AT);
    b.position.add(TO.copy(rest).sub(WAY.set(0, fy, fz)).applyQuaternion(b.quaternion));
  }

  private set(bone: number, at: THREE.Vector3, turn: THREE.Quaternion): void {
    this.bones[bone].position.copy(at);
    this.bones[bone].quaternion.copy(turn);
  }

  /** Bends an elbow or knee so the end comes as near its target as the limb allows: it never gets longer. TIP is where it really is. */
  private bend(upper: number, lower: number, from: THREE.Vector3, to: THREE.Vector3, pole: THREE.Vector3, base: THREE.Quaternion): void {
    const [a, b] = [this.along[upper].long, this.along[lower].long];
    LINE.copy(to).sub(from);
    const shut = SHUT[upper < THIGH ? 0 : 1];
    const far = clamp(LINE.length(), Math.sqrt(a * a + b * b - 2 * a * b * Math.cos(shut)), (a + b) * 0.998);
    LINE.normalize();
    const along = (a * a - b * b + far * far) / (2 * far);
    const off = Math.sqrt(Math.max(0, a * a - along * along));
    pole.addScaledVector(LINE, -pole.dot(LINE)).normalize();
    // The joint swings round to its new side and never flips there.
    const [was, now] = this.bends[LIMBS.indexOf(upper)];
    if (Number.isFinite(was.x)) {
      AXIS.copy(was).applyQuaternion(base);
      AXIS.addScaledVector(LINE, -AXIS.dot(LINE));
      if (AXIS.lengthSq() > 0.01) {
        AXIS.normalize();
        const turn = Math.atan2(OVER.crossVectors(AXIS, pole).dot(LINE), AXIS.dot(pole));
        const most = this.swing / Math.max(off, 0.02);
        if (Math.abs(turn) > most) pole.copy(AXIS.applyAxisAngle(LINE, Math.sign(turn) * most));
      }
    }
    now.copy(pole).applyQuaternion(BACK_Q.copy(base).invert());
    JOINT.copy(from).addScaledVector(LINE, along).addScaledVector(pole, off);
    TIP.copy(from).addScaledVector(LINE, far);
    this.aim(upper, from, JOINT, base);
    this.aim(lower, JOINT, TIP, this.bones[upper].quaternion);
  }

  /** Turns a bone the shortest way from how it hangs on the one before it, so skin is never wrung. */
  private aim(bone: number, from: THREE.Vector3, to: THREE.Vector3, base: THREE.Quaternion): void {
    const b = this.bones[bone];
    b.position.copy(from);
    WAY.copy(to).sub(from).normalize().applyQuaternion(BACK_Q.copy(base).invert());
    b.quaternion.copy(base).multiply(TMP_Q.setFromUnitVectors(this.along[bone].way, WAY));
  }

  private cord?: Cord;
  /** The motor is started with a cord. It is there while somebody has it in the hands. */
  private pull(mood: Mood, p: Player): void {
    const { labour } = this.motion;
    const { cord, now } = labour;
    if (!this.cord && cord <= 0) return;
    const { parent } = this.mesh.parent!;
    if (!this.cord) parent?.add((this.cord = new Cord(CORD)).mesh);
    if (!this.cord) return;
    this.cord.mesh.visible = cord > 0 && !!now && !!mood.world && p.hold > 0;
    if (!this.cord.mesh.visible) return;
    LINE.copy(this.hands[0]).add(this.hands[1]).multiplyScalar(0.5).applyMatrix4(this.root.matrixWorld);
    this.cord.draw(now!, LINE.lerp(WAY.set(now!.x, now!.y, now!.z), 1 - cord), clamp(Math.abs(this.motion.pose[C.cw]) * 4, 0, 1));
  }

  /** The lantern is a weight on a short string. */
  private hang(p: Player, dt: number): void {
    const { bob, bobWas, handAt } = this;
    const long = 0.24;
    if (!Number.isFinite(bob.x) || bob.distanceTo(handAt) > 2 || this.first !== this.hungFirst) {
      bob.copy(handAt).addScaledVector(DOWN, long);
      bobWas.copy(bob);
      this.hungFirst = this.first;
      this.handWas.copy(handAt);
    }
    const n = Math.max(1, Math.round(dt / 0.008));
    const h = dt / n;
    // A stiff handle calms it down, however fast the hand itself goes.
    const keep = Math.exp(-(this.first ? 7 : 2.6) * h);
    const go = LINE.copy(handAt).sub(this.handWas).divideScalar(n);
    for (let i = 0; i < n; i++) {
      const hand = this.handWas.add(go);
      WAY.copy(bob).sub(bobWas).sub(go).multiplyScalar(keep).add(go);
      bobWas.copy(bob);
      bob.add(WAY);
      bob.y -= 9.8 * h * h;
      WAY.copy(bob).sub(hand).normalize();
      const most = this.first ? 0.2 : 0.85;
      if (-WAY.y < Math.cos(most)) {
        const side = Math.hypot(WAY.x, WAY.z) || 1;
        WAY.set((WAY.x / side) * Math.sin(most), -Math.cos(most), (WAY.z / side) * Math.sin(most));
      }
      bob.copy(hand).addScaledVector(WAY, long);
    }
    this.lean.copy(bob).sub(handAt);
    this.lampTurn.setFromUnitVectors(DOWN, WAY.copy(bob).sub(handAt).normalize()).multiply(TMP_Q.setFromAxisAngle(UP, p.yaw));
    const { rests } = this.motion.labour;
    if (rests > 0 && !this.first) {
      // On the ground it stands, it does not swing.
      this.lampTurn.slerp(TMP_Q, rests);
      this.lean.multiplyScalar(1 - rests);
    }
  }

  /** A body as a ghost, never seen, to get its shader ready. */
  spirit(): THREE.Mesh {
    const mesh = this.mesh.clone();
    mesh.material = GHOST;
    mesh.visible = mesh.castShadow = false;
    return mesh;
  }

  private haunt(): void {
    this.ghost = true;
    this.mesh.material = GHOST;
    this.mesh.castShadow = false;
    if (!this.shell) {
      this.shell = this.mesh.clone(false);
      // The same material and the same choice of triangles as the ghost itself, or it would have holes.
      Object.assign(this.shell, { material: SHELL, receiveShadow: false, renderOrder: -1, onBeforeRender: this.mesh.onBeforeRender, onAfterRender: this.mesh.onAfterRender });
      this.mesh.parent!.add(this.shell);
    }
  }

  private comeBack(): void {
    this.ghost = false;
    this.mesh.material = this.body.material;
  }
}
