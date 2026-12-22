/**
 * Finds what you can walk into though it is drawn there, and what stops you though nothing is drawn.
 *   node tools/through.mjs --dist DIR --nav nav.mjs --out DIR [--maps 7,12,21]
 * Walks all over every place by the rules, on a grid of 0.4 m, and measures from each spot how near the drawn triangles are to
 * the eye and the chest. through.json has every spot; the text names the worst, in metres of the place's own axes.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { serve } from './serve.mjs';

const args = process.argv.slice(2);
const opt = (name, other) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : other);
const out = resolve(opt('out', 'out'));
mkdirSync(out, { recursive: true });

const survey = async (source) => {
  const nav = await import(URL.createObjectURL(new Blob([source], { type: 'text/javascript' })));
  const g = window.game();
  const { world } = g.session;
  nav.buildIsland(world.map, world.size);
  const spots = nav.PLACES.filter((p) => p.flat > 0).map((p) => ({ name: p.name, x: p.x, z: p.z, r: p.flat + 4 }));
  // --- Triangles that hang between knee and hat somewhere near a place, in squares of a metre.
  const root = g.view.land.root;
  root.updateMatrixWorld(true);
  const squares = new Map();
  const near = (x, z) => spots.some((s) => Math.hypot(s.x - x, s.z - z) < s.r + 1);
  const put = (v, name, color) => {
    const [x0, x1, z0, z1] = [Math.min(v[0], v[3], v[6]), Math.max(v[0], v[3], v[6]), Math.min(v[2], v[5], v[8]), Math.max(v[2], v[5], v[8])];
    if (!near((x0 + x1) / 2, (z0 + z1) / 2)) return;
    const t = { v, name, color, low: Math.min(v[1], v[4], v[7]), high: Math.max(v[1], v[4], v[7]) };
    for (let i = Math.floor(x0 - 0.4); i <= Math.floor(x1 + 0.4); i++) for (let j = Math.floor(z0 - 0.4); j <= Math.floor(z1 + 0.4); j++) {
      const key = i * 4096 + j;
      let list = squares.get(key);
      if (!list) squares.set(key, (list = []));
      list.push(t);
    }
  };
  const read = (mesh, matrix, name) => {
    const { position: p, color: c } = mesh.geometry.attributes;
    const index = mesh.geometry.index;
    const { start, count } = mesh.geometry.drawRange;
    const n = Math.min(index ? index.count : p.count, start + count);
    const e = matrix.elements;
    for (let i = start; i < n; i += 3) {
      const v = [];
      let a;
      for (let k = 0; k < 3; k++) {
        a = index ? index.array[i + k] : i + k;
        const [x, y, z] = [p.getX(a), p.getY(a), p.getZ(a)];
        v.push(e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]);
      }
      put(v, name, c ? [c.getX(a), c.getY(a), c.getZ(a)].map((q) => Math.round(q * 100) / 100).join() : '');
    }
  };
  const skip = /^(ground|grass|lily|fern|flower|reeds|bush)/;
  root.traverse((o) => {
    if (!o.isMesh || skip.test(o.name) || !o.geometry.attributes.position || o.material.isShaderMaterial) return;
    if (o.isInstancedMesh) return;
    read(o, o.matrixWorld, o.name || o.material.name || 'place');
  });
  const M = root.matrixWorld.constructor;
  for (const crowd of g.view.land.crowds) {
    if (skip.test(crowd.kind)) continue;
    crowd.list.forEach((o, i) => { if (near(o.x, o.z)) read({ geometry: crowd.meshes[0].geometry }, new M().fromArray(crowd.matrices, i * 16), crowd.kind); });
  }
  // --- How far a point is from a triangle.
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const away = (p, v) => {
    const a = [v[0], v[1], v[2]], b = [v[3], v[4], v[5]], c = [v[6], v[7], v[8]];
    const ab = sub(b, a), ac = sub(c, a), ap = sub(p, a);
    const len = (q) => Math.sqrt(dot(q, q));
    const mix = (o, d, t) => [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t];
    const d1 = dot(ab, ap), d2 = dot(ac, ap);
    if (d1 <= 0 && d2 <= 0) return len(ap);
    const bp = sub(p, b), d3 = dot(ab, bp), d4 = dot(ac, bp);
    if (d3 >= 0 && d4 <= d3) return len(bp);
    const vc = d1 * d4 - d3 * d2;
    if (vc <= 0 && d1 >= 0 && d3 <= 0) return len(sub(p, mix(a, ab, d1 / (d1 - d3))));
    const cp = sub(p, c), d5 = dot(ab, cp), d6 = dot(ac, cp);
    if (d6 >= 0 && d5 <= d6) return len(cp);
    const vb = d5 * d2 - d1 * d6;
    if (vb <= 0 && d2 >= 0 && d6 <= 0) return len(sub(p, mix(a, ac, d2 / (d2 - d6))));
    const va = d3 * d6 - d5 * d4;
    if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) return len(sub(p, mix(b, sub(c, b), (d4 - d3) / (d4 - d3 + d5 - d6))));
    const k = 1 / (va + vb + vc);
    return len(sub(p, mix(mix(a, ab, vb * k), ac, vc * k)));
  };
  const nearest = (x, y, z, most) => {
    let best = most, what;
    for (const t of squares.get(Math.floor(x) * 4096 + Math.floor(z)) ?? []) {
      if (t.low > y + best || t.high < y - best) continue;
      const d = away([x, y, z], t.v);
      if (d < best) { best = d; what = t; }
    }
    return what && { d: Math.round(best * 100) / 100, name: what.name, color: what.color };
  };
  // --- Walk everywhere.
  const STEP = 0.4;
  const found = [];
  for (const s of spots) {
    const [n, seen, queue] = [Math.ceil(s.r / STEP), new Set(), []];
    const visit = (i, j, from) => {
      if (Math.hypot(i, j) * STEP > s.r) return true;
      const [x, z] = [s.x + i * STEP, s.z + j * STEP];
      const y = nav.floorAt(x, z, from, 0.3).y;
      if (y < -1 || !nav.fits({ x, y, z }, 0.3, 1.6)) return false;
      const key = `${i},${j},${Math.round(y * 2)}`;
      if (seen.has(key)) return true;
      seen.add(key);
      queue.push([i, j, y]);
      return true;
    };
    for (let k = 0; k < 40; k++) { const a = k * 0.157; const [i, j] = [Math.round(Math.sin(a) * (n - 1)), Math.round(Math.cos(a) * (n - 1))]; visit(i, j, nav.landHeight(s.x + i * STEP, s.z + j * STEP)); }
    let walked = 0;
    while (queue.length) {
      const [i, j, y] = queue.pop();
      const [x, z] = [s.x + i * STEP, s.z + j * STEP];
      walked++;
      const add = (kind, hit) => found.push({ place: s.name, kind, i: Math.round((x - s.x) * 10) / 10, j: Math.round((z - s.z) * 10) / 10, y: Math.round(y * 10) / 10, x, z, ...hit });
      const eye = nearest(x, y + 1.5, z, 0.2);
      if (eye) add('eye', eye);
      const chest = nearest(x, y + 1, z, 0.12);
      if (chest) add('chest', chest);
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (visit(i + a, j + b, y)) continue;
        // Something stops you here. Is there anything to see?
        const [bx, bz] = [x + a * STEP, z + b * STEP];
        if (nav.landHeight(bx, bz) - y > 0.5 || nav.landHeight(bx, bz) < -0.9) continue;
        if (![0.5, 0.9, 1.3].some((h) => nearest(bx, y + h, bz, 0.75))) add('nothing there', { d: 0, name: '', color: '' });
      }
    }
    s.walked = walked;
  }
  return { map: world.map, spots, found };
};

const url = await serve(resolve(opt('dist')));
const { chromium } = createRequire('/usr/local/lib/node_modules/')('playwright');
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=vulkan', '--enable-features=Vulkan', '--ignore-gpu-blocklist', '--mute-audio'] });
const source = readFileSync(resolve(opt('nav')), 'utf8');
const all = [];
for (const map of opt('maps', '7').split(',')) {
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
  page.setDefaultTimeout(240000);
  page.on('pageerror', (e) => console.log('PAGE', e.message.slice(0, 200)));
  await page.goto(`${url}/?test&map=${map}&seed=3`);
  await page.waitForFunction(() => window.game);
  await page.waitForTimeout(1500);
  await page.evaluate(() => { document.querySelector('#practice').click(); document.querySelector('[data-role=survivor]').click(); });
  await page.waitForFunction(() => window.game().session?.world.phase === 'play' && document.getElementById('card').hidden, null, { polling: 300 });
  await page.evaluate(() => { window.game().studio.still = true; });
  all.push(await page.evaluate(survey, source));
  await page.close();
}
await browser.close();
writeFileSync(join(out, 'through.json'), JSON.stringify(all));
const groups = new Map();
for (const { map, found, spots } of all) for (const f of found) {
  const key = `${f.place.padEnd(18)} ${f.kind.padEnd(13)} ${f.name}`;
  const g = groups.get(key) ?? { n: 0, maps: new Set(), at: f, map, walked: spots.find((s) => s.name === f.place).walked };
  g.n++; g.maps.add(map);
  if (f.d < g.at.d) { g.at = f; g.map = map; }
  groups.set(key, g);
}
const text = [...groups].sort((a, b) => b[1].n / b[1].maps.size - a[1].n / a[1].maps.size).map(([k, g]) => `${(g.n / g.maps.size).toFixed(0).padStart(5)} spots of ${g.walked}  ${k}  worst ${g.at.d} m, map ${g.map} at ${g.at.x.toFixed(1)} ${g.at.y} ${g.at.z.toFixed(1)}`).join('\n');
writeFileSync(join(out, 'through.txt'), text);
console.log(text);
process.exit(0);
