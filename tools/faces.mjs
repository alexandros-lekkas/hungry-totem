/**
 * Films what shows on faces. node tools/faces.mjs [--out dir] [--set first] [--light fire|dark|lantern|moon] [--away 5] [--secs 4] [--size 240] [--room 1]
 * Gives one strip of frames for each reaction, one GIF of all of them, and strips.json with who and what is where.
 *   --set first|people|emotes|killers|rest, or --takes 0:killer,5:joy
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { serve } from './serve.mjs';

const args = process.argv.slice(2);
const opt = (name, other) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : other);
if (!process.env.SHOOT_LOCKED) process.exit(spawnSync(join(process.env.HOME, '.local/share/totem-climb/gpu-turn'), [process.execPath, ...process.argv.slice(1)], { stdio: 'inherit' }).status ?? 1);
const SETS = {
  first: '6:killer,0:hit,2:falling,1:tired,3:cold,7:heavy,5:won,4:shock',
  people: '6:killer,0:scream,4:hit,2:falling,1:tired,3:cold,7:heavy,5:joy,0:shock,6:relief,2:totem,4:left',
  emotes: '0:wave,1:point,2:come,3:hush,4:thumb,5:shiver,6:sit,7:dance',
  killers: 'fisherman:sees,clown:sees,hermit:sees,fisherman:swing,clown:stunned,hermit:stunned',
  rest: '0:calm,1:calm,2:calm,3:calm,4:calm,5:calm,6:calm,7:calm',
  hunters: 'fisherman:calm,clown:calm,hermit:calm,fisherman:sees,clown:swing,hermit:swing',
  more: '1:hiding,3:won,6:talk,5:ghost',
};
const takes = (opt('takes') ?? SETS[opt('set', 'first')]).split(',').map((t) => t.split(':'));
const [FPS, secs, size] = [Number(opt('fps', 15)), Number(opt('secs', 4)), Number(opt('size', 240))];
const out = resolve(opt('out', 'out'));
mkdirSync(out, { recursive: true });
const temp = mkdtempSync(join(tmpdir(), 'totem-faces-'));
const dist = join(temp, 'dist');
const code = `import('vite').then(({build})=>build({configFile:false,logLevel:'error',build:{target:'es2023',outDir:${JSON.stringify(dist)},emptyOutDir:true,rollupOptions:{input:'tools/feelings.html'}}})).catch(e=>{console.error(e.message);process.exit(1)})`;
for (let n = 0; ; n++) {
  const b = spawnSync(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8' });
  if (!b.status) break;
  if (n > 5) { console.log('BUILD FAILED', b.stderr.slice(0, 900)); process.exit(1); }
  spawnSync('sleep', ['5']);
}
const run = (cmd, a) => { const x = spawnSync(cmd, a, { encoding: 'utf8' }); if (x.status !== 0) console.log(cmd, x.status, x.signal, x.stderr.slice(-400)); };
const url = await serve(dist);
const { chromium } = createRequire('/usr/local/lib/node_modules/')('playwright');
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=vulkan', '--enable-features=Vulkan', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 640, height: 640 } });
page.on('pageerror', (e) => console.log('PAGE ERROR', e.stack?.slice(0, 500)));
page.on('console', (m) => m.type() === 'error' && console.log('CONSOLE', m.text().slice(0, 400)));
await page.goto(`${url}/tools/feelings.html?light=${opt('light', 'fire')}`);
await page.waitForFunction(() => document.body.dataset.ready, null, { timeout: 60000 });
// Chrome restarts its graphics process a moment after launch.
await page.waitForTimeout(3000);
await page.reload();
await page.waitForFunction(() => document.body.dataset.ready, null, { timeout: 60000 });
const films = [];
for (const [who, what] of takes) {
  const dir = join(temp, `${films.length}`);
  mkdirSync(dir);
  const n = await page.evaluate((t) => window.begin(t), { who, what, secs, fps: FPS, wide: size, tall: size, away: Number(opt('away', 0)), room: Number(opt('room', 1)), yaw: Number(opt('yaw', 0.1)), bare: args.includes('--bare') });
  for (let f = 0; f < n; f++) writeFileSync(join(dir, `${String(f).padStart(3, '0')}.jpg`), Buffer.from((await page.evaluate(() => window.next())).split(',')[1], 'base64'));
  const pick = Array.from({ length: 8 }, (_, k) => join(dir, `${String(Math.min(n - 1, Math.round(FPS * 0.5 + (k / 7) * (n - 1 - FPS * 0.6)))).padStart(3, '0')}.jpg`));
  run('montage', [...pick, '-tile', '8x1', '-geometry', '+2+2', '-background', '#111', join(out, `strip-${String(films.length + 1).padStart(2, '0')}.jpg`)]);
  films.push(dir);
}
await browser.close();
const across = Number(opt('across', 4));
const layout = films.map((_, k) => `${(k % across) * size}_${Math.floor(k / across) * size}`).join('|');
const joined = films.length > 1 ? `${films.map((_, k) => `[${k}]`).join('')}xstack=inputs=${films.length}:layout=${layout}:fill=black` : '[0]null';
const name = `${opt('name', opt('set', 'first'))}.gif`;
run('ffmpeg', ['-y', '-v', 'error', ...films.flatMap((d) => ['-framerate', String(FPS), '-i', join(d, '%03d.jpg')]), '-filter_complex', `${joined},split[a][b];[a]palettegen=max_colors=${opt('colors', 128)}[p];[b][p]paletteuse=dither=bayer:bayer_scale=4`, join(out, name)]);
run('montage', [...films.map((_, i) => join(out, `strip-${String(i + 1).padStart(2, '0')}.jpg`)), '-tile', '1x', '-geometry', '+0+2', '-background', '#111', join(out, 'strips.jpg')]);
// The same film with all its colours: a GIF's 256 lose the rarer skins.
run('ffmpeg', ['-y', '-v', 'error', ...films.flatMap((d) => ['-framerate', String(FPS), '-i', join(d, '%03d.jpg')]), '-filter_complex', joined, '-crf', '10', '-pix_fmt', 'yuv444p', join(out, name.replace('.gif', '.mp4'))]);
writeFileSync(join(out, 'strips.json'), JSON.stringify(takes));
console.log(join(out, name), `${(statSync(join(out, name)).size / 1e6).toFixed(1)} MB`);
rmSync(temp, { recursive: true, force: true });
process.exit(0);
