/**
 * Strips of frames of every move, and numbers for foot slide, popping and cost.
 *   node tools/strips.mjs [move,move,...] [--out dir] [--numbers] [--gif] [--root dir]
 * Names may be the start of a move: `fp-` takes every first-person one. --numbers skips the pictures. --list prints them.
 * --gif makes looping GIFs instead, of the main moves unless some are named. --root films another copy of the game.
 * --compare films moves joined by + side by side, from the side, the front and as another player sees them: walk+run --compare.
 * --frames keeps every frame too.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { serve } from './serve.mjs';

const args = process.argv.slice(2);
const opt = (name, other) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : other);
const { chromium } = createRequire('/usr/local/lib/node_modules/')('playwright');
const out = resolve(opt('out', 'out'));
mkdirSync(out, { recursive: true });
const root = resolve(opt('root', '.'));
const dist = mkdtempSync(join(tmpdir(), 'totem-strips-'));
const build = `import('vite').then(({ build }) => build({ root: ${JSON.stringify(root)}, configFile: false, logLevel: 'error', build: { target: 'es2023', outDir: ${JSON.stringify(dist)}, emptyOutDir: true, rollupOptions: { input: ${JSON.stringify(join(root, 'sheet.html'))} } } })).catch((e) => { console.error(e.message); process.exit(1); })`;
const r = spawnSync(process.execPath, ['--input-type=module', '-e', build], { encoding: 'utf8' });
if (r.status) { console.log('BUILD FAILED', r.stdout, r.stderr); process.exit(1); }
const url = await serve(dist);
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=vulkan', '--enable-features=Vulkan', '--ignore-gpu-blocklist'] });
const page = await browser.newPage();
page.on('pageerror', (e) => console.log('PAGE ERROR', e.stack?.slice(0, 700)));
page.on('console', (m) => m.type() === 'error' && console.log('console', m.text().slice(0, 500)));
await page.goto(`${url}/sheet.html?moves=strips`);
await page.waitForFunction(() => document.body.dataset.ready, null, { timeout: 90000 });
const names = await page.evaluate(() => window.moveNames);
if (args.includes('--list')) console.log(names.join('\n'));
else if (args.includes('--gif') || args.includes('--compare')) {
  const want = args.filter((a, i) => !a.startsWith('--') && !['--out', '--root'].includes(args[i - 1])).join(',').split(',').filter(Boolean);
  const main = ['walk', 'run', 'jump', 'dive', 'punch', 'knocked-over', 'start', 'stop', 'turn-back', ...['fisherman', 'clown', 'hermit'].flatMap((k) => [`${k}-walk`, `${k}-run`, `${k}-swing`]), 'fp-walk', 'fp-run', 'fp-fisherman-swing', 'fp-clown-swing', 'fp-hermit-swing'];
  for (const name of want.length ? want : main) {
    const shots = await page.evaluate(([n, s]) => (s ? window.compare(n.split('+')) : window.film(n)), [name, args.includes('--compare')]);
    shots.forEach((s, i) => writeFileSync(join(dist, `${String(i).padStart(4, '0')}.jpg`), Buffer.from(s.split(',')[1], 'base64')));
    const g = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '25', '-i', join(dist, '%04d.jpg'), '-frames:v', String(shots.length), '-vf', 'split[a][b];[a]palettegen=max_colors=80[p];[b][p]paletteuse=dither=none:diff_mode=rectangle', '-loop', '0', join(out, `${name}.gif`)], { encoding: 'utf8' });
    if (g.status) console.log('GIF FAILED', name, g.stderr);
    // Every frame too, for those who cannot play a film.
    if (args.includes('--frames')) shots.forEach((s, i) => writeFileSync(join(out, `${name}-${String(i).padStart(3, '0')}.jpg`), Buffer.from(s.split(',')[1], 'base64')));
    for (let i = 0; i < shots.length; i++) rmSync(join(dist, `${String(i).padStart(4, '0')}.jpg`));
    console.log('saved', join(out, `${name}.gif`));
  }
} else {
  const want = args.filter((a, i) => !a.startsWith('--') && !['--out', '--root'].includes(args[i - 1])).join(',').split(',').filter(Boolean);
  const list = want.length ? names.filter((n) => want.some((a) => n === a || (a.endsWith('-') && n.startsWith(a)))) : names;
  const rows = [];
  for (const name of list) {
    if (!args.includes('--numbers')) {
      const jpg = await page.evaluate((n) => window.strip(n), name);
      writeFileSync(join(out, `${name}.jpg`), Buffer.from(jpg.split(',')[1], 'base64'));
    }
    if (!name.startsWith('fp-')) rows.push({ name, ...(await page.evaluate((n) => window.measure(n), name)) });
  }
  const line = (o) => [o.name.padEnd(20), ...[o.steps, o.slide, o.worst, o.jump].map((v) => String(v).padStart(7)), ` ${o.jumpAt.padEnd(12)}`, String(o.jerk).padStart(6), ` ${o.jerkAt.padEnd(12)}`, String(o.hips).padStart(6), String(o.head).padStart(6)].join('');
  const text = [`${'cm'.padEnd(20)}  steps  slide  worst   jump  where         jerk  where          hips  head`, ...rows.map(line), `cost per person per frame, eight on screen: ${(await page.evaluate(() => window.cost())).toFixed(4)} ms`].join('\n');
  console.log(text);
  writeFileSync(join(out, 'numbers.txt'), `${text}\n`);
}
await browser.close();
rmSync(dist, { recursive: true, force: true });
process.exit(0);
