// Sends how the game runs on this device (graphics card, browser, frame times, errors, what was happening) to /log.
// No names, nothing typed. deploy/worker.js keeps the last few thousand reports; `npm run logs` shows them.
(() => {
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const start = performance.now();
  const lines = [];
  const at = () => Math.round((performance.now() - start) / 100) / 10;
  const log = (kind, more) => { if (lines.length < 400) lines.push({ t: at(), kind, ...more }); };
  const safe = (f, other) => { try { return f() ?? other; } catch { return other; } };
  let url = 0;
  const send = (last) => {
    if (!lines.length) return;
    device.card ??= card();
    const body = JSON.stringify({ id, n: url++, lines: lines.splice(0) });
    if (last && navigator.sendBeacon) navigator.sendBeacon('/log', body);
    else fetch('/log', { method: 'POST', body, keepalive: body.length < 60000 }).catch(() => {});
  };
  // The game's own canvas once it draws. One of our own costs the page over half a second, so only when the game did not come up.
  const card = () => safe(() => {
    const gl = window.game ? document.querySelector('#view').getContext('webgl2') : document.createElement('canvas').getContext('webgl2');
    const e = gl.getExtension('WEBGL_debug_renderer_info');
    const name = gl.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
    if (!window.game) gl.getExtension('WEBGL_lose_context')?.loseContext();
    return name;
  }, 'no webgl2');
  log('device', { browser: navigator.userAgent, cores: navigator.hardwareConcurrency, memory: navigator.deviceMemory, screen: [screen.width, screen.height, devicePixelRatio], window: [innerWidth, innerHeight], touch: navigator.maxTouchPoints });
  const [device] = lines;
  addEventListener('error', (e) => log('error', { text: String(e.message).slice(0, 300), where: `${String(e.filename).split('/').pop()}:${e.lineno}:${e.colno}`, stack: String(e.error?.stack ?? '').slice(0, 900) }));
  addEventListener('unhandledrejection', (e) => log('error', { text: `promise: ${String(e.reason?.message ?? e.reason).slice(0, 300)}`, stack: String(e.reason?.stack ?? '').slice(0, 900) }));
  for (const kind of ['error', 'warn']) {
    const was = console[kind];
    console[kind] = (...a) => { log(`console-${kind}`, { text: a.map(String).join(' ').slice(0, 400) }); was.apply(console, a); };
  }
  addEventListener('webglcontextlost', () => log('graphics-lost'), true);
  addEventListener('webglcontextrestored', () => log('graphics-back'), true);
  addEventListener('pointerlockerror', () => log('mouse-lock-refused'), true);
  document.addEventListener('visibilitychange', () => { log('tab', { hidden: document.hidden }); if (document.hidden) send(true); });
  addEventListener('pagehide', () => send(true));
  const world = () => { const s = window.game?.().session; return s && (s.game?.world ?? s.world); };
  let phase = '';
  const watch = () => {
    const now = safe(() => world()?.phase, 'menu');
    if (now === phase) return;
    phase = now;
    log('phase', { phase, map: safe(() => world().map), players: safe(() => world().players.length) });
  };
  let frames = [];
  let before = 0;
  const frame = (now) => {
    if (before && !document.hidden) frames.push(now - before);
    before = document.hidden ? 0 : now;
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  setInterval(() => {
    watch();
    if (frames.length < 5) return;
    const f = frames.splice(0).sort((a, b) => a - b);
    const total = f.reduce((a, b) => a + b, 0);
    log('speed', {
      phase, fps: Math.round((f.length * 1000) / total), mid: +f[f.length >> 1].toFixed(1), p99: +f[Math.floor(f.length * 0.99)].toFixed(1), worst: Math.round(f[f.length - 1]), slow: f.filter((v) => v > 50).length,
      draw: safe(() => { const s = window.game().view.stats ?? {}; return { calls: s.calls, triangles: s.triangles, sharp: s.sharp }; }), heap: safe(() => Math.round(performance.memory.usedJSHeapSize / 1e6)),
    });
  }, 5000);
  setInterval(() => send(false), 20000);
  setTimeout(() => { log('loaded', { build: document.querySelector('script[src*="/assets/index-"]')?.src.split('index-')[1], load: safe(() => Math.round(performance.getEntriesByType('navigation')[0].loadEventEnd)), files: performance.getEntriesByType('resource').length, bytes: performance.getEntriesByType('resource').reduce((a, r) => a + (r.transferSize || 0), 0) }); send(false); }, 4000);
})();
