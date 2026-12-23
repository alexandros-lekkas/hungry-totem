/**
 * Playing the killer, one move at a time, and films of a hunt through his eyes. The game stands still between moves.
 *   node tools/hunter.mjs open --port 4501 --killer clown,hermit [--seed 3] [--map 7] [--dist dir] [--out dir] [--minutes 5]
 *     one game for each killer named, on port 4501, 4502 and so on
 *   node tools/hunter.mjs do 4501 "w+shift 3; turn 40; click; wait 1; e; f"      moves, then says where the picture is
 *   node tools/hunter.mjs film --killer clown [--seed 3] [--map 7] [--dist dir] [--out dir]
 * Moves: any of w a s d shift space e f g q(grab) tab joined with +, and for how many seconds; turn DEGREES (right is plus);
 * look DEGREES (down is plus); click [times]; wait SECONDS. Start `open` and `film` through ~/.local/share/totem-climb/gpu-turn.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { serve } from './serve.mjs';

const args = process.argv.slice(2);
const opt = (name, other) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : other);
const mode = args[0];

if (mode === 'do') {
  const r = await fetch(`http://127.0.0.1:${args[1]}/`, { method: 'POST', body: args[2] }).catch(() => undefined);
  console.log(r ? await r.text() : 'The game is closed.');
  process.exit(0);
}

const killers = opt('killer', 'fisherman').split(',');
const home = resolve(opt('out', join(process.env.HOME, '.local/share/totem-climb/hunter', mode)));
mkdirSync(home, { recursive: true });
let made = opt('dist');
if (!made) {
  made = join(mkdtempSync(join(tmpdir(), 'totem-hunter-')), 'dist');
  const b = spawnSync('npx', ['vite', 'build', '--outDir', made, '--emptyOutDir', '--logLevel', 'error'], { encoding: 'utf8' });
  if (b.status) { console.log('BUILD FAILED', b.stderr.slice(-800)); process.exit(1); }
}
const clock = /const ownClock = (\(\) => \{[\s\S]*?\n\});/.exec(readFileSync(new URL('./film.mjs', import.meta.url), 'utf8'))[1];
const [W, H] = mode === 'film' ? [832, 468] : [960, 540];
const url = await serve(resolve(made));
const { chromium } = createRequire('/usr/local/lib/node_modules/')('playwright');
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=vulkan', '--enable-features=Vulkan', '--ignore-gpu-blocklist', '--mute-audio'] });
const quit = async (code = 0) => { await browser.close().catch(() => {}); if (!opt('dist')) rmSync(resolve(made, '..'), { recursive: true, force: true }); process.exit(code); };

/** A new match in its own window, with empty stores, as for somebody who has never played. */
async function begin(killer) {
const page = await (await browser.newContext({ viewport: { width: W, height: H } })).newPage();
page.setDefaultTimeout(180000);
page.on('pageerror', (e) => console.log('PAGE', (e.stack ?? e.message).slice(0, 400)));
await page.addInitScript(`(${clock})()`);
await page.goto(`${url}/?test&map=${opt('map', '7')}&seed=${opt('seed', '3')}`);
await page.waitForFunction(() => window.game);
await page.waitForTimeout(1500);
await page.evaluate((look) => {
  document.querySelector('#practice').click();
  document.querySelector('[data-role=killer]').click();
  const dress = () => { const { session } = window.game(); if (session) session.world.killerLook = session.game.world.killerLook = look; else setTimeout(dress, 0); };
  dress();
}, killer);
await page.waitForFunction(() => { const g = window.game(); return g.session?.world.phase !== undefined && g.view.ready && g.view.people.length > 0; }, null, { polling: 200 });
await page.waitForTimeout(2500);
// What a newcomer reads before the match.
if (mode === 'open') { mkdirSync(join(home, killer), { recursive: true }); await page.screenshot({ path: join(home, killer, 'card.jpg'), type: 'jpeg', quality: 85 }); }
await page.evaluate(() => {
  const { view, session, controls } = window.game();
  const sim = session.game;
  view.keepUp = () => {};
  view.sharp = 1;
  view.resize();
  const { renderer, scene, post } = view;
  const [render, draw] = [renderer.render.bind(renderer), post?.draw.bind(post)];
  renderer.render = (...a) => (window.film.skip ? scene.updateMatrixWorld() : render(...a));
  if (post) post.draw = (...a) => { if (!window.film.skip) draw(...a); };
  const me = () => sim.world.players[0];
  // What happened, for the numbers.
  const n = (window.tally = { sight: 0, hit: 0, down: 0, hits: 0, downs: 0, misses: 0, tricks: 0, empty: 0, last: 6, trick: 0, hp: [] });
  const tick = session.tick.bind(session);
  session.tick = (input) => {
    tick(input);
    const w = sim.world, p = me();
    if (w.phase !== 'play') return;
    n.last = Math.max(n.last, 6);
    const live = () => { n.empty = Math.max(n.empty, w.time - n.last); n.last = w.time; };
    for (const q of w.players) {
      if (q === p) continue;
      const d = Math.hypot(q.x - p.x, q.z - p.z);
      const off = Math.abs(Math.atan2(Math.sin(Math.atan2(q.x - p.x, q.z - p.z) - p.aim), Math.cos(Math.atan2(q.x - p.x, q.z - p.z) - p.aim)));
      if (q.status === 'up' && q.hiding < 0 && d < 18 && off < 0.6) { n.sight ||= w.time - 6; live(); }
      if (q.hp < (n.hp[q.id] ?? 3)) { n.hit ||= w.time - 6; n.hits++; live(); if (q.hp <= 0) { n.down ||= w.time - 6; n.downs++; } }
      n.hp[q.id] = q.hp;
    }
    if (p.trick > n.trick + 5) { n.tricks++; live(); }
    n.trick = p.trick;
  };
  window.film.start();
  // The card, without looking.
  while (sim.world.phase === 'reveal') window.film.frame(6, false);
  void controls;
});
const now = () => page.evaluate(() => {
  const { session } = window.game();
  const w = session.game.world;
  const t = window.tally;
  const r = (x) => Math.round(x);
  return { time: r(w.time - 6), over: w.phase === 'over', tally: { firstSight: r(t.sight), firstHit: r(t.hit), firstDown: r(t.down), hits: t.hits, downs: t.downs, tricks: t.tricks, longestEmpty: r(Math.max(t.empty, w.time - t.last)) } };
});
return { page, now };
}

