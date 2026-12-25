// Fails when two things on a screen cover one another, a person stands behind a board, or anything is outside the window.
//   node tools/overlap.mjs [dir of a build = dist] [--quick] [--only menu,lobby3] [--sizes 789x839,390x844] [--phones] [--shots dir]
// Every screen opens once and is then pulled through every window size. Needs a GPU.
// The match, the first night and the emotes too: `match` (all of its states, tools/matchscenes.mjs), `night`, `emotes`, or one state by name.
// There it also counts signs in the middle, pictures shown twice, and signs in front of the killer or his prey.
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { helpers } from './helpers.mjs';
import { MATCH, lookMatch, stage } from './matchscenes.mjs';
import { serve } from './serve.mjs';

const { chromium } = await import('playwright').catch(() => createRequire('/usr/local/lib/node_modules/')('playwright'));
const args = process.argv.slice(2);
const option = (name) => (args.includes(name) ? args.splice(args.indexOf(name), 2)[1] : undefined);
const [only, sizes, shots] = ['--only', '--sizes', '--shots'].map(option);
const quick = args.includes('--quick');
// --phones: every screen by touch, on the phones people have, with the parts of the page under a notch or home bar (top, right, bottom, left). There it
// also asks for buttons of 44 px, words of 12 px, and nothing to read or press outside the safe area.
const phones = args.includes('--phones');
// --upright: only a match on an upright phone: inside Safari with its bars, small ones, and as an app from the Home Screen.
const upright = args.includes('--upright');
const PHONES = { '320x568': [], '568x320': [], '360x640': [], '375x667': [], '390x664': [], '750x342': [0, 0, 21, 0], '844x340': [0, 47, 21, 47], '667x300': [], '844x390': [0, 47, 21, 47], '390x844': [47, 0, 34, 0], '932x430': [0, 59, 21, 59] };
const UPRIGHT = { '440x796': [], '390x660': [], '375x553': [], '360x640': [], '390x844': [47, 0, 34, 0], '440x956': [62, 0, 34, 0] };
if (upright) for (const k of Object.keys(PHONES)) delete PHONES[k];
if (upright) Object.assign(PHONES, UPRIGHT);
const dist = args.find((a) => !a.startsWith('--')) ?? 'dist';
if (shots) mkdirSync(shots, { recursive: true });

const FEW = '320x568 390x844 789x839 844x390 1024x768 1280x760 1440x900';
const ALL = '320x360 320x568 360x640 390x844 430x932 480x360 568x320+40 600x600 640x480 700x900 768x1024 789x839 844x390 900x780 932x430 1024x768 1024x1366 1100x600 1280x720 1280x760 1440x900 1920x1080 2560x1080 2560x1440';
const windows = (sizes?.split(',') ?? (phones || upright ? Object.keys(PHONES) : null) ?? (quick ? FEW : ALL).split(' ')).map((s) => { const [w, h] = s.split('x').map((n) => n.split('+').reduce((a, b) => a + +b, 0)); return [w, h]; });

