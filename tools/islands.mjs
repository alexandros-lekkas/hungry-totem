/**
 * Islands from above, and checks that they are fair and the same everywhere.
 *   node tools/islands.mjs sheet [--from 0] [--count 12] [--players 5] [--px 520] [--out file.png]
 *   node tools/islands.mjs check [--count 300] [--deep 60]   reachable, no traps, nobody gets wedged, how things are spread
 *   node tools/islands.mjs same  [--count 40]                the same number gives the same island in Node, Chrome and Firefox
 *   node tools/islands.mjs time                              how long one takes to build
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (name, other) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : other);
/** --escape [slides|plates|bells|heads]: with the locked house on them, wheels without a name (withLock in island.ts). */
const locked = args.includes('--escape') ? ({ slides: 2, plates: 6, bells: 7, heads: 8 }[opt('escape')] ?? 1) * 2 ** 32 : 0;
const dir = mkdtempSync(join(tmpdir(), 'islands-'));
const bundle = (format, ...more) => {
  const out = join(dir, `${format}.${format === 'esm' ? 'mjs' : 'js'}`);
  const r = spawnSync('npx', ['esbuild', join(here, 'islands.ts'), '--bundle', `--format=${format}`, `--outfile=${out}`, '--log-level=error', ...more], { encoding: 'utf8' });
  if (r.status) throw new Error(r.stderr);
  return out;
};
const inNode = () => import(pathToFileURL(bundle('esm')).href);
const playwright = () => createRequire('/usr/local/lib/node_modules/')('playwright');
const inPage = async (browser, size) => {
  const page = await browser.newPage(size ? { viewport: size } : {});
  await page.setContent('<body style="margin:0;background:#1e3e58;display:flex;flex-wrap:wrap;gap:4px"></body>');
  await page.addScriptTag({ content: readFileSync(bundle('iife', '--global-name=islands'), 'utf8') });
  return page;
};

if (args[0] === 'sheet') {
  const [from, count, px, players] = [Number(opt('from', 0)), Number(opt('count', 12)), Number(opt('px', 520)), Number(opt('players', 5))];
  const across = count === 1 ? 1 : count > 6 ? 4 : 3;
  const browser = await playwright().chromium.launch({ channel: 'chrome' });
  const page = await inPage(browser, { width: across * (px + 4), height: Math.ceil(count / across) * (px + 4) });
  await page.evaluate(({ from, count, px, players }) => {
    for (let i = 0; i < count; i++) islands.draw(document.body.appendChild(document.createElement('canvas')), from + i, players, px);
  }, { from, count, px, players });
  await page.screenshot({ path: opt('out', 'islands.png') });
  await browser.close();
} else if (args[0] === 'check') {
  const { check } = await inNode();
  const [from, count, deep] = [Number(opt('from', 0)), Number(opt('count', 300)), Number(opt('deep', 60))];
  const all = {};
  let failed = 0;
  for (let i = from; i < from + count; i++) {
    const map = (i < 100 ? i : i * 7919 + 1) + locked;
    const players = 2 + (i % 7);
    const { bad, stats } = check(map, players, i < deep);
    if (bad.length) { failed++; console.log(`map ${map}, ${players} players:`, bad.join('; ')); }
    for (const [k, v] of Object.entries(stats)) (all[k] ??= []).push(v);
  }
  for (const [k, v] of Object.entries(all)) {
    v.sort((a, b) => a - b);
    console.log(k.padEnd(10), 'least', v[0].toFixed(2).padStart(9), 'middle', v[v.length >> 1].toFixed(2).padStart(9), 'most', v.at(-1).toFixed(2).padStart(9));
  }
  console.log(`${count - failed} of ${count} islands are fine`);
  process.exitCode = failed ? 1 : 0;
} else if (args[0] === 'same') {
  const count = Number(opt('count', 40));
  const { buildIsland, hash, sizeFor } = await inNode();
  const list = ([n, locked]) => Array.from({ length: n }, (_, i) => { islands.buildIsland(i * 31 + 5 + locked, islands.sizeFor(2 + (i % 7))); return islands.hash(); }).join();
  const node = Array.from({ length: count }, (_, i) => { buildIsland(i * 31 + 5 + locked, sizeFor(2 + (i % 7))); return hash(); }).join();
  const { chromium, firefox } = playwright();
  for (const [name, type, options] of [['Chrome', chromium, { channel: 'chrome' }], ['Firefox', firefox, {}]]) {
    const browser = await type.launch(options);
    const page = await inPage(browser);
    const got = await page.evaluate(list, [count, locked]);
    console.log(name, browser.version(), got === node ? `same as Node on ${count} islands` : 'DIFFERENT');
    if (got !== node) process.exitCode = 1;
    await browser.close();
  }
} else {
  const { buildIsland, sizeFor } = await inNode();
  for (let i = 0; i < 6; i++) buildIsland(900 + i, sizeFor(5));
  const t = Array.from({ length: 30 }, (_, i) => { const a = performance.now(); buildIsland(i, sizeFor(5)); return performance.now() - a; }).sort((a, b) => a - b);
  console.log(`one island: middle ${t[15].toFixed(0)} ms, most ${t[29].toFixed(0)} ms`);
}
process.exit();
