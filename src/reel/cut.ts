/** Turns moments into a film: where the camera stands, when time slows down, and where one shot ends. */
import { between, drift } from '../net/session';
import type { GameEvent, Role, World } from '../sim/game';
import { BOAT, DECOR, PIER, SIZE, clamp, landHeight, pavedAt, smooth, solidsAt, type Vec2 } from '../sim/island';
import { Emote } from '../sim/emotes';
import { Pose, heightOf } from '../sim/move';
import { masked } from '../sim/gimmick';
import type { FeelingName } from '../render/faces';
import type { Filmed } from '../render/motion';
import { twistOf } from '../sim/twists';
import { beastAt } from '../sim/twists/beast';
import type { Kind, Moment } from './moments';
import type { Around, Sight, V } from './sight';
import { failed } from './spared';
import type { Shot, Tape } from './tape';

export interface Look { from: V; to: V; fov: number }

/** How fast time runs around the moment itself: from, to, speed. */
/** story-pick's new kinds, until moments.ts knows them. */
type Soon = 'dodge' | 'bump' | 'blast' | 'panic' | 'scream';
const SLOW: Partial<Record<Kind | Soon, [number, number, number]>> = {
  down: [-0.12, 0.42, 0.28], hit: [-0.12, 0.42, 0.28], sea: [-0.1, 0.5, 0.3], floored: [-0.12, 0.42, 0.28], oops: [-0.12, 0.42, 0.3], hook: [-0.1, 0.5, 0.3], theft: [-0.1, 0.35, 0.4],
  escape: [-0.22, 0.28, 0.33], hidden: [-0.22, 0.28, 0.33], fall: [-0.35, 0.15, 0.35], snare: [-0.1, 0.3, 0.35], unmasked: [-0.1, 0.4, 0.3], last: [-0.2, 0.3, 0.45], rescue: [-0.1, 0.35, 0.45], face: [-0.1, 0.45, 0.35], boar: [-0.14, 0.5, 0.3],
  dodge: [-0.2, 0.3, 0.33], panic: [-0.2, 0.3, 0.33], bump: [-0.08, 0.35, 0.33], blast: [-0.08, 0.45, 0.3],
};
/** Who of them makes which face, from when to when. The body goes along with a scream. */
const FEELS: Partial<Record<Kind | Soon, [who: number, face: FeelingName, from: number, to: number][]>> = {
  escape: [[0, 'scream', -0.3, 1]], last: [[0, 'scream', -0.4, 0.6]], hidden: [[0, 'afraid', -1.2, 0.8]], face: [[0, 'scream', 0.15, 1.7]],
  boar: [[0, 'scream', -0.5, 1.2]], fall: [[0, 'scream', -0.9, 0.2]], sea: [[0, 'scream', -0.05, 0.9]], hook: [[0, 'scream', -0.1, 1.2]], snare: [[0, 'scream', 0, 1]],
  dodge: [[0, 'scream', -0.2, 1.2]], panic: [[0, 'scream', -1, 1.5], [2, 'scream', -0.8, 1.5]], blast: [[0, 'scream', -0.05, 1.2]], scream: [[0, 'scream', -0.05, 1.3]], bump: [[0, 'pain', 0, 0.5], [1, 'pain', 0, 0.5]],
  oops: [[0, 'scream', -0.05, 0.6], [1, 'shock', 0.15, 1.5]], floored: [[1, 'joy', 0.3, 1.5]],
};
const speedAt = (m: Moment, t: number): number => {
  const slow = SLOW[m.kind];
  if (!slow) return 1;
  const [a, b, v] = slow;
  const s = t - m.at;
  return 1 - (1 - v) * smooth((s - a + 0.16) / 0.16) * (1 - smooth((s - b) / 0.25));
};
/** Seconds for one picture of the plan. */
const FRAME = 1 / 120;

const SEA_KINDS = new Set<Kind>(['left', 'away']);
/** Places in the boat: to the side, and along to the bow. */
const SEATS = [[0.1, 1.05], [-0.4, -0.4], [0.45, -0.9], [-0.35, -1.7], [0.4, 0.2], [-0.5, 0.5], [0.3, -2.1]];
type Pause = () => Promise<void> | void;

