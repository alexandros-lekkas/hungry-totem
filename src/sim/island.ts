/**
 * The island: ground, places, buildings and everything solid. No rendering here.
 *
 * Every match has its own island, made from one number. There is only ever one island at a time:
 * buildIsland() replaces PLACES, SOLIDS and the rest, and everyone who imported them sees the new ones.
 * All browsers in a match build the same island, so use only `rng` here, and never a random sort()
 * (browsers call the comparison a different number of times).
 * For the same reason use exact.ts for sin, cos and the like. What the land looks like is in terrain.ts and roads.ts,
 * the places in landmarks.ts, the small unnamed ones in nooks.ts.
 */
import { noStands, placeStands, type PrizeKind } from './prizes';
import { atan2, clamp, cos, hypot, makeRng, mix, noise, sin, smooth } from './exact';
import { frame } from './frame';
import { KINDS, VOLCANO, ring, type Kind } from './landmarks';
import { OBSERVATORY, type Table } from './observatory';
import { CARGO, type Rope } from './cargo';
import type { Gun } from './shot';
import { NOOKS, type Nook } from './nooks';
import { Router } from './roads';
import { BODY, PLANK, STONE, Site, WOOD, addDecor, type Rng } from './site';
import { GATE, HOUSE, HOUSES, LANES, bellHouse, boathouse, fromHouse, mill, moonHall, postOffice, toHouse, type House, type Lock, type LockKind } from './vaulthouse';
import { hangBoards } from './trees';
import { coastSpot, inlandOf, makeCoast, makeHeights, makeRiver, measureRiver, type Terrain } from './terrain';

export interface Vec2 {
  x: number;
  z: number;
}

export interface Place extends Vec2 {
  name: string;
  /** Radius of flattened ground around the place. */
  flat: number;
}

/** Something you cannot walk through: an upright cylinder (r > 0) or a turned box. */
export interface Solid extends Vec2 {
  y0: number;
  y1: number;
  r: number;
  hx: number;
  hz: number;
  sin: number;
  cos: number;
  /** Upward speed given to whoever lands on it. */
  bounce: number;
  /** Which loose thing this is, for the ones that move. */
  id?: number;
  /** Bars: they stop bodies, not eyes. */
  thin?: boolean;
}

/** A visible block of a building. */
export interface Block extends Vec2 {
  y: number;
  hx: number;
  hy: number;
  hz: number;
  turn: number;
  color: string;
  /** Drawn as it is, in render/nooks.ts. The rest are walls and floors that buildings.ts dresses up. */
  plain?: boolean;
}

export interface Roof extends Vec2 {
  y: number;
  w: number;
  d: number;
  h: number;
  turn: number;
  color: string;
  plain?: boolean;
}

/** One building site: its blocks in its own turned space, and its doors and windows. For drawing only. */
export interface Spot extends Vec2 {
  kind: string;
  y: number;
  turn: number;
  blocks: Block[];
  gaps: { x: number; z: number; side: boolean; y0: number; y1: number; width: number }[];
  /** What is indoors, and how little of the night's light gets in there: 0 none is kept out, 1 all of it. */
  rooms: { x: number; z: number; w: number; d: number; y0: number; y1: number; dark: number }[];
  /** A corner of 3 x 3 m that is no way through, for something to be locked up in. `turn` looks out of the corner into the room. */
  corner?: Vec2 & { y: number; turn: number };
  /** Upstairs, where something worth the climb lies: which kind of thing, and where. */
  loft?: (Vec2 & { y: number; kind: 'bandage' | 'coconut' })[];
  /** What only this place has, and where it would like to lie (prizes.ts). Without `y` on the ground. */
  prize?: Vec2 & { kind: PrizeKind; y: number; turn: number };
  /** The stairs to that floor: top and foot. */
  climbs?: { top: Vec2 & { y: number }; foot: Vec2 & { y: number } }[];
}

export type DecorKind =
  | 'palm' | 'tree' | 'jungle' | 'dead' | 'bush' | 'fern' | 'flower' | 'rock' | 'boulder' | 'stump' | 'shroom'
  | 'barrel' | 'locker' | 'tent' | 'lamp' | 'torch' | 'lighthouse' | 'mast' | 'bigtop' | 'tiki' | 'pillar' | 'umbrella'
  | 'lounger' | 'rowboat' | 'wreck' | 'bonfire' | 'trampoline' | 'sign' | 'reeds'
  | 'suitcase' | 'grave' | 'idol' | 'hammock' | 'cart' | 'arch' | 'plane' | 'rack' | 'dummy' | 'fallen' | 'well' | 'bones' | 'note' | 'perch' | 'stand';

export interface Decor extends Vec2 {
  kind: DecorKind;
  y: number;
  scale: number;
  turn: number;
  /** Boards are nailed to this tree (trees.ts). */
  climb?: boolean;
}

export type LooseKind = 'crate' | 'keg' | 'ball' | 'log' | 'powderkeg';
export interface Loose extends Vec2 {
  kind: LooseKind;
  y: number;
}

export { clamp, makeRng, noise, smooth };
export const dist = (a: Vec2, b: Vec2) => hypot(a.x - b.x, a.z - b.z);

// --- What the current island is -------------------------------------------------------------

/** The numbers the current island was made from. */
export let MAP = -1;
/** Average distance from the middle to the sea. Bigger matches get a bigger island. */
export let SIZE = 0;
export const sizeFor = (players: number) => 136 + 9 * players;

export let DOCK: Place;
export let CAMP: Place;
/** The dock, the campfire, then this island's pick of landmarks. */
export let PLACES: Place[] = [];
export let ROADS: Vec2[][] = [];
export let BLOCKS: Block[] = [];
export let ROOFS: Roof[] = [];
export let SPOTS: Spot[] = [];
export let DECOR: Decor[] = [];
export let LOOSE: Loose[] = [];
export let HIDING_SPOTS: Decor[] = [];
/** Warm lights, with their height. */
export let LAMPS: (Vec2 & { y: number; /** How strong, where 10 is a lamp outside. */ power?: number; /** Metres its light goes. */ reach?: number })[] = [];
export let SOLIDS: Solid[] = [];
/** While an island is planted, SOLIDS holds how much room each thing gets, and here wait the shapes one bumps into. So a better shape does not move a single tree. */
export let SHAPES: { rough: Set<Solid>; fine: Solid[] } | undefined;
/** The pool in the volcano. */
export let LAVA: (Vec2 & { y: number }) | undefined;
export const setLava = (at: Vec2 & { y: number }) => (LAVA = at);
/** Fresh water: lines of points running downhill, with the height of the water and its full width. */
export let STREAMS: (Vec2 & { y: number; w: number })[][] = [];
/** Sheets of water falling from y1 to y0 towards `yaw`. */
export let FALLS: (Vec2 & { yaw: number; y0: number; y1: number; w: number })[] = [];
/** Ways over the ravine: the middle, the way it runs, half its length, half its width and the height of its deck. */
export let BRIDGES: (Vec2 & { dx: number; dz: number; half: number; wide: number; y: number })[] = [];
/** The small places between the landmarks. */
export let SPARE: (Vec2 & { kind: string; r: number })[] = [];
/** Houses with a cage in them: vaulthouse.ts. */
export let LOCKS: Lock[] = [];
/** The table under the dome (observatory.ts), if this island has one. */
export let TABLES: Table[] = [];
/** The rope of the horn (cargo.ts), if the ship lies here. */
export let ROPES: Rope[] = [];
/** The cannon beside the circus (shot.ts). */
export let CANNONS: Gun[] = [];
/** Small paths, besides the roads. */
export let TRAILS: Vec2[][] = [];

let land: Terrain;
/** The outermost land in 256 directions. */
let rim = new Float32Array(256);

/** Ground heights on a one-metre grid, and how much of each square is road. */
export let EDGE = 0;
export let GRID = 0;
export let HEIGHTS = new Float32Array(0);
export let PAVED = new Uint8Array(0);
/** Squares nobody can walk on. */
export let BLOCKED = new Uint8Array(0);

/** Distance from the middle to the outermost land in a direction. Bays and lagoons can lie inside it: see inlandAt. */
export function shoreRadius(angle: number): number {
  const a = ((angle / (Math.PI * 2)) * 256 + 2560) % 256;
  const i = Math.floor(a);
  return mix(rim[i], rim[(i + 1) % 256], a - i);
}
/** Metres from the waterline. Negative at sea. */
export const inlandAt = (x: number, z: number) => inlandOf(land, x, z);

/** The ground itself, without floors, piers or crates on it. */
export function landHeight(x: number, z: number): number {
  const gx = clamp(x + EDGE, 0, GRID - 1.001);
  const gz = clamp(z + EDGE, 0, GRID - 1.001);
  const i = Math.floor(gx);
  const j = Math.floor(gz);
  const u = gx - i;
  const v = gz - j;
  const at = j * GRID + i;
  return (HEIGHTS[at] * (1 - u) + HEIGHTS[at + 1] * u) * (1 - v) + (HEIGHTS[at + GRID] * (1 - u) + HEIGHTS[at + GRID + 1] * u) * v;
}

const cell = (x: number, z: number) => {
  const i = Math.round(x + EDGE);
  const j = Math.round(z + EDGE);
  return i < 0 || j < 0 || i >= GRID || j >= GRID ? -1 : j * GRID + i;
};
export const isBlocked = (x: number, z: number) => {
  const c = cell(x, z);
  return c < 0 || BLOCKED[c] === 1;
};
export const pavedAt = (x: number, z: number) => {
  const c = cell(x, z);
  return c < 0 ? 0 : PAVED[c] / 255;
};

// --- The pier --------------------------------------------------------------------------------

/** The pier runs straight out to sea from the dock. Yaw 0 points along +z, as it does for people. */
export let PIER = { x: 0, z: 0, yaw: 0 };
export const PIER_SIZE = { length: 24, halfWidth: 1.8, top: 1.2 };
export let BOAT: Vec2;
/** The spot on the pier beside the boat. */
export let HELM: Vec2;

/** Where a point is, measured from the start of the pier: how far out, and how far to the side. */
export function alongPier(p: Vec2): { out: number; side: number } {
  const dx = p.x - PIER.x;
  const dz = p.z - PIER.z;
  const [s, c] = [sin(PIER.yaw), cos(PIER.yaw)];
  return { out: dx * s + dz * c, side: dx * c - dz * s };
}

export function pierPoint(out: number, side = 0): Vec2 {
  const [s, c] = [sin(PIER.yaw), cos(PIER.yaw)];
  return { x: PIER.x + s * out + c * side, z: PIER.z + c * out - s * side };
}

// --- Where everything goes -----------------------------------------------------------------------------

const toRiver = (p: Vec2) => {
  const c = cell(p.x, p.z);
  return c < 0 ? 99 : Math.abs(land.toRiver[c]);
};
/** Down in the ravine, or on its walls. */
export const inRavine = (p: Vec2) => toRiver(p) < 13;
const fromVolcano = (p: Vec2) => dist(p, land.volcano) - land.volcano.r;
/** The way out to sea at a place, as a yaw. */
const outward = (p: Vec2) => {
  let [gx, gz] = [0, 0];
  for (const k of [4, 9]) {
    gx += inlandAt(p.x + k, p.z) - inlandAt(p.x - k, p.z);
    gz += inlandAt(p.x, p.z + k) - inlandAt(p.x, p.z - k);
  }
  return atan2(-gx, -gz);
};

