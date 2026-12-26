/**
 * The second way out (docs/hill-climb/wayout.md): call for help. The field radio sleeps until only one part is
 * missing. Then somebody holds E at it until they are heard: the whole island hears that too, and the killer can smash it; it
 * can be mended. Help comes for all to see: a glowing balloon drifts over the island and lands in a clearing far from the
 * boat. It holds one, or two in a big room. His knife lets air out, the burner puts it back. Whoever flies is saved, but the
 * crew has only won once the boat gets away too (`crewAway`).
 *
 * Without `world.out` nothing here runs or draws a random number.
 */
import { IN_BOAT, isPart, type Game, type Input, type Item, type Player, type World } from './game';
import { atan2, cos, hypot, sin } from './exact';
import { BOAT, CAMP, DECOR, MAP, PLACES, SIZE, SOLIDS, dist, floorAt, inRavine, isBlocked, landHeight, makeRng, pavedAt, type Solid, type Vec2 } from './island';
import { viewFrom } from './arrive';
import { angleBetween } from './move';

export interface Balloon {
  /** The radio, and which way it faces. */
  radio: Vec2 & { y: number };
  face: number;
  /** Awake: only one part is missing. */
  on: boolean;
  /** How far the call is, 0 to 1, in fortieths, and whether somebody is at it. */
  call: number;
  live: boolean;
  /** Smashed, and how much of that is left to mend: 1 to 0. */
  broken: number;
  /** When it lands, or 0 as long as nobody has been heard. */
  comes: number;
  /** Where the basket stands, and which way the empty canvas lies. Until it is on its way this is the radio's place. */
  at: Vec2 & { y: number };
  yaw: number;
  /** 0 to 1, in fortieths. */
  air: number;
  /** It has been full, and has not lost much since: it carries people. */
  full: boolean;
  lit: boolean;
  /** When it left, or 0. */
  left: number;
  /** The last light they threw down from up there, where it lies and when they let go of it. */
  flare?: Vec2 & { y: number; from: number };
  /** How many they have thrown. */
  flares: number;
}

/** Up to this room size, a single passenger can leave on any regular night. */
const EVERY_NIGHT = 6;
export const regularRadio = (players: number): boolean => players >= 5 && players <= EVERY_NIGHT;

/** Small rooms have no second way out: there one seat is half the crew. */
export const seatsFor = (players: number): number => (players < 5 ? 0 : regularRadio(players) ? 1 : 2);
/** The radio wakes when so many parts are still missing. */
const WAKES = 1;
/** How many parts are in the boat of those the radio waits for. */
export const wakesAt = (items: Item[]): [number, number] => {
  const parts = items.filter(isPart), needs = parts.length - WAKES;
  return [Math.min(needs, parts.filter((i) => i.holder === IN_BOAT).length), needs];
};
/** Seconds at the radio for one alone. */
export const CALL = 24;
/** Once it has left, whoever is still there plays on for the boat, without a clock. Only when nobody has pressed a key for so long does the totem take them: a deserted match must end. */
export const STAY = 300;
/** Seconds from the answer to the ground. */
export const DRIFT = 40;
const MEND = 12;
export const landed = (o: Balloon, time: number): boolean => o.comes > 0 && time >= o.comes;
/** Seconds of flame for one pair of hands. */
export const FILL = 45;
/** Two are this much quicker, more do not help. */
export const TEAM = 1.6;
/** Below this it carries nobody. Whole and full it waits for them there; torn, with nobody at the burner, it is empty after so long. */
const SAG = 320;
export const CARRIES = 0.8;
const COOLS = 3;
/** What one blow lets out. */
const TEAR = 0.25;
/** Seconds until he can cut it again. */
const TEAR_AGAIN = 5;
/** Cutting the rope: with every place taken, and with an empty one. */
export const CUT = 3;
export const CUT_ALONE = 7;
/** A light from the basket: how long until the next one, how long it falls and burns, and how far they can throw it. */
export const FLARE_AGAIN = 20;
export const FLARE_FALLS = 1.4;
export const FLARE_BURNS = 9;
const FLARE_FAR = 130;
/** How many each of them has. */
const FLARES = 2;
/** Whoever has flown off can throw one now. */
export const mayFlare = (w: Pick<World, 'out' | 'time' | 'players'>, p: { status: string; seat?: number }): boolean =>
  flew(p) && !!w.out?.left && w.out.flares < FLARES * w.players.filter(flew).length && w.time - w.out.left > 6 && w.time - (w.out.flare?.from ?? -99) > FLARE_AGAIN;
