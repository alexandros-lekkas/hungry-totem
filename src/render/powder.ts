/** Powder kegs, seen (sim/powder.ts): a spark that eats the fuse, a keg that swells faster and faster, and then round, clean smoke with fire inside it. */
import * as THREE from 'three';
import type { GameEvent, World } from '../sim/game';
import { landHeight } from '../sim/island';
import { BURN, TIP, burning } from '../sim/powder';
import type { Stage } from './effects';
import { Shape, look, type Particles } from './particles';
import { PLAIN } from './surface';

const { sin, cos, min, random, sqrt } = Math;
const TAU = Math.PI * 2;
const AT = new THREE.Vector3();

export const FIZZ = look(Shape.line, '#ffd98a', { bright: 1.5, life: [0.14, 0.32], size: [0.008, 0.015], drag: 3, gravity: 8, stretch: 0.35, glow: 1, lit: 0 });
export const WICK = look(Shape.glow, '#ffdf9a', { bright: 1.8, life: [0.05, 0.08], size: [0.2, 0.26], grow: 0.6, glow: 1, lit: 0, haze: 0.4 });
/** The end of a fuse that nobody has lit: a small warm point, from this far. The camera stands some metres behind its player. */
export const EMBERS = look(Shape.glow, '#ffb45e', { bright: 1.5, life: [0.05, 0.08], size: [0.15, 0.17], grow: 0.8, glow: 1, lit: 0, haze: 0.3 });
const GLIMMER = 13;
/** Red heat round the whole keg, so that nobody takes it for an ordinary one, from any side and from far away. */
const HEAT = look(Shape.glow, '#ff7a2e', { bright: 1.5, alpha: 0.8, life: [0.05, 0.08], size: [0.9, 1], grow: 0.4, glow: 1, lit: 0, haze: 0.3 });
export const WHIFF = look(Shape.smoke, '#8e9298', { alpha: 0.3, life: [0.6, 1.1], size: [0.06, 0.1], grow: 4, drag: 2, gravity: -0.8, lit: 0.6 });

export const FLASH = look(Shape.glow, '#ffe2a0', { bright: 2.4, life: [0.12, 0.16], size: [4.4, 5], grow: 1.5, glow: 1, lit: 0, haze: 0.2 });
/** Round balls of fire, bright inside and orange outside, gone before one can look at them. */
export const CORE = look(Shape.puff, '#ffe3a1', { bright: 1.9, life: [0.18, 0.3], size: [0.7, 1], grow: 2, drag: 5, glow: 1, lit: 0, haze: 0.3 });
export const FIRE = look(Shape.puff, '#ff8a2c', { bright: 1.5, life: [0.28, 0.5], size: [0.55, 0.95], grow: 2.2, drag: 5, gravity: -2, glow: 1, lit: 0, haze: 0.4 });
export const SMOKE = look(Shape.smoke, '#6d6f78', { alpha: 0.7, life: [0.5, 1.05], size: [0.45, 0.75], grow: 2.7, drag: 3.6, gravity: -0.7, lit: 0.8 });
export const COLUMN = look(Shape.smoke, '#585c68', { alpha: 0.45, life: [1.3, 2.3], size: [0.6, 1], grow: 2.8, drag: 1.7, gravity: -0.5, lit: 0.6 });
/** What is left of it for a while, for whoever looks from far away. */
export const PALL = look(Shape.smoke, '#8792a3', { alpha: 0.14, life: [5, 8], size: [0.8, 1.6], grow: 3.6, drag: 1.4, gravity: -0.05, lit: 0.6, haze: 0.6 });
const SHOCK = look(Shape.ring, '#ffe6bd', { alpha: 0.5, life: [0.3, 0.34], size: [0.8, 0.9], grow: 8, glow: 0.7, lit: 0 });
const DUST = look(Shape.puff, '#9d8f80', { alpha: 0.5, life: [0.6, 1.2], size: [0.3, 0.5], grow: 3, drag: 3, gravity: -0.2 });
export const SPIT = look(Shape.line, '#ffc65c', { bright: 1.6, life: [0.35, 0.9], size: [0.02, 0.04], drag: 1.6, gravity: 9, stretch: 0.22, glow: 1, lit: 0 });
const EMBER = look(Shape.glow, '#ff9a3c', { bright: 1.6, life: [1, 2.2], size: [0.05, 0.09], grow: 0.3, drag: 1.4, gravity: 2.2, glow: 1, lit: 0 });
const STAVE = look(Shape.chip, '#8a3a2c', { life: [1, 1.8], size: [0.09, 0.17], gravity: 15, drag: 0.5, spin: 12 });
const MANY = PLAIN ? 0.5 : 1;
const rnd = (a: number, b: number) => a + random() * (b - a);

