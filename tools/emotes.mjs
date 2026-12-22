/**
 * Films the emotes. node tools/emotes.mjs [--out dir] [--only wave,own] [--who 0,3] [--lantern] [--gif]
 * Gives one strip of frames for each emote and, with --gif, one GIF of all of them side by side.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { serve } from './serve.mjs';

const args = process.argv.slice(2);
const opt = (name, other) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : other);
if (!process.env.SHOOT_LOCKED) process.exit(spawnSync(join(process.env.HOME, '.local/share/totem-climb/gpu-turn'), [process.execPath, ...process.argv.slice(1)], { stdio: 'inherit' }).status ?? 1);
const out = resolve(opt('out', 'out'));
mkdirSync(out, { recursive: true });
const temp = mkdtempSync(join(tmpdir(), 'totem-emotes-'));
const dist = join(temp, 'dist');
const code = `import('vite').then(({build})=>build({configFile:false,logLevel:'error',build:{target:'es2023',outDir:${JSON.stringify(dist)},emptyOutDir:true,rollupOptions:{input:'tools/emotes.html'}}})).catch(e=>{console.error(e.message);process.exit(1)})`;
for (let n = 0; ; n++) {
  const b = spawnSync(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8' });
  if (!b.status) break;
  if (n > 20) { console.log('BUILD FAILED', b.stderr.slice(0, 900)); process.exit(1); }
  spawnSync('sleep', ['5']);
}
const TAKES = [
  ['wave', 1, 3], ['point', 2, 3.6], ['come', 3, 3.2], ['hush', 4, 3.3], ['thumb', 5, 2.9], ['shiver', 6, 4], ['sit', 7, 4.4], ['dance', 8, 5.6],
  ['hook', 9, 4.4, 'fisherman'], ['bow', 9, 4.4, 'clown'], ['thump', 9, 4.4, 'hermit'],
];
const only = opt('only', '')?.split(',').filter(Boolean);
const who = opt('who', '0,1,2,3,4,5,6,7').split(',');
const url = await serve(dist);
const { chromium } = createRequire('/usr/local/lib/node_modules/')('playwright');
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=vulkan', '--enable-features=Vulkan', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 720, height: 720 } });
page.on('pageerror', (e) => console.log('PAGE ERROR', e.stack?.slice(0, 500)));
await page.goto(`${url}/tools/emotes.html?light=${opt('light', 'dark')}`);
await page.waitForFunction(() => document.body.dataset.ready, null, { timeout: 60000 });
const run = (cmd, a) => { const x = spawnSync(cmd, a, { encoding: 'utf8' }); if (x.status !== 0) console.log(cmd, x.status, x.signal, x.stderr.slice(-400)); };
if (args.includes('--sheet')) {
  // The pictures of the wheel: by firelight, close enough to read at the size of a thumb.
  await page.goto(`${url}/tools/emotes.html?light=fire`);
  await page.waitForFunction(() => document.body.dataset.ready, null, { timeout: 60000 });
  const SHEET = [
    ['0', 1, 0.56, [1.3, 13, -0.13], 0.1], ['1', 2, 0.75, [1.28, 14, 0.1], 0.75], ['3', 3, 0.72, [1.18, 14, -0.08], 0.15], ['5', 4, 0.75, [1.2, 11.5, -0.02], 0.3], ['4', 5, 0.8, [1.2, 13, -0.13], 0.1],
    ['2', 6, 1.1, [0.8, 19, 0], 0.4], ['6', 7, 2, [0.5, 15, 0], 0.55], ['7', 8, 1.3, [0.85, 20, 0], 0.25],
    ['fisherman', 9, 1.5, [1.15, 17, 0], 0.15], ['clown', 9, 1.6, [0.85, 21, 0], 0.3], ['hermit', 9, 1.0, [0.8, 21, 0], 0.4],
  ];
  const cells = [];
  for (const [who, emote, at, near, yaw] of SHEET) {
    await page.evaluate((t) => window.begin(t), { who, emote, secs: 9, near, yaw, aim: 0, wide: 720, tall: 720 });
    const file = join(out, `cell-${cells.length}.png`);
    writeFileSync(file, Buffer.from((await page.evaluate((t) => window.still(t), at)).split(',')[1], 'base64'));
    cells.push(file);
  }
  run('montage', [...cells, '-tile', '11x1', '-geometry', '144x144+0+0', join(temp, 'sheet.png')]);
  run('ffmpeg', ['-y', '-v', 'error', '-i', join(temp, 'sheet.png'), '-c:v', 'libwebp', '-quality', '80', join(out, 'emotes.webp')]);
  run('montage', [join(temp, 'sheet.png'), '-geometry', '+0+0', join(out, 'sheet.png')]);
  await page.goto(`${url}/tools/emotes.html?light=${opt('light', 'dark')}`);
  await page.waitForFunction(() => document.body.dataset.ready, null, { timeout: 60000 });
}
const FPS = 15;
const films = [];
let i = 0;
for (const [name, emote, secs, killer] of TAKES) {
  const actor = killer ?? who[i++ % who.length];
  if (only.length && !only.includes(name)) continue;
  const dir = join(temp, name);
  mkdirSync(dir);
  const n = await page.evaluate((t) => window.begin(t), { who: actor, emote, secs, lantern: args.includes('--lantern') && !killer, fps: FPS, aim: name === 'point' ? 0.5 : 0, tilt: name === 'point' ? -0.12 : 0, wide: 300, tall: 330 });
  for (let f = 0; f < n; f++) writeFileSync(join(dir, `${String(f).padStart(3, '0')}.jpg`), Buffer.from((await page.evaluate(() => window.next())).split(',')[1], 'base64'));
  // Ten frames from the start of the emote to the end.
  const pick = Array.from({ length: 9 }, (_, k) => join(dir, `${String(Math.min(n - 1, Math.round(FPS * 0.45 + (k / 8) * (n - 1 - FPS * 0.9)))).padStart(3, '0')}.jpg`));
  run('montage', [...pick, '-tile', '9x1', '-geometry', '+2+2', '-background', '#111', join(out, `${name}.jpg`)]);
  films.push({ dir, n, killer });
}
await browser.close();
const gif = (name, films, wide, across) => {
  if (!films.length) return;
  const tall = wide * 1.1;
  const inputs = films.flatMap(({ dir }) => ['-framerate', String(FPS), '-stream_loop', '4', '-t', '5.6', '-i', join(dir, '%03d.jpg')]);
  const cells = films.map((_, k) => `[${k}]scale=${wide}:${tall}[v${k}]`).join(';');
  const layout = films.map((_, k) => `${(k % across) * wide}_${Math.floor(k / across) * tall}`).join('|');
  const joined = films.length > 1 ? `${films.map((_, k) => `[v${k}]`).join('')}xstack=inputs=${films.length}:layout=${layout}:fill=black` : '[v0]null';
  run('ffmpeg', ['-y', '-v', 'error', ...inputs, '-frames:v', String(Math.round(5.6 * FPS)), '-filter_complex', `${cells};${joined},split[a][b];[a]palettegen=max_colors=112[p];[b][p]paletteuse=dither=bayer:bayer_scale=4`, join(out, name)]);
};
if (args.includes('--gif')) {
  gif('emotes.gif', films.filter((f) => !f.killer), 200, 4);
  gif('killers.gif', films.filter((f) => f.killer), 280, 3);
}
rmSync(temp, { recursive: true, force: true });
process.exit(0);
