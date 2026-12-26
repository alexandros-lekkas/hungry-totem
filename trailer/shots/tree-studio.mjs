/** Opens a match of the real game that stands still until we move it, with a camera of our own. */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
export const GAME = resolve(process.env.GAME ?? join(here, '../out/tree'));
export const DIST = resolve(process.env.DIST ?? join(here, '../out/tree/dist'));
const { serve } = await import(pathToFileURL(join(GAME, 'tools/serve.mjs')).href);
const { helpers } = await import(pathToFileURL(join(GAME, 'tools/helpers.mjs')).href);
const film = readFileSync(join(GAME, 'tools/film.mjs'), 'utf8');
const ownClock = /const ownClock = (\(\) => \{[\s\S]*?\n\});/.exec(film)[1];
const crew = /const crew = (\(\) => \{[\s\S]*?\n\});/.exec(film)[1];
const { chromium } = createRequire(import.meta.url)('playwright');

/** What the scenes share, in the page. */
const more = () => {
  const g = window.game();
  const c = window.crew;
  c.lerp = (a, b, k) => a + (b - a) * k;
  c.ease = (s, a = 0, b = 1) => { const k = Math.min(1, Math.max(0, (s - a) / (b - a))); return k * k * (3 - 2 * k); };
  // A hand that breathes: smooth, a few centimetres, never the same twice.
  const wob = (s, n) => Math.sin(s * 0.9 + n * 1.7) * 0.5 + Math.sin(s * 0.53 + n * 4.1) * 0.35 + Math.sin(s * 1.7 + n * 2.3) * 0.15;
  /** keys: [{at, from:[x,y,z], to:[x,y,z], fov}]. Heights are from the sea. */
  c.dolly = (keys, { hand = 0.02 } = {}) => (s) => {
    let i = 0;
    while (i < keys.length - 2 && s > keys[i + 1].at) i++;
    const [a, b] = [keys[i], keys[i + 1] ?? keys[i]];
    const k = b === a ? 0 : (keys.length > 2 || a.soft) ? c.ease(s, a.at, b.at) : Math.min(1, Math.max(0, (s - a.at) / (b.at - a.at)));
    const mix = (p, q, n) => p.map((v, j) => c.lerp(v, q[j], k) + wob(s, n + j) * hand);
    return { from: mix(a.from, b.from, 0), to: mix(a.to, b.to, 5), fov: c.lerp(a.fov ?? 40, b.fov ?? a.fov ?? 40, k) };
  };
  c.ground = (x, z) => Math.max(0, g.land(x, z));
  /** A point beside a place: metres ahead and to the side of a direction, and up from the ground. */
  c.by = (o, way, ahead, side, up) => { const x = o.x + Math.sin(way) * ahead + Math.cos(way) * side, z = o.z + Math.cos(way) * ahead - Math.sin(way) * side; return [x, c.ground(x, z) + up, z]; };
  c.item = (kind) => t.world().items.find((i) => i.kind === kind);
  c.lay = (kind, x, z, up = 0.05, stuck = 0) => { const i = c.item(kind); Object.assign(i, { holder: -1, lost: 0, stuck, x, z, y: g.land(x, z) + up }); t.sim().physics.placeItem(i.id, i.x, i.y, i.z); return i; };
  c.give = (p, kind) => { const i = c.item(kind); if (i.holder < 0) t.sim().physics.takeItem(i.id); i.holder = p.id; i.stuck = 0; p.carry = i.id; return i; };
  c.killer = t.sim().killer;
  // The game's own film of the best moments would come between us and the ending.
  if (g.reel) { g.reel.step = () => false; g.reel.offer = async () => {}; }
  t.world().players.forEach((p) => { p.name = ''; });
  g.session.world.players.forEach((p) => { p.name = ''; });
  document.getElementById('hud').style.opacity = 0;
  // A tint, a vignette or a sign that belongs to playing has no place in a film.
  const style = document.createElement('style');
  style.textContent = 'body > *:not(canvas):not(#hud) { visibility: hidden !important } #hud { transition: none !important }';
  document.head.append(style);
};

export async function open({ width = 1920, height = 1080, sharp = 1.5 } = {}) {
  const url = await serve(DIST);
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=vulkan', '--ignore-gpu-blocklist', ...(process.env.OLDVK ? ['--enable-features=Vulkan'] : []), '--mute-audio', '--force-color-profile=srgb'] });
  const begin = async ({ map = 7, seed = 3, role = 'survivor', look = 'hermit', looks = [0, 1, 2, 3, 4], escape = false, ask = '' } = {}) => {
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    page.setDefaultTimeout(180000);
    const seen = new Set();
    page.on('pageerror', (e) => { const s = (e.stack ?? e.message).slice(0, 400); if (!seen.has(s)) console.log('PAGE', s); seen.add(s); });
    await page.addInitScript(`Object.defineProperty(window, 'devicePixelRatio', { get: () => ${sharp} }); (${ownClock})()`);
    await page.goto(`${url}/?test&quality=${process.env.QUALITY ?? "high"}${escape ? '&escape' : ''}${ask ? '&' + ask : ''}&map=${map}&seed=${seed}`);
    await page.waitForFunction(() => window.game);
    await page.waitForTimeout(1500);
    await page.evaluate(([role, look, looks]) => {
      document.querySelector('#practice').click();
      document.querySelector(`[data-role=${role}]`).click();
      const dress = () => {
        const { session } = window.game();
        if (!session) return void setTimeout(dress, 0);
        for (const w of [session.world, session.game.world]) {
          w.killerLook = look;
          let n = 0;
          w.players.forEach((p) => { if (p.role !== 'killer') p.look = looks[n++]; });
        }
      };
      dress();
    }, [role, look, looks]);
    await page.waitForFunction(() => { const g = window.game(); return g.session?.world.phase !== undefined && g.view.ready && g.view.people.length > 0; }, null, { polling: 200 });
    await page.waitForTimeout(2500);
    await page.evaluate(() => { const w = window.game().session.game.world; if (w.phase === 'reveal') w.time = 5.8; });
    await page.waitForFunction(() => window.game().session.world.phase === 'play', null, { polling: 100 });
    await page.waitForTimeout(800);
    await page.evaluate(helpers);
    await page.evaluate(`(${crew})()`);
    await page.evaluate(more);
    return page;
  };
  return { browser, begin };
}
