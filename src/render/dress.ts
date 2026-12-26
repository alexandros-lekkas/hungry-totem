/** What an outfit is, and tools for painting cloth, shared by outfits.ts (tourists) and killers.ts. */
import { above, below, cut, egg, melt, type Shape, type V } from './sculpt';
import type { Stuff } from './stuff';

/** Where the joints are when standing still. Everything is mirrored left to right. */
export interface Frame {
  hip: V;
  knee: V;
  ankle: V;
  shoulder: V;
  elbow: V;
  hand: V;
  waist: number;
  neck: number;
}

export interface Part {
  shape: Shape;
  color: string | ((x: number, y: number, z: number) => string);
  /** Takes its colours from the painted front and back. */
  painted?: boolean;
  /** Where on the painting a point lies, in metres. Straight from the front or back otherwise, which smears the sides. */
  wrap?: (x: number, y: number, z: number, back: boolean) => [number, number];
  /** Which bones may move it. Everything near it otherwise. */
  on?: 'head' | 'body' | 'arms' | 'legs' | 'chest';
  /** The surface: 0 for skin, 1 for old cloth and leather, or one of WOOD_X, WOOD_Z, IRON, HAIR. */
  worn?: number;
  /** How it takes light: 'skin', 'cloth', 'leather', 'metal', 'hair', 'gloss' (plastic, glass) or 'plain' (wood). Guessed by stuffOf when left out. */
  stuff?: Stuff;
  /** Hangs on this one bone and never bends. */
  stiff?: number;
  /** Its colour changes softly and gets the points for that. */
  stain?: boolean;
  /** Below 1 for thin or detailed parts. */
  fine?: number;
}

/** One of the game's own things (src/things) on a body, in its real size and dirtier. */
export interface Bolted {
  thing: string;
  /** Where its `middle` comes to lie, how it is turned, and the bone it hangs on. */
  at: V; turn: V; middle: V; bone: number;
  stuff: Stuff;
  /** Half the room it takes, for the shade it throws. */
  half: V;
  seed: number;
}

export type Brush = CanvasRenderingContext2D;
export interface Outfit {
  frame: Frame;
  parts: Part[];
  /** Draws on a front or back view, in metres, with y pointing up. */
  paint?: (c: Brush, back: boolean) => void;
  eyes: { x: number; y: number; z: number; w: number; h: number; glow: boolean };
  /** Held in the right hand, built around the grip, pointing along +z. */
  weapon?: Part[];
  rough: number;
  /** Where a lamp hangs that has a bone of its own (HAIR). */
  hook?: V;
  /** What a thing that bangs on his back (PACK) turns about. */
  strap?: V;
  bolted?: Bolted[];
  /** No more triangles than this in the end. */
  most?: number;
  /** Changes the proportions after sculpting: taller and slimmer bodies, smaller heads. */
  build?: { tall: number; slim: number; head: number };
  /** How far parts that move apart must overlap before the hidden bit is left out, for big bodies that turn a lot. */
  loose?: number;
}

/** Moves a sculpted point to where the finished figure has it. */
export function proportion(o: Outfit, [x, y, z]: V, head: boolean): V {
  const b = o.build;
  if (!b) return [x, y, z];
  const n = o.frame.neck;
  return head ? [x * b.head, (y - n) * b.head + n * b.tall, z * b.head] : [x * b.slim, y * b.tall, z * b.slim];
}

export const sway = (x: number, y: number, z: number) => Math.sin(x * 23 + y * 7) * Math.sin(y * 19 + z * 11) * Math.sin(z * 21 + x * 5);

// --- Drawing cloth ---------------------------------------------------------------------------------