/** Tries spots and keeps the one with the most room. Anything above `enough` will do. */
function roomiest(tries: number, enough: number, spot: () => Vec2, room: (p: Vec2) => number): Vec2 & { room: number } {
  let best = { x: 0, z: 0, room: -Infinity };
  for (let i = 0; i < tries && (best.room < enough || i < 5); i++) {
    const p = spot();
    const r = room(p);
    if (r > best.room) best = { x: p.x, z: p.z, room: r };
  }
  return best;
}

/** Coast, volcano, ravine and dock first, because they have the least choice. Then the landmarks around them. */
function* layOut(rng: Rng): Steps<Kind[]> {
  // Even, because the coast is made on a two-metre grid.
  EDGE = Math.ceil(SIZE * 0.61) * 2 + 34;
  GRID = EDGE * 2 + 1;
  HEIGHTS = new Float32Array(GRID * GRID);
  PAVED = new Uint8Array(GRID * GRID);
  BLOCKED = new Uint8Array(GRID * GRID);
  yield;
  const inland = yield* makeCoast(rng, SIZE, EDGE);
  yield;
  land = {
    edge: EDGE, grid: GRID, inland, volcano: { x: 0, z: 0, r: SIZE * 0.29, h: SIZE * 0.2, bent: 1, sx: 0, sz: 0 }, river: { line: [], length: 0, ramps: [] },
    mesas: [], bars: [], islets: [], pools: [], hills: { x: Math.floor(rng() * 5000), z: Math.floor(rng() * 5000) },
    toRiver: new Float32Array(GRID * GRID), along: new Float32Array(GRID * GRID),
  };
  const far = Array.from({ length: 256 }, (_, i) => {
    const p = coastSpot(land, (i / 256) * Math.PI * 2, 0);
    return hypot(p.x, p.z);
  });
  rim = new Float32Array(far.map((_, i) => Math.max(...[-4, -2, 0, 2, 4].map((k) => far[(i + k + 256) % 256]))));

  const anywhere = () => {
    const a = rng() * Math.PI * 2;
    const r = Math.sqrt(rng()) * shoreRadius(a);
    return { x: cos(a) * r, z: sin(a) * r };
  };
  const around = (reach: number) => () => {
    const a = rng() * Math.PI * 2;
    const r = rng() * reach;
    return { x: cos(a) * r, z: sin(a) * r };
  };
  CAMP = { name: 'Campfire', flat: 12, ...take(roomiest(30, 34, around(26), (p) => inlandAt(p.x, p.z))) };
  const lean = rng() * Math.PI * 2;
  Object.assign(land.volcano, { h: SIZE * (0.18 + rng() * 0.045), bent: rng(), sx: sin(lean), sz: cos(lean) });
  const cone = land.volcano.r;
  yield;
  Object.assign(land.volcano, take(roomiest(90, cone + 8, anywhere, (p) => Math.min(inlandAt(p.x, p.z) * 1.25, cone) + Math.min(8, dist(p, CAMP) - cone - 24) * 1.5)));

  yield;
  // The dock: a stretch of coast with open water in front of it.
  let dockOut = 0;
  let best = -Infinity;
  const wish = rng() * Math.PI * 2;
  for (let i = 0; i < 48 && best < 0; i++) {
    const p = coastSpot(land, wish + (i % 2 ? 1 : -1) * i * 0.065, 9);
    const [s, c] = [sin(p.out), cos(p.out)];
    let score = Math.min(0, fromVolcano(p) + 10) * 2 + Math.min(0, dist(p, CAMP) - 50);
    for (let d = 13; d <= 46; d += 3) for (const side of [-6, 0, 6]) score += Math.min(0, -(d - 9) * 0.62 - inlandAt(p.x + s * d + c * side, p.z + c * d - s * side));
    if (score > best) {
      best = score;
      dockOut = p.out;
      DOCK = { name: 'Old Dock', flat: 9, x: p.x, z: p.z };
    }
  }
  PIER = { x: DOCK.x, z: DOCK.z, yaw: dockOut };
  HELM = pierPoint(PIER_SIZE.length - 4);
  BOAT = pierPoint(PIER_SIZE.length - 4, 3.6);

  land.river = makeRiver(rng, land, SIZE, CAMP, DOCK);
  yield;
  measureRiver(land);
  yield;
  const pool = land.river.line[4];
  PLACES = [DOCK, CAMP, { name: 'Volcano', flat: 0, x: land.volcano.x, z: land.volcano.z }, { name: 'Waterfall', flat: 0, x: pool.x, z: pool.z }];
  const kinds: Kind[] = [undefined!, undefined!, VOLCANO, undefined!];

  const deck = [...KINDS, ...(MAP % LOCKED === 89 ? [] : [OBSERVATORY, CARGO])];
  const picked: Kind[] = [];
  const ways = waysDown();
  for (let n = Math.round(SIZE / 22); n > 0; n--) picked.push(...deck.splice(Math.floor(rng() * deck.length), 1));
  for (const kind of [...picked.filter((k) => k.coast), ...picked.filter((k) => !k.coast)]) {
    yield;
    const { flat, coast } = kind;
    const spot = roomiest(90, 24, coast ? () => coastSpot(land, rng() * Math.PI * 2, coast) : anywhere, (p) => {
      let room = Math.min(toRiver(p) - flat - 9, fromVolcano(p) - flat + 8);
      room += 14;
      if (!coast) room = Math.min(room, (inlandAt(p.x, p.z) - flat - 8) * 2 + 14);
      for (const q of PLACES) {
        if (q.name === 'Volcano') continue;
        if (q.name === 'Waterfall') for (const w of ways) room = Math.min(room, dist(p, w) - flat - 17);
        const gap = dist(p, q) - (q.name === 'Waterfall' ? 12 : q.flat) - flat;
        room = Math.min(room, gap, (dist(p, q) - 26) * 3);
      }
      return room;
    });
    // No room left on this island.
    if (spot.room < 3) continue;
    PLACES.push({ name: kind.name, flat, ...take(spot) });
    kinds.push(kind);
  }
  return kinds;
}
const take = ({ x, z }: Vec2) => ({ x, z });

/** Lookouts, sandbars, an islet, tidal pools, and the small places that fill the gaps between the landmarks. */
function* layOutSmall(rng: Rng): Steps<Nook[]> {
  const { mesas, bars, islets, pools, volcano, river } = land;
  const ways = waysDown();
  const angle = () => rng() * Math.PI * 2;
  const clearOfPlaces = (p: Vec2, room: number) => {
    let least = Infinity;
    for (const q of PLACES) least = Math.min(least, hypot(p.x - q.x, p.z - q.z) - (q.name === 'Volcano' ? volcano.r * 0.9 : q.flat));
    return least - room;
  };
  for (let i = 0; i < 2; i++) {
    const r = 9.5 + rng() * 4;
    const spot = roomiest(70, 6, () => ({ x: (rng() - 0.5) * 2 * SIZE, z: (rng() - 0.5) * 2 * SIZE }), (p) => Math.min(
      inlandAt(p.x, p.z) - r - 9, toRiver(p) - r - 12, clearOfPlaces(p, r + 13), ...ways.map((w) => dist(w, p) - r - 32), ...mesas.map((m) => dist(m, p) - 70),
    ));
    if (spot.room < 0) continue;
    // Its back is to the way up, so the cliff looks at the volcano.
    const ramp = atan2(spot.x - volcano.x, spot.z - volcano.z) + (rng() - 0.5) * 0.8;
    mesas.push({ ...take(spot), r, h: 9.5 + rng() * 2.5, rx: sin(ramp), rz: cos(ramp) });
  }
  yield;
  const mouth = river.line[river.line.length - 1];
  for (let tries = 0; tries < 40 && bars.length < 3; tries++) {
    const a = angle();
    const [p, q] = [coastSpot(land, a, 1), coastSpot(land, a + 0.28 + rng() * 0.3, 1)];
    const span = dist(p, q);
    const m = { x: (p.x + q.x) / 2, z: (p.z + q.z) / 2 };
    const l = hypot(m.x, m.z) || 1;
    const push = Math.max(0, -inlandAt(m.x, m.z) - 14) - 2 * (17 + rng() * 9);
    const c = { x: m.x - (m.x / l) * push, z: m.z - (m.z / l) * push };
    if (span < 34 || span > 96) continue;
    const line: Vec2[] = [];
    let ok = true;
    for (let t = 0; t <= 1.001; t += 2.5 / span) {
      const s = {
        x: p.x * (1 - t) * (1 - t) + c.x * 2 * t * (1 - t) + q.x * t * t + (noise(t * 5, a * 9) - 0.5) * 6,
        z: p.z * (1 - t) * (1 - t) + c.z * 2 * t * (1 - t) + q.z * t * t + (noise(a * 9, t * 5) - 0.5) * 6,
      };
      line.push(s);
      if (dist(s, pierPoint(14)) < 44 || dist(s, mouth) < 24 || Math.abs(s.x) > EDGE - 26 || Math.abs(s.z) > EDGE - 26 || inlandAt(s.x, s.z) < -29) ok = false;
    }
    if (!ok || bars.some((b) => b.line.some((o) => dist(o, line[Math.floor(line.length / 2)]) < 40))) continue;
    bars.push({ line });
    const top = line[Math.floor(line.length / 2)];
    if (!islets.length && inlandAt(top.x, top.z) < -13) islets.push({ ...top, r: 9 + rng() * 3 });
  }
  for (let i = 0; i < 9; i++) {
    const p = coastSpot(land, angle(), 6.5);
    if (clearOfPlaces(p, 8) < 0 || toRiver(p) < 16) continue;
    for (let k = 0; k < 3; k++) pools.push({ x: p.x + (rng() - 0.5) * 11, z: p.z + (rng() - 0.5) * 11, r: 2 + rng() * 1.8 });
  }

  // Shuffled the slow way, so every browser gets the same order.
  const deal = () => {
    const cards = NOOKS.filter((n) => !n.on && !n.often);
    for (let i = cards.length - 1; i > 0; i--) {
      const k = Math.floor(rng() * (i + 1));
      [cards[i], cards[k]] = [cards[k], cards[i]];
    }
    return cards;
  };
  let deck = deal();
  const beach = NOOKS.filter((n) => n.on === 'beach');
  const often = NOOKS.filter((n) => n.often);
  const only = (on: string) => NOOKS.find((n) => n.on === on)!;
  const picked: Nook[] = [];
  const add = (nook: Nook, p: Vec2) => {
    picked.push(nook);
    SPARE.push({ ...take(p), kind: nook.kind, r: nook.r });
  };
  for (const m of mesas) add(only('mesa'), m);
  for (const o of islets) add(only('islet'), o);
  // Again and again, the emptiest spot on the island gets the next one.
  const spots: (Vec2 & { room: number; wild: number })[] = [];
  for (let z = -EDGE + 20; z < EDGE - 20; z += 6) for (let x = -EDGE + 20; x < EDGE - 20; x += 6) {
    if (x === -EDGE + 20) yield;
    if (inlandAt(x, z) < 8) continue;
    const p = { x: x + (rng() - 0.5) * 5, z: z + (rng() - 0.5) * 5 };
    if (inlandAt(p.x, p.z) < 13 || toRiver(p) < 17 || fromVolcano(p) < -volcano.r * 0.3 || ways.some((w) => dist(w, p) < 27)) continue;
    const room = Math.min(clearOfPlaces(p, 0), ...SPARE.map((o) => dist(p, o) - o.r), toRiver(p) + 8);
    spots.push({ ...p, room, wild: rng() * 7 });
  }
  for (let n = 0; n < Math.round(SIZE / 6); n++) {
    yield;
    let top = spots[0];
    for (const p of spots) if (p.room + p.wild > top.room + top.wild) top = p;
    if (!top || top.room < (n < SIZE / 8 ? 21 : 28)) break;
    const nook = inlandAt(top.x, top.z) < 17 && beach.length ? beach.splice(Math.floor(rng() * beach.length), 1)[0]
      : n % 3 === 1 ? often[(n % 9 === 4 ? 1 : 0) % often.length] : deck.pop()!;
    if (!deck.length) deck = deal();
    add(nook, top);
    for (const p of spots) p.room = Math.min(p.room, dist(p, top) - nook.r);
  }
  yield;
  // No tidal pool under a hut.
  land.pools = pools.filter((o) => SPARE.every((s) => dist(s, o) > s.r + o.r + 5));
  // The way out to an islet is not the open sea.
  for (const o of islets) for (let i = 0; i < 256; i++) {
    const [c, s] = [cos((i / 256) * Math.PI * 2), sin((i / 256) * Math.PI * 2)];
    const out = o.x * c + o.z * s;
    if (out > 0 && Math.abs(o.x * s - o.z * c) < o.r + 6) rim[i] = Math.max(rim[i], out + o.r * 0.5);
  }
  return picked;
}

