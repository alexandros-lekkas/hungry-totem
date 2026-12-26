/** The musket in people's hands, and what comes out of it: sparks, a fat flash and white smoke that hangs there. */
import * as THREE from 'three';
import { AIMS, FUSE, KICKED } from '../sim/move';
import { RANGE, gunOf, isGun } from '../sim/musket';
import { dist, landHeight } from '../sim/island';
import type { GameEvent, Player, World } from '../sim/game';
import type { Stage } from './effects';
import { Shape, look, type Particles } from './particles';
import { PLAIN } from './surface';
import { makeItem, stuff } from './things';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const { sin, cos, exp, max, min, random } = Math;
const vec = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

import { MUZZLE, COCK, FALLS, PAN, WRIST, sinceShot, kicked, POUR, plunge } from './gunpose';

const [DIR, UP, SIDE, AT] = [vec(), vec(), vec(), vec()];
const [BASIS, TURN] = [new THREE.Matrix4(), new THREE.Quaternion()];
/** Lays the musket into two hands, however they move. */
export class GunHold {
  private turn = new THREE.Quaternion();
  private pin = 0;
  private last = 0;
  /** `hands`: left and right, seen from `root`. */
  place(thing: THREE.Object3D, root: THREE.Object3D, hands: THREE.Vector3[], how: string, fresh: boolean): void {
    const now = performance.now();
    const dt = min(0.05, (now - this.last) / 1000);
    this.last = now;
    const [left, right] = hands;
    if (how === 'gun-ram') DIR.set(-0.1, 0.96, 0.26);
    else DIR.copy(left).sub(right);
    DIR.normalize();
    // Lock up, or outwards where it points at the sky.
    UP.set(0, 1, 0);
    if (DIR.y > 0.7) UP.set(0, 0.3, -1);
    SIDE.crossVectors(UP, DIR).normalize();
    UP.crossVectors(DIR, SIDE);
    TURN.setFromRotationMatrix(BASIS.makeBasis(SIDE, UP, DIR));
    // The wrists already ease into a carry pose. A second delay here swings
    // the forestock out of the forward hand as the runner changes stride.
    const carry = how === 'gun-ready' || how === 'gun-run';
    if (fresh || (carry && this.pin < 0.002)) this.turn.copy(TURN);
    else this.turn.slerp(TURN, 1 - exp(-(how === 'gun-aim' ? 26 : 13) * dt));
    this.pin += ((how === 'gun-ram' ? 1 : 0) - this.pin) * (fresh ? 1 : 1 - exp(-12 * dt));
    AT.copy(WRIST).applyQuaternion(this.turn).negate().add(right);
    // Loading it, the butt stands on the ground.
    if (this.pin > 0.002) AT.lerp(SIDE.set(-0.26, 0.47, 0.36), this.pin);
    thing.scale.setScalar(1);
    thing.position.copy(AT).applyMatrix4(root.matrixWorld);
    thing.quaternion.copy(root.quaternion).multiply(this.turn);
  }
}

