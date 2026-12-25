/**
 * How the totem swallows him (sim/meal.ts): it leaps from somebody's arms, stands there as tall as he is, he goes in head first,
 * it shuts, and the ground takes it. Over there it comes up beside him. Only drawn, from `Player.under` and where the totem stands.
 */
import * as THREE from 'three';
import type { Player, World } from '../sim/game';
import { MOVED, OPENS } from '../sim/bored';
import { CHEWS, SMELLS, lying, swallowing } from '../sim/meal';
import { Motion } from './motion';
import type { Person } from './person';
import { GLOW_MAP, uncut } from './sky';

const { sin, cos, min, max, atan2, hypot, exp, PI } = Math;
const step = (a: number, b: number, t: number) => { const k = min(1, max(0, (t - a) / (b - a))); return k * k * (3 - 2 * k); };
/** So much larger is the stone while it eats, and how high its mouth is then. */
const GREAT = 2.3;
const HIGH = 0.3 * GREAT;
/** Its mouth, wider than for any other food. */
const WIDE = 2.3;
/** Lying, his feet are this far from the stone. At the end so far. */
const [LIES, IN] = [2.35, 0.35];
/** He starts to slide, his boots are in, it shuts, it sinks. */
const [SLIDES, GONE, SINKS] = [0.2, 0.78, 0.88];