/** The middles of the slopes that lead down into the ravine. */
const waysDown = (): Vec2[] => land.river.ramps.map((r) => {
  const { line } = land.river;
  const k = clamp(line.findIndex((b) => b.s >= r.s), 1, line.length - 1);
  const l = dist(line[k], line[k - 1]) || 1;
  return { x: line[k].x + ((line[k].z - line[k - 1].z) / l) * r.side * 10, z: line[k].z - ((line[k].x - line[k - 1].x) / l) * r.side * 10 };
});

/** The ground rises too steeply to be walked somewhere on this line. */
function tooSteep(from: Vec2, to: Vec2): boolean {
  const far = dist(from, to) || 1;
  let last = landHeight(from.x, from.z);
  for (let d = 1; d < far; d++) {
    const h = landHeight(from.x + ((to.x - from.x) / far) * d, from.z + ((to.z - from.z) / far) * d);
    if (h - last > 1.15) return true;
    last = h;
  }
  return false;
}

/**
 * For signs only: where to walk first when somebody up on the bank cannot be reached in a straight line from the bed of the ravine.
 * Along the stream to the better one of its two slopes, then up. `far`: metres on foot. Nothing when the straight line will do.
 */
export function wayOut(from: Vec2, to: Vec2): (Vec2 & { far: number }) | undefined {
  if (!inRavine(from) || inRavine(to)) return;
  const { line, ramps } = land.river;
  const here = clamp(Math.round(land.along[cell(from.x, from.z)]), 0, line.length - 1);
  // Up on the edge there is no wall ahead that the slopes would help with.
  if (landHeight(from.x, from.z) > line[here].bed + 4.5 || !tooSteep(from, to)) return;
  let best: (Vec2 & { far: number }) | undefined;
  for (const r of ramps) {
    const k = clamp(line.findIndex((b) => b.s >= r.s), 1, line.length - 1);
    const [a, b] = [line[k - 1], line[k]];
    const l = dist(a, b) || 1;
    const up = (out: number): Vec2 => ({ x: b.x + ((b.z - a.z) / l) * r.side * out, z: b.z - ((b.x - a.x) / l) * r.side * out });
    const middle = up(b.w + 6);
    const far = Math.max(Math.abs(line[here].s - b.s), dist(from, middle)) + dist(middle, to);
    if (best && best.far <= far) continue;
    // The slope itself once it lies open, and from its middle the upper end. Until then a few steps ahead in the bed.
    let next: Vec2 = dist(from, middle) < 5 ? up(b.w + 20) : middle;
    if (next === middle && tooSteep(from, middle)) {
      let n = here;
      while (n !== k && dist(line[n], from) < 9) n += Math.sign(k - n);
      next = line[n];
    }
    best = { x: next.x, z: next.z, far };
  }
  return best;
}

/** Visits every grid point within reach of a spot. */
const each = (p: Vec2, reach: number, visit: (at: number, d: number, x: number, z: number) => void) => {
  for (let j = Math.max(0, Math.ceil(p.z + EDGE - reach)); j <= Math.min(GRID - 1, p.z + EDGE + reach); j++) {
    for (let i = Math.max(0, Math.ceil(p.x + EDGE - reach)); i <= Math.min(GRID - 1, p.x + EDGE + reach); i++) {
      const x = i - EDGE;
      const z = j - EDGE;
      const d = hypot(x - p.x, z - p.z);
      if (d < reach) visit(j * GRID + i, d, x, z);
    }
  }
};

/**
 * A tidal pool on a beach whose ground was raised afterwards, for a hotel beside it: a pit nobody climbs out of. It is filled up.
 * All other pools stay as they are.
 */
function fillPits(): void {
  const around = [1, -1, GRID, -GRID];
  for (const o of land.pools) {
    const seen = new Set([cell(o.x, o.z)]);
    let out = false;
    // Steeper than this is a wall (CLIFF in move.ts).
    for (const c of seen) {
      const [x, z] = [(c % GRID) - EDGE, Math.floor(c / GRID) - EDGE];
      if ((out = hypot(x - o.x, z - o.z) > o.r + 9)) break;
      for (const d of around) if (HEIGHTS[c + d] - HEIGHTS[c] < 1.8) seen.add(c + d);
    }
    if (out) continue;
    // With a rim of three metres, so that no step is left.
    for (let i = 0; i < 3; i++) for (const c of [...seen]) for (const d of around) seen.add(c + d);
    const hole = [...seen];
    for (let pass = 0; pass < 160; pass++) for (const c of hole) HEIGHTS[c] = (HEIGHTS[c + 1] + HEIGHTS[c - 1] + HEIGHTS[c + GRID] + HEIGHTS[c - GRID]) / 4;
  }
}

function* shapeGround(rng: Rng): Steps {
  const low = [...PLACES.filter((p) => p === DOCK || p.name === 'Swamp' || inlandAt(p.x, p.z) < 30), land.river.line[land.river.line.length - 1]];
  yield* makeHeights(land, HEIGHTS, (x, z) => {
    let calm = 1;
    for (const p of low) calm = Math.min(calm, smooth((hypot(p.x - x, p.z - z) - ('flat' in p ? p.flat : 8) - 6) / 14));
    return calm;
  });
  yield;

  // From here on the islet and the sandbars are land too.
  const shore = (p: Vec2, r: number) => each(p, r + 26, (at, d) => (land.inland[at] = Math.max(land.inland[at], r - d)));
  for (const o of land.islets) shore(o, o.r);
  for (const b of land.bars) b.line.forEach((p, i) => i % 3 === 0 && shore(p, 2.4));

  // Level ground around every place, but never in the ravine or on the ways down into it.
  const ways = waysDown();
  const level = (p: Vec2, flat: number, blend: number, top: number, mud = false, h = top) => each(p, flat + blend, (at, d, x, z) => {
    if (Math.abs(land.toRiver[at]) < 7) return;
    if (!mud) {
      const low = land.inland[at];
      if (low < 0 || (top > 2.6 && HEIGHTS[at] < 0.15)) return;
      // On a low beach the ground runs down to the sea, so that waves can run up it.
      h = top > 2.6 ? top : Math.min(top, Math.max(HEIGHTS[at], 0.05 + low * (p === DOCK ? 0.12 : 0.17) + Math.max(0, low - (p === DOCK ? 9 : 5))));
    }
    // No swamp is a round pond.
    if (mud) d += (noise(x / 10 + land.hills.x, z / 10) - 0.5) * 13 * smooth((d - 9) / 6);
    let k = smooth((flat + blend - d) / blend) * smooth((Math.abs(land.toRiver[at]) - 7) / 4);
    for (const w of ways) if (Math.abs(w.x - x) < 20 && Math.abs(w.z - z) < 20) k *= smooth((hypot(w.x - x, w.z - z) - 11) / 8);
    HEIGHTS[at] += (h + (mud ? (noise(x / 5, z / 5) - 0.62) * 1.5 * smooth((d - 5.4) / 3) : 0) - HEIGHTS[at]) * k;
  });
  for (const p of PLACES) {
    if (!p.flat) continue;
    yield;
    const swamp = p.name === 'Swamp';
    level(p, p.flat, 15, p === DOCK ? 1.1 : swamp ? 0.12 : clamp(landHeight(p.x, p.z), 1.3, 12), swamp);
  }
  yield;
  for (const o of SPARE) level(o, o.kind === 'Lookout' ? 5 : o.r, o.kind === 'Lookout' ? 3 : 7, Math.max(o.kind === 'Islet' ? 1.2 : 1.3, landHeight(o.x, o.z)));
  fillPits();
  yield;
  carveBrook();
  yield;
  buildBridges();
  yield;
  yield* makeRoads(rng);
}

/** Which of the small places becomes the house with the cage: a walk from the boat, not at the other end of the island. A boathouse is near the sea if there is a choice. */
function lockedSpot(rng: Rng, house: House): number {
  const fine = (near: number, far: number) => SPARE.flatMap((o, i) => (!['Lookout', 'Islet'].includes(o.kind) && inlandAt(o.x, o.z) > 15 && dist(o, DOCK) > near && dist(o, DOCK) < far && dist(o, CAMP) > 34 ? [i] : []));
  const list = [fine(60, SIZE), fine(45, SIZE * 1.5), fine(30, 999)].find((l) => l.length) ?? [];
  if (house !== 'boathouse') return list.length ? list[Math.floor(rng() * list.length)] : -1;
  // In order without sort(), so every browser agrees.
  const shore: number[] = [];
  while (list.length && shore.length < 3) shore.push(...list.splice(list.reduce((a, i, k) => (inlandAt(SPARE[i].x, SPARE[i].z) < inlandAt(SPARE[list[a]].x, SPARE[list[a]].z) ? k : a), 0), 1));
  return shore.length ? shore[Math.floor(rng() * shore.length)] : -1;
}

