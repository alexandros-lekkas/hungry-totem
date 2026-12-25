// Changes every setting on both boards with a finger, one after the other, and fails when a board closes, jumps to another page or rolls away.
//   node tools/boards.mjs [dir of the source = .] [--webkit] [--shots dir]
// The boards from their source without the island behind them, so it needs no graphics card. --webkit: the engine of an iPhone.
import { mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const { chromium, webkit } = await import('playwright').catch(() => createRequire('/usr/local/lib/node_modules/')('playwright'));
const args = process.argv.slice(2);
const at = args.indexOf('--shots');
const shots = at < 0 ? undefined : args.splice(at, 2)[1];
const root = resolve(args.find((a) => !a.startsWith('--')) ?? '.');
if (shots) mkdirSync(shots, { recursive: true });

/** In the page: the real boards, the real way back of a phone, and a room of three. */
const PAGE = `
import '/src/ui.css'; import '/src/screens.css'; import '/src/voice.css'; import '/src/phone.css'; import '/src/upright.css';
import { SettingsBoard } from '/src/settings-board.ts';
import { HouseBoard } from '/src/house.ts';
import { settings as kept } from '/src/settings.ts';
import { mindBack, watchPhone } from '/src/phone.ts';
import { icon } from '/src/ui.ts';
document.body.classList.add('fingers');
const $ = (id) => document.getElementById(id);
for (const id of ['hud', 'self', 'film', 'scene']) $(id)?.remove();
document.body.append(Object.assign(document.createElement('style'), { textContent: 'body { background: #1b2a38; }' }));
$('gear').innerHTML = icon('gear');
const mics = ['Headset', 'Built-in'].map((label, i) => ({ kind: 'audioinput', label, deviceId: 'm' + i }));
if (navigator.mediaDevices) navigator.mediaDevices.enumerateDevices = async () => mics;
const settings = new SettingsBoard(true, { way: undefined });
const lobby = { hosting: true, rules: {}, me: 0, picked: undefined, who: [['Ana', 6], ['Maria', 5], ['Sam', 2]].map(([name, look]) => ({ name, look })), fits: () => true, seats: () => 5, pick(n) { this.picked = n; house.show(); }, choose(r) { this.rules = r; house.show(); } };
const house = new HouseBoard(() => lobby, 5, () => undefined);
watchPhone();
mindBack(() => { window.backs = (window.backs ?? 0) + 1; settings.isOpen ? settings.back() : house.back(); return true; });
for (const id of ['pause', 'end', 'home', 'join', 'solo', 'school']) if ($(id)) $(id).hidden = true;
$('menu').hidden = $('lobby').hidden = false;
house.show();
$('gear').onclick = () => settings.open();
Object.assign(window, { lobby, house, settings, kept });
await document.fonts.ready;
window.up = 1;
`;
const { createServer } = await import(join(root, 'node_modules/vite/dist/node/index.js'));
const html = readFileSync(join(root, 'index.html'), 'utf8').replace(/<script[\s\S]*?<\/script>/g, '');
const vite = await createServer({ root, configFile: false, logLevel: 'error', cacheDir: join(process.env.TMPDIR ?? tmpdir(), `totem-boards-${process.pid}`), optimizeDeps: { noDiscovery: true }, server: { port: 0, host: '127.0.0.1', hmr: false, watch: null },
  plugins: [{ name: 'boards', resolveId: (id) => (id === '/boards-page.js' ? id : undefined), load: (id) => (id === '/boards-page.js' ? PAGE : undefined),
    configureServer: (s) => void s.middlewares.use((req, res, next) => (req.url === '/boards' ? void res.setHeader('content-type', 'text/html').end(html.replace('</body>', '<script type="module" src="/boards-page.js"></script></body>')) : next())) }] });
await vite.listen();
const browser = args.includes('--webkit') ? await webkit.launch() : await chromium.launch({ channel: 'chrome', args: ['--disable-gpu'] });
let bad = 0, changes = 0;
const say = (what) => { bad++; console.log('BAD', what); };
try {
  // All three phones at once.
  await Promise.all([[390, 664], [320, 568], [844, 390]].map(async ([width, height]) => {
    const page = await browser.newPage({ viewport: { width, height }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
    const size = `${width}x${height}`;
    page.setDefaultTimeout(8000);
    page.on('pageerror', (e) => say(`${size} page error ${e}`));
    await page.goto(`http://127.0.0.1:${vite.httpServer.address().port}/boards`, { timeout: 40000 });
    await page.waitForFunction(() => window.up, null, { timeout: 40000 });
    const shot = (name) => shots && page.screenshot({ path: join(shots, `${name}-${size}.png`) });
    const now = () => page.evaluate(() => {
      const box = document.querySelector('#settings:not([hidden]), #house:not([hidden])');
      return { box: box?.id, page: box?.querySelector('h2')?.textContent ?? '', roll: Math.round(box?.scrollTop ?? 0), rolls: box ? box.scrollHeight - box.clientHeight : 0, rules: JSON.stringify([window.lobby.rules, window.lobby.picked]), kept: JSON.stringify(window.kept) };
    });
    /** One finger on it, in the middle or `along` it. What stands there a moment later? */
    const tap = async (css, n = 0, along = 0.5) => {
      const thing = page.locator(css).nth(n);
      await thing.evaluate((e) => e.scrollIntoView({ block: 'center' }));
      const [r, before] = [await thing.boundingBox(), await now()];
      await page.touchscreen.tap(r.x + r.width * along, r.y + r.height / 2);
      await page.waitForTimeout(400);
      return [before, await now()];
    };
    /** The same, and the board has to stay as it is. */
    const change = async (name, css, n, along) => {
      const [before, after] = await tap(css, n, along);
      changes++;
      if (after.box !== before.box) { say(`${size} ${name}: the board is closed`); return false; }
      if (after.page !== before.page) { say(`${size} ${name}: from "${before.page}" to "${after.page || 'the board'}"`); return false; }
      if (Math.abs(after.roll - Math.min(before.roll, after.rolls)) > 1) say(`${size} ${name}: rolled from ${before.roll} to ${after.roll}`);
      return [before, after];
    };
    /** A finger that goes down beside the board and rolls, then a clear tap there. */
    const besides = async (name) => {
      if (!args.includes('--webkit')) {
        const cdp = await page.context().newCDPSession(page);
        const at = (type, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: y === undefined ? [] : [{ x: 3, y }] });
        await at('touchStart', height / 2);
        for (let i = 1; i < 9; i++) await at('touchMove', height / 2 - i * 9);
        await at('touchEnd');
        await page.waitForTimeout(300);
        if (!(await now()).box) return say(`${size}: a finger that rolls beside ${name} closes it`);
      }
      await page.touchscreen.tap(3, height / 2);
      await page.waitForTimeout(300);
      if ((await now()).box) say(`${size}: a tap beside ${name} does not close it`);
    };
    const count = (css) => page.locator(css).count();
    const wide = async () => {
      if (!(await now()).box) await tap('#tonight');
      if (await count('#house .choices')) await tap('#house-back');
      if (!(await count('#house .tiles'))) await tap('#house-more');
    };

    // --- The host's board ---
    await wide();
    await shot('house');
    for (let i = 0; i < await count('#house .three .choice'); i++) { await wide(); await change(`big ${i + 1}`, '#house .three .choice', i); }
    for (const id of ['killer', 'night', 'island']) {
      const open = async () => { if (await count('#house .choices')) return; await wide(); await tap(`#house-${id}`); };
      await open();
      for (let i = 0, all = await count('#house .choices .choice'); i < all; i++) {
        await open();
        if (i >= await count('#house .choices .choice')) { say(`${size} ${id} ${i + 1}: the card is gone`); continue; }
        const was = await page.locator('#house .choices .choice').nth(i).getAttribute('aria-pressed');
        const went = await change(`${id} ${i + 1}`, '#house .choices .choice', i);
        if (went && was === 'false' && went[0].rules === went[1].rules) say(`${size} ${id} ${i + 1}: nothing is changed`);
      }
      await shot(`house-${id}`);
      if (await count('#house .choices')) await tap('#house-back');
      if ((await now()).box !== 'house') say(`${size} ${id}: back leaves the board`);
    }
    await wide();
    for (const id of ['further', 'further', 'fewer', 'fewer', 'skill', 'skill']) { await wide(); await change(id, `#house-${id}`); }
    // Somebody comes in, and goes again, while a finger is on a card.
    if (!args.includes('--webkit')) {
      const cdp = await page.context().newCDPSession(page);
      const press = async (css, n, meanwhile) => {
        const r = await page.locator(css).nth(n).boundingBox();
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: r.x + r.width / 2, y: r.y + r.height / 2 }] });
        await page.evaluate(meanwhile);
        await page.waitForTimeout(60);
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await page.waitForTimeout(400);
        changes++;
        return page.evaluate(() => [window.lobby.rules, window.lobby.who[window.lobby.picked]?.name, document.querySelectorAll('#house .choices .choice').length]);
      };
      await wide();
      const [rules] = await press('#house .three .choice', 1, () => { lobby.who = [...lobby.who, { name: 'Tom', look: 1 }]; house.show(); });
      if (!rules.gentle) say(`${size}: a friend comes in and the press is lost`);
      await wide();
      await tap('#house-killer');
      // Sam's card, and Maria leaves: Sam has another number now.
      const [, name, cards] = await press('#house .choices .choice', 3, () => { lobby.who = lobby.who.filter((w) => w.name !== 'Maria'); house.show(); });
      if (name !== 'Sam') say(`${size}: a friend leaves and the press on Sam picks ${name}`);
      if (cards !== 5) say(`${size}: the one who left still has a card`);
      await tap('#house-back');
    }
    await besides("the host's board");
    await wide();
    await tap('#house-back');
    if ((await now()).box) say(`${size}: back does not close the host's board`);

    // --- The settings of the game ---
    const sets = async () => { if (!(await now()).box) await page.evaluate(() => document.getElementById('gear').click()); await page.waitForTimeout(60); };
    await sets();
    await shot('settings');
    const rows = await page.evaluate(() => [...document.querySelectorAll('#settings .sets:not(.keys) .set')].map((row, i) => { row.dataset.n = i; return [i, row.querySelector('span')?.textContent || 'which microphone', row.querySelectorAll('.picks label').length, !!row.querySelector('.range'), row.checkVisibility() ? row.querySelectorAll('.btn').length : 0, row.checkVisibility()]; }));
    for (const [i, name, picks, slides, buttons, seen] of rows) {
      if (!seen) continue;
      // The last one first, so that each press changes something.
      for (let n = picks - 1; n >= 0; n--) { await sets(); await change(`${name} ${n + 1}`, `[data-n="${i}"] .picks label`, n); }
      if (slides) for (const along of [0.25, 0.7]) { await sets(); const went = await change(`${name} at ${along}`, `[data-n="${i}"] .range`, 0, along); if (went && went[0].kept === went[1].kept) say(`${size} ${name}: nothing is changed`); }
      for (let n = 0; n < buttons; n++) { await sets(); await change(`${name} ${n + 1}`, `[data-n="${i}"] .btn`, n); }
    }
    for (const what of ['Reset', 'Sure?']) { await sets(); await change(what, '#settings .sets:not(.keys) .quiet'); }
    await besides('the settings');
    await sets();
    await page.locator('#settings > .btn.round').tap();
    await page.waitForTimeout(100);
    if ((await now()).box) say(`${size}: back does not close the settings`);
    if (await page.evaluate(() => window.backs)) say(`${size}: the page went back by itself`);
    await page.close();
  }));
} finally { await browser.close(); await vite.close(); }
console.log(bad ? `${bad} BAD of ${changes} changes` : `all ok, ${changes} changes`);
process.exit(bad ? 1 : 0);
