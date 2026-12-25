/**
 * Pictures of the house with the cage, through your own eyes: ~/.local/share/totem-climb/gpu-turn node tools/vaults.mjs --out dir [--dist dir] [--map 7] [--kind slides] [names]
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { helpers } from './helpers.mjs';
import { serve } from './serve.mjs';

const { chromium } = createRequire('/usr/local/lib/node_modules/')('playwright');
const args = process.argv.slice(2);
const opt = (name, or) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : or);
const out = resolve(opt('out', 'out'));
mkdirSync(out, { recursive: true });
/** In the house: where you stand, what you look at (x, z, how far down). `more` first. */
const SCENES = {
  outside: ['', [1.5, 9.5], [0, 0, 0]],
  behind: ['', [-3, -8], [0, 0, 0]],
  door: ['', [1.2, 3.1], [1.5, -2, 0.12]],
  back: ['', [-2, -2.9], [1.2, 1.5, 0.1]],
  drums: ['', [0.95, 0.15], [0.95, -1, 0.22]],
  side: ['', [2.2, 0.1], [0.95, -1, 0.15]],
  left: ['', [-0.5, 0.2], [0.95, -1, 0.15]],
  far: ['', [0.95, 0.65], [0.95, -1, 0.1]],
  hand0: ['', [0.95, 0.2], [0.42, -1, 0.15]],
  hand1: ['', [0.95, 0.2], [0.95, -1, 0.15]],
  hand2: ['', [0.95, 0.2], [1.48, -1, 0.15]],
  matside: ['v.under = 2; v.off[2] = w.time;', [0.1, 0.75], [-1.5, 0.75, 0.6]],
  matback: ['v.under = 2; v.off[2] = w.time;', [-1.5, -0.9], [-1.5, 0.75, 0.6]],
  smear: ['v.under = 0; v.off[0] = w.time - 9;', [-3.72, 0.3], [-4.34, 0.3, 0.05]],
  gate: ['', [2.6, 0.6], [3.1, -2.4, 0.2]],
  cloth: ['', [-2.7, 0.3], [-4.34, 0.3, 0.05]],
  picture: ['', [-2.1, 1.9], [-2.1, 3.34, 0]],
  mat: ['', [-1.5, 2.3], [-1.5, 0.75, 0.75]],
  paint: ['v.under = 0; v.off[0] = w.time;', [-2.7, 0.3], [-4.34, 0.3, 0.05]],
  paintpicture: ['v.under = 1; v.off[1] = w.time;', [-2.1, 1.7], [-2.1, 3.34, 0]],
  paintmat: ['v.under = 2; v.off[2] = w.time;', [-1.5, 2.3], [-1.5, 0.75, 0.75]],
  wrong: ['v.under = 0; v.off[0] = w.time; v.paint[1] = (v.paint[1] + 2) % 6; v.wet = w.time; p.paint = 40;', [-2.7, 0.3], [-4.34, 0.3, 0.05]],
  hands: ['const f = w.players.find((q) => q.id && q.role !== "killer"); const s = Math.sin(l.turn), c = Math.cos(l.turn); t.put(f, l.x - 2.2 * c + 0 * s, l.z + 2.2 * s, l.turn + 0.3); f.y = l.y; f.paint = 40; f.lantern = false;', [-1.9, 2], [-2.2, 0, 0.12]],
  helps: ['v.helps = true; v.drums[0] = v.answer[0];', [0.95, 0.35], [0.95, -1, 0.16]],
  open: ['v.drums = [...v.answer]; v.open = true; v.since = w.time;', [2.2, 1.6], [2.6, -1.5, 0.08]],
  inside: ['', [2.6, -2.9], [3, 0, 0.05]],
  boards: ['', [3.2, -1.6], [4.5, -2.2, 0.05]],
  broken: ['v.broken = v.open = true; v.since = w.time;', [2.2, 1.6], [2.6, -1.5, 0.08]],
};
/** The post office: the same with a map and a projector. */
const SLIDES = {
  s_outside: ['', [1.5, 10.5], [0, 0, -0.05]],
  s_door: ['', [1.2, 3.1], [1, -1, 0.1]],
  s_map: ['', [0.7, 0.35], [0.7, -1, 0.14]],
  s_hand0: ['', [0.7, 0.2], [-0.2, -0.94, 0.14]],
  s_hand5: ['', [0.7, 0.2], [1.6, -0.94, 0.14]],
  s_through: ['v.lit = w.time + 60;', [0.4, 2.2], [-3, 1.6, 0.1]],
  s_dark: ['', [-1.6, 0.9], [-3.1, -1.2, 0.15]],
  ...Object.fromEntries(['ligo', 'rio', 'henge', 'athens', 'agra', 'fuji'].map((n, k) => [`s_${n}`, [`v.lit = w.time + 60; v.answer = [${k}, ${(k + 1) % 6}, ${(k + 2) % 6}];`, [-1.8, -1.2], [-3.1, -1.2, 0.05]]])),
  s_wrong: ['v.got = 1; v.dead = w.time + 60; v.push = [3, w.time];', [0.95, 0.5], [0.95, -1, 0.05]],
  s_open: ['v.got = 3; v.open = true; v.since = w.time;', [2, 1.8], [2.2, -1.5, 0.05]],
};
/** The mill, and the bell house. */
const PLATES = {
  m_photo: ['', [0.6, 3.1], [0.3, -1.4, 0.24]],
  m_photo2: ['', [-0.4, 2.6], [0.2, -1.6, 0.3]],
  m_outside: ['', [6, 13], [0, 0, -0.2]],
  m_far: ['', [10, 30], [0, 0, -0.1]],
  m_door: ['', [1.2, 3.1], [0.4, -2, 0.2]],
  m_back: ['', [-2, -3], [1.2, 1.5, 0.2]],
  m_one: ['v.down = [1, 0];', [-3.1, 1.75], [2.4, -1.4, 0.1]],
  m_both: ['v.down = [2, 2]; v.open = true; v.since = w.time;', [0.2, 1.4], [2.6, -1.5, 0.05]],
  m_turning: ['v.down = [2, 2]; v.open = true; v.since = w.time;', [6, 13], [0, 0, -0.2]],
};
const BELLS = {
  b_photo: ['v.lit = w.time + 1.9 - .62 * 2 - .25; v.answer = [0, 1, 2, 3];', [2.4, 0.5], [-1.4, 0.1, 0.02]],
  b_outside: ['', [5, 12], [0, 0, -0.08]],
  b_far: ['', [-10, 24], [0, 0, -0.08]],
  b_box: ['', [2.2, 0.1], [0.95, 0, 0.12]],
  ...Object.fromEntries([0, 1, 2, 3].map((k) => [`b_note${k}`, [`v.lit = w.time + 1.9 - .62 * ${k + 1} - .25; v.answer = [0, 1, 2, 3];`, [2.3, 0.1], [-2, 0, 0.06]]])),
  b_ring: ['v.answer = [2, 1, 0, 3]; v.got = 1; v.push = [2, w.time + 1.5];', [-2, 0.7], [-3.5, 1.35, 0.05]],
  b_wrong: ['v.got = 0; v.dead = w.time + 1.6; v.push = [3, w.time + 1.6];', [2.3, 0.1], [-2, 0, 0.06]],
  b_open: ['v.got = 4; v.open = true; v.since = w.time;', [1.2, 1.8], [2.8, -1.5, 0.05]],
};
/** The moon hall. Where the heads look is written for island 7. */
const HALL = {
  h_photo: ['v.drums = [0, 0, 2, 0];', [2.2, 2.9], [-1.4, -0.6, 0.02]],
  h_photo2: ['v.drums = [1, 0, 2, 0];', [0.2, 2.9], [-0.9, -1.4, 0.02]],
  h_outside: ['', [5, 12], [0, 0, -0.1]],
  h_far: ['', [-12, 34], [0, 0, -0.15]],
  h_door: ['', [1.2, 3.1], [-0.6, -1, 0.1]],
  h_back: ['', [-2, -2.9], [0, 1.5, 0.1]],
  h_eye: ['', [0.4, 1.2], [1.6, -1.4, 0.02]],
  h_hand: ['', [-2.2, 0.8], [-3.3, 1.9, 0.02]],
  h_face: ['', [-1.7, -2.3], [-3.4, -2.3, 0]],
  h_helps: ['v.helps = true;', [1.2, 2.6], [-2.2, 0, 0.08]],
  h_two: ['v.drums = [0, 0, 2, 0];', [1.2, 2.6], [-2.2, 0, 0.08]],
  h_three: ['v.drums = [1, 0, 2, 0];', [1.2, 2.6], [-2.2, 0, 0.08]],
  h_open: ['v.drums = [1, 1, 2, 2]; v.open = true; v.since = w.time;', [1.2, 2.6], [-0.6, -0.8, 0.08]],
};
const kind = opt('kind', 'wheels');
const slides = kind === 'slides';
if (kind !== 'wheels') for (const k of Object.keys(SCENES)) delete SCENES[k];
Object.assign(SCENES, { slides: SLIDES, plates: PLATES, bells: BELLS, heads: HALL }[kind] ?? {});
let dist = opt('dist');
let temp;
if (!dist) {
  temp = dist = mkdtempSync(join(tmpdir(), 'totem-vaults-'));
  const r = spawnSync('npx', ['vite', 'build', '--outDir', dist, '--emptyOutDir', '--logLevel', 'error'], { encoding: 'utf8' });
  if (r.status) { console.log('BUILD FAILED', r.stdout, r.stderr); process.exit(1); }
}
const names = args.filter((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--'));
const url = await serve(dist);
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=vulkan', '--ignore-gpu-blocklist', '--mute-audio'] });
const context = await browser.newContext({ ...(args.includes('--phone') ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true } : args.includes('--photo') ? { viewport: { width: 1000, height: 800 } } : { viewport: { width: 1120, height: 630 } }) });
await context.addInitScript(() => localStorage.setItem('learned', '["move","run","map"]'));
const page = await context.newPage();
page.on('pageerror', (e) => console.log('PAGE ERROR', e.stack?.slice(0, 600)));
page.on('console', (m) => m.type() === 'error' && !/404/.test(m.text()) && console.log('console', m.text().slice(0, 600)));
const files = [];
try {
  await page.goto(`${url}/?test&escape=${kind}&map=${opt('map', '7')}&seed=${opt('seed', '3')}`);
  await page.waitForFunction(() => window.game);
  await page.waitForTimeout(1000);
  await page.click('#practice');
  await page.click('[data-role=survivor]');
  await page.waitForFunction(() => window.game().session?.world.phase === 'play' && window.game().view.ready, null, { timeout: 120000 });
  await page.evaluate(helpers);
  // For the card TONIGHT: nothing of the screen, nobody in it.
  if (args.includes('--photo')) await page.addStyleTag({ content: 'body > :not(#view) { visibility: hidden !important; }' });
  if (args.includes('--first') || args.includes('--photo')) await page.evaluate(() => { window.game().controls.first = true; });
  await page.evaluate(() => {
    const g = window.game();
    g.session.bots.think = (p) => g.idleInput(p.aim);
    const w = t.world();
    w.killerWait = 600;
    w.players.forEach((p, i) => i && t.put(p, p.role === 'killer' ? -80 : 60 + i * 3, p.role === 'killer' ? 20 : 60));
    window.first = structuredClone(w.vaults[0]);
  });
  for (const name of names.length ? names : Object.keys(SCENES)) {
    const [more, at, to] = SCENES[name];
    const info = await page.evaluate(([more, at, to, photo]) => {
      const g = window.game(), w = t.world(), l = g.locks[0], p = w.players[0];
      const v = Object.assign(w.vaults[0], structuredClone(window.first));
      p.paint = 0;
      const [s, c] = [Math.sin(l.turn), Math.cos(l.turn)];
      const put = (x, z) => ({ x: l.x + x * c + z * s, z: l.z - x * s + z * c });
      const a = put(...at), b = put(to[0], to[1]);
      t.put(p, a.x, a.z);
      if (Math.abs(at[0]) < 4.5 && Math.abs(at[1]) < 3.6) p.y = l.y + 0.05;
      p.carry = -1; p.hp = 3; if (photo) p.lantern = false;
      (0, eval)(`((w, v, p, l) => { ${more.replace('l.v.off', '')} })`)(w, v, p, l);
      t.aim(Math.atan2(b.x - a.x, b.z - a.z), to[2]);
      return JSON.stringify({ d: v.drums, a: v.answer, u: v.under });
    }, [more, at, to, args.includes('--photo')]);
    await page.waitForTimeout(1900);
    const file = join(out, `${name}.jpg`);
    await page.screenshot({ path: file, type: 'jpeg', quality: 92 });
    files.push(file);
    // What is lit has to be what turns, and the sign hangs over it.
    if (name.startsWith('hand')) {
      const was = await page.evaluate(() => { const c = window.game().view.vaults.cages[0], v = window.game().view; return { lit: c.chosen.map((o) => o.value > 0.5), arrows: c.arrows.map((a) => { const p = a.getWorldPosition(a.position.clone()); return Math.round(v.spot(p.x, p.y, p.z).x); }), drums: [...t.world().vaults[0].drums] }; });
      const sign = await page.evaluate(() => { const b = [...document.querySelectorAll('#hints *, #signs *, body *')].find((e) => e.textContent.trim() === 'E' && e.getBoundingClientRect().width > 5); const r = b?.getBoundingClientRect(); return r && Math.round(r.x + r.width / 2); });
      await page.keyboard.press('KeyE', { delay: 60 });
      await page.waitForTimeout(500);
      const now = await page.evaluate(() => [...t.world().vaults[0].drums]);
      console.log('  lit', was.lit.indexOf(true), 'turned', now.findIndex((s, k) => s !== was.drums[k]), 'arrows at', was.arrows.join(), 'sign at', sign);
    }
    const cost = await page.evaluate(() => { const s = window.game().view.stats; return [s.calls, s.triangles]; });
    console.log(name, info, cost.join(' '));
  }
} catch (e) { console.log('FAILED', e.message.slice(0, 600)); }
await browser.close();
if (files.length) spawnSync('montage', ['-label', '%t', ...files, '-resize', '800x', '-tile', '3x', '-geometry', '+4+4', '-background', '#111', '-fill', '#ddd', join(out, 'sheet.jpg')]);
if (temp) rmSync(temp, { recursive: true, force: true });
process.exit(0);
