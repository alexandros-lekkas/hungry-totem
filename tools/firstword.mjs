/**
 * The first minute between friends: who hears whom, when and how loudly, from the room through the lesson and the role picture into the match.
 *   node tools/firstword.mjs [--dist dir] [--friends chrome,firefox] [--lesson 4] [--after 12] [--shots dir] [--off] [--json file] [--blind] [--talk]
 * Nobody is moved or placed: the match runs as it does for people. Every page writes down, twenty times a second, how loud each friend is there and what arrives.
 * --blind does not draw, so it needs no graphics card; the pictures are empty then.
 * --off leaves voice as a new friend finds it. It answers for the public relays itself (as party.mjs does) and exits with 1 when somebody falls silent before the match.
 */
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { serve } from './serve.mjs';

const args = process.argv.slice(2);
const opt = (name, other) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : other);
const has = (name) => args.includes(`--${name}`);
const { chromium, firefox } = createRequire(process.env.PLAYWRIGHT_AT ?? '/usr/local/lib/node_modules/')('playwright');
const url = await serve(opt('dist', 'dist'));
const shots = opt('shots');
if (shots) mkdirSync(shots, { recursive: true });
const temp = mkdtempSync(join(tmpdir(), 'totem-firstword-'));
const nap = (ms) => new Promise((done) => setTimeout(done, ms));
const until = (p, fn, arg, timeout = 45000) => p.waitForFunction(fn, arg, { timeout, polling: 100 });
const t0 = Date.now();
const note = (what) => has('talk') && console.log(`  [${((Date.now() - t0) / 1000).toFixed(0)} s] ${what}`);

/** Just enough of a Nostr relay to introduce people. */
const desks = new Map();
function relay(ws) {
  const desk = desks.get(ws.url()) ?? { asked: new Set() };
  desks.set(ws.url(), desk);
  const mine = new Map();
  const put = (to, message) => setTimeout(() => { try { to.send(JSON.stringify(message)); } catch { /* They left. */ } }, 60);
  ws.onMessage((raw) => {
    const [type, a, filter] = JSON.parse(raw);
    if (type === 'REQ' || type === 'CLOSE') { desk.asked.delete(mine.get(a)); mine.delete(a); }
    if (type === 'REQ') { const ask = { ws, id: a, filter }; mine.set(a, ask); desk.asked.add(ask); put(ws, ['EOSE', a]); }
    if (type !== 'EVENT') return;
    put(ws, ['OK', a.id, true, '']);
    const topic = a.tags.find((t) => t[0] === 'x')?.[1];
    for (const q of desk.asked) if (q.filter.kinds.includes(a.kind) && q.filter['#x'].includes(topic)) put(q.ws, ['EVENT', q.id, a]);
  });
  ws.onClose(() => { for (const q of mine.values()) desk.asked.delete(q); });
}

/** A second of a buzzing throat after another, without a pause, so that silence is never the speaker's. */
function hum(pitch) {
  const [rate, secs] = [48000, 4];
  const n = rate * secs;
  const out = Buffer.alloc(44 + n * 2);
  out.write('RIFF', 0); out.writeUInt32LE(36 + n * 2, 4); out.write('WAVEfmt ', 8);
  out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(1, 22); out.writeUInt32LE(rate, 24);
  out.writeUInt32LE(rate * 2, 28); out.writeUInt16LE(2, 32); out.writeUInt16LE(16, 34); out.write('data', 36); out.writeUInt32LE(n * 2, 40);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    phase += (pitch * (1 + 0.15 * Math.sin(t * 5 * Math.PI) + 0.06 * Math.sin(t * 11 * Math.PI))) / rate;
    const loud = 0.35 + 0.65 * Math.abs(Math.sin(Math.PI * t * 4));
    out.writeInt16LE(Math.round(((1 - 2 * (phase % 1)) * 0.6 + Math.sin(phase * 14) * 0.2) * loud * 9000), 44 + i * 2);
  }
  return out;
}

