// Paints the ten pictures in public/tex: soft, chunky and a little shiny, like toys. They repeat without seams.
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
const { chromium } = createRequire('/usr/local/lib/node_modules/')('playwright');
// Any names given after the folder are the only ones painted.
const only = process.argv.slice(3);
const b = await chromium.launch({ channel: 'chrome' });
const p = await b.newPage();
for (const kind of ['dirt', 'grass', 'sand', 'rock', 'stone', 'bricks', 'planks', 'bark', 'leaves', 'thatch'].filter((k) => !only.length || only.includes(k))) {
  const url = await p.evaluate((kind) => {
    const S = 1024;
    const c = Object.assign(document.createElement('canvas'), { width: S, height: S });
    const g = c.getContext('2d');
    let s = 7;
    const r = (a = 0, b = 1) => a + (b - a) * ((s = (s * 16807) % 2147483647) / 2147483647);
    const grey = (l, a = 1) => `hsl(0 0% ${l}% / ${a})`;
    /** Draw something at a spot, and again wherever it sticks out over an edge. */
    const near = (v) => v > -S * 0.4 && v < S * 1.4;
    const wrap = (x, y, f) => { for (const i of [-S, 0, S]) for (const j of [-S, 0, S]) if (near(x + i) && near(y + j)) { g.save(); g.translate(x + i, y + j); f(); g.restore(); } };
    /** The same, but only sideways, for rows that are drawn past the top and bottom anyway. */
    const aside = (x, y, f) => { for (const i of [-S, 0, S]) { g.save(); g.translate(x + i, y); f(); g.restore(); } };
    const clouds = (n, lo, hi, dark, light, a = 0.5) => {
      for (let k = 0; k < n; k++) {
        const q = r(lo, hi), l = r() < 0.5 ? dark : light;
        wrap(r(0, S), r(0, S), () => { const w = g.createRadialGradient(0, 0, 0, 0, 0, q); w.addColorStop(0, grey(l, a)); w.addColorStop(1, grey(l, 0)); g.fillStyle = w; g.fillRect(-q, -q, 2 * q, 2 * q); });
      }
    };
    /** A smooth lump: round outline, light from above, soft shadow under it. */
    const lump = (x, y, w, h, l, { turn = 0, round = 0.5, shade = 7, shadow = 0.35, blur = 14, flat = false } = {}) => (flat ? aside : wrap)(x, y, () => {
      g.rotate(turn);
      g.shadowColor = grey(0, shadow); g.shadowBlur = blur; g.shadowOffsetY = blur * 0.4;
      const v = g.createLinearGradient(0, -h / 2, 0, h / 2);
      v.addColorStop(0, grey(l + shade)); v.addColorStop(0.45, grey(l)); v.addColorStop(1, grey(l - shade));
      g.fillStyle = v; g.beginPath(); g.roundRect(-w / 2, -h / 2, w, h, Math.min(w, h) * round); g.fill();
    });
    /** Broad flat faces with soft edges. */
    const faces = (n, lo, hi, dark, light) => {
      g.filter = 'blur(16px)';
      for (let k = 0; k < n; k++) { const q = r(lo, hi), l = r(dark, light), pts = Array.from({ length: 6 }, (_, i) => [i / 6 * 6.283 + r(-0.35, 0.35), q * r(0.55, 1)]); wrap(r(0, S), r(0, S), () => { g.fillStyle = grey(l, 0.6); g.beginPath(); for (const [a, d] of pts) g.lineTo(Math.cos(a) * d, Math.sin(a) * d * 0.7); g.fill(); }); }
      g.filter = 'none';
    };
    const cracks = (n, l) => {
      g.lineCap = g.lineJoin = 'round';
      for (let k = 0; k < n; k++) {
        const pts = [[0, 0]]; let a = r(0, 6.28);
        for (let i = 0; i < 5; i++) { a += r(-0.7, 0.7); const [x, y] = pts.at(-1); pts.push([x + Math.cos(a) * r(40, 85), y + Math.sin(a) * r(40, 85)]); }
        wrap(r(0, S), r(0, S), () => { for (const [d, c, w, blur] of [[5, 58, 8, 3], [0, l, 9, 2.5]]) { g.filter = `blur(${blur}px)`; g.strokeStyle = grey(c, 0.8); g.lineWidth = w; g.beginPath(); for (const [x, y] of pts) g.lineTo(x, y + d); g.stroke(); } });
      }
      g.filter = 'none';
    };
    const fill = (l) => { g.fillStyle = grey(l); g.fillRect(0, 0, S, S); };
    const paint = {
      // Packed earth: soft dents and worn patches. Its stones are drawn by the shader, so they never repeat.
      dirt() { fill(50); clouds(70, 90, 240, 45, 55, 0.55); clouds(60, 26, 70, 45, 54, 0.4); },
      // Low ground cover: soft round dabs of light and shade.
      grass() {
        fill(47); clouds(60, 110, 260, 41, 54, 0.5);
        g.filter = 'blur(5px)';
        for (let n = 0; n < 520; n++) { const l = r(42, 55), q = r(16, 38), a = r(0, 6.28); wrap(r(0, S), r(0, S), () => { g.rotate(a); g.fillStyle = grey(l, 0.42); g.beginPath(); g.ellipse(0, 0, q, q * 0.55, 0, 0, 7); g.fill(); }); }
        g.filter = 'none';
      },
      sand() {
        fill(50); clouds(40, 160, 320, 47, 54);
        g.lineCap = 'round'; g.filter = 'blur(7px)';
        for (let k = 0; k < 8; k++) for (const [d, l] of [[0, 45], [14, 55]]) { g.strokeStyle = grey(l, 0.55); g.lineWidth = 13; g.beginPath(); for (let x = -40; x <= S + 40; x += 16) g.lineTo(x, (k + 0.5) * 128 + d + 26 * Math.sin((x / S) * Math.PI * 4 + k * 2.1) + 12 * Math.sin((x / S) * Math.PI * 6 + k)); g.stroke(); }
        g.filter = 'none';
      },
      // Smooth stone with broad flat faces and a few soft cracks.
      rock() { fill(50); faces(26, 190, 340, 44, 56); cracks(5, 41); },
      stone() { fill(50); faces(22, 200, 380, 46, 54); clouds(20, 130, 260, 46, 54, 0.4); cracks(3, 42); },
      // Big uneven blocks, like the ruins in the concept art.
      bricks() {
        fill(33);
        for (let j = 0, y = 0; j < 5; j++) {
          const h = [214, 190, 224, 186, 210][j];
          const cuts = [[0, 330, 580], [150, 520, 790], [60, 300, 700], [220, 560, 900], [20, 420, 690]][j];
          cuts.forEach((x, i) => { const w = (cuts[i + 1] ?? cuts[0] + S) - x; lump(x + w / 2, y + h / 2, w - 16, h - 16, r(46, 57), { turn: r(-0.012, 0.012), round: 0.2, shade: 5, shadow: 0.45, blur: 12 }); });
          y += h;
        }
      },
      planks() {
        fill(28);
        for (let j = 0; j < 5; j++) {
          const h = S / 5, y = (j + 0.5) * h, l = r(47, 55);
          const v = g.createLinearGradient(0, y - h / 2, 0, y + h / 2); v.addColorStop(0, grey(l - 9)); v.addColorStop(0.1, grey(l + 6)); v.addColorStop(0.5, grey(l)); v.addColorStop(0.93, grey(l - 6)); v.addColorStop(1, grey(l - 16));
          g.fillStyle = v; g.beginPath(); g.roundRect(-40, y - h / 2 + 5, S + 80, h - 10, 20); g.fill();
          g.lineCap = 'round'; g.filter = 'blur(2.5px)';
          for (let k = 0; k < 4; k++) { const t = y + (k - 1.5) * h * 0.2, f = r(0, 6), a = r(5, 11); g.strokeStyle = grey(l - 9, 0.5); g.lineWidth = r(4, 8); g.beginPath(); for (let x = -20; x <= S + 20; x += 16) g.lineTo(x, t + a * Math.sin((x / S) * Math.PI * 2 + f)); g.stroke(); }
          g.filter = 'none';
        }
      },
      // Broad soft ridges standing upright, that lean together and part again.
      bark() {
        fill(42);
        const n = 6;
        const line = (k, y) => (k + 0.5) * (S / n) + 17 * Math.sin((y / S) * Math.PI * 2 + k * 2.3) + 7 * Math.sin((y / S) * Math.PI * 4 + k * 4.1);
        for (let k = -1; k <= n; k++) for (const [d, w, l, blur] of [[0, 128, 46, 12], [-10, 92, 51, 12], [-22, 44, 56, 14]]) {
          g.filter = `blur(${blur}px)`; g.fillStyle = grey(l, 0.85); g.beginPath();
          const wide = (y) => w * (0.5 + 0.1 * Math.sin((y / S) * Math.PI * 2 + ((k + n) % n) * 1.7));
          for (let y = -40; y <= S + 40; y += 16) g.lineTo(line((k + n) % n, y) + Math.floor(k / n) * S + d - wide(y), y);
          for (let y = S + 40; y >= -40; y -= 16) g.lineTo(line((k + n) % n, y) + Math.floor(k / n) * S + d + wide(y), y);
          g.fill();
        }
        g.filter = 'none';
      },
      // Deep moss: broad round cushions, barely there.
      leaves() {
        fill(48);
        g.filter = 'blur(9px)';
        for (let n = 0; n < 170; n++) { const q = r(50, 105), l = r(47, 53); wrap(r(0, S), r(0, S), () => { const v = g.createRadialGradient(-q * 0.2, -q * 0.3, 0, 0, 0, q); v.addColorStop(0, grey(l + 4, 0.9)); v.addColorStop(0.7, grey(l, 0.8)); v.addColorStop(1, grey(l - 6, 0)); g.fillStyle = v; g.beginPath(); g.arc(0, 0, q, 0, 7); g.fill(); }); }
        g.filter = 'none';
      },
      thatch() { fill(32); const tones = Array.from({ length: 64 }, () => r(46, 55)); for (let j = 8; j >= -1; j--) for (let i = 0; i < 8; i++) lump((i + (j & 1 ? 0.5 : 0) + 0.5) * 128, (j + 0.35) * 128, 124, 190, tones[((j + 8) % 8) * 8 + i], { flat: true, round: 0.42, shade: -8, shadow: 0.4, blur: 12 }); },
    };
    paint[kind]();
    const o = Object.assign(document.createElement('canvas'), { width: 512, height: 512 });
    const q = o.getContext('2d');
    q.imageSmoothingQuality = 'high';
    q.drawImage(c, 0, 0, 512, 512);
    return o.toDataURL('image/webp', 0.9);
  }, kind);
  writeFileSync(`${process.argv[2] ?? 'public/tex'}/${kind}.webp`, Buffer.from(url.split(',')[1], 'base64'));
}
await b.close();
