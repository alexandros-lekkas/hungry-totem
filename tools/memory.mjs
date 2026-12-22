/**
 * Does one tab survive a whole evening? Plays round after round and counts what is left behind.
 *   node tools/memory.mjs [--rounds 12] [--same] [--upset | --only-upset [--late]] [--phone] [--nogc] [--dist dir] [--out file.json]
 * --same plays the same island and seed every round, so every count must come out equal.
 * --upset tests hidden tabs, resizing, pausing, leaving mid-match, a lost graphics context and reloading offline.
 * Runs the match fast after a few seconds of real play. Waits its turn at the graphics card (gpu-turn).
 */
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { serve } from './serve.mjs';
// The card is shared and gets hot: one run at a time, in the queue, in a small window, five minutes at most.
if (!process.env.SHOOT_LOCKED) {
  const turn = join(homedir(), '.local/share/totem-climb/gpu-turn');
  process.exit(spawnSync(turn, [process.execPath, ...process.argv.slice(1)], { stdio: 'inherit' }).status ?? 1);
}
const { chromium } = createRequire('/usr/local/lib/node_modules/')('playwright');

const args = process.argv.slice(2);
const has = (n) => args.includes(`--${n}`);
const opt = (n, other) => (has(n) ? args[args.indexOf(`--${n}`) + 1] : other);
let dist = opt('dist');
let temp;
if (!dist) {
  temp = dist = mkdtempSync(join(tmpdir(), 'totem-memory-'));
  const r = spawnSync('npx', ['vite', 'build', '--outDir', dist, '--emptyOutDir', '--logLevel', 'error'], { encoding: 'utf8' });
  if (r.status) { console.log('BUILD FAILED', r.stdout, r.stderr); process.exit(1); }
}
const url = await serve(dist);

/** Counts everything the page makes. Runs before the game. */
const count = () => {
  const m = (window.mem = { gl: {}, audio: { made: 0, live: 0 }, wasm: [], sounds: 0, errors: [], lost: 0, back: 0 });
  // Drawing can be held still between rounds, so others can time their own work.
  const raf = window.requestAnimationFrame.bind(window);
  const queue = [];
  window.requestAnimationFrame = (f) => (m.held ? (queue.push(f), 0) : raf(f));
  m.hold = (on) => { m.held = on; if (!on) for (const f of queue.splice(0)) raf(f); };
  const gl = WebGL2RenderingContext.prototype;
  for (const kind of ['Texture', 'Buffer', 'Framebuffer', 'Renderbuffer', 'VertexArray', 'Program', 'Shader', 'Sampler']) {
    m.gl[kind] = 0;
    const [make, drop] = [gl[`create${kind}`], gl[`delete${kind}`]];
    const mine = new WeakSet();
    gl[`create${kind}`] = function (...a) { const o = make.apply(this, a); if (o) { mine.add(o); m.gl[kind]++; } return o; };
    gl[`delete${kind}`] = function (o) { if (o && mine.delete(o)) m.gl[kind]--; return drop.call(this, o); };
  }
  // Live textures by size, to tell whose they are.
  const size = new Map();
  let bound;
  const [bind, store, image, drop] = [gl.bindTexture, gl.texStorage2D, gl.texImage2D, gl.deleteTexture];
  gl.bindTexture = function (t, o) { bound = o; return bind.call(this, t, o); };
  gl.texStorage2D = function (t, l, f, w, h) { size.set(bound, `${w}x${h}`); return store.call(this, t, l, f, w, h); };
  gl.texImage2D = function (...a) { if (a[1] === 0) size.set(bound, a.length > 6 ? `${a[3]}x${a[4]}` : 'image'); return image.apply(this, a); };
  gl.deleteTexture = function (o) { size.delete(o); return drop.call(this, o); };
  m.textures = () => [...size.values()].reduce((o, k) => ((o[k] = (o[k] ?? 0) + 1), o), {});
  const gone = new FinalizationRegistry(() => m.audio.live--);
  const base = BaseAudioContext.prototype;
  for (const name of Object.getOwnPropertyNames(base).filter((n) => /^create(?!Buffer$|PeriodicWave)/.test(n))) {
    const make = base[name];
    base[name] = function (...a) { const o = make.apply(this, a); m.audio.made++; m.audio.live++; gone.register(o); return o; };
  }
  for (const name of Object.getOwnPropertyNames(window).filter((n) => /Node$/.test(n) && n !== 'AudioNode' && window[n]?.prototype instanceof AudioNode)) {
    window[name] = new Proxy(window[name], { construct(t, a, n) { const o = Reflect.construct(t, a, n); m.audio.made++; m.audio.live++; gone.register(o); return o; } });
  }
  const Ctx = window.AudioContext;
  m.contexts = [];
  window.AudioContext = class extends Ctx { constructor(...a) { super(...a); m.contexts.push(this); } };
  const inst = WebAssembly.instantiate;
  WebAssembly.instantiate = async (...a) => {
    const r = await inst.apply(WebAssembly, a);
    const e = (r.instance ?? r).exports;
    for (const v of Object.values(e)) if (v instanceof WebAssembly.Memory) m.wasm.push(v);
    return r;
  };
  const stream = WebAssembly.instantiateStreaming;
  WebAssembly.instantiateStreaming = async (...a) => { const r = await stream.apply(WebAssembly, a); for (const v of Object.values(r.instance.exports)) if (v instanceof WebAssembly.Memory) m.wasm.push(v); return r; };
  WebAssembly.Instance = new Proxy(WebAssembly.Instance, { construct(t, a, n) { const r = Reflect.construct(t, a, n); for (const v of Object.values(r.exports)) if (v instanceof WebAssembly.Memory) m.wasm.push(v); return r; } });
  addEventListener('error', (e) => m.errors.push(String(e.message)));
  addEventListener('unhandledrejection', (e) => m.errors.push(`promise: ${e.reason}`));
  document.addEventListener('DOMContentLoaded', () => {
    const c = document.getElementById('view');
    c?.addEventListener('webglcontextlost', () => m.lost++);
    c?.addEventListener('webglcontextrestored', () => m.back++);
  });
};

