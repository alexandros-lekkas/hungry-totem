/** Looks 4 to 7: sunburnt dad, grandma, camper, fisher. Measured from the reference pictures, in metres, so nobody is stretched afterwards. */
import { rand, rect, type Brush, type Frame, type Outfit, type Part } from './dress';
import { above, below, both, brick, cut, drum, egg, grow, join, limb, melt, mirror, orb, put, ring, type Shape, type V } from './sculpt';

const { abs, atan2, cos, hypot, max, min, pow, sin, sqrt, PI } = Math;
const smooth = (a: number, b: number, v: number) => {
  const t = max(0, min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** The larger of two distances, with an edge rounded by about `k`. */
const round = (a: number, b: number, k = 0.012) => {
  const h = max(k - abs(a - b), 0);
  return max(a, b) + (h * h) / (4 * k);
};

// --- Tools ---------------------------------------------------------------------------------------------------

/** A smooth line through points, as a list of `n` steps between each two. */
function curve(points: readonly (readonly number[])[], n: number): number[][] {
  const out: number[][] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const [a, b, c, d] = [points[max(0, i - 1)], points[i], points[i + 1], points[min(points.length - 1, i + 2)]];
    for (let k = 0; k < n; k++) {
      const t = k / n;
      out.push(b.map((_, j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t)));
    }
  }
  return [...out, [...points[points.length - 1]]];
}
/** Height, half width, half depth, middle across, middle forward. */
type Row = readonly [y: number, wide: number, deep: number, x?: number, z?: number];
/** An upright body through oval slices, low to high, flat at both ends. `square` above 2 makes the slices boxier. */
function loft(rows: readonly Row[], square = 2, edge = 0.012): Shape {
  const line = curve(rows.map(([y, w, d, x = 0, z = 0]) => [y, w, d, x, z]), 12);
  const [lo, hi] = [rows[0][0], rows[rows.length - 1][0]];
  const N = 200;
  const table = new Float64Array((N + 1) * 4);
  for (let i = 0, k = 0; i <= N; i++) {
    const y = lo + ((hi - lo) * i) / N;
    while (k < line.length - 2 && line[k + 1][0] < y) k++;
    const t = max(0, min(1, (y - line[k][0]) / (line[k + 1][0] - line[k][0] || 1)));
    for (let j = 0; j < 4; j++) table[i * 4 + j] = line[k][j + 1] + (line[k + 1][j + 1] - line[k][j + 1]) * t;
  }
  return (x, y, z) => {
    const f = max(0, min(N - 1e-6, ((y - lo) / (hi - lo)) * N));
    const i = f | 0;
    const at = (j: number) => table[i * 4 + j] + (table[i * 4 + 4 + j] - table[i * 4 + j]) * (f - i);
    const [w, d] = [at(0), at(1)];
    const [a, b] = [abs(x - at(2)) / w, abs(z - at(3)) / d];
    const k = pow(pow(a, square) + pow(b, square), 1 / square);
    const side = k < 0.05 ? -min(w, d) * 0.95 : (k - 1) / hypot(pow(a / k, square - 1) / w, pow(b / k, square - 1) / d);
    return round(side, max(lo - y, y - hi), edge) * 0.96;
  };
}
/** A thin sheet turned round the upright axis, given as [distance out, height] points. `wave` shifts it by angle: 0 is +x, a quarter turn is the front. */
function sheet(points: readonly (readonly [number, number])[], thick: number, deep = 1, wave?: (a: number, r: number, y: number) => [number, number], z0 = 0): Shape {
  const line = curve(points, 4);
  return (x, y, z) => {
    let r = hypot(x, (z - z0) / deep);
    if (wave) {
      const [dr, dy] = wave(atan2((z - z0) / deep, x), r, y);
      r -= dr;
      y -= dy;
    }
    let best = 9;
    for (let i = 1; i < line.length; i++) {
      const [ar, ay] = line[i - 1];
      const [br, by] = [line[i][0] - ar, line[i][1] - ay];
      const t = max(0, min(1, ((r - ar) * br + (y - ay) * by) / (br * br + by * by || 1)));
      best = min(best, hypot(r - ar - br * t, y - ay - by * t));
    }
    return (best - thick) * min(1, deep) * 0.94;
  };
}
/** Distance to a flat outline, looking from the front. */
function outline(points: readonly (readonly [number, number])[]): (x: number, y: number) => number {
  return (x, y) => {
    let d = 9;
    let inside = false;
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
      const [ax, ay] = points[i];
      const [bx, by] = [points[j][0] - ax, points[j][1] - ay];
      const t = max(0, min(1, ((x - ax) * bx + (y - ay) * by) / (bx * bx + by * by)));
      d = min(d, hypot(x - ax - bx * t, y - ay - by * t));
      if (ay > y !== points[j][1] > y && x < (bx * (y - ay)) / by + ax) inside = !inside;
    }
    return inside ? -d : d;
  };
}
/** Cloth lying on something: an outline seen from the front, `off` above the surface. */
const patch = (under: Shape, points: readonly (readonly [number, number])[], off: number, thick: number, corner = 0.004): Shape => {
  const o = outline(points);
  return (x, y, z) => (z < 0 ? 0.05 : round(abs(under(x, y, z) - off) - thick, o(x, y) - corner, thick * 1.6));
};
/** Where the front of something is, `out` metres in front of it. */
const front = (a: Shape, x: number, y: number, out = 0): V => {
  let z = 0.6;
  for (let i = 0; i < 60; i++) z -= (a(x, y, z) - out) * 0.8;
  return [x, y, z];
};
/** An even tube through points, each with its thickness, bending smoothly. */
function chain(points: readonly (readonly [V, number])[], steps = 5): Shape {
  const line = curve(points.map(([p, r]) => [...p, r]), points.length > 2 ? steps : 1);
  const tube = join(...line.slice(1).map((b, i) => limb([line[i][0], line[i][1], line[i][2]], [b[0], b[1], b[2]], line[i][3], b[3])));
  const [lo, hi] = [min, max].map((f, s) => [0, 1, 2].map((k) => f(...line.map((q) => q[k] + (s ? q[3] : -q[3])))));
  // Far away, the distance to its box will do.
  return (x, y, z) => {
    const d = hypot(max(0, lo[0] - x, x - hi[0]), max(0, lo[1] - y, y - hi[1]), max(0, lo[2] - z, z - hi[2]));
    return d > 0.06 ? d : tube(x, y, z);
  };
}
/** A flat plate with round corners, facing forward. */
const plate = (wide: number, high: number, thick: number, corner: number): Shape => (x, y, z) => {
  const [a, b] = [abs(x) - wide + corner, abs(y) - high + corner];
  return round(hypot(max(a, 0), max(b, 0)) + min(max(a, b), 0) - corner, abs(z) - thick, 0.004);
};
/** Slow folds in cloth: broad and few, strongest where it hangs. */
const folds = (a: Shape, deep: number, low: number, high: number): Shape => grow(a, (x, y, z) => {
  const t = smooth(high, low, y);
  return deep * ((0.35 + 0.65 * t) * sin(atan2(x, z) * 4 + y * 5) * sin(y * 11 + x * 6 + 0.8) + 0.45 * sin(x * 17 - y * 20 + z * 5));
});

/** A rolled hem: a round cord lying in the surface `a` where `across` is nought. */
const piping = (a: Shape, across: Shape, r: number, inside = 0.005): Shape => (x, y, z) => hypot(a(x, y, z) + inside, across(x, y, z)) - r;

/** A relaxed hand hanging from the wrist of the +x arm: a soft mitten with the thumb apart. */
function hand([x, y, z]: V, k: number): Shape {
  // Turned a little, so the thumb shows on the inside from the front.
  const [co, si] = [cos(0.85), sin(0.85)];
  const at = (a: number, b: number, c: number): V => [x + (a * co - c * si) * k, y - b * k, z + (c * co + a * si) * k];
  const mitt = [-0.018, 0.013].map((c, i) => chain([[at(0.002, 0.03, c), 0.036 * k], [at(0.006, 0.08, c * 1.1), 0.033 * k], [at(0.002, 0.118, c), 0.029 * k], [at(-0.012, 0.142 + i * 0.006, c * 0.8), 0.024 * k]], 4));
  const thumb = chain([[at(-0.004, 0.018, 0.024), 0.026 * k], [at(-0.012, 0.055, 0.06), 0.0225 * k], [at(-0.018, 0.088, 0.071), 0.0205 * k]], 4);
  return melt(0.012, melt(0.03, ...mitt), thumb);
}

// --- Drawing on cloth ----------------------------------------------------------------------------------------

