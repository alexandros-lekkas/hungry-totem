/** People: puts a body on its bones and holds what they hold. How they move is in motion.ts. */
import * as THREE from 'three';
import type { ItemKind, Player } from '../sim/game';
import { Pose } from '../sim/move';
import { clamp, floorAt } from '../sim/island';
import { ARM, BONES, CHEST, FOOT, FORE, HEAD, HIPS, KILLER_SCALE, SHIN, THIGH } from './mould';
import { HELD, type Body } from './bodies';
import { Face } from './faces';
import { FirstPerson, inFront, sizeOf, type Snack } from './firstperson';
import { C, Motion, step, type Mood } from './motion';
import { proportion, type Frame, type Outfit } from './outfits';
import type { V } from './sculpt';
import { Signs } from './signs';
import { PLAIN, rimmed } from './surface';
import { roomFor, thrifty } from './thrift';

export { heard, moodOf, type Mood } from './motion';
export { inFront } from './firstperson';
export { bodiesReady, lookKey, makeBody, sculptAhead, type Body } from './bodies';

/** Side 0 is the left hand (+x), side 1 the right. */
const sideOf = (v: V, side: number): THREE.Vector3 => new THREE.Vector3(side ? -v[0] : v[0], v[1], v[2]);

function pivots(f: Frame): THREE.Vector3[] {
  const list = [new THREE.Vector3(0, f.waist - 0.06, 0), new THREE.Vector3(0, f.waist + 0.06, 0), new THREE.Vector3(0, f.neck, 0)];
  for (const joint of [f.shoulder, f.elbow, f.hip, f.knee, f.ankle]) for (const s of [0, 1]) list.push(sideOf(joint, s));
  list.push(new THREE.Vector3(0, f.waist, 0), new THREE.Vector3(0, f.neck + 0.16, 0), new THREE.Vector3(0, f.neck - 0.12, -0.12));
  return list;
}

/** The joints of the finished figure. */
function finished(o: Outfit): Frame {
  const at = (v: V) => proportion(o, v, false);
  const { frame: f } = o;
  return {
    hip: at(f.hip), knee: at(f.knee), ankle: at(f.ankle), shoulder: at(f.shoulder), elbow: at(f.elbow), hand: at(f.hand),
    waist: at([0, f.waist, 0])[1], neck: at([0, f.neck, 0])[1],
  };
}

/** The upper bone of each limb. */
const LIMBS = [THIGH, THIGH + 1, ARM, ARM + 1];
/** How fast a knee or elbow may go out, in or round, in metres a second for somebody of normal size. */
const SWING = 3;

/** Extra bones for what hangs loose: cloth below the waist, hair with hats and beards, and packs. */
const [SKIRT, HAIR, PACK] = [BONES, BONES + 1, BONES + 2];

/** Hands part of the skin over to the loose bones. Once for each look. */
function loosen(body: Body, f: Frame, killer: boolean): void {
  const g = body.geometry;
  if (g.userData.loose) return;
  g.userData.loose = true;
  const [pos, index, weight] = [g.getAttribute('position'), g.getAttribute('skinIndex'), g.getAttribute('skinWeight')];
  const hairy = body.key === 'hermit';
  for (let i = 0; i < pos.count; i++) {
    const [x, y, z] = [pos.getX(i), pos.getY(i), pos.getZ(i)];
    let least = 0;
    let most = 0;
    for (let k = 1; k < 4; k++) {
      if (weight.getComponent(i, k) < weight.getComponent(i, least)) least = k;
      if (weight.getComponent(i, k) > weight.getComponent(i, most)) most = k;
    }
    const bone = index.getComponent(i, most);
    let to = -1;
    let share = 0;
    if (bone === HEAD) {
      to = HAIR;
      share = 0.75 * step(0.23, 0.4, Math.hypot(x, y - f.neck - 0.2, z));
      if (hairy && z > 0.05) share = Math.max(share, 0.85 * step(f.neck + 0.08, f.neck - 0.35, y));
      if (hairy && z < 0) share = Math.max(share, 0.6 * step(f.neck + 0.2, f.neck - 0.1, y));
    } else if (bone === CHEST && !killer) {
      to = PACK;
      share = 0.9 * step(-0.165, -0.215, z);
    } else if (bone === HIPS || (bone >= THIGH && bone < FOOT)) {
      const leg = Math.hypot(Math.abs(x) - f.hip[0], z);
      to = SKIRT;
      share = 0.75 * step(0.14, 0.21, leg) * step(f.waist, f.waist - 0.22, y) * step(0.12, 0.18, y);
    }
    if (share < 0.02) continue;
    const had = weight.getComponent(i, most);
    const lost = weight.getComponent(i, least);
    weight.setComponent(i, most, had * (1 - share) + lost);
    weight.setComponent(i, least, had * share);
    index.setComponent(i, least, to);
  }
  index.needsUpdate = weight.needsUpdate = true;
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
const [HIP_AT, CHEST_AT, NECK_AT, FROM, TO, POLE, LINE, JOINT, TIP, WAY, CENTRE, OVER] = Array.from({ length: 12 }, () => vec());
const CALM: Mood = { scared: 0 };

Motion.ground = (x, z, y) => {
  const at = floorAt(x, z, y - 0.1, 0.12).y;
  return Math.abs(at - y) < 0.5 ? at : y;
};

const EYE = new THREE.MeshStandardMaterial({ color: '#d6d4d0', emissive: '#ffffff', emissiveIntensity: 0.1, roughness: 0.6 });
const GLOW = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.3, 1.2, 1.0), fog: false });
const GHOST = rimmed(new THREE.MeshStandardMaterial({ color: '#bfe0ff', emissive: '#6fa8e8', emissiveIntensity: 0.5, transparent: true, opacity: 0.38, depthWrite: false }), 1.5);
/** Your own body in your own view: it only throws a shadow. */
const UNSEEN = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, fog: false });

