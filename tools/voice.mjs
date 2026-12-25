/**
 * Voice chat between real browsers over the real internet, each with a pretend microphone that babbles.
 *   node tools/voice.mjs [main,sides,trouble,firefox] [--people 3] [--dist dir] [--shots dir] [--phone]
 * main measures what arrives at each ear, near, far, beside, behind and out of earshot, and what is still sent.
 * sides puts the killer and a survivor next to each other: hiding, down, held, shot. trouble refuses the microphone, takes it away, reloads and cuts the line. firefox puts Firefox in the room.
 * --shots draws for real and saves pictures. Who hears whom is tested without a browser in test/voice.test.ts.
 * It waits for its turn on the graphics card by itself, and never runs twice at once.
 * It exits with 1 when something is wrong. The relays are public and free, so it makes one room for each part.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { serve } from './serve.mjs';

const turn = join(homedir(), '.local/share/totem-climb/gpu-turn');
if (!process.env.SHOOT_LOCKED && existsSync(turn)) {
  const r = spawnSync('flock', ['-n', '-E', '75', '/tmp/hungry-totem-voice.lock', turn, process.execPath, ...process.argv.slice(1)], { stdio: 'inherit' });
  if (r.status === 75) console.log('Another voice test is running.');
  process.exit(r.status ?? 1);
}
const args = process.argv.slice(2);
const opt = (name, other) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : other);
const people = Number(opt('people', 2));
const shots = opt('shots');
const parts = (args.find((a, i) => !a.startsWith('--') && !['--people', '--dist', '--shots'].includes(args[i - 1])) ?? 'main').split(',');
const { chromium, firefox } = createRequire(process.env.PLAYWRIGHT_AT ?? '/usr/local/lib/node_modules/')('playwright');
const temp = mkdtempSync(join(tmpdir(), 'totem-voice-'));
let dist = opt('dist');
if (!dist) {
  dist = join(temp, 'dist');
  const build = () => spawnSync('npx', ['vite', 'build', '--outDir', dist, '--emptyOutDir', '--logLevel', 'error'], { encoding: 'utf8' });
  let r = build();
  // Someone else is building. Wait for them.
  for (let i = 0; i < 20 && /another Vite build/.test(r.stderr); i++) { spawnSync('sleep', ['10']); r = build(); }
  if (r.status || !existsSync(join(dist, 'index.html'))) { console.log('BUILD FAILED', r.stdout, r.stderr); process.exit(1); }
}
const url = await serve(dist);

let wrong = 0;
const say = (ok, what, more = '') => { if (!ok) wrong++; console.log(ok ? 'ok  ' : 'BAD ', what, more); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = (p, fn, arg, timeout = 60000) => p.waitForFunction(fn, arg, { timeout, polling: 100 });

/** Something like speech: a buzzing throat through a moving mouth, four syllables a second, with pauses. Steady tones would be taken for noise. */
function babble(pitch) {
  const rate = 48000;
  const n = rate * 8;
  const out = Buffer.alloc(44 + n * 2);
  out.write('RIFF', 0); out.writeUInt32LE(36 + n * 2, 4); out.write('WAVEfmt ', 8);
  out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(1, 22); out.writeUInt32LE(rate, 24);
  out.writeUInt32LE(rate * 2, 28); out.writeUInt16LE(2, 32); out.writeUInt16LE(16, 34); out.write('data', 36); out.writeUInt32LE(n * 2, 40);
  let phase = 0;
  const mouths = [[700, 1200], [350, 2100], [500, 900], [300, 800], [600, 1700]];
  const y = [[0, 0], [0, 0]];
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    const beat = Math.floor(t * 4);
    const loud = t % 2 > 1.7 ? 0 : Math.sin(Math.PI * ((t * 4) % 1)) ** 0.7;
    phase += (pitch * (1 + 0.12 * Math.sin(t * 5) + 0.06 * Math.sin(beat * 7))) / rate;
    const buzz = (1 - 2 * (phase % 1)) * loud;
    let v = 0;
    mouths[beat % 5].forEach((f, k) => {
      const r = Math.exp((-Math.PI * 110) / rate);
      const o = 2 * r * Math.cos((2 * Math.PI * f) / rate) * y[k][0] - r * r * y[k][1] + buzz * 0.03;
      y[k] = [o, y[k][0]];
      v += o;
    });
    out.writeInt16LE(Math.max(-32000, Math.min(32000, Math.round(v * 22000))), 44 + i * 2);
  }
  return out;
}

