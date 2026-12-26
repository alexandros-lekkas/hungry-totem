/**
 * Hair, beards, brims, ruffs and whatever else hangs loose. A few locks round the head, and round the chest, each a weight on a
 * spring that the body drags along. A lock is a bone, so bending costs no shader: every point follows its lock as far as it lies
 * from its roots (locks.ts). Upright and at rest the locks are where they were sculpted.
 */
import * as THREE from 'three';
import { CHEST, HEAD, LOCK, LOCKS, STYLES, step, type Hang } from './locks';

const { cos, exp, max, sin, sqrt } = Math;
/** Metres a second and second that pull hair down. A little less than the world has, or it hangs like wet wool. */
const PULL = 8;
/** How much the air holds it back, and water. */
const [AIR, WATER] = [0.9, 5];
/** Metres a second. */
const WIND = 1.6;
/** Faster than this is no movement but being put somewhere else, in metres a second. */
const JUMP = 40;
const OUT = [[0, 1], [0, -1], [1, 0], [-1, 0], [0, 0]];
const [AT, GO, FORCE, UPWARD, SIDEWAYS, PUSH] = Array.from({ length: 6 }, () => new THREE.Vector3());
const [TURN, BACK, TURNED] = [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion()];
const UP = new THREE.Vector3(0, 1, 0);
/** How far from the middle hair is, about, in metres. */
const ROUND = 0.25;
/** Hair is one mass: it goes this share of its reach to any side, all of it alike, and round the head by at most this, in radians. */
const [SHIFT, TWIST] = [0.33, 0.3];
const MASS = new THREE.Vector3();
/** Long hair swings to the side by at most this, and flies out by at most this, in radians; and goes up as a whole by this, in metres. */
const [SWING, FLY, LIFT] = [0.35, 0.5, 0.02];
const SOFT = 0.1;
const BEND = new THREE.Euler();
/** The further the harder: never past `most`. */
const bend = (v: number, most: number) => v / sqrt(1 + (v / most) ** 2);

interface Lock { at: THREE.Vector3; go: THREE.Vector3; x: THREE.Vector3; v: THREE.Vector3 }

/** The springs of one body. */
export class Hair {
  private locks: Lock[] = Array.from({ length: LOCKS }, () => ({ at: new THREE.Vector3(NaN), go: new THREE.Vector3(), x: new THREE.Vector3(), v: new THREE.Vector3() }));
  private styles: [head?: Hang, chest?: Hang];

  constructor(key: string, private size: number) {
    const [head, chest] = STYLES[key] ?? [];
    // A snug fit at the roots and under a hat. Keep the weight of things worn round the neck.
    this.styles = [head && { ...head, quick: head.quick + 14, calm: 0.82, far: Math.min(0.033, head.far * 0.25), kick: 0.45, bounce: 1, sway: 1 }, chest];
  }

  /** The next picture starts with everything at rest. */
  still(): void {
    for (const l of this.locks) l.at.x = NaN;
  }

  /** `root` is where the body is, `swims` whether it is in the sea. Too far off to see, `near` false, hair rests. The bones of head and chest are placed already. */
  update(root: THREE.Object3D, bones: THREE.Bone[], dt: number, time: number, swims: boolean, near = true): void {
    if (!near) this.still();
    MASS.set(0, 0, 0);
    let turned = 0;
    for (let n = 0; n < LOCKS; n++) {
      const chest = n > 4;
      if (n === 0 || n === 5) {
        TURN.copy(root.quaternion).multiply(bones[chest ? CHEST : HEAD].quaternion);
        BACK.copy(TURN).invert();
        UPWARD.set(0, 1, 0).applyQuaternion(TURN);
        SIDEWAYS.set(1, 0, 0).applyQuaternion(root.quaternion);
      }
      const style = this.styles[chest ? 1 : 0];
      const [bone, on] = [bones[LOCK + n], bones[chest ? CHEST : HEAD]];
      bone.position.copy(on.position);
      bone.quaternion.copy(on.quaternion);
      bone.scale.copy(on.scale);
      if (!style || !near) continue;
      const [ox, oz] = OUT[chest ? n - 5 : n];
      const l = this.locks[n];
      // Where it hangs from, in the world: a hand's width out, so that turning the head swings it too.
      AT.set(ox * 0.22, chest ? 0.1 : ox || oz ? 0.1 : 0.4, oz * 0.22).applyQuaternion(on.quaternion).add(on.position).multiplyScalar(this.size).applyQuaternion(root.quaternion).add(root.position);
      if (Number.isNaN(l.at.x)) { l.x.set(0, 0, 0); l.v.set(0, 0, 0); l.go.set(0, 0, 0); } else if (dt > 0) this.swing(l, style, dt, time, swims, SIDEWAYS);
      l.at.copy(AT);
      // Seen from the head.
      const d = GO.copy(l.x).divideScalar(this.size).applyQuaternion(BACK);
      // The further it goes the harder it gets, and it never reaches the end.
      const far = d.length() / style.far;
      d.multiplyScalar(1 / sqrt(1 + far * far));
      if (!chest && !style.fold) {
        // Each side on its own would fly out in a turn and make the head wide. What they have in common is where the hair goes.
        MASS.add(d);
        turned += d.x * oz - d.z * ox;
        if (n < 4) continue;
        if (style.long) this.hinged(bones, style, style.long, turned / 4 / ROUND);
        else this.together(bones, style, turned / 4 / ROUND);
        continue;
      }
      const out = d.x * ox + d.z * oz;
      const lift = d.y - out * style.fold;
      const up = lift * (lift > 0 ? style.up : style.down);
      if (!ox && !oz) {
        bone.position.add(FORCE.set(d.x * style.side, up, d.z * style.side).applyQuaternion(on.quaternion));
        continue;
      }
      // Along the head it goes round it, never through: the bone stands in the middle of the head. The hair at the ears stays off the face.
      const along = d.x * oz - d.z * ox;
      const round = (along * style.side * (ox && along * ox < 0 && !style.fold ? 0.45 : 1)) / ROUND;
      bone.quaternion.multiply(TURNED.setFromAxisAngle(UP, round));
      // Not into the body, nor into what it carries. What flies up also spreads.
      const away = (out > 0 ? out * (oz < 0 ? style.back ?? 1 : 1) : out * style.in) * style.side + (style.fold ? 0 : 0.3 * max(0, up) * (oz < 0 ? style.back ?? 1 : 1));
      bone.position.add(FORCE.set(ox * away, up, oz * away).applyQuaternion(on.quaternion));
    }
  }

