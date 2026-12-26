/** The fisherman, sculpted in Blender (tools/blender/killers/fisherman.py). His clothes are rolled out flat on the front sheet, the sleeves, caps and hood on the back one. */
import { rand, type Brush as C, type Outfit } from './dress';

const MADE: Pick<Outfit, 'frame' | 'eyes'> = { frame: { hip: [0.1768, 0.52, 0], knee: [0.1976, 0.3016, 0.0104], ankle: [0.2059, 0.104, 0], shoulder: [0.312, 1.248, 0], elbow: [0.4576, 0.9672, 0], hand: [0.5512, 0.6708, 0.052], waist: 0.7488, neck: 1.3624 }, eyes: { x: 0.0537, y: 1.5073, z: 0.1945, w: 0.0223, h: 0.0328, glow: true } };
/** Soft stains, large to small. */
function stains(c: C, x0: number, y0: number, x1: number, y1: number, n: number, color: string, size: number, alpha: number, seed: number): void {
  for (let i = 0; i < n; i++) {
    const [x, y, r] = [x0 + rand(seed + i) * (x1 - x0), y0 + rand(seed + i + 500) * (y1 - y0), size * (0.35 + rand(seed + i + 900))];
    const g = c.createRadialGradient(0, 0, 0, 0, 0, r); g.addColorStop(0, `rgba(${color},${alpha * (0.4 + 0.6 * rand(seed + i + 70))})`); g.addColorStop(1, `rgba(${color},0)`);
    // Once more on the other side, so nothing breaks off down the middle of his back.
    for (const round of [-1.8, 0, 1.8]) { c.save(); c.translate(x + round, y); c.scale(0.6 + rand(i + seed + 3) * 0.7, 1 + rand(i + seed) * 0.8); c.fillStyle = g; c.fillRect(-r, -r, r * 2, r * 2); c.restore(); }
  }
}
type P2 = [number, number];
/** A soft fold: a wide faint shadow. */
function fold(c: C, p: P2[], w: number, dark: number): void {
  c.lineCap = c.lineJoin = 'round';
  for (let i = 0; i < 6; i++) {
    c.strokeStyle = `rgba(48,37,29,${dark * 0.05})`; c.lineWidth = w * (3 - i * 0.48); c.beginPath(); c.moveTo(...p[0]);
    for (let j = 1; j < p.length - 1; j++) c.quadraticCurveTo(p[j][0], p[j][1], (p[j][0] + p[j + 1][0]) / 2, (p[j][1] + p[j + 1][1]) / 2);
    c.lineTo(...p[p.length - 1]); c.stroke();
  }
}
/** Big hand stitches along a line. */
function stitch(c: C, [x0, y0]: P2, [x1, y1]: P2, step: number, w: number, color: string): void {
  const l = Math.hypot(x1 - x0, y1 - y0), [dx, dy] = [(x1 - x0) / l, (y1 - y0) / l]; c.lineCap = 'round'; c.strokeStyle = color; c.lineWidth = w;
  for (let d = 0; d < l; d += step) { const t = (rand(d * 91 + x0) - 0.5) * step * 0.25; c.beginPath(); c.moveTo(x0 + dx * d + dy * t, y0 + dy * d - dx * t); c.lineTo(x0 + dx * (d + step * 0.55), y0 + dy * (d + step * 0.55)); c.stroke(); }
}
function paint(c: C, back: boolean): void {
  c.fillStyle = '#ffffff'; c.fillRect(-0.9, 0, 1.8, 1.8);
  const [brown, pale, dark] = ['112,92,72', '255,246,226', '54,42,33'];
  if (!back) {
    stains(c, -0.9, 0.05, 0.9, 1.36, 130, brown, 0.12, 0.3, 3); stains(c, -0.9, 0.1, 0.9, 0.62, 60, dark, 0.1, 0.18, 200); stains(c, -0.9, 0.2, 0.9, 1.36, 70, pale, 0.09, 0.28, 400);
    // The skirt hangs in long folds and is darkest at its hem.
    for (let i = 0; i < 12; i++) { const x = -0.86 + i * 0.15 + rand(i) * 0.06, b = (rand(i + 30) - 0.5) * 0.1; fold(c, [[x, 0.8], [x + b * 0.4, 0.62], [x + b, 0.42], [x + b * 1.3, 0.2 + rand(i + 7) * 0.15]], 0.03 + rand(i + 60) * 0.03, 0.6); }
    // A broad tide mark across the tails, soft enough to follow the torn hem.
    const hem = c.createLinearGradient(0, 0.23, 0, 0.58);
    hem.addColorStop(0, 'rgba(39,31,34,.34)');
    hem.addColorStop(1, 'rgba(39,31,34,0)');
    c.fillStyle = hem;
    c.fillRect(-0.9, 0.14, 1.8, 0.44);
    // Coat and shirt: drawn in at the belt, pulled from the armpits.
    for (let i = 0; i < 13; i++) { const x = -0.86 + i * 0.14 + rand(i + 11) * 0.05; fold(c, [[x, 0.84], [x + 0.012, 0.9], [x + (rand(i + 5) - 0.5) * 0.07, 0.96 + rand(i) * 0.08]], 0.016 + 0.016 * rand(i + 2), 0.7); }
    for (const s of [-1, 1]) for (let i = 0; i < 5; i++) fold(c, [[s * 0.43, 1.16 - i * 0.05], [s * 0.34, 1.13 - i * 0.055], [s * (0.24 - 0.02 * i), 1.15 - i * 0.07]], 0.014, 0.8);
    // Down his back, one seam; on each side another.
    for (const x of [-0.45, 0.45]) { c.strokeStyle = 'rgba(50,38,30,.7)'; c.lineWidth = 0.004; c.beginPath(); c.moveTo(x, 0.84); c.lineTo(x * 0.98, 1.2); c.stroke(); stitch(c, [x + 0.012, 0.85], [x * 0.98 + 0.012, 1.2], 0.022, 0.0035, 'rgba(58,45,35,.8)'); }
    // The straps: stitches along both edges, cracks across, paler where they bend.
    c.fillStyle = '#ffffff'; c.fillRect(-0.9, 1.43, 1.8, 0.37); stains(c, -0.9, 1.43, 0.9, 1.72, 60, '70,46,34', 0.05, 0.45, 60); stains(c, -0.9, 1.43, 0.9, 1.72, 40, '255,214,176', 0.04, 0.5, 90);
    for (let k = 0; k < 3; k++) { const y = 1.47 + k * 0.1; for (const s of [-1, 1]) stitch(c, [-0.88, y + s * 0.021], [0.3, y + s * 0.021], 0.017, 0.0042, '#d8b48c'); for (let i = 0; i < 40; i++) { const x = -0.88 + i * 0.03 + rand(i + k) * 0.02; c.strokeStyle = 'rgba(30,18,12,.5)'; c.lineWidth = 0.0025; c.beginPath(); c.moveTo(x, y - 0.012 + rand(i) * 0.01); c.lineTo(x + (rand(i + 4) - 0.5) * 0.012, y + 0.004 + rand(i + 2) * 0.012); c.stroke(); } }
    return;
  }
  stains(c, -0.9, 0, 0.9, 1.8, 170, brown, 0.11, 0.3, 11); stains(c, -0.9, 0, 0.9, 1.8, 80, pale, 0.08, 0.28, 500); stains(c, -0.9, 0.62, 0.9, 0.95, 50, dark, 0.07, 0.25, 700);
  for (const s of [-1, 1]) {
    const o = s * 0.45;
    // Sleeves crumple towards the cuff.
    for (let i = 0; i < 8; i++) { const y = 0.3 + i * 0.035; for (const h of [-1, 1]) fold(c, [[o + h * 0.03, y], [o + h * (0.14 + 0.05 * rand(i)), y + 0.02 * Math.sin(i * 2 + h)], [o + h * (0.28 + 0.1 * rand(i + 4)), y + 0.012]], 0.009 + 0.008 * rand(i + 20 + h), 0.8); }
    // The caps are patches, sewn on over the shoulder.
    for (const x of [-0.2, 0.17]) { c.strokeStyle = 'rgba(46,35,27,.75)'; c.lineWidth = 0.004; c.beginPath(); c.moveTo(o + x, 0.66); c.lineTo(o + x * 1.1, 0.92); c.stroke(); stitch(c, [o + x + 0.012, 0.67], [o + x * 1.1 + 0.012, 0.92], 0.024, 0.004, 'rgba(190,170,138,.9)'); }
    // A square patch on top of each shoulder, and creases round it: this is what fills the screen when he strikes.
    c.save(); c.translate(o + s * 0.1, 0.75); c.rotate(0.12 * s); c.fillStyle = 'rgba(92,74,56,.2)'; c.fillRect(-0.055, -0.05, 0.11, 0.1); for (const [a, b] of [[[-0.055, -0.05], [0.055, -0.05]], [[0.055, -0.05], [0.055, 0.05]], [[0.055, 0.05], [-0.055, 0.05]], [[-0.055, 0.05], [-0.055, -0.05]]] as [P2, P2][]) stitch(c, a, b, 0.02, 0.0045, 'rgba(48,37,29,.9)'); c.restore();
    // Hood: folds fall from the crown to the shoulder.
    for (let i = 0; i < 9; i++) { const x = s * (0.3 + i * 0.065); fold(c, [[x, 1.72 - 0.03 * i], [x + s * 0.02 * rand(i), 1.58], [x + s * (0.03 + 0.03 * rand(i + 3)), 1.42], [x + s * 0.05, 1.28]], 0.012 + 0.012 * rand(i + 40), 0.6); }
    c.strokeStyle = 'rgba(46,35,27,.6)'; c.lineWidth = 0.004; c.beginPath(); c.moveTo(s * 0.62, 1.74); c.lineTo(s * 0.6, 1.4); c.stroke(); stitch(c, [s * 0.61, 1.73], [s * 0.59, 1.41], 0.024, 0.004, 'rgba(58,45,35,.75)');
  }
}

/** The shapes are in src/people/fisherman.bin, so there are no parts to sculpt here. */
export const fisherman = (): Outfit => ({ ...MADE, loose: 0.055, rough: 0.92, parts: [], weapon: [], paint });