async function play(killer, port) {
  const { page, now } = await begin(killer);
  const out = join(home, killer);
  mkdirSync(out, { recursive: true });
  const KEYS = { w: 'KeyW', a: 'KeyA', s: 'KeyS', d: 'KeyD', shift: 'ShiftLeft', space: 'Space', e: 'KeyE', f: 'KeyF', g: 'KeyG', q: 'KeyQ', tab: 'Tab' };
  let n = 0;
  const shots = [];
  const shoot = async (more = {}) => { const f = join(out, `${String(n).padStart(3, '0')}-${shots.length}.jpg`); await page.screenshot({ path: f, type: 'jpeg', quality: 80, ...more }); shots.push(f); };
  /** Plays on, with a small picture about every second. */
  const run = async (seconds) => {
    const frames = Math.max(1, Math.round(seconds * 6));
    for (let i = 0; i < frames; i++) {
      const last = i % 6 === 5;
      await page.evaluate((draw) => window.film.frame(10, draw), last);
      if (last && shots.length < 8) await shoot();
    }
  };
  const key = (names, on) => page.evaluate(([codes, down]) => { const c = window.game().controls; for (const k of codes) (down ? c.press(k) : c.lift(k)); }, [names.map((k) => KEYS[k]), on]);
  const act = async (move) => {
    const [what, amount] = move.trim().toLowerCase().split(/\s+/);
    const much = Number(amount);
    if (!what) return '';
    if (what === 'wait') return run(Math.min(much || 1, 10));
    if (what === 'turn' || what === 'look') {
      const by = ((much || 0) * Math.PI) / 180;
      for (let i = 0; i < 6; i++) {
        await page.evaluate(([w, b]) => { const c = window.game().controls; if (w === 'turn') c.yaw -= b; else c.pitch = Math.max(-1.2, Math.min(1.2, c.pitch + b)); window.film.frame(3, false); }, [what, by / 6]);
      }
      return '';
    }
    if (what === 'click') {
      for (let i = 0; i < Math.min(much || 1, 20); i++) { await page.evaluate(() => window.game().controls.press('Click')); await run(0.5); await page.evaluate(() => window.game().controls.lift?.('Click')); }
      return '';
    }
    const names = what.split('+');
    if (names.some((k) => !KEYS[k])) return `I do not know "${what}". `;
    await key(names, true);
    await run(Math.min(much || 0.2, 10));
    await key(names, false);
    return '';
  };
  createServer((req, res) => {
    let body = '';
    req.on('data', (d) => (body += d)).on('end', async () => {
      try {
        n++;
        shots.length = 0;
        let said = '';
        for (const m of body.split(';')) said += (await act(m)) || '';
        await page.evaluate(() => window.film.frame(2, true));
        const last = join(out, `${String(n).padStart(3, '0')}.jpg`);
        await page.screenshot({ path: last, type: 'jpeg', quality: 85 });
        const s = await now();
        let strip = '';
        if (shots.length > 1) {
          strip = join(out, `${String(n).padStart(3, '0')}-strip.jpg`);
          spawnSync('montage', [...shots, '-resize', '480x', '-tile', '2x', '-geometry', '+3+3', '-background', 'black', strip]);
        }
        shots.forEach((f) => rmSync(f, { force: true }));
        writeFileSync(join(out, 'numbers.json'), JSON.stringify(s));
        res.end(`${said}${s.time} s played.${s.over ? ' The match is over.' : ''}\nNow: ${last}${strip ? `\nOn the way, about one picture a second, left to right then down: ${strip}` : ''}\n`);
      } catch (e) { res.end(`FAILED ${e.message.slice(0, 300)}`); }
    });
  }).listen(port, '127.0.0.1');
  await page.evaluate(() => window.film.frame(2, true));
  await page.screenshot({ path: join(out, 'start.jpg'), type: 'jpeg', quality: 85 });
  console.log('open', killer, port);
  return async () => console.log(killer, JSON.stringify(await now().catch(() => '')));
}

