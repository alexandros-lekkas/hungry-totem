/**
 * The shape of the land: coast, hills, volcano, ravine and sandbars. Knows nothing about buildings.
 * Every number comes from `rng` and exact.ts, so all browsers get the same ground.
 */
import { atan2, clamp, cos, hypot, mix, noise, sin, smooth } from './exact';

type Rng = () => number;
interface P {
  x: number;
  z: number;
}
/** A spot on the coast, and the way out to sea from it as a yaw (0 is +z). */
export interface Shore extends P {
  out: number;
}
export interface Round extends P {
  r: number;
}
/** One point of the ravine: how far along, half the width of its floor, and the height of the floor. */
export interface Bend extends P {
  s: number;
  w: number;
  bed: number;
}
export interface River {
  line: Bend[];
  length: number;
  /** Where the walls lean back enough to climb: how far along, and on which side. */
  ramps: { s: number; side: number }[];
}
export interface Mesa extends Round {
  h: number;
  /** The way the gentle side faces, as a direction of length 1. */
  rx: number;
  rz: number;
}

export interface Terrain {
  edge: number;
  grid: number;
  /** Metres from the waterline for every square. Negative at sea. */
  inland: Float32Array;
  /** `bent`: how hollow its sides are. `sx`, `sz`: where its lower shoulder is. */
  volcano: Round & { h: number; bent: number; sx: number; sz: number };
  river: River;
  mesas: Mesa[];
  bars: { line: P[] }[];
  islets: Round[];
  pools: Round[];
  hills: P;
  /** Distance to the middle of the ravine, how far along it, and which side. Far away: 99. */
  toRiver: Float32Array;
  along: Float32Array;
}

const TAU = Math.PI * 2;

// --- The coast ----------------------------------------------------------------------------------------

/** Soft joining of distances, in metres. */
const melt = (a: number, b: number, k: number) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};

/** Each island starts from one of these: discs to join, and discs to bite out, for an island of size 1. */
const OUTLINES: ((rng: Rng) => { land: number[][]; bites: number[][] })[] = [
  // Round, with bays.
  (rng) => ({
    land: [[0, 0, 0.78], ...[0, 1, 2, 3].map((i) => { const a = i * 1.57 + rng(); return [cos(a) * 0.72, sin(a) * 0.72, 0.2 + rng() * 0.16]; })],
    bites: [0, 1, 2].map((i) => { const a = i * 2.1 + rng() * 1.2; return [cos(a) * 1.02, sin(a) * 1.02, 0.18 + rng() * 0.16]; }),
  }),
  // A crescent around one big bay.
  (rng) => ({
    land: [[0, 0, 0.8], [0.78, 0.62, 0.3], [0.78, -0.62, 0.26 + rng() * 0.1], [-0.55, 0.2 - rng() * 0.4, 0.42]],
    bites: [[0.95, 0, 0.46], [-0.5, 1.02, 0.2 + rng() * 0.1]],
  }),
  // Two halves and a neck.
  (rng) => ({
    land: [[-0.46, 0.05, 0.6], [0.52, -0.1, 0.54], [0.95, 0.42, 0.18 + rng() * 0.12], [-0.85, -0.5, 0.2 + rng() * 0.12]],
    bites: [[0.06, 0.78, 0.4], [0.02, -0.84, 0.36 + rng() * 0.08]],
  }),
  // Three headlands.
  (rng) => ({
    land: [[0, 0, 0.6], ...[0, 1, 2].map((i) => { const a = i * 2.094 + rng() * 0.5; return [cos(a) * 0.72, sin(a) * 0.72, 0.36 + rng() * 0.1]; })],
    bites: [],
  }),
  // Long and bent.
  (rng) => ({
    land: [[0, 0.05, 0.56], [-0.62, 0.3, 0.42], [0.66, 0.2, 0.44], [1.0, -0.22, 0.24], [-0.98, 0.0 - rng() * 0.3, 0.22]],
    bites: [[0.1, -0.86, 0.34], [-0.3, 1.1, 0.24]],
  }),
  // A lagoon with a narrow mouth.
  (rng) => ({
    land: [[0, 0, 0.92], [-0.6, 0.5, 0.36], [-0.5, -0.6, 0.36]],
    bites: [[0.56, 0.04, 0.27], [0.8, 0.14, 0.1], [0.98, 0.2, 0.13], [-1.05, 0, 0.16 + rng() * 0.12]],
  }),
];