/** Everybody is told when it gets this far. */
const CALLS = [0.01, 0.34, 0.67, 1];
export const HALF = 0.78;
const [CLIMB, FAST] = [1.6, 3.4];
const HANG = 24;

export const seated = (w: Pick<World, 'players'>) => w.players.filter((p) => p.seat > 0);
export const cutTime = (w: Pick<World, 'players'>) => (seated(w).length >= seatsFor(w.players.length) ? CUT : CUT_ALONE);
/** How far somebody stands from the side of the basket. */
export function besides(o: Balloon, p: Vec2): number {
  const [s, c, dx, dz] = [sin(o.yaw), cos(o.yaw), p.x - o.at.x, p.z - o.at.z];
  return hypot(Math.max(0, Math.abs(dx * c - dz * s) - HALF), Math.max(0, Math.abs(dx * s + dz * c) - HALF));
}
export const atRadio = (o: Balloon, p: Vec2 & { y: number }): boolean => dist(o.radio, p) <= 1.9 && Math.abs(p.y - o.radio.y) <= 1.6;
/** What E does there. */
export function flyFor(w: Pick<World, 'out' | 'players' | 'time'>, p: Player): 'call' | 'mend' | 'burn' | 'climb' | 'cut' | undefined {
  const o = w.out;
  if (!o || o.left || p.role === 'killer' || p.status !== 'up') return undefined;
  if (p.seat) return o.full ? 'cut' : 'burn';
  if (p.carry >= 0 || p.grip >= 0 || p.hiding >= 0) return undefined;
  if (!o.comes) return !o.on || !atRadio(o, p) ? undefined : o.broken ? 'mend' : 'call';
  if (!landed(o, w.time) || besides(o, p) > 1.2 || Math.abs(p.y - o.at.y) > 1.6) return undefined;
  return !o.full ? 'burn' : seated(w).length < seatsFor(w.players.length) ? 'climb' : undefined;
}

export function balloonSolids(o: Balloon | undefined, time: number): Solid[] {
  if (!o) return [];
  const list: Solid[] = [{ x: o.radio.x, z: o.radio.z, y0: o.radio.y - 0.5, y1: o.radio.y + 1.15, r: 0, hx: 0.5, hz: 0.36, cos: cos(o.face), sin: sin(o.face), bounce: 0, id: -9 }];
  if (landed(o, time) && !o.left) list.push({ x: o.at.x, z: o.at.z, y0: o.at.y - 0.5, y1: o.at.y + 1.1, r: 0, hx: HALF, hz: HALF, cos: cos(o.yaw), sin: sin(o.yaw), bounce: 0, id: -9 });
  return list;
}