/** Seconds it takes to slip into a hiding place. */
const SNEAK = 0.26;

export class Person {
  readonly root = new THREE.Group();
  /** Where the lantern hangs from, in the world, and how it hangs: it swings with its own weight. */
  readonly handAt = vec();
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
  /** Counts the feet that land. */
  get steps(): number { return this.motion.steps; }
  /** Where they are in their steps: one foot lands at 0, the other at 0.5. */
  get cycle(): number { return this.motion.cycle; }
  /** How far the lantern swings out from under the hand, in metres. */
  readonly lean = vec();

  private mesh: THREE.SkinnedMesh;
  private bones: THREE.Bone[];
  private rest: THREE.Vector3[];
  /** For arms and legs: which way each bone points at rest, and how long it is. */
  private along: { way: THREE.Vector3; long: number }[] = [];
  private weapon?: THREE.Mesh;
  private own?: FirstPerson;
  private signs?: Signs;
  private face: Face;
  private size: number;
  private f: Frame;
  private motion: Motion;
  private hands = [vec(), vec()];
  /** Where each knee and elbow points, seen from hips or chest, and how far out it is. */
  private bends = [0, 1, 2, 3].map(() => ({ way: vec(NaN), off: 0 }));
  private lastY = NaN;
  /** Metres a second the ground under them rises. */
  private climbs = 0;
  private centre = vec();
  private spin = new THREE.Quaternion();
  private fell = new THREE.Quaternion();
  private fellY = 0;
  private up = 9;
  private started = false;
  private sneak = -1;
  private ghost = false;
  private bob = vec();
  private bobWas = vec();
  private wasFirst = false;
  private hungFirst = false;
  private handWas = vec();
  /** The thing just picked up, on its way from where it lay into your view. */
  private grab: { thing?: THREE.Object3D; age: number; at: THREE.Vector3; turn: THREE.Quaternion; scale: number } = { age: 9, at: vec(), turn: new THREE.Quaternion(), scale: 1 };

  constructor(private body: Body, private killer: boolean) {
    this.f = finished(body.outfit);
    this.size = killer ? KILLER_SCALE : 1;
    this.motion = new Motion(this.f, body.key, this.size);
    this.rest = pivots(this.f);
    this.bones = this.rest.map(() => new THREE.Bone());
    for (let b = ARM; b < FOOT; b++) {
      const s = (b - ARM) % 2;
      const end = b < FORE ? this.rest[b + 2] : b < THIGH ? sideOf(this.f.hand, s) : this.rest[b + 2];
      const way = end.clone().sub(this.rest[b]);
      this.along[b] = { long: way.length(), way: way.normalize() };
    }
    const inverse = this.rest.map((r) => new THREE.Matrix4().makeTranslation(-r.x, -r.y, -r.z));
    this.mesh = new THREE.SkinnedMesh(body.geometry, body.material);
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    roomFor(this.mesh, 1, 2.6);
    thrifty(this.mesh, 0.35);
    this.root.visible = false;
    this.root.add(this.mesh, ...this.bones);
    this.mesh.bind(new THREE.Skeleton(this.bones, inverse), new THREE.Matrix4());
    this.root.scale.setScalar(this.size);
    const e = body.outfit.eyes;
    this.face = new Face(body, e.glow ? GLOW : EYE, proportion(body.outfit, [0, e.y, 0], true)[1] - this.f.neck, this.f.neck, killer);
    this.bones[HEAD].add(this.face.eyes);
    if (body.weapon) {
      this.weapon = new THREE.Mesh(body.weapon, HELD);
      this.weapon.castShadow = true;
      thrifty(this.weapon);
      this.root.add(this.weapon);
    }
  }

