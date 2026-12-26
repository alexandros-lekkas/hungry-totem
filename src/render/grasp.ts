/**
 * Where the stone they climb really is. For the rules a boulder is a few round posts, wider and steeper than what is drawn,
 * so hands and feet ask the drawn shape: it is cut once, as they take hold of it, straight ahead of the body and of each hand.
 */
import * as THREE from 'three';
import { DECOR, gapTo, solidsAt, type Decor, type DecorKind } from '../sim/island';
import { TICK, idleInput, type Player } from '../sim/game';
import { climbing, movePlayer } from '../sim/move';
import { lay } from './lie';
import { finest } from './thrift';
import { step } from './leaf';

const { abs, atan2, ceil, cos, floor, hypot, max, min, sin } = Math;
/** Every so many metres of height from LOW under the edge the cut says how far ahead the stone begins. */
const [STEP, LOW, ROWS] = [0.08, 2.6, 40];
const AWAY = 99;
/** How many steps of the rules the hands are ahead of them. */
const AHEAD = 10;
const ROUND: Partial<Record<DecorKind, number>> = { boulder: 2.9, rock: 1.4 };

/** The shape a thing is drawn with: land.ts brings it, for the body must not wait for all of the land. */
let drawn: ((kind: DecorKind) => THREE.BufferGeometry) | undefined;
export const drawnBy = (shape: typeof drawn): void => { drawn = shape; };

export interface Hold { y: number; z: number }
/** Of somebody's body, in metres: how high hips and shoulders are, how far the arms reach, and how much of it is before the hips. */
export interface Build { side: number; hip: number; shoulder: number; arm: number; room: number }
export class Grasp {
  /** Middle, left hand, right hand: how far ahead the stone is, from the lowest row to the highest. */
  private cuts: Float32Array[] = [];
  /** What each hand holds, in metres over the edge of the rules and ahead of where they took hold. */
  holds: [Hold, Hold] = [{ y: 0, z: 0 }, { y: 0, z: 0 }];
  /** What they hold at first, and what they reach for halfway up, one hand after the other. */
  private low: [Hold, Hold] = [{ y: 0, z: 0 }, { y: 0, z: 0 }];
  private high: [Hold, Hold] = [{ y: 0, z: 0 }, { y: 0, z: 0 }];
  private room = 0;
  private from = { x: 0, z: 0, ledge: NaN, yaw: 0 };
  private wide = 0;
  private there = false;