/** Where it lands: a clearing with open sky, far from the boat and from where the killer wakes. From the island's number, so it is the same in every browser. */
export function clearing(): Pick<Balloon, 'at' | 'yaw'> {
  const rng = makeRng((MAP % 2 ** 32) ^ 0xba11);
  const tall = SOLIDS.filter((o) => o.y1 - landHeight(o.x, o.z) > 1.9);
  let best: Vec2 = CAMP;
  let most = -Infinity;
  for (let i = 0; i < 900; i++) {
    const [a, r] = [rng() * Math.PI * 2, Math.sqrt(rng()) * SIZE];
    const p = { x: Math.round(cos(a) * r * 10) / 10, z: Math.round(sin(a) * r * 10) / 10 };
    const y = landHeight(p.x, p.z);
    if (y < 0.7 || isBlocked(p.x, p.z) || inRavine(p) || Math.abs(floorAt(p.x, p.z, y + 0.3, 0.6).y - y) > 0.12) continue;
    let steep = 0;
    let shut = 0;
    for (let k = 0; k < 12; k++) {
      const [far, b] = [k % 2 ? 3.4 : 1.9, (k / 12) * Math.PI * 2];
      const q = { x: p.x + cos(b) * far, z: p.z + sin(b) * far };
      steep = Math.max(steep, Math.abs(landHeight(q.x, q.z) - y));
      if (isBlocked(q.x, q.z)) shut++;
    }
    let sky = 9;
    for (const o of tall) sky = Math.min(sky, hypot(o.x - p.x, o.z - p.z) - Math.max(o.r, o.hx, o.hz));
    const score = Math.min(sky, 6) * 3 - Math.max(0, 4.6 - sky) * 8 - steep * 9 - shut * 5 - pavedAt(p.x, p.z) * 6
      - Math.max(0, 95 - dist(p, BOAT)) * 0.6 - Math.max(0, 42 - dist(p, CAMP)) * 0.6 - Math.max(0, dist(p, BOAT) - 170) * 0.15;
    if (score > most) [most, best] = [score, p];
  }
  return { at: { ...best, y: Math.round(floorAt(best.x, best.z, landHeight(best.x, best.z) + 0.3, 0.6).y * 100) / 100 }, yaw: Math.round(rng() * 628) / 100 };
}

/** Where the radio stands: under the Radio Tower's mast if there is one, else beside a road. In the open, away from the boat and the landing. */
export function radioSpot(land: Vec2): Pick<Balloon, 'radio' | 'face'> {
  const rng = makeRng((MAP % 2 ** 32) ^ 0x4ad10);
  const tower = PLACES.find((p) => p.name === 'Radio Tower' && dist(p, BOAT) > 60);
  const things = SOLIDS.filter((o) => o.y1 - landHeight(o.x, o.z) > 0.5);
  let best: Vec2 = CAMP;
  let most = -Infinity;
  for (let i = 0; i < 700; i++) {
    const [a, r] = [rng() * Math.PI * 2, Math.sqrt(rng()) * (tower && i < 350 ? 13 : SIZE)];
    const from = tower && i < 350 ? tower : { x: 0, z: 0 };
    const p = { x: Math.round((from.x + cos(a) * r) * 10) / 10, z: Math.round((from.z + sin(a) * r) * 10) / 10 };
    const y = landHeight(p.x, p.z);
    if (y < 0.7 || isBlocked(p.x, p.z) || inRavine(p) || Math.abs(floorAt(p.x, p.z, y + 0.3, 0.6).y - y) > 0.12) continue;
    let steep = 0;
    let shut = 0;
    let road = 0;
    for (let k = 0; k < 8; k++) {
      const q = { x: p.x + cos(k * 0.785) * 1.8, z: p.z + sin(k * 0.785) * 1.8 };
      steep = Math.max(steep, Math.abs(landHeight(q.x, q.z) - y));
      if (isBlocked(q.x, q.z)) shut++;
      road = Math.max(road, pavedAt(p.x + cos(k * 0.785) * 4, p.z + sin(k * 0.785) * 4));
    }
    let room = 3;
    for (const o of things) room = Math.min(room, hypot(o.x - p.x, o.z - p.z) - Math.max(o.r, o.hx, o.hz));
    const score = room * 4 - Math.max(0, 1.6 - room) * 12 - steep * 14 - shut * 6 - pavedAt(p.x, p.z) * 12 + road * 5
      + (tower ? Math.max(0, 14 - dist(p, tower)) : 0) - Math.max(0, 75 - dist(p, BOAT)) * 0.8 - Math.max(0, 36 - dist(p, CAMP)) * 0.6 - Math.max(0, 55 - dist(p, land)) * 0.5;
    if (score > most) [most, best] = [score, p];
  }
  return { radio: { ...best, y: Math.round(floorAt(best.x, best.z, landHeight(best.x, best.z) + 0.3, 0.4).y * 100) / 100 }, face: Math.round(rng() * 628) / 100 };
}

