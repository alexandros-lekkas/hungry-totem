/** The island: ground height, named places and everything solid. No rendering here. */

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

/** Distance from the middle to the waterline in a given direction. */
export function shoreRadius(angle: number): number {
  return 68 + 6 * Math.sin(3 * angle + 1) + 4 * Math.sin(5 * angle + 2.3);
}

function rawHeight(x: number, z: number): number {
  const r = Math.hypot(x, z);
  const t = 1 - r / shoreRadius(Math.atan2(z, x));
  const beach = clamp(t * 13, -4, 1.8);
  const hills = smooth((t - 0.12) / 0.35) * (noise(x / 22, z / 22) * 5 + noise(x / 9 + 40, z / 9) * 1.1);
  return beach + hills;
}

const at = (name: string, degrees: number, along: number, flat: number): Place => {
  const a = (degrees * Math.PI) / 180;
  const r = shoreRadius(a) * along;
  return { name, x: Math.cos(a) * r, z: Math.sin(a) * r, flat };
};

export const DOCK = at('Old Dock', 90, 0.9, 5);
export const CAMP = at('Campfire', 0, 0, 9);
export const PLACES: Place[] = [
  DOCK,
  CAMP,
  at('Lighthouse', 8, 0.8, 7),
  at('Fishing Huts', 145, 0.76, 8),
  at('Circus Tents', 205, 0.72, 8),
  at('Radio Mast', 318, 0.68, 6),
  at('Standing Stones', 265, 0.7, 7),
  at('Palm Grove', 48, 0.62, 6),
];

const flatHeights = PLACES.map((p) => Math.max(rawHeight(p.x, p.z), 0.9));

/** The pier runs straight out to sea from the dock. */
export const PIER = { x: DOCK.x, halfWidth: 1.5, from: DOCK.z, to: DOCK.z + 19, top: 1.15 };
export const BOAT: Vec2 = { x: PIER.x + 3.1, z: PIER.to - 3 };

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
  const onPier = Math.abs(x - PIER.x) < PIER.halfWidth && z > PIER.from && z < PIER.to;
  return onPier ? Math.max(land, PIER.top) : land;
}

/** People can paddle at the edge but not swim off. */
export const WADE_DEPTH = -0.55;

function buildObstacles(): Obstacle[] {
  const rng = makeRng(77);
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
        if (blocked || landHeight(x, z) < 0.6 || Math.abs(x - PIER.x) < 2.5 && p === DOCK) continue;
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

export const OBSTACLES = buildObstacles();
export const HIDING_SPOTS = OBSTACLES.filter((o) => o.kind === 'barrel' || o.kind === 'bush');
const SOLID = OBSTACLES.filter((o) => o.r > 0);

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