export interface Glare { x: number; y: number; z: number; power: number; reach: number }

export class KegSmoke {
  /** Lamps of this moment, for view.ts: the fuse, and a blink of daylight. */
  readonly glare: Glare[] = [];
  private flashes: { x: number; y: number; z: number; age: number }[] = [];
  private due = 0;
  constructor(private dots: Particles) {}

  begin(): void {
    this.flashes.length = this.glare.length = 0;
  }

  update(world: World, { props, camera }: Stage, dt: number, time: number): void {
    this.glare.length = 0;
    for (const k of world.kegs ?? []) {
      const keg = props[k.prop];
      if (!keg) continue;
      keg.visible = !k.gone;
      if (!k.lit) keg.scale.setScalar(1);
      // Not lit yet: the end of the fuse glimmers for whoever comes near, so that nobody takes it for an ordinary keg.
      const away = k.gone || k.lit ? 99 : camera.position.distanceTo(keg.position);
      if (away > GLIMMER) continue;
      keg.updateMatrixWorld();
      const { x, y, z } = AT.set(...TIP).applyMatrix4(keg.matrixWorld);
      this.dots.pin(EMBERS, x, y, z, 0.85 + 0.15 * sin(time * 3.2 + k.prop), min(1, (GLIMMER - away) / 2.5) * (0.75 + 0.25 * sin(time * 3.2 + k.prop)));
    }
    for (const k of burning(world)) {
      const keg = props[k.prop];
      if (!keg) continue;
      const heat = 1 - min(1, k.left / BURN);
      // It breathes faster and faster. The square makes the last second a different thing from the first.
      const swell = (0.02 + 0.06 * heat * heat) * sin(TAU * (2.2 * (BURN - k.left) + 2.4 * (BURN - k.left) ** 2));
      keg.scale.set(1 + swell, 1 - swell * 0.7, 1 + swell);
      keg.updateMatrixWorld();
      const { x, y, z } = AT.set(...TIP).applyMatrix4(keg.matrixWorld);
      const flicker = 0.8 + 0.2 * sin(time * 47) * sin(time * 31);
      this.glare.push({ x, y: y + 0.35, z, power: (9 + 42 * heat * heat) * flicker, reach: 7.5 + 4 * heat });
      if (camera.position.distanceTo(AT) > 90) continue;
      this.dots.pin(WICK, x, y, z, (1 + 1.6 * heat) * flicker);
      // In time with the swelling.
      // Before it and not in it, or the staves would hide the light: whichever way it has rolled, one sees that it burns.
      const eye = AT.copy(camera.position).sub(keg.position);
      const near = min(0.6, eye.length() * 0.3);
      eye.setLength(near).add(keg.position);
      this.dots.pin(HEAT, eye.x, eye.y, eye.z, (0.75 + 0.75 * heat) * (1 + swell * 6), 0.35 + 0.65 * heat);
      this.due += dt * (35 + 75 * heat) * MANY;
      for (; this.due > 1; this.due--) {
        this.dots.spawn(FIZZ, x, y, z, rnd(-1.5, 1.5), rnd(0.9, 3), rnd(-1.5, 1.5), 1 + 0.5 * heat);
        if (random() < 0.25) this.dots.spawn(WHIFF, x, y + 0.04, z, rnd(-0.2, 0.2), rnd(0.4, 0.9), rnd(-0.2, 0.2));
      }
    }
    this.flashes = this.flashes.filter((f) => (f.age += dt) < 0.6);
    // A weak machine gets a blast of its own: a ball of fire, a little smoke and a few staves. No lamp, no ring, nothing as wide as the screen.
    if (!PLAIN) for (const f of this.flashes) this.glare.push({ x: f.x, y: f.y + 1.6, z: f.z, power: 130 * (1 - f.age / 0.6) ** 2.2, reach: 24 });
  }

