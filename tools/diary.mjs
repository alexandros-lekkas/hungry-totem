/**
 * Two browsers play a match in one room against a copy of the worker on this machine, and its story is read back from the log.
 *   npm run build && node tools/diary.mjs [--seconds 200] [--draw] [--out folder] [--port 8797]
 * After --seconds the match is brought to its end. The friend closes the page half way in a second match. Nothing is drawn without --draw. Never the live site or its relays.
 */
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const args = process.argv.slice(2);
const opt = (name, other) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : other);
const port = Number(opt('port', 8797)), seconds = Number(opt('seconds', 200)), draws = args.includes('--draw'), out = opt('out', tmpdir());
const site = `http://127.0.0.1:${port}`, KEY = 'only-for-this-test';
const { chromium } = createRequire(process.env.PLAYWRIGHT_AT ?? '/usr/local/lib/node_modules/')('playwright');
const dir = mkdtempSync(join(tmpdir(), 'diary-'));
const worker = spawn(process.execPath, ['node_modules/wrangler/bin/wrangler.js', 'dev', '--local', '--ip', '127.0.0.1', '--port', String(port), '--inspector-port', String(port + 100), '--persist-to', dir, '--show-interactive-dev-session=false', '--var', `LOG_KEY:${KEY}`], { env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' }, stdio: 'ignore' });
process.on('exit', () => { worker.kill(); rmSync(dir, { recursive: true, force: true }); });
for (const how of ['SIGINT', 'SIGTERM']) process.on(how, () => process.exit(1));
while (!(await fetch(site).then((r) => r.ok, () => false))) {
  if (worker.exitCode !== null) throw new Error('The copy did not start. Is there a build in dist?');
  await new Promise((r) => setTimeout(r, 300));
}
let wrong = 0;
const say = (good, what, more = '') => { if (!good) wrong++; console.log(good ? 'good ' : 'WRONG', what, more); };

/** Just enough of a relay to introduce the two. */
const asked = new Set();
const relay = (ws) => {
  const mine = new Map();
  const put = (to, message) => { try { to.send(JSON.stringify(message)); } catch { /* They left. */ } };
  ws.onMessage((raw) => {
    const [type, a, filter] = JSON.parse(raw);
    if (type === 'REQ' || type === 'CLOSE') { asked.delete(mine.get(a)); mine.delete(a); }
    if (type === 'REQ') { const ask = { ws, id: a, filter, url: ws.url() }; mine.set(a, ask); asked.add(ask); put(ws, ['EOSE', a]); }
    if (type !== 'EVENT') return;
    put(ws, ['OK', a.id, true, '']);
    const topic = a.tags.find((t) => t[0] === 'x')?.[1];
    for (const q of asked) if (q.url === ws.url() && q.filter.kinds.includes(a.kind) && q.filter['#x'].includes(topic)) put(q.ws, ['EVENT', q.id, a]);
  });
  ws.onClose(() => { for (const q of mine.values()) asked.delete(q); });
};
const blind = () => {
  let game;
  Object.defineProperty(window, 'game', { get: () => game, set(f) {
    game = f;
    Object.defineProperty(f().view, 'ready', { value: true });
    // Empty stand-ins for the things of the island: the hints shake one that is refused.
    Object.assign(f().view, { render() {}, async begin(world) { this.items = world.items.map(() => new this.match.constructor()); } });
    // Faces nobody sees: software takes minutes over their shaders.
    Object.assign(f().portrait, { async begin() {} });
    Object.assign(f().stage, { render: () => false, show() {}, spots: () => [] });
  } });
};
const browser = await chromium.launch({ channel: 'chrome', args: [...(draws ? ['--use-angle=vulkan'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']), '--ignore-gpu-blocklist', '--mute-audio'] });
const open = async (name, path = '', fresh = false) => {
  const context = await browser.newContext({ viewport: { width: 640, height: 400 } });
  const page = await context.newPage();
  const posts = [];
  page.on('pageerror', (e) => say(false, `${name}: an error`, String(e).slice(0, 300)));
  page.on('request', (r) => { if (r.url().endsWith('/log')) posts.push(r.postData()?.length ?? 0); });
  if (!fresh) await page.addInitScript((n) => { localStorage.setItem('name', n); localStorage.setItem('taught', '1'); localStorage.setItem('nights', '9'); }, `${name}Name`);
  if (!draws) await page.addInitScript(blind);
  await page.routeWebSocket(/^wss:/, relay);
  await page.goto(`${site}/?test${path}`);
  await page.waitForFunction(() => window.game);
  return { page, posts, context };
};
const began = Date.now(), step = (what) => console.log(`       ${Math.round((Date.now() - began) / 1000)} s: ${what}`);
const on = (p, name) => p.page.waitForFunction(() => window.game().doing === 'match', null, { timeout: 240_000 }).then(() => step(`${name} is in the match`), async (e) => {
  throw new Error(`${name} did not get into the match: ${await p.page.evaluate(() => { const g = window.game(); return JSON.stringify({ doing: g.doing, phase: g.session?.world?.phase, guests: g.lobby?.guests?.size, hidden: document.hidden, shown: [...document.querySelectorAll('body > *:not([hidden])')].map((n) => n.id).filter(Boolean) }); })}`, { cause: e });
});
/** The host's own person plays as a computer player would. The friend walks from thing to thing and presses E, also where there is nothing. */
const play = async (host, guest) => {
  await host.page.evaluate(() => {
    const { controls, session } = window.game();
    controls.read = () => ({ ...window.game().session.bots.think(session.game.world.players[session.me]), here: true });
  });
  await guest.page.evaluate(() => {
    let n = 0;
    const { controls, idleInput } = window.game();
    controls.read = () => {
      const { world, me } = window.game().session, p = world.players[me];
      const goal = world.items.filter((i) => i.holder === -1 && ['battery', 'propeller', 'fuel can', 'coconut'].includes(i.kind)).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[Math.floor(n / 900) % 3];
      const yaw = goal ? Math.atan2(goal.x - p.x, goal.z - p.z) : 0;
      n++;
      return { ...idleInput(yaw), mx: Math.sin(yaw), mz: Math.cos(yaw), sprint: n % 600 < 200, jump: n % 240 === 0, use: n % 50 < 2, tapUse: n % 50 === 0, act: n % 170 === 0, here: true };
    };
  });
};
try {
  const host = await open('Host');
  await host.page.click('#host'); await host.page.click('#make');
  const code = (await host.page.textContent('#code')).trim();
  const guest = await open('Guest', `#${code}`);
  await host.page.waitForFunction(() => window.game().lobby.guests.size === 1, null, { timeout: 60_000 });
  // The log looks once a second who is in the room.
  await host.page.waitForTimeout(2500);
  for (const round of [1, 2]) {
    await host.page.evaluate(() => document.querySelector('#start').click());
    step(`match ${round} is asked for`);
    await Promise.all([on(host, 'Host'), on(guest, 'Guest')]);
    await play(host, guest);
    if (round === 1) {
      await host.page.waitForTimeout(seconds * 1000);
      await host.page.evaluate(() => { window.game().session.game.world.phase = 'over'; });
      for (const p of [host, guest]) await p.page.waitForFunction(() => !document.querySelector('#end').hidden, null, { timeout: 30_000 });
      await host.page.evaluate(() => document.querySelector('#again').click());
      await guest.page.waitForFunction(() => !document.querySelector('#lobby').hidden && !document.querySelector('#menu').hidden);
    } else {
      await host.page.waitForTimeout(25_000);
      await guest.page.close({ runBeforeUnload: true });
      await host.page.waitForTimeout(14_000);
      await host.page.evaluate(() => document.querySelector('#leave, #quit') && document.querySelector('#quit').click());
      await host.page.waitForTimeout(1000);
    }
  }
  // Somebody new looks at the settings, begins the tutorial and closes the page in it.
  const fresh = await open('Fresh', '', true);
  await fresh.page.evaluate(() => document.querySelector('#gear').click());
  await fresh.page.waitForTimeout(2500);
  await fresh.page.keyboard.press('Escape');
  await fresh.page.evaluate(() => { document.querySelector('#learn').click(); });
  await fresh.page.waitForFunction(() => window.game().where.what.startsWith('lesson'), null, { timeout: 120_000 });
  await fresh.page.waitForTimeout(6000);
  if (args.includes('--out')) await fresh.page.screenshot({ path: join(out, 'fresh.png') });
  await fresh.page.close({ runBeforeUnload: true });
  // And comes back a little later.
  const later = await fresh.context.newPage();
  await later.goto(`${site}/?test`);
  await later.waitForFunction(() => window.game);
  await later.waitForTimeout(5000);
  await later.close({ runBeforeUnload: true });
  // Somebody with a page from before.
  const old = await fetch(`${site}/log`, { method: 'POST', headers: { origin: site, 'content-type': 'text/plain;charset=UTF-8', 'user-agent': 'Mozilla/5.0 Old/1' }, body: JSON.stringify({ id: 'oldpage1', n: 0, lines: [{ t: 0, kind: 'device', browser: 'Old/1', card: 'Old card', window: [3, 4] }, { t: 5, kind: 'speed', phase: 'play', fps: 50, mid: 20, draw: { sharp: 1 } }] }) }).then((r) => r.status);
  say(old === 204, 'a page of the old kind is still taken');
  await host.page.close({ runBeforeUnload: true });
  await new Promise((r) => setTimeout(r, 1500));
  console.log(`       reports: host ${host.posts.length}, ${host.posts.reduce((a, b) => a + b, 0)} bytes; friend ${guest.posts.length}, ${guest.posts.reduce((a, b) => a + b, 0)} bytes, both matches together`);

  const logs = (...more) => spawnSync(process.execPath, ['tools/logs.mjs', ...more, '--site', site, '--out', out], { encoding: 'utf8', env: { ...process.env, LOG_KEY: KEY } });
  const list = logs('matches', '--tests').stdout.trim().split('\n'), ids = list.map((l) => l.split(/\s+/)[2]);
  console.log(list.join('\n'));
  say(list.length === 2, 'two matches, each once', String(list.length));
  const stories = ids.map((id) => { const r = logs('match', id, '--tests'); if (r.status) console.log(r.stderr); return r.stdout; });
  say(/2 people and/.test(stories[0]) && /the end:/.test(stories[0]) && !/never said/.test(stories[0]), 'the first is told to its end by both');
  say(/person \d.* LEAVES by closing the page/.test(stories[1] ?? ''), 'the second says that the friend closed the page');
  say(/LEAVES by the menu/.test(stories[1] ?? ''), 'and that the host left by the menu');
  const rows = await (await fetch(`${site}/logs`, { headers: { authorization: `Bearer ${KEY}` } })).text();
  say(!rows.includes(code) && !/HostName|GuestName/.test(rows), 'no name and no room code in the store');
  const store = JSON.parse(rows).flatMap((r) => JSON.parse(r.body).lines.map((l) => ({ id: r.id, ...l })));
  const guestId = store.find((l) => l.kind === 'join')?.id;
  say(!!guestId && !store.some((l) => l.id === guestId && l.kind === 'whole'), 'the friend’s page never wrote who everybody was');
  say(!logs('visits').stdout.includes('SwiftShader') && logs('visits').stdout.includes('Old card'), 'our own browsers are kept apart');
  const gave = logs('giveups', '--tests');
  say(/tutorial, \w+, \d+ s/.test(gave.stdout) && /saw the menu +4 of 4/.test(gave.stdout), 'it says that somebody new gave up in the tutorial', gave.stderr.slice(0, 400));
  say(/Came back.*\(1\)\n +1 {2}tutorial, \w+/.test(gave.stdout), 'that they came back, and where they had stopped');
  say(/friends came: 1 of 1/.test(gave.stdout), 'and that a friend came into the room');
  console.log(`\n${gave.stdout}\n${store.filter((l) => l.kind === 'screen').map((l) => `${l.id.slice(-4)} ${l.t} ${l.what} ${l.people ?? ''}`).join('\n')}`);
  console.log(`\n${stories[0]}\n${stories[1]}\n${logs('week', '--tests').stdout}\n${logs('visits', '--tests').stdout}`);
  const paper = await browser.newPage({ viewport: { width: 1200, height: 1000 } });
  for (const id of ids) {
    await paper.setContent(`<body style="margin:0">${readFileSync(join(out, `match-${id}.svg`), 'utf8')}`);
    await paper.locator('svg').first().screenshot({ path: join(out, `match-${id}.png`) });
    writeFileSync(join(out, `match-${id}.txt`), stories[ids.indexOf(id)]);
  }
} catch (e) { say(false, 'the test itself', e.stack); } finally { await browser.close(); }
console.log(wrong ? `${wrong} wrong` : 'All good.');
process.exit(wrong ? 1 : 0);