async function film(killer) {
  const { page, now } = await begin(killer);
  const out = home;
  const FPS = 12;
  const dir = join(out, `${killer}-${opt('seed', '3')}`);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  // The computer walks and hits. The opening and the listening are done the way a person would.
  await page.evaluate(() => {
    const { session, controls, idleInput } = window.game();
    const sim = session.game;
    const me = () => sim.world.players[0];
    session.bots.ease = 0;
    const h = (window.hunt = { quiet: 0, calm: 0, from: 0 });
    controls.read = () => {
      const p = me(), w = sim.world, t = w.time - 6;
      const near = Math.min(99, ...w.players.filter((q) => q !== p && q.status === 'up' && q.hiding < 0).map((q) => Math.hypot(q.x - p.x, q.z - p.z)));
      let input;
      if (w.killerWait > 0) {
        const yaw = controls.yaw + Math.sin(t * 0.9) * 0.012;
        const go = t > 1.2 ? 1 : 0;
        input = { ...idleInput(yaw), mx: Math.sin(yaw) * go, mz: Math.cos(yaw) * go, pitch: 0.03, first: controls.first };
      } else {
        const b = { ...session.bots.think(p), first: controls.first };
        h.calm = near > 24 ? h.calm + 1 / 60 : 0;
        if (h.calm > 5) { h.quiet = 2.6; h.calm = -6; }
        h.quiet -= 1 / 60;
        input = h.quiet > 0 ? { ...idleInput(controls.yaw - 0.008), pitch: 0.02, first: controls.first } : b;
      }
      controls.yaw = input.yaw;
      controls.pitch = input.pitch;
      return input;
    };
    h.now = () => { const p = me(); return { t: sim.world.time - 6, hits: window.tally.hits, quiet: h.quiet > 0 && sim.world.killerWait <= 0, wait: sim.world.killerWait, near: Math.min(99, ...sim.world.players.filter((q) => q !== p && q.status === 'up').map((q) => Math.hypot(q.x - p.x, q.z - p.z))), over: sim.world.phase === 'over' }; };
  });
  const log = [];
  const until = Number(opt('hits', 1));
  for (let i = 0, after = 0; i < FPS * Number(opt('seconds', 420)) && after < FPS * 3; i++) {
    const s = await page.evaluate(() => window.hunt.now());
    const draw = s.wait > 0 || s.quiet || s.near < 27;
    await page.evaluate(([steps, d]) => window.film.frame(steps, d), [60 / FPS, draw]);
    if (draw) await page.screenshot({ path: join(dir, `${String(i).padStart(5, '0')}.jpg`), type: 'jpeg', quality: 90 });
    log.push({ i, draw, ...s });
    if (s.hits >= until) after++;
    if (s.over) break;
  }
  writeFileSync(`${dir}.json`, JSON.stringify(log));
  // The opening, one listening, and what led to the last blow.
  const first = log.findIndex((l) => l.hits >= 1);
  const pick = (from, to) => log.slice(Math.max(0, Math.round(from)), Math.round(to)).filter((l) => l.draw);
  const quiet = log.findIndex((l) => l.quiet);
  const scenes = [pick(0, FPS * 3.5), quiet > 0 ? pick(quiet, quiet + FPS * 2.5) : [], first > 0 ? pick(first - FPS * 5, first + FPS * 2.4) : pick(log.length - FPS * 8, log.length)];
  const used = [...new Map(scenes.flat().map((l) => [l.i, l])).values()];
  const list = join(dir, 'list.txt');
  writeFileSync(list, used.map((l) => `file '${join(dir, `${String(l.i).padStart(5, '0')}.jpg`)}'\nduration ${1 / FPS}`).join('\n'));
  const gif = join(out, `${killer}.gif`);
  for (const wide of [520, 460, 400, 340]) {
    spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', list, '-vf', `fps=${FPS},scale=${wide}:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=80[p];[b][p]paletteuse=dither=bayer:bayer_scale=4`, gif]);
    if (statSync(gif).size < 4.9e6) break;
  }
  const few = Array.from({ length: 20 }, (_, i) => used[Math.round((i * (used.length - 1)) / 19)]).map((l) => join(dir, `${String(l.i).padStart(5, '0')}.jpg`));
  spawnSync('montage', [...few, '-resize', '416x', '-tile', '4x', '-geometry', '+3+3', '-background', 'black', join(out, `${killer}-strip.jpg`)]);
  console.log(gif, `${(statSync(gif).size / 1e6).toFixed(1)} MB`, `${used.length} frames of ${readdirSync(dir).length}`, JSON.stringify(await now()));
  await page.context().close();
}

const minutes = Number(opt('minutes', 5));
setTimeout(() => { console.log('time is up'); void quit(); }, minutes * 60000 + 30000);
if (mode === 'open') {
  const ends = await Promise.all(killers.map((k, i) => play(k, Number(opt('port', 4501)) + i)));
  setTimeout(async () => { for (const end of ends) await end(); await quit(); }, minutes * 60000);
} else {
  for (const k of killers) await film(k).catch((e) => console.log('FAILED', k, e.message.slice(0, 400)));
  await quit();
}