const FRIENDS = [['Bartholomew XI', 6], ['Maria', 5], ['Dimitris Kostas', 7], ['WWWWWWWWWWWWWW', 2], ['jo', 0], ['Sam', 3], ['Old Tom', 4], ['Kay', 1]];
const press = (p, css) => p.evaluate((c) => document.querySelector(c).click(), css);
const room = (n, talk = false) => async (p) => {
  await p.evaluate(() => { document.getElementById('name').value = 'Bartholomew XI'; });
  await press(p, '#host'); await press(p, '#make');
  await p.waitForTimeout(400);
  await p.evaluate((list) => window.game().lobby.on.members(list.map(([name, look]) => ({ name: name.slice(0, 14), look })), false), FRIENDS.slice(0, n));
  // Whoever comes in is in the picture from the first step on, also where the page is slow.
  await p.waitForTimeout(150);
  const out = await p.evaluate(() => window.game().stage.spots().filter((s) => { const wide = (s.feet - s.y) * 0.24; return s.x < wide || s.x > innerWidth - wide; }).map((s) => Math.round(s.x)));
  if (out.length) throw new Error(`newcomers start outside the window, at ${out} of ${await p.evaluate(() => innerWidth)}`);
  if (talk) await press(p, '#lobby .voice');
};
const match = (role, after) => async (p) => {
  await press(p, '#practice');
  await press(p, `[data-role=${role}]`);
  await p.waitForFunction(() => window.game().session?.world.phase === 'reveal' && window.game().view.ready);
  await after?.(p);
};
const over = (kind, beat = 'quiet') => async (p) => {
  await p.evaluate(() => { window.game().session.game.world.time = 0; });
  await p.waitForFunction(() => window.game().session.world.phase === 'play');
  await p.evaluate((kind) => {
    const { session } = window.game();
    const world = session.game.world;
    let left = kind === 'away' ? 9 : kind === 'some' ? 2 : 0;
    for (const q of world.players) if (q.role === 'survivor') q.status = left-- > 0 ? 'escaped' : 'ghost';
    world.players.forEach((q, i) => (q.name = ['Bartholomew XI', 'Dimitris Kosta', 'jo', 'WWWWWWWWWWWWWW', 'Maria', 'Old Tom', 'Kay', 'Sam'][i % 8]));
    // With nobody left the rules end the match themselves, and tell its story.
  }, kind);
  await p.waitForFunction(() => !document.getElementById('end').hidden);
  // The longest line there may be. The ending comes in three beats: `beat` is the one to look at.
  await p.evaluate(() => { document.getElementById('tale').textContent = 'Fixed the boat, rowed the whole way standing up and forgot his hat.'; });
  await p.waitForFunction((beat) => document.body.dataset.finale === beat, beat, { timeout: 30000, polling: 50 });
  // A boat that got away has everybody in it who did.
  const missing = await p.evaluate(() => { const { view, session } = window.game(); return session.world.players.filter((q) => q.status === 'escaped' && !view.finale.riding(q.id)).length; });
  if (missing) throw new Error(`${missing} of those who escaped not in the boat`);
  if (beat === 'roles') await p.evaluate(() => { const { finale } = window.game().view; Object.defineProperty(finale, 'beat', { get: () => 'roles' }); });
};
const SCREENS = {
  menu: async () => {},
  longname: (p) => p.fill('#name', 'WWWWWWWWWWWWWW'),
  note: (p) => p.evaluate(() => { document.getElementById('note').textContent = 'Nobody answers. Is the code right?'; }),
  rejoin: (p) => p.evaluate(() => { document.getElementById('rejoin').hidden = false; document.getElementById('host').classList.remove('main'); document.getElementById('learn').hidden = true; }),
  games: (p) => press(p, '#host'),
  join: async (p) => { await press(p, '#host'); await press(p, '#joiner'); },
  solo: (p) => press(p, '#practice'),
  settings: (p) => press(p, '#gear'),
  guide: (p) => press(p, '#whole'),
  news: (p) => press(p, '#fresh'),
  // Thirty days of it, five full lines each.
  newslong: async (p) => {
    await press(p, '#fresh');
    await p.evaluate(() => { const roll = document.querySelector('#tidings .roll'); const one = roll.firstElementChild; one.querySelectorAll('li').forEach((e) => (e.textContent = 'Wwords words words '.repeat(6).slice(0, 110))); while (roll.childElementCount < 30) roll.append(one.cloneNode(true)); });
  },
  lobby1: room(1),
  copied: async (p) => { await room(1)(p); await p.evaluate(() => { const b = document.getElementById('invite'); b.lastChild.textContent = 'Copied'; }); },
  lobby2: room(2),
  lobby3: room(3, true),
  lobby5: room(5),
  lobby8: room(8, true),
  guest: async (p) => { await room(3)(p); await p.evaluate(() => { document.getElementById('start').hidden = true; document.getElementById('wait').textContent = 'You are in as soon as a place is free.'; }); },
  card: match('killer', (p) => p.evaluate(() => { const c = document.getElementById('card'); c.hidden = false; new MutationObserver(() => c.hidden && (c.hidden = false)).observe(c, { attributes: true }); })),
  pause: match('survivor', async (p) => {
    await p.evaluate(() => { window.game().session.game.world.time = 0; });
    await p.waitForFunction(() => window.game().session.world.phase === 'play' && document.getElementById('card').hidden);
    await p.evaluate(() => { document.getElementById('pause').hidden = false; });
  }),
  endsome: match('survivor', over('some')),
  endaway: match('survivor', over('away')),
  endnone: match('killer', over('none')),
  endnames: match('survivor', over('some', 'roles')),
  endnone2: match('survivor', over('none', 'roles')),
};