export function firstBalloon(land: Vec2 = clearing().at): Balloon {
  const set = radioSpot(land);
  return { ...set, on: false, flares: 0, call: 0, live: false, broken: 0, comes: 0, at: { ...set.radio }, yaw: 0, air: 1, full: true, lit: false, left: 0 };
}

/** So high it hangs over the radio before anybody has called, on a rope. */
export const HANGS = 40;
/** From its basket to the middle of its canvas. */
const MIDDLE = 7;
/** Before anybody calls, its flame roars up for a moment every so often: they look up, and there it is. First when everybody has just woken. */
export const breath = (time: number): boolean => (time + 7.5) % 9 < 2.4;
/** The leaves and hanging boughs of a tree as it is drawn, which is up to a third taller than its size says: how far they reach, and from which height to which. */
const LEAVES: Record<string, [wide: number, low: number, high: number]> = { jungle: [5.3, 2.4, 17.5], tree: [2.8, 2.2, 9.4], palm: [3.2, 3.2, 10.8] };
/** Does somebody standing here have the hanging balloon in their sky, past trees, hills and houses? Not for guests: only the host asks. */
export function inSky(o: Balloon, p: Vec2 & { y: number }): boolean {
  const way = atan2(o.radio.x - p.x, o.radio.z - p.z);
  // From their own eyes, and from the camera behind them.
  return clearTo(o, p) && clearTo(o, { x: p.x - sin(way) * 3, y: p.y, z: p.z - cos(way) * 3 });
}
function clearTo(o: Balloon, p: Vec2 & { y: number }): boolean {
  const [dx, dz] = [o.radio.x - p.x, o.radio.z - p.z];
  const far = hypot(dx, dz) || 1;
  const [ux, uz, from, to] = [dx / far, dz / far, p.y + 2, o.radio.y + HANGS + MIDDLE];
  const between = [...DECOR.filter((d) => LEAVES[d.kind]).map((d) => ({ d, leaves: LEAVES[d.kind] })), ...SOLIDS.filter((b) => b.y1 - p.y > 3).map((b) => ({ d: b, leaves: undefined }))]
    .map((b) => ({ ...b, along: (b.d.x - p.x) * ux + (b.d.z - p.z) * uz, aside: (b.d.x - p.x) * uz - (b.d.z - p.z) * ux }))
    .filter((b) => b.along > -2 && b.along < far && Math.abs(b.aside) < 14);
  // Its left, its right, its middle and its top. Three of the four are enough.
  let clear = 0;
  for (const [side, up] of [[-2.4, 0], [2.4, 0], [0, 0], [0, 3]]) {
    const at = (d: number) => from + ((to + up - from) * d) / far;
    let free = true;
    for (let d = 3; free && d < far && at(d) < 45; d += 3) free = landHeight(p.x + ux * d, p.z + uz * d) < at(d);
    clear += free && between.every(({ d, leaves, along, aside }) => {
      const off = Math.abs(aside - (side * along) / far);
      if ('y1' in d) return off > Math.max(d.r, Math.min(d.hx, d.hz)) || at(along) > d.y1 || at(along) < d.y0;
      const [wide, low, high] = leaves!.map((n) => n * d.scale);
      if (off > wide) return true;
      const half = Math.sqrt(wide * wide - off * off);
      return along + half < 0 || at(along + half) < d.y + low || at(Math.max(0, along - half)) > d.y + high;
    }) ? 1 : 0;
  }
  return clear > 2;
}
/** For whoever wakes here looking at their first mark: turned so that the balloon is in the picture as well, no more than `most` from its middle. Undefined where that cannot be. */
export function wakesFor(o: Balloon, p: Vec2 & { y: number }, yaw: number, most: number): number | undefined {
  const [dx, dz] = [o.radio.x - p.x, o.radio.z - p.z];
  const off = angleBetween(yaw, atan2(dx, dz));
  if (hypot(dx, dz) < 75 || Math.abs(off) > most + 0.42 || !inSky(o, p)) return undefined;
  // Half the way, so that both are to the sides of the middle.
  return yaw + Math.sign(off) * Math.max(Math.abs(off) - most, Math.min(0.42, Math.abs(off) / 2));
}
/** Where no mark and the balloon are to be seen together: the nearest open place that has the balloon before it. */
export function wakesUnder(o: Balloon, from: Vec2, ok: (p: Vec2) => boolean): (Vec2 & { y: number; yaw: number }) | undefined {
  for (let i = 0; i < 900; i++) {
    const [a, r] = [i * 2.4, 5 * Math.sqrt(i)];
    const p = { x: from.x + cos(a) * r, z: from.z + sin(a) * r };
    const high = landHeight(p.x, p.z);
    if (high < 0.7 || hypot(o.radio.x - p.x, o.radio.z - p.z) < 75 || isBlocked(p.x, p.z)) continue;
    const at = { ...p, y: floorAt(p.x, p.z, high + 0.5, 0.3).y };
    const yaw = atan2(o.radio.x - p.x, o.radio.z - p.z);
    if (viewFrom(at, yaw) > 7 && ok(p) && inSky(o, at)) return { ...at, yaw };
  }
  return undefined;
}
/** How far to look up when it begins, so that it is under the signs at the top. */
export function wakesUp(o: Balloon | undefined, p: Vec2 & { y: number; aim: number }): number {
  if (!o || o.comes) return 0;
  const [dx, dz] = [o.radio.x - p.x, o.radio.z - p.z];
  if (Math.abs(angleBetween(p.aim, atan2(dx, dz))) > 0.75) return 0;
  return Math.min(0.3, Math.max(0, atan2(o.radio.y + HANGS + MIDDLE + 4 - p.y - 2, hypot(dx, dz)) - 0.3));
}
/** Where the basket is. All night it hangs over the radio that calls it. Then it drifts to its clearing over whatever stands in the way, and comes straight down. After it has left: up, and to the boat, where it hangs. */
export function basketAt(o: Balloon, time: number): Vec2 & { y: number } {
  if (!o.comes) return { x: o.radio.x, z: o.radio.z, y: o.radio.y + HANGS };
  if (!o.left && time < o.comes) {
    const t = Math.min(DRIFT, o.comes - time);
    // Down over the clearing in the last 9 seconds, and before that it slows.
    const u = 1 - Math.max(0, t - 9) / (DRIFT - 9);
    const go = u * u * (3 - 2 * u);
    const [dx, dz] = [o.at.x - o.radio.x, o.at.z - o.radio.z];
    const [x, z, l] = [o.radio.x + dx * go, o.radio.z + dz * go, hypot(dx, dz) || 1];
    let crest = o.at.y;
    for (let d = -8; d <= 16; d += 8) crest = Math.max(crest, landHeight(x + (dx / l) * d, z + (dz / l) * d));
    const [down, near, first] = [Math.min(1, t / 9), Math.min(1, ((1 - go) * l) / 40), Math.min(1, (DRIFT - t) / 8)];
    const over = o.at.y + 17 * down * down * (3 - 2 * down) + (crest - o.at.y + 12) * near * near * (3 - 2 * near);
    const from = o.radio.y + HANGS;
    return { x, z, y: from + (over - from) * first * first * (3 - 2 * first) };
  }
  if (!o.left) return o.at;
  const t = Math.max(0, time - o.left);
  const far = dist(o.at, BOAT);
  // Not right over the pier: from there one looks down on it.
  const way = Math.max(1, far - 26);
  const go = Math.min(way, (Math.max(0, t - 4) ** 2 / (Math.max(0, t - 4) + 12)) * FAST);
  const [dx, dz] = [(BOAT.x - o.at.x) / far, (BOAT.z - o.at.z) / far];
  const [x, z] = [o.at.x + dx * go, o.at.z + dz * go];
  let crest = o.at.y;
  for (let d = Math.max(0, go - 12); d < go + 70; d += 6) crest = Math.max(crest, landHeight(o.at.x + dx * Math.min(d, way), o.at.z + dz * Math.min(d, way)));
  const up = Math.min(1, (t * CLIMB) / (HANG + 10));
  return { x, z, y: o.at.y + (Math.max(HANG, crest + 12) - o.at.y) * up * up * (3 - 2 * up) };
}
/** Where somebody stands in it. */
export function placeIn(o: Balloon, seat: number, time: number): Vec2 & { y: number } {
  const b = basketAt(o, time);
  const side = seat === 1 ? -0.36 : 0.36;
  return { x: b.x + cos(o.yaw) * side, z: b.z - sin(o.yaw) * side, y: b.y + 0.2 };
}