/** The little stream that feeds the waterfall. */
function carveBrook(): void {
  const { line } = land.river;
  const [a, b] = [line[0], line[3]];
  const yaw = atan2(b.x - a.x, b.z - a.z);
  const [s, c] = [sin(yaw), cos(yaw)];
  const lip = a.w + 1.7;
  // A sheer face behind the falling water: level above, straight down below.
  const at0 = { x: a.x - s * (a.w + 0.1), z: a.z - c * (a.w + 0.1) };
  const high = landHeight(a.x - s * (a.w + 4.5), a.z - c * (a.w + 4.5));
  each(at0, 6, (at, _d, x, z) => {
    const on = (x - at0.x) * s + (z - at0.z) * c;
    const k = smooth((4 - Math.abs((x - at0.x) * c - (z - at0.z) * s)) / 1.8);
    if (on < -0.9 && on > -4.5) HEIGHTS[at] += Math.max(0, high - HEIGHTS[at]) * k;
    if (on > -0.1) HEIGHTS[at] -= Math.max(0, HEIGHTS[at] - a.bed - 0.15) * k;
  });
  const brook: Vec2[] = [];
  for (let d = lip; d < lip + 24; d += 1.5) {
    const side = sin((d - lip) * 0.24) * 2.6 * smooth((d - lip) / 6);
    const p = { x: a.x - s * d + c * side, z: a.z - c * d - s * side };
    // Only as far back as the ground does not fall away: water runs down to the fall.
    if (inlandAt(p.x, p.z) < 12 || dist(p, land.volcano) < 16 || (d > lip + 1 && landHeight(p.x, p.z) < landHeight(brook[0].x, brook[0].z) - 0.25)) break;
    brook.push(p);
  }
  for (const [i, p] of brook.entries()) each(p, 2.2, (at, d) => (HEIGHTS[at] -= 0.24 * smooth((2.2 - d) / 1.4) * Math.min(1, (brook.length - i) / 4)));
  const wet = (ps: Vec2[], w: (i: number) => number) => {
    let y = Infinity;
    return ps.map((p, i) => ({ x: p.x, z: p.z, y: (y = Math.min(y, landHeight(p.x, p.z) + 0.2)), w: w(i) }));
  };
  let rise = -Infinity;
  const top = brook.map((p, i) => ({ x: p.x, z: p.z, y: (rise = Math.max(rise, landHeight(p.x, p.z) + 0.14)), w: i ? 1.8 - (i / brook.length) * 1.1 : 2.2 })).reverse();
  const down = wet(line, (i) => (i < 8 ? 9.6 - i : 2.4));
  // The pool under the fall: still water, up to the foot of the rock.
  for (const [i, p] of down.entries()) if (i < 5) p.y = Math.min(a.bed - 0.16, down[5].y + 0.02 * (5 - i));
  const foot = down[0].y + 0.1;
  down[0].y = foot;
  each({ x: at0.x + s * 1.5, z: at0.z + c * 1.5 }, 5.2, (at, d, x, z) => {
    if ((x - at0.x) * s + (z - at0.z) * c > -0.1) HEIGHTS[at] = Math.min(HEIGHTS[at], foot - 0.5 + 0.75 * smooth((d - 3) / 2));
  });
  down.unshift(...[5.4, 3.6, 1.8].map((d, i) => ({ x: a.x - s * d, z: a.z - c * d, y: down[0].y, w: 6 + i * 1.6 })));
  STREAMS = [top, down].filter((l) => l.length > 1);
  FALLS = [{ ...at0, yaw, y0: down[0].y, y1: top.length ? top[top.length - 1].y : landHeight(a.x - s * lip, a.z - c * lip), w: 2.4 }];
}

/** Two ways over the ravine, where both banks are about as high as each other. */
function buildBridges(): void {
  const { line, length, ramps } = land.river;
  // Better a bridge that leans than none.
  for (const [from, to, most] of [[0.27, 0.45, 2.1], [0.6, 0.84, 2.1], [0.2, 0.86, 7]]) {
    if (most > 3 && BRIDGES.length) break;
    let best: (typeof BRIDGES)[number] | undefined;
    let cost = most;
    for (let k = 2; k < line.length - 2; k++) {
      const b = line[k];
      if (b.s < from * length || b.s > to * length || ramps.some((r) => Math.abs(r.s - b.s) < 10.5)) continue;
      const l = dist(line[k - 2], line[k + 2]) || 1;
      const [dx, dz] = [(line[k + 2].z - line[k - 2].z) / l, -(line[k + 2].x - line[k - 2].x) / l];
      const half = b.w + 3.4;
      const [p, q] = [1, -1].map((e) => landHeight(b.x + dx * (half + 1) * e, b.z + dz * (half + 1) * e));
      if (Math.min(p, q) - b.bed < (most > 3 ? 2.7 : 3.7)) continue;
      if (Math.abs(p - q) < cost) {
        cost = Math.abs(p - q);
        best = { x: b.x, z: b.z, dx, dz, half, wide: 1.25, y: (p + q) / 2 };
      }
    }
    if (best) BRIDGES.push(best);
  }
  for (const b of BRIDGES) {
    // Banks as high as the deck.
    for (const e of [1, -1]) each({ x: b.x + b.dx * (b.half + 1.6) * e, z: b.z + b.dz * (b.half + 1.6) * e }, 5.5, (at, d) => {
      if (Math.abs(land.toRiver[at]) > b.half - 0.9) HEIGHTS[at] += (b.y - HEIGHTS[at]) * smooth((5.5 - d) / 3);
    });
  }
  for (const [i, b] of BRIDGES.entries()) {
    const s = new Site(i ? 'Stone Bridge' : 'Rope Bridge', b.x, b.z, atan2(b.dx, b.dz), b.y);
    const n = 9;
    const long = (b.half * 2 + 0.8) / n;
    for (let k = 0; k < n; k++) {
      const z = (k - (n - 1) / 2) * long;
      const t = z / b.half;
      // The rope one sags, the stone one is an arch.
      const y = (i ? 0.3 : -0.42) * (1 - t * t);
      s.block(0, y - (i ? 0.7 : 0.16), z, b.wide * 2, i ? 0.72 : 0.18, long + 0.04, i ? STONE : PLANK);
      if (i) for (const x of [-1, 1]) k % 3 !== 1 && s.block(x * (b.wide + 0.1), y - 0.5, z, 0.4, 1.15, long + 0.04, STONE);
      else for (const x of [-1, 1]) {
        s.trim(x * (b.wide + 0.02), y + 0.85, z, 0.07, 0.07, long + 0.06, '#8a7a58');
        s.trim(x * (b.wide + 0.02), y, z, 0.05, 0.85, 0.05, '#8a7a58');
      }
    }
    for (const x of [-1, 1]) for (const z of [-1, 1]) s.block(x * (b.wide + 0.25), -0.6, z * (b.half + 0.3), 0.34, 1.9, 0.34, i ? STONE : WOOD);
    s.decor('torch', b.wide + 1, b.half + 1.4, 1, 0, 0);
    s.decor('torch', -b.wide - 1, -b.half - 1.4, 1, 0, 0);
  }
}

/** The bridge this point is on, and where on it. */
function onBridge(x: number, z: number, more = 0): { b: (typeof BRIDGES)[number]; along: number; side: number } | undefined {
  for (const b of BRIDGES) {
    const [px, pz] = [x - b.x, z - b.z];
    const along = px * b.dx + pz * b.dz;
    const side = px * b.dz - pz * b.dx;
    if (Math.abs(along) < b.half + more && Math.abs(side) < b.wide + more) return { b, along, side };
  }
}

