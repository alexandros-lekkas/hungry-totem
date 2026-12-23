/** The hermit, sculpted in Blender (tools/blender/killers/hermit.py). His shirt is rolled out flat on the front sheet, the sleeves on the back one. */
import { rand, type Brush as C, type Outfit } from './dress';

const MADE: Pick<Outfit, 'frame' | 'eyes'> = { frame: { hip: [0.1836, 0.54, 0], knee: [0.202, 0.2916, 0.0108], ankle: [0.202, 0.0918, 0], shoulder: [0.3132, 1.2204, 0], elbow: [0.459, 0.9612, 0], hand: [0.5238, 0.6318, 0.054], waist: 0.702, neck: 1.3716 }, eyes: { x: 0.0557, y: 1.5543, z: 0.1609, w: 0.0221, h: 0.0315, glow: true } };
/** Soft stains, large to small. */
function stains(c: C, x0: number, y0: number, x1: number, y1: number, n: number, color: string, size: number, alpha: number, seed: number): void {
  for (let i = 0; i < n; i++) {
    const [x, y, r] = [x0 + rand(seed + i) * (x1 - x0), y0 + rand(seed + i + 500) * (y1 - y0), size * (0.35 + rand(seed + i + 900))];
    const g = c.createRadialGradient(0, 0, 0, 0, 0, r); g.addColorStop(0, `rgba(${color},${alpha * (0.4 + 0.6 * rand(seed + i + 70))})`); g.addColorStop(1, `rgba(${color},0)`);
    // Once more on the other side, so nothing breaks off down the middle of his back.
    for (const round of [-1.8, 0, 1.8]) { c.save(); c.translate(x + round, y); c.scale(0.6 + rand(i + seed + 3) * 0.7, 1 + rand(i + seed) * 0.8); c.fillStyle = g; c.fillRect(-r, -r, r * 2, r * 2); c.restore(); }
  }
}
function paint(c: C, back: boolean): void {
  c.fillStyle = '#837e68'; c.fillRect(-0.9, 0, 1.8, 1.8);
  stains(c, -0.9, 0, 0.9, 1.5, 60, '160,152,124', 0.16, 0.4, 3); stains(c, -0.9, 0, 0.9, 1.5, 40, '122,140,136', 0.16, 0.4, 200);
  const hibiscus = (x: number, y: number, r: number, turn: number) => {
    c.save(); c.translate(x, y); c.rotate(turn); c.globalAlpha = 0.8;
    for (let i = 0; i < 5; i++) {
      c.save(); c.rotate((i * Math.PI * 2) / 5); c.fillStyle = i % 2 ? '#8c4a45' : '#975650'; c.beginPath(); c.moveTo(0, 0);
      c.bezierCurveTo(r * 0.75, r * 0.2, r * 0.75, r * 0.95, r * 0.2, r); c.lineTo(0.02 * r, r * 0.88); c.lineTo(-0.2 * r, r * 1.02); c.bezierCurveTo(-r * 0.72, r * 0.9, -r * 0.7, r * 0.2, 0, 0); c.fill();
      c.strokeStyle = 'rgba(122,52,50,.55)'; c.lineWidth = r * 0.045; for (const k of [-0.28, 0, 0.28]) { c.beginPath(); c.moveTo(0, r * 0.15); c.quadraticCurveTo(k * r * 0.6, r * 0.5, k * r, r * 0.8); c.stroke(); } c.restore();
    }
    c.strokeStyle = '#d3b377'; c.lineWidth = r * 0.09; c.lineCap = 'round'; c.beginPath(); c.moveTo(0, 0); c.lineTo(r * 0.35, r * 0.5); c.stroke(); c.restore();
  };
  const palm = (x: number, y: number, r: number, turn: number, color: string, n = 6) => {
    c.save(); c.translate(x, y); c.rotate(turn); c.globalAlpha = 0.8; c.strokeStyle = c.fillStyle = color; c.lineWidth = r * 0.06; c.beginPath(); c.moveTo(0, -r); c.lineTo(0, r); c.stroke();
    for (let i = 0; i < n; i++) for (const s of [-1, 1]) { const y0 = r * (-0.7 + (1.5 * i) / n), l = r * (0.85 - Math.abs(i / n - 0.35) * 0.7); c.beginPath(); c.moveTo(0, y0); c.quadraticCurveTo(s * l * 0.5, y0 + l * 0.22, s * l, y0 + l * 0.62); c.quadraticCurveTo(s * l * 0.4, y0 + l * 0.52, 0, y0 + r * 0.16); c.fill(); }
    c.restore();
  };
  const monstera = (x: number, y: number, r: number, turn: number, color: string) => {
    c.save(); c.translate(x, y); c.rotate(turn); c.globalAlpha = 0.85; c.fillStyle = color; c.beginPath(); c.moveTo(0, -r); 
    for (const s of [1, -1]) { for (let i = 0; i < 5; i++) { const t = s > 0 ? i / 5 : 1 - i / 5, w = Math.sin(Math.PI * Math.min(0.97, t * 0.85 + 0.12)) * r * 0.85, y0 = -r + 2 * r * t; c.lineTo(s * w, y0 + 0.02 * r); c.lineTo(s * w, y0 + s * 0.24 * r); c.lineTo(s * w * 0.42, y0 + s * 0.26 * r); } if (s > 0) c.lineTo(0, r); } c.fill();
    c.strokeStyle = 'rgba(205,200,165,.5)'; c.lineWidth = r * 0.05; c.beginPath(); c.moveTo(0, -r); c.lineTo(0, r * 0.9); c.stroke(); c.restore();
  };
  const [green, blue, teal] = ['#466143', '#50637c', '#41605a'];
  if (!back) {
    // Round the body: his left side is on the right. Panels by the buttons first, as in the picture.
    for (const [x, y, r, t] of [[0.255, 0.74, 0.075, 0.3], [0.19, 1.05, 0.07, 1], [0.43, 0.68, 0.07, 2], [0.5, 1.0, 0.07, 0.5], [-0.27, 1.0, 0.07, 0.4], [-0.33, 0.68, 0.07, 1.4], [-0.52, 0.86, 0.07, 2.2], [0.78, 0.8, 0.075, 0.2], [-0.8, 1.02, 0.075, 1.8], [0.68, 1.12, 0.07, 0.9], [-0.62, 1.16, 0.07, 2.8]]) hibiscus(x, y, r, t);
    for (const [x, y, r, t] of [[0.27, 0.97, 0.065, 0.2], [0.4, 0.84, 0.05, 0.8], [-0.4, 0.86, 0.06, -0.4], [0.64, 0.96, 0.065, 2], [-0.66, 0.72, 0.06, 0.7], [-0.18, 0.78, 0.05, 2.5], [0.81, 0.93, 0.045, 1]]) monstera(x, y, r, t, x > 0.3 ? green : teal);
    for (const [x, y, r, t] of [[0.17, 0.89, 0.062, 0.9], [-0.2, 0.93, 0.07, -0.5], [0.33, 1.16, 0.06, 2], [0.36, 0.6, 0.06, 0.2], [-0.45, 0.6, 0.06, -1], [0.6, 0.76, 0.06, 1.1], [-0.72, 0.9, 0.06, 0.1], [0.19, 0.64, 0.05, -0.6]]) palm(x, y, r, t, blue);
  } else for (const s of [-1, 1]) {
    const o = s * 0.45;
    for (const [x, y, r, t] of [[-0.02, 0.22, 0.075, 0.6], [0.26, 0.34, 0.07, 1.8], [-0.29, 0.32, 0.07, 2.4]]) hibiscus(o + s * x, y, r, t);
    monstera(o + s * -0.15, 0.36, 0.06, 1.2, green); monstera(o + s * 0.16, 0.2, 0.055, 2.2, teal); palm(o + s * 0.1, 0.38, 0.065, 0.4, blue); palm(o + s * -0.22, 0.18, 0.055, -0.8, blue); palm(o + s * 0.33, 0.2, 0.05, 0.8, blue);
  }
  stains(c, -0.9, 0, 0.9, 1.5, 130, '92,74,62', 0.08, 0.34, 700); stains(c, -0.9, 0, 0.9, 1.5, 60, '176,166,140', 0.05, 0.2, 900);
}

/** The shapes are in src/people/hermit.bin, so there are no parts to sculpt here. */
export const hermit = (): Outfit => ({ ...MADE, loose: 0.055, rough: 0.8, parts: [], weapon: [], paint });
