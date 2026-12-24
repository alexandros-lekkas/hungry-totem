/**
 * The show at the end of a match. Computer players play the match as fast as it goes, then the show runs in real time.
 *   ~/.local/share/totem-climb/gpu-turn node tools/show.mjs --out dir [--dist dir] [--map 7] [--seed 3] [--size 1280x720] [--phone]
 *     [--film] keeps every picture the browser shows and makes an mp4 and a sheet
 *     [--told] looks for a match in which somebody was sold, up to five seeds on
 *     [--riders 3] the same until so many got away
 *     [--numbers] the last screen in three windows, upright, lying and wide, [--players 8] with so many people
 *     [--last] one picture, of the last screen
 *     [--off] calls the match off in the middle: there must be no show
 *     [--cost] no limit on pictures a second: how long one takes in each part, [--quality low]
 *     [--skip] presses on through all of it, [--role killer|traitor]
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
const browser = await pw.chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=vulkan', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', ...(has('cost') ? ['--disable-frame-rate-limit', '--disable-gpu-vsync'] : [])] });
try {
  const page = await browser.newPage({ viewport: { width: w, height: h }, ...(has('phone') && { hasTouch: true, isMobile: true }) });
  page.setDefaultTimeout(120000);
  page.on('pageerror', (e) => console.log('PAGE ERROR', (e.stack ?? e.message).slice(0, 600)));
  page.on('console', (m) => m.type() === 'error' && !/404/.test(m.text()) && console.log('PAGE', m.text().slice(0, 300)));
  const frames = [];
  let [cdp, t0] = [undefined, 0];
  for (let go = 0; ; go++) {
  frames.length = 0;
  await page.goto(`${url}/?test&map=${opt('map', '7')}&seed=${+opt('seed', '3') + go}${has('players') ? `&players=${opt('players')}` : ''}${has('quality') ? `&quality=${opt('quality')}` : ''}`);
  await page.waitForFunction(() => window.game);
  await page.waitForTimeout(1500);
  await page.evaluate((role) => { document.querySelector('#practice').click(); document.querySelector(`button[data-role=${role}]`).click(); }, opt('role', 'survivor'));
  await page.waitForFunction(() => window.game().session && document.querySelector('#card').hidden);
  await page.evaluate(async (off) => {
    const { session: s } = window.game();
    const me = s.game.world.players[0];
    for (let n = 0; s.game.world.phase !== 'over' && n < 72000; n++) {
      s.tick(s.bots.think(me));
      if (off && n === 1200) s.callOff();
      if (n % 400 === 0) await new Promise((d) => setTimeout(d));
    }
  }, has('off'));
  t0 = Date.now();
  frames.length = 0;
  if (has('off')) {
    await page.waitForTimeout(9000);
    const now = await page.evaluate(() => ({ show: !!window.game().session.world.show, ending: !!window.game().ending, held: window.game().view.finale.held, title: document.querySelector('#end h2, #end h1')?.textContent, again: !!document.querySelector('#again').offsetWidth }));
    console.log(!now.show && !now.ending && !now.held && now.again ? 'ok  ' : 'BAD ', 'called off, no show', JSON.stringify(now));
    await page.screenshot({ path: join(out, 'off.jpg'), type: 'jpeg', quality: 88 });
    await browser.close();
    process.exit(0);
  }
  if (has('film') && !cdp) {
    cdp = await page.context().newCDPSession(page);
    cdp.on('Page.screencastFrame', (f) => { frames.push([f.metadata.timestamp, f.data]); void cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => undefined); });
    await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 88, everyNthFrame: 1 });
  }
  await page.waitForFunction(() => window.game().session.world.show, null, { timeout: 30000 }).catch(() => console.log('NO SHOW'));
  if (go < 5 && (await page.evaluate(() => window.game().session.world.players.filter((p) => p.status === 'escaped').length)) < +opt('riders', 0)) continue;
  if (has('told') && go < 5 && !(await page.evaluate(() => window.game().session.world.show?.reveal?.to >= 0))) continue;
  console.log('ready after', ((Date.now() - t0) / 1000).toFixed(1), 's', JSON.stringify(await page.evaluate(() => { const { world } = window.game().session; return { names: world.players.map((p) => `${p.name}:${p.role}:${p.status}`), time: world.time, show: world.show }; })));
  break;
  }
  if (has('skip')) for (let i = 0; i < 8 && await page.evaluate(() => !!window.game().ending?.on); i++) { await page.keyboard.press('Space'); await page.waitForTimeout(700); }
  if (has('cost')) await page.evaluate(() => {
    window.took = {};
    let last = performance.now();
    const look = () => { const now = performance.now(); const { ending } = window.game(); const k = ending?.on ? ending.seen.at(-1)?.beat ?? 'outcome' : 'last picture'; (window.took[k] ??= []).push(now - last); last = now; requestAnimationFrame(look); };
    look();
  });
  let shot = -1;
  while (await page.evaluate(() => !!window.game().ending?.on)) {
    const at = await page.evaluate(() => window.game().ending.at);
    if (at !== shot && !has('film') && !has('cost') && !has('last') && !has('numbers')) { shot = at; await page.waitForTimeout(2400); await page.screenshot({ path: join(out, `beat${at + 1}.jpg`), type: 'jpeg', quality: 88 }); }
    if (Date.now() - t0 > 60000) { console.log('NEVER ENDS'); break; }
    await page.waitForTimeout(100);
  }
  const lasted = (Date.now() - t0) / 1000;
  await page.waitForTimeout(has('cost') ? 4000 : 1500);
  if (has('cost')) console.log('ms for one picture, middle and worst of 100:', JSON.stringify(await page.evaluate(() => Object.fromEntries(Object.entries(window.took).map(([k, l]) => { l.sort((a, b) => a - b); return [k, [l.length, +l[l.length >> 1].toFixed(2), +l[Math.floor(l.length * 0.99)].toFixed(1)]]; })))));
  console.log('ended after', lasted.toFixed(1), 's,', JSON.stringify(await page.evaluate(() => ({ seen: window.game().ending?.seen, finale: document.body.dataset.finale, showing: document.body.className, again: !!document.querySelector('#again').offsetWidth }))));
  const gone = await page.evaluate(() => { const { view, session } = window.game(); return session.world.players.filter((p, i) => { const { root } = view.people[i]; let seen = root.visible; root.traverse((o) => { if (!(o.layers.mask & 1)) seen = false; }); return p.status === 'escaped' && !seen; }).map((p) => p.name); });
  console.log(gone.length ? 'BAD ' : 'ok  ', 'everybody who got away is in the last picture', gone.join(', '));
  await page.screenshot({ path: join(out, 'after.jpg'), type: 'jpeg', quality: 88 });
  if (has('numbers')) {
    // The last picture in other windows.
    console.log(JSON.stringify(await page.evaluate(() => window.game().session.world.show.numbers)));
    for (const [name, size] of [['wide', { width: 1280, height: 720 }], ['phone', { width: 390, height: 844 }], ['lying', { width: 844, height: 390 }]]) {
      await page.setViewportSize(size);
      await page.waitForTimeout(1200);
      await page.screenshot({ path: join(out, `${name}${opt('players', '5')}.jpg`), type: 'jpeg', quality: 90 });
      // Each beside its own body, none over another, nothing off the screen.
      const boxes = await page.evaluate(() => [...document.querySelectorAll('#numbers li:not(.off), #end h2, #end .row > *')].filter((e) => e.offsetWidth).map((e) => { const r = e.getBoundingClientRect(); return [e.querySelector?.('.who')?.textContent ?? e.id ?? 'title', r.left, r.top, r.right, r.bottom].map((v) => (typeof v === 'number' ? Math.round(v) : v || 'title')); }));
      const over = boxes.flatMap((p, i) => boxes.slice(i + 1).filter((q) => p[1] < q[3] && q[1] < p[3] && p[2] < q[4] && q[2] < p[4]).map((q) => `${p[0]} on ${q[0]}`));
      const off = boxes.filter((p) => p[1] < 0 || p[3] > size.width || p[2] < 0 || p[4] > size.height).map((p) => p[0]);
      const none = await page.evaluate(() => document.querySelectorAll('#numbers .off').length);
      console.log(over.length || off.length ? 'BAD ' : 'ok  ', name, `without room: ${none},`, `over each other: ${over}`, `off the screen: ${off}`);
    }
  }
  if (cdp) {
    await cdp.send('Page.stopScreencast');
    const dir = join(out, 'frames');
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir);
    // Thirty pictures a second, each the newest one there was by then.
    for (let n = 0, i = 0; n / 30 <= frames.at(-1)[0] - frames[0][0]; n++) {
      while (i + 1 < frames.length && frames[i + 1][0] - frames[0][0] <= n / 30) i++;
      writeFileSync(join(dir, `${n}.jpg`), Buffer.from(frames[i][1], 'base64'));
    }
    spawnSync('ffmpeg', ['-loglevel', 'error', '-y', '-framerate', '30', '-i', join(dir, '%d.jpg'), '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2', '-c:v', 'libx264', '-crf', '25', '-maxrate', '1900k', '-bufsize', '3800k', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', join(out, 'show.mp4')], { stdio: 'inherit' });
    spawnSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', join(out, 'show.mp4'), '-vf', `fps=1,scale=${w > h ? 480 : 240}:-1,tile=${w > h ? '5x7' : '10x4'}`, '-frames:v', '1', join(out, 'sheet.jpg')], { stdio: 'inherit' });
    rmSync(dir, { recursive: true, force: true });
    console.log('pictures', frames.length);
  }
} finally { await browser.close(); }
process.exit(0);
