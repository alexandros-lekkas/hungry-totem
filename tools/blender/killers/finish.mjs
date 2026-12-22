/**
 * Thins the shapes Blender saved, works out how much light reaches each point, and packs them the way src/render/pack.ts reads them.
 *   node finish.mjs <game folder> <who> <in.json> <out.bin> <triangles>     SIZE=1.06 makes everything that much bigger
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { deflateRawSync, inflateRawSync } from 'node:zlib';
const [root, who, from, to, most] = process.argv.slice(2);
const need = createRequire(join(resolve(root), 'package.json'));
const { createServer } = await import(need.resolve('vite').replace(/index\.cjs$/, 'dist/node/index.js'));
const { MeshoptSimplifier: S } = await import(need.resolve('meshoptimizer'));
await S.ready;
const server = await createServer({ root: resolve(root), configFile: false, server: { middlewareMode: true, watch: null, hmr: false, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true, include: [] } });
const { pack, unpack } = await server.ssrLoadModule('/src/render/pack.ts');
/** How much of the surroundings each point sees, looking at everything that is left. */
function occlude(m, blocks, far, rays) {
  const p = m.position, tri = []; for (let i = 0; i < m.index.length; i += 3) if (blocks[m.index[i]]) tri.push(i);
  const T = new Float32Array(tri.length * 9), C = new Float32Array(tri.length * 3); tri.forEach((t, i) => { for (let k = 0; k < 3; k++) for (let c = 0; c < 3; c++) { T[i * 9 + k * 3 + c] = p[m.index[t + k] * 3 + c]; C[i * 3 + c] += T[i * 9 + k * 3 + c] / 3; } });
  const id = Uint32Array.from(tri, (_, i) => i), nodes = [];
  (function build(a, b) {
    const n = nodes.length, lo = [9, 9, 9], hi = [-9, -9, -9]; for (let i = a; i < b; i++) for (let k = 0; k < 9; k++) { const v = T[id[i] * 9 + k]; if (v < lo[k % 3]) lo[k % 3] = v; if (v > hi[k % 3]) hi[k % 3] = v; }
    const node = { lo, hi, a, b, skip: 0, leaf: b - a <= 6 }; nodes.push(node);
    if (!node.leaf) { const w = [0, 1, 2].map((k) => hi[k] - lo[k]), ax = w.indexOf(Math.max(...w)); id.subarray(a, b).sort((x, y) => C[x * 3 + ax] - C[y * 3 + ax]); const mid = (a + b) >> 1; build(a, mid); build(mid, b); }
    node.skip = nodes.length;
  })(0, tri.length);
  const hitAt = (o, d, max) => {
    let best = max; const inv = d.map((x) => 1 / (x || 1e-12));
    for (let n = 0; n < nodes.length;) {
      const b = nodes[n]; let t0 = 0, t1 = best; for (let k = 0; k < 3; k++) { const u = (b.lo[k] - o[k]) * inv[k], v = (b.hi[k] - o[k]) * inv[k]; t0 = Math.max(t0, Math.min(u, v)); t1 = Math.min(t1, Math.max(u, v)); }
      if (t0 > t1) { n = b.skip; continue; }
      if (b.leaf) for (let i = b.a; i < b.b; i++) {
        const q = id[i] * 9, ax = T[q], ay = T[q + 1], az = T[q + 2], ex = T[q + 3] - ax, ey = T[q + 4] - ay, ez = T[q + 5] - az, fx = T[q + 6] - ax, fy = T[q + 7] - ay, fz = T[q + 8] - az;
        const px = d[1] * fz - d[2] * fy, py = d[2] * fx - d[0] * fz, pz = d[0] * fy - d[1] * fx, det = ex * px + ey * py + ez * pz; if (Math.abs(det) < 1e-14) continue;
        const sx = o[0] - ax, sy = o[1] - ay, sz = o[2] - az, u = (sx * px + sy * py + sz * pz) / det; if (u < 0 || u > 1) continue;
        const rx = sy * ez - sz * ey, ry = sz * ex - sx * ez, rz = sx * ey - sy * ex, v = (d[0] * rx + d[1] * ry + d[2] * rz) / det; if (v < 0 || u + v > 1) continue;
        const t = (fx * rx + fy * ry + fz * rz) / det; if (t > 1e-5 && t < best) best = t;
      }
      n++;
    }
    return best;
  };
  const R = Array.from({ length: rays }, (_, i) => { const h = Math.sqrt(1 - (i + 0.5) / rays), r = Math.sqrt(1 - h * h); return [Math.cos(i * 2.39996) * r, h, Math.sin(i * 2.39996) * r]; }), all = R.reduce((s, r) => s + r[1], 0);
  const count = p.length / 3, open = new Float32Array(count).fill(1);
  for (let i = 0; i < count; i++) {
    if (!m.shade[i]) continue; const n = [0, 1, 2].map((k) => m.normal[i * 3 + k]), a = Math.abs(n[0]) > 0.8 ? [0, 1, 0] : [1, 0, 0];
    let u = [n[1] * a[2] - n[2] * a[1], n[2] * a[0] - n[0] * a[2], n[0] * a[1] - n[1] * a[0]]; const l = Math.hypot(...u) || 1; u = u.map((x) => x / l); const w = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
    const o = [0, 1, 2].map((k) => p[i * 3 + k] + n[k] * 0.004); let sum = 0;
    for (const r of R) { const h = hitAt(o, [0, 1, 2].map((k) => u[k] * r[0] + n[k] * r[1] + w[k] * r[2]), far); if (h < far) sum += r[1] * (1 - 0.6 * h / far); }
    open[i] = 1 - sum / all;
  }
  // Softened between neighbours, those at the same spot included.
  const spot = new Map(), at = Array.from({ length: count }, (_, i) => { const k = [0, 1, 2].map((c) => Math.round(p[i * 3 + c] * 5000)).join(); if (!spot.has(k)) spot.set(k, i); return spot.get(k); });
  let v = open; const s = new Float32Array(count), c = new Float32Array(count); for (let i = 0; i < count; i++) if (m.shade[i]) { s[at[i]] += v[i]; c[at[i]]++; } v = Float32Array.from(v, (x, i) => c[at[i]] ? s[at[i]] / c[at[i]] : x);
  s.fill(0); c.fill(0); for (let i = 0; i < m.index.length; i++) { const a = at[m.index[i]], b = at[m.index[i - i % 3 + (i + 1) % 3]]; s[a] += v[b]; c[a]++; s[b] += v[a]; c[b]++; }
  // The same coding as src/render/stuff.ts: roots of the colour, and in the fourth number what it is and how much light gets there.
  const KINDS = { plain: 0, skin: 1, cloth: 2, leather: 3, metal: 4, glow: 5, hair: 6, gloss: 7 };
  for (let i = 0; i < count; i++) {
    const k = at[i], o = m.shade[i] ? (c[k] ? (v[k] + s[k] / c[k]) / 2 : v[k]) : 1, kind = m.stuff[i], C = m.color.slice(i * 4, i * 4 + 3);
    if (kind === 'glow') m.color.splice(i * 4, 4, ...C, 10);
    else if (kind === 'plain') { const q = m.dark[i] + (1 - m.dark[i]) * o; m.color.splice(i * 4, 4, ...C.map((x) => Math.min(1, x * q)), 0); }
    else m.color.splice(i * 4, 4, ...C.map((x) => Math.sqrt(Math.min(1, x))), KINDS[kind] * 2 + 1.875 * Math.min(1, Math.max(0, o ** 0.8)));
  }
}
const file = JSON.parse(readFileSync(from, 'utf8'));
const GROW = Number(process.env.SIZE ?? 1);
function thin(parts, error, body) {
  const out = { position: [], normal: [], color: [], uv: [], skinIndex: [], skinWeight: [], index: [], blocks: [], dark: [], shade: [], stuff: [] };
  let n = 0;
  for (const p of parts) {
    const count = p.position.length / 3;
    const width = 3 + 3 + (body ? 15 : 0);
    const extra = new Float32Array(count * width);
    for (let i = 0; i < count; i++) {
      for (let k = 0; k < 3; k++) { extra[i * width + k] = p.normal[i * 3 + k]; extra[i * width + 3 + k] = Math.sqrt(p.color[i * 4 + k]); }
      if (body && p.uv) { extra[i * width + 19] = p.uv[i * 2] * 2; extra[i * width + 20] = p.uv[i * 2 + 1]; }
      if (body) for (let k = 0; k < 4; k++) extra[i * width + 6 + p.skinIndex[i * 4 + k]] += p.skinWeight[i * 4 + k];
    }
    const e = error / p.keep;
    const [index] = S.simplifyWithAttributes(new Uint32Array(p.index), new Float32Array(p.position), 3, extra, width, [0.012, 0.012, 0.012, 0.03, 0.03, 0.03, ...(body ? [...Array(13).fill(0.006), 0.3, 0.3] : [])], null, 0, e, ['ErrorAbsolute']);
    const seen = new Map();
    for (const i of index) {
      let at = seen.get(i);
      if (at === undefined) {
        seen.set(i, (at = n++));
        for (const [f, w] of [['position', 3], ['normal', 3], ['color', 4], ['skinIndex', 4], ['skinWeight', 4]]) out[f].push(...p[f].slice(i * w, i * w + w));
        out.uv.push(...(p.uv ? p.uv.slice(i * 2, i * 2 + 2) : [0.004, 0.996])); out.blocks.push(p.blocks); out.dark.push(p.dark); out.shade.push(p.shade); out.stuff.push(p.stuff);
      }
      out.index.push(at);
    }
  }
  return out;
}
const fit = (parts, limit, body) => {
  let [lo, hi] = [0.0003, 0.006];
  let best;
  for (let i = 0; i < 7; i++) { const e = Math.sqrt(lo * hi); const m = thin(parts, e, body); if (m.index.length / 3 > limit) lo = e; else { hi = e; best = [m, e]; } }
  return best;
};
const [body, error] = fit(file.parts.body, Number(most), true);
occlude(body, body.blocks, 0.3, 48);
const held = file.parts.weapon && fit(file.parts.weapon, Number(process.env.HELD ?? 4300), false)[0]; if (held) occlude(held, held.blocks, 0.16, 48);
const typed = (m, body) => ({ position: new Float32Array(m.position.map((v) => v * GROW)), normal: new Float32Array(m.normal), color: new Float32Array(m.color), ...(body ? { uv: new Float32Array(m.uv), skinIndex: new Uint16Array(m.skinIndex), skinWeight: new Float32Array(m.skinWeight) } : {}), index: new Uint32Array(m.index) });
const made = { body: typed(body, true), weapon: file.parts.weapon ? typed(held, false) : undefined };
const bin = deflateRawSync(pack(made), { level: 9 });
writeFileSync(to, bin);
writeFileSync(to.replace(/bin$/, 'frame.json'), JSON.stringify({ frame: file.frame, ...file.meta }));
const deep = (v) => Array.isArray(v) ? v.map(deep) : typeof v === 'number' ? Math.round(v * GROW * 1e4) / 1e4 : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, deep(x)])) : v;
writeFileSync(to.replace(/bin$/, 'made.json'), JSON.stringify({ frame: deep(file.frame), eyes: deep(file.meta.eyes) }));
console.log(who, body.index.length / 3, 'triangles,', body.position.length / 3, 'points, error', (error * 1000).toFixed(2), 'mm,', Math.round(bin.length / 1024), 'KB');
await server.close();