  /** How much lower than the edge of the rules the hands are. */
  down = 0;
  /** What is still to be worked out about the stone they come to: a third in each picture, or a weak computer would stumble. */
  private todo: (() => void)[] = [];
  /** Whether they climb a stone. `room`: how much lower the body can hang. */
  on(p: Player, by: Build, room: number): boolean {
    const { from } = this;
    if (p.ledge !== from.ledge || abs(p.yaw - from.yaw) > 0.01 || hypot(p.x - from.x, p.z - from.z) > 3) this.look(p, by, room);
    while (this.todo.length) this.todo.shift()!();
    return this.there;
  }
  private look(p: Player, by: Build, room: number): void {
    const { from } = this, feet = p.y - p.ledge;
    Object.assign(from, { x: p.x, z: p.z, ledge: p.ledge, yaw: p.yaw });
    this.wide = by.side;
    this.room = room;
    this.there = false;
    const x = p.x + sin(p.yaw) * 0.9, z = p.z + cos(p.yaw) * 0.9;
    let stone: Decor | undefined, near = 0;
    for (const o of DECOR) {
      const wide = ROUND[o.kind];
      if (!wide || abs(o.x - x) > wide * o.scale || abs(o.y - p.ledge) > 5) continue;
      const deep = wide * o.scale - hypot(o.x - x, o.z - z);
      if (deep > near) [stone, near] = [o, deep];
    }
    this.todo = [];
    if (!stone || !drawn) return;
    const o = stone, g = drawn(o.kind);
    this.todo = [
      () => {
        this.there = this.cut(o, g, 0, 0) && this.front(-0.9) < 1.6 && this.front(-1.5) < 1.4;
        // Something else is what they climb.
        if (!this.there) this.todo = [];
      },
      () => { if (!this.cut(o, g, 1, by.side) || !this.cut(o, g, 2, -by.side)) [this.there, this.todo] = [false, []]; },
      () => {
        for (const s of [0, 1]) {
          this.take(this.low[s], s, feet, by, room);
          this.take(this.high[s], s, -0.6 * by.shoulder, by, room);
          if (this.high[s].y < this.low[s].y + 0.1) Object.assign(this.high[s], this.low[s]);
        }
        this.rise(0);
      },
    ];
  }
  /** `u`: how far up they are, from 0 to 1. */
  rise(u: number): void {
    const { holds, low, high, room } = this;
    for (const s of [0, 1]) {
      const k = step(0.34 + 0.12 * s, 0.54 + 0.12 * s, u);
      holds[s].y = low[s].y + (high[s].y - low[s].y) * k;
      // Along the stone, not through it.
      holds[s].z = this.front(holds[s].y, s + 1);
    }
    this.down = lower((holds[0].y + holds[1].y) / 2, room);
  }
  /** Where they will take hold, and in how many seconds. */
  readonly then = { in: 0, at: undefined as Player | undefined };
  private readonly next = {} as Player;
  /** Where those steps lead, from where they were `since` seconds ago, and the way they went. */
  private path: { x: number; y: number; z: number }[] = [];
  private since = 0;
  private readonly keys = idleInput();
  /**
   * In the air: whether they are about to take hold of a stone. The rules themselves say so: their next few steps are gone through
   * with a copy, going on as they go now. Whoever only passes by does not reach for anything. As long as it comes as foreseen, each
   * picture adds only the newest step.
   */
  soon(p: Player, dt: number, radius: number, by: Build, land: (x: number, z: number) => number): boolean {
    const { then, from, next } = this, go = hypot(p.vx, p.vz);
    const [dx, dz] = go > 1 ? [p.vx / go, p.vz / go] : [sin(p.yaw), cos(p.yaw)], way = go * AHEAD * TICK;
    if (!solidsAt(p.x + dx * way, p.z + dz * way).some((o) => o.r > 0 && o.y1 > p.y + 0.4 && gapTo(o, p.x + dx * way, p.z + dz * way) < radius + 0.35)) return false;
    const { path, keys } = this;
    this.since += dt;
    const gone = Math.round(this.since / TICK), here = path[gone];
    if (here && hypot(here.x - p.x, here.y - p.y, here.z - p.z) < 0.08 && (go <= 1 || dx * keys.mx + dz * keys.mz > 0.97) && keys.jump === p.jumpHeld) {
      path.splice(0, gone);
      this.since -= gone * TICK;
    } else {
      Object.assign(next, p, { q: { ...p.q } });
      Object.assign(keys, { yaw: p.aim, mx: dx, mz: dz, jump: p.jumpHeld });
      path.splice(0, path.length, { x: p.x, y: p.y, z: p.z });
      this.since = 0;
    }
    for (let n = 0; n < 4 && path.length <= AHEAD && !climbing(next) && !next.grounded; n++) {
      movePlayer(next, keys, TICK, false, false);
      path.push({ x: next.x, y: next.y, z: next.z });
    }
    if (!climbing(next)) return false;
    then.in = max(0, (path.length - 2) * TICK - this.since);
    if (then.at && (this.there || this.todo.length) && from.ledge === next.ledge && cos(next.yaw - from.yaw) > 0.95 && hypot(next.x - from.x, next.z - from.z) < 0.3) {
      this.todo.shift()?.();
      return this.there && !this.todo.length;
    }
    then.at = { ...next };
    this.look(then.at, by, next.y - land(next.x, next.z) - 0.1);
    return false;
  }
  /** The place in the world a hand holds on to. Through one's own eyes it is the upper one all the way: the lower one is out of sight. */
  hold(s: number, to: THREE.Vector3, own = false): THREE.Vector3 {
    const { from } = this, h = (own ? this.high : this.holds)[s], k = s ? -this.wide : this.wide;
    return to.set(from.x + sin(from.yaw) * h.z + cos(from.yaw) * k, from.ledge + h.y, from.z + cos(from.yaw) * h.z - sin(from.yaw) * k);
  }