  /** Before this person is dropped: their own shapes leave the graphics card. */
  dispose(): void {
    this.face.dispose();
    this.mesh.skeleton.dispose();
  }

  get ready(): boolean {
    return this.body.ready;
  }

  get triangles(): number {
    return (this.body.geometry.index?.count ?? 0) / 3;
  }

  update(p: Player, dt: number, time: number, mood: Mood = CALM): void {
    if (this.body.ready) loosen(this.body, this.f, this.killer);
    dt = Math.min(dt, 0.05);
    if (p.hiding < 0) {
      // Out of a hiding place, still bent low.
      if (this.sneak >= 0) this.motion.restart(p, this.root);
      this.sneak = -1;
    } else {
      if (this.sneak < 0) this.sneak = this.started ? 0 : SNEAK;
      this.sneak += dt;
    }
    const slipping = p.hiding >= 0 && this.sneak < SNEAK && !this.first;
    const visible = p.status !== 'escaped' && (p.hiding < 0 || slipping);
    this.root.visible = visible && this.body.ready;
    if (!visible) {
      this.started = false;
      this.own?.hide();
      return;
    }
    if (slipping) {
      // Ducks and slips in from where they stood.
      const k = ease(16, dt);
      p = { ...p, x: this.centre.x + (p.x - this.centre.x) * k, z: this.centre.z + (p.z - this.centre.z) * k, pose: Pose.low, grounded: true };
      p.vx = (p.x - this.centre.x) / dt;
      p.vz = (p.z - this.centre.z) / dt;
    }
    this.place(p, dt);
    this.motion.update(p, this.root, mood, dt, time, this.first);

    const loose = p.limp > 0;
    this.face.update(p, mood, dt, time, this.motion.lid, this.first, p.status === 'ghost');
    // Weak machines go without your own shadow.
    this.mesh.castShadow = !this.ghost;
    this.mesh.visible = !(this.first && (this.ghost || PLAIN));
    // Through your own eyes only the shadow of your body is there.
    if (!this.ghost) this.mesh.material = this.first ? UNSEEN : this.body.material;
    this.grab.age += dt;
    if (p.carry < 0) this.grab.thing = undefined;
    if (this.first && this.view) {
      this.pose(p, dt, loose);
      if (!this.own) this.root.add((this.own = new FirstPerson(this.body.key, this.weapon, this.body)).root);
      this.own.update(p, this.motion, this.root, this.view, dt, time, this.snack);
      this.lampOut = this.own.lit;
      this.root.updateMatrixWorld(true);
      this.handAt.copy(this.own.lantern).applyMatrix4(this.root.matrixWorld);
      this.overhead.copy(this.own.load).applyMatrix4(this.root.matrixWorld);
      this.snackAt.copy(this.own.snack).applyMatrix4(this.root.matrixWorld);
    } else {
      this.own?.hide();
      this.lampOut = p.lantern && !this.killer && p.status === 'up' && p.carry < 0 && p.grip < 0 && !loose;
      this.pose(p, dt, loose);
      this.root.updateMatrixWorld(true);
      this.handAt.copy(this.hands[1]).applyMatrix4(this.root.matrixWorld);
      this.overhead.copy(this.hands[0]).add(this.hands[1]).multiplyScalar(0.5).applyMatrix4(this.root.matrixWorld);
    }
    this.hang(p, dt);
    if (p.status === 'ghost' && !this.ghost) this.haunt();
    if (p.status !== 'ghost' && this.ghost) this.comeBack();
  }