/** The host's side. save.ts keeps its fields, so they must stay plain. */
export class Flight {
  /** Finer than anybody is told. */
  private air = 1;
  private call = 0;
  private broken = 0;
  private torn = 0;
  private hands = new Set<number>();
  /** Where it will land. Nobody is told before it is on its way. */
  private land?: Pick<Balloon, 'at' | 'yaw'>;
  private quiet = 9;
  private roar = 0;
  private called = 0;
  /** Who has not let go of E since they climbed in or filled it, so that nobody leaves by accident. */
  private spent = new Set<number>();

  constructor(private readonly game: Game) {}

  /** Puts the radio on the island. */
  begin(): Balloon {
    this.land = clearing();
    return firstBalloon(this.land.at);
  }

  private get o(): Balloon | undefined {
    return this.game.world.out;
  }

  /** E and Space, for whoever is at the basket or in it. True when that was all they did. */
  use(p: Player, input: Input, jumped = false): boolean {
    const { o } = this;
    if (!o) return false;
    if (!input.use) this.spent.delete(p.id);
    if (p.seat && jumped) {
      this.spill(p, p.aim);
      this.game.sound('hide', p);
      return true;
    }
    const what = flyFor(this.game.world, p);
    if ((what === 'burn' || what === 'call' || what === 'mend') && input.use) {
      if (!this.hands.has(p.id)) this.hands.add(p.id);
      this.spent.add(p.id);
      p.hold += 1 / 60;
      return true;
    }
    if (what === 'climb' && input.tapUse) {
      p.seat = seated(this.game.world)[0]?.seat === 1 ? 2 : 1;
      p.hold = 0;
      this.spent.add(p.id);
      this.pin(p, o);
      this.game.sound('hide', p);
      return true;
    }
    if (what === 'cut' && input.use && !this.spent.has(p.id)) {
      p.hold += 1 / 60;
      if (Math.floor(p.hold / 0.8) !== Math.floor((p.hold - 1 / 60) / 0.8)) this.game.sound('pull', p);
      if (p.hold >= cutTime(this.game.world)) this.leave(o, p);
      return true;
    }
    if (p.seat) p.hold = 0;
    return p.seat > 0;
  }