  /** All of the hair by the same way, and round the head by the same turn. */
  private together(bones: THREE.Bone[], style: Hang, round: number): void {
    MASS.multiplyScalar(0.2);
    const most = style.far * SHIFT;
    const less = style.side / sqrt(1 + (MASS.x * MASS.x + MASS.z * MASS.z) / (most * most));
    MASS.x *= less;
    MASS.z *= less * (MASS.z < 0 ? style.back ?? 1 : 1);
    MASS.y *= MASS.y > 0 ? style.up : style.down;
    MASS.applyQuaternion(bones[HEAD].quaternion);
    TURNED.setFromAxisAngle(UP, round / sqrt(1 + (round / TWIST) ** 2));
    for (let n = LOCK; n < LOCK + 5; n++) {
      bones[n].position.add(MASS);
      bones[n].quaternion.multiply(TURNED);
    }
  }

  /**
   * Long hair keeps its length: it turns round where it hangs from instead of being pulled. What throws it up lets it swing out,
   * a beard to the front and a mane to the back, and lifts it by a finger's width.
   */
  private hinged(bones: THREE.Bone[], style: Hang, long: number, round: number): void {
    const { x, y, z } = MASS.multiplyScalar(0.2 / long);
    // Soft, or it would jerk each time it comes to lie against the body again.
    const out = (sqrt(y * y + SOFT * SOFT) + y - SOFT) / 2;
    const roll = style.side * bend(x, SWING);
    const lift = LIFT * bend(y * long / LIFT, 1);
    for (let n = 0; n < 5; n++) {
      const way = OUT[n][1];
      const pitch = bend(z * (way && z * way < 0 ? style.in : 1) + way * (style.flare ?? 1) * out, FLY) * (way < 0 ? style.back ?? 1 : 1);
      TURNED.setFromEuler(BEND.set(-pitch, bend(round, TWIST), roll, 'YXZ'));
      const [bone, on] = [bones[LOCK + n], bones[HEAD]];
      // The bone stands in the neck, the hinge above it.
      PUSH.set(0, style.hinge ?? 0, 0);
      FORCE.copy(PUSH).applyQuaternion(TURNED);
      bone.position.add(PUSH.sub(FORCE).setY(PUSH.y + lift).applyQuaternion(on.quaternion));
      bone.quaternion.multiply(TURNED);
    }
  }

  /** A damped spring worked out to its end instead of in steps: the same at 20 and at 144 pictures a second, and it cannot blow up. */
  private swing(l: Lock, { quick, calm, far, kick, bounce = 1, sway = 1 }: Hang, dt: number, time: number, swims: boolean, sideways: THREE.Vector3): void {
    GO.copy(AT).sub(l.at).divideScalar(dt);
    // Put somewhere else: it comes along as it hangs.
    if (GO.lengthSq() > JUMP * JUMP) GO.copy(l.go);
    // Each step throws it up and to the side, more than the head itself goes.
    PUSH.copy(l.go).sub(GO);
    PUSH.addScaledVector(sideways, PUSH.dot(sideways) * (sway - 1));
    PUSH.y *= bounce;
    l.v.addScaledVector(PUSH, kick);
    l.go.copy(GO);
    const most = far * this.size * 1.6;
    if (l.v.length() > most * quick) l.v.setLength(most * quick);
    const { x, y, z } = AT;
    // The sea lies at 0. How much of the lock is in it.
    const wet = swims ? step(0.4, 0, y) : 0;
    const air = AIR + (WATER - AIR) * wet;
    // A breath of wind that comes and goes.
    const gust = WIND * (1 - wet) * sin(time * 0.7 + x * 0.13) * (1 + 0.6 * sin(time * 2.3 + z * 0.4));
    FORCE.set(0.8 * gust - GO.x, 0.12 * wet * sin(time * 1.7 + x) - GO.y, 0.6 * gust - GO.z).multiplyScalar(air);
    // What hung down along the head hangs down in the world. In water it rises.
    FORCE.addScaledVector(UPWARD, PULL * (1 - 0.7 * wet));
    FORCE.y -= PULL * (1 - 1.1 * wet);
    const rate = quick * calm + air / 2;
    const wave = sqrt(max(1, quick * quick - rate * rate));
    const [fade, c, s] = [exp(-rate * dt), cos(wave * dt), sin(wave * dt) / wave];
    for (const k of ['x', 'y', 'z'] as const) {
      const rest = FORCE[k] / (rate * rate + wave * wave);
      const [a, v] = [l.x[k] - rest, l.v[k]];
      l.x[k] = rest + fade * (a * c + (v + rate * a) * s);
      l.v[k] = fade * (v * c - (rate * v + (rate * rate + wave * wave) * a) * s);
    }
    if (l.x.length() > most) l.x.setLength(most);
  }
}