  /** Puts what this person carries into their hands, or low in their own view. */
  hold(thing: THREE.Object3D, yaw: number, kind: ItemKind): void {
    inFront(thing, this.first);
    const { middle, long, wide } = sizeOf(thing);
    if (!this.first && this.grab.thing !== thing) {
      const near = thing.position.distanceTo(this.root.position) < 3;
      Object.assign(this.grab, { thing, age: near ? 0 : 9, scale: 1 });
      this.grab.at.copy(thing.position);
      this.grab.turn.copy(thing.quaternion);
    }
    this.motion.girth = clamp(wide / 2, 0.12, 0.27);
    if (this.first && this.own) {
      const { grab } = this;
      if (grab.thing !== thing) {
        Object.assign(grab, { thing, age: thing.position.distanceTo(this.root.position) < 4 ? 0 : 9, scale: thing.scale.x });
        grab.at.copy(thing.position);
        grab.turn.copy(thing.quaternion);
        this.own.take(kind);
      }
      const k = step(0, 0.34, grab.age);
      thing.scale.setScalar(this.own.loadLong / long);
      thing.quaternion.copy(this.root.quaternion).multiply(this.own.loadTurn);
      if (k < 1) {
        // Up from where it lay, in one pull.
        thing.scale.setScalar(grab.scale + (thing.scale.x - grab.scale) * k);
        thing.quaternion.slerpQuaternions(grab.turn, TMP_Q.copy(thing.quaternion), k);
        thing.position.copy(this.overhead).sub(WAY.copy(middle).multiply(thing.scale).applyQuaternion(thing.quaternion)).lerp(grab.at, 1 - k);
        return;
      }
    } else {
      thing.scale.setScalar(1);
      thing.quaternion.setFromAxisAngle(UP, yaw);
    }
    thing.position.copy(this.overhead).sub(WAY.copy(middle).multiply(thing.scale).applyQuaternion(thing.quaternion));
    if (!this.first) thing.position.add(WAY.set(Math.sin(yaw) * 0.05, 0, Math.cos(yaw) * 0.05));
    // It lies where it lay until the hands are there.
    const got = this.first ? 1 : step(0.15, 0.32, this.grab.age);
    if (got < 1) {
      thing.position.lerp(this.grab.at, 1 - got);
      thing.quaternion.slerpQuaternions(this.grab.turn, TMP_Q.copy(thing.quaternion), got);
    }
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
  private place(p: Player, dt: number): void {
    const { size } = this;
    const loose = p.limp > 0 || (p.status === 'down' && p.heldBy >= 0);
    // Stairs and small steps are smoothed, falls are not.
    if (!Number.isFinite(this.lastY) || Math.abs(p.y - this.lastY) > 0.9 || !this.started) { this.lastY = p.y; this.climbs = 0; }
    if (p.grounded && !loose) {
      // Follows a slope without falling behind it, or feet sink into every hill.
      const n = Math.max(1, Math.round(dt / 0.008));
      for (let i = 0; i < n; i++) {
        const h = dt / n;
        const gap = p.y - this.lastY;
        this.climbs = clamp(this.climbs + gap * 256 * h, -5, 5);
        this.lastY += (this.climbs + gap * 32) * h;
      }
    } else {
      this.lastY = p.y;
      this.climbs = 0;
    }
    const middle = 0.8 * size;
    CENTRE.set(p.x, loose ? p.y + (this.killer ? 0.54 : 0.36) : this.lastY + middle, p.z);
    if (loose) SPIN.set(p.q[0], p.q[1], p.q[2], p.q[3]);
    else SPIN.setFromAxisAngle(UP, p.yaw);
    if (!this.started || this.centre.distanceTo(CENTRE) > 5) {
      this.started = true;
      this.centre.copy(CENTRE);
      this.spin.copy(SPIN);
      this.up = 9;
      this.motion.restart(p, this.root);
      this.bob.set(NaN, 0, 0);
    }
    if (loose) {
      this.spin.slerp(SPIN, ease(this.up > 0 ? 24 : 40, dt));
      this.centre.y += (CENTRE.y - this.centre.y) * ease(34, dt);
      this.fell.copy(this.spin);
      this.fellY = this.centre.y;
      this.up = 0;
    } else {
      // Getting up takes a moment: from however the body lay to standing on its feet.
      this.up += dt;
      // First they sit up, then the feet come under them.
      const slow = this.killer ? 1.7 : 1.3;
      const k = this.up < 0.62 * slow ? step(0.1 * slow, 0.6 * slow, this.up) : 1;
      if (k < 1) {
        this.spin.slerpQuaternions(this.fell, SPIN, k);
        this.centre.y = this.fellY + (CENTRE.y - this.fellY) * k;
      } else {
        this.spin.copy(SPIN);
        this.centre.y = CENTRE.y;
      }
    }
    this.centre.x = CENTRE.x;
    this.centre.z = CENTRE.z;
    this.root.quaternion.copy(this.spin);
    this.root.position.set(0, -middle, 0).applyQuaternion(this.spin).add(this.centre);
  }

  /** From the row of numbers to bones. */
  private pose(p: Player, dt: number, loose: boolean): void {
    const { f, rest, motion: m } = this;
    const w = m.pose;
    const tall = m.tall;
    const wide = 1 / Math.sqrt(tall);
    turnOf(HIP_Q, w[C.hp], w[C.hw], w[C.hr]);
    HIP_AT.set(w[C.hx], w[C.hy], w[C.hz]);
    this.set(HIPS, HIP_AT, HIP_Q);
    CHEST_Q.copy(HIP_Q).multiply(turnOf(TMP_Q, w[C.cp], w[C.cw], w[C.cr]));
    CHEST_AT.set(0, 0.12 * tall, 0).applyQuaternion(HIP_Q).add(HIP_AT);
    this.set(CHEST, CHEST_AT, CHEST_Q);
    this.bones[CHEST].scale.set(wide, tall, wide);
    this.bones[HIPS].scale.set(wide, tall, wide);
    NECK_AT.set(0, (f.neck - f.waist - 0.06) * tall, 0).applyQuaternion(CHEST_Q).add(CHEST_AT);
    // A body lying any way up turns its head with itself.
    turnOf(HEAD_Q, w[C.np], w[C.nw], w[C.nr]);
    this.set(HEAD, NECK_AT, HEAD_Q);
    this.loose(SKIRT, HIP_AT, HIP_Q, HIPS, m.cloth);
    this.loose(HAIR, NECK_AT, HEAD_Q, HEAD, m.hair);
    this.loose(PACK, CHEST_AT, CHEST_Q, CHEST, m.pack);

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
      POLE.set(k * 0.12 + Math.sin(toes) * 0.6, LINE.z, -LINE.y);
      if (flat > 0) POLE.lerp(WAY.set(k * 0.35, 0, 1).applyQuaternion(HIP_Q), flat);
      if (loose) POLE.set(k * 0.3, 0, 1);
      this.bend(THIGH + s, SHIN + s, FROM, TO, POLE, 1.13, HIP_Q, dt);
      this.set(FOOT + s, TIP, turnOf(FOOT_Q, w[s ? C.gp : C.fp], toes, 0));
      // Arms.
      this.at(FROM, rest[ARM + s], CHEST, CHEST_Q, CHEST_AT);
      const h = s ? C.rx : C.lx;
      this.at(TO, WAY.set(w[h], w[h + 1], w[h + 2]), CHEST, CHEST_Q, CHEST_AT);
      const hand = this.hands[s];
      if (this.wasFirst || !Number.isFinite(hand.x)) hand.copy(TO);
      else hand.lerp(TO, loose ? 1 : ease(m.swingTime(p) < 0.3 || m.punch < 0.3 ? 110 : 42, dt));
      POLE.set(k * w[s ? C.er : C.el], -0.38, -0.72).applyQuaternion(CHEST_Q);
      this.bend(ARM + s, FORE + s, FROM, hand, POLE, w[h + 1] > f.neck + 0.3 ? 1.25 : 1.12, CHEST_Q, dt);
      hand.copy(TIP);
    }
    // An emote may want another hand than the one they were made with.
    const says = m.acting.signs;
    if (this.signs || says[0] || says[1]) (this.signs ??= new Signs(this.body.key, this.body.geometry, this.mesh, f)).update(says, !this.first, this.bones, this.hands, CHEST_Q);
    this.wasFirst = this.first;

    const held = this.weapon;
    if (!held) return;
    held.visible = p.carry < 0 && p.grip < 0;
    held.quaternion.copy(CHEST_Q).multiply(turnOf(TMP_Q, w[C.wp], w[C.ww], w[C.wr]));
    // The middle of the fist is a little past the wrist.
    held.position.copy(this.hands[1]).addScaledVector(WAY.copy(this.hands[1]).sub(this.bones[FORE + 1].position).normalize(), 0.055);
  }

