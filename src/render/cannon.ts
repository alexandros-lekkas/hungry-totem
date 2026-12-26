/**
 * The cannon of the circus (sim/cannon.ts), seen: a red barrel with gold rings that turns with the eyes of whoever sits in it, a fuse that
 * shortens, the bang, the smoke behind whoever flies, and on their own screen a small ring where they will come down.
 */
import * as THREE from 'three';
import { HISS, hot, left, lit } from '../sim/cannon';
import type { Player, World } from '../sim/game';
import { landHeight } from '../sim/island';
import { Pose } from '../sim/move';
import { BARREL, PIVOT, TILT, landing, mouthOf, theGun } from '../sim/shot';
import { Clay } from './clay';
import { join } from './kit';
import { Shape, look, type Particles } from './particles';
import { IRON, PLANKS, SMOOTH } from './patterns';
import { CORE, COLUMN, EMBERS, FIRE, FIZZ, FLASH, PALL, SMOKE, SPIT, WHIFF, WICK } from './powder';
import { PLAIN } from './surface';

const { sin, cos, exp, max, min, random, atan2, hypot } = Math;
const [RED, GOLD, CREAM] = ['#a8352b', '#c39a45', '#dfd0b4'];
/** Further off the mist has swallowed it. */
const FAR = 100;
/** The fuse is as thick as a finger. */
const THIN = 45;
/** Whoever flies burns a little at the seat of their trousers: that draws the whole arc into the night. */
const TAIL = look(Shape.glow, '#ffb04a', { bright: 1.8, life: [0.9, 1.9], size: [0.09, 0.17], grow: 0.2, drag: 2.2, gravity: 1.6, glow: 1, lit: 0, haze: 0.25 });
const SEAT = look(Shape.glow, '#ffc877', { bright: 1.9, life: [0.05, 0.08], size: [0.75, 0.9], grow: 0.6, glow: 1, lit: 0, haze: 0.25 });
const rnd = (a: number, b: number) => a + random() * (b - a);
const turnTo = (from: number, to: number, k: number) => from + atan2(sin(to - from), cos(to - from)) * k;
const [X, Y] = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0)];
const [TURN, LEAN, OFF, HAND] = [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Vector3(), new THREE.Vector3()];
/** The end of the fuse, seen from where the barrel hangs. */
const WICK_AT = new THREE.Vector3(0, 0.56, -0.5);

export class CannonScene {
  readonly root = new THREE.Group();
  readonly sparks: { x: number; y: number; z: number; power: number; reach?: number }[] = [];
  private wagon: THREE.Mesh;
  /** All of it in one piece while nobody uses it, and which way that points. */
  private whole?: THREE.Mesh;
  private points = NaN;
  private clays: readonly [Clay, Clay, Clay];
  private fork = new THREE.Group();
  private barrel = new THREE.Group();
  private fuse: THREE.Mesh;
  private mark = new THREE.Group();
  private ring = new THREE.MeshBasicMaterial({ color: '#ffcf6b', transparent: true, opacity: 0.7, fog: false, depthWrite: false, depthTest: false, side: THREE.DoubleSide, forceSinglePass: true });
  private kick = 0;
  private boom = 9;
  private due = 0;
  private aim: number;
  private trails = new Map<number, number>();

