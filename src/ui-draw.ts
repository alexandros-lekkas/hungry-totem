/** Draws the wood, rope, paper and moss of the interface as SVG. `tools/uikit.mjs` saves the parts in `src/ui/`; panels are drawn at their own size in the page. */

type Point = [x: number, y: number, round: number];
type Random = () => number;

const seeded = (s: number): Random => () => {
  s = (s + 0x6d2b79f5) | 0;
  let t = Math.imul(s ^ (s >>> 15), 1 | s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const n = (v: number) => String(+v.toFixed(1));

export const WOOD = { top: '#8b583d', low: '#613a2a', side: '#321c1b', light: '#d29a6c', grain: '#4c2b23' };
/** Panels are darker than what is nailed to them. */
const BACK = { top: '#5d3a2e', low: '#472b26', side: '#21131a', light: '#96664b', grain: '#371f1e' };
const EDGE = '#24161a';

/** A closed shape through these points, every corner rounded by its own amount. */
function round(points: Point[]): string {
  return points.map(([x, y, r], i) => {
    const [px, py] = points[(i + points.length - 1) % points.length], [qx, qy] = points[(i + 1) % points.length];
    const a = Math.hypot(px - x, py - y), b = Math.hypot(qx - x, qy - y), k = Math.min(r, a / 2, b / 2);
    return `${i ? 'L' : 'M'}${n(x + ((px - x) / a) * k)} ${n(y + ((py - y) / a) * k)}Q${n(x)} ${n(y)} ${n(x + ((qx - x) / b) * k)} ${n(y + ((qy - y) / b) * k)}`;
  }).join('') + 'Z';
}
const shift = (points: Point[], dy: number, dx = 0) => points.map(([x, y, r]): Point => [x + dx, y + dy, r]);

const page = (w: number, h: number, inside: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">${inside}</svg>`;
const fade = (id: string, a: string, b: string) => `<linearGradient id="${id}" x2="0" y2="1"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;

/** A sawn board: fat corners, one bite out of an end, thin light along the top. `x` to `x + w`, `y` to `y + h`. */
function outline(r: Random, x: number, y: number, w: number, h: number, bite: number, wave = 1.6): Point[] {
  const j = (k: number) => (r() - 0.5) * 2 * k, R = x + w, B = y + h;
  const left: Point[] = bite & 1 ? [[x + j(1), y + h * 0.78, 6], [x + 9, y + h * 0.66, 5], [x - 1, y + h * 0.52, 8]] : [[x + 3, y + h * 0.5, 30]];
  const right: Point[] = bite & 2 ? [[R + 1, y + h * 0.3, 8], [R - 9, y + h * 0.42, 5], [R + j(1), y + h * 0.56, 6]] : [[R - 3, y + h * 0.55, 30]];
  return [[x + j(2), y + j(2), 12], [x + w * 0.36, y + j(wave), 60], [x + w * 0.7, y + j(wave), 60], [R + j(2), y + j(2), 13], ...right, [R - 1 + j(2), B + j(1.5), 13], [x + w * 0.64, B + j(wave), 60], [x + w * 0.3, B + j(wave), 60], [x + 1 + j(2), B + j(1.5), 12], ...left];
}
/** One brush stroke of grain, thin at both ends. */
const grain = (x: number, y: number, w: number, t: number, colour: string, o = 0.42) => `<path d="M${n(x)} ${n(y)}Q${n(x + w * 0.45)} ${n(y - t)} ${n(x + w)} ${n(y - 1)}Q${n(x + w * 0.5)} ${n(y + t)} ${n(x)} ${n(y)}Z" fill="${colour}" opacity="${o}"/>`;
const nail = (x: number, y: number) => `<circle cx="${n(x)}" cy="${n(y + 2)}" r="5" fill="${EDGE}" opacity=".7"/><circle cx="${n(x)}" cy="${n(y)}" r="4.600" fill="#5a5058"/><circle cx="${n(x - 1.3)}" cy="${n(y - 1.5)}" r="1.600" fill="#c3b5b8"/>`;

let ids = 0;
function plank(points: Point[], deep: number, c: typeof WOOD, inside = ''): string {
  const d = round(points), id = `p${ids++}`;
  const ys = points.map((p) => p[1]), top = Math.min(...ys), low = Math.max(...ys);
  return `<defs><clipPath id="${id}"><path d="${d}"/></clipPath><linearGradient id="${id}l" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="${n(top)}" y2="${n(top + (low - top) * 0.55)}"><stop stop-color="${c.light}"/><stop offset="1" stop-color="${c.light}" stop-opacity="0"/></linearGradient>${fade(`${id}f`, c.top, c.low)}</defs>`
    + `<path d="${round(shift(points, deep))}" fill="${c.side}" stroke="${c.side}" stroke-width="1.500"/><path d="${d}" fill="url(#${id}f)"/><g clip-path="url(#${id})">${inside}<path d="${d}" fill="none" stroke="url(#${id}l)" stroke-width="5.500"/></g>`;
}

/** Twisted rope from top to bottom: fat strands lying over each other. */
function rope(x: number, from: number, to: number, w: number, lean = 0): string {
  let out = `<path d="M${n(x + 4)} ${n(from)}L${n(x + lean + 4)} ${n(to)}" stroke="${EDGE}" stroke-opacity=".45" stroke-width="${n(w * 1.3)}" stroke-linecap="round"/>`;
  const steps = Math.max(2, Math.round((to - from) / (w * 0.52)));
  for (let i = 0; i <= steps; i++) {
    const y = from + ((to - from) * i) / steps, X = x + (lean * i) / steps;
    out += `<g transform="translate(${n(X)} ${n(y)})rotate(-27)"><ellipse rx="${n(w * 0.62)}" ry="${n(w * 0.36)}" fill="#cb9d62" stroke="#5d3a26" stroke-width="2.200"/><path d="M${n(-w * 0.34)} ${n(-w * 0.1)}Q0 ${n(-w * 0.27)} ${n(w * 0.32)} ${n(-w * 0.1)}" stroke="#f0d3a0" stroke-width="2.200" stroke-linecap="round" fill="none"/></g>`;
  }
  return out;
}
const knot = (x: number, y: number, w: number) => `<g transform="translate(${n(x)} ${n(y)})"><path d="M2 ${n(w * 0.3)}Q${n(w * 0.9)} ${n(w * 1.1)} ${n(w * 0.7)} ${n(w * 2.1)}M-2 ${n(w * 0.3)}Q${n(-w * 0.6)} ${n(w)} ${n(-w * 0.9)} ${n(w * 1.7)}" stroke="#5d3a26" stroke-width="${n(w * 0.72)}" fill="none" stroke-linecap="round"/><path d="M2 ${n(w * 0.3)}Q${n(w * 0.9)} ${n(w * 1.1)} ${n(w * 0.7)} ${n(w * 2.1)}M-2 ${n(w * 0.3)}Q${n(-w * 0.6)} ${n(w)} ${n(-w * 0.9)} ${n(w * 1.7)}" stroke="#cb9d62" stroke-width="${n(w * 0.46)}" fill="none" stroke-linecap="round"/><ellipse rx="${n(w * 1.02)}" ry="${n(w * 0.68)}" transform="rotate(-12)" fill="#cb9d62" stroke="#5d3a26" stroke-width="2.200"/><path d="M${n(-w * 0.55)} ${n(w * 0.05)}Q0 ${n(-w * 0.55)} ${n(w * 0.6)} ${n(-w * 0.2)}" stroke="#f0d3a0" stroke-width="2.400" fill="none" stroke-linecap="round"/></g>`;

/** A soft clump of moss hanging over an edge, `w` wide, its lip at 0 0. */
function moss(x: number, y: number, w: number): string {
  // Drawn 100 wide: three lumps on top, four tongues of different length below.
  const d = 'M-2 2C-3-9 8-15 19-11 25-19 42-20 50-12 60-18 74-17 80-10 92-13 101-6 101 5 102 20 99 40 92 40S85 18 77 18 71 31 62 30 55 12 46 13 36 21 27 19 17 8 9 9-1 10-2 2Z';
  const k = w / 100;
  // Small leaves over the edges, so it is a plant and not a puddle.
  const leaves = [[0, 1, 200], [12, 9, 170], [27, 18, 185], [44, 12, 150], [57, 27, 205], [66, 29, 160], [80, 16, 170], [88, 37, 200], [97, 36, 150], [102, 12, 110], [22, -11, 340], [46, -17, 15], [70, -13, 350], [94, -8, 40]]
    .map(([a, b, turn], i) => `<path d="M0 3C-6-1-5-8 0-12 5-8 6-1 0 3Z" transform="translate(${a} ${b})rotate(${turn})" fill="${i % 3 ? '#6a7a3b' : '#86964a'}" stroke="#46542b" stroke-width="1.4"/>`).join('');
  return `<g transform="translate(${n(x)} ${n(y)})scale(${k.toFixed(2)})"><path d="${d}" transform="translate(1 5)" fill="${EDGE}" opacity=".45"/><path d="${d}" fill="#506030"/><path d="M1 0C0-8 9-12 19-8 26-16 42-17 50-9 60-15 73-14 79-7 91-10 98-4 98 4 97 11 90 8 86 6 80 3 74 9 68 9S57 2 50 4 38 12 29 10 18 1 11 3 2 6 1 0Z" fill="#758541"/><path d="M10-5q5-3 10 0M30-9q8-5 17 0M61-8q7-4 14 0" stroke="#a2af62" stroke-width="3" stroke-linecap="round" fill="none"/>${leaves}</g>`;
}

/** A button board. `down` is the same board pushed in. */
export function board(w: number, h: number, seed: number, { bite = 1, gold = false, down = false, nails = true, dark = false } = {}): string {
  ids = 0;
  const r = seeded(seed), deep = gold ? 11 : 9, H = h - deep - 9, push = down ? deep - 2 : 0;
  const p = shift(outline(r, 6, 5, w - 12, H, bite, dark ? 3 : 1.6), push);
  const y = 5 + push;
  let inside = grain(12, y + H * 0.3, 44, 3.500, WOOD.grain) + grain(w - 62, y + H * 0.76, 50, 4, WOOD.grain) + grain(20, y + H * 0.84, 30, 2.500, WOOD.grain);
  if (gold) {
    // Paint that has worn off along the edges.
    const j = (k: number) => (r() - 0.5) * 2 * k, L = 12, R = w - 13, T = y + 6, B = y + H - 6, m = (k: number) => T + (B - T) * k;
    const paint: Point[] = [[L + 2, T + 1, 8], [w * 0.4, T + j(1.5), 50], [R - 4, T, 8], [R - 1, m(0.2), 6], [R - 9, m(0.32), 5], [R - 4, m(0.46), 6], [R - 10, m(0.6), 5], [R, m(0.76), 7], [R - 2, B, 8], [w * 0.6, B + j(1.5), 50], [L + 3, B - 1, 8], [L, m(0.82), 5], [L + 10, m(0.7), 5], [L + 5, m(0.55), 6], [L + 9, m(0.4), 5], [L, m(0.24), 6]];
    const d = round(paint);
    inside = `<defs>${fade('paint', '#f9bf57', '#e4922f')}</defs><path d="${d}" fill="#8f4f1f" transform="translate(0 2)"/><path d="${d}" fill="url(#paint)"/>${grain(26, y + H * 0.3, 42, 3, '#c06f22', 0.6)}${grain(w - 78, y + H * 0.78, 52, 3.500, '#b9661f', 0.6)}`;
  }
  return page(w, h, plank(p, deep - push, dark ? BACK : WOOD, inside) + (nails ? nail(25, y + H * (bite === 2 && !gold ? 0.7 : 0.3)) + nail(w - 25, y + H * (bite === 2 && !gold ? 0.32 : 0.68)) : ''));
}

/** A slice of a log, for a round button. */
export function slice(size: number, seed: number, down = false): string {
  ids = 0;
  const r = seeded(seed), deep = 7, push = down ? 4 : 0, c = size / 2 - 0.5, R = size / 2 - 6;
  const ring = (k: number, wob: number, off = 0): Point[] => Array.from({ length: 9 }, (_, i) => { const a = (i / 9) * Math.PI * 2 + off; const q = k * (1 + (r() - 0.5) * wob); return [c + Math.sin(a) * q, c - 3 + push - Math.cos(a) * q, 30]; });
  const bark = ring(R, 0.1), face = bark.map(([x, y, q]): Point => [c + (x - c) * 0.85, c - 3 + push + (y - c + 3 - push) * 0.85, q]);
  const line = (k: number) => `<path d="${round(bark.map(([x, y, q]) => [c + 2 + (x - c) * k, c - 2 + push + (y - c + 3 - push) * k, q]))}" fill="none" stroke="${WOOD.grain}" stroke-opacity=".32" stroke-width="2"/>`;
  return page(size, size, plank(bark, deep - push, { ...WOOD, top: '#5b382b', low: '#442822', light: '#9d6d4e' }) + `<defs>${fade('face', '#a87049', '#835038')}</defs><path d="${round(face)}" fill="url(#face)"/>${line(0.66)}${line(0.4)}`);
}

/** A strip of paper. `torn` tears the lower edge, `pin` nails it down at the left. */
export function paper(w: number, h: number, seed: number, { torn = false, pin = false, deep = 4, top = '#f0e2c3', low = '#dcc79d', r: q = 4, pencil = false, slant = 3 } = {}): string {
  ids = 0;
  const r = seeded(seed), j = (k: number) => (r() - 0.5) * 2 * k, T = 5, B = h - deep - 5, R = w - 6;
  const edge: Point[] = torn ? [] : [[w * 0.5, B + j(1), 50]];
  if (torn) for (let x = R - 9; x > 14; x -= 9 + r() * 11) edge.push([x, B - 1 - r() * 5, 4]);
  const p: Point[] = [[6 + j(slant), T + j(1.5), q], [w * 0.5, T + j(1.2), 50], [R + j(slant), T + j(1.5), q], [R + j(slant), B, q], ...edge, [6 + j(slant), B - 1, q]];
  const pen = `<g transform="translate(${w - 34} ${h / 2 - 4})rotate(42)" stroke="${EDGE}" stroke-width="2" stroke-linejoin="round"><path d="M-4-13h8v19l-4 8-4-8z" fill="#d9943a"/><path d="M-4-13h8v5h-8z" fill="#c9503f"/><path d="M-4 6h8l-4 8z" fill="#f4e4c3"/></g>`;
  return page(w, h, `<defs>${fade('f', top, low)}</defs><path d="${round(shift(p, deep, 1))}" fill="${EDGE}"/><path d="${round(p)}" fill="url(#f)"/>${pin ? nail(21, h / 2 - 4) : ''}${pencil ? pen : ''}`);
}

/** A hollow cut into wood: slots, tracks. `lit` fills it with lamp light. */
export function hollow(w: number, h: number, seed: number, { r: q = 12, fill = '#2b1719', lit = false, pad = 0 } = {}): string {
  ids = 0;
  const r = seeded(seed), j = (k: number) => (r() - 0.5) * 2 * k;
  const at = (m: number, k: number): Point[] => [[m + j(k), m + j(k), q], [w / 2, m + j(k), 40], [w - m + j(k), m + j(k), q], [w - m + j(k), h - m + j(k), q], [w / 2, h - m + j(k), 40], [m + j(k), h - m + j(k), q]];
  const d = round(at(5 + pad, 0.6));
  return page(w, h, `<defs><clipPath id="c"><path d="${d}"/></clipPath>${fade('f', '#2a1618', '#a87350')}${fade('g', '#f6b34a', '#ffd67c')}</defs><path d="${round(at(2 + pad, 0.8))}" fill="url(#f)"/><path d="${d}" fill="${lit ? 'url(#g)' : fill}"/><g clip-path="url(#c)"><path d="M0 0h${w}v${n(5 + pad + Math.min(6, h * 0.12))}H0z" fill="${lit ? '#a85a1e' : '#120a10'}" opacity=".5"/></g>`);
}

/** A round wooden peg: slider knob and switch. */
export function peg(size: number): string {
  const c = size / 2, R = c - 5;
  return page(size, size, `<defs>${fade('f', '#f7e6c4', '#d3ac74')}</defs><circle cx="${c}" cy="${c + 3}" r="${R + 1}" fill="${EDGE}"/><circle cx="${c}" cy="${c - 1}" r="${R}" fill="url(#f)"/><path d="M${c - R * 0.6} ${n(c - 1 - R * 0.35)}A${R * 0.7} ${R * 0.7} 0 0 1 ${n(c + R * 0.35)} ${n(c - 1 - R * 0.6)}" stroke="#fffaf0" stroke-width="3" stroke-linecap="round" fill="none"/><circle cx="${c}" cy="${c - 1}" r="${n(R * 0.36)}" fill="none" stroke="#a87545" stroke-width="2.200" opacity=".7"/>`);
}

/** Whole boards lashed together, drawn for exactly this size. Leaves about 14 px round the edge for rope, moss and the ends of boards. */
export function panel(w: number, h: number, seed = 5, { small = false, gaps = [] as number[] } = {}): string {
  ids = 0;
  // Moss and rope stand out above the top board.
  const r = seeded(seed), edge = small ? 7 : 13, head = small ? 7 : 27, deep = small ? 7 : 10, gap = 3;
  const room = h - head - edge - deep + gap, guess = small ? Math.max(1, Math.round(h / 90)) : Math.max(2, Math.round(h / 118)), even = room / guess;
  // A board ends in the empty strip nearest to where it would, so no seam runs behind a button. Without rows they are all alike.
  const seams = [head];
  for (let i = 1; i < guess; i++) {
    const at = head + even * i, near = gaps.length ? gaps.reduce((a, b) => (Math.abs(b - at) < Math.abs(a - at) ? b : a)) + gap / 2 : at;
    if (near - seams[seams.length - 1] > 56 && head + room - near > 56) seams.push(near);
  }
  seams.push(head + room);
  const count = seams.length - 1;
  // Lamplight from the left, moonlight from the right.
  const light = `<path d="M0 0h${n(w)}v${n(h)}H0z" fill="url(#lamp)"/>`;
  let out = `<defs><linearGradient id="lamp"><stop stop-color="#ffab4f" stop-opacity=".3"/><stop offset=".42" stop-color="#ffab4f" stop-opacity="0"/><stop offset=".8" stop-color="#7f95c4" stop-opacity="0"/><stop offset="1" stop-color="#7f95c4" stop-opacity=".2"/></linearGradient></defs><rect x="${edge + 18}" y="${head + 8}" width="${n(w - edge * 2 - 36)}" height="${n(h - head - edge - 12)}" fill="${EDGE}"/>`;
  const rows = Array.from({ length: count }, (_, i) => i);
  for (const i of rows) {
    // Every other board is drawn in at one end, so the pile looks made by hand.
    const y = seams[i], H = seams[i + 1] - y - gap, a = r() * (small ? 3 : 9) + (!small && i % 2 ? 9 : 0), b = r() * (small ? 3 : 9) + (!small && i % 3 === 0 ? 7 : 0), tone = [0, 1, 0.45, 0.8][i % 4];
    const c = { ...BACK, top: mix(BACK.top, '#694435', tone), low: mix(BACK.low, '#53332a', tone) };
    const x = edge + a, W = w - edge * 2 - a - b;
    out += plank(outline(r, x, y, W, H, [1, 2, 0, 3][(i + seed) % 4], 2), i === count - 1 ? deep : 3, c, grain(x + 26, y + H * (0.3 + r() * 0.2), W * (0.25 + r() * 0.2), 4, BACK.grain, 0.5) + grain(x + W * 0.55, y + H * (0.6 + r() * 0.2), W * 0.36, 5, BACK.grain, 0.5) + light);
  }
  if (!small) {
    // Lashed to a pole behind: each rope comes over an outer edge and goes in between two boards.
    const t = 13, seam = seams[1] - gap, last = seams[count - 1], foot = h - edge + 2;
    out += rope(edge + 14, head - 7, seam - 3, t, -2) + rope(edge + 28, head - 6, seam - 3, t, -2) + knot(edge + 20, (head + seam) / 2, t);
    out += rope(w - edge - 29, last + 5, foot, t, 2) + rope(w - edge - 15, last + 5, foot, t, 2) + knot(w - edge - 21, (last + foot) / 2 - 4, t);
    const m = Math.min(118, w * 0.28);
    out += moss(w - edge - m - 6, head + 5, m);
  } else out += rope(edge + 13, 4, h - 6, 11, -2) + rope(w - edge - 13, 4, h - 6, 11, 2);
  return page(w, h, out);
}
function mix(a: string, b: string, k: number): string {
  const c = (s: string, i: number) => parseInt(s.slice(i, i + 2), 16);
  return `#${[1, 3, 5].map((i) => Math.round(c(a, i) + (c(b, i) - c(a, i)) * k).toString(16).padStart(2, '0')).join('')}`;
}

/** A short length of rope that repeats without a join. */
export const cord = (): string => page(18, 27, `<svg width="18" height="27" viewBox="0 0 18 27">${rope(9, -13.5, 40.5, 13)}</svg>`);