/** Roads between the landmarks, trails to the small places, and a few short cuts, so there are always loops. */
function* makeRoads(rng: Rng): Steps {
  const { volcano } = land;
  const router = new Router(EDGE);
  yield* router.survey((x, z) => onBridge(x, z, 1.2)?.b.y ?? landHeight(x, z), (x, z) => {
    for (const b of BRIDGES) {
      // Onto a bridge from its end, not from the side.
      const along = Math.abs((x - b.x) * b.dx + (z - b.z) * b.dz);
      const side = Math.abs((x - b.x) * b.dz - (z - b.z) * b.dx);
      if (along > b.half - 3 && along < b.half + 1.6 && side > b.wide + 1.2 && side < 5.5) return 0;
    }
    const d = inlandAt(x, z);
    if (FALLS.some((f) => hypot(f.x - x, f.z - z) < 8)) return 0;
    if (d < 6 || hypot(x - volcano.x, z - volcano.z) < 9.5) return 0;
    let p = d < 13 ? 3 : 1;
    // Well away from the edges and feet of cliffs.
    if (!onBridge(x, z, 2)) p += 9 * smooth((slopeAt(x, z) - 0.65) / 0.45);
    // Not down a cliff, however long the way round.
    if (!onBridge(x, z, 2) && slopeAt(x, z) > 1.15) p += 60;
    if (Math.abs(land.toRiver[cell(x, z)]) < 9 && !onBridge(x, z, 1.2)) p += 1.5;
    for (const q of PLACES) if (q.flat && hypot(q.x - x, q.z - z) < q.flat * 0.8) p += 1.6;
    return p;
  }, land.hills.x);
  [...PLACES.filter((p) => p.flat && p !== CAMP), ...SPARE].forEach((p, i) => router.own(p, 'r' in p ? p.r + 1 : p.flat, i + 1));
  yield;
  // The road to the volcano ends at the edge of the crater.
  const gate = (p: Place): Vec2 => {
    if (p.name !== 'Volcano') return p;
    const d = dist(p, CAMP);
    return { x: p.x + ((CAMP.x - p.x) / d) * 11, z: p.z + ((CAMP.z - p.z) / d) * 11 };
  };
  // Two places are joined when no third one lies between them.
  const pairs: { a: Place; b: Place; d: number }[] = [];
  PLACES.forEach((a, i) => PLACES.slice(i + 1).forEach((b) => {
    const d = dist(a, b);
    if (!PLACES.some((c) => c !== a && c !== b && c.name !== 'Waterfall' && Math.max(dist(a, c), dist(b, c)) < d)) pairs.push({ a, b, d });
  }));
  pairs.sort((p, q) => p.d - q.d || p.a.x - q.a.x);
  for (const { a, b } of pairs) {
    yield;
    const line = router.find(gate(a), gate(b));
    if (line.length > 2) ROADS.push(line);
  }
  const volcanoRoad = gate(PLACES[2]);
  if (!ROADS.some((l) => dist(l[0], volcanoRoad) < 1 || dist(l[l.length - 1], volcanoRoad) < 1)) {
    const line = router.find(volcanoRoad, undefined, 2);
    if (line.length > 2) ROADS.push(line);
  }
  // And a second way off the crater, so that nobody is cornered up there.
  for (const turned of [2.6, 3.7, 1.8]) {
    const a = atan2(volcanoRoad.x - volcano.x, volcanoRoad.z - volcano.z) + turned;
    const from = { x: volcano.x + sin(a) * 11, z: volcano.z + cos(a) * 11 };
    const line = inlandAt(volcano.x + sin(a) * 30, volcano.z + cos(a) * 30) > 9 ? router.find(from, undefined, 1.6) : [];
    if (line.length < 8) continue;
    TRAILS.push(line);
    break;
  }
  const front = (line: Vec2[], p: Vec2) => {
    const q = line[Math.min(line.length - 1, 7)] ?? CAMP;
    return atan2(q.x - p.x, q.z - p.z);
  };
  FRONTS = new Map();
  for (const p of PLACES) {
    const line = ROADS.find((l) => dist(l[0], p) < 1) ?? ROADS.filter((l) => dist(l[l.length - 1], p) < 1).map((l) => [...l].reverse())[0];
    if (line) FRONTS.set(p, front(line.slice(Math.min(line.length - 1, 12)), p));
  }
  for (const [i, o] of SPARE.entries()) {
    yield;
    const line = router.find(o);
    if (line.length > 2) TRAILS.push(line);
    const mesa = land.mesas.find((m) => dist(m, o) < 1);
    FRONTS.set(o, mesa ? atan2(mesa.rx, mesa.rz) : line.length > 2 ? front(line, o) : front([CAMP], o));
    if (i % 2 || line.length < 3) continue;
    // On to the next one, so that a trail is not a dead end.
    const next = [...SPARE, ...PLACES.filter((p) => p.flat)].filter((q) => q !== o && dist(q, o) > 20 && dist(q, o) < 75 && q !== DOCK)
      .sort((a, b) => dist(a, o) - dist(b, o))[Math.floor(rng() * 2)];
    const on = next ? router.find(o, next) : [];
    if (on.length > 2 && on.length * 1.2 < dist(o, next) * 2.6) TRAILS.push(on);
  }
  yield;

  // One slow bend for the whole map: roads wind, and still meet where they met.
  let bent = 0;
  for (const c of new Set([...ROADS, ...TRAILS].flat())) {
    if (++bent % 64 === 0) yield;
    let k = smooth((toRiver(c) - 11) / 12);
    for (const p of [...PLACES, ...SPARE]) k *= smooth((dist(p, c) - ('r' in p ? p.r : p.flat || 13)) / 12);
    // Not over the edge of a cliff.
    let steep = slopeAt(c.x, c.z);
    for (let i = 0; i < 8; i++) for (const o of [3.5, 7]) steep = Math.max(steep, slopeAt(c.x + cos(i * 0.785) * o, c.z + sin(i * 0.785) * o));
    k *= smooth((0.95 - steep) / 0.45);
    if (!k) continue;
    const [x, z] = [c.x + land.hills.x, c.z + land.hills.z];
    const [dx, dz] = [(noise(x / 17, z / 17) - 0.5) * 15 * k, (noise(x / 17 + 60, z / 17) - 0.5) * 15 * k];
    if (inlandAt(c.x + dx, c.z + dz) < 7) continue;
    c.x += dx;
    c.z += dz;
  }
  yield;
  // Roads stop where the clearing begins, so none runs through a building.
  const doors = PLACES.filter((p) => p.flat && p !== CAMP && p !== DOCK);
  for (const line of [...ROADS, ...TRAILS]) for (const p of doors) {
    // Nor one that leaves it and bends back in.
    const back = (from: number) => line.slice(from, from + 11).some((q) => dist(q, p) < p.flat * 0.88);
    while (line.length > 8 && (dist(line[0], p) < p.flat * 0.92 || back(1))) line.shift();
    while (line.length > 8 && (dist(line[line.length - 1], p) < p.flat * 0.92 || back(Math.max(0, line.length - 12)))) line.pop();
  }
  for (const line of TRAILS) for (const o of SPARE) {
    while (line.length > 6 && dist(line[0], o) < o.r * 0.9) line.shift();
    while (line.length > 6 && dist(line[line.length - 1], o) < o.r * 0.9) line.pop();
  }

  const pave = function* (line: Vec2[], wide: number, most: number): Steps {
    yield;
    for (const c of line) {
      const on = onBridge(c.x, c.z, 2.4);
      if (on) {
        // Walk down the middle of the bridge.
        const k = on.side * smooth((on.b.half + 2.4 - Math.abs(on.along)) / 2);
        c.x -= on.b.dz * k;
        c.z += on.b.dx * k;
      }
      const w = wide * (0.8 + 0.45 * noise(c.x / 15 + 30, c.z / 15));
      each(c, w, (at, d) => (PAVED[at] = Math.max(PAVED[at], most * smooth((w - d) / 1.4))));
    }
  };
  // Now wide, now narrow.
  for (const line of ROADS) yield* pave(line, 3.2, 255);
  for (const line of TRAILS) yield* pave(line, 2.3, 205);
  yield;
  // Smooth the ground under the roads, so they are easy to run on. Leave the ravine's walls alone.
  const soft = new Float32Array(PAVED.length);
  const paved: number[] = [];
  for (let at = GRID; at < PAVED.length - GRID; at++) {
    if (!PAVED[at] || FALLS.some((f) => hypot(f.x - (at % GRID - EDGE), f.z - (Math.floor(at / GRID) - EDGE)) < 7)) continue;
    const near = Math.abs(land.toRiver[at]);
    soft[at] = (PAVED[at] / 255) * (near < 12 ? (onBridge(at % GRID - EDGE, Math.floor(at / GRID) - EDGE, 3) ? 0 : 0.7) : 1);
    if (onBridge(at % GRID - EDGE, Math.floor(at / GRID) - EDGE)) PAVED[at] = 0;
    paved.push(at);
  }
  const next = new Float32Array(paved.length);
  for (let pass = 0; pass < 7; pass++) {
    yield;
    paved.forEach((at, i) => (next[i] = HEIGHTS[at] + ((HEIGHTS[at - 1] + HEIGHTS[at + 1] + HEIGHTS[at - GRID] + HEIGHTS[at + GRID]) / 4 - HEIGHTS[at]) * soft[at]));
    paved.forEach((at, i) => (HEIGHTS[at] = next[i]));
  }
}
/** Which way each place faces: towards the road that leads to it. */
let FRONTS = new Map<Vec2, number>();

const clearOf = (x: number, z: number, room: number) => !SOLIDS.some((o) => {
  const dx = Math.abs(o.x - x);
  const dz = Math.abs(o.z - z);
  const reach = (o.r || hypot(o.hx, o.hz)) + room;
  return dx < reach && dz < reach && hypot(dx, dz) < reach;
});

function buildPier(): void {
  const s = new Site('Old Dock', PIER.x, PIER.z, PIER.yaw, 0);
  const { length, halfWidth, top } = PIER_SIZE;
  s.solid(0, top - 0.35, length / 2, halfWidth * 2, 0.35, length);
  // Nobody swims in among the piles, where the only thing to see is planks from below.
  s.solid(0, -3, length / 2 + 2.5, halfWidth * 2, 3.9, length - 5);
  // Rails, with gaps to climb out of the water and into the boat.
  for (const [side, from, to] of [[-1, 4.2, 11.4], [-1, 18, 22.2], [1, 4.2, 11.4]]) s.solid(side * halfWidth, top, (from + to) / 2, 0.16, 1, to - from);
  // The boat's floor and hull (makeBoat draws it), so nobody falls through or swims in through its planks.
  const berth = length - 4;
  s.solid(3.6, -3, berth - 0.5, 2.7, 3.1, 4);
  for (const side of [-1, 1]) s.solid(3.6 + side * 1.33, -3, berth - 0.3, 0.16, 3.66, 4.4);
  s.solid(3.6, -3, berth - 2.85, 2.1, 3.7, 0.7);
  for (const [z, w, d] of [[2.15, 2.1, 0.7], [2.75, 1.4, 0.5], [3.25, 0.6, 0.5]]) s.solid(3.6, -3, berth + z, w, 3.75, d);
  // No gap between boat and pier to get stuck in.
  s.solid((halfWidth + 2.2) / 2, -3, berth - 0.3, 2.2 - halfWidth, 3.66, 5.6);
  for (const [x, z] of [[-3.4, -1], [3.4, -1]]) s.decor('torch', x, z);
  s.lamp(-1.5, top + 2.7, length - 1);
  // Still waiting for the last boat.
  const y = landHeight(PIER.x, PIER.z);
  for (let i = 0; i < 4; i++) s.decor('suitcase', 2.6 + i * 0.75, -3.6 - i * 0.2, 0.85 + (i % 3) * 0.12, 0.2 - i * 0.15, y);
  s.decor('barrel', 5.4, -5.6);
  s.decor('bush', -5.5, -3.4);
  s.decor('lamp', -4.4, -7, 1, 0.8);
  s.decor('rowboat', 7, 2.4, 1, 0.6);
  LOOSE.push({ kind: 'crate', ...s.at(-1.1, 9), y: top + 0.6 }, { kind: 'keg', ...s.at(1.1, 14), y: top + 0.6 });
}

/** Torches from the water up each slope out of the ravine, so whoever fell in sees the way out from below. */
function lightWays(): void {
  const { line, ramps } = land.river;
  for (const r of ramps) {
    const k = clamp(line.findIndex((b) => b.s >= r.s), 1, line.length - 1);
    const [a, b] = [line[k - 1], line[k]];
    const l = dist(a, b) || 1;
    const [ax, az] = [(b.x - a.x) / l, (b.z - a.z) / l];
    for (const [out, along] of [[b.w + 1.6, 2.6], [b.w + 1.6, -2.6], [b.w + 8, 2.6], [b.w + 14.5, -2.6]]) {
      // Beside the path, if one runs here.
      for (const more of [1, 1.6, 2.2]) {
        const [x, z] = [b.x + az * r.side * out + ax * along * more, b.z - ax * r.side * out + az * along * more];
        if (!clearOf(x, z, 0.8) || landHeight(x, z) < b.bed + 0.1 || onBridge(x, z, 2) || pavedAt(x, z) > 0.3) continue;
        addDecor('torch', x, z);
        break;
      }
    }
  }
}

/** Lamps where paths meet and on long dark stretches. */
function lightRoads(): void {
  const dark = (p: Vec2, room: number) => LAMPS.every((l) => Math.abs(l.x - p.x) > room || Math.abs(l.z - p.z) > room || dist(l, p) > room);
  const put = (line: Vec2[], i: number, room: number) => {
    const p = line[i];
    const q = line[Math.min(line.length - 1, i + 1)];
    const o = line[Math.max(0, i - 1)];
    if (!dark(p, room) || onBridge(p.x, p.z, 4) || toRiver(p) < 6) return;
    const yaw = atan2(q.x - o.x, q.z - o.z);
    for (const side of [1, -1]) {
      const [x, z] = [p.x + cos(yaw) * side * 2.9, p.z - sin(yaw) * side * 2.9];
      if (!clearOf(x, z, 1) || landHeight(x, z) < 0.6 || pavedAt(x, z) > 0.4) continue;
      addDecor('lamp', x, z, 1, yaw - (side * Math.PI) / 2);
      return;
    }
  };
  for (const line of TRAILS) put(line, line.length - 1, 24);
  for (const line of [...ROADS, ...TRAILS]) for (let i = 14; i < line.length - 10; i += 6) put(line, i, 34);
}

/** 1 deep in the jungle, 0 in an open clearing. */
export const thicket = (x: number, z: number) => smooth((noise(x / 31 + land.hills.x, z / 31 + 7) * 0.72 + noise(x / 13 + land.hills.z, z / 13) * 0.28 - 0.36) / 0.22);

