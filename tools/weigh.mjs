/**
 * Weighs one frame, thing by thing, the same way however busy the machine is.
 *   node tools/weigh.mjs [--dist dir] [--level low|medium|high] [--size 1366x768 | --phone] [--places camp,jungle] [--soft] [--names 14] [--json file] [--shots dir] [--quick] [--slow 4] [--start]
 * Triangles and draws are counted per thing and per pass.
 * `js` is processor time of the page's own thread for a frame, `js99` the slowest one. With --soft Chrome draws without a graphics
 * card and `soft` is the processor time of all its drawing threads for a frame: a rough stand-in for a weak card, for comparing only.
 * --passes asks the card how long each kind of thing took.
 * --slow makes the page's own thread that many times slower (as Chrome's tools do). --start says how long the way to the menu and into a match took.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { helpers } from './helpers.mjs';
import { serve } from './serve.mjs';

const args = process.argv.slice(2);
const opt = (name, other) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : other);
const soft = args.includes('--soft');
let dist = opt('dist');
let temp;
if (!dist) {
  temp = dist = mkdtempSync(join(tmpdir(), 'totem-weigh-'));
  const r = spawnSync('npx', ['vite', 'build', '--outDir', dist, '--emptyOutDir', '--logLevel', 'error'], { encoding: 'utf8' });
  if (r.status || !existsSync(join(dist, 'index.html'))) { console.log('BUILD FAILED', r.stdout, r.stderr); process.exit(1); }
}
// Builds first, then waits for a place on the graphics card, as every browser here does.
if (!process.env.SHOOT_LOCKED) {
  const r = spawnSync(join(homedir(), '.local/share/totem-climb/gpu-turn'), [process.execPath, ...process.argv.slice(1), ...(temp ? ['--dist', dist] : [])], { stdio: 'inherit' });
  if (temp) rmSync(temp, { recursive: true, force: true });
  process.exit(r.status ?? 1);
}
const { chromium } = createRequire('/usr/local/lib/node_modules/')('playwright');
const url = await serve(dist);
const phone = args.includes('--phone');
const [width, height] = opt('size', '1366x768').split('x').map(Number);
const level = opt('level', '');
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: [...(soft ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--use-angle=vulkan', '--enable-features=Vulkan']), '--ignore-gpu-blocklist', '--mute-audio', '--js-flags=--expose-gc'] });
const context = await browser.newContext(phone ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2.75 } : { viewport: { width, height } });
const page = await context.newPage();
page.on('pageerror', (e) => console.log('PAGE ERROR', e.stack?.slice(0, 600)));
page.on('console', (m) => m.type() === 'error' && console.log('console', m.text().slice(0, 400)));
const began = Date.now();
let bytes = 0;
const wire = await context.newCDPSession(page);
await wire.send('Network.enable');
wire.on('Network.loadingFinished', (e) => { bytes += e.encodedDataLength; });
if (opt('slow')) await wire.send('Emulation.setCPUThrottlingRate', { rate: Number(opt('slow')) });
await page.addInitScript(() => { window.jams = []; new PerformanceObserver((l) => l.getEntries().forEach((e) => window.jams.push([Math.round(e.startTime), Math.round(e.duration)]))).observe({ type: 'longtask', buffered: true }); });
const system = await browser.newBrowserCDPSession();
const profiling = args.includes('--start') && args.includes('--profile');
if (profiling) for (const [m, o] of [['Profiler.enable'], ['Profiler.setSamplingInterval', { interval: 1000 }], ['Profiler.start']]) await wire.send(m, o);
/** Where the page's own time went, in milliseconds. Build with --minify false to read the names. */
const tell = (profile, frames) => {
  const own = new Map(), all = new Map(), byId = new Map(profile.nodes.map((n) => [n.id, n]));
  for (const n of profile.nodes) for (const c of n.children ?? []) byId.get(c).up = n;
  const name = (n) => `${n.callFrame.functionName || '(anon)'}:${n.callFrame.lineNumber}`;
  profile.samples.forEach((id, i) => {
    const dt = profile.timeDeltas[i] / 1000 / frames;
    own.set(name(byId.get(id)), (own.get(name(byId.get(id))) ?? 0) + dt);
    for (const k of new Set((function* () { for (let n = byId.get(id); n; n = n.up) yield name(n); })())) all.set(k, (all.get(k) ?? 0) + dt);
  });
  const top = (m, n) => [...m].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => `${v.toFixed(frames > 1 ? 2 : 0)} ${k}`).join(' | ');
  console.log(`own ms: ${top(own, 40)}\nwith what it calls: ${top(all, 70)}`);
};
const mark = async (what) => {
  if (profiling) { tell((await wire.send('Profiler.stop')).profile, 1); if (what === 'menu') await wire.send('Profiler.start'); }
  if (!args.includes('--start')) return;
  const { processInfo } = await system.send('SystemInfo.getProcessInfo');
  const cpu = (type) => Math.max(...processInfo.filter((p) => p.type === type).map((p) => p.cpuTime)).toFixed(1);
  const jams = await page.evaluate(() => window.jams.splice(0)).catch(() => []);
  console.log(what, `${((Date.now() - began) / 1000).toFixed(1)} s, page ${cpu('renderer')} s and driver ${cpu('GPU')} s of processor time so far, ${(bytes / 1e6).toFixed(1)} MB; longest stops (ms): ${jams.map((j) => j[1]).sort((a, b) => b - a).slice(0, 6)}`);
};
/** Time on the card, in milliseconds a frame, for each kind of thing. The card tells it itself. Others at work on it only make it longer, so this is what the best tenth of 60 frames took. */
const PASSES = `(async () => {
  const { view, session, controls } = window.game(), r = view.renderer, gl = r.getContext();
  const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  if (!ext) return 'no timer';
  const kind = (scene, camera, m, o) => {
    if (m.isMeshDepthMaterial || m.isMeshDistanceMaterial) return 'shadow';
    if (camera.isOrthographicCamera) { const f = m.fragmentShader ?? ''; return /A walk through/.test(f) ? 'post mist' : /GRADE|dread/.test(f) ? 'post last' : 'post bloom'; }
    const n = o.name || o.parent?.name || '';
    if (/^(ground|grass|pictures|lily|sky)/.test(n)) return n.split(' ')[0];
    if (/^(jungle|tree|palm|bush|dead|fern|flower|reeds|boulder|rock|stump|shroom)/.test(n)) return 'plants';
    if (/sea|water/.test(n) || o.parent === view.sea.mesh) return 'sea';
    if (o === view.sky) return 'sky';
    return o.isSkinnedMesh ? 'people' : m.transparent ? 'glows' : 'things';
  };
  const sums = {}, draws = r.renderBufferDirect, waits = [];
  let now = '', q = null, bad = 0;
  const swap = (k) => { if (k === now) return; if (q) gl.endQuery(ext.TIME_ELAPSED_EXT); q = null; now = k; if (k) { q = gl.createQuery(); gl.beginQuery(ext.TIME_ELAPSED_EXT, q); waits.push([k, q, turn]); } };
  let turn = 0;
  const N = 60;
  for (let i = 0; i < N + 10; i++) {
    if (i === 10) r.renderBufferDirect = function (camera, scene, g, m, o, group) { swap(kind(scene, camera, m, o)); draws.call(this, camera, scene, g, m, o, group); };
    turn = Math.max(0, i - 10);
    controls.yaw += 0.002;
    view.render(session.world, session.me, controls, 0.016, performance.now() / 1000);
    // Whatever the last picture has to wait for must not count for it.
    if (i >= 10) { swap('end'); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); }
    swap('');
    await new Promise((d) => setTimeout(d, 12));
  }
  delete r.renderBufferDirect; r.renderBufferDirect = draws;
  for (const [k, q, turn] of waits) {
    for (let i = 0; i < 200 && !gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE); i++) await new Promise((d) => setTimeout(d, 10));
    (sums[k] ??= Array(N).fill(0))[turn] += gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6;
  }
  const all = Object.entries(sums).map(([k, v]) => [k, +v.sort((a, b) => a - b)[Math.floor(N * 0.1)].toFixed(3)]).sort((a, b) => b[1] - a[1]);
  all.splice(all.findIndex((o) => o[0] === 'end'), 1);
  return { all: +all.reduce((n, a) => n + a[1], 0).toFixed(2), clock: gl.getParameter(ext.GPU_DISJOINT_EXT), ...Object.fromEntries(all) };
})()`;
const out = { level: level || 'as is', soft, phone, size: phone ? '390x844@2.75' : `${width}x${height}`, places: {} };
try {
  await page.goto(`${url}/?test&map=${opt('map', 7)}&seed=${opt('seed', 3)}${level ? `&quality=${level}` : ''}`);
  await page.waitForFunction(() => window.game, null, { timeout: 120000 });
  await mark('menu');
  await page.waitForTimeout(1200);
  const press = (s) => (phone ? page.tap(s, { timeout: 120000 }) : page.click(s, { timeout: 120000 }));
  await press('#practice');
  await press('[data-role=survivor]');
  await page.waitForFunction(() => window.game().session?.world.phase === 'reveal' && window.game().view.ready, null, { timeout: 180000, polling: 200 });
  await page.waitForTimeout(700);
  await page.evaluate(() => { const w = window.game().session.game.world; w.phase === 'reveal' && (w.time = 0); });
  await page.waitForFunction(() => window.game().session.world.phase === 'play', null, { timeout: 120000 });
  await mark('playing');
  await page.evaluate(helpers);
  await page.evaluate(() => { const { session, idleInput } = window.game(); session.bots.think = (p) => idleInput(p.aim); session.game.world.killerWait = 600; });
  await page.waitForTimeout(soft ? 3000 : 4500);
  const card = async () => (await system.send('SystemInfo.getProcessInfo')).processInfo.find((p) => p.type === 'GPU')?.id;
  const ran = (path) => { try { return Number(readFileSync(path, 'utf8').split(' ')[0]) / 1e6; } catch { return 0; } };
  /** Processor milliseconds of a whole process, or of its first thread, however long it had to wait for its turn. */
  const spent = (pid) => readdirSync(`/proc/${pid}/task`).reduce((n, t) => n + ran(`/proc/${pid}/task/${t}/schedstat`), 0);
  const gpu = await card();
  const pages = (await system.send('SystemInfo.getProcessInfo')).processInfo.filter((p) => p.type === 'renderer').sort((a, b) => b.cpuTime - a.cpuTime);
  const js = async () => ran(`/proc/${pages[0].id}/schedstat`);
  for (const where of opt('places', 'camp,jungle,village,road,shore').split(',')) {
    await page.evaluate((where) => {
      const p = t.world().players[0], c = t.place('camp');
      const all = window.game().places;
      const town = all.find((q) => /village|hotel|hospital|circus/i.test(q.name));
      if (where === 'camp') { t.put(p, c.x + 5, c.z + 5); t.aim(-2.36); }
      if (where === 'jungle') { const d = window.game().decor.filter((d) => d.kind === 'jungle')[4]; const o = t.open(d.x, d.z, 2.5); t.put(p, o.x, o.z); t.aim(Math.atan2(d.x - o.x, d.z - o.z) + 0.3); }
      if (where === 'village') { const o = t.open(town.x, town.z, 2); t.put(p, o.x, o.z); t.aim(Math.atan2(town.x - o.x, town.z - o.z)); }
      if (where === 'road') { const o = t.open(c.x * 0.4, c.z * 0.4, 2.5); t.put(p, o.x, o.z); t.aim(Math.atan2(c.x - o.x, c.z - o.z)); }
      if (where === 'shore') { const d = t.place('dock'); t.put(p, d.x, d.z); t.aim(Math.atan2(d.x, d.z)); }
    }, where);
    await page.waitForTimeout(soft ? 2500 : 1500);
    if (opt('shots')) { mkdirSync(opt('shots'), { recursive: true }); await page.screenshot({ path: join(opt('shots'), `${where}${level ? `-${level}` : ''}${phone ? '-phone' : ''}.jpg`), type: 'jpeg', quality: 92, timeout: 120000 }); }
    const r = await page.evaluate((names) => {
      const { view, session, controls } = window.game();
      const r = view.renderer;
      const things = new Map();
      const at = view.camera.position;
      let passes = new Map();
      const was = r.renderBufferDirect;
      r.renderBufferDirect = function (camera, scene, geometry, material, object, group) {
        const before = r.info.render.triangles;
        const calls = r.info.render.calls;
        was.call(this, camera, scene, geometry, material, object, group);
        const tris = r.info.render.triangles - before;
        const shade = material.isMeshDepthMaterial || material.isMeshDistanceMaterial;
        const pass = shade ? 'shadow' : !scene || camera.isOrthographicCamera ? 'post' : 'scene';
        const e = object.matrixWorld.elements;
        const key = object.name || `${object.type} ${object.parent?.name || ''} ${material.type} ${Math.round(geometry.attributes.position.count / 100) / 10}k points, ${Math.round(Math.hypot(e[12] - at.x, e[14] - at.z))} m`;
        const row = things.get(key) ?? { scene: 0, shadow: 0, draws: 0 };
        if (pass !== 'post') row[pass] += tris;
        row.draws += r.info.render.calls - calls;
        things.set(key, row);
        const sum = passes.get(pass) ?? { triangles: 0, draws: 0 };
        sum.triangles += tris; sum.draws += r.info.render.calls - calls;
        passes.set(pass, sum);
      };
      let targets = 0;
      const set = r.setRenderTarget;
      r.setRenderTarget = function (...a) { targets++; return set.apply(this, a); };
      view.render(session.world, session.me, controls, 0.016, performance.now() / 1000);
      delete r.renderBufferDirect; r.renderBufferDirect = was;
      r.setRenderTarget = set;
      const list = [...things].map(([k, v]) => [k, Math.round((v.scene + v.shadow) / 100) / 10, Math.round(v.shadow / 100) / 10, v.draws]).sort((a, b) => b[1] - a[1]).slice(0, names);
      return { passes: Object.fromEntries([...passes].map(([k, v]) => [k, `${Math.round(v.triangles / 1000)}k in ${v.draws}`])), triangles: Math.round([...passes.values()].reduce((n, p) => n + p.triangles, 0) / 1000), draws: [...passes.values()].reduce((n, p) => n + p.draws, 0), targets, canvas: [view.element.width, view.element.height], list };
    }, Number(opt('names', 14)));
    if (args.includes('--passes')) r.card = await page.evaluate(PASSES);
    if (!args.includes('--quick')) {
      // Frames drawn one after another by hand, turning slowly, each waited for.
      const draw = (n) => page.evaluate((n) => {
        const { view, session, controls } = window.game();
        const gl = view.renderer.getContext();
        const px = new Uint8Array(4);
        const ms = [];
        for (let i = 0; i < n; i++) {
          controls.yaw += 0.02;
          const a = performance.now();
          view.render(session.world, session.me, controls, 0.016, performance.now() / 1000);
          ms.push(performance.now() - a);
          gl.bindFramebuffer(gl.FRAMEBUFFER, null);
          gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        }
        return ms.sort((a, b) => a - b);
      }, n);
      await draw(soft ? 1 : 4);
      if (args.includes('--profile') && !profiling) {
        // Where the page's own time goes. Build with --minify false to read the names.
        const cdp = await context.newCDPSession(page);
        await cdp.send('Profiler.enable');
        await cdp.send('Profiler.setSamplingInterval', { interval: 200 });
        await cdp.send('Profiler.start');
        await draw(150);
        const { profile } = await cdp.send('Profiler.stop');
        tell(profile, 150);
      }
      const [n, a, b] = [soft ? 6 : 120, await js(), spent(gpu)];
      const ms = await draw(n);
      r.js = +(((await js()) - a) / n).toFixed(2);
      r.jsWall = +ms[Math.floor(n / 2)].toFixed(2);
      r.jsWorst = +ms[n - 1].toFixed(1);
      r[soft ? 'soft' : 'driver'] = +((spent(gpu) - b) / n).toFixed(1);
    }
    out.places[where] = r;
    const { list, ...rest } = r;
    console.log(where, JSON.stringify(rest));
    if (args.includes('--names')) console.log(list.map(([k, all, shade, n]) => `   ${String(all).padStart(6)}k (${shade}k shadow) ${n}x ${k}`).join('\n'));
  }
} catch (e) { console.log('FAILED', e.message.slice(0, 600)); }
if (opt('json')) writeFileSync(opt('json'), JSON.stringify(out, null, 1));
await browser.close();
if (temp) rmSync(temp, { recursive: true, force: true });
process.exit(0);