  /** They see him from up there, and those on the ground do not: a light where they look. */
  point(p: Player, input: Input): void {
    const { o } = this;
    if (!o || !mayFlare(this.game.world, p)) return;
    const down = Math.tan(input.pitch);
    for (let d = 4; d < FLARE_FAR; d += 1.5) {
      const q = { x: Math.round((p.x + sin(input.yaw) * d) * 10) / 10, z: Math.round((p.z + cos(input.yaw) * d) * 10) / 10 };
      const ground = Math.max(0, landHeight(q.x, q.z));
      if (p.y + 1.2 - down * d > ground) continue;
      o.flare = { ...q, y: Math.round(ground * 10) / 10, from: Math.round(this.game.world.time * 100) / 100 };
      o.flares++;
      this.game.sound('flare', o.flare);
      this.game.ping(o.flare, 'flare');
      return;
    }
  }

  private pin(p: Player, o: Balloon): void {
    const { grounded } = p;
    Object.assign(p, placeIn(o, p.seat, this.game.world.time), { vx: 0, vy: 0, vz: 0, speed: 0, grounded: grounded || true, pose: 0 });
    // Whoever stands still faces where they look.
    p.yaw = p.aim;
  }

  /** Out of the basket, over its side: by themselves, pulled or knocked. */
  spill(p: Player, way: number): void {
    const { o } = this;
    if (!p.seat || !o || o.left) return;
    p.seat = 0;
    p.hold = 0;
    this.spent.add(p.id);
    this.beside(o, p, way);
  }