  blast({ x, y, z }: Extract<GameEvent, { type: 'blast' }>): void {
    const { dots } = this;
    const floor = landHeight(x, z);
    const low = y - floor < 1.6;
    this.flashes.push({ x, y, z, age: 0 });
    dots.spawn(FLASH, x, y + 0.5, z, 0, 0, 0, PLAIN ? 0.45 : 1);
    if (low && !PLAIN) dots.spawn(SHOCK, x, floor + 0.12, z);
    /** Evenly over a dome, so that it is round from everywhere. */
    const dome = (n: number, turn: number, each: (dx: number, dy: number, dz: number, i: number) => void) => {
      const count = Math.ceil(n * MANY);
      for (let i = 0; i < count; i++) {
        const up = (i + 0.5) / count;
        const a = turn + i * 2.4;
        const out = sqrt(1 - up * up);
        each(sin(a) * out, up, cos(a) * out, i);
      }
    };
    const turn = random() * TAU;
    dome(6, turn, (dx, dy, dz) => dots.spawn(CORE, x + dx * 0.3, y + 0.2 + dy * 0.3, z + dz * 0.3, dx * 7, dy * 7, dz * 7));
    dome(14, turn + 1, (dx, dy, dz) => dots.spawn(FIRE, x + dx * 0.6, y + 0.1 + dy * 0.6, z + dz * 0.6, dx * rnd(9, 13), dy * rnd(9, 12), dz * rnd(9, 13), 1, -1e3, rnd(0, 0.05)));
    dome(15, turn + 2, (dx, dy, dz) => dots.spawn(SMOKE, x + dx, y + 0.2 + dy, z + dz, dx * rnd(8, 12), dy * rnd(7, 11), dz * rnd(8, 12), rnd(0.8, 1.2), -1e3, rnd(0.08, 0.16)));
    for (let i = 0; i < (PLAIN ? 2 : 8); i++) dots.spawn(COLUMN, x + rnd(-0.4, 0.4), y + 0.6, z + rnd(-0.4, 0.4), rnd(-0.7, 0.7), 2.4 + i * 1.1, rnd(-0.7, 0.7), 1, -1e3, 0.12 + i * 0.02);
    // A weak machine has enough to do in the seconds after it.
    if (!PLAIN) for (let i = 0; i < 9; i++) dots.spawn(PALL, x + rnd(-1.5, 1.5), y + rnd(0.8, 3), z + rnd(-1.5, 1.5), rnd(-1.6, 1.6), rnd(0.3, 1.4), rnd(-1.6, 1.6), 1, -1e3, 0.5 + i * 0.05);
    for (let i = 0; i < (PLAIN ? 8 : 26); i++) {
      const a = random() * TAU;
      const v = rnd(6, 16);
      dots.spawn(SPIT, x, y + 0.2, z, sin(a) * v, rnd(4, 14), cos(a) * v, 1, floor);
      if (i % 2 && !PLAIN) dots.spawn(EMBER, x, y + 0.4, z, sin(a) * v * 0.6, rnd(4, 10), cos(a) * v * 0.6, 1, floor, rnd(0, 0.1));
      if (i % 2) dots.spawn(STAVE, x, y + 0.2, z, cos(a) * v * 0.6, rnd(5, 11), -sin(a) * v * 0.6, 1, floor);
    }
    if (low && !PLAIN) for (let i = 0; i < 12; i++) {
      const a = turn + (i / 12) * TAU;
      dots.spawn(DUST, x + sin(a) * 1.2, floor + 0.25, z + cos(a) * 1.2, sin(a) * rnd(7, 10), 0.5, cos(a) * rnd(7, 10), 1, floor);
    }
  }
}
