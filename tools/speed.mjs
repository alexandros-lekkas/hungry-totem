/**
 * Measures how fast and how big the game is, the same way every time.
 *   node tools/speed.mjs [--ref refs/climb/r0] [--parts load,places,moments,growth,sim,weak,phone,soft] [--name r3] [--json file] [--map 7]
 * Builds a copy of the working tree (or a snapshot) in a temporary folder, then waits for the graphics card alone.
 *   --src dir   build this folder instead
 *   --query q   adds this to the address, such as quality=low
 *   --trace f   saves a Chrome trace of the loading and the first place, with readable names
 * Counts come from the browser's own graphics calls, so they stay right however the game draws (shadows and post included).
 */
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, globSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { loadavg, tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import { brotliCompressSync, constants } from 'node:zlib';

const args = process.argv.slice(2);
const opt = (name, other) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : other);
const root = resolve(import.meta.dirname, '..');
const parts = opt('parts', 'load,places,growth,sim,weak,phone').split(',');
const map = Number(opt('map', 7));
const trace = opt('trace');

// --- Build, before asking for the graphics card ---------------------------------------------------
let work = process.env.SPEED_WORK;
if (!work) {
  work = mkdtempSync(join(tmpdir(), 'totem-speed-'));
  let status = 1;
  try {
    const src = join(work, 'src');
    mkdirSync(src);
    if (opt('ref')) {
      const r = spawnSync('sh', ['-c', 'git archive "$1" | tar -x -C "$2"', 'sh', opt('ref'), src], { cwd: root, encoding: 'utf8' });
      if (r.status) throw new Error(r.stderr);
    } else {
      const from = resolve(opt('src', root));
      cpSync(from, src, { recursive: true, filter: (f) => !/\/(node_modules|\.git|dist|out|docs|art)(\/|$)/.test(f.slice(from.length)) || f.slice(from.length).startsWith('/public') || f.slice(from.length).startsWith('/src') });
    }
    symlinkSync(join(root, 'node_modules'), join(src, 'node_modules'));
    // Only for measuring: ?people=8 fills a practice match with eight.
    const main = join(src, 'src/main.ts');
    const code = readFileSync(main, 'utf8');
    const eight = code.replace(/(fillWithBots\(\[me\], )5\)/, "$1Number(params.get('people') ?? 5))");
    if (eight === code) console.log('WARNING: could not make a match of eight');
    writeFileSync(main, eight);
    const r = spawnSync(join(process.env.HOME, '.local/share/totem-climb/cpu-turn'), ['npx', 'vite', 'build', '--outDir', join(work, 'dist'), '--emptyOutDir', '--logLevel', 'error', ...(trace ? ['--minify', 'false'] : [])], { cwd: src, encoding: 'utf8' });
    if (r.status || !existsSync(join(work, 'dist/index.html'))) throw new Error(`BUILD FAILED ${r.stdout} ${r.stderr}`);
    // The gate makes new pictures queue behind us. The scope gives us processor time first: twenty others are working here.
    // Long test matches keep the card for half an hour. After a minute, measure beside them and say so.
    const gated = ['flock', '-x', '/tmp/hungry-totem-gpu-gate.lock', 'sh', '-c', 'flock -x -w 60 -E 75 /tmp/hungry-totem-gpu.lock "$@"; s=$?; [ $s = 75 ] || exit $s; SPEED_ALONE=0 exec "$@"', 'sh'];
    // --share: for what the card does not decide (memory, simulation, the slowed run). Takes an ordinary place in the queue.
const shared = [join(process.env.HOME, '.local/share/totem-climb/gpu-turn')];
    status = spawnSync('systemd-run', ['--user', '--scope', '-q', '-p', 'CPUWeight=5000', ...(args.includes('--share') ? shared : gated), process.execPath, ...process.argv.slice(1)], { stdio: 'inherit', env: { ...process.env, SPEED_WORK: work, ...(args.includes('--share') ? { SPEED_ALONE: '0' } : {}) } }).status ?? 1;
  } catch (e) { console.log(e.message); }
  rmSync(work, { recursive: true, force: true });
  process.exit(status);
}
const held = Date.now();
const dist = join(work, 'dist');
const { chromium } = createRequire('/usr/local/lib/node_modules/')('playwright');