const all = [];
async function open(name, pitch, { kind = 'chrome', refuse = false, path = '' } = {}) {
  const wav = join(temp, `${name}.wav`);
  writeFileSync(wav, babble(pitch));
  const b = kind === 'firefox' ? await firefox.launch({ headless: !process.env.DISPLAY, firefoxUserPrefs: { 'webgl.force-enabled': true, 'media.navigator.streams.fake': true, 'media.navigator.permission.disabled': true } }) : await chromium.launch({ ...(existsSync('/usr/bin/google-chrome') && { channel: 'chrome' }), args: [
    ...(shots ? ['--use-angle=vulkan'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']), '--ignore-gpu-blocklist',
    '--use-fake-device-for-media-stream', ...(refuse ? [] : ['--use-fake-ui-for-media-stream']), `--use-file-for-audio-capture=${wav}`,
  ] });
  const p = await (await b.newContext({ viewport: { width: 640, height: 400 }, ...(args.includes('--phone') && { hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 }) })).newPage();
  p.on('pageerror', (e) => { wrong++; console.log(name, 'PAGE ERROR', String(e.stack ?? e).slice(0, 400)); });
  await p.addInitScript((n) => { try { localStorage.setItem('name', n); } catch { /* An error page. */ } }, name);
  await p.goto(`${url}/?test${path}`, { waitUntil: 'commit' });
  await until(p, () => window.game, null, 150000);
  if (!shots) await blind(p);
  const it = { name, kind, p, close: () => b.close() };
  all.push(it);
  return it;
}

/** Without a graphics card a picture takes seconds. */
const blind = (p) => p.evaluate(() => { const { view, stage } = window.game(); view.render = () => undefined; stage.render = () => undefined; });

/** Level at the left and right ear from one friend, in dB, and how many bytes came from them meanwhile. */
const ears = (who, from, ms = 4000) => who.p.evaluate(async ([name, time]) => {
  const { voice } = window.game();
  const f = [...voice.friends.values()].find((x) => x.name === name);
  if (!f) return { left: -99, right: -99, gone: true };
  const pc = voice.room.getPeers()[f.id]?.connection;
  const bytes = async () => { let n = 0; if (pc) for (const s of (await pc.getStats()).values()) if (s.type === 'inbound-rtp' && s.kind === 'audio') n += s.bytesReceived; return n; };
  const { ctx } = voice.insides;
  const h = f.heard;
  let taps = [];
  if (h) {
    const split = ctx.createChannelSplitter(2);
    // All friends share the way out, so each ear is put together here from what this one friend sends there.
    const ears = [1, -1].map((to) => { const sum = ctx.createGain(), side = ctx.createGain(); side.gain.value = 0.7 * to; h.seat.into.connect(sum); h.seat.of[0].connect(side).connect(sum); return sum; });
    const both = ctx.createChannelMerger(2); ears.forEach((e, k) => e.connect(both, 0, k)); both.connect(split);
    taps = [0, 1].map((k) => { const a = ctx.createAnalyser(); a.fftSize = 2048; split.connect(a, k); return a; });
  }
  await new Promise((r) => setTimeout(r, 400));
  const [start, t0] = [await bytes(), performance.now()];
  const sum = [0, 0]; let n = 0; let talked = 0;
  const wave = new Float32Array(2048);
  while (performance.now() - t0 < time) {
    await new Promise((r) => setTimeout(r, 40));
    taps.forEach((a, k) => { a.getFloatTimeDomainData(wave); for (const v of wave) sum[k] += v * v / 2048; });
    n++; talked += f.mouth.talking ? 1 : 0;
  }
  const db = (v) => +(10 * Math.log10(v / Math.max(1, n) + 1e-10)).toFixed(1);
  const secs = (performance.now() - t0) / 1000;
  return { left: db(sum[0]), right: db(sum[1]), kbps: +(((await bytes()) - start) * 8 / 1000 / secs).toFixed(1), talking: +(talked / n).toFixed(2), wall: +(h?.wall ?? 0).toFixed(2), dip: voice.insides.dipped, state: ctx?.state };
}, [from.name, ms]);
const line = (o) => Object.entries(o).map(([k, v]) => `${k} ${v}`).join(', ');
const both = (o) => 10 * Math.log10(10 ** (o.left / 10) + 10 ** (o.right / 10));
const turnOn = (b) => (b.kind === 'firefox' ? b.p.locator('#lobby .voice').click({ force: true, timeout: 90000 }) : b.p.click('#lobby .voice'));
const shot = async (b, name) => shots && b.p.screenshot({ path: join(shots, `${name}.png`), timeout: 90000 }).catch((e) => console.log('no picture', name, String(e).slice(0, 100)));

const heardFrom = (n) => { const f = [...window.game().voice.friends.values()].find((x) => x.name === n); return !!f?.heard && f.mouth.talking; };
async function makeRoom() {
  const host = await open('Host', 115);
  await host.p.click('#host'); await host.p.click('#make');
  await until(host.p, () => window.game().lobby);
  const code = await host.p.evaluate(() => window.game().lobby.code);
  const come = async (name, pitch, how) => {
    const b = await open(name, pitch, how);
    await b.p.evaluate((c) => { document.querySelector('#joiner').click(); document.querySelector('#joincode').value = c; document.querySelector('#join').requestSubmit(); }, code);
    await until(host.p, (n) => window.game().lobby.who.some((w) => w.name === n), name, 45000);
    return b;
  };
  return { host, come, code };
}
const hearsHim = (a, b, what) => until(a.p, heardFrom, b.name, 25000).then(() => say(true, what), () => say(false, what));
const finishAll = async () => { for (const b of all.splice(0)) await b.close().catch(() => undefined); };

async function main() {
  const { host, come } = await makeRoom();
  const near = await come('Near', 210);
  say(await host.p.evaluate(() => !window.game().voice.on && !window.game().voice.insides.mic && !window.game().voice.insides.ctx), 'off by default: no microphone, no audio context');

  // --- The waiting room
  await Promise.all([turnOn(host), turnOn(near)]);
  const t = Date.now();
  for (const [a, b] of [[host, near], [near, host]]) await until(a.p, heardFrom, b.name, 20000).then(() => say(true, `${a.name} hears ${b.name} in the room`, `${Date.now() - t} ms after both turned it on at once`), () => say(false, `${a.name} does not hear ${b.name}`));
  const room = await ears(host, near); console.log('     in the room:', line(room));
  say(room.kbps > 8 && room.kbps < 34, 'about 24 kbit/s of sound', room.kbps);
  await until(host.p, () => window.game().voice.insides.dipped < 1, null, 8000).then(() => say(true, 'the game steps back while someone speaks'), () => say(false, 'the game does not step back'));
  if (shots) { await wait(6000); await until(host.p, heardFrom, 'Near', 9000).catch(() => undefined); } await shot(host, 'lobby');

  // --- On the island
  await host.p.click('#start');
  await until(near.p, () => window.game().session?.world.players.length, null, 90000);
  await until(host.p, () => window.game().session?.world.players.length, null, 90000);
  await host.p.evaluate(() => {
    const g = window.game(); const { session: s } = g; const w = s.game.world;
    s.bots.think = (p) => g.idleInput(p.aim);
    Object.assign(w, { phase: 'play', killerWait: 1e6 });
    w.players.forEach((p, i) => { p.role = i === w.players.length - 1 ? 'killer' : 'survivor'; });
    // A clear spot, away from everyone else: open sea level ground or not, both are put at the same height.
    window.spot = { x: w.players[0].x, z: w.players[0].z };
    s.game.step = () => { w.time += 1 / 60; };
    s.game.drive = () => undefined;
    window.put = (seat, x, z, more = {}) => { const me = w.players[0]; Object.assign(w.players[seat], { x: me.x + x, z: me.z + z, y: me.y, vx: 0, vz: 0, vy: 0, ...more }); };
    window.game().controls.yaw = 0; w.players[0].aim = 0; w.players[0].yaw = 0;
  });
  await near.p.evaluate(() => { const g = window.game(); g.session.tick = () => undefined; });
  const put = async (seat, x, z, more) => { await host.p.evaluate(([a, b, c, d]) => window.put(a, b, c, d), [seat, x, z, more]); await wait(1500); };
  // Walls are tried on their own, so here there are none.
  const at = {};
  // The match has just begun: until the line stands and their loudness is known, the first place would come out too quiet.
  await put(1, 0, 1);
  await until(host.p, (n) => { const f = [...window.game().voice.friends.values()].find((x) => x.name === n); return f?.heard && f.mouth.talking; }, near.name).catch(() => undefined);
  await wait(4000);
  for (const [name, x, z] of [['1 m ahead', 0, 1], ['6 m ahead', 0, 6], ['12 m ahead', 0, 12], ['20 m ahead', 0, 20], ['6 m behind', 0, -6], ['6 m left', 6, 0], ['6 m right', -6, 0], ['27 m ahead', 0, 27], ['40 m ahead', 0, 40]]) {
    await put(1, x, z);
    at[name] = await ears(host, near);
    at[name].all = +both(at[name]).toFixed(1);
    console.log(`     ${name.padEnd(12)}`, line(at[name]));
  }
  // Walls differ from island to island. They take 5 dB, which this allows for.
  say(at['1 m ahead'].all > at['6 m ahead'].all && at['6 m ahead'].all > at['12 m ahead'].all && at['12 m ahead'].all > at['20 m ahead'].all, 'quieter with every step away');
  say(at['1 m ahead'].all - at['20 m ahead'].all > 20, '20 m away it is only a murmur', `${(at['1 m ahead'].all - at['20 m ahead'].all).toFixed(1)} dB less than up close`);
  say(at['6 m left'].left - at['6 m left'].right > 9 && at['6 m right'].right - at['6 m right'].left > 9, 'it comes from the right side');
  say(at['27 m ahead'].all < -80, 'silent past 25 m');
  say(at['40 m ahead'].all < -80 && at['40 m ahead'].kbps < 0.5, 'and further off nothing is even sent', `${at['40 m ahead'].kbps} kbit/s`);
  const back = Date.now();
  await host.p.evaluate(() => window.put(1, 0, 3));
  await until(host.p, heardFrom, 'Near', 15000).then(() => say(true, 'heard again on coming back', `${Date.now() - back} ms, pauses in the babble included`), () => say(false, 'not heard on coming back'));

  // --- A real picture of the sign
  if (shots) {
    await put(1, 0.4, 4, { yaw: Math.PI, aim: Math.PI });
    await until(host.p, () => window.game().view.ready && document.querySelector('#card').hidden, null, 60000).catch(() => undefined);
    await wait(4000); await until(host.p, heardFrom, 'Near', 9000).catch(() => undefined); await shot(host, 'sign');
    await host.p.evaluate(() => { document.querySelector('#pause').hidden = false; });
    await wait(1500); await until(host.p, heardFrom, 'Near', 9000).catch(() => undefined); await shot(host, 'pause');
    await host.p.evaluate(() => { document.querySelector('#pause').hidden = true; });
  }

  // --- The dead
  await put(1, 0, 2, { status: 'ghost' });
  const dead = await ears(host, near); console.log('     a ghost 2 m away:', line(dead));
  say(both(dead) < -80 && dead.kbps < 0.5, 'the living get nothing from the dead');
  const alive = await ears(near, host); console.log('     what the ghost hears:', line(alive));
  say(both(alive) > -50, 'a ghost hears the living nearby');
  await put(1, 0, 2, { status: 'up' });

  // --- Silence by choice
  await near.p.evaluate(() => { document.activeElement?.blur(); }); await near.p.keyboard.press('t'); await wait(600);
  const quiet = await ears(host, near); say(both(quiet) < -80 && quiet.kbps < 0.5, 'T mutes me, and nothing is sent', line(quiet));
  say(await host.p.evaluate(() => [...window.game().voice.friends.values()].find((f) => f.name === 'Near').says.muted), 'friends can see that I am muted');
  await near.p.keyboard.press('t'); await wait(800);
  say(both(await ears(host, near)) > -45, 'T again and I am heard');
  await host.p.evaluate(() => document.querySelector('#voices button').click()); await wait(500);
  say(both(await ears(host, near)) < -80 && both(await ears(near, host)) > -45, 'silencing a friend works for me alone');
  await host.p.evaluate(() => document.querySelector('#voices button').click());

  if (people > 2) {
    const late = await come('Late', 290);
    await until(late.p, () => window.game().session?.world.players.length, null, 90000);
    const seat = await late.p.evaluate(() => window.game().session.me);
    await late.p.evaluate(() => { window.game().session.tick = () => undefined; localStorage.setItem('voice', 'on'); });
    await put(seat, 5, 0); await put(1, -5, 0);
    await late.p.evaluate(() => window.game().voice.turn(true));
    await until(host.p, heardFrom, 'Late', 20000).then(() => say(true, 'someone who comes late is heard'), () => say(false, 'someone who comes late is not heard'));
    const [l, r] = [await ears(host, late), await ears(host, near)];
    console.log('     Late 5 m to the left: ', line(l)); console.log('     Near 5 m to the right:', line(r));
    say(l.left - l.right > 7 && r.right - r.left > 7, 'two friends, one at each ear');
    const other = await ears(near, late); console.log('     between the guests, 10 m:', line(other));
    say(both(other) > -60 && other.kbps > 5, 'guests hear each other straight, not through the host');
    await put(seat, 60, 0);
    const [a, b] = [await ears(host, late), await ears(near, late)];
    say(a.kbps < 0.5 && b.kbps < 0.5, 'someone 60 m off sends to neither', `${a.kbps} and ${b.kbps} kbit/s`);
    await host.p.evaluate(() => { window.game().session.game.world.phase = 'over'; }); await wait(1500);
    say(both(await ears(host, late)) > -45, 'at the results everybody hears everybody');
    await late.p.evaluate(() => document.querySelector('#home2').click());
    await until(host.p, () => ![...window.game().voice.friends.values()].some((f) => f.name === 'Late'), null, 20000).then(() => say(true, 'someone who leaves is gone'), () => say(false, 'someone who left is still there'));
    say(await late.p.evaluate(() => !window.game().voice.insides.mic && !window.game().voice.insides.ctx), 'and their microphone is off');
  }
  await near.close(); all.splice(all.indexOf(near), 1);
  await until(host.p, () => !window.game().voice.friends.size, null, 30000).then(() => say(true, 'a closed tab is gone too'), () => say(false, 'a closed tab is still there'));
  await wait(500);
  say(await host.p.evaluate(() => window.game().voice.insides.dipped === 1), 'and the game is back at full volume');
}

/** Killer and survivors hear each other, both ways, whatever happens to them. Then the same with the sides changed. */
async function sides() {
  const { host, come } = await makeRoom();
  const near = await come('Near', 210);
  await Promise.all([turnOn(host), turnOn(near)]);
  await hearsHim(host, near, 'both speak in the room'); await hearsHim(near, host, 'and both hear');
  await host.p.click('#start');
  for (const b of [near, host]) await until(b.p, () => window.game().session?.world.players.length, null, 90000);
  await host.p.evaluate(() => {
    const g = window.game(); const { session: s } = g; const w = s.game.world;
    s.bots.think = (p) => g.idleInput(p.aim);
    Object.assign(w, { phase: 'play', killerWait: 1e6 });
    s.game.step = () => { w.time += 1 / 60; };
    s.game.drive = () => undefined;
    window.meet = (killer, his, hers) => {
      const [me, you] = w.players;
      w.players.forEach((p, i) => { p.role = i === killer ? 'killer' : 'survivor'; });
      for (const p of [me, you]) Object.assign(p, { status: 'up', hiding: -1, stun: 0, limp: 0, heldBy: -1, snared: 0, vx: 0, vy: 0, vz: 0 });
      Object.assign(me, killer ? hers : his); Object.assign(you, { x: me.x, z: me.z + 6, y: me.y }, killer ? his : hers);
    };
  });
  await near.p.evaluate(() => { window.game().session.tick = () => undefined; });
  const loud = async (ear, mouth, what) => { const e = await ears(ear, mouth); say(both(e) > -50, what, line(e)); };
  for (const killer of [0, 1]) for (const [what, his, hers] of [
    ['both on their feet', {}, {}], ['survivor hides', {}, { hiding: 0 }], ['survivor down', {}, { status: 'down', hp: 0 }], ['survivor carried', {}, { status: 'down', hp: 0, heldBy: killer }],
    ['killer shot', { stun: 3.5 }, {}], ['survivor shot', {}, { limp: 2.5 }],
  ]) {
    await host.p.evaluate((a) => window.meet(...a), [killer, his, hers]); await wait(1500);
    // The first time they have just come from the waiting room, each at the speed of their own computer.
    if (!killer && what === 'both on their feet') {
      const t = Date.now();
      for (const [a, b] of [[host, near], [near, host]]) await until(a.p, heardFrom, b.name, 20000).then(() => say(true, `${a.name} hears ${b.name} after the start`, `${Date.now() - t + 1500} ms`), () => say(false, `${a.name} does not hear ${b.name} after the start`));
      console.log('     on Near\'s side:', await near.p.evaluate(() => { const g = window.game(); const w = g.session.world; return JSON.stringify({ phase: w.phase, time: w.time, me: g.session.me, at: w.players.slice(0, 2).map((p) => [p.x, p.z, p.status, p.role]) }); }));
    }
    await loud(host, near, `${killer ? 'survivor hears killer' : 'killer hears survivor'}, ${what}`);
    await loud(near, host, `${killer ? 'killer hears survivor' : 'survivor hears killer'}, ${what}`);
  }
}

async function trouble() {
  const { host, come, code } = await makeRoom();
  await turnOn(host);
  const near = await come('Near', 210, { refuse: true });
  const label = (b) => b.p.textContent('#lobby .voice');
  await turnOn(near);
  await until(near.p, () => window.game().voice.problem, null, 10000).catch(() => undefined);
  say(/blocked/.test(await label(near)), 'a refused microphone is said on the button', await label(near));
  await hearsHim(near, host, 'and listening still works');
  say(await host.p.evaluate(() => [...window.game().voice.friends.values()][0].says.muted), 'friends see a crossed microphone');
  await near.close(); all.pop();

  const gone = await come('Gone', 260);
  await gone.p.evaluate(() => { const m = navigator.mediaDevices; window.realAsk = m.getUserMedia.bind(m); m.getUserMedia = () => Promise.reject(new DOMException('', 'NotFoundError')); });
  await turnOn(gone); await wait(800);
  say(/No microphone/.test(await label(gone)), 'no microphone is said on the button', await label(gone));
  await gone.p.evaluate(() => { navigator.mediaDevices.getUserMedia = window.realAsk; navigator.mediaDevices.dispatchEvent(new Event('devicechange')); });
  await hearsHim(host, gone, 'a microphone plugged in later just works');
  await gone.p.evaluate(() => { const { mic } = window.game().voice.insides; mic.stop(); mic.onended(); });
  await wait(2500);
  say(both(await ears(host, gone)) > -45, 'and so does another one after it is pulled out');

  // Several quick presses must end in the right state.
  for (let i = 0; i < 5; i++) await turnOn(gone);
  await wait(1500);
  say(await gone.p.evaluate(() => { const { voice } = window.game(); return !voice.on && !voice.insides.mic; }) && both(await ears(host, gone)) < -80, 'five quick presses end in off, with the microphone free');
  await turnOn(gone); await hearsHim(host, gone, 'on again and heard'); await hearsHim(gone, host, 'both ways');

  // A reload: the browser allows no sound before the first touch, but others hear at once.
  await gone.p.goto(`${url}/?test&again=1#${code}`); await until(gone.p, () => window.game?.().lobby); await blind(gone.p);
  await hearsHim(host, gone, 'after a reload voice is still on, without asking');
  const state = await gone.p.evaluate(() => window.game().voice.insides.ctx?.state);
  await gone.p.keyboard.press('Shift');
  await hearsHim(gone, host, `and he hears again after touching a key (sound was ${state})`);

  await host.p.evaluate(() => { const r = window.game().voice.room; for (const x of Object.values(r.getPeers())) x.connection.close(); });
  await wait(3000);
  await until(host.p, heardFrom, 'Gone', 45000).then(() => say(true, 'a cut line comes back with voice'), () => say(false, 'a cut line does not come back with voice'));
}

async function mixed() {
  const { host, come } = await makeRoom();
  await turnOn(host);
  const fox = await come('Fox', 200, { kind: 'firefox' });
  await turnOn(fox);
  await until(fox.p, heardFrom, 'Host', 25000).then(() => say(true, 'Firefox hears Chrome'), () => say(false, 'Firefox does not hear Chrome'));
  console.log('     inside Firefox:', await fox.p.evaluate(async () => {
    const { voice } = window.game();
    const f = [...voice.friends.values()][0];
    const { ctx } = voice.insides;
    const from = ctx?.currentTime;
    await new Promise((r) => setTimeout(r, 1500));
    const pc = f && voice.room.getPeers()[f.id]?.connection;
    const got = pc ? [...(await pc.getStats()).values()].filter((x) => x.type === 'inbound-rtp').map((x) => [x.kind, x.bytesReceived, x.audioLevel, x.totalAudioEnergy]) : [];
    return JSON.stringify({ on: voice.on, problem: voice.problem, sound: ctx?.state, clock: ctx && ctx.currentTime - from, known: f?.known, says: f?.says, line: f?.line, stream: f?.stream?.getAudioTracks().map((t) => [t.readyState, t.muted]), heard: !!f?.heard, loud: f?.heard?.loud, paused: f?.heard?.audio.paused, level: f?.mouth.level, got });
  }));
  // Its pretend microphone is a steady tone, which may be taken for noise, so only what arrives counts.
  const got = await ears(host, fox); console.log('     from Firefox:', line(got));
  say(got.kbps > 1, 'Chrome gets sound from Firefox');
}

for (const part of parts) {
  console.log(`--- ${part}`);
  try { await { main, sides, trouble, firefox: mixed }[part](); } catch (e) { say(false, 'the test itself', String(e.stack ?? e).slice(0, 600)); }
  await finishAll();
}
rmSync(temp, { recursive: true, force: true });
console.log(wrong ? `${wrong} wrong` : 'all good');
process.exit(wrong ? 1 : 0);