export class Gulp {
  readonly root = new THREE.Group();
  /** His eyes shine through the hood while he lies there and until his head is in, so that everybody sees who it is. */
  readonly eyes = new THREE.Sprite(uncut(new THREE.SpriteMaterial({ map: GLOW_MAP, color: '#e8f0ff', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }), 0.9));
  /** Where the hole in the ground belongs. */
  mouth?: { x: number; y: number; z: number };
  private t = -1;
  private side = 0;
  private home: THREE.Object3D | null = null;
  private hands = new THREE.Vector3();
  private leapt = false;
  private hungry = 0;
  private throat = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.36, 0.42), new THREE.MeshBasicMaterial({ color: '#0b0505', fog: false, side: THREE.BackSide }));

  constructor() {
    this.root.rotation.order = 'YXZ';
    this.root.name = 'gulp';
    this.eyes.renderOrder = 4;
    this.eyes.scale.setScalar(0.8);
    this.eyes.visible = false;
    // All dark in there, or the gap would show stone. Hollow: he slides into it whole, and is not cut to pieces.
    this.throat.position.set(0, 0.29, 0.12);
    this.throat.visible = false;
  }

  /** Before anybody is drawn. */
  step(world: World, idol: THREE.Object3D, dt: number): void {
    const k = swallowing(world);
    const t = world.items.find((i) => i.kind === 'totem');
    if (k && t && this.t < 0) {
      this.t = k.under;
      this.mouth = { x: t.x, y: t.y - 0.1, z: t.z };
      this.side = hypot(k.x - t.x, k.z - t.z) > 0.3 ? atan2(k.x - t.x, k.z - t.z) : k.yaw;
      this.hands.copy(idol.position);
      this.leapt = true;
    } else if (this.t >= 0) {
      this.t = k ? this.t + dt * CHEWS + (k.under - this.t) * 0.06 : -1;
    }
    if (!world.players.some((p) => p.under > 0)) this.mouth = undefined;
  }

  /** What somebody close by must see of it: where he lies before the totem in their arms, and then the stone that eats. */
  watched(world: World, p: Player | undefined): { x: number; z: number } | undefined {
    if (!p || p.role === 'killer' || p.status !== 'up') return undefined;
    if (this.t >= 0 && this.mouth) return this.t < MOVED && hypot(this.mouth.x - p.x, this.mouth.z - p.z) < 9 ? this.mouth : undefined;
    const prey = world.items[p.carry]?.kind === 'totem' && !world.lesson ? lying(world) : undefined;
    return prey && hypot(prey.x - p.x, prey.z - p.z) < 4.5 ? prey : undefined;
  }

  /** Once he is drawn. `seen`: somebody with the totem is close, or it eats him already. */
  shine(person: Person, seen: boolean, dt: number, time: number): void {
    const { material } = this.eyes;
    const want = seen && !person.first && person.root.visible && this.t < 0.42 ? 0.5 + 0.08 * sin(time * 5) : 0;
    material.opacity += (want - material.opacity) * (1 - exp(-9 * dt));
    this.eyes.visible = material.opacity > 0.02;
    if (this.eyes.visible) person.root.getObjectByName('eyes')?.getWorldPosition(this.eyes.position);
  }

  /** Also when a match is left in the middle of it: he goes back to the others, or he would stand on the next island. */
  clear(): void {
    if (this.root.children.length) this.home?.add(...this.root.children);
    this.throat.removeFromParent();
    this.eyes.visible = false;
    this.eyes.material.opacity = 0;
    this.t = -1;
    this.mouth = undefined;
    this.leapt = false;
    this.throat.visible = false;
  }

  /** Draws him on his way in. False: he is as the match says. */
  play(p: Player, person: Person, dt: number, time: number): boolean {
    if (p.role !== 'killer') return false;
    if (this.t < 0 || !this.mouth || person.first) {
      if (this.home) {
        if (person.root.parent === this.root) this.home.add(person.root);
        person.moved(p);
        this.home = null;
      }
      return false;
    }
    const { t, side, mouth, root } = this;
    // Stretched out he runs on the spot: nothing else kicks as well. Up is towards the stone.
    const kicks = { ...p, x: 0, y: 0, z: 0, yaw: 0, aim: 0, vx: 0, vy: 0, vz: 5, speed: 5, limp: 0, stun: 0, windup: 0, under: 0, grounded: true };
    const { ground } = Motion;
    Motion.ground = () => 0;
    if (person.root.parent !== root) {
      this.home = person.root.parent;
      root.add(person.root);
      person.moved(kicks);
      // Out of the way he lay at once: the stone lands on him just now.
      for (let i = 0; i < 6; i++) person.update(kicks, 0.1, time);
    }
    // Slowly at first, and the boots go with a jerk.
    const k = min(1, max(0, (t - SLIDES) / (GONE - SLIDES))) ** 1.6;
    const far = LIES + (IN - LIES) * k;
    root.position.set(mouth.x + sin(side) * far, mouth.y + 0.35 + (HIGH - 0.35) * step(0.02, 0.2, t) + 0.05 * sin(t * 40) * k, mouth.z + cos(side) * far);
    // On his back, his feet a little higher the further he is in.
    root.rotation.set(-PI / 2 - 0.3 * k, side, 0.1 * sin(t * 26));
    // His head stays inside the stone, however much of him is in there.
    root.scale.set(1 - 0.28 * k, min(1, (far + 0.75) / 2.3), 1 - 0.28 * k);
    root.updateMatrixWorld(true);
    person.update(kicks, dt * 1.6, time);
    Motion.ground = ground;
    person.root.visible = t < GONE;
    return true;
  }

  /** The stone itself, after it was put where the match says. How far its mouth is open, or nothing: as ever. */
  stone(world: World, idol: THREE.Object3D, dt: number, time: number): number | undefined {
    this.throat.visible = false;
    const item = world.items.find((i) => i.kind === 'totem');
    if (!item) return undefined;
    const { t, mouth } = this;
    if (t >= 0 && mouth) {
      const up = step(0, 0.2, t);
      idol.position.set(mouth.x, mouth.y, mouth.z);
      if (up < 1) idol.position.lerp(this.hands, 1 - up).setY(idol.position.y + 0.7 * sin(PI * up));
      idol.position.y -= 3 * step(SINKS, MOVED - 0.02, t) ** 1.5;
      idol.rotation.set(-0.16 * sin(PI * min(1, t / GONE)), this.side, 0);
      idol.scale.setScalar(1 + (GREAT - 1) * up);
      // Shut at a blow, and it swallows once.
      const gulps = t > GONE ? sin(PI * min(1, (t - GONE) / (SINKS - GONE))) : 0;
      idol.scale.set(idol.scale.x * (1 + 0.09 * gulps), idol.scale.y * (1 - 0.1 * gulps), idol.scale.z * (1 + 0.09 * gulps));
      this.throat.visible = t < GONE;
      if (this.throat.parent !== idol) idol.add(this.throat);
      return t < GONE ? WIDE * step(0.06, 0.2, t) : 0;
    }
    const k = world.players.find((p) => p.role === 'killer');
    if (this.leapt && k && k.under > 0) {
      // Below, and then up out of the earth beside him, with its mouth still open.
      const out = step(OPENS + 0.1, OPENS + 0.7, k.under);
      idol.scale.setScalar(1);
      idol.position.set(item.x, item.y - 0.1 - 1.7 * (1 - out), item.z);
      idol.visible = out > 0;
      return out > 0 ? 1 - step(OPENS + 0.9, OPENS + 1.1, k.under) : 0;
    }
    this.leapt = false;
    // In somebody's arms, and he lies there: it cannot wait.
    const prey = item.holder >= 0 && !world.lesson ? lying(world) : undefined;
    const near = prey && hypot(prey.x - item.x, prey.z - item.z) < SMELLS ? 1 : 0;
    this.hungry += (near - this.hungry) * (1 - exp(-(near ? 14 : 6) * dt));
    return this.hungry > 0.03 ? this.hungry * (0.8 + 0.2 * sin(time * 11)) : undefined;
  }
}