  /** Where a point of the resting body is now. */
  private at(out: THREE.Vector3, rest: THREE.Vector3, bone: number, q: THREE.Quaternion, at: THREE.Vector3): THREE.Vector3 {
    return out.copy(rest).sub(this.rest[bone]).applyQuaternion(q).add(at);
  }

  private loose(bone: number, _at: THREE.Vector3, q: THREE.Quaternion, on: number, [pitch, roll]: Motion['hair']): void {
    const b = this.bones[bone];
    this.at(b.position, this.rest[bone], on, q, this.bones[on].position);
    b.quaternion.copy(q).multiply(turnOf(TMP_Q, pitch.x, 0, roll.x));
  }

  private set(bone: number, at: THREE.Vector3, turn: THREE.Quaternion): void {
    this.bones[bone].position.copy(at);
    this.bones[bone].quaternion.copy(turn);
  }

  /** Bends an elbow or knee so the end lands on its target. TIP is where the end really is. */
  private bend(upper: number, lower: number, from: THREE.Vector3, to: THREE.Vector3, pole: THREE.Vector3, rubber: number, on: THREE.Quaternion, dt: number): void {
    const [a, b] = [this.along[upper].long, this.along[lower].long];
    LINE.copy(to).sub(from);
    // Limbs may stretch a little, like rubber.
    const far = clamp(LINE.length(), 0.08, (a + b) * rubber);
    LINE.normalize();
    const stretch = Math.max(1, far / (a + b - 0.003));
    const [la, lb] = [a * stretch, b * stretch];
    const along = (la * la - lb * lb + far * far) / (2 * far);
    let off = Math.sqrt(Math.max(0, la * la - along * along));
    pole.addScaledVector(LINE, -pole.dot(LINE)).normalize();
    // A joint swings round to its new side and never flips there. What it lacks on the way is rubber too.
    const was = this.bends[LIMBS.indexOf(upper)];
    if (Number.isFinite(was.way.x) && !this.first && !this.wasFirst) {
      // Bones may give a tenth, no more.
      const least = Math.sqrt(Math.max(0, 0.81 * la * la - along * along, 0.81 * lb * lb - (far - along) ** 2));
      const wide = Math.sqrt(Math.max(0, Math.min(1.21 * la * la - along * along, 1.21 * lb * lb - (far - along) ** 2)));
      off = clamp(clamp(off, was.off - SWING * dt, was.off + SWING * dt), least, wide);
      WAY.copy(was.way).applyQuaternion(on);
      WAY.addScaledVector(LINE, -WAY.dot(LINE));
      if (WAY.lengthSq() > 0.01) {
        WAY.normalize();
        const turn = Math.atan2(OVER.crossVectors(WAY, pole).dot(LINE), WAY.dot(pole));
        const most = (SWING * dt) / Math.max(off, 0.02);
        if (Math.abs(turn) > most) pole.copy(WAY.applyAxisAngle(LINE, Math.sign(turn) * most));
      }
    }
    was.off = off;
    was.way.copy(pole).applyQuaternion(TMP_Q.copy(on).invert());
    JOINT.copy(from).addScaledVector(LINE, along).addScaledVector(pole, off);
    TIP.copy(from).addScaledVector(LINE, far);
    this.aim(upper, from, JOINT);
    this.aim(lower, JOINT, TIP);
  }

