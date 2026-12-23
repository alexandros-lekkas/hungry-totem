/** What is written on the film itself: names on wooden signs, and the name of the game at the end. */
import type { Role } from '../sim/game';
import signUrl from '../ui/sign.svg?url';
import tabUrl from '../ui/tab-violet.svg?url';

const load = (src: string) => Object.assign(new Image(), { src });
const board = load(signUrl);
const tab = load(tabUrl);
const logo = load('/art/logo.webp');
export const ADDRESS = 'hungry-totem.aflekkas.com';
/** The letters of the rest of the game. */
const FONT = `${getComputedStyle(document.documentElement).getPropertyValue('--ui-hand').trim() || "'Totem Cut'"}, Cabin, sans-serif`;

/** Letters and drawings have to be there before the first picture. */
export const signsReady = (): Promise<unknown> =>
  Promise.race([Promise.allSettled([board.decode(), tab.decode(), logo.decode(), document.fonts.load(`40px ${FONT}`)]), new Promise((done) => setTimeout(done, 3000))]);

/** The board as in ui.css: its ends keep their shape, the middle is as long as the name. */
function plank(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  const k = h / 42;
  const [l, r] = [26 * k, 26 * k];
  c.drawImage(board, 0, 0, 26, 42, x, y, l, h);
  c.drawImage(board, 26, 0, 108, 42, x + l - 0.5, y, w - l - r + 1, h);
  c.drawImage(board, 134, 0, 26, 42, x + w - r, y, r, h);
}

interface Spot { x: number; y: number; w: number; h: number }
/** A name over a head. `x`, `y` is where the head is; `unit` the shorter side of the picture; `taken` where signs hang already. */
export function nameSign(c: CanvasRenderingContext2D, text: string, x: number, y: number, unit: number, alpha: number, role: Role, taken: Spot[]): void {
  const h = unit * (c.canvas.height > c.canvas.width ? 0.088 : 0.078);
  c.save();
  c.font = `${h * 0.56}px ${FONT}`;
  const w = Math.max(h * 1.6, c.measureText(text).width + h * 0.95);
  const { width, height } = c.canvas;
  const full = h * (role === 'traitor' ? 1.7 : 1.08);
  const px = Math.max(w / 2 + h * 0.4, Math.min(width - w / 2 - h * 0.4, x));
  let py = Math.max(full + h * 0.4, Math.min(height - h * 2, y));
  // Two who stand close get their signs one above the other, or below it where there is no room.
  const lies = (o: Spot) => Math.abs(o.x - px) < (o.w + w) / 2 && py > o.y - o.h && py - full < o.y;
  for (const o of [...taken].sort((a, b) => b.y - a.y)) if (lies(o)) py = o.y - o.h - h * 0.08;
  if (py < full + h * 0.2) {
    py = Math.max(full + h * 0.4, y);
    for (const o of [...taken].sort((a, b) => a.y - b.y)) if (lies(o)) py = o.y + full + h * 0.08;
  }
  taken.push({ x: px, y: py, w, h: full });
  c.globalAlpha = alpha;
  c.translate(px, py - (1 - alpha) * h * 0.3);
  c.rotate(-0.024);
  // Now everybody may know.
  if (role === 'traitor') {
    c.font = `${h * 0.42}px ${FONT}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    const wide = c.measureText('Traitor').width + h * 0.6;
    c.drawImage(tab, -wide / 2, -h * 1.55, wide, h * 0.68);
    c.fillStyle = '#ffe9c4';
    c.fillText('Traitor', 0, -h * 1.24);
    c.font = `${h * 0.56}px ${FONT}`;
  }
  plank(c, -w / 2, -h, w, h);
  c.fillStyle = role === 'killer' ? '#9a2a1f' : role === 'traitor' ? '#5b3a86' : '#3f2016';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(text, 0, -h * 0.55);
  c.restore();
}

/** Small, in the corner of a single picture: it has no last card. */
export function stamp(c: CanvasRenderingContext2D): void {
  const { width: w, height: h } = c.canvas;
  const unit = Math.min(w, h);
  const wide = unit * 0.34;
  const high = logo.naturalWidth ? (wide * logo.naturalHeight) / logo.naturalWidth : 0;
  const [x, y] = [w - wide / 2 - unit * 0.05, h - unit * 0.05];
  if (high) c.drawImage(logo, x - wide / 2, y - high - unit * 0.045, wide, high);
  c.font = `${unit * 0.03}px ${FONT}`;
  c.textAlign = 'center';
  c.lineJoin = 'round';
  c.lineWidth = unit * 0.009;
  c.strokeStyle = '#24161a';
  c.fillStyle = '#ffe9c4';
  c.strokeText(ADDRESS, x, y);
  c.fillText(ADDRESS, x, y);
}

/** The last picture grows dark and says where it came from. `s` goes from 0 to 1. */
export function endCard(c: CanvasRenderingContext2D, s: number): void {
  const { width: w, height: h } = c.canvas;
  const unit = Math.min(w, h);
  const ease = 1 - (1 - Math.min(1, s * 2.2)) ** 3;
  c.save();
  c.fillStyle = `rgba(8, 12, 20, ${0.72 * ease})`;
  c.fillRect(0, 0, w, h);
  c.globalAlpha = ease;
  const wide = Math.min(w * 0.74, unit * 0.86) * (0.94 + 0.06 * ease);
  const high = logo.naturalWidth ? (wide * logo.naturalHeight) / logo.naturalWidth : 0;
  if (high) c.drawImage(logo, (w - wide) / 2, h * 0.46 - high / 2, wide, high);
  c.font = `${unit * 0.046}px ${FONT}`;
  c.textAlign = 'center';
  c.lineJoin = 'round';
  c.lineWidth = unit * 0.012;
  c.strokeStyle = '#24161a';
  c.fillStyle = '#ffe9c4';
  c.strokeText(ADDRESS, w / 2, h * 0.46 + high / 2 + unit * 0.09);
  c.fillText(ADDRESS, w / 2, h * 0.46 + high / 2 + unit * 0.09);
  c.restore();
}