  constructor() {
    const g = theGun()!;
    this.aim = g.turn;
    this.root.position.set(g.x, g.y, g.z);
    // A low wagon that stands still, and a fork on it that turns.
    const w = new Clay(211);
    w.at([0, 0, 0], g.turn, () => {
      w.box([0, 0.5, 0], [1.05, 0.24, 1.9], { color: '#6b3a2c', pattern: PLANKS, bevel: 0.05 });
      for (const z of [-0.62, 0.62]) {
        w.beam([-0.78, 0.36, z], [0.78, 0.36, z], 0.1, 0.1, { color: '#2f2b28', pattern: IRON });
        for (const s of [-1, 1]) w.at([s * 0.62, 0.36, z], [0, 0, -s * Math.PI / 2], () => {
          w.lathe([0, 0, 0], [[0, -0.06], [0.36, -0.06], [0.36, 0.06], [0.29, 0.06]], 10, { color: CREAM, pattern: SMOOTH });
          w.lathe([0, 0, 0], [[0.29, 0.06], [0.105, 0.055]], 10, { color: RED, pattern: PLANKS });
          w.lathe([0, 0, 0], [[0.105, 0.055], [0.09, 0.12], [0, 0.12]], 10, { color: GOLD, pattern: IRON });
        });
      }
      w.lathe([0, 0.62, 0], [[0.5, 0], [0.44, 0.1], [0, 0.1]], 16, { color: GOLD, pattern: IRON });
    });
    const f = new Clay(212);
    for (const s of [-1, 1]) f.beam([s * 0.6, 0.68, 0], [s * 0.6, PIVOT + 0.12, 0], 0.13, 0.34, { color: '#7a3a30', pattern: PLANKS });
    f.beam([-0.6, 0.74, 0], [0.6, 0.74, 0], 0.32, 0.12, { color: '#7a3a30', pattern: PLANKS });
    const b = new Clay(213);
    // Along +z, from the round end to the lip and a little way back inside.
    b.at([0, 0, 0], [Math.PI / 2, 0, 0], () => {
      const e = BARREL;
      b.lathe([0, 0, 0], [[0, -0.95], [0.12, -0.93], [0.14, -0.82], [0.36, -0.76], [0.5, -0.52], [0.53, -0.1], [0.5, 0.5]], 16, { color: RED, pattern: SMOOTH });
      b.lathe([0, 0, 0], [[0.5, 0.5], [0.48, 0.95]], 16, { color: CREAM, pattern: SMOOTH });
      b.lathe([0, 0, 0], [[0.48, 0.95], [0.47, e - 0.22], [0.58, e - 0.06], [0.58, e], [0.47, e + 0.01]], 16, { color: RED, pattern: SMOOTH });
      b.lathe([0, 0, 0], [[0.47, e + 0.01], [0.43, e - 0.2], [0.42, 0.3], [0, 0.25]], 16, { color: '#17120f', pattern: IRON });
      for (const y of [-0.5, 0.5, 0.95, e - 0.16]) b.lathe([0, 0, 0], [[0.47, y - 0.06], [0.585, y - 0.045], [0.585, y + 0.045], [0.47, y + 0.06]], 16, { color: GOLD, pattern: IRON });
    });
    b.beam([-0.74, 0, 0], [0.74, 0, 0], 0.17, 0.17, { color: GOLD, pattern: IRON });
    this.barrel.add(b.mesh());
    this.fuse = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.42, 6).translate(0, 0.21, 0), new THREE.MeshStandardMaterial({ color: '#d8c69a', roughness: 1 }));
    this.fuse.position.set(0, 0.46, -0.42);
    this.fuse.rotation.x = -0.6;
    this.barrel.add(this.fuse);
    this.barrel.position.y = PIVOT;
    this.barrel.rotation.x = -TILT;
    this.fork.add(f.mesh(), this.barrel);
    this.wagon = w.mesh();
    this.clays = [w, f, b];
    this.root.add(this.wagon, this.fork);
    const flat = (inner: number, outer: number, n: number) => new THREE.RingGeometry(inner, outer, n).rotateX(-Math.PI / 2);
    this.mark.add(new THREE.Mesh(join([flat(0.95, 1.2, 28), flat(0, 0.26, 12)]), this.ring));
    // Through the trees as well: from the barrel one sees no ground 45 m away.
    for (const o of this.mark.children) o.renderOrder = 6;
    this.mark.visible = false;
  }

  /** At rest it is one drawing instead of three. Whoever has turned it leaves it pointing elsewhere, and then the piece is made anew, once. */
  private settle(rests: boolean): void {
    if (rests && this.points !== this.aim) {
      this.whole?.geometry.dispose();
      this.whole?.removeFromParent();
      const [w, f, b] = this.clays;
      const turned = new THREE.Matrix4().makeRotationY(this.aim);
      const laid = turned.clone().multiply(new THREE.Matrix4().makeTranslation(0, PIVOT, 0)).multiply(new THREE.Matrix4().makeRotationX(-TILT));
      this.whole = new Clay().take(w, new THREE.Matrix4()).take(f, turned).take(b, laid).mesh();
      this.root.add(this.whole);
      this.points = this.aim;
    }
    if (this.whole) this.whole.visible = rests;
    this.wagon.visible = !rests;
    for (const o of this.fork.children) if (o !== this.barrel) o.visible = !rests;
    this.barrel.children[0].visible = !rests;
  }

  /** In the scene beside the cannon, not in it: it lies far away. */
  get spot(): THREE.Object3D {
    return this.mark;
  }

  /** Bodies in the barrel lean with it, those in the air fly head first and come down feet first, rowing with their arms. */
  hold(p: Player, root: THREE.Object3D, hand: THREE.Vector3, size: number, time: number): void {
    if (p.pose !== Pose.barrel && p.pose !== Pose.fly) return;
    const g = theGun()!;
    let lean = Math.PI / 2 - TILT;
    let middle = 0.8 * size;
    OFF.copy(root.position);
    if (p.pose === Pose.barrel) {
      const m = mouthOf(g, p.yaw);
      middle = 0;
      // The chin lies on the lip.
      const low = 1.12 * size;
      root.position.set(m.x - sin(p.yaw) * sin(lean) * low, m.y - cos(lean) * low, m.z - cos(p.yaw) * sin(lean) * low);
    } else {
      const u = max(-1, min(1, p.vy / 19));
      lean = u > 0 ? lean + (1 - u) * 0.75 : 1.45 - 1.25 * -u;
      lean += 0.12 * sin(time * 9);
    }
    TURN.copy(root.quaternion).invert();
    HAND.copy(hand).sub(OFF).applyQuaternion(TURN);
    root.quaternion.setFromAxisAngle(Y, p.yaw).multiply(LEAN.setFromAxisAngle(X, lean));
    if (p.pose === Pose.fly) root.quaternion.multiply(LEAN.setFromAxisAngle(Y, 0.35 * sin(time * 5.5)));
    // Round the belly, not round the feet.
    if (middle) root.position.add(OFF.set(0, middle, 0)).sub(OFF.set(0, middle, 0).applyQuaternion(root.quaternion));
    hand.copy(HAND).applyQuaternion(root.quaternion).add(root.position);
    root.updateMatrixWorld();
  }

  update(world: World, me: number, camera: THREE.Vector3, dots: Particles, dt: number, time: number): void {
    this.sparks.length = 0;
    const g = theGun()!;
    this.root.visible = hypot(camera.x - g.x, camera.z - g.z) < FAR;
    const who = world.players[world.cannon?.who ?? -1];
    const own = world.players[me];
    if (who?.pose === Pose.barrel) this.aim = who === own ? who.yaw : turnTo(this.aim, who.yaw, 1 - exp(-14 * dt));
    this.fork.rotation.y = this.aim;
    this.boom += dt;
    this.kick *= exp(-5 * dt);
    const burns = lit(world) ? 1 - left(world) / HISS : 0;
    // It swells before it bursts, and jumps back when it does.
    const swell = burns ? 0.05 * burns * burns * sin(time * (18 + 26 * burns)) : 0;
    this.barrel.scale.set(1 + swell, 1 + swell, 1 - swell * 0.5);
    this.barrel.position.set(0, PIVOT - 0.12 * this.kick, -0.45 * this.kick);
    this.settle(!lit(world) && this.kick < 0.004 && who?.pose !== Pose.barrel);
    this.fuse.visible = !hot(world) && hypot(camera.x - g.x, camera.z - g.z) < THIN;
    this.fuse.scale.y = max(0.05, 1 - burns);
    if (this.root.visible) {
      this.barrel.updateWorldMatrix(true, false);
      const { x, y, z } = OFF.copy(WICK_AT).applyMatrix4(this.barrel.matrixWorld);
      if (lit(world)) {
        dots.pin(WICK, x, y, z, 1.2, 1);
        this.sparks.push({ x, y: y + 0.3, z, power: 9 + 5 * burns, reach: 9 });
        this.due += dt * (PLAIN ? 25 : 60);
        for (; this.due > 1; this.due--) {
          dots.spawn(FIZZ, x, y, z, rnd(-1.5, 1.5), rnd(0.9, 3), rnd(-1.5, 1.5), 1.2);
          if (random() < 0.3) dots.spawn(WHIFF, x, y, z, rnd(-0.2, 0.2), rnd(0.5, 1), rnd(-0.2, 0.2), 1.6);
        }
      } else if (!hot(world) && hypot(camera.x - g.x, camera.z - g.z) < 22) dots.pin(EMBERS, x, y, z, 0.9 + 0.15 * sin(time * 3), 0.7);
      else if (hot(world) && random() < dt * 5) {
        const m = mouthOf(g, this.aim);
        dots.spawn(WHIFF, m.x, m.y, m.z, 0, 0.7, 0, 3);
      }
      if (this.boom < 0.5) this.sparks.push({ ...mouthOf(g, this.aim), power: 120 * (1 - this.boom * 2) ** 2, reach: 26 });
    }
    for (const p of world.players) {
      if (p.pose !== Pose.fly) { this.trails.delete(p.id); continue; }
      if (p !== own) dots.pin(SEAT, p.x, p.y + 0.6, p.z, 1 + 0.2 * sin(time * 31), 0.8);
      this.sparks.push({ x: p.x, y: p.y + 0.4, z: p.z, power: 14, reach: 10 });
      let left = (this.trails.get(p.id) ?? 0) + dt * (PLAIN ? 9 : 22);
      for (; left > 1; left--) {
        const k = random() * dt;
        dots.spawn(SMOKE, p.x - p.vx * k, p.y + 0.6 - p.vy * k, p.z - p.vz * k, p.vx * 0.06 + rnd(-0.3, 0.3), p.vy * 0.06, p.vz * 0.06 + rnd(-0.3, 0.3), 0.75);
        for (let i = PLAIN ? 1 : 2; i--;) dots.spawn(TAIL, p.x - p.vx * k, p.y + 0.6 - p.vy * k, p.z - p.vz * k, p.vx * 0.12 + rnd(-0.9, 0.9), p.vy * 0.12 + rnd(-0.6, 0.9), p.vz * 0.12 + rnd(-0.9, 0.9));
        if (random() < 0.45) dots.spawn(PALL, p.x, p.y + 0.6, p.z, 0, 0, 0, 0.8);
      }
      this.trails.set(p.id, left);
    }
    const flies = own?.pose === Pose.fly;
    const to = own && (own.pose === Pose.barrel || flies) ? landing(g, own.yaw) : undefined;
    this.mark.visible = !!to;
    if (!to) return;
    const d = hypot(camera.x - to.x, camera.z - to.z);
    if (hypot(this.mark.position.x - to.x, this.mark.position.z - to.z) > 30) this.mark.position.set(to.x, to.y + 0.12, to.z);
    this.mark.position.lerp(OFF.set(to.x, to.y + 0.12, to.z), 1 - exp(-16 * dt));
    // As wide on the screen from afar, and lying on the slope.
    this.mark.scale.setScalar((0.7 + min(1.1, d / 45)) * (1 + 0.06 * sin(time * 5)));
    const e = 0.8;
    OFF.set(landHeight(to.x - e, to.z) - landHeight(to.x + e, to.z), 2 * e, landHeight(to.x, to.z - e) - landHeight(to.x, to.z + e)).normalize();
    // From far away it leans towards whoever looks, or it would be a thin line.
    const lean = 0.8 * min(1, max(0, d - 8) / 22) / max(d, 1);
    OFF.x += (camera.x - to.x) * lean;
    OFF.z += (camera.z - to.z) * lean;
    this.mark.quaternion.setFromUnitVectors(Y, OFF.normalize());
  }

  /** The bang, from the mouth of it. */
  bang(dots: Particles, x: number, y: number, z: number): void {
    this.boom = 0;
    this.kick = 1;
    const [out, up] = [cos(TILT), sin(TILT)];
    const [dx, dz] = [sin(this.aim) * out, cos(this.aim) * out];
    dots.spawn(FLASH, x, y, z, 0, 0, 0, PLAIN ? 0.45 : 0.9);
    const n = PLAIN ? 7 : 16;
    for (let i = 0; i < n; i++) {
      const v = rnd(5, 15);
      const s = 0.3 * v;
      const way = [dx * v + rnd(-s, s), up * v + rnd(-s, s), dz * v + rnd(-s, s)] as const;
      if (i % 3 === 0) dots.spawn(CORE, x, y, z, ...way);
      dots.spawn(FIRE, x, y, z, ...way, 0.9);
      dots.spawn(SMOKE, x, y, z, way[0] * 0.8, way[1] * 0.8, way[2] * 0.8, rnd(0.9, 1.4), -1e3, rnd(0.04, 0.14));
      dots.spawn(SPIT, x, y, z, way[0] * 1.3, way[1] * 1.2, way[2] * 1.3);
      if (i % 3 === 0) dots.spawn(COLUMN, x + dx * i * 0.1, y + i * 0.06, z + dz * i * 0.1, dx * 2, 1.4, dz * 2, 1, -1e3, 0.1);
    }
  }

  dispose(): void {
    this.root.removeFromParent();
    this.mark.removeFromParent();
    for (const from of [this.root, this.mark]) from.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
    this.ring.dispose();
  }
}