  /** Where the body belongs, metres ahead of where the rules have it: at the stone with its hips at `y`, and `over` (0 to 1) the edge it holds. */
  ahead(p: Player, y: number, room: number, over: number): number {
    const edge = (this.holds[0].z + this.holds[1].z) / 2;
    return max(0, min((this.front(y) + this.front(y - 0.4)) / 2, edge + 0.1 + 0.2 * over) - room * (1 - over) - this.come(p));
  }

  /** How far ahead of where they took hold the stone is, so high over the edge. */
  front(y: number, cut = 0): number {
    const at = min(max((y + LOW) / STEP, 0), ROWS - 1.001), i = floor(at), row = this.cuts[cut];
    return row[i] + (row[i + 1] - row[i]) * (at - i);
  }
  /** How far they have come since. */
  come(p: Player): number { return (p.x - this.from.x) * sin(p.yaw) + (p.z - this.from.z) * cos(p.yaw); }

  private cut(o: Decor, g: THREE.BufferGeometry, which: number, at: number): boolean {
    const { x, z, ledge, yaw } = this.from, { wide, base, high } = carve(g);
    lay(o.kind, o, M, o.kind === 'boulder' ? 0.05 : 0);
    M.updateMatrix();
    // From the climber's own space into that of the shape: x to the left, y from the edge, z ahead.
    const e = WAY.copy(M.matrix).invert().multiply(MOVE.makeTranslation(x, ledge, z)).multiply(TURN.makeRotationY(yaw)).elements, much = 1 / o.scale;
    const row = this.cuts[which] ??= new Float32Array(ROWS);
    row.fill(AWAY);
    for (let r = 0; r < ROWS; r++) {
      const y = r * STEP - LOW, bx = e[0] * at + e[4] * y + e[12], by = e[1] * at + e[5] * y + e[13], bz = e[2] * at + e[6] * y + e[14];
      // Ahead by as much as there is still room, until it touches. A row begins shortly before where the one under it ended.
      for (let far = r && row[r - 1] < AWAY ? max(-0.3, row[r - 1] - 0.2) : -0.3, n = 0; n < 24 && far < 4; n++) {
        const px = bx + e[8] * far, pz = bz + e[10] * far, up = (by + e[9] * far - base) / high * (TALL - 1);
        if (up < 0 || up > TALL - 1) { if (!e[9]) break; far += 0.15; continue; }
        const round = (atan2(px, pz) / TAU + 1) % 1 * SIDES, a = floor(round), h = min(floor(up), TALL - 2), u = round - a, v = up - h;
        const i = h * SIDES + a % SIDES, j = h * SIDES + (a + 1) % SIDES;
        const gap = hypot(px, pz) - ((wide[i] * (1 - u) + wide[j] * u) * (1 - v) + (wide[i + SIDES] * (1 - u) + wide[j + SIDES] * u) * v);
        if (gap < 0.02) { row[r] = far; break; }
        far += max(gap * 0.7, 0.015) / much;
      }
    }
    // Over its top, and in the ground under it, it goes on as it ended.
    const first = row.findIndex((v) => v < AWAY);
    if (first < 0) return false;
    row.fill(row[first], 0, first);
    for (let r = first + 1; r < ROWS; r++) if (row[r] === AWAY) row[r] = row[r - 1] + STEP * 3;
    return true;
  }

  /** The top of its slope as seen from the body, but no further than the arm reaches with the body against the stone. `feet`: how high they are over the edge. */
  private take(to: Hold, s: number, feet: number, by: Build, room: number): void {
    let top = 0;
    for (let y = 0.12, best = -99; y > -1.2; y -= 0.05) {
      const z = this.front(y, s + 1), low = feet - lower(y, room), hip = low + by.hip, neck = low + by.shoulder;
      const body = max(0, min((this.front(hip) + this.front(hip - 0.4)) / 2, z + 0.1) - by.room);
      const lean = min(max(atan2(min(this.front(neck), z) - min(this.front(hip), z), neck - hip), 0), 0.6);
      const over = hypot(z - body - sin(lean) * (neck - hip), y - hip - cos(lean) * (neck - hip)) - by.arm - 0.06;
      const worth = y - 0.9 * z - 6 * max(0, over);
      if (worth > best && z < this.front(-0.9, s + 1) + 0.8) [best, top] = [worth, y];
    }
    to.y = top;
    to.z = this.front(top, s + 1);
  }