const all = [];
async function open(name, kind, pitch) {
  let b;
  if (kind === 'firefox') b = await firefox.launch({ headless: !process.env.DISPLAY, firefoxUserPrefs: { 'webgl.force-enabled': true, 'media.navigator.streams.fake': true, 'media.navigator.permission.disabled': true, 'layout.throttled_frame_rate': 60 } });
  else {
    const wav = join(temp, `${name}.wav`);
    writeFileSync(wav, hum(pitch));
    b = await chromium.launch({ ...(existsSync('/usr/bin/google-chrome') && { channel: 'chrome' }), headless: true, args: [...(has('blind') ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--use-angle=vulkan']), '--ignore-gpu-blocklist', '--mute-audio', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-audio-capture=${wav}`] });
  }
  const p = await (await b.newContext({ viewport: has('blind') ? { width: 480, height: 320 } : { width: 960, height: 600 } })).newPage();
  const it = { name, kind, p, b, errors: [] };
  all.push(it);
  p.on('pageerror', (e) => it.errors.push(String(e.stack ?? e).slice(0, 300)));
  await p.routeWebSocket(/^wss:/, relay);
  await p.addInitScript((n) => {
    try { localStorage.setItem('name', n); } catch { /* An error page. */ }
    window.locks = [];
    // To a browser the scripts of a test are a person who clicks all the time. People are refused the mouse when they have not clicked for 5 seconds:
    // seen in Chrome and Firefox with a real window. Here only a real click or key counts.
    let touched = -Infinity;
    for (const type of ['mousedown', 'keydown']) addEventListener(type, (e) => { if (e.isTrusted) touched = performance.now(); }, true);
    const active = () => performance.now() - touched < 5000;
    Object.defineProperty(navigator.userActivation, 'isActive', { get: active });
    const lock = Element.prototype.requestPointerLock;
    Element.prototype.requestPointerLock = function (how) {
      if (active() || document.pointerLockElement === this) return lock.call(this, how);
      document.dispatchEvent(new Event('pointerlockerror', { bubbles: true }));
      return Promise.reject(new DOMException('No click', 'NotAllowedError'));
    };
    for (const type of ['pointerlockerror', 'pointerlockchange']) document.addEventListener(type, () => window.locks.push({ at: Date.now(), type, on: !!document.pointerLockElement }));
  }, name);
  if (has('blind')) await p.addInitScript(() => {
    let game;
    Object.defineProperty(window, 'game', { get: () => game, set(f) {
      game = f;
      Object.defineProperty(f().view, 'ready', { value: true });
      Object.assign(f().view, { render() {}, async begin() {} });
      Object.assign(f().stage, { render: () => false, spots: () => [] });
    } });
  });
  // No ?test: the mouse lock, the lesson and the first click are as people have them.
  await p.goto(url, { waitUntil: 'commit' });
  await until(p, () => window.game);
  note(`${name} is up`);
  return it;
}
/** Writes down what this page hears. */
const watch = (b) => b.p.evaluate(() => {
  window.track = [];
  const bytes = new Map();
  setInterval(async () => {
    const { voice } = window.game();
    for (const f of voice.friends.values()) {
      const pc = voice.room?.getPeers()[f.id]?.connection;
      if (!pc) continue;
      let n = 0;
      for (const s of (await pc.getStats()).values()) if (s.type === 'inbound-rtp' && s.kind === 'audio') n += s.packetsReceived;
      bytes.set(f.id, n);
    }
  }, 100);
  // Firefox gives no sound out on a machine without a sound card: then it is what it would have been.
  setInterval(() => {
    const { voice, session } = window.game();
    const w = session?.world;
    const me = w?.players[session.me];
    const show = (id) => !document.getElementById(id).hidden;
    window.track.push({
      at: Date.now(),
      stage: w?.lesson ? 'lesson' : w ? w.phase : 'room', card: show('card'), pause: show('pause'),
      ctx: voice.insides.ctx?.state, dip: voice.insides.dipped,
      from: Object.fromEntries([...voice.friends.values()].map((f) => {
        const q = w?.players[f.seat];
        return [f.name, { gain: +((voice.insides.ctx?.state === 'running' ? f.heard?.gain.gain.value : f.heard?.loud) ?? 0).toFixed(3), sends: f.sending, packets: bytes.get(f.id) ?? 0, d: q && me ? Math.round(Math.hypot(q.x - me.x, q.z - me.z)) : undefined }];
      })),
    });
  }, 50);
});
const shot = async (b, name) => shots && !has('blind') && b.p.screenshot({ path: join(shots, `${name}-${b.name}.png`), timeout: 60000 }).catch(() => console.log('no picture', name));

let wrong = 0;
try {
  const host = await open('Ann', 'chrome', 110);
  await host.p.click('#host'); await host.p.click('#make');
  await until(host.p, () => window.game().lobby);
  const code = await host.p.evaluate(() => window.game().lobby.code);
  const kinds = opt('friends', 'chrome,firefox').split(',');
  const guests = [];
  for (const [i, kind] of kinds.entries()) {
    const g = await open(['Bea', 'Cal', 'Dov'][i], kind, 170 + i * 60);
    await g.p.click('#host'); await g.p.click('#joiner');
    await g.p.fill('#joincode', code);
    await g.p.click('#join .main');
    await until(host.p, (n) => window.game().lobby.who.some((w) => w.name === n), g.name);
    guests.push(g);
  }
  note('all in the room');
  await nap(1500);
  for (const b of all) await shot(b, 'room-fresh');
  if (!has('off')) for (const b of all) if (!(await b.p.evaluate(() => window.game().voice.on))) await b.p.click('#lobby .voice');
  await nap(5000);
  for (const b of all) { await watch(b); await shot(b, 'room'); }
  await nap(2000);
  note('start');
  const pressed = Date.now();
  await host.p.click('#start');
  await Promise.all(all.map((b) => until(b.p, () => window.game().session?.world.lesson && document.getElementById('card').hidden)));
  note('lesson');
  // The first click of a guest, and whether it counts as a blow.
  await nap(3500);
  for (const b of all) await shot(b, 'lesson');
  for (const g of guests) {
    g.click = await g.p.evaluate(() => new Promise((done) => {
      const { controls } = window.game();
      const before = { locked: !!document.pointerLockElement, active: controls.active, pause: !document.getElementById('pause').hidden };
      const read = controls.read.bind(controls);
      let act = 0;
      controls.read = () => { const i = read(); act += +i.act; return i; };
      window.clicked = () => { controls.read = read; return { ...before, act, after: { locked: !!document.pointerLockElement, active: controls.active, walks: Math.hypot(read().mx, read().mz) > 0 } }; };
      done();
    }));
    await g.p.keyboard.down('w');
    await nap(200);
    await g.p.mouse.click(300, 200);
    await nap(700);
    g.click = await g.p.evaluate(() => window.clicked());
    await g.p.keyboard.up('w');
  }
  await nap(Number(opt('lesson', 4)) * 1000);
  const skipped = Date.now();
  await host.p.keyboard.press('Enter');
  await Promise.all(all.map((b) => until(b.p, () => { const w = window.game().session?.world; return w && !w.lesson; })));
  note('role picture');
  await nap(1500);
  for (const b of all) await shot(b, 'role');
  // Two pages, and nobody's match begins before everybody has pressed.
  for (const b of all) { await until(b.p, () => document.getElementById('pages')); await b.p.keyboard.press('Enter'); await nap(400); await b.p.keyboard.press('Enter'); }
  await Promise.all(all.map((b) => until(b.p, () => window.game().session?.world.phase === 'play' && document.getElementById('card').hidden)));
  await nap(1200);
  for (const b of all) await shot(b, 'play');
  await nap(Number(opt('after', 12)) * 1000);
  for (const b of all) await shot(b, 'later');

  for (const b of all) { b.track = await b.p.evaluate(() => window.track); b.locks = await b.p.evaluate(() => window.locks); }
  if (opt('json')) writeFileSync(opt('json'), JSON.stringify(all.map(({ name, kind, track, locks, click }) => ({ name, kind, track, locks, click }))));
  const s = (at) => ((at - pressed) / 1000).toFixed(1);
  console.log(`Start at 0.0 s, lesson skipped at ${s(skipped)} s.`);
  for (const b of all) {
    console.log(`\n${b.name} (${b.kind}), sound ${b.track.at(-1).ctx}${b.errors.length ? `, ERRORS ${b.errors.join(' | ')}` : ''}`);
    const runs = [];
    for (const r of b.track) { const k = `${r.stage}${r.card ? ' (picture)' : ''}${r.pause ? ' PAUSE' : ''}`; if (runs.at(-1)?.k !== k) runs.push({ k, at: r.at }); }
    console.log('  sees:', runs.map((r) => `${s(r.at)} ${r.k}`).join(', '));
    const begin = b.track.find((r) => r.stage === 'play')?.at ?? Infinity;
    for (const o of all) if (o !== b) {
      const rows = b.track.filter((r) => r.from[o.name]);
      const gaps = [];
      for (const r of rows) { const low = r.from[o.name].gain < 0.05; if (low && !gaps.at(-1)?.open) gaps.push({ from: r.at, to: r.at, open: true, d: r.from[o.name].d }); else if (low) gaps.at(-1).to = r.at; else if (gaps.length) gaps.at(-1).open = false; }
      // Fifty packets a second while somebody sends. A page that stands still counts them later, so a gap is one only if they never come.
      const dry = [];
      let last = { n: -1, at: 0 };
      for (const r of rows) {
        const n = r.from[o.name].packets;
        if (n === last.n) continue;
        const later = rows.find((q) => q.at > r.at + 400);
        if (last.at && r.at - last.at > 350 && (!later || (later.at - last.at) / 20 - (later.from[o.name].packets - last.n) > 15)) dry.push([last.at, r.at]);
        last = { n, at: r.at };
      }
      if (last.at && rows.at(-1).at - last.at > 350) dry.push([last.at, rows.at(-1).at]);
      const early = gaps.filter((g) => g.from < begin && g.to - g.from > 150);
      // Sent and not there is a line or a machine that stalls (Firefox drawing without a graphics card does). Not sent is the game.
      const kept = (d) => !o.track.some((r) => r.at > d[0] - 300 && r.at < d[1] && r.from[b.name] && !r.from[b.name].sends);
      const nothing = dry.filter((d) => d[0] < begin && !kept(d));
      const quietest = Math.min(...rows.filter((r) => r.at < begin).map((r) => r.from[o.name].gain));
      if (!rows.length || early.length || nothing.length || quietest < 0.6) wrong++;
      console.log(`  hears ${o.name}: quietest before the match ${rows.length ? quietest : 'nobody'}; silent ${gaps.map((g) => `${s(g.from)} to ${s(g.to)} (${g.d ?? '?'} m)`).join(', ') || 'never'}; nothing arrives ${dry.map((d) => d.map(s).join(' to ') + (kept(d) ? ' though sent' : '')).join(', ') || 'never'}`);
      const at = (t) => rows.reduce((a, r) => (Math.abs(r.at - t) < Math.abs(a.at - t) ? r : a), rows[0])?.from[o.name];
      if (begin < Infinity && rows.length) console.log('    after the match begins:', [0, 1, 2, 3, 4, 5, 6, 8, 10, 15].map((n) => { const v = at(begin + n * 1000); return `${n}s ${v.gain}@${v.d}m`; }).join('  '));
    }
    console.log('  mouse:', b.locks.map((l) => `${s(l.at)} ${l.type === 'pointerlockerror' ? 'REFUSED' : l.on ? 'locked' : 'free'}`).join(', ') || 'nothing', b.click ? `; first click ${JSON.stringify(b.click)}` : '');
  }
} catch (e) { wrong++; console.log('BROKE', String(e.stack ?? e).slice(0, 400));
  for (const b of all) console.log(b.name, b.errors, await b.p.evaluate(() => { const g = window.game(); const w = g.session?.world; return JSON.stringify({ session: !!w, phase: w?.phase, lesson: w?.lesson?.step, card: !document.getElementById('card').hidden, pause: !document.getElementById('pause').hidden, wait: document.getElementById('wait').textContent, who: g.lobby?.who.map((x) => x.seat), voice: g.voice.on }); }).catch(String));
} finally {
  for (const b of all) await b.b.close().catch(() => undefined);
  rmSync(temp, { recursive: true, force: true });
}
console.log(wrong ? `\n${wrong} BAD` : '\nall good');
process.exit(wrong ? 1 : 0);
