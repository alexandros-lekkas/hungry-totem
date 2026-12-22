/**
 * The island: ground height, named places and everything solid. No rendering here.
 *
 * Every match has its own island, made from one number. There is only ever one island at a time:
 * buildIsland() replaces PLACES, OBSTACLES and the rest, and everyone who imported them sees the new ones.
 * All browsers in a match build the same island, so use only `rng` here, and never a random sort()
 * (browsers call the comparison a different number of times).
 */

export interface Vec2 {
  x: number;
  z: number;
}

export interface Place extends Vec2 {
  name: string;
  /** Radius of flattened ground around the place. */
  flat: number;
}

export interface Obstacle extends Vec2 {
  kind: 'palm' | 'tree' | 'rock' | 'hut' | 'tower' | 'tent' | 'fire' | 'mast' | 'barrel' | 'bush';
  /** Collision radius. Zero means you can walk through it. */
  r: number;
  scale: number;
  turn: number;
}

export function makeRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
export const dist = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.z - b.z);
const smooth = (t: number) => {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
};

function hash(x: number, z: number): number {
  let h = Math.imul(x, 374761393) + Math.imul(z, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function noise(x: number, z: number): number {
  const xi = Math.floor(x);
  const zi = Math.floor(z);
  const u = smooth(x - xi);
  const v = smooth(z - zi);
  const top = hash(xi, zi) * (1 - u) + hash(xi + 1, zi) * u;
  const bottom = hash(xi, zi + 1) * (1 - u) + hash(xi + 1, zi + 1) * u;
  return top * (1 - v) + bottom * v;
}

/** The number the current island was made from. */
export let MAP = -1;
let shore = [0, 0, 0];
let hills = { x: 0, z: 0 };

/** Distance from the middle to the waterline in a given direction. */
export function shoreRadius(angle: number): number {
  return 68 + 4 * Math.sin(2 * angle + shore[0]) + 4 * Math.sin(3 * angle + shore[1]) + 3 * Math.sin(5 * angle + shore[2]);
}

function rawHeight(x: number, z: number): number {
  const r = Math.hypot(x, z);
  const t = 1 - r / shoreRadius(Math.atan2(z, x));
  const beach = clamp(t * 13, -4, 1.8);
  const hx = x + hills.x;
  const hz = z + hills.z;
  return beach + smooth((t - 0.12) / 0.35) * (noise(hx / 22, hz / 22) * 5 + noise(hx / 9 + 40, hz / 9) * 1.1);
}

export let DOCK: Place;
export let CAMP: Place;
/** The dock, the campfire, then the landmarks in the order of LANDMARKS. */
export let PLACES: Place[] = [];
let flatHeights: number[] = [];

const LANDMARKS: [name: string, flat: number][] = [
  ['Lighthouse', 7], ['Fishing Huts', 8], ['Circus Tents', 8], ['Radio Mast', 6], ['Standing Stones', 7], ['Palm Grove', 6],
];

/** The pier runs straight out to sea from the dock. Yaw 0 points along +z, as it does for people. */
export let PIER = { x: 0, z: 0, yaw: 0 };
export const PIER_SIZE = { length: 19, halfWidth: 1.5, top: 1.15 };
export let BOAT: Vec2;
/** The spot on the pier beside the boat. */
export let HELM: Vec2;

/** Where a point is, measured from the start of the pier: how far out, and how far to the side. */
export function alongPier(p: Vec2): { out: number; side: number } {
  const dx = p.x - PIER.x;
  const dz = p.z - PIER.z;
  const sin = Math.sin(PIER.yaw);
  const cos = Math.cos(PIER.yaw);
  return { out: dx * sin + dz * cos, side: dx * cos - dz * sin };
}

export function pierPoint(out: number, side = 0): Vec2 {
  const sin = Math.sin(PIER.yaw);
  const cos = Math.cos(PIER.yaw);
  return { x: PIER.x + sin * out + cos * side, z: PIER.z + cos * out - sin * side };
}

/** Seven places in a ring around the campfire, in a new order, each nudged off its even spacing. */
function placeLandmarks(rng: () => number): void {
  const start = rng() * Math.PI * 2;
  const angles = Array.from({ length: LANDMARKS.length + 1 }, (_, i) => start + ((i + (rng() - 0.5) * 0.4) / 7) * Math.PI * 2);
  for (let i = angles.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [angles[i], angles[j]] = [angles[j], angles[i]];
  }
  // The dock takes the narrowest side, so the boat still fits on the map.
  const bay = angles.reduce((best, a, i) => (shoreRadius(a) < shoreRadius(angles[best]) ? i : best), 0);
  const [dockAngle] = angles.splice(bay, 1);
  const at = (name: string, angle: number, r: number, flat: number): Place =>
    ({ name, x: Math.cos(angle) * r, z: Math.sin(angle) * r, flat });

  DOCK = at('Old Dock', dockAngle, shoreRadius(dockAngle) * 0.9, 5);
  CAMP = at('Campfire', rng() * Math.PI * 2, rng() * 8, 9);
  PLACES = [DOCK, CAMP, ...LANDMARKS.map(([name, flat], i) => at(name, angles[i], shoreRadius(angles[i]) * (0.62 + rng() * 0.17), flat))];
  flatHeights = PLACES.map((p) => Math.max(rawHeight(p.x, p.z), 0.9));
  PIER = { x: DOCK.x, z: DOCK.z, yaw: Math.PI / 2 - dockAngle };
  HELM = pierPoint(PIER_SIZE.length - 3);
  BOAT = pierPoint(PIER_SIZE.length - 3, 3.1);
}

export function landHeight(x: number, z: number): number {
  let h = rawHeight(x, z);
  PLACES.forEach((p, i) => {
    const d = Math.hypot(x - p.x, z - p.z);
    if (d < p.flat * 1.8) h += (flatHeights[i] - h) * smooth((p.flat * 1.8 - d) / (p.flat * 0.8));
  });
  return h;
}

export function groundHeight(x: number, z: number): number {
  const land = landHeight(x, z);
  const { out, side } = alongPier({ x, z });
  const onPier = Math.abs(side) < PIER_SIZE.halfWidth && out > 0 && out < PIER_SIZE.length;
  return onPier ? Math.max(land, PIER_SIZE.top) : land;
}

/** People can paddle at the edge but not swim off. */
export const WADE_DEPTH = -0.55;

function buildObstacles(rng: () => number): Obstacle[] {
  const list: Obstacle[] = [];
  const add = (kind: Obstacle['kind'], x: number, z: number, r: number, scale = 1, turn = rng() * 6.28) =>
    list.push({ kind, x, z, r, scale, turn });
  const place = (name: string) => PLACES.find((p) => p.name === name)!;

  const light = place('Lighthouse');
  add('tower', light.x + 2, light.z, 2.4);
  const mast = place('Radio Mast');
  add('mast', mast.x, mast.z, 1.2);
  add('fire', CAMP.x, CAMP.z, 1);
  const huts = place('Fishing Huts');
  for (const [dx, dz] of [[-4.5, -2], [3.5, -4], [1, 5]]) {
    add('hut', huts.x + dx, huts.z + dz, 2.3, 1, Math.atan2(-dx, -dz));
  }
  const tents = place('Circus Tents');
  add('tent', tents.x - 3.5, tents.z - 1, 3.1, 1.15);
  add('tent', tents.x + 4, tents.z + 3, 2.2, 0.8);
  const stones = place('Standing Stones');
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    add('rock', stones.x + Math.cos(a) * 5, stones.z + Math.sin(a) * 5, 0.7, 1, a);
  }

  // Hiding places: two near every landmark, one barrel and one bush.
  for (const p of PLACES) {
    const base = rng() * 6.28;
    (['barrel', 'bush'] as const).forEach((kind, i) => {
      for (let tries = 0; tries < 40; tries++) {
        const a = base + i * 2.6 + tries * 0.7;
        const d = p.flat * 0.75 + tries * 0.05;
        const x = p.x + Math.cos(a) * d;
        const z = p.z + Math.sin(a) * d;
        const blocked = list.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + 1.3);
        if (blocked || landHeight(x, z) < 0.6 || (p === DOCK && Math.abs(alongPier({ x, z }).side) < 2.5)) continue;
        add(kind, x, z, 0);
        break;
      }
    });
  }

  for (let tries = 0, planted = 0; planted < 330 && tries < 6000; tries++) {
    const x = (rng() - 0.5) * 150;
    const z = (rng() - 0.5) * 150;
    const h = landHeight(x, z);
    if (h < 0.7) continue;
    if (PLACES.some((p) => dist(p, { x, z }) < p.flat * (p.name === 'Palm Grove' ? 0.4 : 1.15))) continue;
    if (list.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + 2.3)) continue;
    const roll = rng();
    const scale = 0.8 + rng() * 0.5;
    if (roll < 0.1) add('rock', x, z, 0.75 * scale, scale);
    else if (h < 2.4 || Math.hypot(x - PLACES[7].x, z - PLACES[7].z) < 15) add('palm', x, z, 0.32, scale);
    else add('tree', x, z, 0.45 * scale, scale);
    planted++;
  }
  return list;
}

