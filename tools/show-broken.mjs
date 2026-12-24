/**
 * Breaks something on purpose at the end of a match and looks whether the rest still comes: the show, the last picture, and the button for the next match.
 *   ~/.local/share/totem-climb/gpu-turn node tools/show-broken.mjs --out dir [--dist dir] [--map 7] [--seed 3]
 */
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { serve } from './serve.mjs';

const args = process.argv.slice(2);
const opt = (n, other) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : other);
const out = resolve(opt('out', 'out'));
mkdirSync(out, { recursive: true });
const url = await serve(opt('dist', 'dist'));
const pw = createRequire('/usr/local/lib/node_modules/')('playwright');
const browser = await pw.chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=vulkan', '--ignore-gpu-blocklist'] });
let wrong = 0;
const say = (ok, what, more = '') => { if (!ok) wrong++; console.log(ok ? 'ok  ' : 'BAD ', what, more); };
/** What is broken, and how many cards of the show must come all the same. */
const WAYS = { 'no scene can be cut': 2, 'no scene can be played': 2, 'the tape cannot be read': 0 };
try {
  for (const [name, cards] of Object.entries(WAYS)) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    page.setDefaultTimeout(60000);
    let loud = 0;
    page.on('pageerror', (e) => { loud++; console.log('PAGE ERROR', e.message.slice(0, 200)); });
    await page.goto(`${url}/?test&map=${opt('map', '7')}&seed=${opt('seed', '3')}`);
    await page.waitForFunction(() => window.game);
    await page.waitForTimeout(1500);
    await page.evaluate(() => { document.querySelector('#practice').click(); document.querySelector('button[data-role=survivor]').click(); });
    await page.waitForFunction(() => window.game().session && document.querySelector('#card').hidden);
    await page.evaluate(async (name) => {
      const { session: s, reel: door } = window.game();
      const me = s.game.world.players[0];
      for (let n = 0; s.game.world.phase !== 'over' && n < 72000; n++) {
        s.tick(s.bots.think(me));
        if (n % 400 === 0) await new Promise((d) => setTimeout(d));
      }
      const reel = await door.projector();
      const fails = () => { throw new Error('on purpose'); };
      if (name === 'no scene can be cut') reel.scene = async () => fails();
      else if (name === 'no scene can be played') reel.shoot = fails;
      else door.tape.read = fails;
    }, name);
    const from = Date.now();
    await page.waitForFunction(() => window.game().ending, null, { timeout: 15000 });
    await page.waitForTimeout(9000);
    await page.screenshot({ path: join(out, `${name.replaceAll(' ', '-')}-1.jpg`), type: 'jpeg', quality: 85 });
    await page.waitForFunction(() => !window.game().ending.on, null, { timeout: 45000 }).catch(() => say(false, name, 'the show never ends'));
    await page.waitForTimeout(3000);
    // Looking for the best moments and cutting them takes a while. Without a tape there are none.
    if (cards) await page.locator('#replay').waitFor({ timeout: 30000 }).catch(() => say(false, `${name}: Best moments comes`));
    const now = await page.evaluate(() => { const a = document.querySelector('#again'); const r = a.getBoundingClientRect(); return { seen: window.game().ending.seen, finale: document.body.dataset.finale, over: document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === a, moments: !!document.querySelector('#replay').offsetWidth }; });
    await page.screenshot({ path: join(out, `${name.replaceAll(' ', '-')}-2.jpg`), type: 'jpeg', quality: 85 });
    say(now.seen.length >= cards && now.seen.every((s) => s.pictures > 5), `${name}: the cards of the show come`, `${now.seen.map((s) => `${s.beat} ${s.pictures}`)} in ${((Date.now() - from) / 1000).toFixed(0)} s`);
    say(now.finale === 'quiet' && now.over, `${name}: the last picture, and Play again can be pressed`);
    say(!loud, `${name}: nothing is thrown to the page`);
    if (now.moments) {
      // One scene of the film fails, then all of them.
      const film = await page.evaluate(async () => {
        const { reel } = window.game().reel;
        const wait = (ms) => new Promise((d) => setTimeout(d, ms));
        document.querySelector('#replay').click();
        await wait(1500);
        const before = reel.pieces.length;
        reel.picture = () => { delete reel.picture; throw new Error('on purpose'); };
        await wait(700);
        const one = [before, reel.pieces.length, reel.playing];
        reel.picture = () => { throw new Error('on purpose'); };
        await wait(1000);
        return { one, closed: !reel.playing };
      });
      say(film.one[2] && film.one[1] === film.one[0] - 1 && film.closed, `${name}: the film goes on without one scene, and closes without any`, JSON.stringify(film));
    }
    await page.evaluate(() => document.querySelector('#again').click());
    await page.waitForFunction(() => { const g = window.game(); return g.doing === 'match' || g.doing === 'loading'; }, null, { timeout: 20000 }).then(() => say(true, `${name}: the next match begins`), () => say(false, `${name}: the next match begins`));
    await page.close();
  }
} finally { await browser.close(); }
console.log(wrong ? `${wrong} WRONG` : 'all good');
process.exit(wrong ? 1 : 0);
