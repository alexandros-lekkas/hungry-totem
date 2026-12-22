/**
 * Films real matches through somebody's own eyes and writes down what breaks the spell.
 *   node tools/spell.mjs --dist DIR --nav nav.mjs --out DIR [--role survivor|killer|traitor] [--look clown] [--map 7] [--seed 3]
 *                        [--from 40,120] [--for 30] [--fps 15] [--third] [--watch] [--wide 960]
 * A computer player is behind the eyes, so the same match can be filmed again after a change. `--from` jumps ahead by the rules
 * alone; several starts in one run play on in the same match. For each start: NAME.mp4, NAME.jsonl (a line a frame), NAME-N.jpg
 * (two pictures a second, with the time), and the faults found by numbers in NAME.txt.
 * Runs inside gpu-turn. `spell-read.mjs` works on the .jsonl without a browser.
 */
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { ownClock } from './clock.mjs';
import { read } from './spell-read.mjs';
import { serve } from './serve.mjs';

const args = process.argv.slice(2);
const opt = (name, other) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : other);
const [role, look, map, seed] = [opt('role', 'survivor'), opt('look'), opt('map', '7'), opt('seed', '3')];
const fps = Number(opt('fps', 15));
const long = Number(opt('for', 30));
const wide = Number(opt('wide', 960));
const out = resolve(opt('out', 'out'));
const title = opt('name', `${role}-${map}${args.includes('--third') ? '-third' : ''}`);
mkdirSync(out, { recursive: true });

/** In the page: a computer player plays for you, and every drawn frame leaves a row of numbers. */
const eyes = (third) => {
  const g = window.game();
  const { view, session, controls } = g;
  const { world } = session;
  // What is drawn is a copy between two ticks; the rules have their own.
  const real = session.game.world;
  view.fit.update = () => {};
  const { renderer, scene, post, camera } = view;
  const [render, draw] = [renderer.render.bind(renderer), post?.draw.bind(post)];
  renderer.render = (...a) => (window.film.skip ? scene.updateMatrixWorld() : render(...a));
  if (post) post.draw = (...a) => { if (!window.film.skip) draw(...a); };
  if (third) controls.setFirst(false);
  let yaw = controls.yaw;
  let pitch = 0.05;
  controls.read = () => {
    const input = session.bots.think(real.players[session.me]);
    // A person's eyes follow what a computer decides at once.
    yaw += Math.atan2(Math.sin(input.yaw - yaw), Math.cos(input.yaw - yaw)) * 0.3;
    pitch += ((input.pitch || 0.04) - pitch) * 0.2;
    controls.yaw = yaw;
    controls.pitch = pitch;
    return { ...input, first: controls.first };
  };
  const heard = [];
  const take = session.takeEvents.bind(session);
  session.takeEvents = () => { const list = take(); for (const e of list) heard.push(e.type === 'sound' ? `${e.name}@${e.x?.toFixed(0)},${e.z?.toFixed(0)}` : `${e.type}:${e.text ?? e.why ?? ''}`); return list; };
  const V = camera.position.constructor;
  const at = new V();
  const r = (v) => Math.round(v * 1000) / 1000;
  const onScreen = (o) => { at.copy(o); const p = at.applyMatrix4(camera.matrixWorldInverse); const z = -p.z; p.applyMatrix4(camera.projectionMatrix); return z > 0.1 && Math.abs(p.x) < 1.05 && Math.abs(p.y) < 1.05 ? z : 0; };
  window.eyes = {
    /** Rules only, nothing drawn, until this time of the match. */
    jump(until) {
      for (let i = 0; i < 400; i++) {
        if (real.phase !== 'play' || real.time >= until) return false;
        session.tick(session.bots.think(real.players[session.me]));
      }
      session.takeEvents();
      return true;
    },
    row() {
      const people = view.people.map((who, i) => {
        const p = world.players[i];
        const foot = [11, 12].map((b) => who.bones[b].getWorldPosition(new V()));
        const head = who.bones[2].getWorldPosition(new V());
        return { shown: who.root.visible && !who.first, see: onScreen(head), role: p.role[0], status: p.status, pose: p.pose, limp: r(p.limp), hiding: p.hiding, held: p.heldBy, carry: p.carry, speed: r(p.speed), ground: p.grounded,
          at: [r(who.root.position.x), r(who.root.position.y), r(who.root.position.z)], p: [r(p.x), r(p.y), r(p.z)], yaw: r(p.yaw), head: head.toArray().map(r), feet: foot.map((f) => f.toArray().map(r)), emote: p.emote };
      });
      const thing = (o, i, list) => ({ shown: o.visible && !(o.userData.gone), see: onScreen(o.position), at: o.position.toArray().map(r), kind: list[i].kind, holder: list[i].holder });
      const c = camera.position;
      const hud = [...document.querySelectorAll('#hud *')].filter((e) => !e.children.length && e.textContent.trim() && e.checkVisibility({ opacityProperty: true, visibilityProperty: true })).map((e) => e.textContent.trim().slice(0, 60));
      const info = renderer.info;
      return { t: r(world.time), phase: world.phase, blood: world.bloodMoon, sailing: r(world.sailing), me: session.me, cam: [r(c.x), r(c.y), r(c.z)], look: [r(controls.yaw), r(controls.pitch)], people,
        items: view.items.map((o, i) => thing(o, i, world.items)), props: view.props.map((o, i) => thing(o, i, world.props)).filter((o) => o.see && o.see < 30),
        beasts: view.creatures.animals.filter((a) => a.shown && onScreen(a)).map((a) => ({ id: view.creatures.animals.indexOf(a), kind: a.kind, state: a.state, at: [r(a.x), r(a.y), r(a.z)], yaw: r(a.yaw), see: r(onScreen(a)) })),
        hud, heard: heard.splice(0), programs: info.programs?.length, textures: info.memory.textures, geometries: info.memory.geometries, triangles: info.render.triangles };
    },
  };
};

