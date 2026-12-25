/**
 * Everything that tumbles: crates, thrown items and people who have been knocked over.
 * Only the host runs this. Guests are sent where things ended up.
 */
import RAPIER from '@dimforge/rapier3d-compat';
import { EDGE, GRID, HEIGHTS, SOLIDS, clamp, landHeight, type Solid } from './island';
import { Pose, angleBetween, holdPoint, type Mover } from './move';
import { PROP_SIZE, type Prop, type Quat } from './props';
import { TIED } from './knots';

let start: (() => void) | undefined;
/** Resolves when the physics engine can be used. */
export const physicsReady = new Promise<void>((done, failed) => {
  // On a page it is a megabyte that nobody needs before a match, so it comes when it is asked for, or by itself after a while.
  start = () => void RAPIER.init().then(() => { here = true; done(); }, failed);
  if (typeof document === 'undefined') start();
  else setTimeout(() => void engine(), 90000);
});
/** Fetches it, when nobody has yet. */
export function engine(): Promise<void> {
  start?.();
  start = undefined;
  return physicsReady;
}
let here = false;
/** Whether it can be used right now. */
export const physicsHere = (): boolean => here;

interface Spot {
  x: number;
  y: number;
  z: number;
  q: Quat;
}

const STATIC = 1;
const PROP = 2;
const PEOPLE = 4;
const DOLL = 8;
const ITEM = 16;
const groups = (is: number, hits: number) => (is << 16) | hits;
const FREE_PROP = groups(PROP, STATIC | PROP | PEOPLE | DOLL | ITEM);
const HELD_PROP = groups(PROP, STATIC | PROP);

const ON_ITS_SIDE = { x: 0, y: 0, z: Math.sin(-0.65), w: Math.cos(-0.65) };

export class Physics {
  private world = new RAPIER.World({ x: 0, y: -22, z: 0 });
  private props: RAPIER.RigidBody[];
  private items: RAPIER.RigidBody[];
  private tied = new Set<number>();
  /** What does not stand but lies: the musket. */
  private long = new Set<number>();
  private people: RAPIER.RigidBody[];
  private dolls: RAPIER.RigidBody[];

  private kinds: Prop['kind'][];
  /** For how many ticks each prop has hardly moved. */
  private calm: number[];
  private still: number[];

