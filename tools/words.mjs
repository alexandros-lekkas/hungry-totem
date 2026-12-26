// Fails when two words of a menu lie on one another, a word lies on a button, or something sticks out of its board, at every window size.
//   node tools/words.mjs [dir of the source = .] [--only settings,keys] [--sizes 700x600,...] [--phones] [--shots dir]
// The boards from their source without the island behind them, so it needs no graphics card and takes about half a minute.
// tools/overlap.mjs looks at whole screens in the real game.
import { mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const { chromium } = await import('playwright').catch(() => createRequire('/usr/local/lib/node_modules/')('playwright'));
const args = process.argv.slice(2);
const option = (name) => (args.includes(name) ? args.splice(args.indexOf(name), 2)[1] : undefined);
const [only, sizes, shots] = ['--only', '--sizes', '--shots'].map(option);
const phones = args.includes('--phones');
const root = resolve(args.find((a) => !a.startsWith('--')) ?? '.');
if (shots) mkdirSync(shots, { recursive: true });
const steps = (from, to, by) => Array.from({ length: Math.floor((to - from) / by) + 1 }, (_, i) => from + i * by);
const PHONES = '320x568 360x640 375x667 390x664 390x844 430x932 568x320 667x300 667x375 740x360 844x340 844x390 932x430'.split(' ');
const WINDOWS = [...steps(500, 1400, 50).flatMap((w) => steps(500, 900, 100).map((h) => `${w}x${h}`)), '480x360', '640x400', '1512x860', '1920x1080', '2560x1440'];
const every = (sizes?.split(',') ?? (phones ? PHONES : WINDOWS)).map((s) => s.split('x').map(Number));

/** In the page: the real boards, and a room with three friends. */
const PAGE = `
import '/src/ui.css'; import '/src/screens.css';
import { SettingsBoard } from '/src/settings-board.ts';
import { HouseBoard } from '/src/house.ts';
import { Manual } from '/src/manual.ts';
import { icon, slots } from '/src/ui.ts';
import '/src/whole.css'; import '/src/voice.css'; import '/src/phone.css'; import '/src/upright.css';
const touch = ${phones};
document.body.classList.toggle('fingers', touch);
const $ = (id) => document.getElementById(id);
$('hud').remove(); $('self').remove(); $('film').remove(); $('scene').remove();
document.body.append(Object.assign(document.createElement('style'), { textContent: '*, ::before, ::after { transition: none !important; animation: none !important; } body { background: #1b2a38; }' }));
for (const [id, name] of [['gear', 'gear'], ['sound', 'sound'], ['callin', 'invite']]) try { $(id).innerHTML = icon(name); } catch {}
if (!document.fullscreenEnabled) Object.defineProperty(document, 'fullscreenEnabled', { value: true });
// Two microphones with long names, for whoever has them.
const mics = [];
if (navigator.mediaDevices) navigator.mediaDevices.enumerateDevices = async () => mics;
const settings = new SettingsBoard(touch, { way: touch ? 'full' : undefined });
const lobby = { hosting: true, rules: {}, me: 0, picked: undefined, who: [['Bartholomew XI', 6], ['Maria', 5], ['WWWWWWWWWWWWWW', 2]].map(([name, look]) => ({ name, look })), fits: () => true, seats: () => 5, pick(n) { this.picked = n; }, choose(r) { this.rules = r; } };
const house = new HouseBoard(() => lobby, 5, () => undefined);
const manual = new Manual(touch);
const kept = document.querySelector('.kept');
const code = slots($('code')); slots($('tiles'));
const none = () => { settings.close(); house.close(); manual.close(); for (const id of ['menu', 'pause', 'end', 'home', 'join', 'solo', 'school', 'lobby']) $(id).hidden = true; };
const menu = (id) => { $('menu').hidden = false; $(id).hidden = false; };
const press = (css) => document.querySelector(css).click();
const SCREENS = {
  home: () => menu('home'), join: () => menu('join'), solo: () => menu('solo'),
  lobby: () => { menu('lobby'); code.show('ABCDE'); $('invite').textContent = 'Copy link'; $('start').hidden = $('duel').hidden = false; house.show(); },
  guest: () => { menu('lobby'); $('start').hidden = $('duel').hidden = true; $('wait').textContent = 'You are in as soon as a place is free.'; },
  pause: () => { $('pause').hidden = false; $('calloff').hidden = false; },
  settings: () => settings.open(),
  settingsmics: async () => { mics.push(...['Headset (Jabra Link 380) (0b0e:24c8)', 'MacBook Pro Microphone (Built-in)'].map((label, i) => ({ kind: 'audioinput', label, deviceId: 'm' + i }))); settings.open(); await new Promise((r) => setTimeout(r, 50)); kept.hidden = false; mics.length = 0; },
  sure: () => { settings.open(); kept.hidden = false; press('.sets:not(.keys) .quiet'); },
  ...(touch ? {} : { keys: () => { settings.open(); press('#rekey'); } }),
  controls: () => void manual.open(), controlskiller: () => void manual.open(true),
  house: () => { menu('lobby'); house.open(); },
  housemore: () => { menu('lobby'); house.open(); if (!document.querySelector('.tiles')) press('#house-more'); },
  housenight: () => { SCREENS.housemore(); press('#house-night'); },
  housewho: () => { SCREENS.housemore(); press('#house-who'); },
  housekiller: () => { SCREENS.housemore(); press('#house-killer'); },
  // The longest words on the tiles.
  housefull: () => { lobby.rules = { killer: 'fisherman', night: 'balloon', bots: 4, gentle: true }; SCREENS.housemore(); lobby.rules = {}; },
};
window.names = Object.keys(SCREENS);
window.show = async (name) => { none(); $('wait').textContent = ''; await SCREENS[name](); };
await Promise.all([document.fonts.load('20px Stranded'), document.fonts.load('600 20px Cabin')]); await document.fonts.ready;
window.up = 1;
`;

/** In the page: every word and everything to press, and what is wrong with where it is. */
const look = (frame) => {
  const d = frame.contentDocument, w = frame.contentWindow, W = w.innerWidth, H = w.innerHeight, wrong = [];
  const seen = (e) => e.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  const roll = [...d.querySelectorAll('#settings, #house')].find(seen);
  const things = [];
  const walk = d.createTreeWalker(d.body, NodeFilter.SHOW_TEXT);
  for (let n; (n = walk.nextNode()); ) {
    const e = n.parentElement;
    if (!n.data.trim() || !e || /SCRIPT|STYLE/.test(e.tagName) || !seen(e) || e.closest('.ui-icon, #told')) continue;
    const r = d.createRange(); r.selectNodeContents(n);
    // The letters themselves: a line is higher than they are.
    // Where a name ends in dots, it ends there.
    const dots = [e, e.parentElement].find((p) => w.getComputedStyle(p).textOverflow === 'ellipsis')?.getBoundingClientRect();
    for (const q of r.getClientRects()) if (q.width > 1) things.push({ e, name: n.data.trim().slice(0, 24), word: 1, l: q.left, r: dots ? Math.min(q.right, dots.right) : q.right, t: q.top + q.height * 0.24, b: q.bottom - q.height * 0.24 });
  }
  for (const e of d.querySelectorAll('input.range, .btn.round, .key:not(:empty)')) if (seen(e)) { const q = e.getBoundingClientRect(); if (q.width) things.push({ e, name: '<' + (e.id || e.ariaLabel || e.className) + '>', l: q.left + 1, r: q.right - 1, t: q.top + q.height * 0.2, b: q.bottom - q.height * 0.2 }); }
  for (let i = 0; i < things.length; i++) {
    const a = things[i];
    const stays = a.e.closest('#settings > .btn.round');
    const board = a.e.closest('.board')?.getBoundingClientRect();
    if (a.l < -1 || a.r > W + 1) wrong.push(`${a.name} outside the window`);
    if (board && (a.l < board.left + 14 || a.r > board.right - 14 || a.t < board.top + 8 || a.b > board.bottom - 8)) wrong.push(`${a.name} outside the board`);
    if (!stays && (roll ? a.t + roll.scrollTop < 0 || a.b + roll.scrollTop > roll.scrollHeight : a.t < -1 || a.b > H + 1)) wrong.push(`${a.name} cannot be reached`);
    // Cut off in the middle.
    for (let p = a.e; a.word && p && p !== d.body; p = p.parentElement) if (w.getComputedStyle(p).overflowX === 'hidden' && p !== roll) { const q = p.getBoundingClientRect(); if (a.r > q.right + 2 && w.getComputedStyle(p).textOverflow !== 'ellipsis') wrong.push(`${a.name} cut off`); }
    for (let j = i + 1; j < things.length; j++) {
      const b = things[j];
      if (a.e.contains(b.e) || b.e.contains(a.e) || stays || b.e.closest('#settings > .btn.round')) continue;
      if (Math.min(a.r, b.r) - Math.max(a.l, b.l) > 1.5 && Math.min(a.b, b.b) - Math.max(a.t, b.t) > 1.5) wrong.push(`${a.name} x ${b.name}`);
    }
  }
  // A tile's words are ours and have room. Only a friend's name may end in dots.
  for (const e of d.querySelectorAll('.three span, .tile:not(#house-who) > span, .tile small')) if (seen(e) && e.scrollWidth > e.clientWidth + 1 && e.clientWidth) wrong.push(`${e.textContent} ends in dots`);
  for (const e of d.querySelectorAll('.tile small')) if (seen(e) && e.getBoundingClientRect().right > e.parentElement.getBoundingClientRect().right - 2) wrong.push(`${e.textContent} sticks out of its tile`);
  for (const b of d.querySelectorAll('.steps .btn')) for (const e of d.querySelectorAll('.tile')) if (seen(b)) { const p = b.getBoundingClientRect(), q = e.getBoundingClientRect(); if (Math.min(p.right, q.right) - Math.max(p.left, q.left) > 1 && Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > 1) wrong.push(`<${b.id}> on <${e.id}>`); }
  return wrong;
};

const { createServer } = await import(join(root, 'node_modules/vite/dist/node/index.js'));
const html = readFileSync(join(root, 'index.html'), 'utf8').replace(/<script[\s\S]*?<\/script>/g, '');
const cache = join(process.env.TMPDIR ?? tmpdir(), `totem-words-${process.pid}`);
const vite = await createServer({ root, configFile: false, logLevel: 'error', cacheDir: cache, optimizeDeps: { noDiscovery: true }, server: { port: 0, host: '127.0.0.1', hmr: false, watch: null },
  plugins: [{ name: 'words', resolveId: (id) => (id === '/words-page.js' ? id : undefined), load: (id) => (id === '/words-page.js' ? PAGE : undefined),
    configureServer: (s) => void s.middlewares.use((req, res, next) => {
      if (req.url === '/words') return void res.setHeader('content-type', 'text/html').end(html.replace('</body>', '<script type="module" src="/words-page.js"></script></body>'));
      if (req.url === '/frame') return void res.setHeader('content-type', 'text/html').end('<!doctype html><style>*{margin:0}iframe{border:0;display:block}</style><iframe src="/words" allow="fullscreen"></iframe>');
      next();
    }) }] });
await vite.listen();
const url = `http://127.0.0.1:${vite.httpServer.address().port}`;
const browser = await chromium.launch({ channel: 'chrome', args: ['--disable-gpu'] });
let bad = 0, looked = 0;
try {
  const page = await browser.newPage({ viewport: { width: 1000, height: 800 }, hasTouch: phones, ...(phones ? { isMobile: true, deviceScaleFactor: 2 } : {}) });
  page.on('pageerror', (e) => { bad++; console.log('BAD page error', String(e)); });
  await page.goto(`${url}/frame`);
  await page.waitForFunction(() => frames[0]?.up, null, { timeout: 60000 });
  const names = (await page.evaluate(() => frames[0].names)).filter((n) => !only || only.split(',').includes(n));
  for (const name of names) {
    // The picture of all keys has letters of 12 px, and nobody plays in less than this. A room on a phone is overlap.mjs's: it needs the people in it.
    if (phones && name === 'lobby') continue;
    const list = name.startsWith('controls') ? every.filter(([w]) => w >= 500 || phones) : every;
    const found = await page.evaluate(async ([name, list, src]) => {
      const look = eval(`(${src})`), frame = document.querySelector('iframe'), out = {};
      await frames[0].show(name);
      for (const [w, h] of list) {
        frame.style.width = `${w}px`; frame.style.height = `${h}px`;
        await new Promise((done) => frames[0].requestAnimationFrame(() => setTimeout(done)));
        for (const what of new Set(look(frame))) (out[what] ??= []).push(`${w}x${h}`);
      }
      return out;
    }, [name, list, look.toString()]);
    looked += list.length;
    const all = Object.entries(found);
    bad += all.length;
    const at = new Set(all.flatMap(([, where]) => where)).size;
    console.log(all.length ? `BAD ${name}: at ${at} of ${list.length} sizes` : `ok  ${name}`);
    for (const [what, where] of all.sort((a, b) => b[1].length - a[1].length).slice(0, 14)) console.log(`      ${what}: ${where.length} (${where.slice(0, 4).join(' ')}${where.length > 4 ? ' ... ' + where.at(-1) : ''})`);
    if (shots) for (const [w, h] of sizes ? list : list.filter(([w, h]) => phones || (h === 600 && [550, 700, 850, 1000, 1250].includes(w)))) {
      await page.setViewportSize({ width: w, height: h });
      await page.evaluate(([w, h]) => { const f = document.querySelector('iframe'); f.style.width = `${w}px`; f.style.height = `${h}px`; }, [w, h]);
      await page.waitForTimeout(80);
      await page.screenshot({ path: join(shots, `${name}-${w}x${h}.png`) });
    }
  }
} finally { await browser.close(); await vite.close(); }
console.log(bad ? `${bad} BAD` : `all ok, ${looked} looks`);
process.exit(bad ? 1 : 0);