/** Rocks that stick out of the ravine's walls, at the foot and higher up, so they are more than a sheet of earth. */
function ribWalls(rng: Rng): void {
  const { line, length } = land.river;
  const ways = waysDown();
  let next = 7;
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]];
    if (b.s < next || b.s > length * 0.86) continue;
    next = b.s + 2.4 + rng() * 3.6;
    const l = dist(a, b) || 1;
    const [nx, nz] = [(b.z - a.z) / l, (a.x - b.x) / l];
    for (const side of [-1, 1]) {
      const [low, deep, size] = [rng() < 0.55, rng(), rng()];
      const off = b.w + (low ? 1 + deep * 0.5 : 1.5);
      const p = { x: b.x + nx * side * off, z: b.z + nz * side * off };
      if (ways.some((w) => dist(w, p) < 15) || BRIDGES.some((o) => dist(o, p) < o.wide + 4.5) || pavedAt(p.x, p.z) > 0.05) continue;
      // Only where there is a wall to stick out of.
      if (landHeight(b.x + nx * side * (b.w + 3.4), b.z + nz * side * (b.w + 3.4)) < b.bed + 4.4) continue;
      addDecor('boulder', p.x, p.z, low ? 0.5 + size * 0.56 : 0.34 + size * 0.44, rng() * 6, b.bed + (low ? -0.5 : 1.6 + deep * 2));
    }
  }
}

/** Trees, rocks and undergrowth. Thick cover and open clearings by turns, palms by the sea. */
function* plant(rng: Rng): Steps {
  const cells = new Map<number, Decor[]>();
  const key = (cx: number, cz: number) => (cx + 200) * 512 + cz + 200;
  const crowded = (x: number, z: number, room: number) => {
    const cx = Math.floor(x / 6);
    const cz = Math.floor(z / 6);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      for (const o of cells.get(key(cx + i, cz + j)) ?? []) if (hypot(o.x - x, o.z - z) < room + (BODY[o.kind]?.[0] ?? 0) * o.scale) return true;
    }
    return false;
  };
  // 1: too near something built for a tree. 2: for anything.
  const taken = new Uint8Array(GRID * GRID);
  for (const o of SOLIDS) {
    const r = o.r || hypot(o.hx, o.hz);
    each(o, r + 2.6, (at, d) => (taken[at] = Math.max(taken[at], d < r + 1.2 ? 2 : 1)));
  }
  const open = [...PLACES.map((p) => ({ x: p.x, z: p.z, r: p.flat + 0.5 })), ...SPARE.map((o) => ({ x: o.x, z: o.z, r: o.r - 0.6 }))];
  for (const p of open) each(p, p.r, (at) => (taken[at] = 2));
  // The slopes into the ravine are the only ways down: keep them free.
  for (const w of waysDown()) each(w, 9, (at) => (taken[at] ||= 1));
  // Nothing tall in front of a lookout, except on the side where people come up.
  for (const m of land.mesas) each(m, m.r + 13, (at, _d, x, z) => { if ((x - m.x) * m.rx + (z - m.z) * m.rz < m.r * 0.4) taken[at] ||= 1; });
  const { volcano } = land;
  const wanted = Math.round((SIZE * SIZE) / 13.5);
  for (let tries = 0, planted = 0; planted < wanted && tries < wanted * 6; tries++) {
    if (tries % 1000 === 0) yield;
    const x = (rng() * 2 - 1) * (EDGE - 34);
    const z = (rng() * 2 - 1) * (EDGE - 34);
    const roll = rng();
    let scale = 0.8 + rng() * 0.55;
    const turn = rng() * 6.28;
    const at = cell(x, z);
    const inland = land.inland[at];
    if (inland < 1.5 || PAVED[at] > 12 || taken[at] === 2) continue;
    const y = HEIGHTS[at];
    if (y < 0.35) continue;
    const thick = thicket(x, z);
    const off = Math.abs(land.toRiver[at]);
    const cone = hypot(volcano.x - x, volcano.z - z);
    let kind: DecorKind;
    if (cone < volcano.r * 0.62) kind = roll < 0.35 ? 'rock' : roll < 0.42 ? 'boulder' : roll < 0.5 ? 'dead' : 'fern';
    else if (off < 8) kind = roll < 0.3 ? 'rock' : roll < 0.62 ? 'reeds' : roll < 0.68 ? 'bush' : 'fern';
    else if (inland < 19) kind = roll < 0.4 ? 'palm' : roll < 0.5 ? 'rock' : roll < 0.68 ? 'reeds' : roll < 0.76 ? 'bush' : roll < 0.79 ? 'boulder' : 'fern';
    else if (thick > 0.6) kind = roll < 0.37 ? 'jungle' : roll < 0.56 ? 'tree' : roll < 0.63 ? 'palm' : roll < 0.7 ? 'bush' : roll < 0.96 ? 'fern' : 'boulder';
    else if (thick < 0.25) kind = roll < 0.5 ? 'flower' : roll < 0.56 ? 'bush' : roll < 0.6 ? 'stump' : roll < 0.63 ? 'boulder' : 'fern';
    else kind = roll < 0.34 ? 'tree' : roll < 0.42 ? 'palm' : roll < 0.49 ? 'bush' : roll < 0.55 ? 'rock' : roll < 0.59 ? 'boulder' : roll < 0.76 ? 'flower' : 'fern';
    // Clearings stay clear.
    if (thick < 0.25 && inland >= 19 && rng() < 0.55) continue;
    // In thick jungle the big ones close over the road.
    if (thick > 0.55 && off > 9 && cone > volcano.r * 0.95 && roll < 0.75 && kind !== 'jungle' && !PAVED[at] && (PAVED[at + 4] || PAVED[at - 4] || PAVED[at + GRID * 4] || PAVED[at - GRID * 4])) {
      kind = 'jungle';
      scale = 1.1 + scale * 0.2;
    }
    if ((kind === 'rock' || kind === 'reeds') && steepAt(at) > 0.75) kind = 'fern';
    if (kind === 'boulder' && (off < 9 || steepAt(at) > 0.8 || PAVED[at + 3] || PAVED[at - 3] || PAVED[at + GRID * 3] || PAVED[at - GRID * 3])) continue;
    if (kind === 'bush' && (y < 0.6 || steepAt(at) > 0.5)) continue;
    const body = BODY[kind];
    if (body && taken[at]) continue;
    // Bushes are for hiding in, so keep them few enough to be worth checking.
    if (kind === 'bush' && rng() < 0.4) continue;
    // Never so close that a body could get stuck between two trunks.
    if (crowded(x, z, body ? body[0] * scale + (thick > 0.6 ? 1.35 : 1.9) : 0.9)) continue;
    const item = addDecor(kind, x, z, scale, turn);
    const k = key(Math.floor(x / 6), Math.floor(z / 6));
    const list = cells.get(k);
    if (list) list.push(item);
    else cells.set(k, [item]);
    planted++;
  }
}

/** A bush wherever there is no hiding place within reach. */
function* fillHiding(): Steps {
  const spots = DECOR.filter((o) => HIDES.includes(o.kind));
  for (let z = -EDGE + 30; z < EDGE - 30; z += 11) for (let x = -EDGE + 30; x < EDGE - 30; x += 11) {
    if (x === -EDGE + 30) yield;
    if (inlandAt(x, z) < 6 || dist({ x, z }, land.volcano) < 14 || spots.some((o) => Math.abs(o.x - x) < 19 && Math.abs(o.z - z) < 19 && dist(o, { x, z }) < 19)) continue;
    for (const [dx, dz] of [[0, 0], [3, 1], [-2, 3], [-3, -2], [2, -4], [5, 4]]) {
      const p = { x: x + dx, z: z + dz };
      if (landHeight(p.x, p.z) < 0.6 || slopeAt(p.x, p.z) > 0.5 || pavedAt(p.x, p.z) > 0.1 || toRiver(p) < 3 || !clearOf(p.x, p.z, 1.3)) continue;
      spots.push(addDecor('bush', p.x, p.z, 1, x));
      break;
    }
  }
}
const HIDES: DecorKind[] = ['barrel', 'bush', 'locker', 'tent', 'perch'];

/** Pages somebody left behind, for story.ts. Placed last, so nothing else moves when they do. */
function pinNotes(rng: Rng): void {
  const must = ['Fishing Village', 'Circus', 'Campground'];
  const pool = PLACES.filter((p) => !['Old Dock', 'Volcano', 'Swamp', 'Waterfall'].includes(p.name));
  const chosen = pool.filter((p) => must.includes(p.name));
  const rest = pool.filter((p) => !must.includes(p.name));
  while (chosen.length < 7 && rest.length) chosen.push(...rest.splice(Math.floor(rng() * rest.length), 1));
  for (const p of chosen) {
    for (let i = 0; i < 40; i++) {
      const a = rng() * Math.PI * 2;
      const d = 4 + rng() * (i < 20 ? 5 : p.flat - 3);
      const [x, z] = [p.x + sin(a) * d, p.z + cos(a) * d];
      if (isBlocked(x, z) || !clearOf(x, z, 0.8) || DECOR.some((o) => dist(o, { x, z }) < 1.5)) continue;
      addDecor('note', x, z, 1, a + Math.PI);
      break;
    }
  }
}

// --- Finding things quickly ------------------------------------------------------------------------

const CELL = 6;
let buckets = new Map<number, Solid[]>();
const bucket = (x: number, z: number) => (Math.floor(x / CELL) + 512) * 1024 + Math.floor(z / CELL) + 512;
/** Crates and kegs, which move. Set by whoever runs or follows the match. */
export let movable: Solid[] = [];
export const setMovable = (list: Solid[]) => (movable = list);

/** The same solid with every field there and in one order. Browsers read a list of such much faster, and without leaving garbage. */
export const even = (o: Solid): Solid => ({ x: o.x, z: o.z, y0: o.y0, y1: o.y1, r: o.r, hx: o.hx, hz: o.hz, sin: o.sin, cos: o.cos, bounce: o.bounce, id: o.id, thin: o.thin });

/** Call again after changing SOLIDS, as the tests do. */
export function indexSolids(): void {
  buckets = new Map();
  for (let i = 0; i < SOLIDS.length; i++) SOLIDS[i] = even(SOLIDS[i]);
  for (const o of SOLIDS) {
    const reach = (o.r || hypot(o.hx, o.hz)) + 0.8;
    for (let x = Math.floor((o.x - reach) / CELL); x <= Math.floor((o.x + reach) / CELL); x++) {
      for (let z = Math.floor((o.z - reach) / CELL); z <= Math.floor((o.z + reach) / CELL); z++) {
        const k = (x + 512) * 1024 + z + 512;
        const list = buckets.get(k);
        if (list) list.push(o);
        else buckets.set(k, [o]);
      }
    }
  }
}

const NONE: Solid[] = [];
export const solidsAt = (x: number, z: number): Solid[] => buckets.get(bucket(x, z)) ?? NONE;

/** How far a point is outside a solid, seen from above. Negative inside. */
export function gapTo(o: Solid, x: number, z: number): number {
  const dx = x - o.x;
  const dz = z - o.z;
  if (o.r) return hypot(dx, dz) - o.r;
  const ax = Math.abs(dx * o.cos - dz * o.sin) - o.hx;
  const az = Math.abs(dx * o.sin + dz * o.cos) - o.hz;
  return ax > 0 && az > 0 ? hypot(ax, az) : Math.max(ax, az);
}