/** Painted cloth is drawn this many times larger than it is, from the height `from` up. */
const ZOOM = 2.1;
/** Unrolls a body, and sleeves along the line from `s` to `e`, so a print goes round them instead of smearing at the sides. */
const unroll = (from: number, s?: V, e?: V, top = 9) => (x: number, y: number, z: number): [number, number] => {
  const side = x < 0 ? -1 : 1;
  const [ax, az] = [abs(x), abs(z) * 1.25];
  const a = atan2(ax, az);
  let across = hypot(ax, az) * (a - sin(a)) * 0.9;
  let high = 0;
  // On top of the shoulders the cloth lies flat, so there the print goes on from front to back.
  high = smooth(top, top + 0.1, y) * max(0, 0.12 - abs(z)) * 0.9;
  if (s && e) {
    const l = hypot(e[0] - s[0], e[1] - s[1]);
    const [px, py] = [-(e[1] - s[1]) / l, (e[0] - s[0]) / l];
    const u = (ax - s[0]) * px + (y - s[1]) * py;
    const turn = atan2(u, abs(z));
    const more = hypot(u, z) * (turn - sin(turn));
    const w = smooth(s[0] - 0.01, s[0] + 0.05, ax) * smooth(l * 1.08, l * 1.0, ((ax - s[0]) * (e[0] - s[0]) + (y - s[1]) * (e[1] - s[1])) / l);
    // Below the sleeve's own line nobody looks: there it only runs straight through.
    across = across * (1 - w) + (u > 0 ? more * px * w : 0);
    high = high * (1 - w) + (u > 0 ? more * py * w : 0);
  }
  return [side * (ax + across) * ZOOM, (y + high - from) * ZOOM];
};
const drawn = (from: number, draw: (c: Brush, back: boolean) => void) => (c: Brush, back: boolean) => {
  c.scale(ZOOM, ZOOM);
  c.translate(0, -from);
  draw(c, back);
};
const blob = (c: Brush, color: string, points: readonly (readonly [number, number])[]): void => {
  c.fillStyle = color;
  c.beginPath();
  const n = points.length;
  const mid = (i: number) => [(points[i % n][0] + points[(i + 1) % n][0]) / 2, (points[i % n][1] + points[(i + 1) % n][1]) / 2] as const;
  c.moveTo(...mid(n - 1));
  for (let i = 0; i < n; i++) c.quadraticCurveTo(...points[i], ...mid(i));
  c.fill();
};
/** One petal or leaf from the origin along +x, darker or lighter towards its foot. */
const petal = (c: Brush, turn: number, long: number, wide: number, tip: string, foot: string): void => {
  c.save();
  c.rotate(turn);
  const g = c.createLinearGradient(0, 0, long, 0);
  g.addColorStop(0, foot);
  g.addColorStop(0.7, tip);
  c.fillStyle = g;
  c.beginPath();
  c.moveTo(0, 0);
  c.bezierCurveTo(long * 0.35, wide, long * 0.95, wide * 1.1, long, 0);
  c.bezierCurveTo(long * 0.95, -wide * 1.1, long * 0.35, -wide, 0, 0);
  c.fill();
  c.restore();
};
const blossom = (c: Brush, x: number, y: number, r: number, [tip, foot, heart]: readonly string[], turn: number, n = 5, fat = 0.42): void => {
  c.save();
  c.translate(x, y);
  for (let i = 0; i < n; i++) petal(c, turn + (i * PI * 2) / n, r * (0.94 + 0.1 * sin(i * 2.3 + turn * 9)), r * fat, tip, foot);
  c.fillStyle = heart;
  c.beginPath();
  for (let i = 0; i < 6; i++) c.ellipse(cos(i * 1.047) * r * 0.13, sin(i * 1.047) * r * 0.13, r * 0.075, r * 0.075, 0, 0, 7);
  c.fill();
  c.restore();
};
const twig = (c: Brush, x: number, y: number, r: number, turn: number, light: string, dark: string, n = 3): void => {
  c.save();
  c.translate(x, y);
  for (let i = 0; i < n; i++) petal(c, turn + (i - (n - 1) / 2) * 0.62, r * (1 - abs(i - (n - 1) / 2) * 0.16), r * 0.24, i % 2 ? dark : light, dark);
  c.restore();
};

/** A palm standing on (x, y) on a thin leaning trunk, its leaves hanging in feathers. */
function palmTree(c: Brush, x: number, y: number, h: number, lean: number): void {
  c.save();
  c.translate(x, y);
  c.lineCap = 'round';
  for (const [color, wide] of [['#6a4029', 0.05], ['#a87048', 0.026]] as const) {
    c.strokeStyle = color;
    c.lineWidth = h * wide;
    c.beginPath();
    c.moveTo(0, 0);
    c.quadraticCurveTo(lean * h * 0.1, h * 0.5, lean * h * 0.3, h * 0.72);
    c.stroke();
  }
  c.translate(lean * h * 0.3, h * 0.72);
  for (let i = 0; i < 11; i++) {
    const a = -0.62 + (((i * 7) % 11) / 10) * (PI + 1.24);
    const long = h * (0.255 + 0.035 * sin(i * 4.1));
    const [mx, my] = [cos(a) * long * 0.62, sin(a) * long * 0.6 + h * 0.07];
    const [ex, ey] = [cos(a) * long, sin(a) * long * 0.78 - h * 0.075];
    const [light, dark] = i % 3 ? ['#558f48', '#2f6a3b'] : ['#8dab52', '#477a3c'];
    for (let k = 1; k <= 11; k++) {
      const u = k / 11;
      const [qx, qy] = [2 * (1 - u) * u * mx + u * u * ex, 2 * (1 - u) * u * my + u * u * ey];
      const dir = atan2(my + (ey - 2 * my) * u, mx + (ex - 2 * mx) * u);
      for (const s of [-1, 1]) {
        c.save();
        c.translate(qx, qy);
        petal(c, dir + s * (0.95 - u * 0.5), h * 0.085 * (1.1 - u * 0.5), h * 0.0145, (k + i) % 2 ? light : dark, dark);
        c.restore();
      }
    }
    c.strokeStyle = '#b9bf68';
    c.lineWidth = h * 0.008;
    c.beginPath();
    c.moveTo(0, 0);
    c.quadraticCurveTo(mx, my, ex, ey);
    c.stroke();
  }
  blob(c, '#8a5a30', [[-h * 0.025, 0], [0, h * 0.02], [h * 0.025, 0], [0, -h * 0.025]]);
  c.restore();
}
/** Hibiscus: wide ruffled petals round a dark throat, with a long stamen. */
function hibiscus(c: Brush, x: number, y: number, r: number, colors: readonly string[], turn: number): void {
  blossom(c, x, y, r, [colors[0], colors[1], colors[1]], turn, 5, 0.52);
  c.save();
  c.translate(x, y);
  c.rotate(turn + 0.5);
  c.strokeStyle = '#ffe28a';
  c.lineWidth = r * 0.09;
  c.lineCap = 'round';
  c.beginPath();
  c.moveTo(0, 0);
  c.lineTo(r * 0.62, r * 0.05);
  c.stroke();
  c.fillStyle = '#fff0b0';
  for (let i = 0; i < 4; i++) { c.beginPath(); c.arc(r * (0.48 + i * 0.06), r * (i % 2 ? 0.11 : -0.03), r * 0.045, 0, 7); c.fill(); }
  c.restore();
}
/** Sea and sand in loose brush strokes, palms, and hibiscus at their feet. */
function hawaii(c: Brush, back: boolean): void {
  rect(c, '#8cd5d0', -1, 0, 1, 2);
  const seed = back ? 400 : 0;
  for (let i = 0; i < 330; i++) {
    const y = 0.64 + (i % 50) * 0.0145;
    const x = -0.52 + rand(i + seed) * 1.04;
    const band = floorMod(y + 0.03 * sin(x * 13 + seed) + 0.018 * sin(x * 29 + 2), 0.19) / 0.19;
    if (band > 0.74) continue;
    const l = (0.05 + rand(i * 3 + seed) * 0.15) * (band > 0.1 && band < 0.6 ? 1.25 : 0.7);
    const h = 0.008 + rand(i * 7) * 0.007;
    blob(c, ['#2e9cc4', '#46abcb', '#86cbd0', '#2a86b6', '#5fb8cf', '#349fc4'][(i * 5) % 6], [[x - l, y], [x - l * 0.7, y + h * 0.5], [x - l * 0.4, y + h], [x, y + h * 0.7], [x + l * 0.6, y + h * 1.1], [x + l, y + h * 0.1], [x + l * 0.5, y - h], [x - l * 0.2, y - h * 0.6], [x - l * 0.6, y - h]]);
  }
  for (let row = 3; row >= 0; row--) for (let col = -3; col < 3; col++) {
    const x = (col + 0.5 + (row % 2) * 0.5) * 0.215 + (back ? 0.04 : -0.02);
    const y = 0.655 + row * 0.178 + (((col + 6) * 5 + row * 3) % 3 - 1) * 0.036;
    const s = (row + col) & 1 ? 1 : -1;
    palmTree(c, x - s * 0.02, y, 0.21 + 0.03 * rand(row * 5 + col + 9), s * 0.35);
    palmTree(c, x + s * 0.062, y - 0.012, 0.145, s * 0.7);
    for (const [a, l] of [[2.7, 0.06], [3.5, 0.054], [0.45, 0.06], [-0.35, 0.054], [1.6, 0.05]]) twig(c, x, y, l, a, '#57823b', '#28502c', 3);
    hibiscus(c, x - 0.019, y + 0.002, 0.036, ['#dd4a5c', '#a3243c'], row + col);
    hibiscus(c, x + 0.024, y - 0.003, 0.033, ['#efb145', '#d9702c'], row * 2 - col);
  }
}
const floorMod = (a: number, b: number) => a - Math.floor(a / b) * b;
/** Loose watercolour flowers and leaves on cream linen. */
function garden(c: Brush, back: boolean): void {
  rect(c, '#ffe0c9', -1, 0, 1, 2);
  const COLORS = [['#d95580', '#b02f5c', '#f3c64a'], ['#e6b63e', '#cf9029', '#8a4d22'], ['#e8857a', '#cf5f58', '#f4d070'], ['#a583bd', '#7f5ca2', '#f0c850'], ['#9a70b8', '#6d4a9a', '#f0c850'], ['#4a7cc6', '#345ca6', '#f3d064'], ['#cf4a5c', '#a62c42', '#f0bc48']];
  const step = 0.113;
  for (const pass of [0, 1, 2]) for (let j = 0; j < 12; j++) for (let i = -6; i < 6; i++) {
    const k = (j * 31 + i * 17 + (back ? 500 : 9)) & 1023;
    const x = (i + 0.5 + (j % 2) * 0.5) * step + (rand(k) - 0.5) * 0.034;
    const y = 0.3 + j * step * 0.82 + (rand(k + 40) - 0.5) * 0.03;
    const turn = rand(k + 80) * 6.3;
    if (pass === 0) for (const t of [0, 2.2, 4]) twig(c, x + cos(turn + t) * 0.034, y + sin(turn + t) * 0.034, 0.052, turn + t, ['#5f9a68', '#7fae6c', '#4f8a72'][k % 3], '#35735a', 2);
    if (pass === 1 && k % 3) blossom(c, x + step / 2, y + step * 0.34, 0.015, k % 5 ? COLORS[(k * 7 + 2) % 7] : ['#6d95cb', '#4a70b0', '#f3d064'], turn, 5, 0.5);
    if (pass === 2) {
      const [r, n, fat] = [0.038 + rand(k + 3) ** 2 * 0.041, rand(k) < 0.3 ? 6 : 5, rand(k) < 0.35 ? 0.34 : 0.48];
      const color = COLORS[Math.floor(rand(k + 11) * 7)];
      blossom(c, x, y, r, color, turn, n, fat);
      // A second wash, and veins, as if the paint had run.
      c.save();
      c.translate(x, y);
      c.globalAlpha = 0.55;
      for (let q = 0; q < n; q++) { petal(c, turn + 0.12 + (q * PI * 2) / n, r * 0.8, r * fat * 0.45, color[0], '#fff6e8'); petal(c, turn - 0.1 + (q * PI * 2) / n, r * 0.62, r * 0.07, color[1], color[1]); }
      c.restore();
    }
  }
}

