/**
 * What the killers' own tricks look like: a borrowed face and the balloon it leaves, eyes in a bush, eyes on the water.
 * The rules are in sim/gimmick.ts, which also decides what each screen is told.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { HIMSELF, SUNK, UNSEEN, lush, masked, posing, slipped, twinOf } from '../sim/gimmick';
import { Pose } from '../sim/move';
import { BURSTS, FOLDS, HIDES, RISES } from './junkmoves';
import { dist } from '../sim/island';
import { KILLER_WALK } from '../sim/move';
import type { Player, World } from '../sim/game';
import { Poof } from './poof';
import { Person, lookKey, makeBody } from './person';
import { Thicket, type Lurk } from './thicket';
import { Maw } from './bored';
import { thingOf } from '../wardrobe';

const LIFT = 9;
/** Into a face: he squashes this long while the smoke closes, and only then is somebody else in it. Out of it he is quicker. */
const SWAP_IN = 0.15;
const SWAP_OUT = 0.1;
const busy = (k: Player) => k.windup > 0 || k.limp > 0 || k.stun > 1 || k.carry >= 0 || k.grip >= 0;
/** The new figure's stretch. */
const POP = 0.32;

export class Guises {
  /** Balloons, eyes. Goes into the match's group. */
  readonly root = new THREE.Group();
  private own?: Person;
  private worn = HIMSELF;
  private was: number | undefined;
  private poof = new Poof();
  private thicket = new Thicket();
  /** The ground that takes him (bored.ts). */
  readonly maw = new Maw();
  /** Seconds since he began to change. */
  private turning = 99;
  private swapAt = 0;
  private balloon: THREE.Group;
  private up = 99;
  private eyes: THREE.Group;
  private glow = 0;
  /** How far his eyes are open: he blinks, and narrows them when somebody is close. */
  private lids = 1;
  private tucked?: Person;
  /** Seconds he has stood still among plants, by what this screen sees. */
  private stands = 0;
  /** Metres he sinks into his bush, on his own screen. */
  crouch = 0;
  private size?: Map<Person, number>;

