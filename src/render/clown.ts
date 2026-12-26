/** The clown, sculpted in Blender (tools/blender/killers/clown.py). His suit is rolled out flat on the front sheet, sleeves and mask on the back one. */
import { rand, type Brush as C, type Outfit } from './dress';

const MADE: Pick<Outfit, 'frame' | 'eyes'> = { frame: { hip: [0.1484, 0.636, 0], knee: [0.159, 0.3922, 0.0106], ankle: [0.1558, 0.1378, -0.0106], shoulder: [0.2491, 1.2879, 0], elbow: [0.371, 1.0441, -0.0106], hand: [0.424, 0.7314, 0.0318], waist: 0.7844, neck: 1.4522 }, eyes: { x: 0.0582, y: 1.5849, z: 0.1389, w: 0.0182, h: 0.0145, glow: true } };
/** Soft stains, large to small. */
function stains(c: C, x0: number, y0: number, x1: number, y1: number, n: number, color: string, size: number, alpha: number, seed: number): void {
  for (let i = 0; i < n; i++) {
    const [x, y, r] = [x0 + rand(seed + i) * (x1 - x0), y0 + rand(seed + i + 500) * (y1 - y0), size * (0.35 + rand(seed + i + 900))];
    const g = c.createRadialGradient(0, 0, 0, 0, 0, r); g.addColorStop(0, `rgba(${color},${alpha * (0.4 + 0.6 * rand(seed + i + 70))})`); g.addColorStop(1, `rgba(${color},0)`);
    c.save(); c.translate(x, y); c.scale(0.6 + rand(i + seed + 3) * 0.7, 1 + rand(i + seed) * 0.8); c.fillStyle = g; c.fillRect(-r, -r, r * 2, r * 2); c.restore();
  }
}
/** Faded stripes with a thin seam between them, lines a little unsteady. */
function stripes(c: C, x0: number, x1: number, y0: number, y1: number, n: number, first: number, colours: string[], seam: string, share: number, seed: number): void {
  const w = (x1 - x0) / n;
  const edge = (i: number, off: number) => { const p: [number, number][] = []; for (let y = y0; y <= y1 + 0.001; y += (y1 - y0) / 40) p.push([x0 + i * w + off + 0.0022 * Math.sin(y * 31 + i * 2.3 + seed) + 0.0012 * Math.sin(y * 83 + i), y]); return p; };
  c.fillStyle = seam; c.fillRect(x0, y0, x1 - x0, y1 - y0);
  for (let i = 0; i < n; i++) {
    c.fillStyle = colours[(i + first) % 2]; c.beginPath();
    for (const [x, y] of edge(i, w * share)) c.lineTo(x, y);
    for (const [x, y] of edge(i + 1, -w * share).reverse()) c.lineTo(x, y);
    c.fill();
  }
}
function paint(c: C, back: boolean): void {
  const [red, gold, seam] = ['#743632', '#9c804e', '#473e3b'];
  c.fillStyle = '#ffffff'; c.fillRect(-0.9, 0, 1.8, 1.8);
  if (!back) {
    // 26 stripes round the body, a gold one down the middle.
    const w = 1.8 / 26; stripes(c, -0.9 - w / 2, 0.9 + w / 2, 0.15, 1.36, 27, 0, [red, gold], seam, 0.06, 1);
    c.fillStyle = 'rgba(40,28,24,.55)'; c.fillRect(-0.0022, 0.55, 0.0044, 0.7);
    stains(c, -0.9, 0.15, 0.9, 1.36, 90, '70,52,40', 0.12, 0.24, 11); stains(c, -0.9, 0.15, 0.9, 1.36, 60, '205,190,160', 0.09, 0.07, 300);
    stains(c, -0.9, 0.15, 0.9, 0.55, 80, '62,47,38', 0.1, 0.45, 600); stains(c, -0.35, 0.5, 0.35, 0.75, 14, '60,42,34', 0.07, 0.35, 850);
    return;
  }
  for (const s of [-1, 1]) { const w = 0.8 / 16; stripes(c, s * 0.47 - 0.4 - w / 2, s * 0.47 + 0.4 + w / 2, 0, 0.72, 17, s > 0 ? 0 : 1, [gold, red], seam, 0.06, 5 + s); }
  stains(c, -0.9, 0, 0.9, 0.72, 90, '70,52,40', 0.1, 0.26, 41); stains(c, -0.9, 0, 0.9, 0.72, 40, '205,190,160', 0.08, 0.07, 90);
  // The mask, drawn large. X and Y are spots on the reference picture.
  const u = 0.00177, at = (x: number, y: number): [number, number] => [-0.45 + (x - 455) * u * 3.4 / 1.017, 0.78 + ((1066 - 326) * u + ((322 - y) * u + 4 * u) / 1.017 - (1066 - 326) * u) * 3.0];
  const Z = (x: number, y: number) => at(365 + x / 2.889, 65 + y / 2.889);
  c.save(); c.beginPath(); c.rect(-0.9, 0.74, 0.9, 1.06); c.clip(); c.fillStyle = '#e6e3dc'; c.fillRect(-0.9, 0.74, 0.9, 1.06);
  stains(c, -0.9, 0.74, 0, 1.75, 70, '120,112,104', 0.13, 0.2, 5); stains(c, -0.9, 0.74, 0, 1.75, 60, '255,255,255', 0.1, 0.35, 50);
  const blot = (x: number, y: number, rx: number, ry: number, color: string, a: number) => { const [X, Y] = at(x, y), g = c.createRadialGradient(0, 0, 0, 0, 0, 1); g.addColorStop(0, `rgba(${color},${a})`); g.addColorStop(0.5, `rgba(${color},${a * 0.55})`); g.addColorStop(1, `rgba(${color},0)`); c.save(); c.translate(X, Y); c.scale(rx * u * 3.3, ry * u * 3); c.fillStyle = g; c.fillRect(-1, -1, 2, 2); c.restore(); };
  blot(390, 280, 26, 60, '96,86,82', 0.55); blot(522, 280, 24, 60, '96,86,82', 0.5); blot(384, 200, 14, 60, '110,100,95', 0.4); blot(526, 200, 14, 60, '110,100,95', 0.4);
  for (const x of [424, 486]) { blot(x, 219, 34, 27, '58,48,44', 0.5); blot(x, 219, 22, 17, '30,25,23', 0.9); }
  blot(454, 254, 17, 11, '62,56,54', 0.8); blot(454, 292, 22, 5, '110,96,92', 0.35);
  c.lineCap = c.lineJoin = 'round';
  const crack = (p: number[][], w: number, seed: number) => {
    // Broken into short uneven steps, thick where it starts, with a light lip beside it.
    const q: [number, number][] = []; for (let i = 0; i < p.length - 1; i++) for (let k = 0; k < 4; k++) { const t = k / 4, j = k ? 7 : 0; q.push(Z(p[i][0] + (p[i + 1][0] - p[i][0]) * t + (rand(seed + i * 9 + k) - 0.5) * j, p[i][1] + (p[i + 1][1] - p[i][1]) * t + (rand(seed + i * 9 + k + 40) - 0.5) * j)); } q.push(Z(p[p.length - 1][0], p[p.length - 1][1]));
    for (const [color, off, k] of [['rgba(130,122,114,.5)', 0.002, 2.4], ['#2b2521', 0, 1]] as const) for (let i = 0; i < q.length - 1; i++) { c.strokeStyle = color; c.lineWidth = 0.0046 * w * k * (0.55 + 0.6 * rand(seed + i)) * (1 - 0.55 * i / q.length); c.beginPath(); c.moveTo(q[i][0] + off, q[i][1] - off); c.lineTo(q[i + 1][0] + off, q[i + 1][1] - off); c.stroke(); }
  };
  const lines: [number[][], number][] = [[[[168, 226], [190, 246], [196, 280], [222, 310], [230, 336], [248, 350], [252, 378], [228, 400], [215, 428]], 1], [[[352, 236], [350, 262], [336, 292], [300, 312], [280, 330], [248, 352]], 1], [[[196, 280], [170, 300], [150, 318]], 0.6], [[[336, 292], [344, 304]], 0.7], [[[100, 584], [138, 568], [152, 520], [156, 498]], 0.8], [[[138, 568], [172, 596], [180, 625], [212, 662], [212, 676], [246, 672]], 1.3], [[[212, 676], [200, 702]], 1.3], [[[212, 662], [192, 640]], 0.6],
    [[[328, 512], [350, 524], [386, 548], [388, 572], [376, 600], [382, 634]], 1.2], [[[386, 548], [400, 540]], 0.7], [[[376, 600], [356, 630], [330, 632]], 0.5], [[[272, 660], [300, 672], [318, 698]], 1.1], [[[300, 672], [326, 660]], 0.7], [[[94, 498], [108, 480], [118, 472]], 0.7], [[[396, 450], [418, 454], [430, 478]], 0.7], [[[230, 336], [206, 352]], 0.5], [[[352, 236], [366, 214]], 0.8], [[[172, 596], [150, 622]], 0.5]];
  lines.forEach(([p, w], i) => crack(p, w, i * 31 + 3));
  for (const x of [424, 486]) { c.fillStyle = '#181311'; c.beginPath(); for (const [dx, y] of [[-2.4, 210], [0, 181], [2.4, 210], [2, 232], [0, 258], [-2, 232]]) c.lineTo(...at(x + dx, y)); c.fill(); }
  c.restore();
}

/** The shapes are in src/people/clown.bin, so there are no parts to sculpt here. */
export const clown = (): Outfit => ({ ...MADE, loose: 0.055, rough: 0.88, parts: [], weapon: [], paint });