type Way = { at: readonly [number, number, number]; long: number; turn: readonly [number, number, number]; heavy: number };
/** Through your own eyes: low on the right, up to the cheek while the fuse burns, on end while you load. */
export const GUN_WAY: Way = { at: [0.5, -0.5, 0.62], long: 1.02, turn: [0.0, Math.PI + 0.13, 0.04], heavy: 0.55 };
let raised = 0;
/** Aimed it lies in the middle: one looks along it, and the muzzle ends just under the dot, clear of whoever stands there. */
let sighted = 0;
let stood = 0;
export function gunWay(p: Player, dt: number): Way {
  sighted += ((p.grip === AIMS ? 1 : 0) - sighted) * (1 - exp(-16 * dt));
  raised += ((p.grip === AIMS || p.fuse > 0 || p.fuse < -KICKED * 0.5 ? 1 : 0) - raised) * (1 - exp(-20 * dt));
  stood += ((p.ram > 0.25 ? 1 : 0) - stood) * (1 - exp(-9 * dt));
  const kick = kicked(p);
  const push = plunge(p.ram) * stood;
  const [x, y, z] = GUN_WAY.at;
  const [pitch, yaw, roll] = GUN_WAY.turn;
  return {
    ...GUN_WAY,
    at: [x - 0.2 * raised - 0.28 * sighted - 0.12 * stood, y + 0.12 * raised - 0.05 * sighted + 0.13 * kick - 0.32 * stood - 0.08 * push, z + 0.1 * sighted - 0.24 * kick + 0.22 * stood],
    turn: [pitch - 0.05 * sighted - 0.5 * kick - 1.05 * stood, yaw - 0.08 * raised - 0.05 * sighted + 0.35 * stood, roll - 0.04 * raised + 0.5 * stood],
  };
}
/** What the shot does to your view: back, up and a little to the side. */
export const gunKick = (p: Player): [ahead: number, pitch: number, roll: number] => { const k = kicked(p); return [-0.26 * k, -0.075 * k, 0.03 * k]; };

// --- What comes out ------------------------------------------------------------------------------------------------

const FLASH = look(Shape.burst, '#ff8f2e', { bright: 1.6, life: [0.09, 0.11], size: [0.5, 0.6], grow: 1.5, glow: 0.9, lit: 0, haze: 0.4 });
const HEART = look(Shape.burst, '#ffe9a8', { bright: 2, life: [0.09, 0.11], size: [0.3, 0.34], grow: 1.5, glow: 1, lit: 0, haze: 0.3 });
const SPIT = look(Shape.line, '#ffc65c', { bright: 1.5, life: [0.12, 0.3], size: [0.016, 0.03], drag: 5, gravity: 3, stretch: 0.6, glow: 1, lit: 0 });
const FIZZ = look(Shape.line, '#ffd98a', { bright: 1.5, life: [0.12, 0.26], size: [0.006, 0.011], drag: 3, gravity: 8, stretch: 0.35, glow: 1, lit: 0 });
const WICK = look(Shape.glow, '#ffdf9a', { bright: 1.8, life: [0.05, 0.08], size: [0.1, 0.16], grow: 0.6, glow: 1, lit: 0 });
const WHIFF = look(Shape.smoke, '#8e9298', { alpha: 0.3, life: [0.5, 0.9], size: [0.05, 0.08], grow: 4, drag: 2, gravity: -0.8, lit: 0.4 });
/** Black powder: thick, white and in no hurry. */
const GUST = look(Shape.smoke, '#93979d', { alpha: 0.7, life: [0.55, 1], size: [0.2, 0.34], grow: 4.4, drag: 3.4, gravity: -0.12, lit: 0.8 });
const HAZE = { ...GUST, color: new THREE.Color('#585e66'), lit: 0.3 };
const THREAD = look(Shape.smoke, '#7f848b', { alpha: 0.22, life: [0.9, 1.5], size: [0.025, 0.04], grow: 4.5, drag: 0.6, gravity: -0.25, lit: 0.9 });
const CLOUD = look(Shape.smoke, '#8792a3', { alpha: 0.13, life: [4, 8], size: [0.35, 1], grow: 4, drag: 1.5, gravity: -0.02, lit: 0.6, haze: 0.6 });
const WAKE = look(Shape.smoke, '#a9abad', { alpha: 0.35, life: [0.4, 0.8], size: [0.04, 0.07], grow: 4.5, drag: 2, gravity: -0.05, lit: 0.9 });
const DIRT = look(Shape.puff, '#9d8f80', { alpha: 0.5, life: [0.6, 1.1], size: [0.12, 0.2], grow: 3.4, drag: 3, gravity: -0.3 });
const CRUMBS = look(Shape.chip, '#a48a66', { life: [0.5, 1], size: [0.025, 0.05], gravity: 13, drag: 0.8, spin: 11 });
const MANY = PLAIN ? 0.5 : 1;
const rnd = (a: number, b: number) => a + random() * (b - a);