export const rand = (i: number) => {
  const s = Math.sin(i * 127.1 + 11.7) * 43758.5453;
  return s - Math.floor(s);
};
export const rect = (c: Brush, color: string, x0: number, y0: number, x1: number, y1: number) => {
  c.fillStyle = color;
  c.fillRect(x0, y0, x1 - x0, y1 - y0);
};
export function scatter(c: Brush, step: number, x0: number, y0: number, x1: number, y1: number, draw: (i: number) => void, turn = 1.6): void {
  let i = 0;
  for (let y = y0; y < y1; y += step * 0.86) {
    for (let x = x0 + (i % 2) * step * 0.5; x < x1; x += step) {
      i++;
      c.save();
      c.translate(x + (rand(i) - 0.5) * step * 0.4, y + (rand(i + 50) - 0.5) * step * 0.4);
      c.rotate((rand(i + 99) - 0.5) * turn);
      draw(i);
      c.restore();
    }
  }
}
export function flower(c: Brush, r: number, color: string, heart = '#ffd34d'): void {
  c.fillStyle = color;
  for (let i = 0; i < 5; i++) {
    c.beginPath();
    c.ellipse(Math.cos(i * 1.2566) * r * 0.55, Math.sin(i * 1.2566) * r * 0.55, r * 0.52, r * 0.36, i * 1.2566, 0, 7);
    c.fill();
  }
  c.fillStyle = 'rgba(255,255,255,0.22)';
  for (let i = 0; i < 5; i++) {
    c.beginPath();
    c.ellipse(Math.cos(i * 1.2566 + 0.12) * r * 0.7, Math.sin(i * 1.2566 + 0.12) * r * 0.7, r * 0.26, r * 0.13, i * 1.2566, 0, 7);
    c.fill();
  }
  c.fillStyle = heart;
  c.beginPath();
  c.arc(0, 0, r * 0.24, 0, 7);
  c.fill();
}
export function leaf(c: Brush, r: number, color: string): void {
  c.fillStyle = color;
  for (let i = -3; i <= 3; i++) {
    c.beginPath();
    c.ellipse(Math.sin(i * 0.42) * r * 0.5, Math.cos(i * 0.42) * r * 0.5, r * 0.09, r * 0.5, -i * 0.42, 0, 7);
    c.fill();
  }
}
export function pineapple(c: Brush, r: number): void {
  for (let i = 0; i < 9; i++) {
    const a = ((i % 5) - 2) * 0.42 + (i > 4 ? 0.2 : 0);
    const l = r * (i > 4 ? 0.55 : 0.85) * (1 - Math.abs(a) * 0.25);
    c.save();
    c.translate(0, r * 0.1);
    c.rotate(a);
    c.fillStyle = i > 4 ? '#6f8f52' : '#54753f';
    c.beginPath();
    c.moveTo(-r * 0.1, 0);
    c.quadraticCurveTo(-r * 0.12, l * 0.6, 0, l);
    c.quadraticCurveTo(r * 0.12, l * 0.6, r * 0.1, 0);
    c.fill();
    c.restore();
  }
  const g = c.createLinearGradient(-r * 0.5, 0, r * 0.5, 0);
  g.addColorStop(0, '#d9a04c'); g.addColorStop(0.45, '#cf9038'); g.addColorStop(1, '#ad6f28');
  c.fillStyle = g;
  c.save();
  c.beginPath();
  c.ellipse(0, -r * 0.42, r * 0.45, r * 0.62, 0, 0, 7);
  c.fill();
  c.clip();
  c.strokeStyle = 'rgba(112,68,24,0.75)';
  c.lineWidth = r * 0.045;
  for (let i = -6; i < 7; i++) for (const s of [-1, 1]) {
    c.beginPath();
    c.moveTo(-r, -r * 0.42 + i * r * 0.24 - s * r);
    c.lineTo(r, -r * 0.42 + i * r * 0.24 + s * r);
    c.stroke();
  }
  c.restore();
}
/** A palm tree: a bent trunk under a full crown of feathered leaves. */
export function palm(c: Brush, r: number, color: string): void {
  c.strokeStyle = color;
  c.lineCap = 'round';
  c.lineWidth = r * 0.11;
  c.beginPath();
  c.moveTo(-r * 0.2, -r * 1.15);
  c.quadraticCurveTo(r * 0.08, -r * 0.45, 0, r * 0.1);
  c.stroke();
  for (let i = 0; i < 9; i++) {
    const a = -0.75 + (i / 8) * (Math.PI + 1.5);
    const [ex, ey, mx, my] = [Math.cos(a) * r, Math.sin(a) * r * 0.62 - r * 0.12, Math.cos(a) * r * 0.55, Math.sin(a) * r * 0.55 + r * 0.32];
    const at = (t: number) => [2 * t * (1 - t) * mx + t * t * ex, r * 0.1 * (1 - t) ** 2 + 2 * t * (1 - t) * my + t * t * ey];
    c.lineWidth = r * 0.056;
    for (let k = 1; k <= 9; k++) {
      const t = k / 9;
      const [x, y] = at(t);
      const [px, py] = at(t - 0.08);
      const l = Math.hypot(x - px, y - py) || 1;
      const [dx, dy] = [(x - px) / l, (y - py) / l];
      const long = r * 0.17 * Math.sin(Math.min(1, t * 0.85 + 0.12) * 3.0);
      c.beginPath();
      c.moveTo(px, py);
      c.lineTo(x, y);
      for (const side of [-1, 1]) {
        c.moveTo(x, y);
        c.lineTo(x + (dx * 0.75 - dy * side * 0.6) * long, y + (dy * 0.75 + dx * side * 0.6) * long - long * 0.25);
      }
      c.stroke();
    }
  }
}
/** Woven straw: rows of slanted stitches, every other row leaning the other way. `at` gives a point `along` a row that is `off` from the first. */
function weave(c: Brush, step: number, rows: number, long: (row: number) => number, at: (row: number, along: number) => [number, number], dark: string): void {
  c.strokeStyle = dark;
  for (const [wide, alpha] of [[0.0035, 0.42], [0.0025, 0.3]]) {
    c.lineWidth = wide;
    c.globalAlpha = alpha;
    c.beginPath();
    for (let i = 0; i < rows; i++) {
      const n = Math.round(long(i) / step);
      for (let k = 0; k < n; k++) {
        const u = (k / n) * long(i);
        const lean = step * (i % 2 ? 0.68 : -0.68);
        if (alpha > 0.4) { c.moveTo(...at(i, u)); c.lineTo(...at(i + 1, u + lean)); } else { c.moveTo(...at(i, u)); c.lineTo(...at(i, u + step * 1.12)); }
      }
    }
    c.stroke();
  }
  c.globalAlpha = 1;
}
/** Woven straw, drawn straight across: hats are seen from the side. */
export function strawPaint(c: Brush, light: string, dark: string): void {
  rect(c, light, -1, 1.05, 1, 2);
  weave(c, 0.0125, 60, () => 2, (i, u) => [u - 1, 1.05 + i * 0.0125], dark);
}
/** Rings of woven straw seen from above, for a brim. */
export function strawRings(c: Brush, x: number, y: number, size: number, light: string, dark: string): void {
  rect(c, light, x - size, y - size, x + size, y + size);
  const r = (i: number) => size * 0.2 + i * 0.0125;
  weave(c, 0.0135, Math.floor((size * 0.8) / 0.0125), (i) => r(i) * Math.PI * 2, (i, u) => { const a = u / r(i); return [x + Math.cos(a) * r(i), y + Math.sin(a) * r(i)]; }, dark);
}
/** Thread along any lines, on the painting. */
export function thread(c: Brush, lines: readonly (readonly (readonly [number, number])[])[], color: string, wide = 0.0026): void {
  c.strokeStyle = color;
  c.lineWidth = wide;
  c.setLineDash([0.008, 0.005]);
  for (const line of lines) {
    c.beginPath();
    line.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])));
    c.stroke();
  }
  c.setLineDash([]);
}
/** A row of thread. */
export function stitch(c: Brush, y: number, color: string, x0 = -0.6, x1 = 0.6): void {
  c.strokeStyle = color;
  c.lineWidth = 0.0026;
  c.setLineDash([0.008, 0.005]);
  c.beginPath();
  c.moveTo(x0, y);
  c.lineTo(x1, y);
  c.stroke();
  c.setLineDash([]);
}
/** A round hat: a dome on a brim `wide` across, whose height above the crown's foot is `bend(angle, distance)`. */
export const straw = (y0: number, crown: number, tall: number, wide: number, bend: (a: number, r: number) => number): Shape => {
  const dome = cut(above(egg([0, y0, -0.005], [crown, tall, crown * 0.96]), y0 - 0.005), below(egg([0, y0, -0.005], [crown - 0.02, tall - 0.02, crown * 0.96 - 0.02]), y0 + 0.02));
  const rim: Shape = (x, y, z) => {
    const r = Math.hypot(x, z);
    const d = Math.abs(y - y0 - bend(Math.atan2(z, x), r)) - 0.018;
    const e = Math.max(r - wide, crown - 0.03 - r);
    const h = Math.max(0.018 - Math.abs(d - e), 0);
    return (Math.max(d, e) + h * h * 13.8) * 0.8;
  };
  return melt(0.03, dome, rim);
};
export const bucket = (y0: number, wide: number, tall: number, brim: number): Shape => straw(y0, wide, tall, brim, (_a, r) => -0.75 * Math.max(0, r - wide + 0.007));
/** The peak of a cap or visor, curved like the forehead and tipped down a little. */
export const peak = (y0: number, half: number, from: number, long: number): Shape => {
  return (x, y, z) => {
    const d = Math.abs(y - y0 + 0.02 + x * x * 0.85 + Math.max(0, z - from) * 0.3) - 0.016;
    const e = Math.max((Math.hypot(x / half, (z - 0.1) / long) - 1) * half, from - 0.03 - z);
    const h = Math.max(0.022 - Math.abs(d - e), 0);
    return (Math.max(d, e) + h * h * 11.4) * 0.85;
  };
};
/** Dirt, faded patches and a weave. Drawn over everything on the killers. */
export function wear(c: Brush, strong: number, seed: number): void {
  c.save();
  c.globalCompositeOperation = 'multiply';
  for (let i = 0; i < 420; i++) {
    const r = 0.02 + rand(i + seed) ** 2 * 0.16;
    const x = (rand(i * 3 + seed) - 0.5) * 1.8;
    const y = rand(i * 5 + seed) * 1.8;
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    const dark = rand(i * 7) * 0.42 * strong;
    g.addColorStop(0, `rgba(58,42,30,${dark})`);
    g.addColorStop(1, 'rgba(58,42,30,0)');
    c.fillStyle = g;
    c.fillRect(x - r, y - r, r * 2, r * 2);
  }
  c.lineWidth = 0.0024;
  c.strokeStyle = `rgba(50,38,28,${0.07 * strong})`;
  for (let v = -0.9; v < 1.9; v += 0.006) {
    c.beginPath();
    c.moveTo(-1, v);
    c.lineTo(1, v);
    c.moveTo(v, 0);
    c.lineTo(v, 1.9);
    c.stroke();
  }
  c.restore();
}
/** A torn hole with a frayed edge. */
export function rip(c: Brush, x: number, y: number, r: number, turn: number, under: string): void {
  c.save();
  c.translate(x, y);
  c.rotate(turn);
  c.beginPath();
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * Math.PI * 2;
    const k = r * (i % 2 ? 1.25 : 0.6) * (0.75 + rand(i + r * 99) * 0.5);
    c.lineTo(Math.cos(a) * k * 0.34, Math.sin(a) * k);
  }
  c.closePath();
  c.fillStyle = under;
  c.fill();
  c.lineWidth = r * 0.07;
  c.strokeStyle = 'rgba(200,180,150,0.22)';
  c.stroke();
  c.restore();
}