/** How many metres the ground climbs per metre. */
const steepAt = (at: number) => hypot(HEIGHTS[at + 1] - HEIGHTS[at - 1], HEIGHTS[at + GRID] - HEIGHTS[at - GRID]) / 2;
export const slopeAt = (x: number, z: number) => {
  const c = cell(x, z);
  return c < GRID || c >= GRID * (GRID - 1) ? 0 : steepAt(c);
};
/** The same, on its steepest side. */
const steepest = (at: number) => {
  const h = HEIGHTS[at];
  return hypot(Math.max(Math.abs(HEIGHTS[at + 1] - h), Math.abs(HEIGHTS[at - 1] - h)), Math.max(Math.abs(HEIGHTS[at + GRID] - h), Math.abs(HEIGHTS[at - GRID] - h)));
};

function* markBlocked(): Steps {
  for (let j = 0, at = 0; j < GRID; j++) {
    if (j % 64 === 0) yield;
    for (let i = 0; i < GRID; i++, at++) {
      // People slide back down anything steeper. The rim is always closed, so a search never leaves the map.
      if (j === 0 || j === GRID - 1 || i === 0 || i === GRID - 1 || HEIGHTS[at] < -0.75 || steepest(at) > 1.24) BLOCKED[at] = 1;
    }
  }
  yield;
  for (const o of SOLIDS) {
    const reach = (o.r || hypot(o.hx, o.hz)) + 1;
    for (let j = Math.ceil(o.z - reach + EDGE); j <= o.z + reach + EDGE; j++) {
      for (let i = Math.ceil(o.x - reach + EDGE); i <= o.x + reach + EDGE; i++) {
        const at = j * GRID + i;
        if (at < 0 || at >= BLOCKED.length || o.y0 > HEIGHTS[at] + 2.4 || (!o.bounce && o.y1 < HEIGHTS[at] + 0.72)) continue;
        if (gapTo(o, i - EDGE, j - EDGE) < 0.42) BLOCKED[at] = 1;
      }
    }
  }
  // The pier is a way to walk above water.
  for (let out = -1; out < PIER_SIZE.length; out += 0.4) {
    for (const side of [-0.7, 0, 0.7]) {
      const p = pierPoint(out, side);
      BLOCKED[cell(p.x, p.z)] = 0;
    }
  }
  // Doorways that stand askew to the squares are ways through as well.
  for (const o of SPOTS) for (const g of o.gaps) {
    if (g.y0 > 0.3 || g.y0 < -0.3) continue;
    const [s, c] = [sin(o.turn), cos(o.turn)];
    each({ x: o.x + g.x * c + g.z * s, z: o.z - g.x * s + g.z * c }, 1.5, (at, _d, x, z) => {
      const [px, pz] = [(x - o.x) * c - (z - o.z) * s - g.x, (x - o.x) * s + (z - o.z) * c - g.z];
      if (Math.abs(g.side ? pz : px) < 0.74 && Math.abs(g.side ? px : pz) < 1.2) BLOCKED[at] = 0;
    });
  }
  // In the cage only the way in counts: nobody goes round it. Its boarded side is no way for anybody until it is broken.
  for (const l of LOCKS) each(fromHouse(l.cage, GATE.x, GATE.z), 5, (at, _d, x, z) => {
    const q = toHouse(l.cage, { x, z });
    if (q.x > 3.5 && q.x < 5.7 && q.z < -0.9 && q.z > -3.6) BLOCKED[at] = 1;
    if (Math.abs(q.x - GATE.x) < 0.72 && q.z < 0.3 && q.z > -1.95) BLOCKED[at] = 0;
  });
  for (const l of LOCKS) if (l.dressed && l.house === 'post office') each(l, 6, (at, _d, x, z) => {
    const q = toHouse(l, { x, z });
    if (LANES.some(([a, b, c, d]) => q.x > a && q.x < b && q.z > c && q.z < d)) BLOCKED[at] = 0;
  });
  // So are bridges, over the ravine. This map has one floor, so the way beneath them does not count.
  for (const b of BRIDGES) each(b, b.half + 5, (at, _d, x, z) => {
    const [px, pz] = [x - b.x, z - b.z];
    const along = Math.abs(px * b.dx + pz * b.dz);
    const side = Math.abs(px * b.dz - pz * b.dx);
    if (along < b.half + 1.4 && side < 0.78) BLOCKED[at] = 0;
    else if (along < b.half && side < 2.4) BLOCKED[at] = 1;
  });
  // Anywhere you cannot walk to from the campfire counts as blocked too.
  const seen = new Uint8Array(BLOCKED.length);
  const queue = [cell(CAMP.x + 3, CAMP.z)];
  for (let r = 3; BLOCKED[queue[0]] && r < 9; r += 0.5) queue[0] = cell(CAMP.x + cos(r * 2) * r, CAMP.z + sin(r * 2) * r);
  while (queue.length) {
    const at = queue.pop()!;
    if (seen[at] || BLOCKED[at]) continue;
    seen[at] = 1;
    queue.push(at + 1, at - 1, at + GRID, at - GRID);
  }
  for (let at = 0; at < seen.length; at++) if (!seen[at]) BLOCKED[at] = 1;
}

/**
 * An island number of 2^32 and up is the same island, but with a locked house on it (vaults.ts). So whoever knows the island
 * knows about the lock, and islands without one stay exactly as they are. From 2 x 2^32 up it is the other kind of house,
 * and from 3 x 2^32 up the same two again, for whoever has met them before. From 5 x 2^32 it is the second kind with masks (masks.ts).
 * Then the plates, the bells and the heads, which have no harder one.
 */
export const LOCKED = 2 ** 32;
const HOUSED: (LockKind | undefined)[] = [undefined, 'wheels', 'slides', 'wheels', 'slides', 'slides', 'plates', 'bells', 'heads'];
/** No island has a number as high as this. */
export const NUMBERS = HOUSED.length * LOCKED;
export const withLock = (map: number, kind: LockKind = 'wheels', hard = false): number => (map % LOCKED) + (HOUSED.indexOf(kind) + (hard && (kind === 'wheels' || kind === 'slides') ? 2 : 0)) * LOCKED;
export const withMasks = (map: number): number => (map % LOCKED) + 5 * LOCKED;
/** The projector shows a mask, and masks hang in front, instead of the places of the world. */
export const maskedOf = (map: number): boolean => Math.floor(map / LOCKED) === 5;
export const lockOf = (map: number): LockKind | undefined => HOUSED[Math.floor(map / LOCKED)];
/** Its clue is drawn harder to read. Nothing else differs. */
export const hardOf = (map: number): boolean => map >= 3 * LOCKED && map < 5 * LOCKED;
/** The building it stands in, by the island's own luck. */
export function houseOf(map: number): House | undefined {
  const kind = lockOf(map);
  return kind && HOUSES[kind][Math.floor(makeRng(map + 91013)() * HOUSES[kind].length)];
}
export function buildIsland(map: number, size: number): void {
  if (stands(map, size)) return;
  builds++;
  for (const _ of making(map, size));
}
/** Ahead of time and in small steps, so nobody has to wait for it. pause() lets the page draw. A later buildIsland() or prepareIsland() ends it. */
export async function prepareIsland(map: number, size: number, pause: () => Promise<void> | void): Promise<void> {
  if (stands(map, size)) return;
  // It is being built already: what is done of it counts, and from here on it goes at the pace of whoever asks now.
  if (going && going.builds === builds && map === MAP && size === SIZE) going.pause = pause;
  else {
    const mine = { builds: ++builds, pause, done: Promise.resolve() };
    going = mine;
    mine.done = (async () => {
      for (const _ of making(map, size)) {
        await mine.pause();
        if (builds !== mine.builds) return;
      }
    })();
  }
  return going.done;
}
let going: { builds: number; pause(): Promise<void> | void; done: Promise<void> } | undefined;
/** Whether this island is the one that is there, and all of it. */
export const stands = (map: number, size: number): boolean => whole && map === MAP && size === SIZE;
/** False while an island is only half there. */
let whole = false;
let builds = 0;
type Steps<T = void> = Generator<void, T>;

function* making(map: number, size: number): Steps {
  whole = false;
  MAP = map;
  SIZE = size;
  const rng = makeRng(map);
  LAVA = undefined;
  movable = [];
  BLOCKS = [];
  ROOFS = [];
  DECOR = [];
  LOOSE = [];
  LAMPS = [];
  SOLIDS = [];
  SHAPES = { rough: new Set(), fine: [] };
  SPOTS = [];
  ROADS = [];
  TRAILS = [];
  STREAMS = [];
  FALLS = [];
  BRIDGES = [];
  SPARE = [];
  LOCKS = [];
  TABLES = [];
  ROPES = [];
  CANNONS = [];
  noStands();
  const kinds = yield* layOut(rng);
  yield;
  const nooks = yield* layOutSmall(rng);
  const house = houseOf(map);
  const locked = house ? lockedSpot(makeRng(map + 91007), house) : -1;
  if (locked >= 0) {
    const [kind, build] = house === 'post office' ? ['Post office', (s: Site) => postOffice(s, lockOf(map))] as const : house === 'mill' ? ['Mill', mill] as const : house === 'bell house' ? ['Bell house', bellHouse] as const : house === 'moon hall' ? ['Moon hall', moonHall] as const : ['Boathouse', boathouse] as const;
    nooks[locked] = { kind, r: HOUSE.r, build };
    Object.assign(SPARE[locked], { kind, r: HOUSE.r });
  }
  yield;
  yield* shapeGround(rng);
  yield;
  buildPier();
  addDecor('bonfire', CAMP.x, CAMP.z, 1.15);
  LAMPS.push({ x: CAMP.x, z: CAMP.z, y: landHeight(CAMP.x, CAMP.z) + 1.4 });
  ring(4, 4.6, rng() * 6, (x, z) => LOOSE.push({ kind: 'log', x: CAMP.x + x, z: CAMP.z + z, y: landHeight(CAMP.x + x, CAMP.z + z) + 0.4 }));
  PLACES.forEach((p, i) => {
    kinds[i]?.build(p, rng, kinds[i].coast ? outward(p) : FRONTS.get(p) ?? rng() * 6.28);
    // Somewhere to hide near every place.
    for (const kind of ['barrel', 'bush'] as const) {
      for (let tries = 0; tries < 14; tries++) {
        const a = rng() * 6.28;
        const d = (p.flat || 24) * (0.75 + rng() * 0.3);
        const x = p.x + cos(a) * d;
        const z = p.z + sin(a) * d;
        if (!clearOf(x, z, 1.4) || landHeight(x, z) < 0.5 || pavedAt(x, z) > 0.2 || toRiver({ x, z }) < 5) continue;
        addDecor(kind, x, z, 1, a);
        break;
      }
    }
  });
  SPARE.forEach((o, i) => {
    const s = new Site(o.kind, o.x, o.z, FRONTS.get(o) ?? 0);
    nooks[i].build(s, rng, o);
  });
  // Mossy boulders frame the fall, at its lip and at its foot.
  for (const f of FALLS) for (const [side, on, size] of [[-2.7, -2.5, 0.5], [3, -2.3, 0.6], [-3.6, 2.6, 0.55], [3.4, 3, 0.42]]) {
    const [x, z] = [f.x + sin(f.yaw) * on + cos(f.yaw) * side, f.z + cos(f.yaw) * on - sin(f.yaw) * side];
    if ([0, 2, -2].every((o) => !pavedAt(x + o, z) && !pavedAt(x, z + o))) addDecor('boulder', x, z, size, side + on);
  }
  yield;
  ribWalls(rng);
  lightWays();
  lightRoads();
  yield* plant(rng);
  yield;
  yield* fillHiding();
  // With luck of its own, so nothing after it changes.
  yield* frame(makeRng(map + 77003));
  // The first night's island (FIRST_MAP and FIRST_SIZE in school/first.ts) teaches hiding beside its pier: two more bushes there.
  if (map === 89 && size === sizeFor(3)) for (const [x, z] of [[73, 91.5], [91, 92.5]]) addDecor('bush', x, z, 1, x);
  yield;
  const { rough, fine } = SHAPES;
  SOLIDS = [...SOLIDS.filter((o) => !rough.has(o)), ...fine];
  SHAPES = undefined;
  indexSolids();
  // The first night's island teaches other things.
  if (!(map === 89 && size === sizeFor(3))) {
    placeStands();
    indexSolids();
  }
  yield;
  yield* markBlocked();
  yield;
  // A bush nobody can get to is no use to anyone.
  DECOR = DECOR.filter((o) => o.kind !== 'bush' || [0, 1, 2, 3, 4].some((k) => !isBlocked(o.x + (k === 1 ? 1.2 : k === 2 ? -1.2 : 0), o.z + (k === 3 ? 1.2 : k === 4 ? -1.2 : 0))));
  pinNotes(rng);
  HIDING_SPOTS = DECOR.filter((o) => HIDES.includes(o.kind));
  // The first night's island teaches bushes only.
  if (!(map === 89 && size === sizeFor(3))) hangBoards(makeRng(map + 88007));
  HIDING_SPOTS = DECOR.filter((o) => HIDES.includes(o.kind));
  whole = true;
}

