/** The masks of the third riddle (sim/masks.ts), painted flat: the same drawing on the wood in front and in the picture behind. */
import type { Mask } from '../sim/masks';

type Pen = CanvasRenderingContext2D;
const DARK = '#1c130d';
const PALE = '#f0e2ba';
const RED = '#a8412a';
const WOOD = '#a3713f';

/** Within -1 to 1 across and -1.75 to 1.75 down. Every part has to have a name anybody would call out. */
const line = (c: Pen, wide: number, color: string, ...p: number[]): void => {
  c.strokeStyle = color;
  c.lineWidth = wide;
  c.beginPath();
  for (let i = 0; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]);
  c.stroke();
};
const area = (c: Pen, color: string, ...p: number[]): void => {
  c.fillStyle = color;
  c.beginPath();
  for (let i = 0; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]);
  c.closePath();
  c.fill();
};
const disc = (c: Pen, color: string, x: number, y: number, rx: number, ry = rx): void => {
  c.fillStyle = color;
  c.beginPath();
  c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  c.fill();
};
const both = (draw: (s: number) => void): void => { draw(-1); draw(1); };

const TOPS: ((c: Pen) => void)[] = [
  // Horns
  (c) => both((s) => { c.fillStyle = PALE; c.beginPath(); c.moveTo(s * 0.3, -0.95); c.quadraticCurveTo(s * 0.95, -1, s * 0.86, -1.72); c.quadraticCurveTo(s * 0.62, -1.3, s * 0.22, -1.22); c.fill(); }),
  // Three feathers
  (c) => { for (const [x, tilt] of [[-0.42, -0.45], [0, 0], [0.42, 0.45]]) { c.save(); c.translate(x, -1.05); c.rotate(tilt); disc(c, RED, 0, -0.32, 0.17, 0.4); line(c, 0.05, PALE, 0, 0, 0, -0.62); c.restore(); } },
  // The sun
  (c) => { for (let i = -3; i <= 3; i++) { c.save(); c.translate(0, -0.55); c.rotate(i * 0.36); area(c, PALE, -0.13, -0.62, 0, -1.16, 0.13, -0.62); c.restore(); } },
  // A hat
  (c) => { area(c, PALE, -0.5, -0.95, -0.42, -1.65, 0.42, -1.65, 0.5, -0.95); area(c, RED, -0.49, -1.02, -0.47, -1.2, 0.47, -1.2, 0.49, -1.02); area(c, PALE, -0.95, -0.86, -0.95, -1.02, 0.95, -1.02, 0.95, -0.86); },
  // A bird that has sat down on it
  (c) => { area(c, '#4f8fa0', -0.3, -1.3, -0.86, -1.08, -0.8, -1.26, -0.3, -1.5); disc(c, '#4f8fa0', 0, -1.28, 0.42, 0.27); disc(c, '#4f8fa0', 0.34, -1.5, 0.21); area(c, PALE, 0.5, -1.6, 0.84, -1.47, 0.5, -1.38); disc(c, DARK, 0.39, -1.54, 0.055); },
  // One palm tuft
  (c) => { for (const [x, y] of [[-0.75, -1.2], [-0.42, -1.62], [0.42, -1.62], [0.75, -1.2]]) { c.strokeStyle = '#4f7a3a'; c.lineWidth = 0.17; c.beginPath(); c.moveTo(0, -0.9); c.quadraticCurveTo(x * 0.35, -1.6, x, y); c.stroke(); } },
];
const EYES: ((c: Pen) => void)[] = [
  // Wide open
  (c) => both((s) => { disc(c, PALE, s * 0.36, -0.36, 0.27); disc(c, DARK, s * 0.36, -0.36, 0.11); }),
  // Asleep
  (c) => both((s) => { c.strokeStyle = DARK; c.lineWidth = 0.13; c.beginPath(); c.arc(s * 0.36, -0.46, 0.23, 0.25, Math.PI - 0.25); c.stroke(); }),
  // Crossed out
  (c) => both((s) => { line(c, 0.13, DARK, s * 0.36 - 0.2, -0.56, s * 0.36 + 0.2, -0.16); line(c, 0.13, DARK, s * 0.36 + 0.2, -0.56, s * 0.36 - 0.2, -0.16); }),
  // One in the middle
  (c) => { disc(c, PALE, 0, -0.42, 0.44, 0.3); disc(c, RED, 0, -0.42, 0.2); disc(c, DARK, 0, -0.42, 0.1); },
  // Angry
  (c) => both((s) => { area(c, PALE, s * 0.1, -0.2, s * 0.66, -0.58, s * 0.6, -0.14); line(c, 0.13, DARK, s * 0.08, -0.36, s * 0.7, -0.74); }),
  // Glasses, or an owl
  (c) => both((s) => { disc(c, DARK, s * 0.37, -0.38, 0.35); disc(c, RED, s * 0.37, -0.38, 0.23); disc(c, DARK, s * 0.37, -0.38, 0.12); }),
];
const MOUTHS: ((c: Pen) => void)[] = [
  // Teeth
  (c) => { c.fillStyle = PALE; c.fillRect(-0.48, 0.44, 0.96, 0.36); line(c, 0.07, DARK, -0.5, 0.62, 0.5, 0.62); for (let i = -2; i <= 2; i++) line(c, 0.06, DARK, i * 0.19, 0.44, i * 0.19, 0.8); },
  // Tongue out
  (c) => { line(c, 0.13, DARK, -0.42, 0.5, 0.42, 0.5); c.fillStyle = RED; c.beginPath(); c.moveTo(-0.2, 0.54); c.lineTo(-0.2, 0.92); c.arc(0, 0.92, 0.2, Math.PI, 0, true); c.lineTo(0.2, 0.54); c.fill(); line(c, 0.05, DARK, 0, 0.6, 0, 0.94); },
  // Whistling
  (c) => { disc(c, DARK, 0, 0.62, 0.2, 0.25); },
  // Zigzag
  (c) => { c.lineJoin = 'miter'; line(c, 0.12, DARK, -0.56, 0.7, -0.33, 0.48, -0.11, 0.74, 0.11, 0.48, 0.33, 0.74, 0.56, 0.5); },
  // A big smile
  (c) => { c.fillStyle = DARK; c.beginPath(); c.arc(0, 0.38, 0.52, 0.08, Math.PI - 0.08); c.closePath(); c.fill(); },
  // Sad, with two fangs
  (c) => { c.strokeStyle = DARK; c.lineWidth = 0.13; c.beginPath(); c.arc(0, 1, 0.52, Math.PI + 0.35, -0.35); c.stroke(); both((s) => area(c, PALE, s * 0.36, 0.56, s * 0.18, 0.5, s * 0.25, 0.92)); },
];
const CHINS: ((c: Pen) => void)[] = [
  // A beard
  (c) => { for (let i = -3; i <= 3; i++) line(c, 0.12, PALE, i * 0.17, 1.02, i * 0.21, 1.72 - Math.abs(i) * 0.09); },
  // Stripes on the cheeks
  (c) => both((s) => { for (const y of [0.04, 0.22, 0.4]) line(c, 0.09, PALE, s * 0.44, y, s * 0.82, y - 0.07); }),
  // Spots
  (c) => both((s) => { for (const [x, y] of [[0.5, 0.06], [0.72, 0.2], [0.52, 0.32]]) disc(c, RED, s * x, y, 0.085); }),
  // Earrings
  (c) => both((s) => { c.strokeStyle = PALE; c.lineWidth = 0.1; c.beginPath(); c.arc(s * 0.88, 0.32, 0.2, 0, Math.PI * 2); c.stroke(); }),
  // Tears
  (c) => both((s) => { c.fillStyle = '#8fc3cf'; c.beginPath(); c.moveTo(s * 0.52, 0); c.quadraticCurveTo(s * 0.52 + 0.24, 0.42, s * 0.52, 0.44); c.quadraticCurveTo(s * 0.52 - 0.24, 0.42, s * 0.52, 0); c.fill(); }),
  // A moustache
  (c) => both((s) => { c.fillStyle = DARK; c.beginPath(); c.moveTo(0, 0.2); c.quadraticCurveTo(s * 0.4, 0.14, s * 0.74, 0.04); c.quadraticCurveTo(s * 0.62, 0.46, 0, 0.36); c.fill(); }),
];

/** Round 0, 0. The pen has to be scaled before. */
export function paintMask(c: Pen, [top, eyes, mouth, chin]: Mask): void {
  c.lineCap = 'butt';
  TOPS[top](c);
  c.beginPath();
  c.moveTo(-0.74, -0.98);
  c.quadraticCurveTo(0, -1.16, 0.74, -0.98);
  c.quadraticCurveTo(0.98, 0.1, 0.62, 0.9);
  c.quadraticCurveTo(0, 1.7, -0.62, 0.9);
  c.quadraticCurveTo(-0.98, 0.1, -0.74, -0.98);
  c.fillStyle = WOOD;
  c.fill();
  c.strokeStyle = DARK;
  c.lineWidth = 0.08;
  c.stroke();
  // The hat sits on it, and hair hangs over it.
  if (top === 3) TOPS[top](c);
  area(c, '#7d5128', -0.09, -0.12, 0.09, -0.12, 0.17, 0.2, -0.17, 0.2);
  CHINS[chin](c);
  MOUTHS[mouth](c);
  EYES[eyes](c);
}