// --- The people ----------------------------------------------------------------------------------------------

/** Turns the feet out a little, then makes the other one. */
const feet = (a: Shape, x: number, turn = 0.14, k = 1): Shape => mirror(put(a, [x, 0, 0], [0, turn, 0], k));

const dad = (): Outfit => {
  const f: Frame = {
    hip: [0.113, 0.62, 0], knee: [0.119, 0.37, 0.012], ankle: [0.124, 0.1, 0], shoulder: [0.215, 1.135, 0], elbow: [0.306, 0.89, 0],
    hand: [0.348, 0.62, 0.012], waist: 0.71, neck: 1.28,
  };
  const pink = '#e49fa0';
  const skull = melt(0.05, egg([0, 1.478, 0.004], [0.15, 0.178, 0.152]), egg([0, 1.41, 0.012], [0.139, 0.114, 0.142]));
  const trunk = loft([[0.66, 0.243, 0.177], [0.8, 0.234, 0.173, 0, 0.006], [0.95, 0.22, 0.163, 0, 0.004], [1.07, 0.218, 0.15], [1.15, 0.212, 0.134], [1.215, 0.178, 0.114], [1.255, 0.11, 0.095], [1.3, 0.08, 0.085]], 2.35, 0.02);
  // Sleeves hang out from the shoulder and end square across.
  const [s, e]: [V, V] = [[0.196, 1.138, 0], [0.279, 0.982, 0]];
  const l = hypot(e[0] - s[0], e[1] - s[1]);
  const way = [(e[0] - s[0]) / l, (e[1] - s[1]) / l];
  const tube = limb(s, [s[0] + way[0] * 0.4, s[1] + way[1] * 0.4, 0], 0.079, 0.076);
  const past = (x: number, y: number) => (x - e[0]) * way[0] + (y - e[1]) * way[1];
  const sleeve = mirror((x, y, z) => max(round(tube(x, y, z), past(x, y), 0.007), -round(tube(x, y, z) + 0.0155, -0.03 - past(x, y), 0.004)));
  const cloth = folds(melt(0.055, trunk, sleeve), 0.0045, 0.72, 1.1);
  const hem = 0.712;
  const v: Shape = (x, y, z) => max((abs(x) - (y - 1.142) * 0.42) * 0.9, 0.02 - z);
  const shirt = cut(cut(cut(above(cloth, hem), (x, y, z) => max(cloth(x, y, z) + 0.016, y - hem - 0.03)), v), egg([0, 1.305, 0.025], [0.092, 0.088, 0.115]));
  const flaps = mirror(patch(cloth, [[0.05, 1.262], [0.078, 1.278], [0.1, 1.27], [0.146, 1.218], [0.12, 1.186], [0.094, 1.202], [0.08, 1.172], [0.006, 1.108], [0.0, 1.126], [0.03, 1.19]], 0.019, 0.0078));
  const collar = both(sheet([[0.088, 1.262], [0.1, 1.274], [0.118, 1.258], [0.142, 1.218]], 0.0075, 0.9), (_x, _y, z) => z - 0.04);
  const hems = join(piping(cloth, (_x, y) => y - hem - 0.004, 0.0088), mirror(piping(tube, (x, y) => past(x, y) + 0.004, 0.0085, 0.004)));
  const wrap = unroll(0.64, s, e, 1.14);
  const seat = loft([[0.565, 0.14, 0.12], [0.6, 0.19, 0.148], [0.645, 0.226, 0.16], [0.7, 0.218, 0.15], [0.745, 0.19, 0.126]], 2.4);
  const leg = loft([[0.35, 0.108, 0.124, 0.125, 0.004], [0.404, 0.109, 0.124, 0.125, 0.004], [0.5, 0.113, 0.13, 0.123, 0.004], [0.62, 0.118, 0.14, 0.117], [0.7, 0.108, 0.14, 0.112]], 2.3, 0.008);
  const shorts = folds(melt(0.03, seat, above(mirror(leg), 0.406)), 0.0026, 0.42, 0.7);
  const foot = melt(0.05, egg([0, 0.072, 0.072], [0.068, 0.05, 0.105]), limb([0, 0.075, -0.022], [0, 0.11, -0.022], 0.062));
  const print = (y0: number, y1: number, grown: number): Shape => loft([[y0, 0.088 + grown, 0.152 + grown, 0, 0.045], [y1, 0.088 + grown, 0.152 + grown, 0, 0.045]], 2.5, 0.008);
  const sock = melt(0.02, foot, limb([0, 0.1, -0.012], [-0.005, 0.216, -0.002], 0.064, 0.0645));
  // Side pockets swell out of the trouser leg itself, a flap over a box.
  const pockets = (a: Shape): Shape => grow(a, (x, y, z) => {
    const side = abs(atan2(abs(x) - 0.12, z) - 1.12);
    const swell = (half: number, mid: number, high: number, by: number) => by * smooth(0.002, -0.008, max((side - half) * 0.125, abs(y - mid) - high));
    return abs(x) < 0.125 ? 0 : swell(0.44, 0.535, 0.083, 0.019) + swell(0.5, 0.605, 0.031, 0.009);
  });
  const strap = (from: V, turn: number, wide: number): Shape => both(grow(foot, (_x, y) => 0.0075 + 0.013 * smooth(0.075, 0.03, y)), put(brick([0, 0, 0], [0.2, 0.2, wide], 0.004), from, [turn, 0, 0]));
  const cam = front(cloth, 0, 0.955, 0.036);
  const hair = cut(both(grow(skull, 0.007), (x, y, z) => 1.418 + x * x * 1.6 + 0.07 * smooth(-0.02, 0.06, z) - y), (_x, _y, z) => 0.084 - z);
  return {
    frame: f, rough: 0.72, loose: 0.06, eyes: { x: 0.055, y: 1.486, z: 0.147, w: 0.0205, h: 0.0345, glow: false },
    parts: [
      { color: pink, stuff: 'skin', on: 'head', shape: melt(0.018, skull, mirror(cut(egg([0.163, 1.462, -0.012], [0.033, 0.045, 0.026]), egg([0.186, 1.463, 0.012], [0.012, 0.024, 0.014])))), fine: 0.85 },
      { color: pink, stuff: 'skin', on: 'arms', fine: 0.7, shape: melt(0.03, limb([0, 1.14, 0], [0, 1.36, 0.004], 0.076, 0.074), both(grow(trunk, -0.02), (_x, y) => 1.02 - y), mirror(melt(0.02, chain([[[0.21, 1.13, 0], 0.056], [[0.279, 0.97, 0], 0.06], [[0.312, 0.86, 0.002], 0.057], [[0.342, 0.74, 0.006], 0.05], [[0.362, 0.665, 0.008], 0.045]]), hand([0.364, 0.662, 0.008], 1.0)))) },
      { color: pink, stuff: 'skin', on: 'legs', shape: mirror(chain([[[0.115, 0.6, 0], 0.085], [[0.119, 0.37, 0.004], 0.071], [[0.123, 0.2, 0], 0.058], [[0.123, 0.12, 0], 0.05]])) },
      { color: '#ffffff', painted: true, wrap, fine: 0.62, shape: melt(0.006, shirt, hems) },
      { color: '#ffffff', painted: true, wrap, on: 'chest', fine: 0.5, shape: join(flaps, collar) },
      { color: '#46505a', on: 'chest', fine: 0.4, shape: join(...[1.098, 0.79].map((y) => put(drum([0, 0, 0], 0.004, 0.0095, 0.0095, 1, 0.003), front(cloth, 0.004, y, 0.003), [PI / 2, 0, 0]))) },
      { color: '#a08a66', on: 'legs', fine: 0.62, shape: pockets(melt(0.007, shorts, mirror(piping(leg, (_x, y) => y - 0.41, 0.0095, 0.003)))) },
      { color: '#e9e7e2', on: 'legs', fine: 0.7, shape: feet(melt(0.012, sock, put(ring([0, 0, 0], 0.0605, 0.007), [-0.005, 0.226, -0.002])), 0.13, 0.2) },
      { color: '#9a876a', stuff: 'leather', on: 'legs', fine: 0.5, shape: feet(join(print(0.016, 0.046, 0.0), strap([0, 0.1, 0.125], 0.35, 0.021), strap([0, 0.1, 0.062], 0.2, 0.02), both(grow(sock, 0.0075), put(brick([0, 0, 0], [0.2, 0.0185, 0.2], 0.004), [0, 0.122, 0], [-0.42, 0, 0]))), 0.13, 0.2) },
      { color: '#6d5f4c', stuff: 'metal', on: 'legs', fine: 0.4, shape: feet(join(put(brick([0, 0, 0], [0.006, 0.013, 0.018], 0.004), [0.078, 0.076, 0.116], [0, 0, 0.3]), put(brick([0, 0, 0], [0.006, 0.013, 0.018], 0.004), [0.078, 0.08, 0.056], [0, 0, 0.3])), 0.13, 0.2) },
      { color: '#2b2a2a', stuff: 'leather', on: 'legs', fine: 0.7, shape: feet(print(0.0, 0.02, 0.002), 0.13, 0.2) },
      { color: '#333336', stuff: 'gloss', on: 'chest', fine: 0.5, shape: put(melt(0.01, brick([0, 0, 0], [0.099, 0.055, 0.032], 0.018), brick([-0.074, -0.004, 0.016], [0.026, 0.05, 0.034], 0.018), brick([0.012, 0.055, 0], [0.036, 0.026, 0.028], 0.012), put(drum([0, 0, 0], 0.042, 0.055, 0.05, 1, 0.008), [0.026, -0.002, 0.052], [PI / 2, 0, 0]), put(drum([0, 0, 0], 0.01, 0.014, 0.014, 1, 0.004), [-0.07, 0.056, 0.006])), cam) },
      { color: '#59595d', stuff: 'metal', on: 'chest', fine: 0.4, shape: put(join(put(ring([0, 0, 0], 0.044, 0.006), [0.026, -0.002, 0.095], [PI / 2, 0, 0]), put(ring([0, 0, 0], 0.053, 0.0045), [0.026, -0.002, 0.066], [PI / 2, 0, 0])), cam) },
      { color: '#15161c', stuff: 'gloss', on: 'chest', fine: 0.45, shape: put(egg([0.026, -0.002, 0.084], [0.0375, 0.0375, 0.011]), cam) },
      { color: '#8d9db4', stuff: 'gloss', on: 'chest', fine: 0.35, shape: put(egg([0.013, 0.014, 0.096], [0.01, 0.007, 0.004]), cam) },
      { color: '#48484c', stuff: 'leather', on: 'chest', fine: 0.5, shape: mirror(join(patch(cloth, [[0.098, 1.25], [0.134, 1.25], [0.135, 1.17], [0.124, 1.115], [0.108, 1.115], [0.102, 1.17]], 0.0085, 0.0055), chain([[front(cloth, 0.116, 1.125, 0.011), 0.0075], [front(cloth, 0.106, 1.055, 0.011), 0.007], [front(cloth, 0.094, 1.0, 0.03), 0.007]]))) },
      { color: '#dad6d1', stuff: 'hair', on: 'head', fine: 0.7, shape: hair },
      { color: '#a8987a', on: 'head', fine: 0.62, shape: sheet([[0, 1.728], [0.056, 1.727], [0.1, 1.718], [0.123, 1.684], [0.138, 1.636], [0.152, 1.594], [0.175, 1.561], [0.197, 1.529], [0.217, 1.495]], 0.0072, 0.98, (a, r) => [0, smooth(0.155, 0.24, r) * (0.085 * max(0, sin(a)) ** 1.5 + 0.004 + 0.007 * cos(a * 3 + 0.6))]) },
      { color: '#8b7b67', on: 'head', fine: 0.6, shape: sheet([[0.1425, 1.639], [0.1515, 1.606]], 0.0098, 0.98) },
    ],
    paint: drawn(0.64, hawaii),
  };
};