/** The powder lights the place: a glimmer while it hisses, broad day for a blink when it goes off. */
export function gunSparks(world: World): { x: number; y: number; z: number; power: number }[] {
  return world.players.flatMap((p) => {
    const gone = KICKED + p.fuse;
    if (!p.fuse || (p.fuse < 0 && gone > 9) || !gunOf(world, p)) return [];
    const far = p.fuse > 0 ? 0.6 : 1.7;
    const power = p.fuse > 0 ? 3 + 4 * (1 - p.fuse / FUSE) : 70 * (1 - gone / 10) ** 2;
    return [{ x: p.x + sin(p.aim) * far, y: p.y + 1.5, z: p.z + cos(p.aim) * far, power }];
  });
}

/** The ramrod, while somebody loads. It lies along the barrel, as `stuff` wants its shapes. */
function makeRod(): THREE.Mesh {
  const g = new THREE.CylinderGeometry(0.013, 0.013, ROD, 8).rotateX(Math.PI / 2);
  const tip = new THREE.CylinderGeometry(0.024, 0.02, 0.05, 8).rotateX(Math.PI / 2).translate(0, 0, ROD / 2);
  const both = mergeGeometries([g, tip])!;
  const n = both.attributes.position.count;
  const wood = new THREE.Color('#a8743f');
  both.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [wood.r, wood.g, wood.b, 1]).flat(), 4));
  both.setAttribute('own', new THREE.Float32BufferAttribute(new Float32Array(n * 2), 2));
  return new THREE.Mesh(both, stuff);
}
const ROD = 0.8;

/** Watches every fuse on the island. */
export class GunSmoke {
  private was: number[] = [];
  private due = 0;
  private rod?: THREE.Mesh;
  private horn?: THREE.Object3D;
  /** Which musket still smokes at the muzzle, and for how long. */
  private hot = { id: -1, left: 0 };
  constructor(private dots: Particles) {}

  begin(world: World): void {
    this.was = world.players.map((p) => p.fuse);
  }

