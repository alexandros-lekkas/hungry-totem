/**
 * Films the faces that pop up in a real match: computer players play every seat, yours too, and only the seconds round a face are
 * drawn and kept. node tools/react-film.mjs [--dist dir] [--out dir] [--seed 3] [--map 7] [--clips 4] [--most 60: seconds it may take] [--phone] [--role killer] [--not joy]
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { serve } from './serve.mjs';

const args = process.argv.slice(2);
const opt = (name, other) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : other);
if (!process.env.SHOOT_LOCKED) process.exit(spawnSync(join(process.env.HOME, '.local/share/totem-climb/gpu-turn'), [process.execPath, ...process.argv.slice(1)], { stdio: 'inherit' }).status ?? 1);
// film.mjs has the clock, and films as soon as it is loaded.
const ownClock = readFileSync(new URL('./film.mjs', import.meta.url), 'utf8').match(/const ownClock = (\(\) => \{[\s\S]*?\n\});/)[1];
const out = resolve(opt('out', 'out'));
const frames = join(out, 'frames');
rmSync(frames, { recursive: true, force: true });
mkdirSync(frames, { recursive: true });
const phone = args.includes('--phone');
const FPS = 20;
const { chromium } = createRequire('/usr/local/lib/node_modules/')('playwright');
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=vulkan', '--enable-features=Vulkan', '--ignore-gpu-blocklist', '--mute-audio'] });
try {
  const page = await browser.newPage(phone ? { viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1.5 } : { viewport: { width: 1280, height: 720 } });
  page.on('pageerror', (e) => console.log('PAGE ERROR', e.stack?.slice(0, 500)));
  await page.addInitScript(`(${ownClock})()`);
  await page.goto(`${await serve(resolve(opt('dist', 'dist')))}/?test&map=${opt('map', '7')}&seed=${opt('seed', '3')}`);
  await page.waitForFunction(() => window.game);
  await page.waitForTimeout(1500);
  await page.evaluate((role) => { document.querySelector('#practice').click(); document.querySelector(`[data-role=${role}]`).click(); }, opt('role', 'survivor'));
  await page.waitForFunction(() => window.game().session?.world.phase === 'play' && document.getElementById('card').hidden, null, { timeout: 90000 });
  await page.evaluate(() => {
    const g = window.game();
    const { view, session, controls } = g;
    const { renderer, scene, post } = view;
    const [render, draw] = [renderer.render.bind(renderer), post?.draw.bind(post)];
    // Only the match is skipped: a face is drawn at its own times, and would come up empty.
    renderer.render = (...a) => (window.film.skip && a[0] === scene ? scene.updateMatrixWorld() : render(...a));
    if (post) post.draw = (...a) => { if (!window.film.skip) draw(...a); };
    let yaw = controls.yaw;
    controls.read = () => {
      const input = session.bots.think(session.game.world.players[0]);
      yaw += Math.atan2(Math.sin(input.yaw - yaw), Math.cos(input.yaw - yaw)) * 0.07;
      controls.yaw = yaw;
      controls.pitch = 0.08;
      return { ...input, first: false, here: true };
    };
    const { sim = session.game } = {};
    const gap = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
    /** Something may be about to happen. */
    window.near = () => {
      const { players, items } = sim.world;
      const [me] = players;
      const k = players.find((p) => p.role === 'killer');
      return me.deal === 1 || me.deal === 2 || (me.status === 'up' && gap(k, me) < 13) || players.some((p) => p !== k && p !== me && p.hp === 1 && p.status === 'up' && gap(p, k) < 4)
        || players.some((p) => p.carry >= 0 && ['battery', 'propeller', 'fuel can'].includes(items[p.carry]?.kind) && gap(p, g.boat) < 7) || players.some((p) => p.hold > 2.4 && p !== k);
    };
    window.film.start();
  });
  const from = Date.now();
  const clips = [];
  let shot = 0;
  while (clips.length < Number(opt('clips', 4)) && Date.now() - from < Number(opt('most', 60)) * 1000) {
    // On to where it gets interesting, without drawing.
    const over = await page.evaluate(() => { for (let i = 0; i < 60; i++) { window.film.skip = true; window.film.step(50); if (window.game().session.world.phase !== 'play') return true; if (window.near() && !window.game().reactions.now) return false; } return undefined; });
    if (over) break;
    if (over === undefined) continue;
    const first = shot;
    let [face, end] = ['', 90];
    for (let n = 0; n < end; n++) {
      const what = await page.evaluate((steps) => { window.film.frame(steps); const r = window.game().reactions.now; return window.game().session.world.phase === 'play' ? r?.what ?? '' : 'over'; }, 60 / FPS);
      if (what === 'over') break;
      if (what && !face) { face = what; end = n + FPS * 2.4; }
      await page.screenshot({ path: join(frames, `${String(shot++).padStart(4, '0')}.jpg`), type: 'jpeg', quality: 92 });
    }
    if (!face || opt('not', '').split(',').includes(face)) { shot = first; continue; }
    // Only a second and a half of what led up to it.
    const at = shot - Math.round(FPS * 2.4) - Math.round(FPS * 1.5);
    if (at > first) { for (let i = at; i < shot; i++) renameSync(join(frames, `${String(i).padStart(4, '0')}.jpg`), join(frames, `${String(i - at + first).padStart(4, '0')}.jpg`)); shot -= at - first; }
    clips.push(`${face} (${((shot - first) / FPS).toFixed(1)} s)`);
  }
  for (let i = shot; i < shot + 400; i++) rmSync(join(frames, `${String(i).padStart(4, '0')}.jpg`), { force: true });
  console.log(`${clips.length} faces in ${await page.evaluate(() => Math.round(window.game().session.world.time))} s of the match:`, clips.join(', '));
  const name = join(out, opt('name', 'match'));
  spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', join(frames, '%04d.jpg'), '-c:v', 'libx264', '-crf', '23', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', `${name}.mp4`]);
  const pick = Array.from({ length: 16 }, (_, k) => join(frames, `${String(Math.floor((k / 16) * shot)).padStart(4, '0')}.jpg`));
  spawnSync('montage', [...pick, '-tile', '4x', '-geometry', '640x+3+3', '-background', 'black', `${name}-strip.jpg`]);
  console.log(`${name}.mp4`);
} finally { await browser.close(); }
if (!args.includes('--keep')) rmSync(frames, { recursive: true, force: true });
process.exit(0);
