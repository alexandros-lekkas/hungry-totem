/**
 * The boat answers: it gives way under whoever lands in it, takes a part with a knock, and bucks when the motor catches.
 * Only drawn. The match knows nothing of it, and where people stand in it does not change.
 */
import * as THREE from 'three';
import { IN_BOAT, type Player, type World } from '../sim/game';
import { BOAT, PIER } from '../sim/island';
import { berthOf } from './berth';

const { sin, cos, min, max, hypot, exp } = Math;
const clamp = (v: number, low: number, high: number) => min(high, max(low, v));
/** Seconds of silence before the motor barks (audio.ts): until then everything holds its breath. */
export const BREATH = 0.22;
/** How fast it rocks, and how soon that is over: two swings, then calm. */
const [STIFF, DAMP] = [95, 7.5];

/** What has just happened to it, for the dust, the drops and the camera. */
export interface Knock { why: 'land' | 'fit' | 'start'; who: number; force: number; at: THREE.Vector3 }
interface Flight { from: THREE.Vector3; turn: THREE.Quaternion; t: number; long: number; high: number }
interface Rider { inside: boolean; air: boolean; fell: number }

export class Rocking {
  /** Down, to the side, along, and forward against its ropes: how far, and how fast. */
  private at = [0, 0, 0, 0];
  private v = [0, 0, 0, 0];
  private riders: Rider[] = [];
  private flights = new Map<number, Flight>();
  private holders: number[] = [];
  private engine = -1;
  private wait = 0;
  private map = NaN;
  knocks: Knock[] = [];

  get dip(): number { return this.at[0]; }
  get tip(): number { return this.at[1]; }
  get nod(): number { return this.at[2]; }
  get surge(): number { return this.at[3]; }
  /** The motor has caught and nobody has heard it yet. */
  get still(): boolean { return this.wait > 0; }

  private push(down: number, side: number, ahead: number): void {
    this.v[0] -= down;
    this.v[1] -= side * down * 0.75;
    this.v[2] += ahead * down * 0.16;
  }

  /** Once per picture, before the boat is drawn. */
  step(world: World, boat: THREE.Object3D, dt: number): void {
    this.knocks.length = 0;
    // Another island: nothing of the last one goes on.
    const fresh = this.map !== world.map || this.riders.length !== world.players.length;
    if (fresh) {
      this.map = world.map;
      this.at.fill(0);
      this.v.fill(0);
      this.flights.clear();
      this.holders = [];
      this.wait = 0;
      this.riders = world.players.map(() => ({ inside: true, air: false, fell: 0 }));
    }
    if (world.phase === 'play') world.players.forEach((p, i) => this.rider(p, this.riders[i], boat, fresh));
    // Whoever joins later finds it running.
    if (!fresh && world.phase === 'play' && this.engine >= 0 && this.engine < 1 && world.engine >= 1) this.wait = BREATH;
    this.engine = world.engine;
    if (this.wait > 0 && (this.wait -= dt) <= 0) {
      // The propeller bites: down with the stern, forward into the ropes.
      this.v[0] -= 0.35;
      this.v[2] -= 0.95;
      this.v[3] += 1.7;
      this.knocks.push({ why: 'start', who: -1, force: 1, at: boat.localToWorld(new THREE.Vector3(0, 0.75, -2.95)) });
    }
    for (let left = min(dt, 0.1); left > 1e-5; left -= 1 / 120) {
      const h = min(left, 1 / 120);
      for (let i = 0; i < 4; i++) {
        this.v[i] += (-this.at[i] * STIFF - this.v[i] * DAMP) * h;
        this.at[i] += this.v[i] * h;
      }
    }
    // Never so deep that water stands over its boards.
    this.at[0] = clamp(this.at[0], -0.085, 0.05);
    this.at[1] = clamp(this.at[1], -0.09, 0.09);
  }

  private rider(p: Player, was: Rider, boat: THREE.Object3D, fresh: boolean): void {
    const spot = p.status !== 'ghost' && p.status !== 'escaped' && p.hiding < 0 ? berthOf(p) : undefined;
    const lands = !!spot && p.grounded && (was.air || !was.inside);
    if (lands && !fresh) {
      const heavy = p.role === 'killer' ? 1.5 : 1;
      const force = clamp(0.35 + -was.fell * 0.1, 0.35, 1.1) * heavy;
      this.push(force * 0.95, spot.side, spot.ahead);
      this.knocks.push({ why: 'land', who: p.id, force, at: boat.localToWorld(new THREE.Vector3(spot.side, -0.48, spot.ahead)) });
    }
    was.inside = !!spot && p.grounded;
    was.air = !p.grounded;
    was.fell = p.grounded ? 0 : min(was.fell, p.vy);
  }

  /** A part on its way from somebody's hands into the boat. `obj` is where it will lie; before that, `from` was where it was drawn. */
  fly(i: number, obj: THREE.Object3D, from: THREE.Vector3, turn: THREE.Quaternion, dt: number): void {
    if (this.holders[i] !== undefined && this.holders[i] !== IN_BOAT) {
      const far = from.distanceTo(obj.position);
      // It is thrown the last metre, never carried across the island.
      if (far < 9) this.flights.set(i, { from: from.clone(), turn: turn.clone(), t: 0, long: clamp(0.09 + far * 0.025, 0.12, 0.2), high: 0.3 + far * 0.12 });
    }
    this.holders[i] = IN_BOAT;
    const f = this.flights.get(i);
    if (!f) return;
    const landed = f.t >= f.long;
    f.t += dt;
    if (f.t < f.long) {
      const k = f.t / f.long;
      AT.copy(obj.position);
      obj.position.lerpVectors(f.from, AT, k);
      obj.position.y += sin(k * Math.PI) * f.high;
      TURN.copy(obj.quaternion);
      obj.quaternion.slerpQuaternions(f.turn, TURN, k * k);
      return;
    }
    const since = f.t - f.long;
    if (!landed) {
      this.push(0.55, clamp((AT.copy(obj.position).sub(BOAT_AT.set(BOAT.x, 0, BOAT.z)).dot(ACROSS.set(cos(PIER.yaw), 0, -sin(PIER.yaw)))), -1, 1) * 1.4, -0.8);
      this.knocks.push({ why: 'fit', who: -1, force: 0.7, at: obj.position.clone() });
    }
    // Pressed flat as it hits, one swing back, still.
    const flat = 0.3 * exp(-since * 15) * cos(since * 34);
    if (since > 0.35) this.flights.delete(i);
    obj.scale.set(1 + flat * 0.5, 1 - flat, 1 + flat * 0.5);
    if (since > 0.35) obj.scale.setScalar(1);
  }
  /** It is somewhere else than in the boat. */
  gone(i: number, holder: number): void {
    this.holders[i] = holder;
    this.flights.delete(i);
  }
}
const [AT, BOAT_AT, ACROSS, TURN] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Quaternion()];
/** How strongly one feels it from there, 0 to 1. */
export const nearby = (a: { x: number; z: number }, b: { x: number; z: number }, far: number) => clamp(1 - hypot(a.x - b.x, a.z - b.z) / far, 0, 1);