  update(world: World, { items, camera }: Stage, dt: number): void {
    // The cock says whether there is a ball in it: back, or down on the pan.
    for (const item of world.items) {
      const cock = isGun(item) && items[item.id]?.children[0];
      if (!cock) continue;
      cock.position.copy(COCK);
      const down = item.loaded && !(world.players[item.holder]?.fuse ?? 0) ? 0 : FALLS;
      cock.rotation.x += (down - cock.rotation.x) * (1 - exp(-(down ? 60 : 14) * dt));
    }
    // The ramrod lives under the barrel, and there is only one of it.
    const own = world.items.find((i) => isGun(i));
    const musket = own && items[own.id];
    if (musket) {
      this.rod ??= makeRod();
      if (this.rod.parent !== musket) musket.add(this.rod);
      this.rod.position.set(0, -0.034, 0.665 - ROD / 2);
    }
    const loader = world.players.find((p) => p.ram > 0.25 && gunOf(world, p));
    const barrel = loader && items[gunOf(world, loader)!.id];
    if (barrel) {
      // It stands out of the muzzle and goes down with the hand.
      const pours = loader.ram < POUR;
      this.horn ??= this.makeHorn();
      if (this.horn.parent !== barrel) barrel.add(this.horn);
      this.horn.visible = pours;
      this.horn.rotation.z = 0.12 * sin(loader.ram * 21);
      if (!pours) this.rod?.position.set(0, MUZZLE.y, MUZZLE.z + 0.38 - 0.2 * plunge(loader.ram) - ROD / 2);
    }
    if (this.horn && !barrel) this.horn.visible = false;
    world.players.forEach((p, i) => {
      const was = this.was[i] ?? 0;
      this.was[i] = p.fuse;
      const gun = gunOf(world, p);
      const thing = gun && items[gun.id];
      if (!gun || !thing?.visible || dist(p, { x: camera.position.x, z: camera.position.z }) > 130) return;
      thing.updateMatrixWorld();
      if (p.fuse > 0) {
        AT.copy(PAN).applyMatrix4(thing.matrixWorld);
        const { x, y, z } = AT;
        const hot = 1 - p.fuse / FUSE;
        // Right before your own eyes a spark would look like a petal.
        const close = camera.position.distanceTo(AT) < 1.6 ? 0.4 : 1;
        if (was <= 0) for (let n = 0; n < 7; n++) this.dots.spawn(FIZZ, x, y, z, rnd(-1.6, 1.6), rnd(0.8, 2.6), rnd(-1.6, 1.6), close);
        this.due += dt * (50 + 70 * hot) * MANY;
        for (; this.due > 1; this.due--) {
          this.dots.spawn(FIZZ, x, y, z, rnd(-1.1, 1.1), rnd(0.9, 2.4), rnd(-1.1, 1.1), close);
          if (random() < 0.5) this.dots.spawn(WICK, x + rnd(-0.01, 0.01), y + 0.02, z + rnd(-0.01, 0.01), 0, 0, 0, 0.8 + hot * 0.7);
          if (random() < 0.3) this.dots.spawn(WHIFF, x, y + 0.03, z, rnd(-0.2, 0.2), rnd(0.3, 0.8), rnd(-0.2, 0.2));
        }
      }
      if (p.fuse < 0 && sinceShot(p) < 0.085) this.flash(thing, camera.position.distanceTo(thing.position) < 1.6 ? 0.4 : 1, sinceShot(p));
      if (was > 0 && p.fuse < 0) this.hot = { id: gun.id, left: 5 };
      if (this.hot.id === gun.id && this.hot.left > 0 && (this.hot.left -= dt) < 4.6 && random() < dt * 9 * MANY) {
        // A thread of smoke from the empty barrel.
        AT.copy(MUZZLE).applyMatrix4(thing.matrixWorld);
        this.dots.spawn(THREAD, AT.x, AT.y, AT.z, rnd(-0.05, 0.05), rnd(0.25, 0.45), rnd(-0.05, 0.05), 1, -1e3, 0, min(1, this.hot.left / 2));
      }
      if (was > 0 && p.fuse < 0) this.bang(thing, camera.position);
    });
  }

  /** The powder horn upside down over the muzzle, its brass nose in the barrel. */
  private makeHorn(): THREE.Object3D {
    const horn = makeItem('powder');
    const nose = vec(0.25, 0.27, 0);
    const holder = new THREE.Group();
    horn.scale.setScalar(0.8);
    horn.quaternion.setFromUnitVectors(vec(0.72, 0.69, 0).normalize(), vec(0.4, 0, -0.92).normalize());
    horn.position.copy(nose.multiplyScalar(-0.8).applyQuaternion(horn.quaternion));
    holder.add(horn);
    holder.position.set(0, MUZZLE.y, MUZZLE.z + 0.02);
    return holder;
  }

  /** Held at the muzzle while the gun kicks, longer forwards than round about, orange outside and pale inside. */
  private flash(thing: THREE.Object3D, small: number, t: number): void {
    AT.copy(MUZZLE).applyMatrix4(thing.matrixWorld);
    DIR.set(0, 0, 1).applyQuaternion(thing.quaternion);
    const big = small * (0.75 + 5 * t);
    for (const [far, size, turn] of [[0.12, 0.9, 0.4], [0.34, 1, 1.9], [0.62, 0.74, 0.9], [0.9, 0.46, 2.7], [1.12, 0.26, 1.4]]) {
      const [x, y, z] = [AT.x + DIR.x * far * big, AT.y + DIR.y * far * big, AT.z + DIR.z * far * big];
      this.dots.pin(FLASH, x, y, z, size * big, 1, turn);
      this.dots.pin(HEART, x, y, z, size * big, 1, turn + 0.5);
    }
  }