export class Piece {
  /** The time in the match for each step of the film. */
  private clock: number[] = [];
  private at = 0;
  readonly world: World;
  readonly long: number;
  private cameras: { until: number; see: (t: number) => Look }[] = [];

  constructor(readonly moment: Moment, readonly shots: Shot[], roles: Role[]) {
    for (let t = moment.from; t < moment.to; t += FRAME * speedAt(moment, t)) this.clock.push(t);
    this.long = this.clock.length * FRAME;
    for (const s of shots) s.world.players.forEach((p, i) => (p.role = roles[i] ?? p.role));
    this.world = structuredClone(shots[0].world);
    if (SEA_KINDS.has(moment.kind)) shots.at(-1)!.world.players.forEach((p, i) => p.status === 'escaped' && !p.seat && this.aboard.set(i, this.aboard.size));
  }

  /** The boat leaves. The match only says who was near enough, so here they stand in it, from the first picture on. */
  private aboard = new Map<number, number>();
  /** How far the boat is out by then. */
  sailed(t: number): number {
    return this.aboard.size ? this.out(t) : 0;
  }
  private out(t: number): number {
    return Math.min(7.8, 0.75 * Math.max(0, t - this.moment.from - 0.1) ** 2);
  }
  /** The mast with the lamp, in the bow, or the motor at the other end. */
  mast(t: number, along = 2.1): Vec2 {
    const far = along + this.sailed(t);
    return { x: BOAT.x + Math.sin(PIER.yaw) * far, z: BOAT.z + Math.cos(PIER.yaw) * far };
  }
  private inBoat(i: number, t: number): { x: number; y: number; z: number; yaw: number } | undefined {
    const n = this.aboard.get(i);
    if (n === undefined) return undefined;
    const [side, along] = SEATS[n % SEATS.length];
    const [s, c] = [Math.sin(PIER.yaw), Math.cos(PIER.yaw)];
    const far = along + this.out(t);
    return { x: BOAT.x + s * far + c * side, y: 0.1, z: BOAT.z + c * far - s * side, yaw: PIER.yaw + side };
  }

  /** One camera leads up to it, another is there when it happens. */
  async film(tall: boolean, around: Around, pause: Pause): Promise<void> {
    const { at, from, to, kind, who } = this.moment;
    if (this.aboard.size) {
      // Whoever stayed behind first, and then the boat they are looking at.
      // With the hammer over them already nothing would come of it: the match ends there.
      const [p, k] = [this.person(who[0], from), this.shots[0].world.players.find((o) => o.role === 'killer')];
      this.ashore = kind === 'left' && !(k && near(p, k) < 5) ? (to - from > 4 ? 1.7 : 1.2) : 0;
      const turn = from + this.ashore;
      if (turn > from) this.cameras.push({ until: turn, see: (await film(this, from, turn, tall, around, pause, who.slice(0, 1))).see });
      this.cameras.push({ until: to, see: (await film(this, turn, to, tall, around, pause, [...this.aboard.keys()], undefined, true)).see });
      return;
    }
    const cut = SLOW[kind] ? at + SLOW[kind]![0] : to;
    // Thrown from far off: first whoever throws it, then whom it hits, or it would come from nowhere.
    const afar = kind === 'floored' && who.length > 1 && near(this.person(who[0], at), this.person(who[1], at)) > 5;
    const first = await film(this, from, cut, tall, around, pause, afar ? [who[1], who[0]] : who);
    this.cameras.push({ until: cut, see: first.see });
    if (cut >= to) return void (this.clean = first.score);
    const second = await film(this, cut, to, tall, around, pause, who, first.way);
    this.clean = second.score;
    this.cameras.push({ until: to, see: second.see });
  }