/** In the page: everything with words, a picture or a click, and what is wrong with where it is. */
const look = () => {
  const WHAT = 'button, input:not(.slots input), a, h1, h2, dt, dd, p, .slots, .sign, .tab, #results li > span, label.title, kbd';
  const seen = (e) => e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && !e.closest('#scene, #hud');
  // A paragraph is as large as its words, not as its column.
  const box = (e) => {
    if (!e.matches('p, label.title, h2')) return e.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(e);
    return range.getBoundingClientRect();
  };
  const all = [...document.querySelectorAll(WHAT)].filter(seen).map((e) => ({ e, r: box(e) })).filter(({ r }) => r.width > 4 && r.height > 4);
  const name = (e) => `${e.id ? `#${e.id}` : e.tagName.toLowerCase()} "${(e.value || e.textContent || e.getAttribute('aria-label') || '').trim().slice(0, 16)}"`;
  const bad = [];
  const shared = (a, b) => [Math.min(a.right, b.right) - Math.max(a.left, b.left), Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)];
  all.forEach(({ e, r }, i) => {
    for (const { e: f, r: q } of all.slice(i + 1)) {
      if (e.contains(f) || f.contains(e)) continue;
      const [w, h] = shared(r, q);
      // A tab hangs on its own sign.
      if (e.matches('.tab') && e.parentElement === f.parentElement && h < 18) continue;
      // Paper signs hang a little crooked, so the corners of long ones may just touch.
      if (e.matches('.sign') && f.matches('.sign') && Math.min(w, h) < 9) continue;
      if (w > 3 && h > 3 && (w * h) / Math.min(r.width * r.height, q.width * q.height) > 0.06) bad.push(`${name(e)} on ${name(f)} ${Math.round(w)}x${Math.round(h)}`);
    }
    const scroller = (e.closest('#tidings .roll') ?? e.closest('#pause, #settings, #guide'));
    const scrolls = scroller && scroller.scrollHeight > scroller.clientHeight;
    if (r.left < -1 || r.right > innerWidth + 1 || (!scrolls && (r.top < -1 || r.bottom > innerHeight + 1))) bad.push(`outside: ${name(e)} ${[r.left, r.top, r.right, r.bottom].map(Math.round)}`);
    // Words that do not fit on their board.
    if (e.matches('.btn:not(.round, .toggle, .voice)') && e.scrollWidth > e.clientWidth + 2) bad.push(`too wide for its board: ${name(e)}`);
  });
  // People: from the top of the head to the chest nobody may stand behind something to press.
  const { stage } = window.game();
  const menu = document.body.dataset.stage === 'menu';
  if (stage.covers && document.body.dataset.stage !== 'card' && !document.querySelector('#solo:not([hidden])')) {
    const boards = all.filter(({ e }) => e.matches('.panel button:not(.signs button), h1, #end h2, .panel .slots, #hush'));
    stage.spots().slice(0, menu ? 1 : 99).forEach((s, i) => {
      const tall = s.feet - s.y;
      const head = { left: s.x - tall * 0.13, right: s.x + tall * 0.13, top: s.y + tall * 0.08, bottom: s.y + tall * 0.55 };
      for (const { e, r } of boards) { const [w, h] = shared(head, r); if (w > 4 && h > 4) bad.push(`person ${i} behind ${name(e)} ${Math.round(w)}x${Math.round(h)}`); }
      // The whole person has to be in the window: arms and feet too.
      const cut = { left: tall * 0.24 - s.x, right: s.x + tall * 0.24 - innerWidth, top: -s.y, bottom: s.feet - innerHeight };
      for (const [side, by] of Object.entries(cut)) if (by > 2) bad.push(`person ${i} outside: ${Math.round(by)} px cut off at the ${side}`);
    });
  }
  return [...new Set(bad)];
};

