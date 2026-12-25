/** The boar asleep, stirring, getting up, pawing the ground, running, dizzy and eating. */
import * as THREE from 'three';
import type { World } from '../../sim/game';
import { landHeight } from '../../sim/island';
import { twistOf } from '../../sim/twists';
import { RISE, beastAt } from '../../sim/twists/beast';
import { GLOW_MAP } from '../sky';
import { makeBoar } from './boar';
import type { Night, Spark } from './index';

const { sin, cos, abs, max, min, PI } = Math;
const turnTo = (a: number, b: number) => Math.atan2(sin(b - a), cos(b - a));

export class BeastScene implements Night {
  readonly root = new THREE.Group();
  spark?: Spark;
  private boar = makeBoar();
  private breath = [0, 1].map(() => new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW_MAP, color: '#c9d6e6', transparent: true, opacity: 0, depthWrite: false })));
  /** 1 lying, 0 standing. */
  private low = 1;
  private nod = 0.5;
  private open = 0;
  private yaw?: number;
  private stride = 0;
  private legs = [0, 0, 0, 0];
  private slope = 0;

  constructor() {
    this.root.add(this.boar.root, ...this.breath);
    this.boar.root.rotation.order = 'YXZ';
    this.root.visible = false;
  }

  update(world: World, camera: THREE.Camera, dt: number, time: number): void {
    const t = twistOf(world, 'beast');
    const p = t && beastAt(t, world.time);
    // Farther off the mist has it.
    this.root.visible = !!p && Math.hypot(camera.position.x - p.x, camera.position.z - p.z) < 80;
    if (!t || !p) return;
    const { root, body, head, ears, legs, tail, eyes } = this.boar;
    const past = world.time - t.since;
    const ease = (rate: number) => 1 - Math.exp(-rate * dt);
    const lying = t.mode === 'sleep' || t.mode === 'stir';
    // It heaves itself up behind first.
    const low = lying ? 1 : t.mode === 'rise' ? 1 - min(1, past / (RISE * 0.7)) : 0;
    this.low += (low - this.low) * ease(lying ? 3 : 10);
    const runs = t.mode === 'run';
    const walks = t.mode === 'walk';
    const moving = (runs || walks) && past * t.speed < Math.hypot(t.to.x - t.at!.x, t.to.z - t.at!.z) + 0.1;
    if (moving) this.stride += dt * (runs ? 15 : 6);
    this.yaw ??= t.yaw;
    this.yaw += turnTo(this.yaw, t.yaw) * ease(t.mode === 'paw' ? 7 : 4);

    // Asleep: a slow swell of the whole back, 4.6 seconds like the snoring.
    const snore = (world.time / 4.6) * PI * 2;
    const swell = t.mode === 'sleep' ? 0.5 + 0.5 * sin(snore) : 0.3;
    body.scale.set(1 + swell * 0.05 * this.low, 1 + swell * 0.075 * this.low, 1);
    const gallop = runs && moving ? 1 : 0;
    const ground = landHeight(p.x, p.z);
    const [s, c] = [sin(this.yaw), cos(this.yaw)];
    const tilt = Math.atan2(landHeight(p.x + s * 0.9, p.z + c * 0.9) - landHeight(p.x - s * 0.9, p.z - c * 0.9), 1.8);
    this.slope += (tilt - this.slope) * ease(9);
    root.position.set(p.x, ground - this.low * 0.42 + gallop * abs(sin(this.stride * 0.5)) * 0.22, p.z);
    const shake = t.mode === 'daze' ? sin(time * 9) * 0.1 * max(0, 1 - past / 1.7) : 0;
    root.rotation.set(-this.slope + gallop * sin(this.stride * 0.5 + 0.6) * 0.13 + (t.mode === 'paw' ? 0.07 : 0) - (t.mode === 'rise' ? 0.14 * sin(min(1, past / RISE) * PI) * -1 : 0), this.yaw, shake + sin(time * 0.7) * 0.01);

    // Head down for sleeping, eating and charging, up for listening. Thrown up with the roar.
    const roar = t.mode === 'rise' && past > 0.55 ? sin(min(1, (past - 0.55) / 0.85) * PI) : 0;
    const nod = t.mode === 'sleep' ? 0.38 + swell * 0.05 : t.mode === 'stir' ? -0.12 : t.mode === 'eat' ? 0.78 + sin(time * 8) * 0.09 : t.mode === 'paw' || runs ? 0.42 : t.mode === 'walk' ? 0.35 + sin(this.stride) * 0.05 : -0.08 - roar * 0.55;
    this.nod += (nod - this.nod) * ease(t.mode === 'stir' ? 6 : 9);
    head.rotation.set(this.nod, t.mode === 'look' ? sin(past * 2.4) * 0.45 : t.mode === 'daze' ? sin(time * 13) * 0.3 * max(0, 1 - past / 1.5) : 0, 0);
    head.position.y = 1.12 - this.low * 0.14;
    const twitch = t.mode === 'stir' || t.mode === 'look' ? sin(time * 17) * 0.22 * (sin(time * 2.3) > 0.2 ? 1 : 0) : 0;
    ears.forEach((ear, i) => ear.rotation.set(runs ? -0.7 : lying && t.mode === 'sleep' ? -0.35 : 0, 0, (i ? 1 : -1) * (-0.15 + twitch)));
    tail.rotation.z = sin(time * (runs ? 16 : 3)) * (t.mode === 'sleep' ? 0.05 : 0.4);

    // One eye first, then both. They shine.
    this.open += ((t.mode === 'sleep' ? 0 : 1) - this.open) * ease(7);
    eyes.forEach((eye, i) => {
      const open = t.mode === 'stir' && i ? 0 : this.open;
      eye.scale.set(1, max(0.03, open * (t.mode === 'paw' || runs ? 0.62 : 0.85)), 0.7);
      eye.visible = open > 0.08;
    });

    legs.forEach((leg, i) => {
      const front = i < 2;
      let swing = moving ? sin(this.stride * (runs ? 0.5 : 1) + (runs ? (front ? 0 : 2.4) + (i % 2) * 0.5 : (i % 2 ? PI : 0) + (front ? 0 : PI))) * (runs ? 0.95 : 0.4) : 0;
      if (t.mode === 'paw' && i === 0) swing = -0.25 + max(0, sin(past * 15)) * 0.95;
      this.legs[i] += (swing - this.legs[i]) * ease(22);
      // Folded away under it.
      leg.rotation.x = this.legs[i] + this.low * (front ? -1.25 : 1.2);
      leg.position.y = 0.84 + this.low * 0.02;
    });

    // Its breath hangs in the cold air, slow while it sleeps, in jets before it charges.
    const beat = t.mode === 'sleep' ? (world.time % 4.6) / 4.6 : t.mode === 'paw' || t.mode === 'look' ? (past * 1.6) % 1 : 1;
    const from = head.localToWorld(new THREE.Vector3(0, -0.2, 1.15));
    this.breath.forEach((b, i) => {
      const k = beat * (t.mode === 'sleep' ? 1.8 : 1.1);
      const side = i ? 1 : -1;
      b.visible = k < 1;
      if (!b.visible) return;
      b.position.set(from.x + (s * 0.6 + c * side * 0.25) * k, from.y + (t.mode === 'sleep' ? 0.55 : -0.1) * k, from.z + (c * 0.6 - s * side * 0.25) * k);
      b.scale.setScalar(0.25 + k * 0.85);
      b.material.opacity = 0.34 * sin(min(1, k * 1.15) * PI);
    });
  }
}