/** Squared distance to the nearest marked square, one row or column at a time. */
function spread(f: Float64Array, n: number, out: Float64Array, v: Int32Array, z: Float64Array): void {
  let k = 0;
  v[0] = 0;
  z[0] = -1e20;
  z[1] = 1e20;
  for (let q = 1; q < n; q++) {
    let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k]) {
      k--;
      s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    }
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = 1e20;
  }
  for (let q = 0, i = 0; q < n; q++) {
    while (z[i + 1] < q) i++;
    out[q] = (q - v[i]) * (q - v[i]) + f[v[i]];
  }
}

function distances(from: Uint8Array, mark: number, n: number): Float64Array {
  const d = new Float64Array(n * n);
  const f = new Float64Array(n);
  const o = new Float64Array(n);
  const v = new Int32Array(n);
  const z = new Float64Array(n + 1);
  for (let x = 0; x < n; x++) {
    for (let y = 0; y < n; y++) f[y] = from[y * n + x] === mark ? 0 : 1e9;
    spread(f, n, o, v, z);
    for (let y = 0; y < n; y++) d[y * n + x] = o[y];
  }
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) f[x] = d[y * n + x];
    spread(f, n, o, v, z);
    for (let x = 0; x < n; x++) d[y * n + x] = Math.sqrt(o[x]);
  }
  return d;
}

