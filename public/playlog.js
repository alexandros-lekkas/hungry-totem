// Sends how the game runs on this device (graphics card, browser, stops, errors) and what happened in a match (src/diary.ts) to /log.
// No names, nothing typed, no room code, no voices, nothing that would know you again. deploy/worker.js keeps it for about three months; `npm run logs` shows it.
// The game does not need it: refused once, or without an answer three times, it is quiet until the page opens again.
(() => {
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const lines = [];
  let quiet = false, lost = 0, texts = 0;
  // Our own test browsers, which are kept apart.
  const test = navigator.webdriver === true || /[?&]test\b/.test(location.search) || undefined;
  /** `at`: milliseconds since the page was opened. */
  const log = (kind, more, at = performance.now()) => { if (!quiet && lines.length < 400 && !(more?.text && ++texts > 100)) lines.push({ t: Math.round(at / 100) / 10, kind, ...more }); };
  const safe = (f, other) => { try { return f() ?? other; } catch { return other; } };
  /** What the game itself has to say (src/note.ts). */
  const noted = (window.noted ??= []);
  const gather = () => { for (const [kind, more, at] of noted.splice(0)) log(kind, more, at); };
  let url = 0;
  const send = (last) => {
    gather();
    if (quiet || !lines.length) return;
    device.card ??= card();
    const n = url++;
    let body = JSON.stringify({ id, n, test, lines });
    // More than the store takes at once is only ever a heap of errors.
    if (body.length > 40000) body = JSON.stringify({ id, n, test, lines: lines.filter((l) => !l.text).slice(0, 150) });
    lines.length = 0;
    if (last && navigator.sendBeacon) navigator.sendBeacon('/log', body);
    else fetch('/log', { method: 'POST', body, keepalive: true, signal: safe(() => AbortSignal.timeout(18000)) }).then((r) => { if (r.status > 499) throw r; lost = 0; quiet ||= !r.ok; }).catch((r) => { quiet ||= ++lost > 2; log('unsent', { status: r?.status }); });
  };
  // The game's own canvas once it draws. One of our own costs the page over half a second, so only when the game did not come up.
  const card = () => safe(() => {
    const known = document.querySelector('#view')?.dataset.card;
    if (known) return known;
    const gl = window.game ? document.querySelector('#view').getContext('webgl2') : document.createElement('canvas').getContext('webgl2');
    const e = gl.getExtension('WEBGL_debug_renderer_info');
    const name = gl.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
    if (!window.game) gl.getExtension('WEBGL_lose_context')?.loseContext();
    return name;
  }, 'no webgl2');
  log('device', { browser: navigator.userAgent, cores: navigator.hardwareConcurrency, memory: navigator.deviceMemory, screen: [screen.width, screen.height, devicePixelRatio], window: [innerWidth, innerHeight], touch: navigator.maxTouchPoints });
  const [device] = lines;
  // Raw window and actual drawing area, at a turn (0) and after it settles (1).
  // Never poll during play. Coalesce the stream of changes from Safari's bars.
  if (navigator.maxTouchPoints) {
    let probe, timer, last = '', left = 32;
    const measure = (after) => safe(() => {
      if (!left || !document.body || document.hidden) return;
      if (!probe) {
        probe = document.createElement('i');
        probe.style.cssText = 'position:absolute;visibility:hidden;pointer-events:none;top:0;left:0;width:0;height:0;height:100dvh;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
        document.body.append(probe);
      }
      const css = getComputedStyle(probe), v = window.visualViewport, c = document.querySelector('#view');
      const data = {
        after, screen: [screen.width, screen.height], inner: [innerWidth, innerHeight],
        visual: v ? [v.width, v.height, v.offsetLeft, v.offsetTop, v.scale] : [],
        dvh: probe.offsetHeight, safe: [css.paddingTop, css.paddingRight, css.paddingBottom, css.paddingLeft].map(parseFloat),
        app: +(navigator.standalone || matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches),
        turn: window.orientation ?? screen.orientation?.angle ?? 0,
        box: [document.documentElement.clientHeight, document.body.offsetHeight, c?.clientHeight ?? 0, c?.height ?? 0],
      };
      const key = JSON.stringify(data);
      if (key !== last) { last = key; left--; log('viewport', data); }
    });
    const check = () => {
      if (!left || document.hidden) return;
      if (!timer) measure(0);
      clearTimeout(timer);
      timer = setTimeout(() => { timer = 0; measure(1); }, 1200);
    };
    for (const event of ['pageshow', 'orientationchange', 'resize']) addEventListener(event, check, true);
    document.addEventListener('visibilitychange', check);
    window.visualViewport?.addEventListener('resize', check);
    if (document.body) check();
    else document.addEventListener('DOMContentLoaded', check, { once: true });
  }
  // Been here before? Three small numbers in this browser, which it counts itself. Nothing in them says who it is.
  const kept = safe(() => JSON.parse(localStorage.getItem('visits') ?? '{}'), {});
  const today = Math.floor(Date.now() / 864e5);
  log('back', { last: kept.last, visits: +kept.visits || 0, matches: +kept.matches || 0, days: kept.day ? Math.max(0, today - kept.day) : undefined });
  // `last`: which picture stood there when the page was left, in the words of src/where.ts.
  const keep = (more) => safe(() => localStorage.setItem('visits', JSON.stringify(Object.assign(kept, more))));
  keep({ visits: (+kept.visits || 0) + 1, day: today });

  addEventListener('error', (e) => log('error', { text: String(e.message).slice(0, 300), where: `${String(e.filename).split('/').pop().split('#')[0]}:${e.lineno}:${e.colno}`, stack: String(e.error?.stack ?? '').slice(0, 900) }));
  addEventListener('unhandledrejection', (e) => log('error', { text: `promise: ${String(e.reason?.message ?? e.reason).slice(0, 300)}`, stack: String(e.reason?.stack ?? '').slice(0, 900) }));
  for (const kind of ['error', 'warn']) {
    const was = console[kind];
    console[kind] = (...a) => { log(`console-${kind}`, { text: a.map(String).join(' ').slice(0, 400) }); was.apply(console, a); };
  }
  addEventListener('webglcontextlost', () => log('graphics-lost'), true);
  addEventListener('webglcontextrestored', () => log('graphics-back'), true);
  addEventListener('pointerlockerror', () => log('mouse-lock-refused'), true);
  /** Which picture stands there (src/where.ts), whenever it is another one. The last one is where somebody gave up. */
  let there = '';
  const place = () => {
    const { what, people } = safe(() => game().where, { what: 'opening' });
    if (there === (there = `${what} ${people}`)) return;
    log('screen', { what, people });
    keep({ last: what });
  };
  // Which button of the menus, by its own name in the page.
  addEventListener('click', (e) => {
    const b = e.target?.closest?.('button');
    const what = b && (b.dataset.role ? `alone as ${b.dataset.role}` : b.id);
    if (what) log('press', { what });
  }, true);
  // Which setting, never what it was set to.
  addEventListener('change', (e) => { if (/^set-/.test(e.target?.id)) log('press', { what: e.target.id }); }, true);
  document.addEventListener('visibilitychange', () => {
    place();
    before = 0; // Hidden tabs draw nothing: the time away is not a stop.
    log('tab', { hidden: document.hidden });
    if (document.hidden) send(true);
  });
  addEventListener('pagehide', () => { place(); safe(() => noted.leaving?.()); send(true); });

  const game = () => window.game?.();
  const world = () => { const s = game()?.session; return s && (s.game?.world ?? s.world); };
  /** What the game is doing: opening, menu, loading, first (the first seconds in a match), match, results. */
  let doing = 'opening', since = 0;
  const look = (now) => {
    const next = safe(() => game().doing, 'opening');
    const real = next === 'match' && (doing === 'loading' || (doing === 'first' && now - since < 8000)) ? 'first' : next;
    if (real === doing) return;
    doing = real;
    since = now;
  };
  let phase = '';
  const watch = () => {
    const now = safe(() => world()?.phase, 'menu');
    if (now === phase) return;
    phase = now;
    if (phase === 'over' && !safe(() => world().lesson)) keep({ matches: (+kept.matches || 0) + 1 });
    log('phase', { phase, map: safe(() => world().map), players: safe(() => world().players.length) });
  };
  let frames = [], before = 0, calm = 0, smooth = false;
  /** Stops of a quarter of a second and more. After so many only their number and length. */
  let stops = 0, stood = 0;
  const frame = (now) => {
    requestAnimationFrame(frame);
    if (document.hidden) return void (before = 0);
    const gap = before ? now - before : 0;
    before = now;
    if (!gap) return;
    frames.push(gap);
    if (gap > 250) {
      look(now);
      stops++;
      stood += gap;
      if (stops <= 60) log('stop', { ms: Math.round(gap), doing }, now);
    }
    // Smooth for the first time: two seconds without a stop anybody sees.
    calm = gap > 50 || !window.game ? 0 : calm + gap;
    if (!smooth && calm > 2000) { smooth = true; log('step', { what: 'smooth', ms: Math.round(now - 2000) }, now); }
  };
  requestAnimationFrame(frame);
  /** Friends whose voice was heard at all. Only how many. */
  const voices = new Set();
  const listen = () => safe(() => { for (const [who, f] of game()?.voice.friends ?? []) if (f.heard && f.mouth.talking) voices.add(who); });
  let said = '';
  const tellVoice = () => {
    const v = safe(() => { const { voice } = game(); return { on: voice.on, mic: !!voice.insides.mic, muted: voice.muted, problem: voice.problem, friends: voice.friends.size, heard: voices.size }; });
    const text = JSON.stringify(v);
    if (!v || text === said) return;
    said = text;
    log('voice', v);
  };
  let turn = 0;
  setInterval(() => { look(performance.now()); listen(); place(); }, 1000);
  setInterval(() => {
    watch();
    gather();
    tellVoice();
    if (++turn % 2 || frames.length < 5) return;
    const f = frames.splice(0).sort((a, b) => a - b);
    const total = f.reduce((a, b) => a + b, 0);
    const s = safe(() => game().view.stats, {});
    log('speed', {
      phase, doing, fps: Math.round((f.length * 1000) / total), mid: +f[f.length >> 1].toFixed(1), p99: +f[Math.floor(f.length * 0.99)].toFixed(1), worst: Math.round(f[f.length - 1]), slow: f.filter((v) => v > 50).length,
      draw: { calls: s.calls, triangles: s.triangles, sharp: s.sharp }, level: s.quality?.level, step: s.quality?.step, heap: safe(() => Math.round(performance.memory.usedJSHeapSize / 1e6)),
      stops, stood: Math.round(stood), sound: safe(() => game().ears),
    });
    const net = safe(() => { const { stats, trip, delay } = game().session; return stats && { trip: Math.round(trip), delay: Math.round(delay), far: stats.far, snaps: stats.snaps, broken: stats.broken }; });
    if (net) log('net', net);
  }, 5000);
  setInterval(() => send(false), 20000);
  setTimeout(() => {
    const files = performance.getEntriesByType('resource');
    log('loaded', {
      build: document.querySelector('script[src*="/assets/index-"]')?.src.split('index-')[1], load: safe(() => Math.round(performance.getEntriesByType('navigation')[0].loadEventEnd)), files: files.length, bytes: files.reduce((a, r) => a + (r.transferSize || 0), 0),
      down: Math.round(Math.max(0, ...files.map((r) => r.responseEnd || 0))), paint: safe(() => Math.round(performance.getEntriesByName('first-contentful-paint')[0].startTime)),
    });
    send(false);
  }, 4000);
})();