const grandma = (): Outfit => {
  const f: Frame = {
    hip: [0.096, 0.47, 0], knee: [0.098, 0.29, 0.01], ankle: [0.102, 0.1, 0], shoulder: [0.158, 0.925, 0], elbow: [0.228, 0.72, 0],
    hand: [0.296, 0.505, 0.015], waist: 0.66, neck: 0.99,
  };
  const tan = '#bf8f73';
  const skull = melt(0.05, egg([0, 1.205, 0], [0.19, 0.205, 0.186]), egg([0, 1.13, 0.012], [0.17, 0.132, 0.17]));
  const trunk = loft([[0.55, 0.17, 0.142], [0.66, 0.165, 0.138], [0.77, 0.16, 0.132], [0.84, 0.154, 0.12], [0.9, 0.136, 0.1], [0.94, 0.1, 0.082], [0.975, 0.064, 0.066]], 2.2, 0.01);
  const cloth = grow(loft([[0.62, 0.168, 0.142], [0.7, 0.162, 0.14], [0.79, 0.158, 0.134], [0.84, 0.157, 0.122], [0.9, 0.139, 0.103], [0.94, 0.103, 0.085], [0.975, 0.067, 0.069]], 2.2, 0.01), 0.008);
  const scoop: Shape = (x, y, z) => {
    // A rounded square neck, lower in front.
    const low = z > 0 ? 0.886 : 0.91;
    const [a, b] = [abs(x) - 0.057, low + 0.032 - y];
    return hypot(max(a, 0), max(b, 0)) + min(max(a, b), 0) - 0.032;
  };
  const arms = mirror(egg([0.226, 0.93, 0], [0.1, 0.155, 0.3]));
  const bodice = folds(cut(cut(cloth, scoop), arms), 0.002, 0.65, 0.85);
  const edge: Shape = (x, y, z) => hypot(max(0, abs(cloth(x, y, z) + 0.002) - 0.001), min(abs(scoop(x, y, z)), abs(arms(x, y, z)))) - 0.0085;
  // Flat straps right over the shoulders.
  const straps = mirror(join(...[0.099, 0.108, 0.117].map((x) => chain([[[x, 0.885, 0.082], 0.0095], [[x, 0.925, 0.055], 0.0095], [[x, 0.943, 0], 0.0095], [[x, 0.925, -0.053], 0.0095], [[x, 0.885, -0.08], 0.0095]]))));
  const pleat = (a: number, _r: number, y: number): [number, number] => [0.019 * smooth(0.64, 0.36, y) * sin(a * 7 + 0.7) + 0.007 * smooth(0.6, 0.34, y) * sin(a * 4), 0];
  const skirt = sheet([[0.172, 0.665], [0.188, 0.61], [0.213, 0.52], [0.241, 0.42], [0.26, 0.348]], 0.0085, 0.9, pleat);
  const rim = sheet([[0.2595, 0.35], [0.261, 0.344]], 0.0115, 0.9, pleat);
  const wrap = unroll(0.3);
  // Curls: big soft lumps all over, none in front of the face.
  const curls: Shape[] = [];
  for (let i = 0; i < 52; i++) {
    const y = 0.97 - (1.72 * (i + 0.5)) / 52;
    const q = sqrt(1 - y * y);
    const a = i * 2.39996 + 0.9;
    const p: V = [cos(a) * q * 0.224, 1.296 + y * 0.2, -0.036 + sin(a) * q * 0.2];
    if (p[2] > 0.045 && p[1] < 1.4) continue;
    if (p[2] > -0.05 && p[1] < 1.2 && p[1] > 1.1 && abs(p[0]) > 0.15) continue;
    if (p[1] < 1.13 && abs(p[0]) > 0.17) continue;
    curls.push(orb(p, 0.075 + rand(i) * 0.012));
  }
  // The fringe, from ear to ear under the visor.
  for (let i = -4; i <= 4; i++) {
    const a = i * 0.325;
    curls.push(orb([sin(a) * 0.194, 1.325 - 0.05 * (1 - cos(a * 1.25)) - (i % 2 ? 0.004 : 0.012), cos(a) * 0.184 - 0.004], 0.047));
  }
  for (const [x, y, z, r] of [[0.2, 1.262, 0.066, 0.031], [0.212, 1.222, 0.044, 0.028], [0.218, 1.098, -0.02, 0.031], [0.192, 1.064, -0.01, 0.031], [0.155, 1.034, -0.014, 0.031], [0.25, 1.16, -0.05, 0.042], [0.222, 1.1, -0.06, 0.042], [0.176, 1.058, -0.07, 0.046], [0.13, 1.05, -0.12, 0.052], [0.045, 1.046, -0.158, 0.054]]) curls.push(mirror(orb([x, y, z], r)));
  const hair = melt(0.008, both(grow(skull, 0.022), (_x, y, z) => max(z + 0.01 - max(0, y - 1.3) * 2, 1.02 - y)), ...curls);
  const brim: Shape = (x, y, z) => {
    const r = hypot(x, z);
    const s = max(0, z / (r || 1));
    const high = 1.374 - 0.13 * pow(1 - s, 1.1) - 0.42 * max(0, r - 0.225);
    return round((abs(y - high) - 0.0115) * 0.8, max(r - 0.228 - 0.118 * pow(s, 0.45), 0.2 - r, -z), 0.014);
  };
  const visor = melt(0.012, brim, both(sheet([[0.231, 1.352], [0.222, 1.412]], 0.0095, 0.97), (_x, y, z) => max(0.1 - z, y - 1.352 - 0.075 * smooth(0.1, 0.19, z))));
  const glasses = (a: Shape): Shape => put(a, [0, 1.418, 0.256], [-0.24, 0, 0], 0.95);
  const lens: V = [0.101, 0, 0];
  const tilt = (a: Shape): Shape => mirror(put(a, lens, [0, 0.2, -0.05]));
  const shoe = above(melt(0.045, egg([0, 0.058, 0.07], [0.086, 0.074, 0.118]), limb([0, 0.07, -0.012], [0, 0.112, -0.012], 0.081, 0.077)), 0.022);
  const print = (y0: number, y1: number, by: number): Shape => loft([[y0, 0.089 + by, 0.15 + by, 0, 0.04], [y1, 0.087 + by, 0.146 + by, 0, 0.04]], 2.3, 0.008);
  const top = (x: number, z: number): V => {
    let y = 0.3;
    for (let i = 0; i < 40; i++) y -= shoe(x, y, z) * 0.8;
    return [x, y + 0.004, z];
  };
  const lace = join(...[0.05, 0.072, 0.094, 0.115].flatMap((z, i) => [chain([[top(-0.036 + i * 0.002, z), 0.006], [top(0, z + 0.004), 0.0065], [top(0.036 - i * 0.002, z + 0.002), 0.006]])]),
    ...[-1, 1].flatMap((s) => [chain([[top(0, 0.044), 0.0065], [[s * 0.026, 0.16, 0.06], 0.006], [[s * 0.044, 0.146, 0.076], 0.0065], [[s * 0.024, 0.144, 0.08], 0.0055], [top(0, 0.05), 0.006]]), chain([[top(0, 0.048), 0.0055], [[s * 0.03, 0.142, 0.088], 0.0055], [[s * 0.05, 0.118, 0.1], 0.0055]])]));
  const belly = join(cloth, skirt);
  const bag = front(belly, 0.045, 0.672, 0.03);
  const hang = (a: Shape): Shape => put(a, bag, [-0.06, 0.24, -0.03]);
  const pouch = melt(0.03, loft([[-0.058, 0.08, 0.034], [-0.042, 0.102, 0.044], [0, 0.114, 0.05], [0.042, 0.116, 0.05], [0.058, 0.11, 0.044]], 2.8, 0.014), egg([0, 0.012, -0.022], [0.136, 0.034, 0.026]));
  const waist = both(grow(loft([[0.65, 0.18, 0.156], [0.69, 0.17, 0.148], [0.73, 0.168, 0.146]], 2.1), 0.014), (x, y) => abs(y - 0.695 - x * x * 0.4 + 0.012) - 0.019);
  return {
    frame: f, rough: 0.72, loose: 0.06, eyes: { x: 0.073, y: 1.176, z: 0.174, w: 0.0245, h: 0.0395, glow: false },
    parts: [
      { color: tan, stuff: 'skin', on: 'head', fine: 0.85, shape: melt(0.03, skull, egg([0, 1.158, 0.176], [0.02, 0.018, 0.014]), mirror(cut(egg([0.211, 1.158, -0.005], [0.034, 0.046, 0.03]), egg([0.234, 1.158, 0.022], [0.013, 0.026, 0.016])))) },
      { color: tan, stuff: 'skin', on: 'arms', fine: 0.7, shape: melt(0.03, limb([0, 0.92, 0], [0, 1.06, 0.004], 0.064), both(grow(trunk, -0.003), (_x, y) => 0.77 - y), mirror(melt(0.02, chain([[[0.142, 0.892, 0], 0.054], [[0.194, 0.79, 0], 0.06], [[0.24, 0.69, 0.002], 0.058], [[0.292, 0.59, 0.006], 0.049], [[0.31, 0.545, 0.008], 0.041]]), hand([0.313, 0.55, 0.008], 0.84)))) },
      { color: tan, stuff: 'skin', on: 'legs', shape: mirror(chain([[[0.092, 0.5, 0], 0.086], [[0.098, 0.3, 0.004], 0.076], [[0.102, 0.12, -0.007], 0.07]])) },
      { color: '#ffffff', painted: true, wrap, on: 'body', fine: 0.55, shape: melt(0.009, bodice, skirt, rim, edge, straps) },
      { color: '#8c7d5b', stuff: 'leather', on: 'body', fine: 0.5, shape: hang(melt(0.008, pouch, put(brick([0, 0, 0], [0.07, 0.034, 0.02], 0.016), [0.012, -0.012, 0.044]))) },
      { color: '#7c6e50', stuff: 'leather', on: 'body', fine: 0.55, shape: join(waist, hang(piping(pouch, (_x, y) => y - 0.036, 0.0048, 0))) },
      { color: '#b9b9ba', stuff: 'metal', on: 'body', fine: 0.35, shape: hang(brick([-0.09, 0.026, 0.048], [0.006, 0.016, 0.006], 0.004)) },
      { color: '#efefee', stuff: 'leather', on: 'legs', fine: 0.6, shape: feet(melt(0.006, shoe, put(ring([0, 0, 0], 0.0715, 0.0145), [0, 0.146, -0.014], [0.2, 0, 0]), put(egg([0, 0, 0], [0.04, 0.018, 0.052]), [0, 0.152, 0.054], [0.5, 0, 0])), 0.107, 0.1) },
      { color: '#dfe0e2', stuff: 'leather', on: 'legs', fine: 0.7, shape: feet(print(0, 0.032, 0.002), 0.107, 0.1) },
      { color: '#ffffff', on: 'legs', fine: 0.4, shape: feet(lace, 0.107, 0.1) },
      { color: '#b3b4b6', stuff: 'hair', on: 'head', fine: 0.8, shape: hair },
      { color: '#f3f3f1', on: 'head', fine: 0.62, shape: visor },
      { color: '#3d3732', stuff: 'gloss', on: 'head', fine: 0.5, shape: glasses(melt(0.006, tilt(cut(plate(0.086, 0.063, 0.013, 0.046), put(plate(0.072, 0.05, 0.05, 0.036), [0.002, -0.002, 0]))), chain([[[-0.024, 0.016, 0.008], 0.0105], [[0, 0.026, 0.012], 0.0095], [[0.024, 0.016, 0.008], 0.0105]]), mirror(chain([[[0.18, 0.034, -0.02], 0.0115], [[0.214, 0.026, -0.07], 0.0105], [[0.225, -0.012, -0.22], 0.0095]])))) },
      { color: '#5a5552', stuff: 'gloss', on: 'head', fine: 0.6, shape: glasses(tilt(put(plate(0.077, 0.056, 0.0075, 0.03), [0.002, -0.002, -0.001]))) },
      { color: '#c6cacc', stuff: 'hair', on: 'head', fine: 0.45, shape: mirror(chain([[front(skull, 0.05, 1.239, 0.002), 0.0105], [front(skull, 0.074, 1.246, 0.002), 0.0115], [front(skull, 0.1, 1.236, 0.002), 0.01]])) },
    ],
    paint: drawn(0.3, garden),
  };
};