  constructor(props: Prop[], items: Spot[], private players: Mover[]) {
    const { world } = this;
    world.timestep = 1 / 60;
    // After every step it would look through all 2,000 colliders for new ones. A step never makes any.
    (world as unknown as { mapNewSoftBodies: () => void }).mapNewSoftBodies = () => undefined;
    this.kinds = props.map((p) => p.kind);
    this.calm = props.map(() => 0);
    this.still = items.map(() => 0);
    this.addLand();
    this.props = props.map((p) => this.loose(p));
    this.items = items.map((i) => {
      const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(i.x, i.y, i.z).setLinearDamping(0.1).setAngularDamping(2.5).setCcdEnabled(true));
      // Items stand on y, so their shape sits above it.
      const long = (i as { kind?: string }).kind === 'musket';
      if (long) {
        this.long.add(body.handle);
        body.setRotation(ON_ITS_SIDE, true);
      }
      world.createCollider((long ? RAPIER.ColliderDesc.roundCuboid(0.03, 0.06, 0.55, 0.03) : RAPIER.ColliderDesc.roundCuboid(0.2, 0.2, 0.16, 0.06).setTranslation(0, 0.26, 0)).setMass(2).setFriction(0.9)
        .setRestitution(0.35).setCollisionGroups(groups(ITEM, STATIC | PROP)), body);
      return body;
    });
    this.hold(items);
    this.people = players.map((p) => {
      const big = p.role === 'killer' ? 1.55 : 1;
      const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(p.x, middle(p), p.z));
      // A little wider than the walking shape, so walking into a crate shoves it.
      world.createCollider(RAPIER.ColliderDesc.capsule(0.22 * big, 0.45 * big).setCollisionGroups(groups(PEOPLE, PROP | DOLL)), body);
      return body;
    });
    this.dolls = players.map((p) => {
      const big = dollSize(p);
      const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(p.x, -50, p.z).setAngularDamping(1.6).setLinearDamping(0.25).setCcdEnabled(true));
      world.createCollider(RAPIER.ColliderDesc.capsule(0.38 * big, DOLL_RADIUS * big).setMass(6 * big).setFriction(0.8).setRestitution(0.35)
        .setCollisionGroups(groups(DOLL, STATIC | PROP | PEOPLE | DOLL)), body);
      body.setEnabled(false);
      return body;
    });
  }

  /**
   * A riddle stays where it was tied, from before the first step on: its logs and pointers are placed by where it lies, and must be the same
   * for everybody, also in a match that was loaded or that a friend took over.
   */
  private hold(items: Spot[]): void {
    this.items.forEach((body, i) => {
      const tied = isTied(items[i]);
      if (tied === this.tied.has(i)) return;
      const [x, y, z, w] = items[i].q;
      if (tied) body.setRotation({ x, y, z, w }, true);
      body.setEnabledTranslations(!tied, !tied, !tied, true);
      body.setEnabledRotations(!tied, !tied, !tied, true);
      if (tied) this.tied.add(i); else this.tied.delete(i);
    });
  }

  private loose(p: Prop): RAPIER.RigidBody {
    const { world } = this;
    const turn = p.kind === 'log' ? { x: Math.SQRT1_2, y: 0, z: 0, w: Math.SQRT1_2 } : { x: 0, y: Math.sin(p.x), z: 0, w: Math.cos(p.x) };
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(p.x, p.y + 0.35, p.z).setRotation(turn)
      .setCcdEnabled(true).setLinearDamping(p.kind === 'ball' ? 0.45 : 0.15).setAngularDamping(p.kind === 'ball' ? 1.6 : p.kind === 'log' ? 2.6 : 0.9));
    const size = PROP_SIZE[p.kind];
    const shape = p.kind === 'crate' ? RAPIER.ColliderDesc.roundCuboid(PROP_SIZE.crate.half - 0.05, PROP_SIZE.crate.half - 0.05, PROP_SIZE.crate.half - 0.05, 0.05)
      : p.kind === 'ball' ? RAPIER.ColliderDesc.ball(PROP_SIZE.ball.r)
      : RAPIER.ColliderDesc.cylinder(PROP_SIZE[p.kind].half, PROP_SIZE[p.kind].r);
    world.createCollider(shape.setMass(size.mass).setFriction(0.7).setRestitution(p.kind === 'ball' ? 0.78 : 0.12).setCollisionGroups(FREE_PROP), body);
    return body;
  }

  /** One more, before the match begins (powder.ts). */
  add(p: Prop): void {
    this.kinds.push(p.kind);
    this.calm.push(0);
    this.props.push(this.loose(p));
  }

  /** Back here, upright and at rest, also after it was gone (school.ts). */
  lie(prop: number, x: number, y: number, z: number): void {
    const body = this.props[prop];
    body.setEnabled(true);
    body.setTranslation({ x, y, z }, true);
    body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
    body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    body.setAngvel({ x: 0, y: 0, z: 0 }, true);
  }

  /** One that is gone for good. */
  drop(prop: number): void {
    if (this.props[prop].isEnabled()) this.props[prop].setEnabled(false);
  }

  /** And back again, still in the air. */
  bring(prop: number, { x, y, z }: { x: number; y: number; z: number }): void {
    const body = this.props[prop];
    body.setEnabled(true);
    body.setTranslation({ x, y, z }, true);
    body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
    body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    body.setAngvel({ x: 0.8, y: 0, z: 0.5 }, true);
  }

  free(): void {
    this.world.free();
  }

  private addLand(): void {
    // The engine wants columns first.
    const turned = new Float32Array(HEIGHTS.length);
    for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) turned[i * GRID + j] = HEIGHTS[j * GRID + i];
    this.world.createCollider(RAPIER.ColliderDesc.heightfield(GRID - 1, GRID - 1, turned, { x: EDGE * 2, y: 1, z: EDGE * 2 })
      .setFriction(0.9).setCollisionGroups(groups(STATIC, 0xffff)));
    for (const o of SOLIDS) {
      const h = (o.y1 - o.y0) / 2;
      const desc = o.r ? RAPIER.ColliderDesc.cylinder(h, o.r) : RAPIER.ColliderDesc.cuboid(o.hx, h, o.hz);
      const turn = Math.atan2(o.sin, o.cos) / 2;
      this.world.createCollider(desc.setTranslation(o.x, (o.y0 + o.y1) / 2, o.z).setRotation({ x: 0, y: Math.sin(turn), z: 0, w: Math.cos(turn) })
        .setRestitution(o.bounce ? 1.3 : 0).setCollisionGroups(groups(STATIC, 0xffff)));
    }
  }

  private shutters = new Map<string, RAPIER.Collider>();
  /** Steps to work out whatever lies still: a gate has moved, and something may have leant on it. */
  private stir = 0;
  /** Gates and boards that are in the way right now, and no others. */
  doors(now: Solid[]): void {
    const seen = new Set<string>();
    const { size } = this.shutters;
    let moved = false;
    for (const o of now) {
      const key = `${o.x.toFixed(2)},${o.z.toFixed(2)}`;
      seen.add(key);
      const old = this.shutters.get(key);
      if (old) {
        if (!old.isEnabled()) (old.setEnabled(true), moved = true);
        continue;
      }
      const turn = Math.atan2(o.sin, o.cos) / 2;
      this.shutters.set(key, this.world.createCollider(RAPIER.ColliderDesc.cuboid(o.hx, (o.y1 - o.y0) / 2, o.hz).setTranslation(o.x, (o.y0 + o.y1) / 2, o.z)
        .setRotation({ x: 0, y: Math.sin(turn), z: 0, w: Math.cos(turn) }).setCollisionGroups(groups(STATIC, 0xffff))));
    }
    for (const [key, c] of this.shutters) if (!seen.has(key) && c.isEnabled()) (c.setEnabled(false), moved = true);
    if (moved || this.shutters.size > size) this.stir = 2;
  }

  /** Knock someone over. Physics moves them until standUp(). They go over by `spin`, and `round` like a top meanwhile. */
  tumble(id: number, vx: number, vy: number, vz: number, spin: number, round = spin): void {
    const p = this.players[id];
    const body = this.dolls[id];
    const big = dollSize(p);
    body.setEnabled(true);
    const lying = p.limp > 0 || isLow(p);
    body.setTranslation({ x: p.x, y: p.y + (lying ? 0.4 : 0.8) * big, z: p.z }, true);
    if (lying && p.limp <= 0) body.setRotation({ x: Math.SQRT1_2 * Math.cos(p.yaw / 2), y: Math.SQRT1_2 * Math.sin(p.yaw / 2), z: -Math.SQRT1_2 * Math.sin(p.yaw / 2), w: Math.SQRT1_2 * Math.cos(p.yaw / 2) }, true);
    if (!lying) body.setRotation({ x: 0, y: Math.sin(p.yaw / 2), z: 0, w: Math.cos(p.yaw / 2) }, true);
    // Seen before physics moves them for the first time, also by friends: not the way they lay the last time.
    const r = body.rotation();
    p.q = [r.x, r.y, r.z, r.w];
    body.setLinvel({ x: vx, y: vy, z: vz }, true);
    // Fall over in the direction of the blow.
    body.setAngvel({ x: vz * spin, y: round, z: -vx * spin }, true);
  }

  standUp(id: number): void {
    this.dolls[id].setEnabled(false);
  }

  /** Pull a held prop along in front of its holder. Returns false when it got stuck and slipped away. */
  carry(prop: number, holder: Mover): boolean {
    const body = this.props[prop];
    this.calm[prop] = 0;
    const at = body.translation();
    // Round the body, not through it, when the holder spins.
    const now = Math.atan2(at.x - holder.x, at.z - holder.z);
    const to = holdPoint({ ...holder, yaw: now + clamp(angleBetween(now, holder.yaw), -0.7, 0.7) });
    const d = { x: to.x - at.x, y: to.y - at.y, z: to.z - at.z };
    const far = Math.hypot(d.x, d.y, d.z);
    // Counted from the body, so spinning round fast does not open your hands.
    if (Math.hypot(at.x - holder.x, at.z - holder.z) > (holder.role === 'killer' ? 2.7 : 2.3) || Math.abs(d.y) > 1.8) return false;
    // Heavy things take a moment to come up and trail behind when you spin round.
    const kind = this.kinds[prop];
    const quick = kind === 'ball' ? 12 : 6.5;
    const pull = Math.min(quick + 3, quick / Math.max(far, 0.01));
    body.collider(0).setCollisionGroups(HELD_PROP);
    body.setLinvel({ x: d.x * pull + holder.vx * 0.9, y: d.y * pull + holder.vy * 0.9, z: d.z * pull + holder.vz * 0.9 }, true);
    // Held square in both arms: crates level, kegs upright, logs across the chest.
    const face = { x: Math.sin(holder.yaw), y: 0, z: Math.cos(holder.yaw) };
    const side = { x: face.z, y: 0, z: -face.x };
    const w = body.angvel();
    const spin = { x: w.x * 0.45, y: w.y * 0.45, z: w.z * 0.45 };
    if (kind === 'crate') for (const way of [UP, face]) level(body, AXES, way, spin);
    else if (kind !== 'ball') level(body, [UP], kind === 'log' ? side : UP, spin);
    body.setAngvel(spin, true);
    return true;
  }

  /** `from` is where it leaves the hands, if it is not there yet. */
  letGo(prop: number, vx: number, vy: number, vz: number, from?: { x: number; z: number }): void {
    const body = this.props[prop];
    if (from) body.setTranslation({ x: from.x, y: body.translation().y, z: from.z }, true);
    body.collider(0).setCollisionGroups(FREE_PROP);
    body.setLinvel({ x: vx, y: vy, z: vz }, true);
    body.setAngvel({ x: vz * 0.4, y: 0.6, z: -vx * 0.4 }, true);
  }

  /** For a saved match (save.ts): crates, then things, then people who lie about. How they move, how they lie, and for how long they have hardly moved. */
  where(): number[][] {
    return [...this.props, ...this.items, ...this.dolls].map((b, n) => {
      const [at, r, v, w] = [b.translation(), b.rotation(), b.linvel(), b.angvel()];
      return [b.isEnabled() ? 1 : 0, at.x, at.y, at.z, r.x, r.y, r.z, r.w, v.x, v.y, v.z, w.x, w.y, w.z, b.isSleeping() ? RESTED : this.calm[n] ?? this.still[n - this.props.length] ?? 0];
    });
  }

  /** Puts everything back. Without `bodies` things lie where they are seen, and do not move. */
  put(props: Spot[], items: (Spot & { holder: number; lost: number })[], bodies?: number[][]): void {
    [...this.props, ...this.items, ...this.dolls].forEach((b, n) => {
      const spot = props[n] ?? items[n - props.length];
      const p = this.players[n - props.length - items.length];
      const on = p ? p.limp > 0 && p.heldBy < 0 : !('holder' in spot) || (spot.holder === -1 && (spot as typeof items[0]).lost <= 0);
      const seen = p ? [on ? 1 : 0, p.x, p.y + DOLL_RADIUS * dollSize(p), p.z, ...p.q, p.vx, p.vy, p.vz, 0, 0, 0] : [on ? 1 : 0, spot.x, spot.y, spot.z, ...spot.q, 0, 0, 0, 0, 0, 0];
      const [there, x, y, z, qx, qy, qz, qw, vx, vy, vz, wx, wy, wz, rest = 0] = !p && isTied(spot) ? [...seen, bodies?.[n]?.[14] ?? 0] : bodies?.[n] ?? seen;
      b.setTranslation({ x, y, z }, true);
      b.setRotation({ x: qx, y: qy, z: qz, w: qw }, true);
      b.setLinvel({ x: vx, y: vy, z: vz }, true);
      b.setAngvel({ x: wx, y: wy, z: wz }, true);
      b.setEnabled(there === 1);
      // What lay at rest does so again after a step, once it has felt the ground. Else logs creep down every slope.
      if (n < props.length) this.calm[n] = rest;
      else if (!p) this.still[n - props.length] = rest;
    });
  }

  propVelocity(prop: number) {
    return this.props[prop].linvel();
  }

  shove(prop: number, vx: number, vy: number, vz: number): void {
    const v = this.props[prop].linvel();
    this.props[prop].setLinvel({ x: v.x + vx, y: v.y + vy, z: v.z + vz }, true);
    this.props[prop].setAngvel({ x: vz * 0.5, y: 0.5, z: -vx * 0.5 }, true);
  }

  // --- Items ---

  placeItem(id: number, x: number, y: number, z: number, vx = 0, vy = 0, vz = 0): void {
    const body = this.items[id];
    body.setEnabled(true);
    body.setTranslation({ x, y, z }, true);
    body.setRotation(this.long.has(body.handle) ? ON_ITS_SIDE : { x: 0, y: 0, z: 0, w: 1 }, true);
    body.setLinvel({ x: vx, y: vy, z: vz }, true);
    body.setAngvel({ x: vz * 0.7, y: 0, z: -vx * 0.7 }, true);
  }

  takeItem(id: number): void {
    this.items[id].setEnabled(false);
  }

  itemVelocity(id: number) {
    return this.items[id].linvel();
  }

  slowItem(id: number): void {
    const v = this.items[id].linvel();
    this.items[id].setLinvel({ x: v.x * -0.2, y: 2.5, z: v.z * -0.2 }, true);
  }

  // --- Every tick ---

  /**
   * `world.step()` without its bookkeeping. After every step that goes through all bodies and
   * colliders, the whole island, to look for new and removed ones. Here all are made in the constructor
   * and stay, so there are never any, and looking costs more than the physics.
   */
  private advance(): void {
    const w = this.world;
    w.physicsPipeline.step(w.gravity, w.integrationParameters, w.islands, w.broadPhase, w.narrowPhase, w.bodies, w.colliders,
      w.softBodies, w.impulseJoints, w.multibodyJoints, w.ccdSolver);
  }

  /** Everything that can tumble is asleep, and nobody comes near enough to wake it. */
  private quiet(props: Spot[]): boolean {
    if (this.stir > 0) { this.stir--; return false; }
    // The nearness first: it asks the engine nothing.
    for (let i = 0; i < this.players.length; i++) {
      const p = this.players[i];
      for (const at of props) if (Math.abs(at.x - p.x) < 3 && Math.abs(at.z - p.z) < 3) return false;
    }
    for (const list of [this.dolls, this.props, this.items]) for (const body of list) if (!body.isSleeping() && body.isEnabled()) return false;
    return true;
  }

  step(props: Prop[], items: (Spot & { holder: number; lost: number })[], onGround: number): void {
    this.players.forEach((p, i) => {
      const body = this.people[i];
      const there = p.status !== 'ghost' && p.status !== 'escaped' && p.hiding < 0 && p.limp <= 0 && p.heldBy < 0;
      if (body.isEnabled() !== there) {
        body.setEnabled(there);
        body.setTranslation({ x: p.x, y: middle(p), z: p.z }, true);
      }
      if (!there) return;
      // No faster than the body really goes, or a guest catching up and someone getting to their feet would hit like a truck.
      const at = body.translation();
      const to = { x: p.x - at.x, y: middle(p) - at.y, z: p.z - at.z };
      const far = Math.hypot(to.x, to.y, to.z);
      // Put somewhere else, not walked there: all that lies between would be hit at 300 m/s.
      if (far > 2) return body.setTranslation({ x: p.x, y: middle(p), z: p.z }, true);
      const most = Math.min(1, (Math.max(6, Math.hypot(p.vx, p.vy, p.vz) * 1.2) / 60) / (far || 1));
      body.setNextKinematicTranslation({ x: at.x + to.x * most, y: at.y + to.y * most, z: at.z + to.z * most });
    });
    this.hold(items);
    if (this.quiet(props)) {
      // Only the walking bodies move, and they meet nothing.
      for (const body of this.people) if (body.isEnabled()) body.setTranslation(body.nextTranslation(), false);
      return;
    }
    this.advance();
    this.props.forEach((body, i) => {
      if (body.isSleeping() || !body.isEnabled()) return;
      // Left alone, a log creeps along for ever, which costs more than everything else here together.
      const { x, y, z } = body.linvel();
      const w = body.angvel();
      this.calm[i] = x * x + y * y + z * z < 0.03 && w.x * w.x + w.y * w.y + w.z * w.z < 0.2 ? this.calm[i] + 1 : 0;
      read(body, props[i]);
      if (this.calm[i] > RESTED) body.sleep();
    });
    this.items.forEach((body, i) => {
      if (items[i].holder !== onGround || items[i].lost > 0 || body.isSleeping()) { this.still[i] = 0; return; }
      const { x, y, z } = body.linvel();
      const w = body.angvel();
      this.still[i] = x * x + y * y + z * z < 0.03 && w.x * w.x + w.y * w.y + w.z * w.z < 0.2 ? this.still[i] + 1 : 0;
      if (!this.tied.has(i)) read(body, items[i]);
      // Not in the water, where it bobs. Counted anew once something wakes it, or it would stop again in the air.
      if (this.still[i] > RESTED && landHeight(items[i].x, items[i].z) > -0.3) { body.sleep(); this.still[i] = 0; }
    });
    this.players.forEach((p, i) => {
      const body = this.dolls[i];
      if (p.limp <= 0 || !body.isEnabled()) return;
      const at = body.translation();
      const v = body.linvel();
      float(body);
      const r = body.rotation();
      Object.assign(p, { x: at.x, y: at.y - DOLL_RADIUS * dollSize(p), z: at.z, vx: v.x, vy: v.y, vz: v.z });
      p.q = [r.x, r.y, r.z, r.w];
    });
  }
}

