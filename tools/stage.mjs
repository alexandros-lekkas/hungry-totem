/**
 * Pictures, film and timing of the live sets behind the screens (src/render/stage.ts).
 *   node tools/stage.mjs [menu,solo,lobby,lobby8,card:2,card:clown,end:mixed,end:won,end:lost,end:traitor] [--out dir] [--phone] [--dist dir] [--both] [--film] [--films menu,end:mixed] [--time] [--bare]
 * --film makes a GIF, --time measures each set with the graphics card to itself, --bare hides the page on top.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { serve } from './serve.mjs';

const args = process.argv.slice(2);
const has = (n) => args.includes(`--${n}`);
const opt = (n, other) => (has(n) ? args[args.indexOf(`--${n}`) + 1] : other);
const LOCK = '/tmp/hungry-totem-gpu';
let dist = opt('dist');
if (!process.env.STAGE_LOCKED) {
  if (!dist) {
    dist = mkdtempSync(join(tmpdir(), 'totem-stage-'));
    const r = spawnSync('npx', ['vite', 'build', '--outDir', dist, '--emptyOutDir', '--logLevel', 'error'], { encoding: 'utf8' });
    if (r.status) { console.log('BUILD FAILED', r.stdout, r.stderr); process.exit(1); }
  }
  const more = opt('dist') ? [] : ['--dist', dist];
  const run = (...wait) => spawnSync('flock', [...wait, process.execPath, ...process.argv.slice(1), ...more], { stdio: 'inherit', env: { ...process.env, STAGE_LOCKED: '1' } }).status ?? 1;
  let status;
  if (has('time')) while ((status = run('-x', `${LOCK}-gate.lock`, 'flock', '-x', '-w', '60', '-E', '75', `${LOCK}.lock`)) === 75) spawnSync('sleep', ['30']);
  // Waits for a place on the graphics card, and for the card to be cool.
  else status = spawnSync(join(homedir(), '.local/share/totem-climb/gpu-turn'), [process.execPath, ...process.argv.slice(1), ...more], { stdio: 'inherit', env: { ...process.env, STAGE_LOCKED: '1' } }).status ?? 1;
  if (!opt('dist')) rmSync(dist, { recursive: true, force: true });
  process.exit(status);
}

const { chromium } = createRequire('/usr/local/lib/node_modules/')('playwright');
const out = resolve(opt('out', 'out'));
mkdirSync(out, { recursive: true });
const names = args.filter((a, i) => !a.startsWith('--') && !['--out', '--dist', '--size', '--sizes', '--films'].includes(args[i - 1])).join(',').split(',').filter(Boolean);
const [width, height] = opt('size', '1600x900').split('x').map(Number);
const url = await serve(dist);
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=vulkan', '--ignore-gpu-blocklist', '--mute-audio', ...(has('time') ? ['--disable-gpu-vsync', '--disable-frame-rate-limit'] : [])] });
/** One page for all sets, so the island loads once. The room comes last: it goes online. */
const ORDER = ['menu', 'card', 'end', 'solo', 'lobby'];
const place = (n) => ORDER.findIndex((o) => n.startsWith(o));
const scenes = (names.length ? names : ['menu', 'lobby', 'card:0', 'end:mixed']).sort((a, b) => place(a) - place(b));
const until = Date.now() + 285e3;
try {
  // `--sizes 1600x900,789x839,phone`
  const shapes = opt('sizes')?.split(',') ?? (has('both') ? ['', 'phone'] : [has('phone') ? 'phone' : '']);
  for (const shape of shapes) {
    const phone = shape === 'phone';
    const [w, h] = /x/.test(shape) ? shape.split('x').map(Number) : [width, height];
    const tag = shape && shape !== shapes[0] ? `-${shape}` : '';
    const context = await browser.newContext(phone ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { viewport: { width: w, height: h } });
    const page = await context.newPage();
    page.on('pageerror', (e) => console.log('PAGE ERROR', e.stack?.slice(0, 600)));
    page.on('console', (m) => m.type() === 'error' && console.log('console', m.text().slice(0, 600)));
    const from = Date.now();
    await page.goto(`${url}/?test&map=7&seed=3`);
    await page.waitForFunction(() => document.getElementById('host')?.onclick, null, { timeout: 60000 });
    const usable = Date.now() - from;
    await page.waitForFunction(() => document.body.dataset.stage, null, { timeout: 60000 });
    console.log(phone ? 'phone' : 'wide', 'usable', usable, 'ms, set shown', Date.now() - from, 'ms');
    console.log('  ', await page.evaluate(() => performance.getEntriesByType('mark').filter((m) => m.name.startsWith('stage')).map((m) => `${m.name.slice(7)} ${Math.round(m.startTime)}`).join(', ')));
    if (has('bare')) await page.addStyleTag({ content: 'body > :not(canvas) { opacity: 0 !important }' });
    for (const name of scenes) {
    if (Date.now() > until) { console.log('out of time before', name); break; }
    const film = has('film') || (opt('films') ?? '').split(',').includes(name) && !tag;
    const [kind, what] = name.split(':');
    const count = Number(kind.slice(5)) || 3;
    if (['solo', 'lobby', 'menu'].some((k) => kind.startsWith(k))) await page.evaluate(() => { document.getElementById('end').hidden = true; document.getElementById('menu').hidden = false; window.game().stage.show('menu'); });
    if (kind === 'solo') await page.click('#practice');
    if (kind.startsWith('lobby')) {
      await page.evaluate((n) => {
        document.getElementById('host').click(); document.getElementById('make').click();
        const { stage } = window.game();
        for (let i = 1; i <= n; i++) setTimeout(() => stage.setFriends(Array.from({ length: i }, (_, k) => ({ look: k }))), i * 700);
      }, count);
    }
    if (kind === 'card') await page.evaluate((key) => { const { stage } = window.game(); stage.hero(key); stage.show('card'); document.getElementById('menu').hidden = true; }, what);
    if (kind === 'end') {
      await page.evaluate((how) => {
        const { stage } = window.game();
        const roles = ['survivor', 'survivor', 'survivor', 'traitor', 'killer'];
        const status = { mixed: ['escaped', 'escaped', 'up', 'up', 'up'], won: ['escaped', 'escaped', 'escaped', 'escaped', 'up'], lost: ['ghost', 'ghost', 'ghost', 'ghost', 'up'], traitor: ['ghost', 'ghost', 'ghost', 'up', 'up'] }[how];
        if (how === 'lost') roles[3] = 'survivor';
        stage.results({ killerLook: 'fisherman', players: roles.map((role, id) => ({ id, role, look: id, status: status[id] })) }, 0);
        document.getElementById('menu').hidden = true;
        // The boards of the results, so the picture makes room for them.
        const end = document.getElementById('end');
        end.hidden = false;
        end.querySelector('h2').textContent = how === 'mixed' || how === 'won' ? 'You got away' : 'You are stuck here';
        stage.show('end');
      }, what);
    }
    await page.waitForTimeout(kind.startsWith('lobby') ? 3500 + count * 900 : 3500);
    const shoot = async () => {
      const file = join(out, `${name.replace(':', '-')}${tag}.png`);
      await page.screenshot({ path: file });
      console.log('saved', file);
    };
    const measure = async () => {
      console.log(has('time') ? 'alone' : 'shared card', name, JSON.stringify(await page.evaluate(() => {
        // The work itself: draw, then read one point back so the card has to finish.
        const { stage, view } = window.game();
        const gl = view.tools.renderer.getContext();
        const px = new Uint8Array(4);
        const at = [];
        const page = [];
        let time = performance.now() / 1000;
        for (let i = 0; i < 160; i++) {
          const a = performance.now();
          stage.skip = true;
          stage.render(1 / 60, (time += 1 / 60));
          page.push(performance.now() - a);
          gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
          at.push(performance.now() - a);
        }
        at.sort((a, b) => a - b);
        const { calls, triangles } = view.tools.renderer.info.render;
        const parts = [];
        stage.scene.traverseVisible((o) => {
          if (!o.isMesh || !o.geometry.attributes.position) return;
          const g = o.geometry;
          // Shapes choose their detail just before they are drawn.
          o.onBeforeRender(view.tools.renderer, stage.scene, stage.camera, g, o.material);
          const n = Math.min(g.index?.count ?? g.attributes.position.count, g.drawRange.count) / 3;
          o.onAfterRender(view.tools.renderer, stage.scene, stage.camera, g, o.material);
          parts.push([Math.round(n * (o.isInstancedMesh ? o.count : 1)), o.name || o.type, Math.round(n)]);
        });
        parts.sort((a, b) => b[0] - a[0]);
        return { parts: parts.slice(0, 14).map((p) => p.join(' ')), ms: +at[80].toFixed(2), page: +page.sort((a, b) => a - b)[80].toFixed(2), p95: +at[152].toFixed(2), calls, triangles };
      })));
    };
    if (!film && !has('time')) await shoot();
    await measure();
    if (film) {
      await shoot();
      const files = [];
      const start = Date.now();
      for (let i = 0; i < 40; i++) {
        await page.waitForTimeout(Math.max(0, start + i * 125 - Date.now()));
        files.push(join(out, `.${kind}-${String(i).padStart(2, '0')}.jpg`));
        await page.mouse.move(width * (0.5 + 0.45 * Math.sin(i / 6)), height * 0.4);
        await page.screenshot({ path: files[i], type: 'jpeg', quality: 90 });
      }
      const each = Math.round((Date.now() - start) / 40 / 10);
      const file = join(out, `${name.replace(':', '-')}${phone ? '-phone' : ''}.gif`);
      spawnSync('convert', ['-delay', String(each), ...files, '-resize', phone ? '300x' : '800x', '-layers', 'Optimize', file]);
      files.forEach((f) => rmSync(f, { force: true }));
      console.log('saved', file, each * 10, 'ms a frame');
    }
    }
    await context.close();
  }
} catch (e) {
  console.log('FAILED', e.message.slice(0, 500));
}
await browser.close();
process.exit(0);
