// Changes everything on the settings board, then the view, the look, the voice and a silenced friend, loads the page again and looks whether it all came back.
//   node tools/remembered.mjs <unpacked build> [chrome|webkit|firefox]
import { createRequire } from 'node:module';
import { serve } from './serve.mjs';
const [dist, kind = 'chrome'] = process.argv.slice(2);
const pw = createRequire(process.env.PLAYWRIGHT_AT ?? '/usr/local/lib/node_modules/')('playwright');
const url = await serve(dist);
const blind = process.argv.includes('--blind');
const b = await (kind === 'chrome' ? pw.chromium.launch({ channel: 'chrome', args: [...(blind ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--use-angle=vulkan']), '--ignore-gpu-blocklist', '--mute-audio', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] }) : pw[kind].launch(kind === 'webkit' ? { executablePath: process.env.WEBKIT_AT } : {}));
let bad = 0;
const say = (ok, what, more = '') => { if (!ok) bad++; console.log(ok ? 'ok  ' : 'BAD ', kind, what, more); };
const open = async (seed) => {
  const c = await b.newContext({ viewport: { width: 1000, height: 700 } });
  const p = await c.newPage();
  p.on('pageerror', (e) => { bad++; console.log('PAGE ERROR', String(e.stack ?? e).slice(0, 400)); });
  // --blind does not draw, for machines without a graphics card.
  if (blind) await p.addInitScript(() => { let g; Object.defineProperty(window, 'game', { get: () => g, set(f) { g = f; f().view.render = () => {}; f().stage.render = () => false; } }); });
  await p.addInitScript(() => {
    window.asks = 0;
    if (!navigator.mediaDevices) return;
    // On the prototype: WebKit may forget what is hung on navigator.mediaDevices itself.
    const real = MediaDevices.prototype.getUserMedia;
    MediaDevices.prototype.getUserMedia = function (...a) { window.asks++; return real.apply(this, a); };
  });
  if (seed) await p.addInitScript(seed);
  return p;
};
const up = async (p, end = '') => { await p.goto(url + '/?test' + end); await p.waitForFunction(() => window.game, null, { timeout: 40000 }); };
const board = (p) => p.evaluate(() => Object.fromEntries([...document.querySelectorAll('#settings input')].map((i) => [i.type === 'range' ? i.id : i.name + '=' + i.value, i.type === 'range' ? Number(i.value).toFixed(3) : i.checked])));
const caps = (p) => p.evaluate(() => [...document.querySelectorAll('#settings [data-deed]')].map((d) => d.textContent).join('|'));

const p = await open();
await up(p);
const look = await p.evaluate(() => localStorage.getItem('look'));
await p.click('#gear');
const fresh = await board(p);
// Another choice in every row, whatever rows there are.
await p.evaluate(() => {
  for (const i of document.querySelectorAll('#settings input[type=range]')) { i.value = String(Number(i.min) + (Number(i.max) - Number(i.min)) * 0.31); i.dispatchEvent(new Event('input', { bubbles: true })); }
  for (const row of document.querySelectorAll('#settings .picks')) {
    if (row.ariaLabel === 'Full screen') continue;
    const other = [...row.querySelectorAll('input')].find((i) => !i.checked);
    other.click();
  }
});
await p.click('#rekey'); await p.click('[data-deed=KeyE]'); await p.keyboard.press('r');
const [want, keys] = [await board(p), await caps(p)];
const same = Object.keys(want).filter((k) => want[k] === fresh[k] && !k.includes('Full screen') && !k.includes('Quality'));
say(!same.length, Object.keys(want).length + ' choices are changed', same.join());
await p.fill('#name', 'Zoe').catch(async () => { await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); await p.fill('#name', 'Zoe'); });
await up(p);
await p.click('#gear');
const back = await board(p);
const lost = Object.keys(want).filter((k) => want[k] !== back[k]);
say(!lost.length, 'the board is as it was left', lost.join());
say((await caps(p)) === keys, 'keys are where they were moved');
say((await p.inputValue('#name')) === 'Zoe' && (await p.evaluate(() => localStorage.getItem('look'))) === look, 'same name, same body');
// The key V in a match is the same choice.
const view = await p.evaluate(async () => { const c = window.game().controls; c.setFirst(!c.first); await new Promise((d) => setTimeout(d, 500)); return c.first; });
await up(p);
const kept1 = await p.evaluate(() => window.game().controls.first);
await p.evaluate(async () => { const c = window.game().controls; c.setFirst(!c.first); await new Promise((d) => setTimeout(d, 500)); });
await up(p);
say(kept1 === view && (await p.evaluate(() => window.game().controls.first)) === !view, 'V is kept, both ways');
// Voice was on, and somebody was silenced.
await p.evaluate(() => { localStorage.setItem('voice', 'on'); localStorage.setItem('silenced', JSON.stringify(['Todd'])); });
await up(p);
await p.evaluate(() => { document.querySelector('#host').click(); document.querySelector('#make').click(); });
await p.waitForFunction(() => window.game().lobby, null, { timeout: 15000 });
// The sign is drawn a moment after the room.
await p.waitForFunction(() => document.querySelector('#lobby .voice').ariaLabel, null, { timeout: 15000 }).catch(() => undefined);
const before = await p.evaluate(() => ({ asks: window.asks, says: document.querySelector('#lobby .voice').ariaLabel, on: window.game().voice.on }));
say(before.asks === 0 && before.on && /Touch/.test(before.says), 'no microphone before the first touch, and a sign that says so', JSON.stringify(before));
await p.click('#lobby .voice');
await p.waitForTimeout(500);
const after = await p.evaluate(() => ({ asks: window.asks, on: window.game().voice.on, muted: window.game().voice.muted }));
say(after.asks === (await p.evaluate(() => (navigator.mediaDevices ? 1 : 0))) && after.on && !after.muted, 'the first touch opens it and does not turn it off', JSON.stringify(after));
say(await p.evaluate(() => window.game().voice.silencedNames.has('Todd')), 'whoever was silenced still is');
// Broken or very old notes.
for (const junk of ['null', '7', '{"a', '[1]', '\u0000', '-3']) {
  const q = await open(`for (const k of ${JSON.stringify(['name', 'look', 'practised', 'taught', 'nights', 'settings', 'voice', 'silenced', 'quality2', 'learned', 'signs', 'told', 'took', 'lock', 'worn', 'wholeShut', 'wholeLast', 'ended', 'rooms'])}) localStorage.setItem(k, ${JSON.stringify(junk)});`);
  await up(q).then(() => q.waitForTimeout(150)).then(() => q.evaluate(() => /^[0-7]$/.test(localStorage.getItem('look')) && !document.querySelector('#menu').hidden)).then((ok) => say(ok, 'starts with every note being ' + JSON.stringify(junk)), (e) => say(false, 'does not start with ' + JSON.stringify(junk), String(e).slice(0, 200)));
  await q.context().close();
}
await b.close();
console.log(bad ? bad + ' wrong' : 'all good');
process.exit(bad ? 1 : 0);
