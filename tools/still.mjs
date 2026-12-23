/**
 * The photographs behind the home screen, taken of the live scene itself: `node tools/still.mjs` after `npx vite build`.
 * One for each person you can be, each in the four shapes that index.html asks for. Run it again whenever the home scene, a body,
 * the totem, the light or the sky has changed. `--check` takes a few and says how far they are from the ones in public/art.
 * `--dist <folder>`: a build somewhere else. Needs Chrome, a graphics card, Playwright and cwebp.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { serve } from './serve.mjs';

const { chromium } = createRequire('/usr/local/lib/node_modules/')('playwright');
const args = process.argv.slice(2);
const check = args.includes('--check');
const dist = args.includes('--dist') ? args[args.indexOf('--dist') + 1] : 'dist';
const ART = new URL('../public/art/', import.meta.url).pathname;
/** Name, window, sharpness, quality, and the kind of machine it is for. Phones and weak ones draw a simpler scene, so theirs is a photograph of that. */
const SHOTS = [
  ['wide', [1920, 873], 1.5, 80, ''], ['plain', [1440, 655], 1, 80, '&quality=low'], ['tall', [540, 1170], 1.5, 80, 'phone'],
];
const looks = check ? [0, 5] : [0, 1, 2, 3, 4, 5, 6, 7];
const url = await serve(dist);
const work = mkdtempSync(join(tmpdir(), 'still-'));
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--ignore-gpu-blocklist', '--mute-audio', '--use-angle=vulkan', '--enable-features=Vulkan'] });
let worst = 0;
const sizes = [];
async function shape([name, [width, height], sharp, quality, how]) {
  const phone = how === 'phone';
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: sharp, isMobile: phone, hasTouch: phone });
  for (const look of looks) {
    const page = await context.newPage();
    page.on('pageerror', (e) => { console.error('page error', e.message); process.exitCode = 1; });
    await page.addInitScript((n) => { localStorage.setItem('look', String(n)); }, look);
    // `hold`: stage.ts stops at the first moment.
    await page.goto(`${url}/?test&hold${phone ? '' : how}`);
    await page.addStyleTag({ content: 'body > :not(canvas#view) { visibility: hidden !important; } body *:not(canvas#view) { visibility: hidden !important; } canvas#view { visibility: visible !important; }' });
    await page.waitForFunction(() => document.body.dataset.stage === 'menu', null, { timeout: 60000 });
    await page.waitForTimeout(150);
    const png = join(work, `${name}-${look}.png`);
    await page.screenshot({ path: png });
    await page.close();
    const file = join(ART, `home-${name}-${look}.webp`);
    if (check) {
      const old = join(work, `${name}-${look}-old.png`);
      execFileSync('magick', [file, old]);
      let out = '';
      try { out = execFileSync('compare', ['-metric', 'RMSE', old, png, 'null:'], { stdio: ['ignore', 'pipe', 'pipe'] }).toString(); } catch (e) { out = String(e.stderr); }
      const off = Number(/\(([\d.e-]+)\)/.exec(out)?.[1] ?? (/^0 /.test(out) || out === '' ? 0 : 1));
      worst = Math.max(worst, off);
      console.log(`home-${name}-${look}: ${(off * 100).toFixed(2)}% off`);
      continue;
    }
    execFileSync('cwebp', ['-quiet', '-m', '6', '-sharp_yuv', '-q', String(quality), png, '-o', file]);
    sizes.push([`${name}-${look}`, statSync(file).size]);
    if (name === 'wide') {
      const small = join(ART, `home-half-${look}.webp`);
      execFileSync('cwebp', ['-quiet', '-m', '6', '-sharp_yuv', '-q', '80', '-resize', '1440', '0', png, '-o', small]);
      sizes.push([`half-${look}`, statSync(small).size]);
    }
    // The blur that is there before anything else: in the page itself.
    if (look === 0 && name !== 'plain') {
      const tiny = join(work, `${name}-tiny.webp`);
      execFileSync('cwebp', ['-quiet', '-m', '6', '-q', '40', '-resize', name === 'tall' ? '12' : '28', '0', png, '-o', tiny]);
      const page = new URL('../index.html', import.meta.url).pathname;
      const mark = name === 'tall' ? /(#scene \{ background-image: url\(")[^"]+/ : /(#scene \{ background: url\(")[^"]+/;
      writeFileSync(page, readFileSync(page, 'utf8').replace(mark, `$1data:image/webp;base64,${readFileSync(tiny).toString('base64')}`));
    }
  }
  await context.close();
}
try { await Promise.all(SHOTS.map(shape)); } finally { await browser.close(); rmSync(work, { recursive: true, force: true }); }
for (const [name, size] of sizes.sort()) console.log(name, `${(size / 1024).toFixed(0)} KB`);
if (check && worst > 0.02) { console.error('The home screen has changed: run node tools/still.mjs'); process.exitCode = 1; }
process.exit();
