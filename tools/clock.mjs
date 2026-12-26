/**
 * A page clock of our own, so a film is smooth however busy the machine is. Runs in the page before the game's own code.
 * `film.start()` stops the real time, `film.frame(n)` goes on n steps of 1/60 s and draws only the last. film.mjs has a copy.
 */
export const ownClock = () => {
  const real = { now: performance.now.bind(performance), date: Date.now.bind(Date), raf: requestAnimationFrame.bind(window), to: setTimeout.bind(window), clear: clearTimeout.bind(window), Worker };
  const f = (window.film = { on: false, t: 0, real, draws: [], timers: [], tickers: [], ids: 1e9, skip: false });
  // The same leaves, sparks and blinks every time.
  let s = 12345;
  Math.random = () => { s = (s + 0x6d2b79f5) | 0; let r = Math.imul(s ^ (s >>> 15), 1 | s); r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r; return ((r ^ (r >>> 14)) >>> 0) / 4294967296; };
  const zero = real.date() - real.now();
  performance.now = () => (f.on ? f.t : real.now());
  Date.now = () => Math.round(zero + performance.now());
  window.requestAnimationFrame = (fn) => (f.on ? f.draws.push(fn) : real.raf((now) => (f.on ? f.draws.push(fn) : fn(now))));
  window.setTimeout = (fn, ms = 0, ...more) => {
    if (!f.on) return real.to(fn, ms, ...more);
    f.timers.push({ id: ++f.ids, at: f.t + Math.max(0, ms), run: () => fn(...more) });
    return f.ids;
  };
  window.clearTimeout = (id) => { real.clear(id); f.timers = f.timers.filter((x) => x.id !== id); };
  // The ticker of three-speedrun keeps time in a small worker. That one waits for us; the ones that do real work do not.
  window.Worker = class extends real.Worker {
    constructor(url, options) { super(url, options); this.ticks = String(url).includes('ticker.worker'); }
    set onmessage(fn) {
      if (!this.ticks) { super.onmessage = fn; return; }
      f.tickers.push(fn);
      super.onmessage = (e) => { if (!f.on) fn(e); };
    }
    get onmessage() { return super.onmessage; }
  };
  f.start = () => { f.t = real.now(); f.on = true; };
  f.step = (ms) => {
    f.t += ms;
    const due = f.timers.filter((x) => x.at <= f.t).sort((a, b) => a.at - b.at);
    f.timers = f.timers.filter((x) => x.at > f.t);
    due.forEach((x) => x.run());
    f.tickers.forEach((fn) => fn({ data: 0 }));
    const draws = f.draws;
    f.draws = [];
    draws.forEach((fn) => fn(f.t));
  };
  /** Menus and the HUD move with CSS, which has a clock of its own. */
  f.css = (ms) => {
    for (const a of document.getAnimations()) {
      if (a.playState === 'finished' || a.playState === 'idle') continue;
      if (a.at === undefined) { a.at = Number(a.currentTime ?? 0); a.pause(); }
      a.at += ms * (a.playbackRate || 1);
      const end = a.effect?.getComputedTiming().endTime ?? Infinity;
      if (a.at >= end) a.finish(); else a.currentTime = a.at;
    }
  };
  /** One frame of film. */
  f.frame = (steps = 3, draw = true) => {
    for (let i = 1; i <= steps; i++) {
      f.skip = i < steps || !draw;
      f.step(1000 / 60);
    }
    f.css((steps * 1000) / 60);
  };
};