  /** When in the match it is, `u` seconds into this piece. */
  time(u: number): number {
    return this.clock[clamp(Math.floor(u / FRAME), 0, this.clock.length - 1)];
  }
  look(t: number): Look {
    return (this.cameras.find((c) => t < c.until) ?? this.cameras.at(-1)!).see(t);
  }
  /** What else the picture is about, where it is then: the boar, the crate under its silk. */
  thing(t: number): { x: number; y: number; z: number; high: number } | undefined {
    const { kind, at } = this.moment;
    const { world } = this.shots[this.index(t)];
    const [crate, boar] = [twistOf(world, 'drop'), twistOf(world, 'beast')];
    // A theft is only one if you see what it is taken from.
    if (kind === 'theft') return t < at ? { x: BOAT.x, y: 0.2, z: BOAT.z, high: 0.8 } : undefined;
    if (kind === 'gift' && crate?.at) return { x: crate.at.x, y: crate.at.y + clamp(crate.lands - t, 0, 1.4) * 2.35, z: crate.at.z, high: 1.6 };
    const pig = kind === 'boar' && boar ? beastAt(boar, t) : undefined;
    return pig && { ...pig, y: landHeight(pig.x, pig.z), high: 1.7 };
  }
  person(i: number, t: number) {
    const seat = this.inBoat(i, t);
    if (seat) return { ...seat, seated: true, p: this.shots[0].world.players[i] };
    const k = this.index(t);
    const [a, b] = [this.shots[k], this.shots[k + 1] ?? this.shots[k]];
    const s = b.time > a.time ? clamp((t - a.time) / (b.time - a.time), 0, 1) : 0;
    const [p, q] = [a.world.players[i], b.world.players[i]];
    const hop = Math.abs(p.x - q.x) + Math.abs(p.z - q.z) > 4;
    const mix = (u: number, v: number) => (hop ? v : u + (v - u) * s);
    return { x: mix(p.x, q.x), y: mix(p.y, q.y), z: mix(p.z, q.z), yaw: p.yaw, seated: false, p };
  }
  /** Who gets a sign. Somebody left behind has it only until the boat is shown. */
  named(t: number): number[] {
    const { who, from } = this.moment;
    return this.ashore ? (t < from + this.ashore ? [who[0]] : []) : this.aboard.size ? [...this.aboard.keys()].slice(0, 3) : who.slice(0, 3);
  }
  private ashore = 0;
  /** How well the camera saw the moment itself. */
  clean = -9;
  /** Under trees no moon helps: how much more light the film needs. */
  light = 1;
  index(t: number): number {
    const { shots } = this;
    let k = 0;
    while (k < shots.length - 2 && shots[k + 1].time <= t) k++;
    return k;
  }

  /** Puts the world as it was at `t`, and gives what happened since it was last asked. */
  set(t: number): GameEvent[] {
    const { world, shots } = this;
    const k = this.index(t);
    const [a, b] = [shots[k], shots[k + 1] ?? shots[k]];
    const s = b.time > a.time ? clamp((t - a.time) / (b.time - a.time), 0, 1) : 1;
    const { players, items, props, ...rest } = b.world;
    Object.assign(world, rest, { time: Math.max(a.time, Math.min(t, b.time)), twist: (s < 1 ? a : b).world.twist });
    players.forEach((p, i) => between(world.players[i], a.world.players[i] ?? p, p, s));
    items.forEach((item, i) => {
      const holder = world.players[item.holder];
      const from = a.world.items[i];
      if (holder) Object.assign(world.items[i], item, { x: holder.x, y: holder.y + 0.8, z: holder.z });
      else drift(world.items[i], from.holder === item.holder ? from : item, item, s);
    });
    props.forEach((prop, i) => drift(world.props[i], a.world.props[i] ?? prop, prop, s));
    if (this.aboard.size) {
      Object.assign(world, { phase: 'play', engine: 1, sailing: 0.1 });
      // Whoever lies where the boat now goes would tumble right through the people in it.
      const [sin, cos] = [Math.sin(PIER.yaw), Math.cos(PIER.yaw)];
      world.players.forEach((p, i) => {
        const [x, z] = [p.x - BOAT.x, p.z - BOAT.z];
        const [along, side] = [x * sin + z * cos, x * cos - z * sin];
        if (!this.aboard.has(i) && along > -3.4 && along < 11 && Math.abs(side) < 2.2) Object.assign(p, { status: 'escaped', emote: 0 });
      });
      for (const [i, n] of this.aboard) Object.assign(world.players[i], this.inBoat(i, t), { status: 'up', vx: 0, vy: 0, vz: 0, speed: 0, grounded: true, limp: 0, hiding: -1, carry: -1, grip: -1, heldBy: -1, pose: Pose.stand, emote: n % 2 ? 0 : Emote.wave });
    }
    const { kind, at: when, who } = this.moment;
    (world as Filmed).feels = Object.fromEntries((FEELS[kind] ?? []).flatMap(([n, face, from, to]) => (who[n] !== undefined && world.players[who[n]]?.role !== 'killer' && t >= when + from && t < when + to ? [[who[n], face]] : [])));
    // Wait for me!
    const last = world.players[this.moment.who[0]];
    if (this.moment.kind === 'left' && last.status === 'up') Object.assign(last, { emote: Emote.come, carry: -1 });
    const happened = shots.filter((q) => q.time > this.at && q.time <= t).flatMap((q) => q.events);
    this.at = t;
    return happened;
  }
  rewind(): void {
    this.at = this.moment.from;
  }
}