  private aim(bone: number, from: THREE.Vector3, to: THREE.Vector3): void {
    const b = this.bones[bone];
    const { way, long } = this.along[bone];
    b.position.copy(from);
    WAY.copy(to).sub(from);
    b.scale.set(1, WAY.length() / long, 1);
    b.quaternion.setFromUnitVectors(way, WAY.normalize());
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
    const keep = Math.exp(-(this.first ? 3.4 : 2.6) * h);
    const go = LINE.copy(handAt).sub(this.handWas).divideScalar(n);
    for (let i = 0; i < n; i++) {
      const hand = this.handWas.add(go);
      WAY.copy(bob).sub(bobWas).sub(go).multiplyScalar(keep).add(go);
      bobWas.copy(bob);
      bob.add(WAY);
      bob.y -= 9.8 * h * h;
      WAY.copy(bob).sub(hand).normalize();
      const most = this.first ? 0.42 : 0.85;
      if (-WAY.y < Math.cos(most)) {
        const side = Math.hypot(WAY.x, WAY.z) || 1;
        WAY.set((WAY.x / side) * Math.sin(most), -Math.cos(most), (WAY.z / side) * Math.sin(most));
      }
      bob.copy(hand).addScaledVector(WAY, long);
    }
    this.lean.copy(bob).sub(handAt);
    this.lampTurn.setFromUnitVectors(DOWN, WAY.copy(bob).sub(handAt).normalize()).multiply(TMP_Q.setFromAxisAngle(UP, p.yaw));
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
  }

  private comeBack(): void {
    this.ghost = false;
    this.mesh.material = this.body.material;
  }
}
