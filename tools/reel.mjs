/**
 * Plays a whole match between computer players in Chrome as fast as it goes, then looks at the reel.
 *   ~/.local/share/totem-climb/gpu-turn node tools/reel.mjs --out dir [--dist dir] [--map 7] [--seed 3] [--size 1280x720]
 *     [--share] presses Share and keeps the file the browser made, in real time
 *     [--frames 30] keeps every picture instead, at so many a second, however busy the machine is, and makes an mp4 without sound and a GIF
 *     [--film 480x270] the size of the film, for browsers that draw without a graphics card
 *     [--watch] says every five seconds how far it is
 *     [--speed] what each part of filming costs
 *     [--blank] films without drawing the island: only whether a browser records and saves
 *     [--twist beast|drop] [--scene face|boar|gift|sunk|unseen|masked|plane] plays only that
 *     [--menu] the way through the buttons: watch, share, close, again, leave while it is being cut, and a second match
 *     [--mine] the reel of seat 0, [--firefox] in Firefox (with --share)
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { serve } from './serve.mjs';

const args = process.argv.slice(2);
const has = (n) => args.includes(`--${n}`);
const opt = (n, other) => (has(n) ? args[args.indexOf(`--${n}`) + 1] : other);
const out = resolve(opt('out', 'out'));
mkdirSync(out, { recursive: true });
const [w, h] = opt('size', '1280x720').split('x').map(Number);
const url = await serve(opt('dist', 'dist'));
const pw = createRequire('/usr/local/lib/node_modules/')('playwright');
const browser = has('firefox') ? await pw.firefox.launch({ headless: !process.env.DISPLAY, firefoxUserPrefs: { 'webgl.force-enabled': true, 'layout.throttled_frame_rate': 60, 'media.autoplay.default': 0 } })
  : await pw.chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=vulkan', '--enable-features=Vulkan', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: w, height: h }, acceptDownloads: true, ...(has('phone') && { hasTouch: true, isMobile: true }) });
page.setDefaultTimeout(240000);
page.on('pageerror', (e) => console.log('PAGE ERROR', (e.stack ?? e.message).slice(0, 500)));
page.on('console', (m) => m.type() === 'error' && !/404/.test(m.text()) && console.log('PAGE', m.text().slice(0, 300)));
if (has('no-recorder')) await page.addInitScript(() => { delete window.MediaRecorder; });
await page.goto(`${url}/?test&map=${opt('map', '7')}&seed=${opt('seed', '3')}${has('twist') ? `&twist=${opt('twist')}` : ''}`);
await page.waitForFunction(() => window.game);
await page.waitForTimeout(1500);
await page.evaluate((role) => { document.querySelector('#practice').click(); document.querySelector(`button[data-role=${role}]`).click(); }, opt('role', 'survivor'));
await page.waitForFunction(() => window.game().session && document.querySelector('#card').hidden);
await page.mouse.click(w / 2, h / 2);
if (has('cost')) {
  // The match in real time, five seconds with the tape and five without, over and over.
  await page.evaluate(() => { const g = window.game(); const s = g.session; const think = () => s.bots.think(s.game.world.players[0]); g.controls.read = think; });
  await page.waitForTimeout(8000);
  console.log('COST', JSON.stringify(await page.evaluate(async () => {
    const s = window.game().session;
    const { tape } = s;
    const take = tape.take.bind(tape);
    const [on, off, calls] = [[], [], []];
    tape.take = (...a) => { const t = performance.now(); take(...a); calls.push(performance.now() - t); };
    for (let turn = 0; turn < 12; turn++) {
      s.tape = turn % 2 ? undefined : tape;
      const list = turn % 2 ? off : on;
      let last = 0;
      const until = performance.now() + 5000;
      await new Promise((done) => { const f = (t) => { if (last) list.push(t - last); last = t; performance.now() < until ? requestAnimationFrame(f) : done(); }; requestAnimationFrame(f); });
    }
    s.tape = tape;
    const at = (l, p) => +[...l].sort((a, b) => a - b)[Math.floor((l.length - 1) * p)].toFixed(2);
    const of = (l) => ({ n: l.length, mean: +(l.reduce((a, b) => a + b, 0) / l.length).toFixed(3), p50: at(l, 0.5), p95: at(l, 0.95), p99: at(l, 0.99) });
    return { on: of(on), off: of(off), take: of(calls) };
  })));
}
const rush = () => page.evaluate(async (want) => {
  const { session: s } = window.game();
  const me = s.game.world.players[0];
  const from = performance.now();
  for (let n = 0; s.game.world.phase !== 'over' && n < 72000; n++) {
    s.tick(s.bots.think(me));
    // Scenes that are rare are brought about: somebody stands where the boar runs, or under the crate.
    const w = s.game.world;
    const t = w.twist;
    if (want === 'boar' && t?.at && w.time > 70 && !window.ran) {
      const p = w.players.find((q) => q.role !== 'killer' && q.status === 'up' && q.hiding < 0 && q.grounded && q.limp <= 0);
      const a = p && Math.atan2(p.x - t.at.x, p.z - t.at.z);
      if (p) {
        window.ran = p.name;
        const to = { x: p.x + Math.sin(a) * 4, z: p.z + Math.cos(a) * 4 };
        Object.assign(t, { mode: 'run', since: w.time, speed: 11.5, yaw: a, at: { x: p.x - Math.sin(a) * 13, z: p.z - Math.cos(a) * 13 }, to });
      }
    }
    if ((want === 'gift' || want === 'plane') && t && !t.at && w.time > 60 && me.grounded && me.y > 0.5) Object.assign(t, { at: { x: me.x, y: me.y, z: me.z }, lands: Math.round(w.time * 10) / 10 + 18 });
    if ((want === 'gift' || want === 'plane') && t?.at && Math.abs(t.lands - w.time - 4) < 0.02) {
      const p = w.players.find((q) => q.role !== 'killer' && q.status === 'up');
      if (p) Object.assign(p, { x: t.at.x + 4, z: t.at.z + 1, y: t.at.y + 0.1 });
    }
    if (n % 400 === 0) await new Promise((d) => setTimeout(d));
  }
  return { secs: Math.round(s.game.world.time), took: Math.round(performance.now() - from), mb: s.tape.size / 1e6, who: s.game.world.players.map((p) => `${p.name}:${p.role}:${p.status}`) };
}, opt('scene'));
const offered = () => page.waitForFunction(() => window.game().reel.reel?.found.all.length && !document.querySelector('#replay').hidden, null, { timeout: 90000 });
if (has('menu')) await menu();
const played = await rush();
console.log(JSON.stringify(played));
await offered().catch(() => console.log('NO REEL'));
if (has('scene')) await only(opt('scene'));
const plan = await page.evaluate(() => ({ took: window.game().reel.reel.took.map(Math.round), ...window.game().reel.reel.plan }));
console.log(JSON.stringify(plan));
await page.screenshot({ path: join(out, 'results.jpg'), type: 'jpeg' });
/** Whoever a moment is about has to be drawn, where the match had them: a sign over empty air is the worst that can happen. */
await page.evaluate(() => {
  const r = window.game().reel.reel;
  const { view } = window.game();
  const seen = (window.seen = {});
  const step = r.step.bind(r);
  r.step = (now) => {
    const drawn = step(now);
    const piece = r.pieces[r.at];
    if (!drawn || !piece || r.card >= 0) return drawn;
    const list = piece.aboard.size ? [...new Set([...(piece.ashore ? [piece.moment.who[0]] : []), ...piece.aboard.keys()])] : piece.moment.who;
    const s = (seen[`${piece.moment.kind} ${piece.moment.at.toFixed(1)}`] ??= { pictures: 0, drawn: Object.fromEntries(list.map((i) => [i, 0])) });
    s.pictures++;
    const { night } = view;
    const pig = piece.world.twist?.mode ? night?.boar?.root : undefined;
    s.night = { ...s.night, ...(night?.plane?.visible && { plane: (s.night?.plane ?? 0) + 1 }), ...(night?.crate?.root.visible && { crate: (s.night?.crate ?? 0) + 1 }), ...(pig && night.root.visible && { boar: (s.night?.boar ?? 0) + 1 }) };
    const k = piece.world.players.find((p) => p.role === 'killer');
    if (k?.guise >= 0) s.guise = { ...s.guise, [k.guise]: (s.guise?.[k.guise] ?? 0) + 1 };
    for (const i of list) {
      const { root } = view.people[i];
      let top = root;
      // Whoever wears a face has two bodies, and view.people has the one that shows.
      let shown = true;
      for (let o = root; o; o = o.parent) { shown &&= o.visible; top = o; }
      const [m, p] = [root.matrixWorld.elements, piece.person(i, piece.time(r.u))];
      const hides = piece.world.players[i].hiding >= 0;
      if (hides || (shown && top === view.scene && Math.hypot(m[12] - p.x, m[14] - p.z) < 2)) s.drawn[i]++;
    }
    return drawn;
  };
});
/** Plays one scene of this match only, whatever else there was. */
async function only(what) {
  console.log('SCENE', what, await page.evaluate((want) => {
    const r = window.game().reel.reel;
    const { tape } = window.game().reel;
    const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
    let old;
    const found = [];
    for (const s of tape.read(8)) {
      const w = s.world;
      const K = w.players.findIndex((p) => p.role === 'killer');
      const k = w.players[K];
      const near = (o, than = 9) => w.players.map((p, i) => ({ i, d: i === K || p.status !== 'up' || p.hiding >= 0 ? 99 : flat(p, o) })).filter((o) => o.d < than).sort((a, b) => a.d - b.d)[0]?.i;
      const was = old?.world;
      const masked = (p) => p.guise >= 0 && p.guise < 90;
      const t = w.twist;
      let who;
      if (w.phase === 'play' && was) {
        if (want === 'face' && masked(was.players[K]) && !masked(k)) who = [near(k), K];
        if (want === 'masked' && masked(k) && near(k, 5) !== undefined) who = [near(k), K];
        if (want === 'sunk' && k.guise === 98) who = [near(k, 25) ?? K, K];
        if (want === 'unseen' && k.guise === 99) who = [near(k, 12) ?? K, K];
        if (want === 'plane' && t?.at && t.lands - s.time < 16.4 && t.lands - s.time > 15) who = [near(t.at, 999)];
        if (want === 'gift' && t?.at && was.time < t.lands && w.time >= t.lands) who = [near(t.at, 999)];
        if (want === 'boar' && t?.mode === 'run') w.players.forEach((p, i) => { if (p.limp > 0 && was.players[i].limp <= 0) who = [i]; });
      }
      if (who && who[0] !== undefined && w.players[who[0]].status !== 'ghost') found.push({ kind: ['face', 'boar', 'gift'].includes(want) ? want : 'part', at: s.time, from: s.time - 1.7, to: s.time + 1.5, who: [...new Set(who)], score: 5 });
      old = s;
    }
    const m = found[found.length >> 1];
    if (!m) return `none in this match (${window.game().session.world.killerLook})`;
    r.found.all = [m];
    r.cuts.clear();
    return JSON.stringify(m);
  }, what));
}
const kind = has('mine') ? 'mine' : 'all';
if (has('speed')) {
  // What each part of filming costs: only playing, drawn into one sheet, watched by a stream, recorded.
  await page.evaluate((k) => window.game().reel.reel.play(k), kind);
  for (const part of ['play', 'draw', 'stream', 'record']) console.log(part, await page.evaluate(async (what) => {
    const r = window.game().reel.reel;
    if (what === 'draw') { r.fit([640, 360]); r.filming = true; }
    if (what === 'stream') window.film = r.sheet.captureStream(30);
    if (what === 'record') { window.tape = new MediaRecorder(window.film); window.tape.start(1000); }
    const [times, gaps] = [[], []];
    const step = r.step;
    r.step = (n) => { const t = performance.now(); const o = step.call(r, n); times.push(performance.now() - t); return o; };
    let last = 0;
    const until = performance.now() + 9000;
    await new Promise((done) => { const f = (t) => { if (last) gaps.push(t - last); last = t; performance.now() < until ? requestAnimationFrame(f) : done(); }; requestAnimationFrame(f); });
    r.step = step;
    const mid = (l) => Math.round([...l].sort((a, b) => a - b)[l.length >> 1] ?? -1);
    const gl = window.game().view.renderer.getContext();
    const card = gl.getExtension('WEBGL_debug_renderer_info');
    return JSON.stringify({ work: mid(times), gap: mid(gaps), pictures: gaps.length, card: gl.getParameter(card ? card.UNMASKED_RENDERER_WEBGL : gl.RENDERER) });
  }, part));
}
if (has('share')) {
  await page.evaluate((k) => window.game().reel.reel.play(k), kind);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: join(out, 'playing.jpg'), type: 'jpeg' });
  if (has('blank')) await page.evaluate(() => { window.game().view.render = () => undefined; });
  const got = page.waitForEvent('download', { timeout: 170000 });
  const [fw, fh] = opt('film', '0x0').split('x').map(Number);
  if (fw) await page.evaluate((s) => void window.game().reel.reel.give(s), [fw, fh]);
  else await page.click('#reel .row .btn:last-child');
  await page.waitForTimeout(3000);
  await page.screenshot({ path: join(out, 'filming.jpg'), type: 'jpeg' }).catch(() => undefined);
  const watch = has('watch') && setInterval(async () => console.log(await page.evaluate(() => { const r = window.game().reel.reel; return JSON.stringify({ at: r.at, u: +r.u.toFixed(2), card: +r.card.toFixed(2), pace: Math.round(r.pace), filming: r.filming, recording: !!r.recording, playing: r.playing, file: r.file?.size, type: r.file?.type, sound: r.tap?.stream.getAudioTracks().map((t) => t.readyState), ctx: window.game().reel.sound?.ctx?.state, can: ['video/mp4', 'video/webm;codecs=vp8,opus'].map((t) => MediaRecorder.isTypeSupported(t)) }); }).catch((e) => e.message)), 5000);
  const file = await got.finally(() => clearInterval(watch));
  const to = join(out, file.suggestedFilename());
  await file.saveAs(to);
  spawnSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', to, '-vf', `fps=1.5,scale=${w > h ? 400 : 200}:-1,tile=6x6`, '-frames:v', '1', join(out, 'sheet.jpg')], { stdio: 'inherit' });
  console.log('FILE', to);
}
if (has('frames')) {
  const fps = Number(opt('frames', 30));
  const dir = join(out, 'frames');
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir);
  const total = await page.evaluate(async ([k, W, H]) => {
    const r = window.game().reel.reel;
    // Drawn by hand from here: the page's own pictures would come in between.
    const step = r.step.bind(r);
    window.reelStep = step;
    r.step = () => true;
    await r.play(k, [W, H]);
    r.filming = true;
    r.finish = () => { r.done = true; };
    return r.pieces.reduce((n, p) => n + p.long, 0) + 1.6;
  }, [kind, w, h]);
  console.log('seconds', total.toFixed(1));
  let now = 1000;
  for (let i = 0; ; i++) {
    now += 1000 / fps;
    const got = await page.evaluate((t) => { const r = window.game().reel.reel; window.reelStep(t); return r.done ? '' : r.sheet.toDataURL('image/jpeg', 0.92); }, now);
    if (!got) break;
    writeFileSync(join(dir, `${String(i).padStart(4, '0')}.jpg`), Buffer.from(got.split(',')[1], 'base64'));
  }
  const f = ['-loglevel', 'error', '-y', '-framerate', String(fps), '-i', join(dir, '%04d.jpg')];
  spawnSync('ffmpeg', [...f, '-c:v', 'libx264', '-crf', '19', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', join(out, 'reel.mp4')], { stdio: 'inherit' });
  spawnSync('ffmpeg', [...f, '-vf', `fps=12,scale=${w > h ? 480 : 270}:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=160[p];[b][p]paletteuse=dither=bayer:bayer_scale=4`, join(out, 'reel.gif')], { stdio: 'inherit' });
  spawnSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', join(out, 'reel.mp4'), '-vf', `fps=1.5,scale=${w > h ? 400 : 200}:-1,tile=6x6`, '-frames:v', '1', join(out, 'sheet.jpg')], { stdio: 'inherit' });
}
const seen = await page.evaluate(() => window.seen);
for (const [k, s] of Object.entries(seen)) if (s.guise || Object.keys(s.night ?? {}).length) console.log(k, JSON.stringify(s));
const empty = Object.entries(seen).flatMap(([k, s]) => Object.entries(s.drawn).filter(([, n]) => n < s.pictures * 0.9).map(([i, n]) => `${k}: person ${i} drawn in ${n} of ${s.pictures} pictures`));
console.log(empty.length ? `NOBODY THERE ${empty.join('; ')}` : `everybody drawn in ${Object.keys(seen).length} moments`);
await browser.close();
process.exit(empty.length ? 1 : 0);

/** The way through the buttons, and what stays in memory of a film nobody watches any more. */
async function menu() {
  const cdp = await page.context().newCDPSession(page);
  const bad = [];
  const must = (what, ok) => { console.log(ok ? 'ok  ' : 'BAD ', what); if (!ok) bad.push(what); };
  const press = (sel) => page.click(sel, { timeout: 20000 });
  const playing = () => page.waitForFunction(() => window.game().session && window.game().view.ready && !document.querySelector('#hud').hidden && document.querySelector('#card').hidden && window.game().session.world.phase !== 'over', null, { timeout: 45000 }).catch(async (e) => {
    console.log('BAD  no match begins', await page.evaluate(() => { const g = window.game(); return JSON.stringify({ session: !!g.session, ready: g.view.ready, phase: g.session?.world.phase, people: g.view.people.length, lost: g.view.renderer.getContext().isContextLost(), hidden: Object.fromEntries(['menu', 'home', 'solo', 'card', 'hud', 'end', 'pause'].map((id) => [id, document.getElementById(id)?.hidden])) }); }));
    await page.screenshot({ path: join(out, 'stuck.jpg'), type: 'jpeg' });
    throw e;
  });
  const heap = async (what) => {
    for (let i = 0; i < 3; i++) { await cdp.send('HeapProfiler.collectGarbage'); await page.waitForTimeout(150); }
    const { usedSize, backingStorageSize = 0 } = await cdp.send('Runtime.getHeapUsage');
    const mine = await page.evaluate(() => { const d = window.game().reel; const r = d.reel; return { tape: +(d.tape.size / 1e6).toFixed(2), cuts: r?.cuts.size, pieces: r?.pieces.length, found: r?.found.all.length, sheet: r && r.sheet.width }; });
    console.log(`HEAP ${what}: ${((usedSize + backingStorageSize) / 1048576).toFixed(1)} MB`, JSON.stringify(mine));
    return mine;
  };
  const screen = () => page.evaluate(() => { const g = window.game(); const { view, reel } = g; const r = reel.reel; return { box: r ? !r.box.hidden : false, reeling: document.body.classList.contains('reeling'), end: !document.querySelector('#end').hidden, menu: !document.querySelector('#menu').hidden, knob: !document.querySelector('#replay').hidden, ended: !!view.ended, still: !!view.still, on: view.finale.on, wide: view.camera.aspect.toFixed(2) === (innerWidth / innerHeight).toFixed(2), drawn: view.people.filter((p) => p.root.visible && p.root.parent).length, phase: g.session?.world.phase }; });
  const closed = (s) => !s.box && !s.reeling && !s.ended && !s.still && s.wide;
  await heap('playing 1');
  await rush();
  await offered();
  const before = await screen();
  await page.screenshot({ path: join(out, 'menu1-end.jpg'), type: 'jpeg' });
  await heap('film ready');
  await press('#replay');
  await page.waitForFunction(() => window.game().reel.reel.playing);
  await page.waitForTimeout(3000);
  await page.screenshot({ path: join(out, 'menu2-film.jpg'), type: 'jpeg' });
  const got = page.waitForEvent('download', { timeout: 90000 });
  await press('#reel .row .btn:last-child');
  const file = await got;
  await file.saveAs(join(out, file.suggestedFilename()));
  must('shared', true);
  await press('#reel > .btn.round');
  await page.waitForTimeout(1200);
  let s = await screen();
  must(`closed, back at the results ${JSON.stringify(s)}`, closed(s) && s.end && s.knob && s.on === before.on && s.drawn >= Math.min(1, before.drawn));
  await page.screenshot({ path: join(out, 'menu3-closed.jpg'), type: 'jpeg' });
  await press('#replay');
  await page.waitForTimeout(1500);
  must('watched again', (await screen()).box);
  // Closed in the middle of filming.
  await press('#reel .row .btn:last-child');
  await page.waitForTimeout(2500);
  await press('#reel > .btn.round');
  await page.waitForTimeout(500);
  s = await screen();
  must('closed while filming', closed(s) && !(await page.evaluate(() => window.game().reel.reel.recording || window.game().reel.reel.tap)));
  await press('#again');
  await playing();
  await page.waitForTimeout(1500);
  s = await screen();
  must(`second match runs ${JSON.stringify(s)}`, closed(s) && !s.end && !s.knob && s.phase !== 'over');
  await page.screenshot({ path: join(out, 'menu4-second.jpg'), type: 'jpeg' });
  let left = await heap('playing 2');
  must('nothing of the old film is kept', !left.cuts && !left.pieces && !left.found && left.tape < 0.3);
  await rush();
  // While it looks through the match, or cuts.
  await page.waitForFunction(() => window.game().reel.reel.life >= 1 && window.game().reel.tape.over, null, { timeout: 30000 });
  await page.waitForTimeout(5200);
  console.log('busy with it', await page.evaluate(() => { const r = window.game().reel.reel; return JSON.stringify({ found: r.found.all.length, cuts: r.cuts.size, knob: !document.querySelector('#replay').hidden }); }));
  await press('#again');
  await playing();
  await page.waitForTimeout(9000);
  s = await screen();
  left = await heap('playing 3');
  must('left while it was being cut: it stopped', closed(s) && !s.knob && !left.cuts && !left.pieces);
  await rush();
  await page.waitForFunction(() => window.game().reel.tape.over, null, { timeout: 30000 });
  await page.waitForTimeout(5200);
  await press('#home2');
  await page.waitForTimeout(6000);
  s = await screen();
  left = await heap('menu');
  must(`gone home while it was being cut ${JSON.stringify(s)}`, closed(s) && s.menu && !s.knob && !left.cuts);
  await page.screenshot({ path: join(out, 'menu5-home.jpg'), type: 'jpeg' });
  await page.evaluate(() => { document.querySelector('#practice').click(); document.querySelector('button[data-role=survivor]').click(); });
  await playing();
  await rush();
  await offered();
  await press('#replay');
  await page.waitForTimeout(2500);
  must('a film after all that', (await screen()).box);
  await page.screenshot({ path: join(out, 'menu6-fourth.jpg'), type: 'jpeg' });
  console.log(bad.length ? `MENU BAD ${bad.length}` : 'MENU OK');
  await browser.close();
  process.exit(bad.length ? 1 : 0);
}