  /** To the side they are pushed to, or the next one with room. */
  private beside(o: Balloon, p: Player, way: number): void {
    for (let k = 0; k < 8; k++) {
      const a = way + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.785;
      const q = { x: o.at.x + sin(a) * 1.75, z: o.at.z + cos(a) * 1.75 };
      if (isBlocked(q.x, q.z) && k < 7) continue;
      Object.assign(p, q, { y: floorAt(q.x, q.z, o.at.y + 0.6, 0.3).y });
      return;
    }
  }

  /** His blow, into the canvas or the ropes. True when it did something. */
  slash(k: Player): boolean {
    const { o } = this;
    const { time } = this.game.world;
    if (o && !o.comes) {
      if (!o.on || o.broken || dist(o.radio, k) > 2.6 || sin(k.aim) * (o.radio.x - k.x) + cos(k.aim) * (o.radio.z - k.z) < 0) return false;
      // Smashed: half of what was said has to be said again.
      this.broken = o.broken = 1;
      this.call = o.call = Math.round(this.call * 20) / 40;
      this.game.sound('clang', o.radio);
      return true;
    }
    if (!o || o.left || !landed(o, time) || this.air <= 0.01 || besides(o, k) > 2.4) return false;
    if (sin(k.aim) * (o.at.x - k.x) + cos(k.aim) * (o.at.z - k.z) < 0) return false;
    // The blade has to come out of the cloth first: standing there and slashing is not the end of it.
    if (time < this.torn) return false;
    this.torn = time + TEAR_AGAIN;
    this.air = Math.max(0, this.air - TEAR);
    o.air = Math.round(this.air * 40) / 40;
    this.game.sound('rip', o.at);
    return true;
  }

  step(dt: number): void {
    const { o, game } = this;
    if (!o) return;
    const { world } = game;
    // Another browser took over and only knows what it saw.
    if (Math.abs(this.air - o.air) > 0.03) this.air = o.air;
    if (o.left) {
      for (const p of seated(world)) this.pin(p, o);
      if (Math.min(world.time - o.left, game.untouched) > STAY && world.sailing <= 0) for (const p of world.players) if (p.role === 'survivor' && (p.status === 'up' || p.status === 'down')) p.status = 'ghost';
      return;
    }
    if (!o.comes) return this.radio(o, dt);
    if (!landed(o, world.time)) return this.drift(o, dt);
    const burning = [...this.hands].filter((id) => flyFor(world, world.players[id]) === 'burn').length;
    this.hands.clear();
    this.quiet = burning ? 0 : this.quiet + dt;
    if (burning) {
      this.air = Math.min(1, this.air + (dt / FILL) * (burning > 1 ? TEAM : 1));
      game.progress();
      this.roar -= dt;
      if (this.roar <= 0) {
        this.roar = 1.4;
        game.sound('burner', o.at);
      }
    } else if (this.quiet > COOLS) this.air = Math.max(o.full ? CARRIES : 0, this.air - dt / SAG);
    o.lit = this.quiet < 0.5;
    o.air = Math.round(this.air * 40) / 40;
    if (this.air >= 1) o.full = true;
    else if (this.air < CARRIES) o.full = false;
    // It calls at every step forward, and again when it has lost that step.
    while (this.called > 0 && this.air < CALLS[this.called - 1] - 0.12) this.called--;
    if (burning && this.called < CALLS.length && this.air >= CALLS[this.called]) {
      this.called++;
      game.ping(o.at, 'air');
    }
    for (const p of seated(world)) {
      if (p.status !== 'up') p.seat = 0;
      else this.pin(p, o);
    }
  }