  /** How the stone leans away there, from 0, a wall, on. */
  slope(y: number, cut = 0): number { return atan2(this.front(y + 0.15, cut) - this.front(y - 0.15, cut), 0.3); }
}
/** Where the hands hold lower than the rules have it, the body hangs lower too, but half as much: the arms bend. */
const lower = (y: number, room: number) => min(max(-y / 2, -0.1), max(0, room));
const M = new THREE.Object3D(), WAY = new THREE.Matrix4(), MOVE = new THREE.Matrix4(), TURN = new THREE.Matrix4(), V = new THREE.Vector3();

/** A stone in numbers: how far it reaches out from its middle, for so many heights and sides. */
interface Carved { wide: Float32Array; base: number; high: number }
const [TALL, SIDES, TAU] = [48, 96, Math.PI * 2];
const carved = new WeakMap<THREE.BufferGeometry, Carved>();
/** Made once for each shape, while the island loads (land.ts): thousands of triangles are too many for one picture on a weak computer. */
function carve(g: THREE.BufferGeometry): Carved {
  let c = carved.get(g);
  if (c) return c;
  const { position } = g.attributes, index = g.index!, own = finest(g), wide = new Float32Array(TALL * SIDES);
  const [xs, ys, zs] = [0, 1, 2].map((k) => Float32Array.from({ length: own.count }, (_, i) => V.fromBufferAttribute(position, index.getX(own.from + i)).getComponent(k)));
  const base = ys.reduce((a, b) => min(a, b)), high = ys.reduce((a, b) => max(a, b)) - base, step = high / (TALL - 1);
  for (let i = 0; i < own.count; i += 3) {
    const low = min(ys[i], ys[i + 1], ys[i + 2]), top = max(ys[i], ys[i + 1], ys[i + 2]);
    for (let r = ceil((low - base) / step); r < TALL && base + r * step <= top; r++) {
      const y = base + r * step, ends: number[] = [];
      for (let k = 0; k < 3; k++) {
        const [a, b] = [i + k, i + (k + 1) % 3];
        if (ys[a] < y === ys[b] < y) continue;
        const u = (y - ys[a]) / (ys[b] - ys[a]);
        ends.push(xs[a] + (xs[b] - xs[a]) * u, zs[a] + (zs[b] - zs[a]) * u);
      }
      if (ends.length < 4) continue;
      // Along the line between them, every side it passes.
      const [x0, z0, x1, z1] = ends, n = ceil(hypot(x1 - x0, z1 - z0) / 0.07) + 1;
      for (let k = 0; k <= n; k++) {
        const [x, z] = [x0 + (x1 - x0) * k / n, z0 + (z1 - z0) * k / n], at = r * SIDES + Math.round((atan2(x, z) / TAU + 1) % 1 * SIDES) % SIDES;
        wide[at] = max(wide[at], hypot(x, z));
      }
    }
  }
  carved.set(g, c = { wide, base, high });
  return c;
}
/** While the island loads. Then a stone is gripped a few times by nobody, for whatever runs the first time is slow. */
export function* carving(): Generator<undefined> {
  for (const kind of Object.keys(ROUND) as DecorKind[]) {
    if (drawn) carve(drawn(kind));
    yield undefined;
  }
  const o = DECOR.find((d) => ROUND[d.kind]), by = { side: 0.2, hip: 0.6, shoulder: 1, arm: 0.5, room: 0.34 };
  for (let n = 0; o && n < 6; n++, yield undefined) for (let k = 0; k < 4; k++) {
    const yaw = n + k * 1.5;
    new Grasp().on({ x: o.x - sin(yaw) * 2 * o.scale, y: o.y, z: o.z - cos(yaw) * 2 * o.scale, yaw, ledge: o.y + 1.4 } as Player, by, 0.5);
  }
}
