/** Firecrackers as they are seen: the string, the fuse in the hand, and every bang of it on the ground. */
import * as THREE from 'three';
import { BANGS, BANG_AT, bangs, banging } from '../sim/crackers';
import { numberOf, running } from '../sim/gadgets';
import type { Item, World } from '../sim/game';
import { landHeight } from '../sim/island';
import type { OnBelt } from './belt';
import type { Stage } from './effects';
import { join, shape, smooth, tube } from './kit';
import { Shape, look, type Particles } from './particles';
import { SMOOTH, WORN } from './patterns';
import { PLAIN } from './surface';
import { inFist } from './toyhand';
import { holds } from './toyholds';

const { sin, cos, max, random, PI } = Math;
const rnd = (a: number, b: number) => a + random() * (b - a);
const MANY = PLAIN ? 0.5 : 1;
/** Rings of small red tubes round a cord, the lowest first: they go off from below. */
const [RINGS, EACH, HIGH] = [6, 5, 0.42];
/** The end of the fuse, below. */
const WICK = new THREE.Vector3(0.05, 0.02, 0.06);

let whole: THREE.BufferGeometry | undefined;
function geometry(): THREE.BufferGeometry {
  if (whole) return whole;
  const parts: THREE.BufferGeometry[] = [];
  for (let r = 0; r < RINGS; r++) for (let i = 0; i < EACH; i++) {
    const a = ((i + (r % 2) * 0.5) / EACH) * PI * 2;
    const y = 0.075 + r * 0.047;
    const red = (r + i) % 3 ? '#d8322b' : '#b3211f';
    const lean: [number, number, number] = [0.62, a, 0];
    const at = (up: number): [number, number, number] => {
      const v = new THREE.Vector3(0, up, 0).applyEuler(new THREE.Euler(0.62, 0, 0)).add(new THREE.Vector3(0, 0, 0.04)).applyAxisAngle(new THREE.Vector3(0, 1, 0), a);
      return [v.x, v.y + y, v.z];
    };
    const place = (up: number) => ({ at: at(up), turn: [0, 0, 0] as [number, number, number] });
    const turned = (g: THREE.BufferGeometry) => g.rotateX(lean[0]).rotateY(a);
    // The upper end of each leans to the cord, the lower one stands out.
    parts.push(shape(turned(tube(0.0185, 0.0185, 0.088, 7)), red, SMOOTH, place(0)), shape(turned(tube(0.0198, 0.0198, 0.014, 7)), '#f0b63c', SMOOTH, place(-0.03)));
  }
  const rings = parts.splice(0);
  // What stays to the end: the cord, a gold paper on top, the loop one holds it by, and the fuse.
  parts.push(
    shape(tube(0.012, 0.012, HIGH - 0.03, 6), '#8a6a45', WORN, { at: [0, HIGH / 2 + 0.01, 0] }),
    shape(tube(0.034, 0.046, 0.05, 8), '#f0b63c', SMOOTH, { at: [0, 0.352, 0] }),
    shape(new THREE.TorusGeometry(0.026, 0.008, 5, 10), '#8a6a45', WORN, { at: [0, HIGH + 0.012, 0] }),
    shape(tube(0.006, 0.006, 0.09, 5), '#cbbfa5', WORN, { at: [0.025, 0.045, 0.03], turn: [0.7, 0, -0.55] }),
  );
  return (whole = join([...parts, ...rings]));
}
const make = (): THREE.Object3D => {
  // Its own copy, for what is left of it gets less.
  const mesh = new THREE.Mesh(geometry().clone(), smooth);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
};
const ring = (): number => {
  const one = shape(tube(0.0185, 0.0185, 0.088, 7), '#fff').attributes.position.count + shape(tube(0.0198, 0.0198, 0.014, 7), '#fff').attributes.position.count;
  return one * EACH;
};
let perRing = 0;

holds('crackers', {
  // Away from the face, and it dangles.
  hand: [0.33, 0.04, 0.3], elbow: 1, own: [0.3, -0.12, 0.72], grip: [0, 0.405, 0], size: 1, ownSize: 0.8, throws: true, hangs: true,
  turn: (p, t) => [0.12 * sin(t * 7.3) - 0.02 * p.speed, 0, 0.1 * sin(t * 5.9 + 1)],
});
const AT = new THREE.Vector3();
/** Where the fuse burns in somebody's hand, for the sparks. */
const wicks = new Map<number, THREE.Vector3>();
export const CRACKERS_WORN: OnBelt = {
  make, belt: 0.72,
  place(thing, person, p, _dt, time) {
    inFist('crackers', thing, person, p, time);
    thing.updateMatrixWorld(true);
    wicks.set(p.id, (wicks.get(p.id) ?? new THREE.Vector3()).copy(WICK).applyMatrix4(thing.matrixWorld));
  },
};

// --- What comes out ------------------------------------------------------------------------------------------------
const FLASH = look(Shape.burst, '#ff8f2e', { bright: 1.7, life: [0.07, 0.1], size: [0.42, 0.7], grow: 1.6, glow: 0.9, lit: 0, haze: 0.4 });
const HEART = look(Shape.burst, '#ffe9a8', { bright: 2.1, life: [0.06, 0.09], size: [0.24, 0.36], grow: 1.5, glow: 1, lit: 0, haze: 0.3 });
const SPIT = look(Shape.line, '#ffc65c', { bright: 1.6, life: [0.18, 0.5], size: [0.006, 0.012], drag: 2.4, gravity: 9, stretch: 1.1, glow: 1, lit: 0 });
const FIZZLE = look(Shape.line, '#ffd98a', { bright: 1.6, life: [0.12, 0.3], size: [0.0028, 0.005], drag: 3, gravity: 8, stretch: 1, glow: 1, lit: 0 });
const TIP = look(Shape.glow, '#ffdf9a', { bright: 1.8, life: [0.05, 0.08], size: [0.09, 0.15], grow: 0.6, glow: 1, lit: 0 });
const PAPER = look(Shape.chip, '#d8322b', { life: [1.2, 2.2], size: [0.018, 0.034], gravity: 4, drag: 2.2, spin: 14 });
const SMOKE = look(Shape.smoke, '#93979d', { alpha: 0.4, life: [0.9, 1.9], size: [0.18, 0.3], grow: 5, drag: 2, gravity: -0.25, lit: 0.7 });