// --- The camera ----------------------------------------------------------------------------------------------

/** How wide and how high the leaves of plants without a solid trunk are, at scale 1. */
const LEAVES: Partial<Record<string, [number, number]>> = { bush: [1.05, 1.5], fern: [0.8, 0.9], reeds: [0.6, 1.6], flower: [0.3, 0.4], palm: [0.3, 5], tree: [0.45, 5], jungle: [0.7, 8], dead: [0.35, 4], stump: [0.5, 0.7], rock: [0.8, 0.8], boulder: [1.5, 1.8] };

const TREES = new Set(['palm', 'tree', 'jungle']);

/** Is there anything at this point that would hide what is behind it? */
function full(x: number, y: number, z: number, pad: number, plants: typeof DECOR): boolean {
  if (landHeight(x, z) > y - pad) return true;
  for (const o of solidsAt(x, z)) {
    if (y < o.y0 - pad || y > o.y1 + pad) continue;
    const [dx, dz] = [x - o.x, z - o.z];
    const out = o.r ? Math.hypot(dx, dz) - o.r : Math.max(Math.abs(dx * o.cos - dz * o.sin) - o.hx, Math.abs(dx * o.sin + dz * o.cos) - o.hz);
    if (out < pad) return true;
  }
  return plants.some((d) => {
    const [r, h] = LEAVES[d.kind]!;
    return y < d.y + h * d.scale && Math.hypot(d.x - x, d.z - z) < r * d.scale + pad;
  });
}
function clear(a: V, b: V, plants: typeof DECOR): boolean {
  const long = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  for (let d = 0.2; d < long - 0.45; d += 0.4) {
    const s = d / long;
    if (full(a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s, a[2] + (b[2] - a[2]) * s, 0.04, plants)) return false;
  }
  return true;
}

/** The lowest a lens may be: over the ground, and over the breakers where there is sea. */
const dry = (x: number, z: number, over: number): number => Math.max(landHeight(x, z) + over, landHeight(x, z) < 0.3 ? 2 : 0.6);

/** Does the line from `a` to `b` pass within `r` of this? */
function between3(a: V, b: V, o: { x: number; y: number; z: number }, r: number): boolean {
  const [dx, dy, dz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const s = clamp(((o.x - a[0]) * dx + (o.y - a[1]) * dy + (o.z - a[2]) * dz) / (dx * dx + dy * dy + dz * dz), 0, 1);
  return Math.hypot(a[0] + dx * s - o.x, a[1] + dy * s - o.y, a[2] + dz * s - o.z) < r && s < 0.92;
}
const near = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.z - b.z);