export let OBSTACLES: Obstacle[] = [];
export let HIDING_SPOTS: Obstacle[] = [];
let SOLID: Obstacle[] = [];

export function buildIsland(map: number): void {
  if (map === MAP) return;
  MAP = map;
  const rng = makeRng(map);
  shore = shore.map(() => rng() * Math.PI * 2);
  hills = { x: Math.floor(rng() * 5000), z: Math.floor(rng() * 5000) };
  placeLandmarks(rng);
  OBSTACLES = buildObstacles(rng);
  HIDING_SPOTS = OBSTACLES.filter((o) => o.kind === 'barrel' || o.kind === 'bush');
  SOLID = OBSTACLES.filter((o) => o.r > 0);
}

/** Moves a body, sliding along anything solid and stopping at deep water. */
export function moveBody(body: Vec2, dx: number, dz: number, radius: number): void {
  const try_ = (x: number, z: number) => {
    if (groundHeight(x, z) < WADE_DEPTH) return false;
    body.x = x;
    body.z = z;
    return true;
  };
  if (!try_(body.x + dx, body.z + dz) && !try_(body.x + dx, body.z)) try_(body.x, body.z + dz);
  for (const o of SOLID) {
    const ox = body.x - o.x;
    const oz = body.z - o.z;
    const min = o.r + radius;
    const d2 = ox * ox + oz * oz;
    if (d2 >= min * min) continue;
    const d = Math.sqrt(d2) || 0.001;
    try_(o.x + (ox / d) * min, o.z + (oz / d) * min);
  }
}

/** True when nothing big stands between two points. */
export function clearLine(a: Vec2, b: Vec2): boolean {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const len2 = dx * dx + dz * dz || 1;
  return !SOLID.some((o) => {
    const t = clamp(((o.x - a.x) * dx + (o.z - a.z) * dz) / len2, 0, 1);
    return Math.hypot(a.x + dx * t - o.x, a.z + dz * t - o.z) < o.r * 0.85;
  });
}

export function nearestPlace(p: Vec2): Place {
  return PLACES.reduce((best, q) => (dist(q, p) < dist(best, p) ? q : best));
}