/** How far inland every square is. */
export function* makeCoast(rng: Rng, size: number, edge: number): Generator<void, Float32Array> {
  const outline = OUTLINES[Math.floor(rng() * OUTLINES.length)](rng);
  const turn = rng() * TAU;
  const flip = rng() < 0.5 ? -1 : 1;
  const [c, s] = [cos(turn), sin(turn)];
  const put = ([x, z, r]: number[]) => ({ x: (x * c - z * flip * s) * size, z: (x * s + z * flip * c) * size, r: r * size });
  const land = outline.land.map(put);
  const bites = outline.bites.map(put);
  const [ox, oz] = [Math.floor(rng() * 5000), Math.floor(rng() * 5000)];
  // Worked out every four metres, then filled in to every two.
  const n = edge + 1;
  const m = Math.ceil((n - 1) / 2) + 1;
  const wide = new Float32Array(m * m);
  for (let j = 0, at = 0; j < m; j++) {
    if (j % 8 === 0) yield;
    for (let i = 0; i < m; i++, at++) {
      const px = i * 4 - edge;
      const pz = j * 4 - edge;
      const x = px + (noise(px / 46 + ox, pz / 46 + oz) - 0.5) * 38 + (noise(px / 17 + ox, pz / 17) - 0.5) * 11;
      const z = pz + (noise(px / 46 + oz, pz / 46 + ox) - 0.5) * 38 + (noise(px / 17, pz / 17 + oz) - 0.5) * 11;
      let d = 1e9;
      for (const o of land) d = melt(d, hypot(x - o.x, z - o.z) - o.r, size * 0.16);
      for (const o of bites) d = -melt(-d, hypot(x - o.x, z - o.z) - o.r, size * 0.08);
      // Keep the sea around the edge of the map, and dry land in the middle.
      const r = hypot(px, pz);
      // A rounded square, so land that reaches the end of the map still has a natural shore.
      const rim = Math.sqrt(hypot(x * x, z * z)) - (edge - 46);
      wide[at] = Math.min(Math.max(d, r - size * 1.3, rim * 2.5), r - 34);
    }
  }
  yield;
  const field = new Float32Array(n * n);
  const count = new Int32Array(1200);
  for (let j = 0, at = 0; j < n; j++) {
    const v = Math.min(m - 2, j >> 1);
    const fz = j / 2 - v;
    for (let i = 0; i < n; i++, at++) {
      const u = Math.min(m - 2, i >> 1);
      const fx = i / 2 - u;
      const k = v * m + u;
      const d = (wide[k] * (1 - fx) + wide[k + 1] * fx) * (1 - fz) + (wide[k + m] * (1 - fx) + wide[k + m + 1] * fx) * fz;
      field[at] = d;
      count[clamp(Math.floor(d * 4) + 600, 0, 1199)]++;
    }
  }
  // Every island of one size has the same amount of land, whatever its shape.
  let level = 0;
  for (let seen = 0, want = (size * size * 2.75) / 4; level < 1199 && seen < want; level++) seen += count[level];
  const sea = (level - 600) / 4;
  const mark = new Uint8Array(n * n);
  // Only the main piece of land.
  const mid = ((n - 1) / 2) * n + (n - 1) / 2;
  const queue = [mid];
  mark[queue[0]] = 1;
  while (queue.length) {
    const at = queue.pop()!;
    for (let k = 0; k < 4; k++) {
      const to = at + (k === 0 ? 1 : k === 1 ? -1 : k === 2 ? n : -n);
      if (mark[to] || field[to] >= sea || to < n || to >= n * (n - 1) || to % n === 0 || to % n === n - 1) continue;
      mark[to] = 1;
      queue.push(to);
    }
  }
  yield;
  const [a, b] = [distances(mark, 0, n), distances(mark, 1, n)];
  let d = new Float32Array(n * n);
  for (let at = 0; at < d.length; at++) d[at] = mark[at] ? a[at] * 2 - 1 : 1 - b[at] * 2;
  for (let pass = 0; pass < 3; pass++) {
    yield;
    const to = d.slice();
    for (let j = 1; j < n - 1; j++) for (let i = 1, at = j * n + 1; i < n - 1; i++, at++) {
      to[at] = (d[at] * 2 + d[at - 1] + d[at + 1] + d[at - n] + d[at + n]) / 6;
    }
    d = to;
  }
  // Up to one metre.
  const grid = edge * 2 + 1;
  const inland = new Float32Array(grid * grid);
  for (let j = 0, at = 0; j < grid; j++) {
    const v = Math.min(n - 2, j >> 1);
    const fz = (j - v * 2) / 2;
    for (let i = 0; i < grid; i++, at++) {
      const u = Math.min(n - 2, i >> 1);
      const fx = (i - u * 2) / 2;
      const k = v * n + u;
      inland[at] = (d[k] * (1 - fx) + d[k + 1] * fx) * (1 - fz) + (d[k + n] * (1 - fx) + d[k + n + 1] * fx) * fz;
    }
  }
  return inland;
}

export const inlandOf = (t: { edge: number; grid: number; inland: Float32Array }, x: number, z: number) => {
  const i = clamp(Math.round(x + t.edge), 0, t.grid - 1);
  const j = clamp(Math.round(z + t.edge), 0, t.grid - 1);
  return t.inland[j * t.grid + i];
};

/** The outermost spot in a direction that is this far from the sea. */
export function coastSpot(t: { edge: number; grid: number; inland: Float32Array }, angle: number, inland: number): Shore {
  const [c, s] = [cos(angle), sin(angle)];
  let r = t.edge - 3;
  while (r > 6 && inlandOf(t, c * r, s * r) < inland) r -= 0.7;
  const [x, z] = [c * r, s * r];
  let [gx, gz] = [0, 0];
  for (const k of [4, 8]) {
    gx += inlandOf(t, x + k, z) - inlandOf(t, x - k, z);
    gz += inlandOf(t, x, z + k) - inlandOf(t, x, z - k);
  }
  return { x, z, out: gx || gz ? atan2(-gx, -gz) : atan2(c, s) };
}

// --- The ravine ---------------------------------------------------------------------------------------