/** A short thick arm that swells towards a chubby fist: four fat fingers curled under and a thumb across. Seen from the front, the knuckles look out. */
const punchy = (points: readonly (readonly [V, number])[], k: number): Shape => {
  const [x, y, z] = points[points.length - 1][0];
  const at = (a: number, b: number, c: number): V => [x + a * k, y - b * k, z + c * k];
  // Three creases between the fingers, where they curl under.
  const ball = grow(melt(0.03, egg(at(0.002, 0.052, 0), [0.066 * k, 0.07 * k, 0.076 * k]), egg(at(0.012, 0.075, 0), [0.056 * k, 0.05 * k, 0.07 * k])), (_x, b, c) => -0.0055 * k * smooth(y - 0.04 * k, y - 0.07 * k, b) * max(...[-0.036, 0, 0.036].map((v) => smooth(0.009 * k, 0, abs(c - z - v * k)))));
  const thumb = chain([[at(0.02, 0.022, 0.052), 0.022 * k], [at(-0.006, 0.048, 0.066), 0.0225 * k], [at(-0.026, 0.066, 0.055), 0.0205 * k]], 4);
  return mirror(melt(0.01, melt(0.035, chain(points), ball), thumb));
};
/** A rolled bed on a bag, with straps, cup and all. `y` is the middle of the bag. */
const rucksack = (y: number, k: number, under: Shape, [bag, dark, bed]: readonly string[], top: number): Part[] => {
  const at = (a: Shape): Shape => put(a, [0, y, -0.235 * k - 0.02], [0, 0, 0], k);
  const sack = loft([[-0.17, 0.14, 0.1], [-0.12, 0.165, 0.125], [0, 0.17, 0.13], [0.1, 0.16, 0.12], [0.16, 0.13, 0.09]], 2.6, 0.03);
  const roll = limb([-0.155, 0.225, -0.03], [0.155, 0.225, -0.03], 0.1);
  const ends = mirror((x: number, yy: number, z: number) => {
    // The bed is rolled up, which shows at its ends as a spiral.
    const [b, c] = [yy - 0.225, z + 0.03];
    const r = hypot(b, c);
    const q = floorMod(r - (atan2(b, c) / (PI * 2)) * 0.036, 0.036) - 0.018;
    return max(roll(x, yy, z) - 0.0, x - 0.205) + 0.009 * smooth(0.18, 0.205, x) * smooth(0.0075, 0.0, abs(q)) * smooth(0.095, 0.08, r);
  });
  const lane = (y0: number, x: number): V => front(under, x, y0, 0.008);
  return [
    { color: bag, stuff: 'leather', on: 'chest', fine: 0.85, shape: at(folds(melt(0.014, sack, brick([0, -0.055, -0.13], [0.105, 0.075, 0.03], 0.024), mirror(brick([0.168, -0.06, 0], [0.034, 0.07, 0.05], 0.028))), 0.004, -0.17, 0.1)) },
    { color: dark, stuff: 'leather', on: 'chest', fine: 0.6, shape: join(at(join(both(grow(sack, 0.012), (_x, b, c) => max(0.06 - b, c - 0.02)), mirror(both(grow(sack, 0.02), (x) => abs(x - 0.07) - 0.014)), mirror(put(ring([0, 0, 0], 0.102, 0.0125), [0.105, 0.225, -0.03], [0, 0, PI / 2])))),
      mirror(chain([[[0.112, top, -0.1], 0.019], [[0.116, top + 0.012, 0.01], 0.019], [lane(top - 0.06, 0.121), 0.02], [lane(top - 0.15, 0.13), 0.02], [lane(top - 0.24, 0.146), 0.018], [[0.172, top - 0.27, -0.06], 0.017]]))) },
    { color: bed, on: 'chest', fine: 0.7, shape: at(ends) },
  ];
};