const url = await serve(resolve(opt('dist')));
const { chromium } = createRequire('/usr/local/lib/node_modules/')('playwright');
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=vulkan', '--enable-features=Vulkan', '--ignore-gpu-blocklist', '--mute-audio'] });
const page = await browser.newPage({ viewport: { width: wide, height: Math.round((wide * 9) / 16) } });
page.setDefaultTimeout(180000);
const errors = new Set();
page.on('pageerror', (e) => errors.add(`PAGE ${(e.stack ?? e.message).slice(0, 300)}`));
page.on('console', (m) => m.type() === 'error' && !/404/.test(m.text()) && errors.add(`CONSOLE ${m.text().slice(0, 300)}`));
await page.addInitScript(ownClock);
await page.goto(`${url}/?test&map=${map}&seed=${seed}`);
await page.waitForFunction(() => window.game);
await page.waitForTimeout(1500);
await page.evaluate(([role, look]) => {
  document.querySelector('#practice').click();
  document.querySelector(`[data-role=${role}]`).click();
  // This killer has to be chosen before the bodies are made.
  const dress = () => { const { session } = window.game(); if (session) session.world.killerLook = session.game.world.killerLook = look; else setTimeout(dress, 0); };
  if (look) dress();
}, [role, look]);
await page.waitForFunction(() => { const g = window.game(); return g.session?.world.phase !== undefined && g.view.ready && g.view.people.length > 0; }, null, { polling: 200 });
await page.waitForTimeout(2500);
await page.evaluate(() => { const w = window.game().session.game.world; if (w.phase === 'reveal') w.time = 5.8; });
await page.waitForFunction(() => window.game().session.world.phase === 'play' && document.getElementById('card').hidden, null, { polling: 100 });
await page.evaluate(() => window.film.start());
await page.evaluate(eyes, args.includes('--third'));

const nav = await import(resolve(opt('nav')));
for (const from of String(opt('from', '2')).split(',').map(Number)) {
  while (await page.evaluate((t) => window.eyes.jump(t), from - 1));
  // Hair, camera and shadows settle.
  for (let i = 0; i < 15; i++) await page.evaluate((d) => window.film.frame(4, d), i > 12);
  const name = `${title}-${from}`;
  const temp = mkdtempSync(join(tmpdir(), 'spell-'));
  const film = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(fps), '-i', '-', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p', join(out, `${name}.mp4`)], { stdio: ['pipe', 'inherit', 'inherit'] });
  const rows = [];
  for (let i = 0; i < long * fps; i++) {
    const row = await page.evaluate((steps) => { const a = window.film.real.now(); window.film.frame(steps); const b = window.film.real.now(); return { ...window.eyes.row(), took: Math.round(b - a) }; }, 60 / fps);
    rows.push(row);
    const shot = await page.screenshot({ type: 'jpeg', quality: 90 });
    if (!film.stdin.write(shot)) await new Promise((done) => film.stdin.once('drain', done));
    if (i % Math.round(fps / 2) === 0) writeFileSync(join(temp, `${String(i).padStart(5, '0')}.jpg`), shot);
    if (row.phase === 'over' && rows.at(-Math.round(fps * 12))?.phase === 'over') break;
  }
  film.stdin.end();
  await new Promise((done) => film.on('close', done));
  writeFileSync(join(out, `${name}.jsonl`), rows.map((r) => JSON.stringify(r)).join('\n'));
  writeFileSync(join(out, `${name}.txt`), [...errors, ...read(rows, nav, Number(map), fps)].join('\n'));
  sheets(temp, name, rows);
  rmSync(temp, { recursive: true, force: true });
  console.log(name, `${rows.length} frames, match time ${rows[0].t} to ${rows.at(-1).t}, ${rows.at(-1).phase}`);
  if (rows.at(-1).phase !== 'play') break;
}
await browser.close();
process.exit(0);

/** Twenty pictures on each sheet, the time of the match on each. */
function sheets(temp, name, rows) {
  const step = Math.round(fps / 2);
  const all = rows.map((r, i) => [i, r.t]).filter(([i]) => i % step === 0);
  for (let n = 0; n * 20 < all.length; n++) {
    const list = all.slice(n * 20, n * 20 + 20).flatMap(([i, t]) => ['-label', `${t.toFixed(1)}`, join(temp, `${String(i).padStart(5, '0')}.jpg`)]);
    spawnSync('montage', [...list, '-resize', '480x', '-tile', '4x', '-geometry', '+2+2', '-background', '#111', '-fill', '#ddd', '-quality', '82', join(out, `${name}-${n + 1}.jpg`)]);
  }
}