/** A stream from the hills to the sea, in a cut with steep sides. Several are tried; the roomiest wins. */
export function makeRiver(rng: Rng, t: Terrain, size: number, camp: P, dock: P): River {
  let best: P[] = [];
  let bestScore = -Infinity;
  const { volcano } = t;
  for (let tries = 0; tries < 46; tries++) {
    const mouth = coastSpot(t, rng() * TAU, 0);
    const reach = size * (0.42 + rng() * 0.3);
    const way = mouth.out + (rng() - 0.5) * 1.3;
    const [dx, dz] = [-sin(way), -cos(way)];
    const [a1, a2] = [(rng() - 0.5) * 30, (rng() < 0.5 ? -1 : 1) * (6 + rng() * 7)];
    const lag = rng() * TAU;
    const line: P[] = [];
    let score = 0;
    const n = Math.round(reach / 1.5);
    for (let i = 0; i <= n; i++) {
      const f = i / n;
      // Starts a little out at sea.
      const d = f * (reach + 8) - 8;
      const ease = smooth(f * 5);
      const side = (a1 * sin(f * Math.PI) + a2 * (sin(f * 9 + lag) - sin(lag) * (1 - f))) * ease;
      const p = { x: mouth.x + dx * d - dz * side, z: mouth.z + dz * d + dx * side };
      line.push(p);
      const land = inlandOf(t, p.x, p.z);
      // Stay away from the sea on the way up, and clear of camp and crater.
      score += Math.min(0, land - Math.min(24, d * 0.55)) * 0.3;
      score += Math.min(0, hypot(p.x - camp.x, p.z - camp.z) - 36) * 0.6;
      score += Math.min(0, hypot(p.x - volcano.x, p.z - volcano.z) - volcano.r * 0.9) * 0.6;
    }
    score += Math.min(0, hypot(mouth.x - dock.x, mouth.z - dock.z) - 60);
    const top = line[line.length - 1];
    score -= Math.abs(hypot(top.x - volcano.x, top.z - volcano.z) - volcano.r * 1.15) * 0.25;
    score += reach * 0.1;
    if (score > bestScore) {
      bestScore = score;
      best = line;
    }
  }
  best.reverse();
  const line: Bend[] = [];
  let s = 0;
  best.forEach((p, i) => {
    if (i) s += hypot(p.x - best[i - 1].x, p.z - best[i - 1].z);
    line.push({ ...p, s, w: 0, bed: 0 });
  });
  for (const b of line) {
    const left = 1 - b.s / s;
    b.w = 3.1 + 3.2 * smooth(1 - b.s / 11) + 2.5 * smooth((b.s - s + 26) / 26) + noise(b.s / 9, s) * 0.9;
    b.bed = -0.75 + 3.6 * Math.min(1, left * 1.12);
  }
  const side = rng() < 0.5 ? -1 : 1;
  const ramps = [{ s: s * (0.2 + rng() * 0.04), side }, { s: s * (0.5 + rng() * 0.08), side: -side }];
  for (const r of ramps) {
    // Never up the volcano.
    const k = Math.max(1, line.findIndex((b) => b.s >= r.s));
    const [a, b] = [line[k - 1], line[k]];
    const away = (e: number) => hypot(b.x + (b.z - a.z) * e * 14 - volcano.x, b.z - (b.x - a.x) * e * 14 - volcano.z);
    if (away(r.side) < volcano.r + 12 && away(-r.side) > away(r.side)) r.side *= -1;
  }
  return { line, length: s, ramps };
}

/** For every square near the ravine: how far it is, how far along, and on which side. */
export function measureRiver(t: Terrain): void {
  t.toRiver.fill(99);
  const { line } = t.river;
  for (let k = 0; k < line.length - 1; k++) {
    const [a, b] = [line[k], line[k + 1]];
    const [dx, dz] = [b.x - a.x, b.z - a.z];
    const l2 = dx * dx + dz * dz || 1;
    const reach = 32;
    for (let j = Math.max(0, Math.floor(a.z + t.edge - reach)); j <= Math.min(t.grid - 1, a.z + t.edge + reach); j++) {
      for (let i = Math.max(0, Math.floor(a.x + t.edge - reach)); i <= Math.min(t.grid - 1, a.x + t.edge + reach); i++) {
        const px = i - t.edge - a.x;
        const pz = j - t.edge - a.z;
        const f = clamp((px * dx + pz * dz) / l2, 0, 1);
        const d = hypot(px - dx * f, pz - dz * f);
        const at = j * t.grid + i;
        if (d >= Math.abs(t.toRiver[at])) continue;
        t.toRiver[at] = px * dz - pz * dx < 0 ? -d : d;
        t.along[at] = k + f;
      }
    }
  }
}

