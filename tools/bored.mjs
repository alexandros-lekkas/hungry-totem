/**
 * The bored totem, filmed: the killer waits by the boat, the ground takes him and lets him out before somebody else. Everybody follows a script.
 *   ~/.local/share/totem-climb/gpu-turn node tools/bored.mjs --dist dir --out dir [--killer fisherman,clown,hermit] [--from killer,behind,prey,watcher,phone] [--map 7]
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { serve } from './serve.mjs';

const args = process.argv.slice(2);
const opt = (name, other) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : other);
const out = resolve(opt('out'));
mkdirSync(out, { recursive: true });
const clock = /const ownClock = (\(\) => \{[\s\S]*?\n\});/.exec(readFileSync(new URL('./film.mjs', import.meta.url), 'utf8'))[1];
const url = await serve(resolve(opt('dist')));
const { chromium } = createRequire('/usr/local/lib/node_modules/')('playwright');
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=vulkan', '--enable-features=Vulkan', '--ignore-gpu-blocklist', '--mute-audio'] });
const FPS = 12;

async function film(killer, from) {
  const phone = from === 'phone';
  const page = await (await browser.newContext(phone ? { viewport: { width: 740, height: 342 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : { viewport: { width: 832, height: 468 } })).newPage();
  page.setDefaultTimeout(180000);
  page.on('pageerror', (e) => console.log('PAGE', (e.stack ?? e.message).slice(0, 500)));
  await page.addInitScript(`(${clock})()`);
  await page.goto(`${url}/?test&map=${opt('map', '7')}&seed=3`);
  await page.waitForFunction(() => window.game);
  await page.waitForTimeout(1500);
  const his = /killer|behind|phone/.test(from);
  await page.evaluate(([look, role]) => {
    localStorage.setItem('tricks', '9');
    document.querySelector('#practice').click();
    document.querySelector(`[data-role=${role}]`).click();
    const dress = () => { const { session } = window.game(); if (session) session.world.killerLook = session.game.world.killerLook = look; else setTimeout(dress, 0); };
    dress();
  }, [killer, his ? 'killer' : 'survivor']);
  await page.waitForFunction(() => { const g = window.game(); return g.session?.world.phase !== undefined && g.view.ready && g.view.people.length > 0; }, null, { polling: 200 });
  await page.waitForTimeout(2500);
  const plan = await page.evaluate(async ([from]) => {
    const { view, session, controls, idleInput, decor, pier, land, isle } = window.game();
    const sim = session.game, w = sim.world;
    view.keepUp = () => {};
    view.sharp = 1;
    view.resize();
    const { renderer, scene, post } = view;
    const [render, draw] = [renderer.render.bind(renderer), post?.draw.bind(post)];
    renderer.render = (...a) => (window.film.skip ? scene.updateMatrixWorld() : render(...a));
    if (post) post.draw = (...a) => { if (!window.film.skip) draw(...a); };
    const k = w.players.find((p) => p.role === 'killer');
    const me = w.players[0];
    const v = from === 'watcher' || k === me ? w.players.find((p) => p.id && p !== k) : me;
    const S = (window.scene = { on: false, t: 0, k, v });
    const far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
    const way = (a, b) => Math.atan2(b.x - a.x, b.z - a.z);
    const put = (p, at, yaw) => { sim.physics.standUp(p.id); Object.assign(p, { x: at.x, z: at.z, y: land(at.x, at.z) + 0.05, vx: 0, vy: 0, vz: 0, yaw, aim: yaw, limp: 0, stun: 0, hiding: -1, carry: -1, grip: -1, status: 'up', hp: 3, safe: 0, trick: 0, cooldown: 0, windup: 0, stamina: 100, tired: false, lantern: true }); };
    const turnTo = (p, yaw, rate) => { const d = Math.atan2(Math.sin(yaw - p.aim), Math.cos(yaw - p.aim)); return p.aim + Math.max(-rate / 60, Math.min(rate / 60, d)); };
    const first = from !== 'behind';
    if (!/phone/.test(from)) controls.setFirst(first);
    const stand = (p, look, rate = 2, pitch = 0.02) => ({ ...idleInput(turnTo(p, look, rate)), first, pitch });
    const walk = (p, to, run, look, rate = 2.4) => { const a = way(p, to); return { ...stand(p, look ?? a, rate), mx: Math.sin(a), mz: Math.cos(a), sprint: run }; };
    const at = (o, s) => ({ x: pier.x + Math.sin(pier.yaw) * o + Math.cos(pier.yaw) * s, z: pier.z + Math.cos(pier.yaw) * o - Math.sin(pier.yaw) * s });
    const blocks = ['rock', 'boulder', 'tree', 'palm', 'jungle', 'barrel', 'tent', 'locker', 'sign', 'fallen', 'stump', 'bush'];
    const clean = (p, r) => land(p.x, p.z) > 0.5 && !decor.some((d) => blocks.includes(d.kind) && far(d, p) < r);
    // By the boat: on the sand before the pier.
    let post_, bad = 1e9;
    for (let o = -34; o < 0; o++) for (let s = -9; s <= 9; s++) { const p = at(o, s); if (!clean(p, 2.6)) continue; const b = Math.abs(o + 11) + Math.abs(s) * 0.5; if (b < bad) { bad = b; post_ = p; } }
    const open = (a, b) => { for (let i = 0; i <= 24; i++) if (!clean({ x: a.x + ((b.x - a.x) * i) / 24, z: a.z + ((b.z - a.z) * i) / 24 }, 1.6)) return false; return Math.abs(land(a.x, a.z) - land(b.x, b.z)) < 1.2; };
    const roads = isle.ROADS.filter((r) => r.length > 14);
    let best;
    const fire = window.game().places.find((q) => q.name === 'Campfire');
    for (const r of roads) for (let i = 0; i < r.length; i++) for (let j = i + 1; j < r.length; j++) { const d = far(r[i], r[j]); if (!best && d > 8 && d < 10.5 && far(r[i], post_) > 45 && far(r[j], fire) > 22 && open(r[i], r[j])) best = [r[i], r[j]]; }
    if (!post_ || !best) throw new Error(`no place: ${!!post_} ${!!best}`);
    const [stands, comes] = best;
    const sea = way(post_, pier);
    const TAKEN = from === 'prey' ? 1.2 : from === 'watcher' ? 2 : 7.2;
    const script = (p) => {
      const t = S.t;
      if (p === k) {
        if (t < TAKEN) return stand(p, sea + 0.55 * Math.sin(t * 0.8), 1.2);
        const u = t - TAKEN;
        return u > 3.1 ? walk(p, v, u > 4.2, undefined, 2) : stand(p, u < 1.1 ? p.aim : way(p, v), 1);
      }
      if (p === v) {
        const u = t - TAKEN - 1.1;
        if (u < 0.5) return stand(p, way(stands, comes) + 0.9, 1);
        if (u < 2.6) return stand(p, way(p, comes), 2.6);
        const a = way(comes, p); return { ...stand(p, from === 'prey' && u < 3.6 ? way(p, k) : a, 4), mx: Math.sin(a), mz: Math.cos(a), sprint: true };
      }
      return p === me ? stand(p, way(p, post_), 3) : idleInput(p.aim);
    };
    session.bots.think = (p) => (S.on ? script(p) : idleInput(p.aim));
    controls.read = () => { const i = S.on ? script(me) : { ...idleInput(me.aim), first }; controls.yaw = i.yaw; controls.pitch = i.pitch; return i; };
    const tick = session.tick.bind(session);
    session.tick = (i) => {
      if (S.on) {
        S.t += 1 / 60;
        if (S.t < TAKEN) k.bored = Math.max(0, Math.min(1, (S.t - 0.6) / (TAKEN - 0.6)));
        else if (!S.pulled) { S.pulled = true; sim.ground.pull(k, { x: comes.x, z: comes.z, y: land(comes.x, comes.z), yaw: way(comes, stands) }); }
      }
      tick(i);
    };
    const set = () => {
      put(k, post_, sea); put(v, stands, way(stands, comes) + 0.9);
      w.players.filter((p) => p !== k && p !== v).forEach((p, i) => { const r = roads[(i * 3 + 1) % roads.length]; put(p, r[r.length >> 1], 0); });
      if (from === 'watcher') { let q; for (let a = 0; a < 6.28; a += 0.2) { const p = { x: post_.x + Math.sin(a) * 6, z: post_.z + Math.cos(a) * 6 }; if (open(p, post_)) q ??= p; } put(me, q, way(q, post_)); }
    };
    window.film.start();
    while (w.phase === 'reveal') window.film.frame(6, false);
    w.killerWait = 0;
    for (let i = 0; i < 20; i++) { set(); window.film.frame(6, false); }
    set();
    window.film.frame(6, true);
    S.on = true;
    return { secs: TAKEN + 6.4 };
  }, [from]).catch((e) => { throw new Error(e.message.slice(0, 400)); });
  const dir = join(out, `${killer}-${from}`);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir);
  const files = [], log = [];
  for (let i = 0; i < plan.secs * FPS; i++) {
    log.push(await page.evaluate((n) => { window.film.frame(n, true); const { k, v, t } = window.scene; return `${t.toFixed(1)} bored ${k.bored.toFixed(2)} under ${k.under.toFixed(2)} gap ${Math.hypot(k.x - v.x, k.z - v.z).toFixed(1)}`; }, 60 / FPS));
    const f = join(dir, `${String(i).padStart(4, '0')}.jpg`);
    await page.screenshot({ path: f, type: 'jpeg', quality: 90 });
    files.push(f);
  }
  console.log(killer, from, '\n ', log.filter((_, i) => i % 12 === 11).join('\n  '));
  const gif = join(out, `${killer}-${from}.gif`);
  for (const wide of [560, 500, 440, 380]) {
    spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', join(dir, '%04d.jpg'), '-vf', `scale=${wide}:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=96[p];[b][p]paletteuse=dither=bayer:bayer_scale=4`, gif]);
    if (statSync(gif).size < 7.8e6) break;
  }
  // The strip shows the act itself closely, and the wait before it with a few.
  const act = files.slice(files.length - Math.round(6.3 * FPS), files.length - Math.round(1.6 * FPS));
  const few = [...(his ? [0.25, 0.55, 0.8, 0.95].map((f) => files[Math.round(f * (files.length - act.length))]) : []), ...Array.from({ length: his ? 16 : 20 }, (_, i) => act[Math.round((i / (his ? 15 : 19)) ** 1.35 * (act.length - 1))])];
  spawnSync('montage', [...few, '-resize', '480x', '-tile', '4x', '-geometry', '+3+3', '-background', 'black', join(out, `${killer}-${from}-strip.jpg`)]);
  console.log(gif, (statSync(gif).size / 1e6).toFixed(1), 'MB');
  await page.context().close();
}

setTimeout(() => { console.log('time is up'); process.exit(1); }, 9 * 60000);
for (const k of opt('killer', 'fisherman').split(',')) for (const f of opt('from', 'killer,prey').split(',')) await film(k, f).catch((e) => console.log('FAILED', k, f, e.message.slice(0, 500)));
await browser.close();
process.exit(0);