const camper = (): Outfit => {
  const f: Frame = {
    hip: [0.102, 0.335, 0], knee: [0.138, 0.225, 0.012], ankle: [0.17, 0.1, 0], shoulder: [0.186, 0.665, 0], elbow: [0.272, 0.535, 0.008],
    hand: [0.312, 0.385, 0.045], waist: 0.405, neck: 0.75,
  };
  const tan = '#d8a585';
  const skull = melt(0.06, egg([0, 1.015, 0], [0.25, 0.245, 0.24]), egg([0, 0.93, 0.02], [0.236, 0.182, 0.222]));
  const trunk = loft([[0.36, 0.172, 0.15], [0.46, 0.18, 0.158, 0, 0.004], [0.57, 0.18, 0.15], [0.66, 0.165, 0.128], [0.72, 0.12, 0.1], [0.765, 0.085, 0.085]], 2.2, 0.015);
  const [s, e]: [V, V] = [[0.172, 0.672, 0], [0.246, 0.566, 0.004]];
  const l = hypot(e[0] - s[0], e[1] - s[1]);
  const way = [(e[0] - s[0]) / l, (e[1] - s[1]) / l];
  const past = (x: number, y: number) => (x - e[0]) * way[0] + (y - e[1]) * way[1];
  const tube = limb(s, [s[0] + way[0] * 0.4, s[1] + way[1] * 0.4, 0.008], 0.09, 0.112);
  const sleeve = mirror((x, y, z) => {
    const t = past(x, y);
    const roll = 0.009 * smooth(-0.046, -0.03, t);
    return max(round(tube(x, y, z) - roll, t, 0.012), -round(tube(x, y, z) + 0.013, -0.03 - t, 0.004));
  });
  const cloth = folds(melt(0.04, trunk, sleeve), 0.0042, 0.42, 0.6);
  const shirt = cut(above(cloth, 0.4), egg([0, 0.79, 0.03], [0.09, 0.08, 0.12]));
  const wrap = unroll(0.35, s, e);
  const seat = loft([[0.3, 0.15, 0.13], [0.35, 0.182, 0.156], [0.4, 0.18, 0.158], [0.43, 0.162, 0.142]], 2.2);
  const leg = loft([[0.17, 0.106, 0.122, 0.142, 0.004], [0.215, 0.108, 0.124, 0.138, 0.004], [0.245, 0.112, 0.128, 0.131, 0.004], [0.32, 0.114, 0.14, 0.108], [0.4, 0.092, 0.13, 0.09]], 2.2, 0.012);
  const fray = (x: number, z: number) => { const a = atan2(z, x - 0.138); return 0.232 + 0.007 * sin(a * 6 + 1) + 0.004 * sin(a * 13 + 0.4); };
  const shorts = folds(melt(0.03, seat, mirror((x, y, z) => max(leg(x, y, z), (fray(x, z) - y) * 0.8))), 0.004, 0.22, 0.4);
  const boot = above(melt(0.05, egg([0, 0.062, 0.058], [0.098, 0.084, 0.128]), limb([0, 0.07, -0.018], [0, 0.082, -0.016], 0.09, 0.084)), 0.02);
  const print = (y0: number, y1: number, by: number): Shape => loft([[y0, 0.1 + by, 0.152 + by, 0, 0.034], [y1, 0.097 + by, 0.147 + by, 0, 0.034]], 2.3, 0.008);
  // The cap sits tipped back, its panel and badge painted on.
  const TILT = -0.16;
  const cap = (a: Shape): Shape => put(a, [0, 1.112, -0.028], [TILT, 0, 0]);
  const dome = melt(0.02, egg([0, 0, 0], [0.284, 0.274, 0.28]), egg([0, 0.0, 0.05], [0.262, 0.262, 0.245]));
  const shell = cut(above(dome, 0.004), below(grow(dome, -0.018), 0.02));
  const peak: Shape = (x, y, z) => {
    const r = hypot(x * 1.04, z - 0.06);
    const s = max(0, (z - 0.06) / (r || 1));
    const high = 0.012 - x * x * 1.05 + 0.02 * smooth(0.2, 0.42, z);
    return round((abs(y - high) - 0.011) * 0.86, max(r - 0.2 - 0.215 * pow(s, 0.6), 0.23 - hypot(x, z), 0.05 - z), 0.012);
  };
  const [co, si] = [cos(TILT), sin(TILT)];
  const badge = (x: number, y: number, z: number, back: boolean): [number, number] => {
    // Straight onto the cap's own front, well above the shirt's part of the painting.
    const [b, c] = [y - 1.112, z + 0.028];
    const [yy, zz] = [b * co + c * si, c * co - b * si];
    const a = atan2(x, back ? -zz : zz);
    return [max(-0.42, min(0.42, a * 0.268)) * ZOOM, (0.5 + yy * 1.05) * ZOOM];
  };
  const curls: Shape[] = [];
  for (let i = 0; i < 34; i++) {
    const y = 0.3 - (1.12 * (i + 0.5)) / 34;
    const q = sqrt(1 - y * y);
    const a = i * 2.39996 + 0.5;
    const p: V = [cos(a) * q * 0.238, 1.01 + y * 0.225, -0.04 + sin(a) * q * 0.215];
    if (p[2] > 0.0 || p[1] < 0.8 || (p[2] > -0.05 && p[1] < 0.96)) continue;
    curls.push(orb(p, 0.076 + rand(i) * 0.018));
  }
  const fringe = melt(0.008, ...([[-0.205, 1.105, 0.115, 0.058], [-0.15, 1.135, 0.165, 0.056], [-0.075, 1.16, 0.205, 0.05], [0.005, 1.14, 0.212, 0.06], [0.085, 1.128, 0.196, 0.066], [0.155, 1.14, 0.16, 0.05], [0.205, 1.098, 0.115, 0.055]] as const).map(([x, y, z, r]) => orb([x, y, z], r)),
    mirror(join(orb([0.238, 1.078, 0.07], 0.05), orb([0.252, 1.018, 0.044], 0.036), orb([0.236, 1.112, 0.03], 0.044))));
  const hair = melt(0.012, both(grow(skull, 0.018), (_x, y, z) => max(z + 0.0 - max(0, y - 1.12) * 3, 1.0 - y)), ...curls, mirror(join(...([[0.232, 1.1, 0.004, 0.05], [0.248, 1.03, -0.05, 0.046], [0.246, 0.955, -0.062, 0.048], [0.22, 0.885, -0.066, 0.048]] as const).map(([x, y, z, r]) => orb([x, y, z], r)))));
  const chest = above(cloth, 0.4);
  const knot = grow(patch(chest, [[-0.118, 0.752], [0.118, 0.752], [0.085, 0.68], [0.03, 0.594], [0.012, 0.59], [-0.085, 0.68]], 0.016, 0.011), (x, y) => 0.0032 * sin(atan2(x - 0.01, 0.86 - y) * 9 + 0.8) * smooth(0.75, 0.68, y));
  const neck = put(ring([0, 0, 0], 0.103, 0.03, 0.95), [0, 0.742, 0.006], [0.12, 0, 0]);
  const waist = (y: number, by: number, h: number): Shape => { const a = melt(0.03, trunk, seat); return (x, yy, z) => round(a(x, yy, z) - by, abs(yy - y) - h, 0.005); };
  const buckle = front(trunk, 0, 0.412, 0.023);
  return {
    frame: f, rough: 0.74, loose: 0.06, build: { tall: 1.16, slim: 1.2, head: 1.15 }, eyes: { x: 0.098, y: 0.985, z: 0.226, w: 0.039, h: 0.059, glow: false },
    parts: [
      { color: tan, stuff: 'skin', on: 'head', fine: 0.9, shape: melt(0.03, skull, egg([0, 0.95, 0.232], [0.024, 0.02, 0.014]), mirror(cut(egg([0.262, 0.95, -0.012], [0.036, 0.05, 0.032]), egg([0.287, 0.952, 0.014], [0.013, 0.028, 0.017])))) },
      { color: tan, stuff: 'skin', on: 'arms', fine: 0.72, shape: melt(0.03, limb([0, 0.68, 0], [0, 0.82, 0], 0.085), punchy([[[0.17, 0.665, 0], 0.062], [[0.236, 0.575, 0.004], 0.075], [[0.285, 0.505, 0.01], 0.077], [[0.306, 0.45, 0.022], 0.07], [[0.316, 0.42, 0.03], 0.064]], 1.32)) },
      { color: tan, stuff: 'skin', on: 'legs', shape: mirror(chain([[[0.1, 0.35, 0], 0.095], [[0.142, 0.22, 0.0], 0.082], [[0.168, 0.15, -0.012], 0.071], [[0.172, 0.1, -0.014], 0.064]])) },
      { color: '#ffffff', painted: true, wrap, fine: 0.75, shape: shirt },
      { color: '#dccaa9', on: 'chest', fine: 0.5, shape: join(mirror(patch(cloth, [[0.02, 0.755], [0.088, 0.765], [0.125, 0.715], [0.088, 0.67]], 0.009, 0.006)), patch(cloth, [[-0.017, 0.7], [0.017, 0.7], [0.017, 0.42], [-0.017, 0.42]], 0.0015, 0.0065)) },
      { color: '#7d6a50', on: 'body', fine: 0.4, shape: join(...[0.545, 0.475].map((y) => egg(front(cloth, 0, y, 0.006), [0.0105, 0.0105, 0.006]))) },
      { color: '#ac2d30', on: 'chest', fine: 0.7, shape: melt(0.018, neck, knot, egg(front(cloth, 0, 0.71, 0.024), [0.034, 0.03, 0.02])) },
      { color: '#566131', on: 'legs', fine: 0.65, shape: shorts },
      { color: '#b98f62', on: 'legs', fine: 0.6, shape: join(patch(shorts, [[-0.174, 0.318], [-0.158, 0.334], [-0.134, 0.331], [-0.108, 0.339], [-0.09, 0.327], [-0.096, 0.311], [-0.089, 0.297], [-0.112, 0.289], [-0.136, 0.293], [-0.16, 0.285], [-0.167, 0.3]], 0.002, 0.0055), patch(shorts, [[0.098, 0.292], [0.108, 0.307], [0.127, 0.304], [0.143, 0.313], [0.163, 0.303], [0.158, 0.287], [0.168, 0.27], [0.15, 0.261], [0.128, 0.266], [0.107, 0.258], [0.103, 0.275]], 0.002, 0.0055)) },
      { color: '#6a3f27', stuff: 'leather', on: 'body', fine: 0.6, shape: waist(0.412, 0.016, 0.021) },
      { color: '#c79a4a', stuff: 'metal', on: 'body', fine: 0.4, shape: put(join(cut(brick([0, 0, 0], [0.034, 0.028, 0.008], 0.008), brick([0, 0, 0], [0.021, 0.016, 0.03], 0.004)), brick([0.008, 0, 0.003], [0.018, 0.0035, 0.005], 0.003)), buckle) },
      { color: '#5e382a', stuff: 'leather', on: 'legs', fine: 0.75, shape: feet(melt(0.01, boot, put(ring([0, 0, 0], 0.08, 0.0165), [0, 0.112, -0.016]), both(grow(boot, 0.007), (_x, y, z) => max(0.115 - z, y - 0.1))), 0.172, 0.26, 0.92) },
      { color: '#3a241d', stuff: 'leather', on: 'legs', fine: 0.75, shape: feet(print(0, 0.034, 0.004), 0.172, 0.26, 0.92) },
      { color: '#c9a274', on: 'legs', fine: 0.45, shape: feet(join(...[0, 1, 2].map((i) => limb([-0.034, 0.133 - i * 0.012, 0.07 + i * 0.024], [0.034, 0.133 - i * 0.012, 0.07 + i * 0.024], 0.0075))), 0.172, 0.26, 0.92) },
      { color: '#46291f', stuff: 'hair', on: 'head', fine: 0.8, shape: hair },
      { color: '#46291f', stuff: 'hair', on: 'head', fine: 0.7, shape: fringe },
      { color: '#ffffff', painted: true, wrap: badge, on: 'head', fine: 0.62, shape: cap(shell) },
      { color: '#a02c3a', on: 'head', fine: 0.62, shape: cap(join(peak, orb([0, 0.278, 0], 0.022))) },
      ...rucksack(0.555, 1.28, cloth, ['#8f5d51', '#66413a', '#7f5249'], 0.735),
      // The cup leans on the side pocket of the bag, held by a loop of leather.
      { color: '#8e929b', stuff: 'metal', on: 'chest', fine: 0.5, shape: melt(0.006, cut(drum([-0.302, 0.45, -0.32], 0.062, 0.055, 0.06, 1, 0.012), drum([-0.302, 0.495, -0.32], 0.062, 0.046, 0.051, 1, 0.01)), put(ring([0, 0, 0], 0.034, 0.01), [-0.367, 0.455, -0.32], [PI / 2, 0, 0])) },
      { color: '#472a24', stuff: 'leather', on: 'chest', fine: 0.5, shape: both(drum([-0.302, 0.45, -0.32], 0.014, 0.064, 0.064, 1, 0.005), (x, _y, z) => 0.05 - hypot(x + 0.302, z + 0.32)) },
    ],
    paint: drawn(0.35, (c, back) => {
      // Shirt below, then the cap, then the shorts off to the side.
      rect(c, '#e6d9c0', -1, 0, 1, 0.82);
      const dirt = (x: number, y: number, r: number, k: number) => blob(c, 'rgba(128,82,54,0.5)', Array.from({ length: 9 }, (_, i) => [x + cos(i * 0.698) * r * (0.6 + rand(i + k) * 0.7), y + sin(i * 0.698) * r * (0.5 + rand(i + k + 9) * 0.6)] as const));
      for (const [x, y, r, k] of [[-0.12, 0.6, 0.02, 1], [-0.3, 0.61, 0.028, 2], [0.1, 0.47, 0.022, 3], [0.29, 0.58, 0.02, 4], [-0.09, 0.45, 0.016, 5], [0.07, 0.56, 0.012, 6], [-0.27, 0.56, 0.012, 7]]) dirt(back ? -x : x, y, r, k + (back ? 20 : 0));
      rect(c, '#a02c3a', -1, 0.8, 1, 2);
      if (!back) {
        c.fillStyle = '#e7d9c0';
        c.beginPath();
        c.moveTo(-0.175, 0.82); c.lineTo(0.175, 0.82); c.quadraticCurveTo(0.15, 1.0, 0.098, 1.128); c.quadraticCurveTo(0, 1.156, -0.098, 1.128); c.quadraticCurveTo(-0.15, 1.0, -0.175, 0.82);
        c.fill();
        c.lineJoin = 'round';
        c.fillStyle = c.strokeStyle = '#27324c';
        c.lineWidth = 0.018;
        c.beginPath();
        c.moveTo(-0.082, 0.925); c.quadraticCurveTo(-0.055, 1.035, 0, 1.045); c.quadraticCurveTo(0.055, 1.035, 0.082, 0.925); c.closePath();
        c.fill();
        c.stroke();
        blob(c, '#4d6c94', [[-0.06, 0.93], [-0.045, 0.99], [0, 1.03], [0.045, 0.99], [0.06, 0.93], [0, 0.925]]);
        c.fillStyle = '#e9dcc6';
        c.beginPath();
        c.moveTo(-0.055, 0.928); c.lineTo(-0.012, 1.004); c.lineTo(0.004, 0.984); c.lineTo(0.02, 0.994); c.lineTo(0.057, 0.928); c.fill();
        c.fillStyle = '#8f5f45';
        c.beginPath();
        c.moveTo(-0.055, 0.928); c.lineTo(-0.028, 0.976); c.lineTo(-0.012, 0.952); c.lineTo(0.004, 0.968); c.lineTo(0.022, 0.948); c.lineTo(0.038, 0.962); c.lineTo(0.057, 0.928); c.fill();
        dirt(-0.12, 1.02, 0.014, 11);
        dirt(0.115, 0.97, 0.01, 12);
      }
    }),
  };
};