/** Tries many places for the camera and keeps the one that sees the most: everybody in it, faces, nothing in the way. */
async function film(piece: Piece, from: number, to: number, tall: boolean, around: Around, pause: Pause, who: number[], before?: number, sea = false): Promise<{ see: (t: number) => Look; way: number; score: number }> {
  const { moment, shots } = piece;
  // A longer scene is not looked at more often, or a weak machine would cut for twice as long.
  const n = Math.max(2, Math.min(12, Math.ceil((to - from) / 0.2)));
  const times = Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n);
  const main = who[0];
  const killer = shots[0].world.players.find((p) => p.role === 'killer')?.id;
  const others = who.slice(1).filter((i) => times.some((t) => near(piece.person(i, t), piece.person(main, t)) < (moment.kind === 'floored' || moment.kind === 'dodge' ? 13 : 9)));
  /** Only while it is near enough to share the picture. */
  const thing = (t: number) => {
    const o = piece.thing(t);
    return o && near(o, piece.person(main, t)) < 9 ? { ...o, yaw: 0, p: shots[0].world.players[main], thing: true } : undefined;
  };
  /** The middle of what matters. It moves softly, so the picture does not shake with every step. */
  const raw = (t: number) => {
    const s = piece.person(main, t);
    let [x, y, z, w] = [s.x, s.y, s.z, 1];
    for (const i of others) {
      const o = piece.person(i, t);
      const k = (from > moment.at - 0.5 ? 0.4 : 0.7) * clamp((9 - near(o, s)) / 3, 0, 1);
      x += o.x * k; y += o.y * k; z += o.z * k; w += k;
    }
    const o = thing(t);
    if (o) { const k = 0.7 * clamp((9 - near(o, s)) / 3, 0, 1); x += o.x * k; y += o.y * k; z += o.z * k; w += k; }
    return { x: x / w, y: y / w, z: z / w };
  };
  const middle = (t: number) => {
    let [x, y, z] = [0, 0, 0];
    for (let i = -4; i <= 4; i++) { const q = raw(clamp(t + i * 0.09, moment.from, moment.to)); x += q.x; y += q.y; z += q.z; }
    return { x: x / 9, y: y / 9, z: z / 9 };
  };
  const [start, end] = [middle(from), middle(to)];
  const path = times.map(middle);
  /** How far it is from where they come along. */
  const off = (o: Vec2) => Math.min(...path.map((q) => near(o, q)));
  const half = { x: (start.x + end.x) / 2, z: (start.z + end.z) / 2 };
  let sight: Sight | undefined = await around(half.x, half.z, Math.max(...path.map((q) => near(q, half))) + 12, pause);
  const plants = DECOR.filter((d) => LEAVES[d.kind] && off(d) < 16);
  if (plants.filter((d) => TREES.has(d.kind) && near(d, start) < 9).length > 2) piece.light = shots[0].world.bloodMoon ? 1.35 : 1.7;
  const fov = tall ? 58 : 40;
  const up = Math.tan((fov * Math.PI) / 360);
  // Compose for narrow phone previews too. A saved 9:16 clip gets a little room on either side.
  const side = up * (tall ? 0.46 : 16 / 9);
  const spots = times.map((t) => ({ t, m: middle(t), people: [...[main, ...others].map((i) => ({ ...piece.person(i, t), high: i === killer && !masked(piece.person(i, t).p) ? heightOf({ role: 'killer' }) : 1.6, thing: false })), ...[thing(t)].filter((o) => !!o)] }));
  /** Everybody else, who must not stand before the lens either. */
  const extras = times.map((t) => shots[0].world.players.flatMap((_, i) => (i === main || others.includes(i) || piece.person(i, t).p.status === 'ghost' || (piece.person(i, t).p.status === 'escaped' && !piece.person(i, t).seated) ? [] : [piece.person(i, t)])));
  interface Try { score: number; way: number; far: number; high: number; spin: number }
  const tries: Try[] = [];
  const crates = shots[0].world.props.map((_, i) => i).filter((i) => off(shots[0].world.props[i]) < 14);
  const eyeAt = (c: Try, t: number, m: { x: number; y: number; z: number }): V => {
    const a = c.way + c.spin * (t - (from + to) / 2);
    const [x, z] = [m.x + Math.sin(a) * c.far, m.z + Math.cos(a) * c.far];
    return [x, Math.max(m.y + c.high, dry(x, z, 0.5)), z];
  };
  const ways = sea ? [PIER.yaw - 0.5, PIER.yaw + 0.5, PIER.yaw + 0.9, PIER.yaw - 0.9, PIER.yaw + 0.15] : Array.from({ length: 16 }, (_, i) => (i / 16) * Math.PI * 2);
  for (const way of ways) {
   await pause();
   for (const far of sea ? (tall ? [4.8, 5.8, 7.5] : [5.8, 7.5, 10]) : tall ? [2.8, 3.8, 5, 6.2] : [3.2, 4.4, 6, 8]) for (const high of [0.7, 1.2, 2.4]) for (const spin of [-0.1, 0.1]) {
    let score = -far * 0.42 - (high > 2 ? 0.8 : 0);
    for (const [n, { t, m, people }] of spots.entries()) {
      const eye = eyeAt({ score, way, far, high, spin }, t, m);
      if (full(eye[0], eye[1], eye[2], 0.35, plants)) { score -= 6; continue; }
      const mast = piece.mast(t);
      const motor = piece.mast(t, -2.6);
      if (Math.hypot(mast.x - eye[0], mast.z - eye[2]) < 1.8 || (eye[1] < 2.6 && Math.hypot(motor.x - eye[0], motor.z - eye[2]) < 2.8)) score -= 5;
      for (const o of extras[n]) {
        if (Math.hypot(o.x - eye[0], o.y + 0.9 - eye[1], o.z - eye[2]) < 1.9) score -= 5;
        else if (between3(eye, [m.x, m.y + 0.85, m.z], { x: o.x, y: o.y + 0.9, z: o.z }, 0.7)) score -= 1.6;
      }
      const aim: V = [m.x, m.y + 0.85, m.z];
      const long = Math.hypot(aim[0] - eye[0], aim[1] - eye[1], aim[2] - eye[2]);
      const [fx, fy, fz] = [(aim[0] - eye[0]) / long, (aim[1] - eye[1]) / long, (aim[2] - eye[2]) / long];
      const flat = Math.hypot(fx, fz) || 1;
      // Grass grows here, and would hide whoever lies in it, or the whole picture when it stands before the lens.
      const wild = (x: number, z: number) => landHeight(x, z) > 1.7 && pavedAt(x, z) < 0.3;
      if (high < 2 && m.y < landHeight(m.x, m.z) + 0.6) for (const k of [0.33, 0.85]) if (wild(m.x + (eye[0] - m.x) * k, m.z + (eye[2] - m.z) * k)) score -= high < 1 ? 1.8 : 0.35;
      people.forEach((p, i) => {
        const weight = i ? 1.2 : 2;
        const [dx, dy, dz] = [p.x - eye[0], p.y + p.high * 0.6 - eye[1], p.z - eye[2]];
        const deep = dx * fx + dy * fy + dz * fz;
        const across = (dx * fz - dz * fx) / flat;
        const rise = dy * flat - ((dx * fx + dz * fz) / flat) * fy;
        const inside = deep > 1.3 && Math.abs(across) + 0.45 < deep * side && Math.abs(rise) + p.high * 0.5 < deep * up;
        if (!inside) { score -= weight * (tall && !p.thing ? 2 : 1.2); return; }
        if (p.thing) { score += 0.8; return; }
        // The lamp of the boat must not hang before a face.
        if (near(mast, p) < 9 && between3(eye, [p.x, p.y + p.high * 0.7, p.z], { ...mast, y: eye[1] + (p.y + p.high * 0.7 - eye[1]) * clamp(near(mast, { x: eye[0], z: eye[2] }) / Math.max(1, Math.hypot(dx, dz)), 0, 1) }, 0.42)) score -= weight * 1.5;
        const seen = +clear(eye, [p.x, p.y + p.high * 0.85, p.z], plants) + +clear(eye, [p.x, p.y + 0.5, p.z], plants);
        score += weight * (seen - 0.7);
        // Faces, not backs.
        score += weight * 0.7 * ((Math.sin(p.yaw) * -dx + Math.cos(p.yaw) * -dz) / Math.hypot(dx, dz));
        // One must not stand right in front of the other.
        if (i) {
          const o = people[0];
          const turn = Math.abs(Math.atan2(dx, dz) - Math.atan2(o.x - eye[0], o.z - eye[2])) * deep;
          // Worst when a broad back covers the one it is about.
          const back = Math.hypot(dx, dz) < Math.hypot(o.x - eye[0], o.z - eye[2]);
          // He is twice as broad, and whoever gets away from him is what it is about.
          const hides = back && p.high > 2;
          if (turn < (hides ? 1.5 : back ? 1 : 0.7)) score -= hides ? 4 : back || moment.kind === 'floored' ? 2 : tall ? 0.3 : 0.8;
        }
      });
    }
    score /= spots.length;
    // From nearly the same place it would look like a mistake.
    if (before !== undefined && Math.abs(Math.atan2(Math.sin(way - before), Math.cos(way - before))) < 0.6) score -= 1.2;
    tries.push({ score, way, far, high, spin });
   }
  }
  // The likeliest ones are looked at again with everything that is really drawn.
  let best: Try | undefined;
  tries.sort((a, b) => b.score - a.score);
  for (const [n, c] of tries.slice(0, 90).entries()) {
    // Longer when nothing better was found than a leaf before the lens.
    if (best && (best.score >= c.score || (n >= 24 && best.score > 0))) break;
    let hidden = 0;
    for (const { t, m, people } of spots.filter((_, i) => i % 2 === 0 || i === spots.length - 1)) {
      await pause();
      const eye = eyeAt(c, t, m);
      const world = piece.shots[piece.index(t)].world;
      // Something close to the lens fills half the picture, even beside the people.
      const [ax, ay, az] = [m.x - eye[0], m.y + 0.85 - eye[1], m.z - eye[2]];
      const long = Math.hypot(ax, ay, az);
      const flat = Math.hypot(ax, az) || 1;
      // Rays end half a metre short of where they aim, so these feel two and a half metres far, close enough together to meet a thin post.
      let shut = 0;
      const far = 3;
      for (let k = -6; k <= 6; k++) for (const v of [-0.25, 0.2, 0.65]) {
        const s = (k / 6) * 0.94 * side * far;
        if (!sight!(eye, [eye[0] + (ax / long) * far + (az / flat) * s, eye[1] + (ay / long) * far + v * up * far, eye[2] + (az / long) * far - (ax / flat) * s])) shut++;
      }
      // The tip of a leaf at the edge is one thing, a trunk or a wall of green another.
      if (shut) hidden += (shut < 3 ? 0.8 : t === from ? 5 : 3.5) + shut * 0.25;
      people.forEach((p, i) => {
        if (p.thing) return;
        const [head, belly]: V[] = [[p.x, p.y + p.high * 0.85, p.z], [p.x, p.y + 0.6, p.z]];
        const crate = crates.some((n) => between3(eye, belly, world.props[n], 0.8));
        // Nothing is worse than a post in the first picture.
        hidden += (t === from ? 2.5 : 1) * (i ? 1.2 : 2) * ((sight!(eye, head) ? 0 : 1) + (crate ? 1.1 : sight!(eye, belly) ? 0 : 0.7)) * 1.6;
      });
    }
    const score = c.score - hidden / Math.ceil(spots.length / 2);
    if (!best || score > best.score) best = { ...c, score };
  }
  // The camera lives as long as the film, and must not hold on to every leaf around it.
  sight = undefined;
  const { way, far, high, spin } = best!;
  // Never up and down with the ground: as high as the highest place on its way.
  const floor = Math.max(...spots.map(({ t, m }) => { const a = way + spin * (t - (from + to) / 2); return landHeight(m.x + Math.sin(a) * far, m.z + Math.cos(a) * far) + 0.5 - m.y; }));
  return {
    way,
    score: best!.score,
    see(t) {
      const m = middle(t);
      const a = way + spin * (t - (from + to) / 2);
      // It creeps nearer all the while.
      const d = far * (1.04 - 0.1 * clamp((t - from) / (to - from), 0, 1));
      const edge = SIZE + 40;
      return {
        from: [clamp(m.x + Math.sin(a) * d, -edge, edge), Math.max(m.y + Math.max(high, Math.min(floor, high + 1.6)), dry(m.x + Math.sin(a) * d, m.z + Math.cos(a) * d, 0.35)), clamp(m.z + Math.cos(a) * d, -edge, edge)],
        // Upright, the boat lies in the lower half and the sky above it.
        to: [m.x, m.y + (sea && tall ? 1.5 : 0.85), m.z], fov,
      };
    },
  };
}

/** The whole film. `pause` lets the page breathe between pieces. Each is in `pieces` as soon as it is cut. */
export async function cut(tape: Tape, list: Moment[], roles: Role[], tall: boolean, around: Around, pause: Pause, pieces: Piece[] = [], each?: () => void): Promise<Piece[]> {
  for (const m of list) {
    try {
      const shots = [...tape.read(m.from - 0.3, m.to + 0.3)];
      if (shots.length < 4) continue;
      const piece = new Piece(m, shots, roles);
      await piece.film(tall, around, pause);
      pieces.push(piece);
      each?.();
    } catch (e) { failed(`a scene, ${m.kind}`, e); }
  }
  return pieces;
}