const isTied = (i: Spot): boolean => ((i as { stuck?: number }).stuck ?? 0) > TIED;
const DOLL_RADIUS = 0.36;
/** After so many ticks of hardly moving a thing is put to rest. */
const RESTED = 180;
const dollSize = (p: Mover) => (p.role === 'killer' ? 1.5 : 1);
const isLow = (p: Mover) => p.status === 'down' || p.pose === Pose.low || p.pose === Pose.dive || p.pose === Pose.slide;
/** Height of the middle of a body. Lying down, most of the shape is under the ground, where it meets nothing. */
const middle = (p: Mover) => p.y + (isLow(p) ? 0.1 : p.role === 'killer' ? 1.45 : 0.95);

interface Spin { x: number; y: number; z: number }
const UP: Spin = { x: 0, y: 1, z: 0 };
const AXES: Spin[] = [{ x: 1, y: 0, z: 0 }, UP, { x: 0, y: 0, z: 1 }];

/** Adds the turn that brings whichever of the body's own axes is nearest `to` onto it. */
function level(body: RAPIER.RigidBody, own: Spin[], to: Spin, spin: Spin): void {
  const { x, y, z, w } = body.rotation();
  let near = 0;
  let a = to;
  for (const o of own) {
    const tx = 2 * (y * o.z - z * o.y);
    const ty = 2 * (z * o.x - x * o.z);
    const tz = 2 * (x * o.y - y * o.x);
    const v = { x: o.x + w * tx + y * tz - z * ty, y: o.y + w * ty + z * tx - x * tz, z: o.z + w * tz + x * ty - y * tx };
    const d = v.x * to.x + v.y * to.y + v.z * to.z;
    if (Math.abs(d) <= Math.abs(near)) continue;
    near = d;
    a = d < 0 ? { x: -v.x, y: -v.y, z: -v.z } : v;
  }
  const k = 9;
  spin.x += (a.y * to.z - a.z * to.y) * k;
  spin.y += (a.z * to.x - a.x * to.z) * k;
  spin.z += (a.x * to.y - a.y * to.x) * k;
}

function read(body: RAPIER.RigidBody, to: Spot): void {
  if (body.isSleeping()) return;
  float(body);
  const at = body.translation();
  const r = body.rotation();
  to.x = at.x;
  to.y = at.y;
  to.z = at.z;
  to.q = [r.x, r.y, r.z, r.w];
}

/** Things bob on the sea. */
function float(body: RAPIER.RigidBody): void {
  const at = body.translation();
  if (at.y > 0.05 || landHeight(at.x, at.z) > -0.3) return;
  const v = body.linvel();
  body.setLinvel({ x: v.x * 0.97, y: v.y * 0.9 + Math.min(1, 0.15 - at.y) * 0.75, z: v.z * 0.97 }, true);
}