/** Which number gives which killer. */
const SEEDS = { clown: 6, hermit: 5 };
/** Computers and phones have controls of their own, so each has its own page. */
const PLAY = { mouse: '789x839 960x540 1440x900', finger: '390x844 844x390' };
const wanted = (name, part) => (!only && !upright) || (upright && !only && part !== 'night') || !!only && only.split(',').some((o) => o === name || o === part);

const url = dist.startsWith('http') ? dist : await serve(dist);
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=vulkan', '--ignore-gpu-blocklist', '--mute-audio', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
let wrong = 0;
let checked = 0;
const lines = new WeakMap();
async function resize(page, width, height) {
  await page.setViewportSize({ width, height });
  if (!phones && !upright) return;
  if (!lines.has(page)) lines.set(page, await page.context().newCDPSession(page));
  const [top = 0, right = 0, bottom = 0, left = 0] = PHONES[`${width}x${height}`] ?? [];
  await lines.get(page).send('Emulation.setSafeAreaInsetsOverride', { insets: { top, topMax: top, right, rightMax: right, bottom, bottomMax: bottom, left, leftMax: left } });
}
/** In the page: what a thumb cannot hit, what nobody can read, and what lies under the notch. */
const lookSmall = ([top = 0, right = 0, bottom = 0, left = 0]) => {
  const seen = (e) => { for (let o = e; o && o !== document.body; o = o.parentElement) if (Number(getComputedStyle(o).opacity) < 0.12) return false; return e.checkVisibility({ visibilityProperty: true }) && !e.closest('#scene, [aria-hidden=true], #prompt, .off'); };
  const name = (e) => `${e.id ? `#${e.id}` : e.className ? `.${String(e.className?.baseVal ?? e.className).split(' ').join('.')}` : e.tagName.toLowerCase()} "${(e.ariaLabel || e.value || e.textContent || '').trim().slice(0, 16)}"`;
  const bad = [];
  const out = (r) => r.left < left - 1 || r.top < top - 1 || r.right > innerWidth - right + 1 || r.bottom > innerHeight - bottom + 1;
  for (const e of document.querySelectorAll('button, input, a, [role=button], #chart')) {
    if (!seen(e)) continue;
    // A round one that is pressed beside its picture as well says so with ::after.
    const r = (e.type === 'radio' ? e.closest('label') : e).getBoundingClientRect();
    if (!r.width) continue;
    const more = Math.max(0, -parseFloat(getComputedStyle(e, '::after').inset) || 0) * (getComputedStyle(e, '::after').content === 'none' ? 0 : 2);
    if (r.width + more < 43.5 || r.height + more < 43.5) bad.push(`small: ${name(e)} ${Math.round(r.width + more)}x${Math.round(r.height + more)}`);
    if (out(r) && !e.closest('#settings, .slots')) bad.push(`in the notch: ${name(e)} ${[r.left, r.top, r.right, r.bottom].map(Math.round)}`);
  }
  const words = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n; (n = words.nextNode());) {
    const e = n.parentElement;
    if (!n.data.trim() || e.closest('script, style, noscript, .ui-icon, .slots') || !seen(e)) continue;
    const range = document.createRange(); range.selectNodeContents(n);
    const r = range.getBoundingClientRect();
    if (r.width < 3 || e.closest('#prompt')) continue;
    const size = parseFloat(getComputedStyle(e).fontSize) * (e.offsetWidth ? Math.min(1, Math.hypot(e.getBoundingClientRect().height) / e.offsetHeight || 1) : 1);
    if (size < 12) bad.push(`tiny words ${size.toFixed(1)}: ${name(e)}`);
    if (out(r) && !e.closest('#settings, #marks, #tags')) bad.push(`words in the notch: ${name(e)} ${[r.left, r.top, r.right, r.bottom].map(Math.round)}`);
  }
  for (const e of document.querySelectorAll('#hud kbd')) if (seen(e) && e.textContent.trim() && e.getBoundingClientRect().width > 3) bad.push(`a key by touch: ${e.textContent}`);
  return [...new Set(bad)];
};
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1';
const small = async (page, width, height) => (phones ? await page.evaluate(lookSmall, PHONES[`${width}x${height}`] ?? []) : []);
async function measure(page, title, how, list) {
  for (const [width, height] of list) {
    await resize(page, width, height);
    await page.waitForTimeout(upright ? 350 : 700);
    let { bad, count, press, aim } = await page.evaluate(lookMatch);
    if (bad.length) { await page.waitForTimeout(900); ({ bad, count, press, aim } = await page.evaluate(lookMatch)); }
    bad.push(...await small(page, width, height));
    checked++;
    if (shots) await page.screenshot({ path: `${shots}/${title}-${width}x${height}.jpg`, quality: 85, type: 'jpeg' });
    if (bad.length) wrong++;
    if (bad.length || args.includes('--count')) console.log(`${title} ${width}x${height} (${count} signs, ${press} to press${aim ? `, ${aim} at the aim` : ''})${bad.slice(0, 9).map((b) => `\n    ${b}`).join('')}`);
  }
}
/** Opens a match and leaves only what a state asks for. */
async function enter(how, kind, night) {
  // `killer:clown`: which one. `killer:new`: somebody who has never played, who is told the keys.
  const [role, more] = kind.split(':');
  const finger = how === 'finger';
  const context = await browser.newContext(finger ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 } : { viewport: { width: 1440, height: 900 } });
  // In the middle of a match you know the keys. What is shown to somebody new has its own states.
  if (more !== 'new') await context.addInitScript(() => localStorage.setItem('learned', '["move","run","map","throw","food","heavy"]'));
  // `old`: has used every key more than once.
  if (more === 'old') await context.addInitScript(() => localStorage.setItem('signs', JSON.stringify(Object.fromEntries(['hook', 'lie', 'trap', 'steal', 'chain', 'fed', 'totem', 'take', 'hide', 'door', 'search', 'lantern', 'ghost', 'hit', 'grab', 'toss', 'heart item', 'heart person', 'heart self', 'boat part', 'boat run', 'boat next'].map((k) => [k, 9])))));
  const page = await context.newPage();
  page.setDefaultTimeout(90000);
  page.on('pageerror', (e) => console.log(`${role}: page error: ${e.message.slice(0, 200)}`));
  await page.goto(`${url}/?test&map=7&seed=${SEEDS[more] ?? 3}${night ? '&night' : ''}`);
  await page.waitForFunction(() => window.game && document.body.dataset.stage);
  await page.waitForTimeout(600);
  await press(page, '#practice');
  await press(page, `[data-role=${role}]`);
  await page.waitForFunction(() => window.game().session && window.game().view.ready);
  if (night) return page;
  await page.waitForFunction(() => window.game().session.world.phase === 'reveal');
  await page.evaluate(() => { window.game().session.game.world.time = 0; });
  await page.waitForFunction(() => window.game().session.world.phase === 'play');
  await page.evaluate(helpers);
  await page.evaluate(stage);
  await page.evaluate(() => t.clear());
  await page.waitForTimeout(3500);
  return page;
}
async function playing() {
  for (const [how, usual] of Object.entries(PLAY)) {
    if ((phones || upright) && how === 'mouse') continue;
    const finger = how === 'finger';
    const list = sizes || phones || upright ? windows.filter(([w, h]) => finger === Math.min(w, h) < 500) : usual.split(' ').map((s) => s.split('x').map(Number));
    if (!list.length) continue;
    const jobs = ['survivor', 'survivor:new', 'traitor', 'traitor:new', 'killer', 'killer:new', 'killer:clown', 'killer:hermit', 'survivor:old', 'killer:old'].flatMap((role) => {
      const states = Object.entries(MATCH).filter(([n, [r]]) => r === role && wanted(n, 'match'));
      const some = upright ? 9 : 99;
      return Array.from({ length: Math.ceil(states.length / some) }, (_, i) => [role, states.slice(i * some, (i + 1) * some), i === 0]);
    });
    // Upright only: a few pages at a time, or it would take ten minutes.
    const next = async () => { for (let job; (job = jobs.shift());) await play(...job); };
    const play = async (role, states, first) => {
      const page = await enter(how, role);
      for (const [name, [, setup, settle = 1.6]] of states) {
        try {
          await page.evaluate(() => t.clear());
          // News and speech of the state before have to be over.
            await page.waitForFunction(() => !document.getElementById('news').textContent && document.getElementById('tip').hidden, null, { timeout: upright ? 5000 : 15000 }).catch(() => undefined);
          await page.setViewportSize({ width: list[0][0], height: list[0][1] });
          await page.evaluate(setup);
          await page.waitForTimeout(settle * 1000);
          await measure(page, name, how, list);
        } catch (e) { wrong++; console.log(`${name}: did not open: ${e.message.slice(0, 200)}`); }
      }
      if (first && ['survivor', 'killer'].includes(role) && wanted('emotes', 'emotes')) {
        // The wheel opens where the window is, so once for each size.
        for (const size of list) {
          await page.evaluate(() => { t.clear(); });
          await page.setViewportSize({ width: size[0], height: size[1] });
          await page.waitForTimeout(300);
          await page.evaluate(() => { if (!window.game().controls.touch) t.hold('KeyB'); else document.querySelector('.say')?.dispatchEvent(new PointerEvent('pointerdown')); });
          await page.waitForTimeout(700);
          await measure(page, `emotes-${role}`, how, [size]);
        }
      }
      await page.context().close();
    };
    await Promise.all(Array.from({ length: upright ? 4 : 1 }, next));
    if (wanted('night', 'night')) {
      const page = await enter(how, 'survivor', true);
      let was = '';
      // It goes on by itself when nobody does anything, so every step comes by.
      for (let n = 0; n < 400 && was !== 'end'; n++) {
        const step = await page.evaluate(() => window.game().session?.world.lesson?.step ?? 'end');
        if (step !== was) {
          was = step;
          if (step !== 'end') { await page.waitForTimeout(1200); await measure(page, `night-${step}`, how, list); }
        }
        // Nobody plays: each step is done for them, the way it is when somebody waits too long.
        else if (step !== 'end') await page.evaluate(() => window.game().session?.night?.moveOn());
        await page.waitForTimeout(500);
      }
      await page.context().close();
    }
  }
}
try {
  for (const [title, open] of Object.entries(SCREENS)) {
    if (upright) break;
    if (only && !only.split(',').includes(title)) continue;
    const page = await browser.newPage(phones ? { viewport: { width: 390, height: 664 }, userAgent: IPHONE, isMobile: true, hasTouch: true, deviceScaleFactor: 1 } : { viewport: { width: 1280, height: 720 } });
    page.setDefaultTimeout(90000);
    page.on('pageerror', (e) => console.log(`${title}: page error: ${e.message.slice(0, 200)}`));
    try {
      await page.goto(`${url}/?test&map=7&seed=3`);
      await page.waitForFunction(() => window.game && document.body.dataset.stage);
      await open(page);
      await page.waitForTimeout(1500);
      for (const [width, height] of windows) {
        await resize(page, width, height);
        // The camera takes a moment to walk to its new place.
        await page.waitForTimeout(1500);
        let bad = await page.evaluate(look);
        if (bad.length) { await page.waitForTimeout(2500); bad = await page.evaluate(look); }
        bad.push(...await small(page, width, height));
        checked++;
        if (shots) await page.screenshot({ path: `${shots}/${title}-${width}x${height}.jpg`, quality: 80, type: 'jpeg' });
        if (!bad.length) continue;
        wrong++;
        console.log(`${title} ${width}x${height}${bad.slice(0, 8).map((b) => `\n    ${b}`).join('')}`);
      }
    } catch (e) {
      wrong++;
      console.log(`${title}: did not open: ${e.message.slice(0, 200)}`);
    } finally {
      await page.close();
    }
  }
  await playing();
} finally {
  await browser.close();
}
console.log(`${checked} looked at, ${wrong} wrong`);
process.exit(wrong || !checked ? 1 : 0);