  private radio(o: Balloon, dt: number): void {
    const { game } = this;
    const { world } = game;
    if (!o.on) {
      this.hands.clear();
      if (game.parts.filter((i) => i.holder !== IN_BOAT).length > WAKES) return;
      // It crackles, and everybody sees where.
      o.on = true;
      game.sound('radio', o.radio);
      game.ping(o.radio, 'radio');
    }
    if (Math.abs(this.call - o.call) > 0.03) this.call = o.call;
    if (Math.abs(this.broken - o.broken) > 0.06) this.broken = o.broken;
    const busy = [...this.hands].filter((id) => ['call', 'mend'].includes(flyFor(world, world.players[id]) ?? '')).length;
    this.hands.clear();
    this.quiet = busy ? 0 : this.quiet + dt;
    o.live = !this.broken && this.quiet < 0.5;
    if (!busy) return;
    game.progress();
    const speed = busy > 1 ? TEAM : 1;
    this.roar -= dt;
    if (this.broken) {
      this.broken = Math.max(0, this.broken - (dt / MEND) * speed);
      o.broken = Math.ceil(this.broken * 20) / 20;
      if (this.roar <= 0) {
        this.roar = 0.9;
        game.sound('pull', o.radio);
      }
      return;
    }
    this.call = Math.min(1, this.call + (dt / CALL) * speed);
    o.call = Math.round(this.call * 40) / 40;
    if (this.roar <= 0) {
      this.roar = 1.9;
      game.sound('radio', o.radio);
    }
    // Everybody is told when somebody starts, and twice on the way.
    if (this.called < 3 && this.call >= this.called / 3) {
      this.called++;
      game.ping(o.radio, 'radio');
    }
    if (this.call < 1) return;
    const land = this.land ?? clearing();
    Object.assign(o, { at: { ...land.at }, yaw: land.yaw, live: false, lit: true, comes: Math.round((world.time + DRIFT) * 100) / 100 });
    this.called = this.roar = 0;
    game.sound('answer', o.radio);
    // Two signs at once, here and there: this one brings that one.
    game.ping(o.radio, 'radio');
    game.ping(o.at, 'air');
  }

  private drift(o: Balloon, dt: number): void {
    const { game } = this;
    this.hands.clear();
    this.roar -= dt;
    if (this.roar <= 0) {
      this.roar = 4;
      game.sound('burner', basketAt(o, game.world.time));
    }
    if (game.world.time + dt < o.comes) return;
    this.quiet = 0;
    this.called = CALLS.length;
    game.sound('land', o.at);
    game.ping(o.at, 'air');
    // Nobody is under it.
    for (const p of game.world.players) if (besides(o, p) < 0.35 && Math.abs(p.y - o.at.y) < 2 && p.status !== 'escaped') this.beside(o, p, atan2(p.x - o.at.x, p.z - o.at.z));
  }

  private leave(o: Balloon, by: Player): void {
    const { world, weight } = this.game;
    const aboard = seated(world);
    o.left = Math.round(world.time * 100) / 100;
    o.lit = true;
    for (const p of aboard) Object.assign(p, { status: 'escaped', hold: 0, windup: 0, stun: 0, emote: 0 });
    // An empty place, and a friend who could have had it.
    if (aboard.length < seatsFor(world.players.length)) {
      for (const q of world.players) if (q.role === 'survivor' && (q.status === 'up' || q.status === 'down') && dist(q, o.at) < 30) weight.acts.push({ what: 'left', by: by.id, to: q.id, at: world.time });
    }
    this.game.sound('lift', o.at);
    this.game.ping(o.at, 'air');
  }
}

/** Whether this one got away by air. */
export const flew = (p: { status: string; seat?: number }) => p.status === 'escaped' && (p.seat ?? 0) > 0;