  /** The flash, and the smoke it leaves. */
  private bang(thing: THREE.Object3D, camera: THREE.Vector3): void {
    AT.copy(MUZZLE).applyMatrix4(thing.matrixWorld);
    DIR.set(0, 0, 1).applyQuaternion(thing.quaternion);
    const { x, y, z } = AT;
    const [dx, dy, dz] = [DIR.x, DIR.y, DIR.z];
    const { dots } = this;
    for (let i = 0; i < 16 * MANY; i++) { const v = rnd(5, 15); dots.spawn(SPIT, x, y, z, dx * v + rnd(-2.2, 2.2), dy * v + rnd(-1.6, 2), dz * v + rnd(-2.2, 2.2)); }
    // The wind takes it to one side, away from your line of sight, so whoever fired soon sees what they hit.
    const way = (camera.x - x) * -dz + (camera.z - z) * dx > 0 ? -1 : 1;
    const [lx, lz] = [-dz * way, dx * way];
    // Before your own eyes it stays at the muzzle, in front of the plants, and is grey rather than white.
    const own = Math.hypot(camera.x - x, camera.z - z) < 1.8;
    const [thin, slow] = own ? [0.5, 0.4] : [1, 1];
    for (let i = 0; i < 12 * MANY; i++) { const v = rnd(1, 5); const w = rnd(2.4, 6.4); dots.spawn(own ? HAZE : GUST, x, y, z, (dx * v + lx * w) * slow + rnd(-0.4, 0.4), dy * v * slow + rnd(0.3, 2.2), (dz * v + lz * w) * slow + rnd(-0.4, 0.4), 1, -1e3, rnd(0.09, 0.16), thin); }
    // It hangs over the place for ten seconds, where anybody can see it.
    for (let i = 0; i < 9 * MANY; i++) { const v = rnd(0, 4.4); const w = rnd(0.8, 8); dots.spawn(CLOUD, x + dx * 0.4 + lx * 0.3, y + dy * 0.4 + rnd(0.1, 0.4), z + dz * 0.4 + lz * 0.3, dx * v + lx * w, rnd(0.4, 1.7), dz * v + lz * w, 1, -1e3, 0.12 + i * 0.03); }
    AT.copy(PAN).applyMatrix4(thing.matrixWorld);
    for (let i = 0; i < 4; i++) dots.spawn(WHIFF, AT.x, AT.y, AT.z, rnd(-0.5, 0.5), rnd(0.8, 1.8), rnd(-0.5, 0.5), 1.8);
  }

  /** Where the ball went. */
  land(e: Extract<GameEvent, { type: 'shot' }>): void {
    const [dx, dy, dz] = [e.tx - e.x, e.ty - e.y, e.tz - e.z];
    const far = Math.hypot(dx, dy, dz) || 1;
    for (let d = 1.6; d < far - (e.hit >= 0 ? 2.2 : 0); d += 0.9 / MANY) this.dots.spawn(WAKE, e.x + (dx * d) / far, e.y - 0.2 + (dy * d) / far, e.z + (dz * d) / far, rnd(-0.1, 0.1), rnd(0, 0.15), rnd(-0.1, 0.1), 1, -1e3, d * 0.004);
    if (e.hit >= 0 || far > RANGE - 0.3) return;
    const floor = landHeight(e.tx, e.tz);
    const back = max(0.1, 0.15);
    const [x, y, z] = [e.tx - (dx / far) * back, e.ty - (dy / far) * back + 0.05, e.tz - (dz / far) * back];
    for (let i = 0; i < 9 * MANY; i++) this.dots.spawn(DIRT, x, y, z, rnd(-1.3, 1.3) - (dx / far) * 1.2, rnd(0.2, 1.6), rnd(-1.3, 1.3) - (dz / far) * 1.2);
    for (let i = 0; i < 9 * MANY; i++) this.dots.spawn(CRUMBS, x, y, z, rnd(-2.4, 2.4) - (dx / far) * 1.5, rnd(1, 3.6), rnd(-2.4, 2.4) - (dz / far) * 1.5, 1, floor);
  }
}
