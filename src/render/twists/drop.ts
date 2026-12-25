/** The crate that comes down on a parachute, and the light of the cake. */
import * as THREE from 'three';
import { GONE, type World } from '../../sim/game';
import { landHeight } from '../../sim/island';
import { twistOf } from '../../sim/twists';
import { CRATE, CRUMBS, FALL, PLANE, circling, landed, type Drop } from '../../sim/twists/drop';
import { GLOW_MAP, uncut } from '../sky';
import type { Night, Spark } from './index';
import { makeChute, makeCrate, makePlane } from './crate';

const RED = new THREE.Color('#ff3b22');
const CANDLE = new THREE.Color('#ffb45a');
const WHITE = new THREE.Color('#fff3dc');
const H = CRATE.half;
/** Until it drops something it flies so high, and is drawn no further off than this: the camera sees 150 m. */
const HIGH = 85;
const DRAWN = 135;

/** Bits of cake lying behind whoever ate it all. */
const MOST = 300;
/** Cream, sponge, cream, icing. */
const BITS = ['#fff4e2', '#e3b06c', '#fff4e2', '#ff9db4'].map((c) => new THREE.Color(c));

export class DropScene implements Night {
  readonly root = new THREE.Group();
  /** For the lamps of view.ts. */
  spark?: Spark;
  private crate = makeCrate();
  private chute = makeChute();
  private plane = makePlane();
  private lamp = new THREE.Sprite(uncut(new THREE.SpriteMaterial({ map: GLOW_MAP, color: RED, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }), 0.7));
  /** One red and one white, seen from everywhere. */
  private blinks = [RED, WHITE].map((color) => new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW_MAP, color: color.clone().multiplyScalar(5), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })));
  private clock = 0;
  private crumbs = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.045, 1), new THREE.MeshStandardMaterial({ roughness: 0.95 }), MOST);
  private fallen = 0;
  private last?: { x: number; z: number };
  private sprung = 0;
  private from = 0;

  constructor(world: World) {
    this.root.add(this.crate.root, this.chute, this.plane, this.lamp, this.crumbs, ...this.blinks);
    this.crumbs.count = 0;
    this.crumbs.frustumCulled = false;
    this.crumbs.receiveShadow = true;
    // Whoever comes back to an open crate finds it open.
    if (twistOf(world, 'drop')!.open >= 1) this.sprung = 1;
    this.from = world.map;
    this.hide();
  }

  private hide(): void {
    for (const o of this.root.children) o.visible = false;
    this.spark = undefined;
  }

  /** It circles far out before it comes, where it is heard. */
  private circle(world: World, camera: THREE.Camera, dt: number, time: number): void {
    // A guest's clock moves in steps.
    this.clock += dt;
    this.clock = Math.abs(world.time - this.clock) > 0.5 ? world.time : this.clock + (world.time - this.clock) * 0.05;
    const now = this.clock;
    if (world.phase !== 'play' || world.sailing > 0 || now > PLANE) return;
    const [at, next] = [circling(now), circling(now + 0.5)];
    const { plane, blinks } = this;
    plane.position.set(at.x, HIGH, at.z).sub(camera.position);
    const near = Math.min(1, DRAWN / plane.position.length());
    plane.position.multiplyScalar(near).add(camera.position);
    plane.scale.setScalar(near * 2.2);
    plane.rotation.set(0, Math.atan2(next.x - at.x, next.z - at.z), 0.12);
    plane.children[0].rotation.z = time * 40;
    plane.visible = true;
    // It leaves before it comes in low.
    const there = Math.min(1, Math.max(0, (PLANE - 4 - now) / 4));
    for (const [i, b] of blinks.entries()) {
      const beat = (now * 0.9 + i * 0.5) % 1;
      b.visible = there > 0;
      b.position.copy(plane.position);
      b.position.y += (i ? 2.2 : -1.6) * near;
      b.scale.setScalar(i ? 20 : 26);
      b.material.opacity = there * (beat < 0.22 ? 1 : Math.max(0.1, 1 - (beat - 0.22) * 4));
    }
  }

  /** Six bits every step or so, while they last. */
  private crumble(world: World, t: Drop): void {
    const p = t.ate === undefined ? undefined : world.players[t.ate];
    this.crumbs.visible = this.fallen > 0;
    if (!p || p.status !== 'up' || p.hiding >= 0 || world.time > (t.since ?? 0) + CRUMBS) return;
    if (this.last && Math.hypot(p.x - this.last.x, p.z - this.last.z) < 1.1) return;
    // Not while they swim.
    this.last = { x: p.x, z: p.z };
    if (landHeight(p.x, p.z) < 0 || Math.abs(p.y - landHeight(p.x, p.z)) > 0.6) return;
    const o = new THREE.Object3D();
    for (let i = 0; i < 6 && this.fallen < MOST; i++, this.fallen++) {
      const n = this.fallen;
      const [a, r] = [n * 2.4, 0.12 + ((n * 7) % 5) * 0.075];
      const [x, z] = [p.x + Math.cos(a) * r, p.z + Math.sin(a) * r];
      o.position.set(x, landHeight(x, z) + 0.03, z);
      o.rotation.set(n, n * 1.7, 0);
      // Cream lies flat, sponge does not.
      const big = 0.7 + ((n * 3) % 4) * 0.28;
      o.scale.set(big * 1.2, big * (n % 2 ? 0.9 : 0.45), big);
      o.updateMatrix();
      this.crumbs.setMatrixAt(n, o.matrix);
      this.crumbs.setColorAt(n, BITS[n % 4]);
    }
    this.crumbs.count = this.fallen;
    this.crumbs.instanceMatrix.needsUpdate = true;
    if (this.crumbs.instanceColor) this.crumbs.instanceColor.needsUpdate = true;
  }

  update(world: World, camera: THREE.Camera, dt: number, time: number): void {
    const t = twistOf(world, 'drop');
    if (!t?.at) {
      this.hide();
      if (t) this.circle(world, camera, dt, time);
      return;
    }
    for (const b of this.blinks) b.visible = false;
    this.plane.scale.setScalar(1);
    const { at } = t;
    this.crumble(world, t);
    const left = t.lands - world.time;
    const down = landed(t, world.time);
    // Over the trees and away, low enough to duck.
    const way = (this.from % 63) / 10;
    const gone = (FALL - left - 1.5) * 34;
    this.plane.visible = left > FALL - 9 && left <= FALL;
    if (this.plane.visible) {
      this.plane.position.set(at.x + Math.sin(way) * gone, at.y + 44, at.z + Math.cos(way) * gone);
      this.plane.rotation.set(0, way, Math.sin(time * 1.3) * 0.06);
      this.plane.children[0].rotation.z = time * 40;
    }
    const high = down ? 0 : Math.max(0, left) * 2.35;
    const sway = down ? 0 : Math.sin(world.time * 1.25);
    const { root, walls, lid } = this.crate;
    root.visible = left < FALL - 1.5;
    root.position.set(at.x + sway * Math.min(1, high * 0.1), at.y + high, at.z);
    root.rotation.set(0, 0, down ? 0 : -sway * 0.12);
    this.sprung += ((t.open >= 1 ? 1 : 0) - this.sprung) * (1 - Math.exp(-9 * dt));
    // It strains more the nearer it is.
    const k = this.sprung;
    lid.rotation.x = -k * 3.05 - (t.open > 0 && t.open < 1 ? Math.abs(Math.sin(time * 19)) * 0.05 * t.open : 0);
    // Thrown over the back, where it lies.
    lid.position.set(0, 0.99 * (1 - k) + Math.sin(k * Math.PI) * 0.9 + k * 0.14, -H - 0.02 - k * 1.05);
    for (const wall of walls) wall.rotation.x = Math.min(1, k * 1.25) * 1.5;
    // The cloth settles beside it.
    const fell = down ? Math.min(1, (world.time - t.lands) / 1.6) : 0;
    this.chute.visible = root.visible;
    this.chute.position.set(root.position.x + fell * 3.1, root.position.y + 1.1 - fell * 1.02, root.position.z + fell * 1.5);
    this.chute.rotation.set(fell * 0.12, 0, down ? fell * -0.1 : -sway * 0.16);
    this.chute.scale.set(1 + fell * 0.1, 1 - fell * 0.86, 1 + fell * 0.1);
    this.chute.children[0].visible = fell < 0.3;
    const lit = root.visible && t.open < 1;
    const beat = 0.62 + 0.38 * Math.max(0, Math.sin(time * (t.open > 0 ? 9 : 3.2)));
    this.lamp.visible = lit;
    if (!lit) {
      // The candles light whoever carries it.
      const cake = world.items.find((i) => i.kind === 'cake');
      const by = cake && world.players[cake.holder];
      const at = cake && cake.holder !== GONE && cake.lost <= 0 ? by ?? cake : undefined;
      this.spark = at && { x: at.x, y: at.y + (by ? 1.5 : 0.75), z: at.z, power: 4.5 + Math.sin(time * 11) * 0.4, color: CANDLE };
      return;
    }
    this.lamp.position.set(root.position.x, root.position.y + 1.32, root.position.z);
    // The mist spreads it instead of swallowing it, so it shows between the trees from far off.
    const d = camera.position.distanceTo(this.lamp.position);
    this.lamp.scale.setScalar(Math.min(9, 0.9 + d * 0.05));
    this.lamp.material.opacity = beat * 0.85;
    this.spark = { x: this.lamp.position.x, y: this.lamp.position.y + 0.25, z: this.lamp.position.z, power: 7 * beat, color: RED };
  }
}
