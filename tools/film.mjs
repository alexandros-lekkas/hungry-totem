/**
 * Films the real game as smooth GIFs, however busy the machine is.
 *   node tools/film.mjs [clip,clip,...] [--out dir] [--ref commit] [--dist dir] [--map 7] [--wide 560] [--list]
 * The page gets a clock of our own: every saved frame moves the game exactly 1/20 or 1/15 s on, in steps of 1/60 s, and only the
 * last of them is drawn. Bodies are moved with the same inputs a player or bot sends, so what you see is what the rules do.
 * --ref films a commit (a snapshot from refs/climb), otherwise the working tree is built.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { helpers } from './helpers.mjs';
import { serve } from './serve.mjs';

const args = process.argv.slice(2);
const opt = (name, other) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : other);
const LOCK = '/tmp/hungry-totem-gpu';

/** Runs before the game's own code. Until `on` is set, time is the real one. */
const ownClock = () => {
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

/** In the page, once a match is running: people do what we say, and nothing is drawn unless it is filmed. */
const crew = () => {
  const g = window.game();
  const { view, session, controls, idleInput } = g;
  const sim = session.game;
  const c = (window.crew = { cast: {}, clock: 0, begun: 0 });
  view.keepUp = () => {};
  view.sharp = 1;
  view.resize();
  const { renderer, scene, post } = view;
  const [render, draw] = [renderer.render.bind(renderer), post?.draw.bind(post)];
  renderer.render = (...a) => (window.film.skip ? scene.updateMatrixWorld() : render(...a));
  if (post) post.draw = (...a) => { if (!window.film.skip) draw(...a); };
  const act = (p) => {
    const input = idleInput(p.aim);
    const say = c.cast[p.id];
    if (say) Object.assign(input, say(p, sim.world.time - c.begun));
    return input;
  };
  session.bots.think = act;
  controls.read = () => {
    const input = { ...act(sim.world.players[0]), first: controls.first };
    controls.yaw = input.yaw;
    controls.pitch = input.pitch;
    return input;
  };
  /** Input for walking some way, looking the same way unless told. */
  c.go = (way, more = {}) => ({ mx: Math.sin(way), mz: Math.cos(way), yaw: way, pitch: 0.05, ...more });
  c.to = (p, q) => Math.atan2(q.x - p.x, q.z - p.z);
  c.gap = (p, q) => Math.hypot(q.x - p.x, q.z - p.z);
  c.once = () => { const did = new Set(); return (name, when) => when && !did.has(name) && !!did.add(name); };
  /** Clear of trunks between two points. */
  c.clear = (x, z, x2, z2, room = 0.9) => {
    const l = Math.hypot(x2 - x, z2 - z) || 1, ux = (x2 - x) / l, uz = (z2 - z) / l;
    return g.decor.every((d) => { const k = Math.min(l, Math.max(0, (d.x - x) * ux + (d.z - z) * uz)); return Math.hypot(d.x - x - ux * k, d.z - z - uz * k) > room; });
  };
  /** A straight way through the trees that a body really can run. Tries it with the game's own movement first. */
  c.lane = (long, { near, lush = true, who = 0, room = 1.1, sprint = true, back = 0, flat = 0.22, skip = 0 } = {}) => {
    const p = sim.world.players[who];
    const found = [];
    const green = g.decor.filter((d) => ['jungle', 'tree', 'palm', 'fern', 'bush'].includes(d.kind));
    for (let i = 0; i < 2600; i++) {
      const [r, a, way] = [Math.sqrt(((i * 0.618034) % 1)) * (near ? 26 : 75), i * 2.39996, (i * 1.7) % 6.2832];
      const x = (near?.x ?? 0) + Math.sin(a) * r, z = (near?.z ?? 0) + Math.cos(a) * r;
      const [ux, uz] = [Math.sin(way), Math.cos(way)];
      let ok = true, last = g.land(x - ux * back, z - uz * back);
      for (let s = 1 - back; ok && s <= long + 2; s++) { const h = g.land(x + ux * s, z + uz * s); ok = h > 0.6 && Math.abs(h - last) < flat; last = h; }
      if (!ok || !c.clear(x - ux * back, z - uz * back, x + ux * long, z + uz * long, room)) continue;
      const score = green.filter((d) => { const k = (d.x - x) * ux + (d.z - z) * uz; return k > 0 && k < long + 8 && Math.abs((d.x - x) * uz - (d.z - z) * ux) < 6; }).length;
      found.push({ x, z, way, score: lush ? score : -score });
    }
    found.sort((a, b) => b.score - a.score);
    const good = [];
    for (const l of found.slice(0, 60)) {
      const kept = structuredClone(p);
      Object.assign(p, { x: l.x - Math.sin(l.way) * back, z: l.z - Math.cos(l.way) * back, vx: 0, vy: 0, vz: 0, yaw: l.way, aim: l.way, grounded: true, pose: 0, limp: 0, stun: 0, hiding: -1, status: 'up', stamina: 100 });
      p.y = Math.max(0, g.land(p.x, p.z));
      const from = { x: p.x, z: p.z };
      let hung = 0;
      for (let n = 0; n < (long + back) * 20 && c.gap(from, p) < long + back; n++) { sim.drive(p, { ...idleInput(l.way), ...c.go(l.way), sprint }); if (n > 30 && p.speed < 2.5) hung++; }
      const ran = c.gap(from, p), off = Math.abs(Math.atan2(Math.sin(c.to(from, p) - l.way), Math.cos(c.to(from, p) - l.way)));
      Object.assign(p, kept);
      if (ran >= (long + back) * 0.96 && off < 0.05 && hung < 5) good.push(l);
      if (good.length > skip) break;
    }
    sim.events.length = 0;
    const lane = good[skip] ?? good.at(-1);
    if (!lane) throw new Error(`no lane of ${long} m (${found.length} looked right)`);
    lane.at = (s, side = 0) => ({ x: lane.x + Math.sin(lane.way) * s + Math.cos(lane.way) * side, z: lane.z + Math.cos(lane.way) * s - Math.sin(lane.way) * side });
    return lane;
  };
  /** How far somebody really gets, running from one point to another. */
  c.runs = (p, a, b) => {
    const kept = structuredClone(p), way = c.to(a, b), far = c.gap(a, b);
    Object.assign(p, { x: a.x, z: a.z, y: Math.max(0, g.land(a.x, a.z)), vx: 0, vy: 0, vz: 0, yaw: way, aim: way, grounded: true, pose: 0, limp: 0, stun: 0, hiding: -1, status: 'up', stamina: 100 });
    for (let n = 0; n < far * 20 && c.gap(p, b) > 0.6; n++) sim.drive(p, { ...idleInput(way), ...c.go(way), sprint: true });
    const left = c.gap(p, b);
    Object.assign(p, kept);
    sim.events.length = 0;
    return left < 0.8;
  };
  /** Everybody not in the scene goes to the far side. */
  c.only = (...keep) => { const list = sim.world.players.filter((p) => !keep.includes(p)); const o = keep[0]; const away = g.places.slice().sort((a, b) => c.gap(b, o) - c.gap(a, o))[0]; list.forEach((p, i) => t.put(p, away.x + i * 1.5, away.z + 3)); };
  /** A free camera. Angles are tried from `angle` outwards until nothing stands in the way. */
  c.shoot = (at, { away = 5, angle = 0, up = 1.6, high = 0.9, fov = 45 } = {}) => {
    let best = angle;
    for (const turn of [0, 0.25, -0.25, 0.5, -0.5, 0.75, -0.75, 1, -1, 1.3, -1.3, 1.7, -1.7, 2.2, -2.2, 3.1]) {
      const a = angle + turn;
      if (c.clear(at.x, at.z, at.x + Math.sin(a) * (away + 0.6), at.z + Math.cos(a) * (away + 0.6), 1.5) && g.land(at.x + Math.sin(a) * away, at.z + Math.cos(a) * away) - g.land(at.x, at.z) < up * 0.7) { best = a; break; }
    }
    t.look(at.x, at.z, { away, angle: best, up, at: high, fov });
    return best;
  };
  /** On the pier, by how far out: who will be aboard and who will not; the last ones are dead. The boat leaves in a moment. */
  window.ends = (on, off, dead) => {
    const boat = g.boat, dock = t.place('dock'), yaw = g.view.boat.rotation.y, u = { x: Math.sin(yaw), z: Math.cos(yaw) }, n = { x: u.z, z: -u.x };
    // The boat lies 20 m out, 3.6 m beside the middle.
    const at = (out, side) => ({ x: boat.x + u.x * (out - 20) + n.x * (side - 3.6), z: boat.z + u.z * (out - 20) + n.z * (side - 3.6) });
    const w = t.world();
    [...on, ...off].forEach(([p, out], i) => { const q = at(out, (i % 3 - 1) * 0.8); t.put(p, q.x, q.z, yaw, { y: 1.3 }); if (off.some(([o]) => o === p) || out < 19) c.cast[p.id] = () => c.go(yaw, off.some(([o]) => o === p) ? (p.role === 'killer' ? { mx: u.x * 0.6, mz: u.z * 0.6 } : { mx: 0, mz: 0 }) : { mx: u.x * 0.3, mz: u.z * 0.3 }); });
    dead.forEach((p) => { p.status = 'ghost'; });
    t.sim().parts.forEach((i) => { i.holder = -2; });
    w.engine = 1; w.sailing = 2.2;
  };
  c.mates = sim.world.players.filter((p) => p.id && p.role !== 'killer');
  sim.world.killerWait = 0;
  // While the match loaded, bots may have picked something up. The totem in someone's arms bites the killer.
  for (const p of sim.world.players) Object.assign(p, { carry: -1, grip: -1, heldBy: -1 });
  for (const i of sim.world.items) if (i.holder >= 0) { i.holder = -1; sim.physics.placeItem(i.id, i.x, i.y, i.z); }
};

const killerView = (look) => ({
  role: 'killer', look, sec: 5.5, files: ['killers', 'outfits', 'arms', 'viewarms', 'motion', 'firstperson', `${look}.bin`],
  setup: () => {
    const [me] = t.world().players, [a, b] = crew.mates;
    const l = crew.lane(30, { who: 0, room: 1.6 });
    crew.only(me, a, b);
    t.put(me, l.x, l.z, l.way);
    const [p, q] = [l.at(4.6, -0.3), l.at(8, 0.9)];
    t.put(a, p.x, p.z, l.way); t.put(b, q.x, q.z, l.way);
    // They run a little slower than they could, so this one ends well for the killer.
    crew.cast[a.id] = (m, s) => ({ ...crew.go(l.way + Math.sin(s * 3) * 0.16, { sprint: s < 1.6 }) });
    crew.cast[b.id] = (m, s) => ({ ...crew.go(l.way + Math.sin(s * 2.4 + 1) * 0.2, { sprint: s < 1.9 }) });
    crew.cast[0] = (m, s) => {
      const prey = a.hp === 3 && a.limp <= 0 ? a : b;
      const want = crew.to(m, prey), turn = Math.atan2(Math.sin(want - m.aim), Math.cos(want - m.aim));
      const yaw = m.aim + Math.max(-0.05, Math.min(0.05, turn * 0.12));
      return crew.go(yaw, { sprint: true, act: crew.gap(m, prey) < 2.9 && prey.limp <= 0, pitch: 0.08 });
    };
  },
});

/** The musket: who holds it, who runs into it, from where it is seen. */
const gun = (view, hit, look = 'fisherman') => ({ role: 'survivor', look, sec: hit === 'friend' && view !== 'free' ? 5.6 : 6.6, free: view === 'free', files: ['musket', 'motion', 'firstperson'], setup: `(${(view, hit) => {
  const w = t.world(), sim = t.sim(), [me] = w.players, k = sim.killer, [a] = crew.mates;
  const l = crew.lane(26, { room: 2.2, lush: false, back: 6 });
  crew.only(...(hit === 'friend' ? [me, k, a] : [me, k]));
  t.put(me, l.x, l.z, l.way);
  const g = w.items.find((i) => i.kind === 'musket');
  sim.physics.takeItem(g.id); g.holder = 0; g.loaded = true; me.carry = g.id;
  const p = l.at(hit === 'friend' ? 13 : 15, 0.4), q = l.at(3.8, -5.5);
  t.put(k, p.x, p.z, l.way + 3.14);
  if (hit === 'friend') t.put(a, q.x, q.z, l.way + 1.5);
  window.game().controls.first = view !== 'third';
  if (view === 'free') { const m = l.at(4.5); crew.shoot(m, { away: 8.5, angle: l.way + 1.35, up: 2, high: 1, fov: 42 }); }
  const once = crew.once();
  let shot = 0;
  // How far beside the line the friend will be when the fuse is through.
  const lead = 0.42;
  const soon = (o, way, s = lead) => (a.x + a.vx * s - o.x) * Math.cos(way) - (a.z + a.vz * s - o.z) * Math.sin(way);
  const side = Math.sign(soon(me, l.way)) || 1;
  crew.cast[k.id] = (o, s) => (s < 0.5 ? {} : crew.go(crew.to(o, me), { sprint: hit !== 'friend', act: crew.gap(o, me) < 2.4 }));
  crew.cast[a.id] = (o, s) => { const over = l.at(4, 7); const stop = view === 'free' && soon(me, crew.to(me, k), 0.05) * side < 0.12; return s > 1.15 && s < 2.9 && o.limp <= 0 && !stop ? crew.go(crew.to(o, over), { sprint: true }) : {}; };
  crew.cast[0] = (o, s) => {
    const way = crew.to(o, k), far = crew.gap(o, k);
    const act = hit === 'friend' ? once('bang', s > 1.2 && soon(o, way, view === 'free' ? 0.15 : 0.42) * side <= 0.1) : once('bang', far < 9.4);
    if (act) shot = s;
    // After the shot a moment to look, then away.
    const flee = false;
    const want = flee ? l.way + 2.6 : way + (view === 'third' ? Math.asin(Math.min(1, 1 / Math.max(far, 1))) : 0);
    const yaw = o.aim + Math.atan2(Math.sin(want - o.aim), Math.cos(want - o.aim)) * 0.16;
    return { yaw, pitch: hit === 'friend' && view === 'third' ? 0.16 : 0.06, act, ...(flee ? { mx: Math.sin(yaw), mz: Math.cos(yaw), sprint: true } : {}) };
  };
}})('${view}', '${hit}')`.replace(/^/, '() => ') });

/** role, killer's look, seconds, what to set up (in the page), which files change it. */
const ram = (view) => ({ role: 'survivor', look: 'fisherman', sec: 6, free: view === 'free', files: ['musket', 'motion', 'firstperson'], setup: `(${(view) => {
  const w = t.world(), sim = t.sim(), [me] = w.players;
  const l = crew.lane(12, { room: 2.2, lush: false });
  crew.only(me);
  t.put(me, l.x, l.z, l.way);
  const g = w.items.find((i) => i.kind === 'musket');
  sim.physics.takeItem(g.id); g.holder = 0; g.loaded = false; me.carry = g.id; me.powder = 2;
  window.game().controls.first = view === 'first';
  if (view === 'free') crew.shoot(l.at(0.2), { away: 3.6, angle: l.way + 0.7, up: 1.1, high: 0.9, fov: 42 });
  const once = crew.once();
  crew.cast[0] = (o, s) => ({ yaw: l.way, pitch: 0.06, act: once('click', s > 0.3) });
}})('${view}')`.replace(/^/, '() => ') });
/** The killer finds the musket, takes it and throws it away. */
const toss = (view) => ({ role: 'killer', look: 'fisherman', sec: 5, free: view === 'free', files: ['musket', 'motion', 'firstperson'], setup: `(${(view) => {
  const w = t.world(), sim = t.sim(), k = sim.killer;
  const l = crew.lane(16, { room: 2.2, lush: false });
  crew.only(k);
  t.put(k, l.x, l.z, l.way);
  const g = w.items.find((i) => i.kind === 'musket'), p = l.at(2.6);
  sim.physics.placeItem(g.id, p.x, k.y + 0.4, p.z); g.holder = -1; g.loaded = true;
  window.game().controls.first = view === 'first';
  if (view === 'free') crew.shoot(l.at(4), { away: 7.5, angle: l.way + 1.35, up: 1.8, high: 1, fov: 42 });
  const once = crew.once();
  crew.cast[k.id] = (o, s) => ({ ...(o.carry < 0 && s > 0.4 && s < 2.6 && crew.gap(o, g) > 0.9 ? crew.go(crew.to(o, g)) : { yaw: l.way }), pitch: s < 2 ? 0.35 : -0.05, tapUse: once('take', s > 1.2 && crew.gap(o, g) < 1.3), act: once('toss', s > 3) });
}})('${view}')`.replace(/^/, '() => ') });
/** From 10 m to a keg where the island has put it: walks up, lights it, lifts it, and throws it at the killer who comes. */
const kegWay = { role: 'survivor', look: 'fisherman', sec: 10.4, files: ['powder', 'offer', 'interact'], setup: `(${() => {
  const w = t.world(), g = window.game(), [me] = w.players, k = t.sim().killer, [a, b] = crew.mates.filter((p) => p !== me);
  let l;
  for (const room of [1.2, 0.7]) for (const q of w.kegs) for (let i = 0; !l && i < 48; i++) {
    const o = w.props[q.prop], way = i * 0.1309, at = (s) => ({ x: o.x + Math.sin(way) * s, z: o.z + Math.cos(way) * s });
    let last = g.land(o.x, o.z), ok = true;
    for (let s = 1; ok && s <= 11; s++) { const p = at(-s), h = g.land(p.x, p.z); ok = h > 0.6 && Math.abs(h - last) < 0.3; last = h; }
    const [from, near, past, far] = [at(-10.5), at(-1), at(1.5), at(15)];
    if (ok && g.land(far.x, far.z) > 0.4 && crew.clear(from.x, from.z, near.x, near.z, room) && crew.clear(past.x, past.z, far.x, far.z, room)) l = { way, at, o };
  }
  if (!l) throw new Error('no way to any keg');
  const start = l.at(-10.5), him = l.at(15), off = l.at(-13);
  crew.only(me, k, a, b); t.put(me, start.x, start.z, l.way); t.put(k, him.x, him.z, l.way + 3.14); t.put(a, off.x, off.z, l.way); t.put(b, off.x + 1, off.z, l.way);
  g.controls.first = false;
  const once = crew.once(), { o } = l;
  crew.cast[k.id] = (p, s) => (s > 7.6 && p.limp <= 0 ? crew.go(crew.to(p, me)) : { yaw: l.way + 3.14 });
  // Ten metres, three metres, then right beside it.
  crew.cast[me.id] = (p, s) => (s > 1.2 && s < 5.2 && crew.gap(p, o) > (s < 3.8 ? 3 : 1.15) ? crew.go(crew.to(p, o)) : { yaw: s < 6.6 ? crew.to(p, o) : l.way, pitch: -0.05, use: s > 6.4 && s < 7.05, grab: s > 7.2 && s < 9, act: once('go', s > 9), ...(s > 9.2 ? { mx: -Math.sin(l.way), mz: -Math.cos(l.way) } : {}) });
}})()`.replace(/^/, '() => ') };
/** A powder keg goes off (sim/powder.ts, needs --query boom): thrown at the killer, dropped at your own feet, or two of them seen from afar. */
const keg = (view, scene) => ({ role: scene === 'killer' ? 'killer' : 'survivor', look: 'fisherman', sec: scene === 'far' ? 7 : 6.4, free: view === 'free', files: ['powder', 'effects', 'physics'], setup: `(${(view, scene) => {
  const w = t.world(), sim = t.sim(), [me] = w.players, k = sim.killer, [a, b] = crew.mates.filter((p) => p !== me);
  let l;
  for (const [long, room] of [[24, 2.6], [24, 2], [22, 1.6], [22, 1.3]]) try { l ??= crew.lane(long, { room, lush: false, back: 4 }); } catch { /* A narrower one, then. */ }
  const lay = (prop, q, up = 0.5) => { const o = w.props[prop], y = window.game().land(q.x, q.z) + up; Object.assign(o, { x: q.x, y, z: q.z }); const r = sim.physics.props[prop]; r.setTranslation({ x: q.x, y, z: q.z }, true); r.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true); r.setLinvel({ x: 0, y: 0, z: 0 }, true); };
  const crates = w.props.flatMap((p, i) => (p.kind === 'crate' || p.kind === 'ball' || p.kind === 'keg' ? [i] : [])), kegs = w.kegs.map((q) => q.prop);
  const thrown = scene === 'throw' || scene === 'killer', mark = l.at(thrown ? 11 : 8);
  crew.only(me, k, a, b);
  t.put(me, l.x, l.z, l.way);
  [[1.6, 1.4], [1.7, -0.3], [0.4, 1.9], [2.6, 1.7], [0.3, -2]].forEach(([s, side], i) => crates[i] !== undefined && lay(crates[i], l.at((thrown ? 11 : 8) + s, side)));
  w.items.filter((i) => i.kind === 'coconut' || i.kind === 'fish').slice(0, 4).forEach((i, n) => { const q = l.at((thrown ? 11 : 8) + 1.2 - n, n - 1.4); i.holder = -1; sim.physics.placeItem(i.id, q.x, window.game().land(q.x, q.z) + 0.3, q.z); });
  window.game().controls.first = view === 'first';
  const face = (p, q) => crew.to(p, q);
  if (thrown) {
    // The thrower lights it in the arms, waits, and throws it at the one who comes running.
    const who = scene === 'killer' ? a : me, prey = k;
    lay(kegs[0], l.at(1.1), 0.6);
    const from = l.at(scene === 'killer' ? 21 : 19.5, 0.3);
    if (scene === 'killer') { t.put(a, l.x, l.z, l.way); t.put(k, from.x, from.z, l.way + 3.14); }
    else t.put(k, from.x, from.z, l.way + 3.14);
    const aside = l.at(-2, 3); t.put(b, aside.x, aside.z, l.way);
    if (scene === 'throw') { const q = l.at(-3, -3.4); t.put(a, q.x, q.z, l.way); }
    const once = crew.once();
    crew.cast[prey.id] = (p, s) => (s > 1.5 && p.limp <= 0 ? crew.go(face(p, who), { sprint: s < 2.6 }) : { yaw: l.way + 3.14 });
    crew.cast[who.id] = (p, s) => ({ yaw: l.way, pitch: -0.12, grab: s > 0.2 && s < 2.15, use: s > 0.6 && s < 1.35, act: once('go', s > 2.15), ...(s > 2.3 && s < 3 ? { mx: -Math.sin(l.way), mz: -Math.cos(l.way) } : {}) });
  } else {
    [0, 1].forEach((n) => scene === 'far' || !n ? lay(kegs[n], l.at(8 + n * 3.4, n * 1.2)) : 0);
    const spots = [l.at(6.4, 0.5), l.at(9.4, -1.5), l.at(10, 2.2), l.at(5, -1.8)];
    [scene === 'far' ? a : me, k, scene === 'far' ? b : a].forEach((p, i) => t.put(p, spots[i].x, spots[i].z, face(spots[i], mark)));
    if (scene === 'far') t.put(me, l.x, l.z, l.way);
    const once = crew.once();
    crew.each = (s) => { if (once('spark', s > 0.5)) sim.powder.light(0, a.id); };
    // Whoever sees it at last runs, too late.
    for (const p of scene === 'far' ? [me, a, b, k] : [a, b, k]) crew.cast[p.id] = (o, s) => (s > 2.55 && o.limp <= 0 && crew.gap(o, mark) < 9 ? crew.go(face(mark, o), { sprint: true }) : { yaw: o.aim, pitch: 0.12 });
  }
  if (view === 'free') { const m = l.at(8); if (scene === 'far') t.look(m.x, m.z, { away: 38, angle: l.way + 1.4, up: 17, at: 2.5, fov: 34 }); else crew.shoot(m, { away: 11, angle: l.way + 1.4, up: 2.6, high: 2, fov: 52 }); }
}})('${view}', '${scene}')`.replace(/^/, '() => ') });
const CLIPS = {
  'keg-way': kegWay,
  'keg-thrower': keg('first', 'throw'), 'keg-beside': keg('free', 'throw'), 'keg-killer': keg('first', 'killer'),
  'keg-victim': keg('third', 'feet'), 'keg-victim-first': keg('first', 'feet'), 'keg-far': keg('free', 'far'),
  'gun-toss': toss('first'), 'gun-toss-free': toss('free'),
  'gun-load': ram('first'), 'gun-load-free': ram('free'),
  'gun-first': gun('first', 'killer'), 'gun-third': gun('third', 'killer', 'hermit'), 'gun-free': gun('free', 'killer'), 'gun-clown': gun('free', 'killer', 'clown'),
  'gun-friend': gun('first', 'friend'), 'gun-friend-third': gun('third', 'friend'), 'gun-friend-free': gun('free', 'friend'),
  // The house with the cage, through your own eyes: in, look, search, read, turn, in, take, out.
  vault: {
    role: 'survivor', sec: 26, files: ['vaults'],
    setup: () => {
      const g = window.game(), w = t.world(), l = g.locks[0], v = w.vaults[0], [me] = w.players;
      const [s, c] = [Math.sin(l.turn), Math.cos(l.turn)];
      const at = (x, z) => ({ x: l.x + x * c + z * s, z: l.z - x * s + z * c });
      crew.only(me);
      w.killerWait = 600;
      Object.assign(v, { under: 0, answer: [3, 1, 5], paint: [3, 1, 5], drums: [1, 5, 4], off: [0, 0, 0], open: false, helps: false });
      const a = at(1.3, 10), b = at(1.2, 3);
      t.put(me, a.x, a.z, Math.atan2(b.x - a.x, b.z - a.z));
      // go: where to walk. see: what to look at, how far down. For so many seconds, or until there. tap: at the end.
      const steps = [
        { go: [1.2, 3.2], see: [1.6, -2, 0.05] }, { go: [1.8, 0.7], see: [3.1, -2.4, 0.12] }, { see: [3.1, -2.4, 0.16], for: 1.4 },
        { see: [0.95, -1, 0.12], for: 0.7 }, { go: [0.95, 0.3], see: [0.95, -1, 0.2] }, { see: [0.95, -1, 0.2], for: 0.9, tap: 1 }, { see: [0.95, -1, 0.2], for: 1.3 },
        { see: [-2.1, 3.3, 0], for: 0.9 }, { go: [-1.9, 1.3], see: [-4.3, 0.3, 0.05] }, { go: [-2.75, 0.3], see: [-4.3, 0.3, 0.06] }, { see: [-4.3, 0.3, 0.06], for: 0.6, tap: 1 }, { see: [-4.3, 0.3, 0.06], for: 3 },
        { see: [0.42, -1, 0.1], for: 0.6 }, { go: [0.45, 0.1], see: [0.42, -1, 0.2] },
        ...[2].flatMap((n) => Array.from({ length: n }, () => ({ see: [0.42, -1, 0.2], for: 0.62, tap: 1 }))), { see: [0.42, -1, 0.2], for: 0.6 },
        { go: [0.95, 0.1], see: [0.95, -1, 0.2] }, { see: [0.95, -1, 0.2], for: 0.62, tap: 1 }, { see: [0.95, -1, 0.2], for: 0.6 },
        { go: [1.45, 0.15], see: [1.48, -1, 0.2] }, { see: [1.48, -1, 0.2], for: 0.8, tap: 1 }, { see: [2.6, -0.9, 0.0], for: 2.3 },
        { go: [3.1, 0.2], see: [3.1, -2.4, 0.15] }, { go: [3.1, -1.1], see: [3.1, -2.4, 0.3] }, { see: [3.1, -2.4, 0.4], for: 0.5, tap: 1 }, { see: [3.1, -2.4, 0.2], for: 0.7 },
        { go: [3.1, 0.3], see: [1.2, 3.5, 0.05] }, { go: [1.2, 6], see: [1.2, 12, 0.05] },
      ];
      let n = 0, from = -1, yaw = me.aim, pitch = 0.05;
      crew.cast[0] = (p, time) => {
        const step = steps[n];
        if (from < 0) from = time;
        if (!step) return { yaw, pitch };
        const to = at(step.see[0], step.see[1]);
        const want = Math.atan2(to.x - p.x, to.z - p.z);
        yaw += Math.atan2(Math.sin(want - yaw), Math.cos(want - yaw)) * 0.085;
        pitch += (step.see[2] - pitch) * 0.08;
        const input = { yaw, pitch };
        let done;
        if (step.go) {
          const o = at(...step.go), far = Math.hypot(o.x - p.x, o.z - p.z);
          const way = Math.atan2(o.x - p.x, o.z - p.z);
          if (far > 0.18) Object.assign(input, { mx: Math.sin(way) * 0.9, mz: Math.cos(way) * 0.9 });
          done = far <= 0.18 || time - from > 6;
        } else done = time - from >= step.for;
        if (done) { if (step.tap) Object.assign(input, { tapUse: true, use: true }); n++; from = time; }
        return input;
      };
    },
  },
  // The post office with two: one cranks and sees the places, a friend in the other room pushes them on the map.
  slides: {
    role: 'survivor', sec: 20, files: ['vaults', 'slides'],
    setup: () => {
      const g = window.game(), w = t.world(), l = g.locks[0], v = w.vaults[0], [me] = w.players, [pal] = crew.mates;
      const [s, c] = [Math.sin(l.turn), Math.cos(l.turn)];
      const at = ([x, z]) => ({ x: l.x + x * c + z * s, z: l.z - x * s + z * c });
      crew.only(me, pal);
      w.killerWait = 600;
      Object.assign(v, { answer: [3, 0, 5], got: 0, lit: 0, dead: 0, open: false, helps: false });
      const plate = (k) => [0.7 + (k - 2.5) * 0.36, -0.94];
      const put = (p, x, z, to) => { const o = at([x, z]), q = at(to); t.put(p, o.x, o.z, Math.atan2(q.x - o.x, q.z - o.z)); p.y = Math.max(p.y, l.y + 0.05); };
      put(me, -2, -7.5, [-2, -2]);
      put(pal, 1.2, 0.6, [0.95, -0.94]);
      pal.lantern = me.lantern = true;
      const play = (p, steps) => {
        let n = 0, from = -1, yaw = p.aim, pitch = 0.05;
        crew.cast[p.id] = (o, time) => {
          const step = steps[n];
          if (from < 0) from = time;
          if (!step) return { yaw, pitch };
          const to = at(step.see), want = Math.atan2(to.x - o.x, to.z - o.z);
          yaw += Math.atan2(Math.sin(want - yaw), Math.cos(want - yaw)) * 0.085;
          pitch += ((step.down ?? 0.08) - pitch) * 0.08;
          const input = { yaw, pitch, ...(step.hold && { use: true }) };
          let done = step.until ? time >= step.until : time - from >= (step.for ?? 0);
          if (step.go) {
            const q = at(step.go), far = Math.hypot(q.x - o.x, q.z - o.z), way = Math.atan2(q.x - o.x, q.z - o.z);
            if (far > 0.18) Object.assign(input, { mx: Math.sin(way) * 0.9, mz: Math.cos(way) * 0.9 });
            done = far <= 0.18 || time - from > 6;
          }
          if (done) { if (step.tap) Object.assign(input, { tapUse: true, use: true }); n++; from = time; }
          return input;
        };
      };
      // One runs round to the back room and cranks, the other calls nothing back and pushes what comes up behind the glass.
      play(me, [
        { go: [-1.9, -2.4], see: [-3.1, -1.2] }, { go: [-1.8, -1.2], see: [-3.1, -1.2] }, { see: [-3.1, -1.2], hold: true, until: 5 }, { see: [-3.3, -1.2], until: 11.6 }, { see: [-3.1, -1.2], hold: true, until: 13.4 }, { see: [-3.3, -1.2], until: 30 },
      ]);
      const push = (k, until) => [{ go: [plate(k)[0], 0.12], see: plate(k) }, { see: plate(k), until, tap: true }];
      play(pal, [...push(3, 6.6), ...push(1, 9), { see: plate(1), until: 10.6 }, ...push(0, 16), ...push(5, 18.2), { go: [0.2, 1.1], see: [3.1, -1] }, { see: [3.1, -1], for: 9 }]);
    },
  },
  walk: { role: 'survivor', sec: 6, files: ['plants', 'land', 'things', 'motion', 'viewarms', 'view', 'mist', 'sky', 'shade', 'post'], setup: () => {
    const [me] = t.world().players;
    const l = crew.lane(26, { sprint: false });
    crew.only(me);
    t.put(me, l.x, l.z, l.way);
    crew.cast[0] = (p, s) => ({ ...crew.go(l.way), yaw: l.way + Math.sin(s * 1.1) * 0.22, pitch: 0.04 + Math.sin(s * 0.8) * 0.05 });
  } },
  chased: { role: 'survivor', look: 'fisherman', sec: 6, files: ['killers', 'outfits', 'motion', 'person', 'view', 'hud', 'post', 'fisherman.bin'], setup: () => {
    const [me] = t.world().players, k = t.sim().killer;
    const l = crew.lane(38, { back: 5, room: 1.5 });
    crew.only(me, k);
    const b = l.at(-4.4, 0.3);
    t.put(me, l.x, l.z, l.way); t.put(k, b.x, b.z, l.way);
    // Close behind, never quite there. Stamina is topped up so nobody starts to walk.
    crew.cast[k.id] = (p) => { me.stamina = p.stamina = 100; const way = crew.to(p, me), k = Math.min(1, Math.max(0, crew.gap(p, me) - 2.7)); return crew.go(way, { sprint: true, mx: Math.sin(way) * k, mz: Math.cos(way) * k }); };
    // Run, look back over the shoulder, run on.
    crew.cast[0] = (p, s) => {
      const ease = (a, b) => { const v = Math.min(1, Math.max(0, (s - a) / (b - a))); return v * v * (3 - 2 * v); };
      return { ...crew.go(l.way, { sprint: true }), yaw: l.way + (ease(1.5, 2) - ease(3.9, 4.4)) * 2.95 };
    };
  } },
  'killer-fisherman': killerView('fisherman'),
  'killer-clown': killerView('clown'),
  'killer-hermit': killerView('hermit'),
  third: { role: 'survivor', sec: 5.5, files: ['motion', 'person', 'outfits', 'move', 'bodies', 'dress', 'view', '0.bin'], setup: () => {
    const [me] = t.world().players;
    window.game().controls.first = false;
    const l = crew.lane(32, { room: 1.7, lush: false });
    crew.only(me);
    t.put(me, l.x, l.z, l.way);
    const at = crew.once();
    crew.cast[0] = (p, s) => ({ ...crew.go(l.way, { sprint: s > 0.8 }), yaw: l.way + 0.35 * Math.sin(s * 0.9), pitch: 0.12,
      // Jump, land, jump again and dive from the air.
      jump: (s > 1.7 && s < 1.85) || (s > 3 && s < 3.15) || at('dive', s > 3.28) });
  } },
  run: { role: 'survivor', sec: 4.4, free: true, files: ['motion', 'person', 'outfits', 'bodies', 'dress', 'move', '0.bin', '1.bin'], setup: () => {
    // Beside them all the way, to see how they walk and run.
    const [me] = t.world().players, [a] = crew.mates;
    let l;
    for (const [long, room] of [[30, 3.2], [28, 2.6], [26, 2.1], [24, 1.7]]) try { l ??= crew.lane(long, { room, lush: false }); } catch { /* A narrower one, then. */ }

    crew.only(me, a);
    const [p, q] = [l.at(-0.75, 0.55), l.at(0.75, -0.55)];
    t.put(me, p.x, p.z, l.way); t.put(a, q.x, q.z, l.way);
    crew.cast[0] = crew.cast[a.id] = (m, s) => crew.go(l.way, { sprint: s > 2.1 });
    crew.each = () => t.look((me.x + a.x) / 2, (me.z + a.z) / 2, { away: 4.6, angle: l.way + 0.95, up: 1.25, at: 0.8, fov: 46 });
  } },
  punch: { role: 'survivor', sec: 4.5, free: true, files: ['motion', 'person', 'outfits', 'effects', 'particles', 'game', 'physics', 'dress'], setup: () => {
    const [me] = t.world().players, [a] = crew.mates;
    const l = crew.lane(8, { room: 2.4, lush: false, flat: 0.12, back: 2 });
    crew.only(me, a);
    const q = l.at(2.6), from = l.at(3.2);
    t.put(me, l.x, l.z, l.way); t.put(a, q.x, q.z, l.way + 3.14);
    const m = from;
    crew.shoot(m, { away: 5.8, angle: l.way + 1.45, up: 1.7, high: 0.85, fov: 44 });
    let down = false;
    crew.cast[0] = (p, s) => ((down ||= a.limp > 0) || s < 0.4 ? { yaw: p.aim } : crew.go(crew.to(p, a), { mx: 0, mz: 0, ...(crew.gap(p, a) > 1.15 ? crew.go(crew.to(p, a)) : {}), act: crew.gap(p, a) < 1.45 }));
    crew.cast[a.id] = (p) => ({ yaw: crew.to(p, me) });
  } },
  feed: { role: 'survivor', sec: 5, files: ['things', 'hud', 'motion', 'viewarms', 'story', 'game'], setup: () => {
    const [me] = t.world().players, i = t.sim().totem;
    const l = crew.lane(5, { room: 2, flat: 0.1 });
    crew.only(me);
    // It always lands facing the same way, so stand in front of it.
    const q = l.at(1);
    t.put(me, q.x, q.z + 1.75, Math.PI, { food: 3 });
    Object.assign(i, { holder: -1, lost: 0, x: q.x, z: q.z, y: window.game().land(q.x, q.z) + 0.05 });
    t.sim().physics.placeItem(i.id, i.x, i.y, i.z);
    t.world().belly = 8;
    const at = crew.once();
    crew.cast[0] = (p, s) => ({ yaw: crew.to(p, i), pitch: 0.42, feed: at('a', s > 1) || at('b', s > 2.3) || at('c', s > 3.6) });
  } },
  hide: { role: 'survivor', look: 'hermit', sec: 6, files: ['nooks', 'landmarks', 'motion', 'hud', 'view', 'killers', 'hermit.bin'], setup: () => {
    const [me] = t.world().players, k = t.sim().killer, { hides, land } = window.game();
    // One out of doors, with room to run up to it and to walk past it.
    const spot = (h) => (s, side = 0) => ({ x: h.x + Math.sin(h.turn) * s + Math.cos(h.turn) * side, z: h.z + Math.cos(h.turn) * s - Math.sin(h.turn) * side });
    const dry = (q) => land(q.x, q.z) > 0.4;
    const fits = (h) => { const at = spot(h); return [at(2), at(6), at(2.2, 7), at(2.2, -7)].every(dry) && crew.runs(me, at(7), at(2)) && crew.runs(k, at(2.3, 7), at(2.3, -7)); };
    const list = ['tent', 'locker', 'bush', 'barrel'].flatMap((kind) => hides.filter((d) => d.kind === kind));
    const h = list.find(fits) ?? list[0];
    const at = spot(h);
    crew.only(me, k);
    const [a, b, c] = [at(5.5, 0.4), at(2.3, 7), at(2.3, -9)];
    t.put(me, a.x, a.z, crew.to(a, h)); t.put(k, b.x, b.z, crew.to(b, c));
    const did = crew.once();
    crew.cast[0] = (p, s) => (p.hiding >= 0 ? { yaw: h.turn + Math.PI + 0.3 + Math.sin(s * 0.7) * 0.12, pitch: 0.16 } : crew.gap(p, h) > 1.5 ? crew.go(crew.to(p, h), { sprint: true }) : { yaw: crew.to(p, h), tapUse: did('in', true) });
    // Past he comes, stops, looks right at it, and goes on.
    crew.cast[k.id] = (p, s) => (s < 1 ? { yaw: p.aim } : s > 2.9 && s < 4.4 ? { yaw: crew.to(p, h) } : crew.go(crew.to(p, c)));
  } },
  shore: { role: 'survivor', sec: 6, free: true, files: ['sea', 'land', 'sky', 'mist', 'post', 'island', 'terrain'], setup: () => {
    const [me] = t.world().players, d = t.place('dock'), { land, decor } = window.game();
    crew.only(me);
    t.put(me, d.x, d.z);
    // Round the coast to an open beach with nothing but sea outside it.
    const at = (a, r) => land(Math.sin(a) * r, Math.cos(a) * r);
    const edge = (a) => { let r = 170; while (r > 5 && at(a, r) < 0) r -= 0.25; return r; };
    let best = 0, score = -1e9;
    for (let a = 0; a < 6.28; a += 0.03) {
      const r = edge(a), span = 12 / r;
      const wide = [-2, -1, 0, 1, 2].map((k) => edge(a + (k * span) / 2));
      const beach = at(a, r - 4), near = Math.min(...decor.map((q) => Math.hypot(q.x - Math.sin(a) * (r - 2), q.z - Math.cos(a) * (r - 2))));
      const s = (beach > 0.15 && beach < 1.4 ? 10 : 0) - Math.max(0, at(a, r - 12) - 1.8) * 4 + Math.min(9, near) - (Math.max(...wide) - Math.min(...wide)) * 0.8 - (crew.gap({ x: Math.sin(a) * r, z: Math.cos(a) * r }, d) < 30 ? 9 : 0);
      // The camera hangs over the water a little further along, and must not end up over land.
      const cam = [0, 1, 2].some((k) => { const [o, l] = [r + 5, -7 + k]; return land(Math.sin(a) * o + Math.cos(a) * l, Math.cos(a) * o - Math.sin(a) * l) > -0.05; });
      if (s - (cam ? 30 : 0) > score) { score = s - (cam ? 30 : 0); best = a; }
    }
    const r = edge(best), out = { x: Math.sin(best), z: Math.cos(best) }, along = { x: out.z, z: -out.x };
    const point = (o, l) => ({ x: out.x * (r + o) + along.x * l, z: out.z * (r + o) + along.z * l });
    // Along the water's edge, from just over the water.
    crew.each = (s) => { const [p, q] = [point(5, -7 + s * 0.3), point(-0.5, 3 + s * 0.3)]; window.game().view.still = { from: [p.x, Math.max(0, land(p.x, p.z)) + 2.1, p.z], to: [q.x, 0, q.z], fov: 58 }; };
  } },
  camp: { role: 'survivor', sec: 6, free: true, files: ['effects', 'particles', 'things', 'models', 'buildings', 'landmarks', 'person', 'outfits', 'motion'], setup: () => {
    const [me] = t.world().players, [a, b] = crew.mates, { decor } = window.game();
    const camp = t.place('camp'), fire = decor.filter((d) => d.kind === 'bonfire').sort((p, q) => crew.gap(p, camp) - crew.gap(q, camp))[0] ?? camp;
    crew.only(me, a, b);
    const from = crew.shoot(fire, { away: 7.5, angle: 3.6, up: 2.3 });
    // Round the fire, but not between it and the camera.
    [me, a, b].forEach((p, i) => { const w = from + [1.25, -1.35, 2.5][i], x = fire.x + Math.sin(w) * 2.4, z = fire.z + Math.cos(w) * 2.4; t.put(p, x, z, crew.to({ x, z }, fire)); });
    crew.each = (s) => t.look(fire.x, fire.z, { away: 7.5 - s * 0.15, angle: from - 0.15 + s * 0.06, up: 2.3, at: 0.9, fov: 46 });
  } },
  // The Junkman lies there with his light, breathes, and leaps at whoever stands before him.
  'junkman-lure': { role: 'survivor', look: 'junkman', sec: 8, files: ['gimmick', 'guise', 'clues'], setup: () => {
    const [me] = t.world().players, k = t.sim().killer, l = crew.lane(18, { room: 1.8, lush: false });
    crew.only(me, k);
    window.game().controls.first = true;
    const q = l.at(14);
    t.put(me, l.x, l.z, l.way); t.put(k, q.x, q.z, l.way + Math.PI);
    k.trick = 0; t.world().time = Math.ceil(t.world().time / 12) * 12 + 6.5;
    const did = crew.once();
    crew.cast[k.id] = (p, s) => ({ yaw: crew.to(p, me), feed: did('down', p.guise < 0 && s < 1), act: did('leap', s > 6.6) });
    crew.cast[0] = (p, s) => (s > 0.4 && crew.gap(p, k) > 3.9 && s < 6.9 ? crew.go(crew.to(p, k), { pitch: 0.1 }) : { yaw: crew.to(p, k), pitch: 0.12 });
  } },
  'junkman-side': { role: 'survivor', look: 'junkman', sec: 5, free: true, files: ['gimmick', 'guise', 'move'], setup: () => {
    const [me] = t.world().players, k = t.sim().killer, l = crew.lane(12, { room: 2.4, lush: false, flat: 0.12 });
    crew.only(me, k);
    const [q, m] = [l.at(7), l.at(4.8)];
    t.put(me, l.x, l.z, l.way); t.put(k, q.x, q.z, l.way + Math.PI);
    crew.shoot(m, { away: 6.5, angle: l.way + 1.5, up: 1.7, high: 1.1, fov: 48 });
    k.trick = 0; t.world().time = Math.ceil(t.world().time / 12) * 12 + 2.2;
    const did = crew.once();
    crew.cast[k.id] = (p, s) => ({ yaw: crew.to(p, me), feed: did('down', p.guise < 0 && s < 1), act: did('leap', s > 3) });
    crew.cast[0] = (p, s) => (s > 0.4 && crew.gap(p, k) > 3.7 && s < 3 ? crew.go(crew.to(p, k)) : { yaw: crew.to(p, k) });
  } },
  'junkman-own': { role: 'killer', look: 'junkman', sec: 7, files: ['gimmick', 'guise', 'hud'], setup: () => {
    const [me] = t.world().players, [a] = crew.mates, l = crew.lane(15, { who: a.id, room: 1.6, lush: false });
    crew.only(me, a);
    const q = l.at(14);
    t.put(me, l.x, l.z, l.way); t.put(a, q.x, q.z, l.way + Math.PI, { lantern: true });
    me.trick = 0; t.world().time = Math.ceil(t.world().time / 12) * 12 + 2.5;
    const did = crew.once();
    crew.cast[0] = (p, s) => ({ yaw: crew.to(p, a), pitch: 0.12, feed: did('down', s > 0.8), act: did('leap', s > 5.4) });
    crew.cast[a.id] = (p, s) => (s > 1.4 && crew.gap(p, me) > 3.6 && s < 5.6 ? crew.go(crew.to(p, me)) : { yaw: crew.to(p, me) });
  } },
  'junkman-gait': { role: 'survivor', look: 'junkman', sec: 6, free: true, files: ['junkman', 'junkmoves', 'motion'], setup: () => {
    const [me] = t.world().players, k = t.sim().killer, l = crew.lane(26, { room: 2, lush: false, flat: 0.12 });
    crew.only(k);
    t.put(k, l.x, l.z, l.way); t.put(me, l.x + 60, l.z + 60, 0);
    crew.cast[k.id] = (p, s) => {
      t.look(p.x + Math.sin(l.way) * 0.8, p.z + Math.cos(l.way) * 0.8, { away: 6.2, angle: l.way + 0.9, up: 1.7, at: 1.2, fov: 46 });
      return s < 2.4 ? crew.go(l.way) : s < 4.6 ? crew.go(l.way, { sprint: true }) : { yaw: l.way };
    };
  } },
  'junkman-eyes': { role: 'killer', look: 'junkman', sec: 6, files: ['firstperson', 'ownarms'], setup: () => {
    const [me] = t.world().players, [a] = crew.mates, l = crew.lane(15, { who: a.id, room: 1.8, lush: false });
    crew.only(me, a);
    window.game().controls.first = true;
    const q = l.at(14);
    t.put(me, l.x, l.z, l.way); t.put(a, q.x, q.z, l.way + Math.PI, { lantern: true });
    const did = crew.once();
    crew.cast[0] = (p, s) => (crew.gap(p, a) > 2 ? crew.go(crew.to(p, a), { pitch: 0.1, sprint: s > 1.4 }) : { yaw: crew.to(p, a), pitch: 0.1, act: did('hit', true) || did('again', s > 4.6) });
    crew.cast[a.id] = (p) => ({ yaw: crew.to(p, me) });
  } },
  menu: { page: true, sec: 5, files: ['index.html', 'style.css', 'ui.css', 'screens', 'stage', 'menu.webp', 'logo.webp'] },
  // How a match ends, through your own eyes and on into the results. `ends(who is aboard, who stays, who is dead)`.
  ending: { role: 'survivor', sec: 11, page: false, files: ['finale'], setup: () => {
    const [me] = t.world().players, [a, b, c] = crew.mates, k = t.sim().killer;
    window.ends([[me, 20], [a, 17.5], [b, 13]], [[c, 9.5], [k, 2]], []);
  } },
  leftbehind: { role: 'survivor', sec: 11, files: ['finale'], setup: () => {
    const [me] = t.world().players, [a, b, c] = crew.mates, k = t.sim().killer;
    window.ends([[a, 20], [b, 17]], [[me, 9], [k, 1]], [c]);
  } },
  // Whoever still owes the totem is pulled out of the boat (weight). The rule for it is played here by hand.
  betrayer: { role: 'survivor', sec: 12, files: ['finale'], setup: () => {
    const [me] = t.world().players, k = t.sim().killer, sim = t.sim(), sold = t.world().players.find((p) => p.role === 'traitor'), rest = crew.mates.filter((p) => p !== sold);
    window.ends([[me, 20], [sold, 18], ...rest.slice(0, 2).map((p, i) => [p, 16 - i * 2])], [[k, 2]], []);
    const sail = sim.sail.bind(sim);
    sim.sail = () => { sail(); sold.status = 'ghost'; };
  } },
  nobody: { role: 'survivor', sec: 9, files: ['finale'], setup: () => {
    const [me] = t.world().players, k = t.sim().killer, others = crew.mates, camp = t.place('camp');
    others.forEach((p, i) => { p.status = i ? 'ghost' : p.status; });
    crew.only(me, k);
    const l = crew.lane(8, { near: camp, lush: false });
    const [p, q] = [l.at(3), l.at(6)];
    t.put(me, p.x, p.z, l.way); t.put(k, q.x, q.z, l.way + Math.PI);
    crew.each = (s) => { if (s > 1.2) for (const p of t.sim().world.players) if (p.role !== 'killer' && p.status !== 'ghost') p.status = p === t.sim().world.players[0] ? 'down' : 'ghost'; };
  } },
  killerwon: { role: 'killer', sec: 9, files: ['finale'], setup: () => {
    const [me] = t.world().players, others = t.world().players.slice(1), camp = t.place('camp');
    others.forEach((p, i) => { p.status = i ? 'ghost' : p.status; });
    crew.only(me, others[0]);
    const l = crew.lane(8, { near: camp, lush: false });
    const [p, q] = [l.at(3), l.at(6)];
    t.put(me, p.x, p.z, l.way); t.put(others[0], q.x, q.z, l.way + Math.PI);
    crew.each = (s) => { if (s > 1.2) for (const p of t.sim().world.players) if (p.role !== 'killer' && p.status !== 'ghost') p.status = 'ghost'; };
  } },
  killerlost: { role: 'killer', sec: 11, files: ['finale'], setup: () => {
    const [me, a, b, c, d] = t.world().players;
    window.ends([[a, 20], [b, 17], [c, 19]], [[me, 13]], [d].filter(Boolean));
  } },
  boat: { role: 'survivor', sec: 6.5, free: true, files: ['models', 'buildings', 'sea', 'effects', 'game', 'view', 'motion'], setup: () => {
    const [me] = t.world().players, [a, b] = crew.mates, { boat } = window.game(), d = t.place('dock');
    crew.only(me, a, b);
    document.getElementById('end').style.display = 'none';
    // Out to sea, and from the pier to the boat beside it.
    const { y: yaw } = window.game().view.boat.rotation, out = { x: Math.sin(yaw), z: Math.cos(yaw) };
    const n = { x: out.z, z: -out.x }, k = Math.sign((boat.x - d.x) * n.x + (boat.z - d.z) * n.z) || 1;
    const by = (o, l) => ({ x: boat.x + out.x * o + n.x * k * l, z: boat.z + out.z * o + n.z * k * l });
    const w = t.world();
    t.sim().parts.forEach((i) => { i.holder = -2; });
    w.engine = 1; w.sailing = 4.2;
    const on = [me, a, b];
    on.forEach((p, i) => { const q = by(-7 - i * 1.7, -2.6); t.put(p, q.x, q.z, yaw, { y: 1.3 }); crew.cast[p.id] = (m) => (crew.gap(m, boat) > 2.2 + i * 0.5 ? crew.go(crew.to(m, m.moved || crew.gap(m, by(-1, -2.6)) < 1.2 ? ((m.moved = true), boat) : by(-1, -2.6)), { sprint: true }) : { yaw }); });
    const [p, q] = [by(8.5, 6.5), by(0.5, -0.8)];
    window.game().view.still = { from: [p.x, 2.7, p.z], to: [q.x, 0.9, q.z], fov: 48 };
  } },
};

if (args.includes('--list')) { console.log(Object.entries(CLIPS).map(([n, c]) => `${n}: ${c.files.join(' ')}`).join('\n')); process.exit(0); }

const out = resolve(opt('out', 'out'));
mkdirSync(out, { recursive: true });
const wide = Number(opt('wide', 560));

// --- The parent: builds once, then films a few clips at each turn -------------------------------------------

if (!process.env.FILM_CLIP) {
  const names = args.filter((a, i) => !a.startsWith('--') && !(args[i - 1]?.startsWith('--') && args[i - 1] !== '--keep')).join(',').split(',').filter(Boolean);
  const list = names.length ? names : Object.keys(CLIPS);
  let dist = opt('dist');
  let scratch;
  if (!dist) {
    const kept = join(homedir(), '.cache');
    mkdirSync(kept, { recursive: true });
    scratch = mkdtempSync(join(kept, 'totem-film-'));
    dist = join(scratch, 'dist');
    let root = process.cwd();
    if (opt('ref')) {
      root = join(scratch, 'tree');
      mkdirSync(root);
      const r = spawnSync('sh', ['-c', 'git archive "$1" | tar -x -C "$2"', 'sh', opt('ref'), root], { encoding: 'utf8' });
      if (r.status) { console.log('NO SUCH SNAPSHOT', r.stderr); process.exit(1); }
      symlinkSync(join(process.cwd(), 'node_modules'), join(root, 'node_modules'));
    }
    const r = spawnSync('npx', ['vite', 'build', '--outDir', dist, '--emptyOutDir', '--logLevel', 'error'], { cwd: root, encoding: 'utf8' });
    if (r.status || !existsSync(join(dist, 'index.html'))) { console.log('BUILD FAILED', r.stdout.slice(0, 1500), r.stderr.slice(0, 1500)); rmSync(scratch, { recursive: true, force: true }); process.exit(1); }
  }
  let bad = 0;
  const known = list.filter((n) => CLIPS[n] || console.log('no such clip', n));
  while (known.length) {
    const name = known.splice(0, 5).join(',');
    // The same six places at the graphics card as shoot.mjs, but waiting in line for one instead of trying them in turn:
    // on a busy evening those who only try never get in. 75 means nobody left for a while.
    for (let i = process.pid % 6; ; i = (i + 1) % 6) {
      spawnSync('flock', ['-s', `${LOCK}-gate.lock`, 'true']);
      const { status } = spawnSync('flock', ['-s', `${LOCK}.lock`, 'flock', '-w', '45', '-E', '75', `${LOCK}-${i}.lock`, process.execPath, process.argv[1], '--out', out, '--dist', dist, '--map', opt('map', '7'), '--wide', String(wide), '--view', opt('view') ?? '1280x720', ...(opt('query') ? ['--query', opt('query')] : []), ...['--keep', '--mp4'].filter((a) => args.includes(a))], { stdio: 'inherit', env: { ...process.env, FILM_CLIP: name } });
      if (status !== 75) { bad += status; break; }
    }
  }
  const mids = list.map((n) => join(out, `${n}.jpg`)).filter(existsSync);
  if (mids.length) spawnSync('montage', ['-label', '%t', ...mids, '-resize', '480x', '-tile', '3x', '-geometry', '+4+4', '-background', '#111', '-fill', '#ddd', join(out, 'sheet.jpg')]);
  if (scratch) rmSync(scratch, { recursive: true, force: true });
  process.exit(bad ? 1 : 0);
}

// --- The clips -------------------------------------------------------------------------------------------------

const url = await serve(opt('dist'));
const { chromium } = createRequire('/usr/local/lib/node_modules/')('playwright');
let lost = 0;
for (const name of process.env.FILM_CLIP.split(',')) lost += await film(name);
process.exit(lost);

async function film(name) {
  const clip = CLIPS[name];
  const from = Date.now();
  const say = (what) => process.env.FILM_TALK && console.log(name, `${Math.round((Date.now() - from) / 1000)} s`, what);
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=vulkan', '--ignore-gpu-blocklist', '--mute-audio'] });
  const frames = join(out, name);
  rmSync(frames, { recursive: true, force: true });
  mkdirSync(frames);
  let failed = 0;
  try {
    const page = await browser.newPage((opt('view') ?? '1280x720').startsWith('390') ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { viewport: { width: 1280, height: 720 } });
    page.setDefaultTimeout(180000);
    const seen = new Set();
    const complain = (m) => { const s = m.slice(0, 260); if (!seen.has(s)) console.log(name, 'PAGE', s); seen.add(s); };
    page.on('pageerror', (e) => complain(e.stack ?? e.message));
    page.on('console', (m) => m.type() === 'error' && !/404/.test(m.text()) && complain(m.text()));
    await page.addInitScript(ownClock);
    await page.goto(`${url}/?test${{ vault: '&escape=wheels', slides: '&escape=slides' }[process.env.FILM_CLIP] ?? ''}&map=${opt('map', '7')}&seed=3${opt('query') ? `&${opt('query')}` : ''}`);
    await page.waitForFunction(() => typeof window.game === 'function');
    say('page is up');
    // Chrome starts its graphics again about a second in.
    await page.waitForTimeout(clip.page ? 10000 : 1500);
    if (!clip.page) {
      await page.evaluate(([role, look]) => {
        document.querySelector('#practice').click();
        document.querySelector(`[data-role=${role}]`).click();
        // The match may come a moment later. This killer has to be chosen before the bodies are made.
        const dress = () => { const { session } = window.game(); if (session) session.world.killerLook = session.game.world.killerLook = look; else setTimeout(dress, 0); };
        if (look) dress();
      }, [clip.role, clip.look]);
      await page.waitForFunction(() => { const g = window.game(); return g.session?.world.phase !== undefined && g.view.ready && g.view.people.length > 0; }, null, { polling: 200 });
      // The view says ready before its shaders are, and the game waits for those: the card on screen goes when it is over.
      await page.waitForTimeout(2500);
      await page.evaluate(() => { const w = window.game().session.game.world; if (w.phase === 'reveal') w.time = 5.8; });
      await page.waitForFunction(() => window.game().session.world.phase === 'play', null, { polling: 100 });
      await page.waitForTimeout(800);
      say('match is on');
      await page.evaluate(helpers);
      await page.evaluate(crew);
      await page.evaluate(`window.film.start(); crew.begun = t.world().time; (${clip.setup})();`);
      say('set up');
      if (clip.free) await page.evaluate(() => (document.getElementById('hud').style.opacity = 0));
      // Shadows, eyes and hair settle, and the camera arrives, before anyone starts.
      await page.evaluate(() => { const { cast } = crew; crew.cast = {}; const w = t.world(); const kept = { sailing: w.sailing, time: w.time }; const yaw = w.players[0].aim; if (kept.sailing) w.sailing = 25; for (let i = 0; i < 16; i++) { crew.each?.(0); window.film.frame(3, i > 13); } if (kept.sailing) w.sailing = kept.sailing; w.players[0].aim = yaw; crew.cast = cast; crew.begun = w.time; t.sim().events.length = 0; });
    } else await page.evaluate(() => { window.film.start(); });
    // When the whole picture moves a GIF gets big, so those clips have fewer frames.
    const fps = clip.free || clip.page ? 20 : 15;
    const count = Math.round(clip.sec * fps);
    let [made, shot] = [0, 0];
    const ready = Date.now();
    say('filming');
    const track = [];
    for (let i = 0; i < count; i++) {
      const a = Date.now();
      track.push(await page.evaluate(([s, steps]) => {
        window.crew?.each?.(s);
        window.film.frame(steps);
        const g = window.game();
        if (!g.session) return null;
        const c = g.view.camera, w = g.session.world;
        return { cam: [c.position.x, c.position.y, c.position.z], people: w.players.map((p) => ({ x: p.x, y: p.y, z: p.z, status: p.status, limp: p.limp > 0, hp: p.hp, hiding: p.hiding, shown: g.view.people[p.id].root.visible })), ground: g.land(c.position.x, c.position.z) };
      }, [i / fps, 60 / fps]));
      const b = Date.now();
      await page.screenshot({ path: join(frames, `${String(i).padStart(4, '0')}.jpg`), type: 'jpeg', quality: 95 });
      made += b - a;
      shot += Date.now() - b;
    }
    writeFileSync(join(frames, 'track.json'), JSON.stringify(track));
    // A stutter is a camera step far from the steps on both sides of it.
    const notes = [];
    if (track[0]) {
      const step = track.slice(1).map((f, i) => Math.hypot(...f.cam.map((v, k) => v - track[i].cam[k])));
      step.forEach((v, i) => { if (i > 1 && i < step.length - 2 && Math.abs(v - (step[i - 1] + step[i + 1]) / 2) > 0.16) notes.push(`camera jumps at ${i + 1} (${v.toFixed(2)} m)`); });
      track.forEach((f, i) => f.cam[1] < f.ground && f.ground > 0 && notes.push(`camera under ground at ${i}`));
      const [a, b] = [track[0].people, track.at(-1).people];
      notes.push(`me ${Math.hypot(b[0].x - a[0].x, b[0].z - a[0].z).toFixed(1)} m`, ...b.filter((p, i) => p.hp < a[i].hp).map((p) => `hurt to ${p.hp}`));
    }
    const gif = (w, colors) => spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(fps), '-i', join(frames, '%04d.jpg'), '-vf', `scale=${w}:-2:flags=lanczos,split[a][b];[a]palettegen=max_colors=${colors}:stats_mode=full[p];[b][p]paletteuse=dither=none:diff_mode=rectangle`, '-loop', '0', join(out, `${name}.gif`)], { encoding: 'utf8' });
    // Long clips are far smaller and sharper as a video: --mp4.
    if (args.includes('--mp4') || process.env.FILM_MP4) spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(fps), '-i', join(frames, '%04d.jpg'), '-c:v', 'libx264', '-crf', '23', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', join(out, `${name}.mp4`)]);
    const size = () => statSync(join(out, `${name}.gif`)).size / 1e6;
    for (const [w, colors] of [[wide, 256], [wide, 128], [480, 128], [480, 80], [480, 56], [420, 56]]) { const r = gif(w, colors); if (r.status) throw new Error(r.stderr); if (size() < 5) break; }
    // The middle one stands for the clip; the strip is for looking through it.
    const all = readdirSync(frames).filter((f) => f.endsWith('.jpg')).map((f) => join(frames, f));
    spawnSync('convert', [all[all.length >> 1], '-resize', '640x', join(out, `${name}.jpg`)]);
    const twelve = Array.from({ length: 12 }, (_, i) => all[Math.round((i * (all.length - 1)) / 11)]);
    spawnSync('montage', [...twelve, '-resize', '480x', '-tile', '4x', '-geometry', '+3+3', '-background', 'black', join(out, `${name}-strip.jpg`)]);
    console.log(`${name}.gif ${size().toFixed(1)} MB, ${count} frames, ${Math.round((ready - from) / 1000)} s to load, ${Math.round(made / count)}+${Math.round(shot / count)} ms a frame. ${notes.slice(0, 8).join('; ')}`);
  } catch (e) { failed = 1; console.log(name, 'FAILED', e.message.slice(0, 600)); }
  if (!args.includes('--keep')) rmSync(frames, { recursive: true, force: true });
  await browser.close();
  return failed;
}