  constructor() {
    this.balloon = new THREE.Group();
    const skin = new THREE.Mesh(new THREE.SphereGeometry(0.26, 18, 14).scale(1, 1.18, 1), new THREE.MeshStandardMaterial({ color: '#b3161a', roughness: 0.32, emissive: '#5a0709', emissiveIntensity: 0.7 }));
    const knot = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.08, 8).translate(0, -0.34, 0), skin.material);
    const string = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 1.1, 4).translate(0, -0.92, 0), new THREE.MeshBasicMaterial({ color: '#8a8378' }));
    this.balloon.add(skin, knot, string);
    this.balloon.visible = false;
    this.eyes = new THREE.Group();
    const [left, right] = [-1, 1].map((side) => new THREE.SphereGeometry(0.052, 12, 10).scale(1, 0.62, 0.5).translate(side * 0.12, 0, 0));
    this.eyes.add(new THREE.Mesh(mergeGeometries([left, right]), new THREE.MeshBasicMaterial({ color: '#ffe9b0', transparent: true, opacity: 0 })));
    this.eyes.visible = false;
    this.root.add(this.balloon, this.eyes, this.poof.root, this.thicket.root, this.maw.root);
  }

  begin(): void {
    this.own = this.size = this.folds = undefined;
    this.worn = HIMSELF;
    this.was = undefined;
    this.turning = 99;
    this.sweep();
  }

  /** Takes every effect out of the scene, which outlives the match. */
  private sweep(): void {
    this.poof.clear();
    this.thicket.clear();
    this.tuck();
    this.maw.clear();
    this.up = 99;
    this.glow = this.crouch = 0;
    this.balloon.visible = this.eyes.visible = false;
  }

  /** Another place or another time, as in a film: he is as he is, without a puff. */
  cut(): void {
    this.size?.forEach((usual, person) => person.root.scale.setScalar(usual));
    this.size = this.was = this.folds = undefined;
    this.turning = this.up = 99;
    this.poof.clear();
    this.thicket.clear();
    this.tuck();
  }

  /** `world` is what this screen may show, `real` what is so. Changes who stands in the killer's place. */
  update(world: World, real: World, me: number, people: Person[], group: THREE.Object3D, camera: THREE.Camera, first: boolean, dt: number, time: number): void {
    const i = real.players.findIndex((p) => p.role === 'killer');
    const k = real.players[i];
    if (!k || !people[i]) return;
    if (real.killerLook === 'hermit') this.thicket.prepare();
    const now = k.guise ?? HIMSELF;
    const own = i === me && first;
    // Whoever joins late, or takes over, finds him as he is: no puff for what happened before.
    const changed = this.was !== undefined && now !== this.was && (masked(k) || posing(k) || (this.was >= 0 && this.was < SUNK)) && real.phase === 'play';
    if (changed && real.killerLook === 'junkman') this.folds = { t: 0, out: !posing(k), long: posing(k) ? FOLDS : k.grounded ? RISES : BURSTS, at: new THREE.Vector3(k.x, k.y + 0.12, k.z) };
    else if (changed) {
      const near = Math.hypot(camera.position.x - k.x, camera.position.z - k.z);
      // Lanterns light it: his own as a friend, and that of whoever looks.
      this.poof.burst(k.x, k.y, k.z, own, !masked(k), Math.max(own || masked(k) ? 0.4 : 0.25, 0.75 - near * 0.06), i === me && !first);
      this.turning = 0;
      this.swapAt = own ? 0 : masked(k) ? SWAP_IN : SWAP_OUT;
      if (!masked(k) && real.killerLook === 'clown') {
        this.up = 0;
        // Beside him, on the side of the empty hand: never in front of his face.
        // Over his own shoulder it is further out, or it would hang before whom he strikes.
        const out = i === me && !first ? 2.5 : 0.95;
        this.balloon.position.set(k.x + Math.cos(k.aim) * out - Math.sin(k.aim) * 0.35, k.y + 1.9, k.z - Math.sin(k.aim) * out - Math.cos(k.aim) * 0.35);
      }
    }
    this.was = now;
    this.turning += dt;
    this.bend(people[i], dt, k, camera, i === me && !first);
    const face = masked(k) && world.players[i].role !== 'killer' ? k.guise! : HIMSELF;
    if (face !== this.worn && this.turning >= this.swapAt) {
      if (this.own) {
        people[i].root.removeFromParent();
        people[i].dispose();
        people[i] = this.own;
        this.own = undefined;
      }
      if (face !== HIMSELF) {
        this.own = people[i];
        this.own.root.visible = false;
        people[i] = new Person(makeBody(lookKey({ role: 'survivor', look: face }, real.killerLook)), false);
        people[i].unpacks = true;
        // Seen from where everybody is seen from: what rests on friends far off rests on him too.
        people[i].view = this.own.view;
        people[i].watched = this.own.watched;
        // With all that friend wears, or he would give himself away.
        const twin = twinOf(real.players, k);
        people[i].wears = !!twin && people[twin.id].wears;
        people[i].badge = twin && thingOf(twin.look);
        group.add(people[i].root);
      }
      this.worn = face;
    }
    // The one tell for the eyes: it is a friend's face, and it does not stay one. Whoever joins late has not seen since when.
    if (this.own) people[i].slip = this.turning < 90 ? slipped(this.turning) : 0;
    // On his own screen he crouches in the bush, hair and shoulders out of the leaves, and rises when he leaps.
    this.crouch += ((k.guise === UNSEEN && i === me && !first ? 1.35 : 0) - this.crouch) * (1 - Math.exp(-(k.guise === UNSEEN ? 7 : 16) * dt));
    // Down into the smoke, and up out of it a little too tall.
    if (!own && this.turning < this.swapAt + POP + 0.1) {
      const t = this.turning;
      const after = (t - this.swapAt) / POP;
      const tall = after < 0 ? 1 - 0.3 * (t / Math.max(0.01, this.swapAt)) : 1 + 0.22 * Math.sin(Math.min(1, after) * Math.PI * 1.5) * (1 - Math.min(1, after));
      const { root } = people[i];
      this.size ??= new Map();
      const usual = this.size.get(people[i]) ?? root.scale.x;
      this.size.set(people[i], usual);
      root.scale.set(usual / Math.sqrt(tall), usual * tall, usual / Math.sqrt(tall));
      if (after >= 1) root.scale.setScalar(usual);
    }
    // Nothing of a trick stands about in the last picture.
    if (real.phase !== 'play') return this.sweep();
    this.poof.update(dt, camera);
    this.maw.update(real.phase === 'play' ? k : undefined, i === me, own, camera, dt, time);
    const cam = camera.position;
    this.thicket.update(this.lurks(real, k, i === me, own, dt), cam, dt, time);
    if (real.killerLook === 'hermit') {
      if (this.thicket.caught.visible && this.thicket.caught.parent !== people[i].head) people[i].wear(this.thicket.caught);
      this.tuck(this.thicket.walks ? people[i] : undefined);
    }
    this.up += dt;
    this.balloon.visible = this.up < LIFT;
    if (this.balloon.visible) {
      this.balloon.position.y += dt * (0.5 + Math.min(1.1, this.up * 0.35));
      this.balloon.position.x += Math.sin(time * 1.3) * dt * 0.25;
      this.balloon.rotation.z = Math.sin(time * 1.9) * 0.12;
    }
    this.look(k, i === me, cam, dt, time);
  }

  /** The Junkman goes in behind the part that lies there already, and comes out of it with the claw first. */
  private folds?: { t: number; out: boolean; long: number; at: THREE.Vector3 };
  private bend(him: Person, dt: number, k: Player, { position: eye }: THREE.Camera, behind: boolean): void {
    const f = this.folds;
    if (f?.out && !f.t && f.long === BURSTS) him.motion.sprung = 0;
    // Rust and dust stand over him while he is no man and no part yet: at the end going in, at the start coming out.
    const cloud = f && (f.out ? 0 : HIDES);
    if (f && f.t <= cloud! && f.t + dt > cloud!) this.poof.burst(f.at.x, k.y, f.at.z, false, f.out, Math.max(0.2, 0.6 - Math.hypot(eye.x - k.x, eye.z - k.z) * 0.06), behind, true);
    if (f && (f.t += dt) >= f.long) this.folds = undefined;
    him.fold = this.folds && { u: f!.t / f!.long, out: f!.out, at: f!.at };
  }
  /** While he goes in he is still seen, whatever the rules have made of him. */
  folding(k: Player): Player | undefined {
    return this.folds && !this.folds.out && posing(k) ? { ...k, guise: HIMSELF, pose: Pose.low, speed: 0, vx: 0, vz: 0 } : undefined;
  }

  /** While the bush walks his head stays in it: leaves, two eyes and bare legs, never four eyes. */
  private tuck(p?: Person): void {
    if (p === this.tucked) return;
    this.tucked?.tuck(false);
    p?.tuck(true);
    this.tucked = p;
  }

  /** What he is doing among the plants. The leaves come up round him while everybody still sees him, and only then is he gone. */
  private lurks(world: World, k: Player, mine: boolean, inside: boolean, dt: number): Lurk {
    const { x, y, z } = k;
    const his = world.killerLook === 'hermit' && k.status === 'up';
    const still = his && k.guise === HIMSELF && k.speed < 0.6 && k.grounded && !busy(k) && lush(k) && !world.players.some((q) => q !== k && q.lantern && q.status === 'up' && q.hiding < 0 && dist(q, k) < 5);
    this.stands = still ? this.stands + dt : 0;
    // Faster than he walks: the first steps of a sprint are not a run yet, and the leaves must fly at once.
    const darts = k.speed > KILLER_WALK * (world.bloodMoon ? 1.15 : 1) + 0.15;
    return { is: his && k.guise === UNSEEN ? 'in' : this.stands > 0.4 ? 'soon' : 'out', leaps: !his || busy(k) || darts, inside, mine, x, y, z };
  }

  /** Gone, but for two eyes, and only for whoever is near enough to wish they were not. */
  private look(k: Player, mine: boolean, cam: THREE.Vector3, dt: number, time: number): void {
    const d = Math.hypot(cam.x - k.x, cam.z - k.z);
    const far = k.guise === SUNK ? 26 : 14;
    const blink = Math.sin(time * 0.9) * Math.sin(time * 0.37) > 0.86 ? 0 : 1;
    const hid = k.guise === UNSEEN || this.thicket.walks;
    const want = !mine && (k.guise === SUNK || hid) ? Math.min(1, Math.max(0, (far - d) / (far * 0.4))) * blink : 0;
    // Out in the open he has eyes of his own.
    if (k.guise !== SUNK && !hid) this.glow = 0;
    this.glow += (want - this.glow) * (1 - Math.exp(-(want > this.glow ? 3 : 14) * dt));
    this.eyes.visible = this.glow > 0.02;
    if (!this.eyes.visible) return;
    if (k.guise === SUNK) this.eyes.position.set(k.x, 0.2, k.z);
    // Between the leaves on the side of whoever looks.
    // Deep between the leaves, which part on the side of whoever looks.
    if (hid) this.thicket.eyes(this.eyes.position);
    this.eyes.lookAt(cam.x, this.eyes.position.y, cam.z);
    const open = !hid ? 1 : blink ? Math.min(1, Math.max(0.45, 0.45 + (d - 3) * 0.22)) : 0.08;
    this.lids += (open - this.lids) * (1 - Math.exp(-(blink ? 6 : 22) * dt));
    this.eyes.scale.setScalar(1 + d * 0.035);
    this.eyes.scale.y *= this.lids;
    for (const e of this.eyes.children as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[]) e.material.opacity = this.glow;
  }
}
