/**
 * Quick looks without a browser or graphics card: node tools/things/sketch.mjs <out.png> name[:turn[:tilt]] ...
 * Draws the baked files in src/things with plain lights, twelve degrees from above unless `tilt` says otherwise. `--from=folder` takes other files.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { inflateRawSync } from 'node:zlib';

const code = stripTypeScriptTypes(readFileSync('src/render/thingfile.ts', 'utf8'), { mode: 'strip' });
const { unpackThing } = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
const from = process.argv.find((a) => a.startsWith('--from='))?.slice(7) ?? 'src/things';
const [out, ...shots] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const S = 560, K = 2, N = S * K;
const across = Math.min(3, shots.length), down = Math.ceil(shots.length / across);
const picture = Buffer.alloc(S * across * S * down * 3);
const unit = (v) => { const l = Math.hypot(...v) || 1; return v.map((c) => c / l); };
// Lamp from the right in front, moon from the left behind, and the sky.
const LIGHTS = [[unit([0.55, 0.5, 0.75]), [1.9, 1.5, 1.1]], [unit([-0.7, 0.5, -0.4]), [0.5, 0.7, 1.1]]];
shots.forEach((shot, n) => {
  const [name, turn = '20', tilt = '12'] = shot.split(':');
  const m = unpackThing(new Uint8Array(inflateRawSync(readFileSync(`${from}/${name}.bin`))));
  const [a, b] = [turn * Math.PI / 180, tilt * Math.PI / 180];
  const spin = (x, y, z) => { const [p, q] = [x * Math.cos(a) + z * Math.sin(a), -x * Math.sin(a) + z * Math.cos(a)]; return [p, y * Math.cos(b) - q * Math.sin(b), y * Math.sin(b) + q * Math.cos(b)]; };
  const count = m.position.length / 3;
  const at = [], lit = [];
  let [x0, x1, y0, y1] = [9, -9, 9, -9];
  for (let i = 0; i < count; i++) {
    const p = spin(...m.position.subarray(i * 3, i * 3 + 3)), q = unit(spin(...m.normal.subarray(i * 3, i * 3 + 3)));
    at.push(p); [x0, x1, y0, y1] = [Math.min(x0, p[0]), Math.max(x1, p[0]), Math.min(y0, p[1]), Math.max(y1, p[1])];
    const glow = m.extra[i * 3 + 1] / 255, own = m.color[i * 4 + 3] > 1;
    lit.push([0, 1, 2].map((c) => {
      const base = m.color[i * 4 + c];
      if (own) return base * [0.4, 1, 0.3][c];
      return base * (LIGHTS.reduce((s, [d, l]) => s + l[c] * Math.max(0, q[0] * d[0] + q[1] * d[1] + q[2] * d[2]), 0) + [0.4, 0.45, 0.6][c] * (0.7 + 0.3 * q[1])) + glow * [0.2, 0.7, 0.15][c] * (0.12 + Math.sqrt(base)) * 0.7;
    }));
  }
  const scale = N * 0.92 / Math.max(x1 - x0, y1 - y0);
  const deep = new Float32Array(N * N).fill(-99), color = new Float32Array(N * N * 3).fill(0.035);
  const sx = (p) => N / 2 + (p[0] - (x0 + x1) / 2) * scale, sy = (p) => N / 2 - (p[1] - (y0 + y1) / 2) * scale;
  for (let t = 0; t < m.index.length; t += 3) {
    const [i, j, k] = [m.index[t], m.index[t + 1], m.index[t + 2]];
    const [p, q, r] = [at[i], at[j], at[k]];
    const [ax, ay, bx, by, cx, cy] = [sx(p), sy(p), sx(q), sy(q), sx(r), sy(r)];
    const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (area >= 0) continue;
    for (let y = Math.max(0, Math.ceil(Math.min(ay, by, cy))); y <= Math.min(N - 1, Math.max(ay, by, cy)); y++) for (let x = Math.max(0, Math.ceil(Math.min(ax, bx, cx))); x <= Math.min(N - 1, Math.max(ax, bx, cx)); x++) {
      const u = ((bx - x) * (cy - y) - (cx - x) * (by - y)) / area, v = ((cx - x) * (ay - y) - (ax - x) * (cy - y)) / area, w = 1 - u - v;
      if (u < 0 || v < 0 || w < 0) continue;
      const z = p[2] * u + q[2] * v + r[2] * w, o = y * N + x;
      if (z <= deep[o]) continue;
      deep[o] = z;
      for (let c = 0; c < 3; c++) color[o * 3 + c] = lit[i][c] * u + lit[j][c] * v + lit[k][c] * w;
    }
  }
  const [ox, oy] = [(n % across) * S, Math.floor(n / across) * S];
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) for (let c = 0; c < 3; c++) {
    let sum = 0;
    for (let e = 0; e < K * K; e++) sum += color[((y * K + (e >> 1)) * N + x * K + (e & 1)) * 3 + c];
    const v = sum / (K * K);
    picture[((y + oy) * S * across + x + ox) * 3 + c] = 255 * Math.min(1, (v / (1 + v * 0.25)) * 1.05) ** (1 / 2.2);
  }
});
spawnSync('convert', ['-size', `${S * across}x${S * down}`, '-depth', '8', 'rgb:-', out], { input: picture, stdio: ['pipe', 'inherit', 'inherit'] });