// --- Heights --------------------------------------------------------------------------------------------

/** The land before anything is built on it. `calm` is 0 where the coast must stay low, such as at the dock. */
/** In steps, so that the page can draw in between. */
export function* makeHeights(t: Terrain, heights: Float32Array, calm: (x: number, z: number) => number): Generator<void, void> {
  const { edge, grid, inland, volcano, river, hills } = t;
  const last = river.line.length - 1;
  // Each slope into the ravine: where it starts, and the way the water runs there.
  const slopes = river.ramps.map((r) => {
    const k = clamp(river.line.findIndex((b) => b.s >= r.s), 1, last);
    const [a, b] = [river.line[k - 1], river.line[k]];
    const l = hypot(b.x - a.x, b.z - a.z) || 1;
    return { x: b.x, z: b.z, side: r.side, dx: (b.x - a.x) / l, dz: (b.z - a.z) / l };
  });
  // Hills are slow waves: every other metre is enough, and the rest lies between.
  const half = edge + 1;
  const hilly = new Float32Array(half * half);
  for (let j = 0; j < half; j++) for (let i = 0; i < half; i++) {
    if (inland[j * 2 * grid + i * 2] < 15) continue;
    const hx = i * 2 - edge + hills.x;
    const hz = j * 2 - edge + hills.z;
    hilly[j * half + i] = (noise(hx / 64, hz / 64) - 0.35) * 14 + (noise(hx / 23 + 40, hz / 23) - 0.5) * 3.6;
  }
  for (let j = 0, at = 0; j < grid; j++) {
    if (j % 16 === 0) yield;
    for (let i = 0; i < grid; i++, at++) {
      const x = i - edge;
      const z = j - edge;
      const d = inland[at];
      const hx = x + hills.x;
      const hz = z + hills.z;
      if (d < -30) {
        heights[at] = -7;
        continue;
      }
      // Low beaches in some places, bluffs that drop into the sea in others.
      let bluff = d < 40 ? smooth((noise(hx / 48 + 900, hz / 48) - 0.55) / 0.09) : 0;
      if (bluff) bluff *= calm(x, z) * smooth((40 - d) / 16);
      let h: number;
      if (d < 0) h = Math.max(-7, d * (0.17 + bluff * 0.2));
      else {
        h = Math.min(d, 14) * 0.09 + 2.6 * smooth((d - 14) / 34);
        if (bluff) h = mix(h, 0.3 + 5.4 * smooth((d - 2.5) / 5) + Math.max(0, d - 8) * 0.03, bluff);
        const rough = smooth((d - 18) / 36);
        if (rough) {
          const k = (j >> 1) * half + (i >> 1);
          const [r, d] = [i & 1, j & 1 ? half : 0];
          h += (rough * (hilly[k] + hilly[k + r] + hilly[k + d] + hilly[k + d + r])) / 4;
        }
        h = Math.max(h, Math.min(1.3, d * 0.09) + 0.95 * smooth((d - 14) / 12));
      }
      const v = hypot(x - volcano.x, z - volcano.z);
      if (v < volcano.r && d > 0) {
        // Level ground around the crater, to stand on.
        const up = 1 - Math.max(v, 13) / volcano.r;
        const ux = (x - volcano.x) / (v || 1);
        const uz = (z - volcano.z) / (v || 1);
        const base = mix(4, h, smooth((v / volcano.r - 0.35) / 0.65));
        // Gullies run down the sides.
        const gully = (noise(ux * 3 + hills.x, uz * 3 + hills.z) - 0.5) * 5 * smooth((v - 14) / 10) * smooth(up * 4);
        // Hollow or full sides, by the map, and a shoulder on one of them.
        const cone = mix(up * up, Math.sqrt(up) * up, volcano.bent);
        const lean = smooth((ux * volcano.sx + uz * volcano.sz - 0.45) / 0.4) * smooth((v - 15) / 8) * smooth(up * 3);
        h = base + gully + volcano.h * (cone + 0.12 * lean);
        if (v < 8.5) h -= 2.9 * smooth((8.5 - v) / 4.4);
      }
      const off = Math.abs(t.toRiver[at]);
      if (off < 32) {
        const k = t.along[at];
        const a = river.line[Math.min(last, Math.floor(k))];
        const b = river.line[Math.min(last, Math.floor(k) + 1)];
        const f = k - Math.floor(k);
        const s = mix(a.s, b.s, f);
        const w = mix(a.w, b.w, f);
        const bed = mix(a.bed, b.bed, f);
        const left = 1 - s / river.length;
        // The land swells up on both sides, so the cut is deep.
        const swell = smooth(left / 0.42);
        h = Math.max(h, mix(h, bed + 6 + 1.4 * left, swell * smooth((32 - off) / 22)));
        // Sheer where the water falls.
        let run = 1.1 + 1.9 * smooth((k - 0.5) / 3);
        for (const r of slopes) {
          const [rx, rz] = [x - r.x, z - r.z];
          if ((t.toRiver[at] < 0 ? -1 : 1) !== r.side || rx * rx + rz * rz > 1000) continue;
          run += 12 * Math.max(1, (h - bed) / 7) * smooth((10 - Math.abs(rx * r.dx + rz * r.dz)) / 7);
        }
        const wall = smooth((off - w) / run);
        const floor = bed + noise(hx / 4, hz / 4) * 0.22 - 0.34 * smooth((1.9 - off) / 0.8) - 0.6 * smooth((s < 9 ? 5.4 - hypot(x - river.line[0].x, z - river.line[0].z) : 0) / 1.6);
        if (floor < h) h = mix(floor, h, wall);
      }
      heights[at] = h;
    }
  }
  yield;
  const near = (p: P, reach: number, put: (at: number, q: number, x: number, z: number) => void) => {
    for (let z = Math.ceil(p.z - reach); z <= p.z + reach; z++) for (let x = Math.ceil(p.x - reach); x <= p.x + reach; x++) {
      const q = hypot(x - p.x, z - p.z);
      if (q < reach && x > -edge && z > -edge && x < edge && z < edge) put((z + edge) * grid + x + edge, q, x, z);
    }
  };
  for (const m of t.mesas) near(m, m.r + 24, (at, q, x, z) => {
    const face = (m.rx * (x - m.x) + m.rz * (z - m.z)) / (q || 1);
    const run = mix(3.2, 20, smooth((face - 0.1) / 0.55));
    const [hx, hz] = [x + hills.x, z + hills.z];
    const k = smooth((m.r + (noise(hx / 7, hz / 7) - 0.5) * 4 + run - q) / run);
    heights[at] = Math.max(heights[at], mix(heights[at], m.h + (noise(hx / 9, hz / 9) - 0.5) * 0.5, k));
  });
  yield;
  for (const bar of t.bars) for (const p of bar.line) near(p, 8.4, (at, q, x, z) => {
    if (inland[at] < 3) heights[at] = Math.max(heights[at], 0.32 + (noise((x + hills.x) / 6, (z + hills.z) / 6) - 0.5) * 0.5 - q * q * 0.045);
  });
  for (const o of t.islets) near(o, o.r + 8, (at, q) => {
    heights[at] = Math.max(heights[at], 2.1 * smooth((o.r - q) / 8 + 0.35) - 0.55 + Math.min(0, (o.r - q) * 0.2));
  });
  for (const o of t.pools) {
    // Only on low beaches: in a bluff it would be a pit.
    const middle = heights[Math.round(o.z + edge) * grid + Math.round(o.x + edge)];
    if (middle > 1.1 || middle < 0) continue;
    near(o, o.r, (at, q) => {
      if (heights[at] < 1.5) heights[at] = Math.min(heights[at], mix(-0.42, heights[at], smooth((q / o.r) * 1.5 - 0.5)));
    });
  }
}