// --- Bodies against the world ------------------------------------------------------------------------

/** The highest step you can walk up without jumping. */
export const STEP = 0.42;

/** What you would stand on here, starting from height `y`: the ground, a floor, a crate... */
export function floorAt(x: number, z: number, y: number, radius: number, skip = -1): { y: number; bounce: number } {
  const o = highest(x, z, y, radius, skip);
  return o ? { y: o.y1, bounce: o.bounce } : { y: landHeight(x, z), bounce: 0 };
}

/** The same, only how high. Asked hundreds of times for each picture, so it makes nothing that has to be thrown away. */
export function floorHeight(x: number, z: number, y: number, radius: number, skip = -1): number {
  const o = highest(x, z, y, radius, skip);
  return o ? o.y1 : landHeight(x, z);
}

/** The solid you would stand on, if it is not the ground. */
function highest(x: number, z: number, y: number, radius: number, skip: number): Solid | undefined {
  const feet = radius * 0.55;
  const most = y + STEP;
  let high = landHeight(x, z);
  let found: Solid | undefined;
  for (let k = 0; k < 2; k++) {
    const list = k ? movable : solidsAt(x, z);
    for (let i = 0; i < list.length; i++) {
      const o = list[i];
      if (o.y1 > most || o.y1 <= high || o.id === skip) continue;
      // Most are nowhere near.
      const reach = (o.r || o.hx + o.hz) + feet + 0.01;
      if (Math.abs(x - o.x) > reach || Math.abs(z - o.z) > reach) continue;
      if (gapTo(o, x, z) < feet) {
        high = o.y1;
        found = o;
      }
    }
  }
  return found;
}

/** The lowest thing overhead, from height `y` up. */
export function roofAt(x: number, z: number, y: number, radius: number): number {
  let best = Infinity;
  for (const o of solidsAt(x, z)) if (o.y0 > y && o.y0 < best && gapTo(o, x, z) < radius * 0.6) best = o.y0;
  return best;
}

/** Is there room for a body this tall? */
export function fits(b: Body, radius: number, height: number): boolean {
  const list = solidsAt(b.x, b.z);
  for (let i = 0; i < list.length; i++) {
    const o = list[i];
    if (o.y1 > b.y + STEP && o.y0 < b.y + height && gapTo(o, b.x, b.z) < radius) return false;
  }
  return true;
}

/** Is this point inside something big enough to get in the camera's way? */
/** Is a camera here inside something big enough to hide the view? Posts, trunks and furniture do not count. */
export function walled(x: number, y: number, z: number, pad: number): boolean {
  return solidsAt(x, z).some((o) => (o.r ? o.r > 1.1 : Math.max(o.hx, o.hz) > 0.9 && o.y1 - o.y0 > 0.9) && !o.bounce && y > o.y0 - pad && y < o.y1 + pad && gapTo(o, x, z) < pad);
}

/** The same with every post, trunk and shelf, for eyes in a head: nothing may be cut open right before them. */
export const tight = (x: number, y: number, z: number, pad: number) =>
  solidsAt(x, z).some((o) => !o.bounce && y > o.y0 - pad && y < o.y1 + pad && gapTo(o, x, z) < pad);

export interface Body extends Vec2 {
  y: number;
}

/** Pushes an upright body out of everything it overlaps. Returns the direction of the last wall. */
export function pushOut(b: Body, radius: number, height: number, skip = -1): Vec2 | undefined {
  let wall: Vec2 | undefined;
  // Crates first: whatever they do to you, a wall has the last word.
  const still = solidsAt(b.x, b.z);
  const [low, high] = [b.y + STEP, b.y + height];
  for (let k = 0; k < 2; k++) {
    const list = k ? still : movable;
    for (let i = 0; i < list.length; i++) {
      const o = list[i];
      if (o.y1 <= low || o.y0 >= high || o.id === skip) continue;
      const dx = b.x - o.x;
      const dz = b.z - o.z;
      // Most are nowhere near.
      const near = (o.r || o.hx + o.hz) + radius + 0.01;
      if (Math.abs(dx) > near || Math.abs(dz) > near) continue;
      if (o.r) {
        const min = o.r + radius;
        const d2 = dx * dx + dz * dz;
        if (d2 >= min * min) continue;
        const d = Math.sqrt(d2) || 0.001;
        if (o.id !== undefined && d < o.r) continue;
        wall = { x: dx / d, z: dz / d };
        b.x = o.x + wall.x * min;
        b.z = o.z + wall.z * min;
        continue;
      }
      const lx = dx * o.cos - dz * o.sin;
      const lz = dx * o.sin + dz * o.cos;
      const nx = clamp(lx, -o.hx, o.hx);
      const nz = clamp(lz, -o.hz, o.hz);
      let ox = lx - nx;
      let oz = lz - nz;
      let d = hypot(ox, oz);
      if (d >= radius) continue;
      let out = radius - d;
      if (d < 1e-6) {
        // Inside a crate, such as one just put down: it gets out of your way, not you of its.
        if (o.id !== undefined) continue;
        // The middle is inside: leave by the nearest side.
        const px = o.hx - Math.abs(lx);
        const pz = o.hz - Math.abs(lz);
        ox = px < pz ? Math.sign(lx) || 1 : 0;
        oz = px < pz ? 0 : Math.sign(lz) || 1;
        out = radius + Math.min(px, pz);
        d = 1;
      }
      ox /= d;
      oz /= d;
      wall = { x: ox * o.cos + oz * o.sin, z: -ox * o.sin + oz * o.cos };
      b.x += wall.x * out;
      b.z += wall.z * out;
    }
  }
  return wall;
}

/** Is this the floor of a storey, and not a wall, a table or a step? */
const slab = (o: Solid) => !o.r && !o.thin && !o.bounce && o.y1 - o.y0 < 0.45 && Math.min(o.hx, o.hz) > 0.28;

/** Is this at a house with an upstairs? Piers, decks and rope bridges have a drop under them too, and are none. */
const storeyed = (p: Vec2): boolean => SPOTS.some((s) => s.climbs && dist(s, p) < 20);

/** The floor under this body, when there is a room below it. */
export function storey(p: Vec2 & { y: number }): Solid | undefined {
  if (!storeyed(p)) return undefined;
  const list = solidsAt(p.x, p.z);
  for (let i = 0; i < list.length; i++) {
    const o = list[i];
    if (slab(o) && Math.abs(o.y1 - p.y) < 0.3 && gapTo(o, p.x, p.z) < 0 && o.y0 - floorHeight(p.x, p.z, o.y0 - 1.6, 0.1) > 2) return o;
  }
  return undefined;
}

/** Somebody walks over your head: the boards between you, which creak and let dust through. */
export function overhead(me: Vec2 & { y: number }, q: Vec2 & { y: number }): Solid | undefined {
  if (q.y - me.y < 2 || q.y - me.y > 6 || dist(me, q) > 14) return undefined;
  const boards = storey(q);
  return boards && me.y < boards.y0 ? boards : undefined;
}

/** Does a floor lie between two people on different storeys? From eye to eye, so one can be seen through a hole or down a stair. */
function floored(a: Vec2, from: number, b: Vec2, to: number): boolean {
  const n = Math.ceil(dist(a, b) / 0.7);
  for (let i = 0; i <= n; i++) {
    const list = solidsAt(a.x + ((b.x - a.x) * i) / (n || 1), a.z + ((b.z - a.z) * i) / (n || 1));
    for (let j = 0; j < list.length; j++) {
      const o = list[j];
      const k = ((o.y0 + o.y1) / 2 - from) / (to - from);
      if (k > 0 && k < 1 && slab(o) && gapTo(o, a.x + (b.x - a.x) * k, a.z + (b.z - a.z) * k) < 0) return true;
    }
  }
  return false;
}

/** True when nothing taller than eye height stands between two points, and no floor. */
export function clearLine(a: Vec2 & { y?: number }, b: Vec2 & { y?: number }): boolean {
  if (a.y !== undefined && b.y !== undefined && Math.abs(a.y - b.y) > 1.8 && (storeyed(a) || storeyed(b)) && floored(a, a.y + 1.3, b, b.y + 1.3)) return false;
  const length = dist(a, b);
  const eye = (a.y ?? landHeight(a.x, a.z)) + 1.3;
  for (let d = 1; d < length; d += 0.7) {
    const x = a.x + ((b.x - a.x) * d) / length;
    const z = a.z + ((b.z - a.z) * d) / length;
    if (landHeight(x, z) > eye + 1.2) return false;
    for (const o of solidsAt(x, z)) if (!o.thin && o.y0 < eye && o.y1 > eye && gapTo(o, x, z) < 0) return false;
  }
  return true;
}

/** How dark the room is here, from 0 outside to 1. */
export function roomAt(x: number, y: number, z: number): number {
  let most = 0;
  for (const s of SPOTS) {
    if (!s.rooms.length || Math.abs(x - s.x) > 20 || Math.abs(z - s.z) > 20) continue;
    const [dx, dz, si, co] = [x - s.x, z - s.z, sin(s.turn), cos(s.turn)];
    const [px, pz] = [dx * co - dz * si, dx * si + dz * co];
    for (const r of s.rooms) if (Math.abs(px - r.x) < r.w / 2 && Math.abs(pz - r.z) < r.d / 2 && y > s.y + r.y0 - 0.4 && y < s.y + r.y1) most = Math.max(most, r.dark);
  }
  return most;
}

export function nearestPlace(p: Vec2): Place {
  return PLACES.reduce((best, q) => (dist(q, p) - q.flat < dist(best, p) - best.flat ? q : best));
}
