/**
 * Watches a hunt through the eyes of whoever is hunted: everybody is played by the computer, you included.
 *   tools/../gpu-turn node tools/hunt-film.mjs --dist dir --out dir --killer clown [--seed 3] [--map 7] [--most 4] [--long 420]
 * Runs the match without drawing until birds fly up over you or the killer is near, then films until he is gone.
 * Each meeting gives frames, a strip, a GIF and lines of what really happened (his mood, metres, hearts).
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { serve } from './serve.mjs';

const args = process.argv.slice(2);
const opt = (name, other) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : other);
const [out, killer, seed, map] = [resolve(opt('out', 'out')), opt('killer', 'clown'), opt('seed', '3'), opt('map', '7')];
const clock = /const ownClock = (\(\) => \{[\s\S]*?\n\});/.exec(readFileSync(new URL('./film.mjs', import.meta.url), 'utf8'))[1];
const FPS = 12;
mkdirSync(out, { recursive: true });

const url = await serve(resolve(opt('dist', 'dist')));
const { chromium } = createRequire('/usr/local/lib/node_modules/')('playwright');
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=vulkan', '--enable-features=Vulkan', '--ignore-gpu-blocklist', '--mute-audio'] });
try {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  page.setDefaultTimeout(180000);
  page.on('pageerror', (e) => console.log('PAGE', (e.stack ?? e.message).slice(0, 300)));
  await page.addInitScript(`(${clock})()`);
  await page.goto(`${url}/?test&map=${map}&seed=${seed}`);
  await page.waitForFunction(() => window.game);
  await page.waitForTimeout(1500);
  await page.evaluate((look) => {
    document.querySelector('#practice').click();
    document.querySelector('[data-role=survivor]').click();
    const { session } = window.game();
    session.world.killerLook = session.game.world.killerLook = look;
  }, killer);
  await page.waitForFunction(() => { const g = window.game(); return g.session?.world.phase !== undefined && g.view.ready && g.view.people.length > 0; }, null, { polling: 200 });
  await page.waitForTimeout(2500);
  await page.evaluate(() => {
    const { view, session, controls } = window.game();
    const { bots } = session;
    const sim = session.game;
    view.keepUp = () => {};
    view.sharp = 1;
    view.resize();
    const { renderer, scene, post } = view;
    const [render, draw] = [renderer.render.bind(renderer), post?.draw.bind(post)];
    renderer.render = (...a) => (window.film.skip ? scene.updateMatrixWorld() : render(...a));
    if (post) post.draw = (...a) => { if (!window.film.skip) draw(...a); };
    bots.ease = 0;
    const me = () => sim.world.players[0];
    controls.read = () => {
      const input = { ...bots.think(me()), first: controls.first };
      controls.yaw = input.yaw;
      controls.pitch = input.pitch;
      return input;
    };
    const h = (window.hunt = { heard: [] });
    const hear = bots.hear.bind(bots);
    bots.hear = (e) => {
      hear(e);
      const d = e.x === undefined ? 0 : Math.hypot(e.x - me().x, e.z - me().z);
      if (e.type === 'ping' && e.why === 'reveal') h.heard.push(`birds ${Math.round(d)} m from me`), (d < 11) && (h.birds = sim.world.time);
      if (e.type === 'sound' && d < 14 && ['hit', 'revive', 'hide', 'swing'].includes(e.name)) h.heard.push(e.name);
    };
    h.now = () => {
      const p = me(), k = sim.killer, w = sim.world;
      const line = { time: w.time, mood: bots.mind(k.id)?.mood ?? '-', his: bots.mind(k.id)?.target, mine: bots.mind(0)?.mood ?? '-', d: Math.hypot(k.x - p.x, k.z - p.z), hp: p.hp, status: p.status, hiding: p.hiding >= 0, waiting: w.killerWait > 0, over: w.phase === 'over', heard: h.heard };
      h.heard = [];
      return line;
    };
    // Straight on without drawing until something is about to happen.
    h.skip = (most) => {
      const real = window.film.real.now(), from = sim.world.time;
      while (window.film.real.now() - real < 20000 && sim.world.time - from < most) {
        window.film.frame(6, false);
        const p = me(), k = sim.killer, d = Math.hypot(k.x - p.x, k.z - p.z);
        const mood = bots.mind(k.id)?.mood;
        if (sim.world.phase === 'over' || p.status === 'ghost' || p.status === 'escaped') return 'end';
        if (sim.world.killerWait > 0 || p.status !== 'up') continue;
        if (h.birds && sim.world.time - h.birds < 1) return 'birds';
        if (d < 30 && ['track', 'stare', 'creep', 'check', 'chase', 'ambush'].includes(mood)) return mood;
      }
      return '';
    };
    window.film.start();
  });
  const long = Number(opt('long', 420));
  const film = async (n, why) => {
    const dir = join(out, `${killer}-${seed}-${n}`);
    mkdirSync(dir, { recursive: true });
    const lines = [];
    let calm = 0;
    for (let i = 0; i < FPS * 26; i++) {
      await page.evaluate((steps) => window.film.frame(steps), 60 / FPS);
      const s = await page.evaluate(() => window.hunt.now());
      lines.push(s);
      await page.screenshot({ path: join(dir, `${String(i).padStart(4, '0')}.jpg`), type: 'jpeg', quality: 92 });
      calm = s.d > 32 || s.status !== 'up' ? calm + 1 : 0;
      if (s.over || calm > FPS * (why === 'birds' && !lines.some((l) => l.d < 25) ? 14 : 3)) break;
    }
    const t0 = lines[0].time;
    const tell = [];
    let last = '';
    lines.forEach((l, i) => {
      const s = `${l.mood}${l.his === 0 ? ' (me)' : ''} / me: ${l.mine}${l.hiding ? ' hidden' : ''} ${l.hp} hearts ${l.status}`;
      if (s !== last || l.heard.length || i % (FPS * 2) === 0) tell.push(`${(l.time - t0).toFixed(1)} s, ${l.d.toFixed(0)} m: ${s}${l.heard.length ? `. ${l.heard.join(', ')}` : ''}`);
      last = s;
    });
    writeFileSync(`${dir}.txt`, `${killer}, seed ${seed}, at ${Math.round(t0)} s of the match, began with ${why}\n${tell.join('\n')}\n`);
    const all = readdirSync(dir).filter((f) => f.endsWith('.jpg')).sort().map((f) => join(dir, f));
    const few = Array.from({ length: 16 }, (_, i) => all[Math.round((i * (all.length - 1)) / 15)]);
    spawnSync('montage', [...few, '-resize', '480x', '-tile', '4x', '-geometry', '+3+3', '-background', 'black', `${dir}.jpg`]);
    console.log(`${dir}.jpg ${all.length} frames from ${Math.round(t0)} s (${why}), hearts ${lines[0].hp} to ${lines.at(-1).hp}, nearest ${Math.min(...lines.map((l) => l.d)).toFixed(1)} m`);
  };
  for (let n = 1; n <= Number(opt('most', 4)); ) {
    const why = await page.evaluate(() => window.hunt.skip(60));
    const s = await page.evaluate(() => window.hunt.now());
    if (why === 'end' || s.over || s.time > long) { console.log(`over at ${Math.round(s.time)} s: ${s.status}`); break; }
    if (why) await film(n++, why);
  }
} catch (e) { console.log('FAILED', e.message.slice(0, 500)); process.exitCode = 1; }
await browser.close();
process.exit();