const phone = has('phone');
process.on('uncaughtException', async (e) => { console.log('STOPPED', e.message.slice(0, 600)); if (opt('out')) writeFileSync(opt('out'), JSON.stringify({ at: new Date().toString(), log, problems, thrown, stopped: e.message }, null, 1)); await context.close().catch(() => undefined); process.exit(1); });
const profile = mkdtempSync(join(tmpdir(), 'totem-profile-'));
const context = await chromium.launchPersistentContext(profile, {
  channel: 'chrome', headless: true,
  args: ['--use-angle=vulkan', '--enable-features=Vulkan', '--ignore-gpu-blocklist', '--mute-audio', '--autoplay-policy=no-user-gesture-required'],
  ...(phone ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { viewport: { width: 480, height: 270 } }),
});
setTimeout(() => { throw new Error('five minutes are up'); }, 285000).unref();
await context.addInitScript(count);
const browser = context.browser();
context.setDefaultTimeout(90000);
const root = browser ? await browser.newBrowserCDPSession() : undefined;
const log = [];
const problems = [];
const thrown = {};
const say = (...a) => console.log(...a);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function open(query = '') {
  const page = await context.newPage();
  page.on('pageerror', (e) => {
    const text = `page error: ${e.message}`;
    thrown[text] = (thrown[text] ?? 0) + 1;
    if (thrown[text] === 1) { problems.push(text); say('PAGE ERROR', e.stack?.slice(0, 500)); }
    // The same error every frame: this build is broken and its numbers mean nothing.
    if (thrown[text] === 300) { say('BROKEN BUILD', text); process.exit(2); }
  });
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && !problems.includes(m.text().slice(0, 400)) && !/GPU stall|too many errors/.test(m.text()) && (problems.push(m.text().slice(0, 400)), say('console', `${m.text().slice(0, 500)} ${m.location().url}`)));
  await page.goto(`${url}/?test${query}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.game);
  const cdp = await context.newCDPSession(page);
  await cdp.send('Performance.enable');
  return { page, cdp };
}
/** By script: which screen comes after a match keeps changing, and a tiny window hides buttons. */
const press = (page, sel) => page.$eval(sel, (b) => b.click());
const mb = (n) => Math.round(n / 1048576 * 10) / 10;

/** Memory of the graphics and page processes, as the system sees them. */
async function processes() {
  if (!root) return {};
  const { processInfo } = await root.send('SystemInfo.getProcessInfo');
  const rss = (pid) => { try { return Number(/VmRSS:\s+(\d+)/.exec(readFileSync(`/proc/${pid}/status`, 'utf8'))?.[1] ?? 0) / 1024; } catch { return 0; } };
  const gpu = processInfo.find((p) => p.type === 'GPU');
  const smi = spawnSync('nvidia-smi', [], { encoding: 'utf8' }).stdout ?? '';
  const card = gpu && new RegExp(`\\s${gpu.id}\\s.*?(\\d+)MiB`).exec(smi)?.[1];
  return { pageRss: Math.round(Math.max(0, ...processInfo.filter((p) => p.type === 'renderer').map((p) => rss(p.id)))), gpuRss: gpu ? Math.round(rss(gpu.id)) : 0, vram: Number(card ?? 0) };
}

async function measure({ page, cdp }) {
  const raw = (await cdp.send('Runtime.getHeapUsage'));
  if (!has('nogc')) for (let i = 0; i < 3; i++) { await cdp.send('HeapProfiler.collectGarbage'); await wait(120); }
  const heap = await cdp.send('Runtime.getHeapUsage');
  const { metrics } = await cdp.send('Performance.getMetrics');
  const metric = Object.fromEntries(metrics.map((x) => [x.name, x.value]));
  // Elements nobody shows any more but something still holds.
  const { result: proto } = await cdp.send('Runtime.evaluate', { expression: 'Element.prototype' });
  const { objects } = await cdp.send('Runtime.queryObjects', { prototypeObjectId: proto.objectId });
  const { result: loose } = await cdp.send('Runtime.callFunctionOn', { objectId: objects.objectId, returnByValue: true, functionDeclaration: `function () { const o = {}; for (const e of this) { try { if (e.isConnected) continue; } catch { continue; } const k = e.tagName + (e.className?.baseVal ?? e.className ? '.' + (e.className?.baseVal ?? e.className) : '') + (e.width ? ' ' + (e.width.baseVal?.value ?? e.width) : ''); o[k] = (o[k] ?? 0) + 1; } return Object.fromEntries(Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, 14)); }` });
  await cdp.send('Runtime.releaseObject', { objectId: objects.objectId });
  // Shapes and bone pictures still on the graphics card that the scene no longer has.
  const { result: base } = await cdp.send('Runtime.evaluate', { expression: `(() => { let o; window.game().view.scene.traverse((m) => (o ??= m.geometry)); while (!Object.hasOwn(o, 'setAttribute')) o = Object.getPrototypeOf(o); return o; })()` });
  const { objects: shapes } = await cdp.send('Runtime.queryObjects', { prototypeObjectId: base.objectId });
  const { result: orphans } = await cdp.send('Runtime.callFunctionOn', { objectId: shapes.objectId, returnByValue: true, functionDeclaration: `function () {
    const used = new Set(); window.game().view.scene.traverse((m) => used.add(m.geometry));
    const o = {};
    for (const g of this) if (Object.hasOwn(g, 'attributes') && !used.has(g) && g._listeners?.dispose?.length) { const k = [g.name || g.type, g.userData.keep ? 'keep' : '', g.isInstancedBufferGeometry ? 'instanced' : '', Object.keys(g.attributes).join('+'), g.attributes.position?.count].join(' '); o[k] = (o[k] ?? 0) + 1; }
    return o; }` });
  await cdp.send('Runtime.releaseObject', { objectId: shapes.objectId });
  const inPage = await page.evaluate(() => {
    const { view, session } = window.game();
    const { memory, programs, render } = view.renderer.info;
    const seen = new Set();
    view.scene.traverse((o) => o.geometry && seen.add(o.geometry));
    return { geometries: memory.geometries, inScene: seen.size, textures: memory.textures, programs: programs.length, triangles: render.triangles, calls: render.calls, gl: { ...window.mem.gl }, audioLive: window.mem.audio.live, audioMade: window.mem.audio.made, wasm: window.mem.wasm.reduce((n, w) => n + w.buffer.byteLength, 0), sizes: window.mem.textures(), sharp: view.stats.sharp, map: session?.world.map, killer: session?.world.killerLook, contexts: window.mem.contexts.length, lost: window.mem.lost, back: window.mem.back, gone: view.renderer.getContext().isContextLost() };
  });
  return {
    heapBefore: mb(raw.usedSize), heap: mb(heap.usedSize), buffers: mb(heap.backingStorageSize ?? 0), wasm: mb(inPage.wasm), ...inPage, detached: loose.value, orphans: orphans.value, wasmBytes: inPage.wasm,
    ...{ wasm: mb(inPage.wasm) }, listeners: metric.JSEventListeners, nodes: metric.Nodes, elements: await page.evaluate(() => document.querySelectorAll('*').length), ...(await processes()),
  };
}
const line = (m) => `heap ${m.heap} (raw ${m.heapBefore}) buffers ${m.buffers} wasm ${m.wasm} | geo ${m.geometries} (scene ${m.inScene}) tex ${m.textures} prog ${m.programs} | gl T${m.gl.Texture} B${m.gl.Buffer} VAO${m.gl.VertexArray} FB${m.gl.Framebuffer} P${m.gl.Program} | audio ${m.audioLive}/${m.audioMade} | listeners ${m.listeners} nodes ${m.nodes} el ${m.elements} | rss page ${m.pageRss} gpu ${m.gpuRss} vram ${m.vram} | lost ${m.lost} back ${m.back}${m.gone ? ' GONE' : ''} | ${m.killer} sharp ${m.sharp} | ${JSON.stringify(m.sizes)} | detached ${JSON.stringify(m.detached)} | orphans ${JSON.stringify(m.orphans)}`;

const ready = (page) => page.waitForFunction(() => window.game().session && window.game().view.ready && !document.getElementById('hud').hidden, null, { timeout: 90000 });
/** To the point where people can move. */
async function playing(page) {
  await ready(page);
  await page.waitForTimeout(500);
  await page.evaluate(() => { const w = window.game().session.game.world; if (w.phase === 'reveal') w.time = 60; });
  await page.waitForFunction(() => window.game().session.world.phase !== 'reveal', null, { timeout: 120000 });
}
async function run(page, ms) {
  if (!phone) { await page.keyboard.down('KeyW'); await page.keyboard.down('ShiftLeft'); }
  await page.evaluate((ms) => new Promise((done) => {
    const end = performance.now() + ms;
    const f = () => { window.game().controls.yaw += 0.02; performance.now() > end ? done() : requestAnimationFrame(f); };
    f();
  }), ms);
  if (!phone) { await page.keyboard.up('KeyW'); await page.keyboard.up('ShiftLeft'); }
}
/** Lets the bots finish the match at many times normal speed, drawing now and then. */
async function hurry(page, limit = 60 * 60) {
  let ticks = 0;
  for (; ticks < limit; ticks += 600) {
    const over = await page.evaluate(() => {
      const { session, idleInput, controls } = window.game();
      for (let i = 0; i < 600 && session.world.phase !== 'over' && session.game.world.phase !== 'over'; i++) session.tick(idleInput(controls.yaw));
      // This rush is not the player's slow computer, so it must not cost sharpness.
      if ("slow" in window.game().view) window.game().view.slow = 0;
      return session.game.world.phase === 'over';
    });
    await page.waitForTimeout(20);
    if (over) break;
  }
  await page.evaluate(() => { const w = window.game().session.game.world; w.phase = 'over'; });
  await page.waitForFunction(() => !document.getElementById('end').hidden, null, { timeout: 120000 });
  return Math.round(ticks / 60);
}

async function rounds(n, query, name) {
  const tab = await open(query);
  const { page } = tab;
  await wait(4000);
  await press(page, '#practice');
  await press(page, 'button[data-role=survivor]');
  for (let i = 1; i <= n; i++) {
    await page.evaluate(() => window.mem.hold(false));
    if (i > 1) await press(page, '#again');
    const from = Date.now();
    let length = 0;
    try {
      await playing(page);
      const loaded = Date.now() - from;
      await run(page, 3000);
      length = await hurry(page);
      await page.waitForTimeout(700);
      const m = { name, round: i, at: new Date().toTimeString().slice(0, 8), loaded, length, ...(await measure(tab)) };
      log.push(m);
      say(`${name} ${i} (${length}s match, ${loaded}ms to play)`, line(m));
    } finally {
      await page.evaluate(() => window.mem.hold(true)).catch(() => undefined);
    }
  }
  return tab;
}

const N = Number(opt('rounds', 12));
if (!has('only-upset') && N > 0) {
  const a = await rounds(N, '', 'random');
  if (has('leave')) say('kept open');
  await a.page.close();
}
if (has('same')) await (await rounds(6, '&map=7&seed=3', 'same')).page.close();

if (has('upset') || has('only-upset')) {
  const tab = await open('');
  const { page, cdp } = tab;
  const note = (what, value) => { log.push({ name: 'upset', what, value }); say(what, JSON.stringify(value)); };
  /** Is the picture there, and is the match moving? */
  const alive = () => page.evaluate(async () => {
    const { session, view } = window.game();
    const t0 = session.world.time;
    const f0 = view.renderer.info.render.frame;
    await new Promise((r) => setTimeout(r, 1000));
    return new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => {
      const c = document.createElement('canvas');
      c.width = 64; c.height = 36;
      const x = c.getContext('2d');
      const from = window.game().view.element;
      // Drawn in the same frame, or the canvas reads back empty.
      window.game().view.render(session.world, session.me, window.game().controls, 0.016, performance.now() / 1000);
      x.drawImage(from, 0, 0, 64, 36);
      const d = x.getImageData(0, 0, 64, 36).data;
      let [sum, sq] = [0, 0];
      for (let i = 0; i < d.length; i += 4) { const v = d[i] + d[i + 1] + d[i + 2]; sum += v; sq += v * v; }
      const k = d.length / 4;
      done({ simPerSec: +(session.world.time - t0).toFixed(2), frames: view.renderer.info.render.frame - f0, bright: Math.round(sum / k / 3), contrast: Math.round(Math.sqrt(sq / k - (sum / k) ** 2) / 3), canvas: [from.width, from.height], lost: window.mem.lost, back: window.mem.back, errors: window.mem.errors.length });
    })));
  });
  try {
    await wait(3500);
    await press(page, '#practice');
    await press(page, 'button[data-role=survivor]');
    await playing(page);
    await run(page, 2000);
    note('playing', await alive());
    await page.evaluate(() => { const g = window.game().session.game; g.killer.stun = 1e9; });
    const base = await measure(tab);

    if (!has('late')) {
    // Another tab in front. rAF stops, the worker clock does not.
    for (const secs of [5, 20]) {
      await page.evaluate(() => { window.mem.hold(true); });
      const before = await page.evaluate(() => ({ time: window.game().session.game.world.time, made: window.mem.audio.made }));
      await wait(secs * 1000);
      const after = await page.evaluate(() => { const s = window.game().session; const waiting = s.mine?.length; return { time: s.game.world.time, waiting, kinds: s.mine?.reduce((o, e) => ((o[e.name ?? e.type] = (o[e.name ?? e.type] ?? 0) + 1), o), {}) }; });
      await page.evaluate(() => { window.mem.hold(false); return new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); });
      const made = await page.evaluate(() => window.mem.audio.made);
      note(`no frames for ${secs}s (as in a hidden tab)`, { ranFor: +(after.time - before.time).toFixed(1), eventsWaiting: after.waiting, kinds: after.kinds, audioNodesOnReturn: made - before.made });
      note('after return', await alive());
    }
    // The real thing, as far as headless Chrome does it.
    const other = await context.newPage();
    await other.goto('about:blank');
    await other.bringToFront();
    await wait(4000);
    const hidden = await page.evaluate(() => document.visibilityState);
    await page.bringToFront();
    await other.close();
    note('real tab change', { hidden, ...(await alive()) });

    for (const [w, h] of [[800, 600], [390, 844], [960, 540], [320, 240], [480, 270]]) { await page.setViewportSize({ width: w, height: h }); await wait(250); }
    for (let i = 0; i < 60; i++) await page.setViewportSize({ width: 400 + (i % 7) * 20, height: 240 + (i % 5) * 15 });
    await page.setViewportSize({ width: 480, height: 270 });
    await wait(500);
    note('after 65 resizes', await alive());
    const resized = await measure(tab);
    note('left by resizing', { textures: resized.textures - base.textures, glTex: resized.gl.Texture - base.gl.Texture, fb: resized.gl.Framebuffer - base.gl.Framebuffer, rb: resized.gl.Renderbuffer - base.gl.Renderbuffer, vram: resized.vram - base.vram });

    for (let i = 0; i < 20; i++) { await page.evaluate(() => { document.getElementById('pause').hidden = false; }); await wait(40); await page.$eval('#resume', (b) => b.click()); await wait(40); await page.evaluate(() => document.exitPointerLock()); }
    await page.evaluate(() => { document.getElementById('pause').hidden = true; });
    note('after 20 pauses', { ...(await alive()), listeners: (await measure(tab)).listeners - base.listeners });

    }
    if (has('late') || has('upset')) {
    // Leaving in every state, including while the island is still being built.
    const start = await measure(tab);
    for (let i = 0; i < 10; i++) {
      if (i) {
        await press(page, '#practice');
        await press(page, 'button[data-role=killer]');
        if (i % 2) { await playing(page); await run(page, 600); } else await wait(i * 20);
      }
      await page.evaluate(() => (document.getElementById('pause').hidden = false));
      await page.$eval('#quit', (b) => b.click());
      await page.waitForFunction(() => !document.getElementById('menu').hidden);
      await wait(150);
    }
    await press(page, '#practice');
    await press(page, 'button[data-role=survivor]');
    await playing(page);
    await run(page, 1500);
    const left = await measure(tab);
    note('after leaving 10 matches', { ...(await alive()), heap: left.heap - start.heap, geometries: left.geometries - start.geometries, textures: left.textures - start.textures, glTex: left.gl.Texture - start.gl.Texture, listeners: left.listeners - start.listeners, wasm: left.wasm - start.wasm });

    // The graphics card resets.
    for (let i = 1; i <= 3; i++) {
      await page.evaluate(() => { const e = window.game().view.renderer.getContext().getExtension('WEBGL_lose_context'); e.loseContext(); window.lose = e; });
      await wait(1200);
      await page.evaluate(() => window.lose.restoreContext());
      await wait(5000);
      note(`graphics lost ${i}`, await alive());
      if (opt('out')) await page.screenshot({ path: `${opt('out').replace(/\.json$/, '')}-lost${i}.png` });
    }
    await page.evaluate(() => { window.game().session.game.world.phase = 'over'; });
    await page.waitForFunction(() => !document.getElementById('end').hidden);
    await press(page, '#again');
    await playing(page);
    await run(page, 1500);
    note('next round after losses', await alive());

    // Offline after one visit. A second page load, so the worker is in charge.
    await page.waitForFunction(() => navigator.serviceWorker.controller || navigator.serviceWorker.ready, null, { timeout: 120000 });
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => 0));
    await wait(1500);
    const failed = [];
    page.on('requestfailed', (r) => failed.push(r.url().replace(url, '')));
    await context.setOffline(true);
    for (let i = 1; i <= 3; i++) {
      await page.reload();
      await page.waitForFunction(() => window.game, null, { timeout: 120000 });
      await wait(2500);
      await press(page, '#practice');
      await press(page, 'button[data-role=survivor]');
      await playing(page);
      await run(page, 1500);
      note(`offline reload ${i}`, { ...(await alive()), failed: failed.splice(0) });
    }
    await context.setOffline(false);
    }
  } catch (e) { problems.push(`upset stopped: ${e.message.slice(0, 300)}`); say('STOPPED', e.message.slice(0, 600)); }
  await page.close();
}
if (opt('out')) writeFileSync(opt('out'), JSON.stringify({ at: new Date().toString(), log, problems: [...new Set(problems)], thrown }, null, 1));
say('problems', JSON.stringify([...new Set(problems)].slice(0, 20)));
await context.close();
rmSync(profile, { recursive: true, force: true });
if (temp) rmSync(temp, { recursive: true, force: true });
process.exit(0);