// --- Size, squeezed the way Cloudflare sends it ----------------------------------------------------
const SQUEEZED = new Set(['.html', '.js', '.css', '.svg', '.wasm', '.json', '.webmanifest']);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.webp': 'image/webp', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
const files = new Map(globSync('**/*', { cwd: dist }).filter((f) => statSync(join(dist, f)).isFile()).map((f) => {
  const body = readFileSync(join(dist, f));
  const small = SQUEEZED.has(extname(f)) && brotliCompressSync(body, { params: { [constants.BROTLI_PARAM_QUALITY]: 4 } });
  return [f, { body, small, size: (small || body).length }];
}));
let asked = [];
const server = createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname).slice(1) || 'index.html';
  const f = files.get(path);
  if (!f) return void res.writeHead(404).end();
  asked.push(path);
  res.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream', ...(f.small ? { 'content-encoding': 'br' } : {}) }).end(f.small || f.body);
});
await new Promise((done) => server.listen(0, '127.0.0.1', done));
const url = `http://127.0.0.1:${server.address().port}`;
const kb = (n) => Math.round(n / 1024);

// --- In the page: count every graphics call, time every frame, note every long block -----------------
const watch = (firstMap) => {
  const s = (window.speed = { calls: 0, tris: 0, frames: [], on: false, long: [], loaf: [], programs: 0, buffers: new Map(), textures: new Map(), bufferBytes: 0, textureBytes: 0, usable: 0, gpu: [], map: firstMap, wasm: [] });
  const get = URLSearchParams.prototype.get;
  URLSearchParams.prototype.get = function (k) { return k === 'map' ? String(s.map) : get.call(this, k); };
  const has = URLSearchParams.prototype.has;
  URLSearchParams.prototype.has = function (k) { return k === 'map' || has.call(this, k); };
  let game;
  Object.defineProperty(window, 'game', { configurable: true, get: () => game, set: (v) => { game = v; s.usable ||= performance.now(); } });
  try { new PerformanceObserver((l) => l.getEntries().forEach((e) => s.long.push([e.startTime, e.duration]))).observe({ type: 'longtask', buffered: true }); } catch {}
  try { new PerformanceObserver((l) => l.getEntries().forEach((e) => s.loaf.push([e.startTime, e.duration, e.scripts.map((x) => `${x.invoker}|${x.sourceFunctionName}|${x.sourceURL.split('/').pop()}:${x.sourceCharPosition}|${Math.round(x.duration)}`)]))).observe({ type: 'long-animation-frame', buffered: true }); } catch {}
  for (const n of ['instantiate', 'instantiateStreaming']) { const was = WebAssembly[n]; WebAssembly[n] = async (...a) => { const r = await was.apply(WebAssembly, a); const m = (r.instance ?? r).exports?.memory; m && s.wasm.push(m); return r; }; }

  s.made = [];
  s.sent = 0;
  const P = WebGL2RenderingContext.prototype;
  const wrap = (name, before) => { const was = P[name]; P[name] = function (...a) { before.call(this, ...a); return was.apply(this, a); }; };
  const draw = (mode, n, many = 1) => { s.calls++; if (mode === 4 && Number.isFinite(n * many)) s.tris += (n / 3) * many; };
  wrap('drawElements', (m, n) => draw(m, n));
  wrap('drawArrays', (m, f, n) => draw(m, n));
  wrap('drawElementsInstanced', (m, n, t, o, c) => draw(m, n, c));
  wrap('drawArraysInstanced', (m, f, n, c) => draw(m, n, c));
  // What each shader is for, by the switches three.js puts on top of it.
  s.shaders = [];
  wrap('shaderSource', (sh, code) => /gl_FragColor|pc_fragColor|out /.test(code) && s.shaders.push([Math.round(performance.now()), (code.match(/#define SHADER_(TYPE|NAME) \S+/g) ?? []).map((x) => x.split(' ')[2]).join(' ') + ' ' + [...new Set((code.match(/#define (USE_\w+|DOUBLE_SIDED|FLIP_SIDED|LAND|REST|OPAQUE|ALPHA\w*|CHEAP|PLAIN|TOON|NUM_\w+ \d+)/g) ?? []).map((x) => x.slice(8)))].join(' ')]));
  wrap('createProgram', () => { s.programs++; s.made.push(Math.round(performance.now())); });
  wrap('deleteProgram', (p) => p && s.programs--);
  const bound = {};
  // What a texture is, for the list of the largest.
  const label = new Map();
  const setBytes = (kind, key, n) => { const list = s[kind]; const field = kind === 'buffers' ? 'bufferBytes' : 'textureBytes'; s[field] += n - (list.get(key) ?? 0); s.sent += n; n ? list.set(key, n) : list.delete(key); };
  const BIND = { 34962: 34964, 34963: 34965, 35345: 35368 };
  wrap('bufferData', function (target, d) { const b = BIND[target] && this.getParameter(BIND[target]); b && setBytes('buffers', b, typeof d === 'number' ? d : d?.byteLength ?? 0); });
  wrap('deleteBuffer', (b) => b && setBytes('buffers', b, 0));
  wrap('bindTexture', (t, x) => (bound[t] = x));
  const SIZE = { 33321: 1, 33323: 2, 32849: 3, 35905: 3, 32856: 4, 35907: 4, 34842: 8, 34836: 16, 33326: 4, 33325: 2, 33327: 4, 33328: 8, 35898: 4, 33189: 2, 33190: 4, 36012: 4, 35056: 4, 36013: 8 };
  const size = (f) => SIZE[f] ?? 4;
  const cube = (t) => (t >= 34069 && t <= 34074 ? 34067 : t);
  wrap('texStorage2D', (t, levels, f, w, h) => bound[t] && label.set(bound[t], `${w}x${h} ${f.toString(16)}`) && setBytes('textures', bound[t], w * h * size(f) * (levels > 1 ? 1.33 : 1) * (t === 34067 ? 6 : 1)));
  wrap('texStorage3D', (t, levels, f, w, h, d) => bound[t] && label.set(bound[t], `${w}x${h}x${d} ${f.toString(16)}`) && setBytes('textures', bound[t], w * h * d * size(f) * (levels > 1 ? 1.33 : 1)));
  wrap('texImage2D', function (t, level, f, ...a) { const b = bound[cube(t)]; if (!b || level) return; const [w, h] = a.length > 4 ? a : [a[2]?.width ?? 0, a[2]?.height ?? 0]; setBytes('textures', b, Math.max(4, w * h * size(f) * 1.33)); });
  wrap('deleteTexture', (x) => x && setBytes('textures', x, 0));
  let rb; wrap('bindRenderbuffer', (t, x) => (rb = x));
  wrap('renderbufferStorage', (t, f, w, h) => rb && setBytes('textures', rb, w * h * size(f)));
  wrap('renderbufferStorageMultisample', (t, n, f, w, h) => rb && label.set(rb, `buffer ${w}x${h}x${n} ${f.toString(16)}`) && setBytes('textures', rb, w * h * size(f) * Math.max(1, n)));
  wrap('deleteRenderbuffer', (x) => x && setBytes('textures', x, 0));
  s.label = label;
  let gl;
  const context = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (...a) { const c = context.apply(this, a); if (/webgl2/.test(a[0]) && c) gl = c; return c; };

  const raf = window.requestAnimationFrame.bind(window);
  let last = 0;
  const pixel = new Uint8Array(4);
  let fb = null;
  wrap('bindFramebuffer', (t, f) => f !== undefined && t !== 36008 && (fb = f));
  window.requestAnimationFrame = (f) => raf((now) => {
    const from = performance.now(), calls = s.calls, tris = s.tris;
    f(now);
    const to = performance.now();
    if (s.calls - calls > 15) { s.frames.push([now, last ? now - last : 0, to - from, s.calls - calls, s.tris - tris]); last = now; }
    // Asking for a pixel waits until the card is done. Chrome's own timer always says 0 here.
    if (s.sync && s.calls - calls > 15) { const was = fb; gl.bindFramebuffer(36160, null); gl.readPixels(0, 0, 1, 1, 6408, 5121, pixel); s.gpu.push(performance.now() - to); gl.bindFramebuffer(36160, was); }
  });
};
const start = async (url, { cpu = 1, phone, people = 5, net, soft } = {}) => {
  const browser = await chromium.launch({
    channel: 'chrome', headless: true,
    // Without the driver's own saved shaders, every start is like the first visit.
    env: { ...process.env, __GL_SHADER_DISK_CACHE: '0' },
    args: [...(soft ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--use-angle=vulkan', '--enable-features=Vulkan']), '--ignore-gpu-blocklist', '--mute-audio', '--js-flags=--expose-gc'],
  });
  const context = await browser.newContext(phone ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { viewport: { width: 1600, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 200)));
  const cdp = await context.newCDPSession(page);
  await cdp.send('Performance.enable', { timeDomain: 'threadTicks' });
  if (cpu > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu });
  if (net) { await cdp.send('Network.enable'); await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 40, downloadThroughput: 20e6 / 8, uploadThroughput: 5e6 / 8 }); }
  await page.addInitScript(watch, map);
  asked = [];
  await page.goto(`${url}/?test&seed=3&people=${people}${opt('query') ? `&${opt('query')}` : ''}`);
  await page.waitForFunction(() => window.game, null, { polling: 50, timeout: 120000 });
  return { browser, page, cdp, errors, phone };
};
const click = async ({ page, phone }, role = 'survivor') => {
  const press = (sel) => (phone ? page.tap(sel) : page.click(sel));
  await press('#practice');
  await page.evaluate(() => { document.addEventListener('click', () => (window.speed.clicked = performance.now()), { capture: true, once: true }); const s = window.speed; s.frames = []; s.clicked = s.first = 0; const { view } = window.game(); s.render ??= view.render; view.render = function (...a) { const r = s.render.apply(this, a); if (s.clicked && !s.first) { s.first = performance.now(); s.frames = []; } return r; }; });
  await press(`button[data-role=${role}]`);
};
/** From the click to the first picture of the island, and to being able to move. */
const loaded = async ({ page }) => {
  await page.waitForFunction(() => window.speed.first && window.speed.frames.length > 20, null, { polling: 50, timeout: 180000 });
  const drawn = await page.evaluate(() => {
    const s = window.speed;
// When the first picture of the island is done. The menu may draw its own scene until then.
    return { shown: Math.round(s.first - s.clicked), block: Math.round(Math.max(0, ...s.long.filter(([t]) => t >= s.clicked - 5).map(([, d]) => d))) };
  });
  await page.waitForFunction(() => window.game().session?.world.phase === 'play', null, { polling: 20, timeout: 60000 });
  drawn.play = await page.evaluate(() => { window.speed.playing = performance.now(); return Math.round(performance.now() - window.speed.clicked); });
  // Every stop of the page from the click to being able to move, longest first.
  drawn.blocks = await page.evaluate(() => { const s = window.speed; return s.long.filter(([t]) => t >= s.clicked - 5).map(([, d]) => Math.round(d)).sort((a, b) => b - a).slice(0, 8); });
  drawn.hitch = await page.evaluate(() => Math.round(Math.max(...window.speed.frames.slice(1).map((f) => f[1]))));
  return drawn;
};
const memory = async ({ page, cdp }) => {
  await cdp.send('HeapProfiler.collectGarbage');
  await page.waitForTimeout(300);
  const { usedSize } = await cdp.send('Runtime.getHeapUsage');
  return { heap: +(usedSize / 1048576).toFixed(1), ...(await page.evaluate(() => {
    const s = window.speed;
    return { programs: s.programs, buffers: s.buffers.size, bufferMB: +(s.bufferBytes / 1048576).toFixed(1), textures: s.textures.size, biggest: [...s.textures].sort((a, b) => b[1] - a[1]).slice(0, 24).map(([x, n]) => `${+(n / 1048576).toFixed(1)}: ${s.label.get(x) ?? '?'}`), textureMB: +(s.textureBytes / 1048576).toFixed(1), wasmMB: +(s.wasm.reduce((n, m) => n + m.buffer.byteLength, 0) / 1048576).toFixed(1), dom: document.querySelectorAll('*').length };
  })) };
};
/** Bots stand still and the killer stays away, so only the drawing differs from run to run. */
const calm = ({ page, phone }) => page.evaluate((phone) => {
  const { view } = window.game();
  // One pixel for one pixel, or a slow moment would make every later number look better.
  if (!phone && view.keepUp) { view.keepUp = () => {}; view.sharp = 1; view.resize(); }
  const { session, idleInput } = window.game();
  session.bots.think = (p) => idleInput(p.aim);
  session.game.world.killerWait = 600;
  const near = (x, z) => {
    const { land, decor } = window.game();
    for (let r = 0; r < 60; r += 1.5) for (let a = 0; a < 6.28; a += 0.4) {
      const [px, pz] = [x + Math.sin(a) * r, z + Math.cos(a) * r];
      const h = land(px, pz);
      if (h > 0.7 && Math.abs(land(px + 2, pz) - h) < 0.35 && Math.abs(land(px, pz + 2) - h) < 0.35 && decor.every((d) => Math.hypot(d.x - px, d.z - pz) > 2.5)) return { x: px, z: pz };
    }
    return { x, z };
  };
  const put = (p, x, z, yaw = 0) => Object.assign(p, { x, z, y: Math.max(0, window.game().land(x, z)), yaw, aim: yaw, vx: 0, vy: 0, vz: 0, speed: 0, hiding: -1, grounded: true });
  const place = (n) => window.game().places.find((p) => p.name.toLowerCase().includes(n));
  window.go = (where) => {
    const { players } = window.game().session.game.world;
    const jungle = window.game().decor.filter((d) => d.kind === 'jungle')[4];
    const spot = where === 'camp' ? { x: place('camp').x + 5, z: place('camp').z + 5 } : where === 'jungle' ? near(jungle.x, jungle.z)
      : where === 'shore' ? place('dock') : where === 'village' ? near((place('village') ?? place('hotel') ?? place('hospital')).x, (place('village') ?? place('hotel') ?? place('hospital')).z) : near(0, 0);
    put(players[0], spot.x, spot.z);
    window.game().controls.yaw = 0;
    window.game().controls.pitch = 0.05;
    if (where === 'crowd') players.slice(1).forEach((p, i) => put(p, spot.x + (i % 4) * 1.4 - 2.1, spot.z + 3 + Math.floor(i / 4) * 1.6, 3.14));
  };
}, phone);
/** Processor time really used, which other programs on this machine cannot stretch as much as the clock. */
const used = async ({ browser, cdp }) => {
  const [{ metrics }, { processInfo }] = await Promise.all([cdp.send('Performance.getMetrics'), browser.newBrowserCDPSession().then((c) => c.send('SystemInfo.getProcessInfo'))]);
  return { main: metrics.find((m) => m.name === 'TaskDuration').value * 1000, card: processInfo.filter((p) => p.type === 'GPU').reduce((n, p) => n + p.cpuTime * 1000, 0) };
};
/** Walks a small circle and looks all the way round once (the crowd stays in view instead). */
const walk = async (t, where, seconds = 5) => {
  const { page, phone } = t;
  await page.evaluate((w) => window.go(w), where);
  await page.waitForTimeout(900);
  if (!phone && where !== 'crowd') await page.keyboard.down('KeyW');
  const before = await used(t);
  const r = await page.evaluate(({ seconds, where }) => new Promise((done) => {
    const s = window.speed;
    s.frames = []; s.gpu = []; s.on = true;
    const from = performance.now();
    const turn = setInterval(() => {
      const t = (performance.now() - from) / 1000;
      window.game().controls.yaw = where === 'crowd' ? Math.sin(t * 1.5) * 0.4 : (t / seconds) * Math.PI * 2;
      // The last second and a half waits for the card after every frame, to see what a frame costs it.
      if (t > seconds - 1.5 && s.on) { s.on = false; s.kept = s.frames; s.frames = []; s.sync = true; }
      if (t < seconds) return;
      clearInterval(turn);
      s.sync = false;
      const f = s.kept.slice(2);
      const pick = (i) => f.map((x) => x[i]).sort((a, b) => a - b);
      const mean = (l) => l.reduce((a, b) => a + b, 0) / Math.max(1, l.length);
      const top = (l, q) => l[Math.min(l.length - 1, Math.floor(l.length * q))] ?? 0;
      const [ms, cpu, calls, tris] = [1, 2, 3, 4].map(pick);
      const gpu = s.gpu.slice(2).sort((a, b) => a - b);
      const n = (v) => +v.toFixed(1);
      done({ frames: s.kept.length + s.gpu.length, ms: n(mean(ms)), p99: n(top(ms, 0.99)), worst: n(ms.at(-1)), cpu: n(mean(cpu)), cpu99: n(top(cpu, 0.99)), gpu: n(mean(gpu)), gpu99: n(top(gpu, 0.99)), calls: Math.round(mean(calls)), callsMax: calls.at(-1), trisK: Math.round(mean(tris) / 1000), trisMaxK: Math.round(tris.at(-1) / 1000), sceneCalls: window.game().view.stats.calls, sceneK: Math.round(window.game().view.stats.triangles / 1000), sharp: +window.game().view.stats.sharp.toFixed(2), size: document.getElementById('view').width });
    }, 16);
  }), { seconds, where });
  const after = await used(t);
  // Milliseconds of processor per frame: the page's main thread, and the process that talks to the card.
  r.main = +((after.main - before.main) / r.frames).toFixed(1);
  r.card = +((after.card - before.card) / r.frames).toFixed(1);
  if (!phone && where !== 'crowd') await page.keyboard.up('KeyW');
  return r;
};
const PLACES = ['camp', 'jungle', 'village', 'shore'];
const out = { name: opt('name', opt('ref', 'tree')), at: new Date().toTimeString().slice(0, 5), load1: +loadavg()[0].toFixed(1), alone: process.env.SPEED_ALONE !== '0', others: Number(spawnSync('sh', ['-c', 'ps -eo args | grep -c "[-]-type=gpu-process"'], { encoding: 'utf8' }).stdout), errors: [] };
const part = async (name, options, work) => {
  let t;
  try { t = await start(url, options); await work(t); } catch (e) { out.errors.push(`${name}: ${e.message.slice(0, 200)}`); }
  if (t) { out.errors.push(...t.errors.map((e) => `${name}: ${e}`)); await t.browser.close(); }
};
const menu = ({ page }) => page.evaluate(() => ({ usable: Math.round(window.speed.usable), KB: Math.round(performance.getEntriesByType('resource').reduce((n, r) => n + (r.responseEnd && r.responseEnd < window.speed.usable ? r.transferSize : 0), 0) / 1024), block: Math.round(Math.max(0, ...window.speed.long.map((l) => l[1]))), blocks: window.speed.long.map((l) => Math.round(l[1])).sort((a, b) => b - a).slice(0, 8), blocked: Math.round(window.speed.long.reduce((n, l) => n + Math.max(0, l[1] - 50), 0)) }));

out.size = { totalKB: kb([...files.entries()].reduce((n, [f, { size }]) => n + (f.startsWith('art/') && !/^art\/(load|menu|logo)/.test(f) ? 0 : size), 0)), files: Object.fromEntries([...files].map(([f, { size }]) => [f, kb(size)]).sort((a, b) => b[1] - a[1])) };

if (parts.includes('load')) {
  // Someone who waits in the menu, on an ordinary connection.
  await part('net', { net: true }, async (t) => {
    await t.page.waitForTimeout(3000);
    out.net = { ...(await menu(t)), firstKB: kb([...new Set(asked)].reduce((n, f) => n + files.get(f).size, 0)) };
  });
  // Someone who clicks at once.
  await part('quick', {}, async (t) => { await click(t); out.quick = await loaded(t); });
  // Someone who waits a little. Outside these tests every match asks for a new island, so the one made in the menu may be wasted.
  await part('fresh', {}, async (t) => { await t.page.waitForTimeout(7000); await t.page.evaluate(() => window.speed.map++); await click(t); out.fresh = await loaded(t); });
}
if (parts.includes('fresh') && trace) {
  // Only the second island, for finding what holds the page up between matches.
  await part('fresh', {}, async (t) => {
    await t.page.waitForTimeout(9000);
    await t.page.evaluate(() => window.speed.map++);
    await t.browser.startTracing(t.page, { path: trace, categories: ['devtools.timeline', 'v8.execute', 'disabled-by-default-v8.cpu_profiler'] });
    await click(t);
    out.fresh = await loaded(t);
    await t.browser.stopTracing();
  });
}
/**
 * The first time of everything that happens in a match: the longest frame, and what was made in it. `still` shows what the
 * machine alone does. Every moment gets two seconds and a half, and happens twice, so a stop that comes only once stands out.
 */
const MOMENTS = {
  still: () => {},
  killer: (g, w, me) => { const k = w.players.find((p) => p.role === 'killer'); Object.assign(k, { x: me.x + 3, z: me.z + 5, y: me.y + 0.5, vx: 0, vz: 0, hiding: -1 }); window.game().controls.yaw = Math.atan2(3, 5); },
  hit: (g, w, me) => { me.safe = 0; me.hp = 3; g.hurt(me, w.players.find((p) => p.role === 'killer')); },
  splash: (g, w, me) => { const { land, pier, boat } = window.game(); let at = { x: boat.x, z: boat.z }; for (let d = 6; d < 30; d++) { const x = boat.x + ((boat.x - pier.x) || 1) / 10 * d, z = boat.z + ((boat.z - pier.z) || 1) / 10 * d; if (land(x, z) < -1.4) { at = { x, z }; break; } } Object.assign(me, at, { y: 3, vx: 0, vy: -3, vz: 0, limp: 0 }); },
  village: () => window.go('village'),
  house: (g, w, me) => { const { x, z } = window.game().places.find((p) => /village|hotel|hospital/i.test(p.name)); Object.assign(me, { x, z, y: Math.max(0, window.game().land(x, z)) + 0.3, vx: 0, vz: 0 }); },
  camp: () => window.go('camp'),
  item: (g, w, me) => { const i = w.items.find((o) => o.kind !== 'totem' && o.holder < 0); if (i) Object.assign(i, { x: me.x, z: me.z + 1, y: me.y + 1 }); },
  down: (g, w, me) => { me.safe = 0; me.hp = 1; g.wound(me); },
  ghost: (g, w, me) => { me.bleed = 0.05; },
  moon: (g, w) => { w.bloodMoon = false; w.hunger = 99.99; },
};
/** What the page did in its longest stop: functions by all the time inside them. Build with --minify false to read the names. */
function during({ nodes, samples, timeDeltas, startTime }, stops) {
  const [at, long] = [...stops].sort((a, b) => b[1] - a[1])[0] ?? [];
  if (!(long > 60)) return;
  const by = new Map(nodes.map((n) => [n.id, n]));
  for (const n of nodes) for (const c of n.children ?? []) by.get(c).up = n;
  const name = (n) => `${n.callFrame.functionName || 'anon'}:${n.callFrame.lineNumber + 1}`;
  let time = startTime, zero;
  const list = samples.map((s, i) => { time += timeDeltas[i]; const n = by.get(s); if (n.callFrame.functionName === 'momentMark') zero ??= time; return [n, time / 1000, (timeDeltas[i + 1] ?? 0) / 1000]; });
  const [self, total] = [new Map(), new Map()];
  for (const [n, t, d] of list) {
    if (t < zero / 1000 + at - 2 || t > zero / 1000 + at + long) continue;
    self.set(name(n), (self.get(name(n)) ?? 0) + d);
    const seen = new Set();
    for (let o = n; o; o = o.up) if (!seen.has(name(o))) { seen.add(name(o)); total.set(name(o), (total.get(name(o)) ?? 0) + d); }
  }
  const top = (m, k) => [...m].sort((a, b) => b[1] - a[1]).slice(0, k).filter((x) => x[1] > 2).map(([k, v]) => `${Math.round(v)} ${k}`).join(', ');
  return { stop: [at, long], self: top(self, 14), total: top(total, 40) };
}
if (parts.includes('moments')) await part('moments', {}, async (t) => {
  await click(t); await loaded(t); await calm(t);
  out.moments = {};
  const profile = args.includes('--profile');
  if (profile) { await t.cdp.send('Profiler.enable'); await t.cdp.send('Profiler.setSamplingInterval', { interval: 500 }); }
  for (const round of [1, 2]) for (const [name, act] of Object.entries(MOMENTS)) {
    if (profile) await t.cdp.send('Profiler.start');
    const r = await t.page.evaluate(async ({ act, name }) => {
      const s = window.speed, { session, controls } = window.game(), g = session.game, w = g.world, me = w.players[0];
      if (name === 'killer' || name === 'hit' || name === 'splash' || name === 'camp') Object.assign(me, { status: 'up', hp: 3, limp: 0, hiding: -1 });
      if (name !== 'moon') { w.hunger = 0; if (!/ghost|down/.test(name)) w.bloodMoon = false; }
      await new Promise((d) => setTimeout(d, 500));
      const [made, sent, longs] = [s.made.length, s.sent, s.long.length];
      s.frames = [];
      // Found again in the profile, to set its clock by this one.
      const from = performance.now();
      (function momentMark() { while (performance.now() < from + 12); })();
      let failed;
      try { (0, eval)(`(${act})`)(g, w, me); } catch (e) { failed = e.message; }
      const turn = /killer|hit|moon|down|ghost/.test(name) ? 0 : controls.yaw;
      if (turn || name === 'camp') { const spin = setInterval(() => { controls.yaw = turn + ((performance.now() - from) / 2400) * 6.28; if (performance.now() - from > 2400) clearInterval(spin); }, 16); }
      await new Promise((d) => setTimeout(d, 2500));
      const f = s.frames.map((x) => x[1]).slice(1).sort((a, b) => b - a);
      const n = (v) => Math.round(v ?? 0);
      return { worst: n(f[0]), next: n(f[1]), middle: +(f[f.length >> 1] ?? 0).toFixed(1), stops: s.long.slice(longs).map(([at, d]) => [n(at - from), n(d)]), shaders: s.made.slice(made).map((at) => n(at - from)), which: s.shaders.filter(([at]) => at >= from).map((x) => x[1]).slice(0, 6), sentKB: n((s.sent - sent) / 1024), scripts: s.loaf.filter((l) => l[0] + l[1] > from && l[1] > 60).map((l) => [n(l[0] - from), n(l[1]), l[2].slice(0, 2)]).slice(0, 3), is: me.status, ...(failed ? { failed } : {}) };
    }, { act: act.toString(), name });
    if (profile) r.busy = during((await t.cdp.send('Profiler.stop')).profile, r.stops);
    (out.moments[name] ??= []).push(r);
  }
});
if (parts.some((p) => ['load', 'places', 'growth', 'sim'].includes(p))) {
  await part('main', {}, async (t) => {
    if (trace) await t.browser.startTracing(t.page, { path: trace, categories: ['devtools.timeline', 'v8.execute', 'disabled-by-default-v8.cpu_profiler', 'gpu', 'blink.user_timing'] });
    await t.page.waitForTimeout(4500);
    out.menu = await menu(t);
    out.loafMenu = await t.page.evaluate(() => window.speed.loaf.sort((a, b) => b[1] - a[1]).slice(0, 4));
    await click(t);
    out.warm = await loaded(t);
    out.loafLoad = await t.page.evaluate(() => window.speed.loaf.filter((l) => l[0] >= window.speed.clicked - 5).sort((a, b) => b[1] - a[1]).slice(0, 4));
    out.steps = await t.page.evaluate(() => performance.getEntriesByType('measure').map((m) => [m.name, Math.round(m.startTime - window.speed.clicked), Math.round(m.duration)]));
    out.memory = [await memory(t)];
    if (parts.includes('places')) {
      await calm(t);
      out.places = {};
      for (const p of trace ? ['camp'] : PLACES) out.places[p] = await walk(t, p);
      // Shaders made and stops of the page after play began: both should be none.
      out.late = await t.page.evaluate(() => { const s = window.speed; return { shaders: s.made.filter((t) => t > s.playing).length, blocks: s.long.filter(([t]) => t > s.playing).map(([, d]) => Math.round(d)).sort((a, b) => b - a).slice(0, 8) }; });
      out.names = await t.page.evaluate(() => window.game().places.map((p) => p.name));
    }
    if (trace) await t.browser.stopTracing();
    if (parts.includes('sim')) {
      // Ten matches' worth of ticks would take too long: one minute, as fast as it goes, with every bot thinking.
      out.sim = await t.page.evaluate(() => {
        const { session, idleInput } = window.game();
        delete session.bots.think;
        const think = session.bots.think.bind(session.bots);
        let bots = 0;
        session.bots.think = (p) => { const a = performance.now(); const r = think(p); bots += performance.now() - a; return r; };
        session.game.world.killerWait = 0;
        const all = [], thinking = [];
        for (let i = 0; i < 3600 && session.game.world.phase === 'play'; i++) { bots = 0; const a = performance.now(); session.tick(idleInput(0)); all.push(performance.now() - a); thinking.push(bots); }
        const sum = (l) => { const m = [...l].sort((a, b) => a - b); return { avg: +(l.reduce((a, b) => a + b, 0) / l.length).toFixed(3), p99: +m[Math.floor(m.length * 0.99)].toFixed(2), worst: +m.at(-1).toFixed(1) }; };
        return { ticks: all.length, tick: sum(all), bots: sum(thinking) };
      });
    }
    if (parts.includes('growth')) {
      out.again = [];
      for (let n = 1; n < 3; n++) {
        await t.page.evaluate(() => { document.getElementById('quit').click(); window.speed.map++; });
        await t.page.waitForTimeout(700);
        await click(t);
        out.again.push(await loaded(t));
        out.memory.push(await memory(t));
      }
    }
  });
}
if (parts.includes('places') && !trace) await part('crowd', { people: 8 }, async (t) => { await click(t); await loaded(t); await calm(t); out.places.crowd = await walk(t, 'crowd'); });
for (const [name, options] of [['weak', { cpu: 4 }], ['phone', { cpu: 4, phone: true }], ['soft', { soft: true }]]) {
  if (!parts.includes(name)) continue;
  await part(name, options, async (t) => {
    out[name] = { menu: await menu(t) };
    if (name !== 'soft') await t.page.waitForTimeout(4500);
    out[name].menu = await menu(t);
    await click(t);
    out[name].load = await loaded(t);
    await calm(t);
    for (const p of name === 'soft' ? ['camp'] : ['camp', 'jungle', 'village']) out[name][p] = await walk(t, p);
  });
}
out.heldSeconds = Math.round((Date.now() - held) / 1000);
out.load2 = +loadavg()[0].toFixed(1);
if (opt('json')) writeFileSync(opt('json'), JSON.stringify(out, null, 1));
const { size, ...rest } = out;
console.log(JSON.stringify(rest, null, 1).replace(/\n\s+(?=["\d\]}])/g, (m) => (m.length > 4 ? ' ' : m)));
console.log('size', size.totalKB, 'KB:', Object.entries(size.files).slice(0, 14).map(([f, n]) => `${f} ${n}`).join(', '));
process.exit(0);
