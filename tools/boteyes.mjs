/**
 * What a match looks like through a bot's own eyes, as strips of pictures, and path pictures as PNG.
 *   node tools/boteyes.mjs <out dir> [--role survivor|killer|traitor] [--map 7] [--seed 3] [--shots 24] [--every 1.5] [--skip 20]
 *   node tools/boteyes.mjs --svg <dir>     turns every match-*.svg from tools/botlab.mjs into a PNG
 * Pictures share the graphics card: flock -s /tmp/hungry-totem-gpu-gate.lock true && flock /tmp/hungry-totem-gpu-0.lock node tools/boteyes.mjs ...
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { serve } from './serve.mjs';

const args = process.argv.slice(2);
const opt = (name, other) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : other);
const { chromium } = createRequire('/usr/local/lib/node_modules/')('playwright');
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=vulkan', '--enable-features=Vulkan', '--ignore-gpu-blocklist', '--mute-audio'] });

if (args.includes('--svg')) {
  const dir = resolve(opt('svg'));
  const page = await browser.newPage({ viewport: { width: 1400, height: 1400 } });
  for (const f of readdirSync(dir).filter((f) => f.endsWith('.svg'))) {
    await page.goto(`file://${join(dir, f)}`);
    await page.screenshot({ path: join(dir, f.replace('.svg', '.png')), clip: { x: 0, y: 0, width: 1400, height: 1400 } });
  }
  await browser.close();
  process.exit(0);
}

const out = resolve(args[0]);
mkdirSync(out, { recursive: true });
const role = opt('role', 'survivor');
const dist = mkdtempSync(join(tmpdir(), 'totem-eyes-'));
// Somebody else may be building this very moment.
for (let tries = 0; ; tries++) {
  const made = spawnSync('npx', ['vite', 'build', '--outDir', dist, '--emptyOutDir', '--logLevel', 'error'], { encoding: 'utf8' });
  if (!made.status) break;
  if (tries > 30) { console.log('BUILD FAILED', made.stdout, made.stderr); process.exit(1); }
  spawnSync('sleep', ['5']);
}
const url = await serve(dist);
const page = await browser.newPage({ viewport: { width: 1120, height: 630 } });
page.on('pageerror', (e) => console.log('PAGE ERROR', e.message));
await page.goto(`${url}/?test&map=${opt('map', '7')}&seed=${opt('seed', '3')}`);
await page.waitForFunction(() => window.game);
await page.waitForTimeout(1200);
await page.click('#practice');
await page.click(`[data-role=${role}]`);
await page.waitForFunction(() => window.game().session?.world.phase === 'play' && window.game().view.ready, null, { timeout: 120000 });
await page.evaluate(() => {
  // Someone else holds the mouse from here on.
  const { session, controls } = window.game();
  const tick = session.tick.bind(session);
  const me = session.game.world.players[session.me];
  session.tick = () => {
    const input = session.bots.think(me);
    controls.yaw = input.yaw;
    controls.pitch = input.pitch;
    tick(input);
  };
});
const time = () => page.evaluate(() => window.game().session.game.world.time);
let next = (await time()) + Number(opt('skip', 0));
const shots = [];
for (let i = 0; i < Number(opt('shots', 24)); i++) {
  await page.waitForFunction((t) => window.game().session.game.world.time >= t || window.game().session.game.world.phase === 'over', next, { timeout: 240000, polling: 30 });
  next += Number(opt('every', 1.5));
  const now = await page.evaluate(() => {
    const { game, bots, me } = window.game().session;
    const p = game.world.players[me];
    const mind = bots.mind(me);
    const k = game.killer;
    return { t: game.world.time, phase: game.world.phase, mood: p.status !== 'up' ? p.status : p.limp > 0 ? 'knocked over' : mind?.mood ?? '', far: Math.round(Math.hypot(k.x - p.x, k.z - p.z)) };
  });
  const file = join(dist, `eye-${i}.png`);
  await page.screenshot({ path: file });
  const label = `${Math.floor(now.t / 60)}:${String(Math.floor(now.t % 60)).padStart(2, '0')}.${Math.floor((now.t * 10) % 10)}  ${now.mood}${role === 'killer' ? '' : `  killer ${now.far} m`}`;
  shots.push('-label', label, file);
  if (now.phase === 'over') break;
}
const name = join(out, `eyes-${role}-${opt('map', '7')}-${opt('seed', '3')}.jpg`);
spawnSync('montage', [...shots, '-geometry', '480x270+4+4', '-tile', '4x', '-background', '#111', '-fill', '#eee', '-pointsize', '15', '-quality', '86', name], { stdio: 'inherit' });
console.log('saved', name);
await browser.close();
rmSync(dist, { recursive: true, force: true });
process.exit(0);