const fisher = (): Outfit => {
  const f: Frame = {
    hip: [0.114, 0.33, 0], knee: [0.148, 0.215, 0.012], ankle: [0.176, 0.1, 0], shoulder: [0.222, 0.775, 0], elbow: [0.332, 0.625, 0.008],
    hand: [0.393, 0.455, 0.045], waist: 0.45, neck: 0.875,
  };
  const tan = '#a9724f';
  const skull = melt(0.06, egg([0, 1.125, 0], [0.25, 0.24, 0.238]), egg([0, 1.04, 0.02], [0.24, 0.178, 0.222]));
  const trunk = loft([[0.36, 0.2, 0.175], [0.5, 0.206, 0.186, 0, 0.008], [0.64, 0.202, 0.17, 0, 0.004], [0.76, 0.18, 0.14], [0.83, 0.13, 0.11], [0.88, 0.09, 0.09]], 2.2, 0.015);
  const [s, e]: [V, V] = [[0.205, 0.775, 0], [0.33, 0.572, 0.012]];
  const l = hypot(e[0] - s[0], e[1] - s[1]);
  const way = [(e[0] - s[0]) / l, (e[1] - s[1]) / l];
  const past = (x: number, y: number) => (x - e[0]) * way[0] + (y - e[1]) * way[1];
  const tube = limb(s, [s[0] + way[0] * 0.4, s[1] + way[1] * 0.4, 0.02], 0.108, 0.12);
  const sleeve = mirror((x, y, z) => {
    const t = past(x, y);
    const cuff = 0.014 * smooth(-0.064, -0.046, t);
    return max(round(tube(x, y, z) - cuff, t, 0.016), -round(tube(x, y, z) + 0.014, -0.045 - t, 0.004));
  });
  const body = loft([[0.2, 0.262, 0.228, 0, 0.004], [0.262, 0.262, 0.228, 0, 0.004], [0.36, 0.26, 0.226, 0, 0.004], [0.5, 0.255, 0.216, 0, 0.004], [0.64, 0.238, 0.194], [0.76, 0.212, 0.158], [0.83, 0.165, 0.128], [0.885, 0.12, 0.11]], 2.3, 0.014);
  const cloth = folds(melt(0.028, body, sleeve), 0.0042, 0.3, 0.65);
  // Open down the front, wider at the bottom and at the chest, and hollow under the hem.
  const gap = (y: number) => 0.058 + 0.028 * smooth(0.55, 0.27, y) + 0.034 * smooth(0.66, 0.84, y);
  const open: Shape = (x, y, z) => max((abs(x) - gap(y)) * 0.94, 0.05 - z);
  const coat = cut(cut(above(cloth, 0.265), (x, y, z) => max(cloth(x, y, z) + 0.026, max(0.235 - y, y - 0.62))), open);
  const lining = (x: number, y: number, z: number) => abs(cloth(x, y, z) + 0.004);
  const edge: Shape = (x, y, z) => (z < 0.05 ? 0.05 : round(hypot(lining(x, y, z), abs(x) - gap(y) - 0.004) - 0.0165, max(0.262 - y, y - 0.84), 0.01));
  const seat = loft([[0.3, 0.16, 0.14], [0.36, 0.2, 0.17], [0.46, 0.202, 0.178]], 2.2);
  const leg = loft([[0.09, 0.121, 0.13, 0.174, -0.004], [0.2, 0.116, 0.128, 0.155], [0.3, 0.116, 0.138, 0.12], [0.4, 0.1, 0.135, 0.1]], 2.2, 0.012);
  const pants = grow(melt(0.03, seat, mirror(leg)), (x, y, z) => 0.0035 * smooth(0.3, 0.17, y) * sin(y * 58 + sin(atan2(z, abs(x) - 0.14) * 2) * 1.2));
  const boot = above(melt(0.05, egg([0, 0.064, 0.066], [0.104, 0.088, 0.134]), limb([0, 0.08, -0.018], [0, 0.13, -0.018], 0.096, 0.092)), 0.02);
  const print = (y0: number, y1: number, by: number): Shape => loft([[y0, 0.106 + by, 0.16 + by, 0, 0.038], [y1, 0.103 + by, 0.155 + by, 0, 0.038]], 2.3, 0.008);
  const button = (x: number, y: number): Shape => {
    const [a, b, c] = front(cloth, x, y, 0.006);
    return put(cut(drum([0, 0, 0], 0.007, 0.019, 0.019, 1, 0.005), mirror(drum([0.0065, 0.008, 0], 0.005, 0.0035, 0.0035, 1, 0.001))), [a, b, c], [PI / 2, 0, atan2(-x, 0.3)]);
  };
  // Pockets and their lids swell out of the coat itself.
  const box = outline([[0.112, 0.408], [0.222, 0.408], [0.222, 0.312], [0.112, 0.312]]);
  const lid = outline([[0.108, 0.422], [0.226, 0.422], [0.226, 0.378], [0.108, 0.378]]);
  // The hood lies down round the neck: a fat roll, deep at the back, open in front.
  const hood = melt(0.04, mirror(chain([[[0, 0.868, -0.21], 0.078], [[0.13, 0.868, -0.165], 0.074], [[0.205, 0.862, -0.045], 0.062], [[0.186, 0.838, 0.085], 0.05], [[0.138, 0.796, 0.142], 0.038], [[0.1, 0.752, 0.166], 0.024]], 12)), egg([0, 0.83, -0.2], [0.2, 0.14, 0.1]));
  // Beard: thick on the jaw, up to the ears, with a moustache over a small mouth.
  const jaw: Shape = (x, y, z) => {
    const line = 1.02 - 0.03 * smooth(0.09, 0.15, abs(x)) + 0.09 * smooth(0.19, 0.25, abs(x));
    return round(skull(x, y, z) - 0.017 - 0.012 * smooth(1.05, 0.9, y), max(y - line, -0.045 - z, 0.86 - y), 0.03);
  };
  const chin = melt(0.03, egg([0, 0.93, 0.186], [0.125, 0.066, 0.064]), mirror(egg([0.12, 0.945, 0.142], [0.098, 0.076, 0.08])));
  const lip = front(skull, 0, 1.0, 0.03);
  const beard = melt(0.012, cut(melt(0.02, jaw, chin), egg([0, 1.004, lip[2] + 0.014], [0.04, 0.007, 0.022])), mirror(chain([[front(skull, 0.004, 1.043, 0.012), 0.021], [front(skull, 0.05, 1.041, 0.012), 0.024], [front(skull, 0.1, 1.02, 0.01), 0.017]])));
  const burn = mirror(egg([0.236, 1.16, 0.052], [0.034, 0.062, 0.036]));
  const nape = both(grow(skull, 0.022), (_x, y, z) => max(z + 0.02, 0.95 - y));
  const TILT = -0.24;
  const hat = (a: Shape): Shape => put(a, [0, 1.19, -0.028], [TILT, 0, 0], 1.05);
  const ribs = (n: number, deep: number) => (x: number, _y: number, z: number) => -deep * pow(abs(cos((atan2(z, x) * n) / 2)), 14);
  const knit = (a: Shape, deep = 0.008): Shape => { const cutIn = ribs(22, deep); return (x, y, z) => a(x, y, z) - cutIn(x, y, z); };
  return {
    frame: f, rough: 0.76, loose: 0.06, build: { tall: 1.15, slim: 1.3, head: 1.19 }, eyes: { x: 0.094, y: 1.115, z: 0.226, w: 0.039, h: 0.056, glow: false },
    parts: [
      { color: tan, stuff: 'skin', on: 'head', fine: 0.9, shape: melt(0.02, skull, egg([0, 1.066, 0.24], [0.034, 0.026, 0.026]), mirror(cut(egg([0.264, 1.06, -0.012], [0.038, 0.054, 0.034]), egg([0.29, 1.062, 0.014], [0.014, 0.03, 0.018])))) },
      { color: tan, stuff: 'skin', on: 'arms', fine: 0.75, shape: melt(0.03, limb([0, 0.78, 0], [0, 0.94, 0], 0.09), punchy([[[0.205, 0.77, 0], 0.075], [[0.3, 0.65, 0.008], 0.088], [[0.362, 0.57, 0.016], 0.086], [[0.396, 0.5, 0.03], 0.072]], 1.42)) },
      { color: '#cdbea6', on: 'body', fine: 0.8, shape: folds(above(cut(trunk, egg([0, 0.9, 0.06], [0.06, 0.1, 0.12])), 0.43), 0.003, 0.45, 0.7) },
      { color: '#c0b094', on: 'chest', fine: 0.5, shape: join(mirror(patch(trunk, [[0.03, 0.86], [0.085, 0.86], [0.1, 0.8], [0.062, 0.765]], 0.007, 0.007)), ...[0.73, 0.66, 0.59].map((y) => egg(front(trunk, 0, y, 0.004), [0.011, 0.011, 0.006]))) },
      { color: '#54362a', stuff: 'leather', on: 'chest', fine: 0.45, shape: join(mirror(chain([front(trunk, 0.07, 0.83, 0.008), front(trunk, 0.045, 0.765, 0.008), front(trunk, 0, 0.7, 0.012)].map((p) => [p, 0.006] as const))), egg(front(trunk, 0, 0.685, 0.014), [0.017, 0.023, 0.009])) },
      { color: '#be7c2a', fine: 0.5, shape: grow(melt(0.008, melt(0.018, coat, hood), mirror(edge), cut(piping(cloth, (_x, y) => y - 0.27, 0.0125, 0.008), open)), (x, y, z) => (z < 0.05 ? 0 : 0.0085 * smooth(0.004, -0.018, box(abs(x), y)) + 0.0065 * smooth(0.003, -0.014, lid(abs(x), y)))) },
      // The coat is a thin shell with a slot at the armpit (armpit.ts). This is what one sees through it when the arm goes up: more coat.
      { color: '#be7c2a', on: 'body', fine: 2, shape: both(grow(trunk, 0.011), (x, y, z) => max(0.13 - abs(x), 0.4 - y, y - 0.73, abs(z) - 0.14)) },
      { color: '#be7c2a', on: 'arms', fine: 1.4, shape: mirror((x, y, z) => max(abs(tube(x, y, z) + 0.014) - 0.009, past(x, y) + 0.008, -0.12 - past(x, y))) },
      { color: '#4a3328', stuff: 'gloss', on: 'body', fine: 0.4, shape: join(...[0.685, 0.6, 0.5].map((y) => button(-gap(y) - 0.034, y)), ...[0.6, 0.5].map((y) => patch(cloth, [[gap(y) + 0.022, y - 0.004], [gap(y) + 0.05, y - 0.004], [gap(y) + 0.05, y + 0.004], [gap(y) + 0.022, y + 0.004]], 0.001, 0.0035, 0.001))) },
      { color: '#412c26', on: 'legs', fine: 0.85, shape: pants },
      { color: '#33211c', stuff: 'leather', on: 'body', fine: 0.6, shape: (x: number, y: number, z: number) => round(trunk(x, y, z) - 0.012, abs(y - 0.43) - 0.024, 0.005) },
      { color: '#b8a184', stuff: 'metal', on: 'body', fine: 0.4, shape: put(cut(brick([0, 0, 0], [0.036, 0.03, 0.009], 0.009), brick([0, 0, 0], [0.022, 0.017, 0.03], 0.004)), front(trunk, 0, 0.43, 0.014)) },
      { color: '#66402f', stuff: 'leather', on: 'legs', fine: 0.75, shape: feet(melt(0.01, boot, both(grow(boot, 0.007), (_x, y, z) => max(0.14 - z, y - 0.105))), 0.182, 0.28, 1.04) },
      { color: '#33211b', stuff: 'leather', on: 'legs', fine: 0.75, shape: feet(print(0, 0.036, 0.004), 0.182, 0.28, 1.04) },
      { color: '#45281f', stuff: 'hair', on: 'head', fine: 0.75, shape: melt(0.016, beard, burn, nape) },
      { color: '#232e56', on: 'head', fine: 0.65, shape: hat(knit(both(melt(0.03, egg([0, 0.01, 0], [0.272, 0.228, 0.266]), egg([0, 0.09, 0], [0.23, 0.17, 0.226])), (_x, y) => 0.02 - y))) },
      { color: '#28345f', on: 'head', fine: 0.65, shape: hat(join(knit(melt(0.02, sheet([[0.268, -0.022], [0.279, 0.012], [0.277, 0.056], [0.262, 0.088]], 0.018, 0.97)), 0.0055), orb([0, 0.262, -0.045], 0.07))) },
      ...rucksack(0.63, 1.28, cloth, ['#9c6148', '#734a37', '#96634a'], 0.86).filter((_, i) => i !== 1),
      { color: '#734a37', on: 'chest', fine: 0.6, shape: both(rucksack(0.63, 1.28, cloth, ['', '', ''], 0.86)[1].shape, (_x, _y, z) => z + 0.1) },
    ],
  };
};

export const MORE: (() => Outfit)[] = [dad, grandma, camper, fisher];