export class CrackerPlay {
  private clocks = new Map<number, number>();
  private flash = 0;
  private due = 0;
  /** What it throws on the trees, for view.ts. */
  readonly glare: { x: number; y: number; z: number; power: number }[] = [];
  constructor(private dots: Particles) {}

  update(world: World, { items, camera }: Stage, dt: number): void {
    this.flash *= Math.exp(-22 * dt);
    this.glare.length = 0;
    const lit = numberOf('crackers');
    for (const p of world.players) {
      if (p.using !== lit) { wicks.delete(p.id); continue; }
      const at = wicks.get(p.id);
      if (at) this.fizz(at, dt);
      this.glare.push({ x: p.x + sin(p.aim) * 0.6, y: p.y + 1.1, z: p.z + cos(p.aim) * 0.6, power: 3 + random() * 2 });
    }
    for (const i of world.items) {
      if (i.kind !== 'crackers') continue;
      const thing = items[i.id] as THREE.Mesh | undefined;
      if (!thing) continue;
      const on = running(i);
      const g = thing.geometry;
      const left = on ? this.clock(i, dt) : BANGS;
      perRing ||= ring();
      // The rings that have gone off are gone.
      const less = Math.round((1 - max(0, Math.min(1, left / BANGS))) * RINGS) * perRing;
      const first = g.attributes.position.count - RINGS * perRing;
      this.cut(g, first, less);
      if (!on) { this.clocks.delete(i.id); continue; }
      thing.updateMatrixWorld(true);
      if (left > BANGS) { this.fizz(AT.copy(WICK).applyMatrix4(thing.matrixWorld), dt); continue; }
      const far = Math.hypot(camera.position.x - i.x, camera.position.z - i.z);
      if (this.now && far < 130) for (let n = 0; n < Math.min(2, this.now); n++) this.bang(thing.position.x, thing.position.y + 0.12, thing.position.z, far);
      if (this.flash > 0.02) this.glare.push({ x: thing.position.x, y: thing.position.y + 0.9, z: thing.position.z, power: 62 * this.flash });
    }
  }

  /** Bangs in this very picture. */
  private now = 0;
  /** Twenty words a second are too few for this. Between them a clock of its own runs on. */
  private clock(i: Item, dt: number): number {
    const was = this.clocks.get(i.id) ?? i.stuck + dt;
    let left = was - dt;
    if (Math.abs(left - i.stuck) > 0.2) left = i.stuck;
    this.clocks.set(i.id, left);
    this.now = banging(i) || left <= BANGS ? bangs(Math.min(was, BANGS + 1e-6), left) : 0;
    return left;
  }

  private cut(g: THREE.BufferGeometry, first: number, less: number): void {
    // The cord comes first in the list and stays. The rings are left out from the lowest on.
    g.clearGroups();
    if (g.userData.less === less) return;
    g.userData.less = less;
    const p = g.attributes.position as THREE.BufferAttribute;
    const full = (g.userData.full ??= (p.array as Float32Array).slice()) as Float32Array;
    const now = p.array as Float32Array;
    now.set(full);
    now.fill(0, first * 3, (first + less) * 3);
    p.needsUpdate = true;
  }

  private fizz({ x, y, z }: THREE.Vector3, dt: number): void {
    this.dots.pin(TIP, x, y, z, 0.1 + rnd(0, 0.05), 1, rnd(0, 6));
    this.due += dt * 70 * MANY;
    for (; this.due > 1; this.due--) this.dots.spawn(FIZZLE, x, y, z, rnd(-1.1, 1.1), rnd(-0.2, 1.8), rnd(-1.1, 1.1));
  }

  private bang(x: number, y: number, z: number, far: number): void {
    const { dots } = this;
    this.flash = 1;
    const [px, py, pz] = [x + rnd(-0.28, 0.28), y + rnd(0, 0.3), z + rnd(-0.28, 0.28)];
    dots.spawn(FLASH, px, py, pz);
    dots.spawn(HEART, px, py, pz);
    if (far > 70) return;
    const floor = landHeight(x, z);
    for (let i = 0; i < 14 * MANY; i++) { const a = rnd(0, PI * 2); const v = rnd(1.5, 6.5); dots.spawn(SPIT, px, py, pz, cos(a) * v, rnd(0.6, 5), sin(a) * v, 1, floor); }
    if (far > 35) return;
    for (let i = 0; i < 4 * MANY; i++) dots.spawn(PAPER, px, py, pz, rnd(-1.8, 1.8), rnd(1.2, 3.4), rnd(-1.8, 1.8), 1, floor);
    if (random() < 0.6 * MANY) dots.spawn(SMOKE, px, py, pz, rnd(-0.5, 0.5), rnd(0.2, 0.8), rnd(-0.5, 0.5));
  }
}
/** For tests: that every bang is seen once. */
export const ALL = BANG_AT.length;
