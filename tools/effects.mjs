/**
 * Strips of six frames, left to right and top to bottom, of every effect in a real match.
 *   node tools/effects.mjs [scene,scene,...] [--out dir] [--map 7] [--dist dir] [--phone]
 * Without scenes it takes all of them. --list prints them. `cost` measures what the effects cost instead.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { serve } from './serve.mjs';

const args = process.argv.slice(2);
const opt = (name, other) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : other);
const LOCK = '/tmp/hungry-totem-gpu';
if (!process.env.SHOOT_LOCKED && !args.includes('--list')) {
  // The same queue as shoot.mjs: four at a time, not while the card is hot, and timing alone.
  const alone = args.some((a) => a.split(',').includes('cost'));
  const run = (...wait) => spawnSync('flock', [...wait, process.execPath, ...process.argv.slice(1)], { stdio: 'inherit', env: { ...process.env, SHOOT_LOCKED: '1' } }).status ?? 1;
  const gate = `${LOCK}-gate.lock`;
  while (alone) {
    const status = run('-x', gate, 'flock', '-x', '-w', '60', '-E', '75', `${LOCK}.lock`);
    if (status !== 75) process.exit(status);
    spawnSync('sleep', ['30']);
  }
  for (let i = process.pid % 4; ; i = (i + 1) % 4) {
    while (Number(spawnSync('nvidia-smi', ['--query-gpu=temperature.gpu', '--format=csv,noheader'], { encoding: 'utf8' }).stdout) >= 86) spawnSync('sleep', [String(8 + (process.pid % 8))]);
    spawnSync('flock', ['-s', gate, 'true']);
    const status = run('-s', `${LOCK}.lock`, 'flock', '-n', '-E', '75', `${LOCK}-${i}.lock`);
    if (status !== 75) process.exit(status);
    spawnSync('sleep', ['0.4']);
  }
}
const { chromium } = createRequire('/usr/local/lib/node_modules/')('playwright');

const helpers = () => {
  const g = window.game();
  const land = g.land;
  const keys = {};
  const t = {
    g, land, world: () => g.session.game.world, sim: () => g.session.game, me: () => g.session.game.world.players[0],
    place: (name) => window.game().places.find((p) => p.name.toLowerCase().includes(name)),
    look(x, z, { away = 6, angle = 0, up = 1.6, at = 0.8, fov = 45, base } = {}) {
      const [fx, fz] = [x + Math.sin(angle) * away, z + Math.cos(angle) * away];
      const y = base ?? Math.max(0, land(x, z));
      g.view.still = { from: [fx, Math.max(y + up, land(fx, fz) + 0.4, 0.5), fz], to: [x, y + at, z], fov };
    },
    put(p, x, z, yaw = 0, more = {}) { Object.assign(p, { x, z, y: Math.max(0, land(x, z)), yaw, aim: yaw, vx: 0, vy: 0, vz: 0, speed: 0, hiding: -1, grounded: true, limp: 0, ...more }); },
    /** Clear, flat, dry ground near a spot. `kind` picks sand or grass. */
    open(x, z, room = 4, kind) {
      const { decor } = window.game();
      for (let r = 0; r < 130; r += 1.5) for (let a = 0; a < 6.28; a += 0.3) {
        const [px, pz] = [x + Math.sin(a) * r, z + Math.cos(a) * r];
        const h = land(px, pz);
        if (kind === 'sand' && Math.hypot(px - t.place('dock').x, pz - t.place('dock').z) < 24) continue;
        if (kind === 'sand' ? h < 0.5 || h > 1.3 : h < (kind === 'grass' ? 2.2 : 0.7)) continue;
        if ([[2, 0], [0, 2], [-3, 0], [0, -3]].every(([i, j]) => Math.abs(land(px + i, pz + j) - h) < 0.4) && decor.every((d) => Math.hypot(d.x - px, d.z - pz) > room)) return { x: px, z: pz };
      }
      return { x, z };
    },
    /** Water deep enough to swim in, and the way out to sea. */
    water(deep = -2.2, aside = 26) {
      const d = t.place('dock');
      const l = Math.hypot(d.x, d.z);
      for (let r = 0; r < 80; r++) {
        const [x, z] = [d.x + (d.x / l) * r + (d.z / l) * aside, d.z + (d.z / l) * r - (d.x / l) * aside];
        if (land(x, z) < deep) return { x, z, way: Math.atan2(d.x, d.z) };
      }
      return { x: d.x, z: d.z, way: 0 };
    },
    /** Everything back as it was, so one match serves many scenes. */
    reset() {
      const [w, s] = [t.world(), t.sim()];
      clearInterval(window.pull);
      for (const p of w.players) {
        s.physics.standUp(p.id);
        Object.assign(p, { status: 'up', hp: 3, limp: 0, stun: 0, carry: -1, grip: -1, heldBy: -1, hiding: -1, hold: 0, pose: 0, windup: 0, cooldown: 0, safe: 0, stamina: 100, tired: false });
        delete keys[p.id];
      }
      w.items.forEach((i) => { if (i.holder >= 0 || i.holder === -2) i.holder = -1; i.stuck = 0; });
      Object.assign(w, { killerWait: 600, engine: 0, sailing: 0, belly: 60, bloodMoon: false, hunger: 0 });
      s.steady.clear();
      w.props.forEach((o, i) => { if (o.kind === 'crate') s.physics.props[i].setTranslation({ x: 70 + i, y: 30, z: 70 }, true); });
      s.physics.placeItem(s.totem.id, 76, 30, 76);
      Object.assign(g.view, { still: undefined, talk: 0 });
      g.view.effects.hungry = 0;
    },
    aim(yaw, pitch = 0.05) { g.controls.yaw = yaw; g.controls.pitch = pitch; },
    /** What a player's keys do, from now on. */
    keys(id, more) { keys[id] = more; },
    /** A key pressed for one tick. */
    tap(id, name) { keys[id] = { ...keys[id], once: name }; },
    away() { t.world().players.forEach((p, i) => i && t.put(p, 60 + i * 2, 60)); },
    boat() { let o; g.view.scene.traverse((m) => { if (m === g.view.boat) o = m; }); return o.position; },
  };
  const read = (id, base) => {
    const { once, ...held } = keys[id] ?? {};
    if (once) keys[id] = held;
    return { ...base, ...held, ...(once ? { [once]: true } : {}) };
  };
  const mine = g.controls.read.bind(g.controls);
  g.controls.read = () => read(0, mine());
  g.session.bots.think = (p) => read(p.id, g.idleInput(p.aim));
  // Called last in every frame, whoever drew it: the match, or the set behind the results.
  const draw = g.stage.render.bind(g.stage);
  t.film = (at, then) => new Promise((done, fail) => {
    // Never hang on to the graphics card when the game stops drawing.
    const late = setTimeout(() => { g.stage.render = draw; fail(new Error('the match is not being drawn')); }, 25000);
    const wide = innerWidth > innerHeight;
    const [w, h, across] = wide ? [800, 450, 3] : [300, 650, 6];
    const sheet = Object.assign(document.createElement('canvas'), { width: w * across, height: h * Math.ceil(at.length / across) });
    const c = sheet.getContext('2d');
    let from = 0;
    let n = 0;
    g.stage.render = (...a) => {
      if (!from) {
        from = performance.now();
        then();
      }
      g.stage.skip = true; // It leaves out every other frame on a slow machine, but never two.
      draw(...a);
      if ((performance.now() - from) / 1000 < at[n]) return;
      c.drawImage(g.view.element, (n % across) * w, Math.floor(n / across) * h, w, h);
      if (++n < at.length) return;
      g.stage.render = draw;
      clearTimeout(late);
      done(sheet.toDataURL('image/jpeg', 0.93));
    };
  });
  window.t = t;
};

const STEADY = [0.1, 0.3, 0.5, 0.7, 0.9, 1.1];
/** name: [role, what to set up, seconds to settle, what then happens, when to take the frames] */
const SCENES = {
  campfire: ['survivor', () => { const c = t.place('camp'); t.away(); t.put(t.me(), c.x + 30, c.z); t.look(c.x, c.z, { away: 4.6, up: 1.5, at: 1, angle: 0.4 }); }, 4, () => {}, STEADY],
  torch: ['survivor', () => { const d = window.game().decor.filter((d) => d.kind === 'torch').sort((a, b) => a.y - b.y).at(-1); t.away(); t.put(t.me(), d.x + 8, d.z); t.look(d.x, d.z, { away: 2.6, up: 1.9, at: 2, angle: 0.6, base: d.y }); }, 4, () => {}, STEADY],
  'run-sand': ['survivor', () => { const o = t.open(t.place('dock').x, t.place('dock').z, 3, 'sand'); t.away(); t.put(t.me(), o.x + 14, o.z); t.put(t.world().players[1], o.x - 4.5, o.z, 1.57, { stamina: 100 }); t.look(o.x, o.z, { away: 5, up: 1, at: 0.6, angle: 0.2, fov: 50 }); }, 0.5, () => t.keys(1, { mx: 1, sprint: true }), [0.35, 0.5, 0.65, 0.8, 0.95, 1.15]],
  'run-grass': ['survivor', () => { const o = t.open(24, -24, 6, 'grass'); t.away(); t.put(t.me(), o.x + 14, o.z); t.put(t.world().players[1], o.x - 4.5, o.z, 1.57, { stamina: 100 }); t.look(o.x, o.z, { away: 5, up: 1, at: 0.6, angle: 0.2, fov: 50 }); }, 0.5, () => t.keys(1, { mx: 1, sprint: true }), [0.35, 0.5, 0.65, 0.8, 0.95, 1.15]],
  land: ['survivor', () => { const o = t.open(24, -24, 8); t.away(); t.put(t.me(), o.x + 14, o.z); t.put(t.world().players[1], o.x, o.z, 0.5); t.look(o.x, o.z, { away: 4.4, up: 0.9, at: 0.7, angle: 0.2 }); }, 0.5, () => { const p = t.world().players[1]; p.y += 3.6; p.grounded = false; }, [0.5, 0.58, 0.68, 0.8, 0.95, 1.2]],
  dive: ['survivor', () => { const o = t.open(t.place('dock').x, t.place('dock').z, 3, 'sand'); t.away(); t.put(t.me(), o.x + 14, o.z); t.put(t.world().players[1], o.x - 5, o.z, 1.57); t.look(o.x, o.z, { away: 5.4, up: 1.2, at: 0.6, angle: 0.2, fov: 52 }); }, 0.5, () => { t.keys(1, { mx: 1, sprint: true }); setTimeout(() => t.keys(1, { mx: 1, sprint: true, jump: true }), 300); setTimeout(() => t.keys(1, { mx: 1, sprint: true }), 380); setTimeout(() => t.keys(1, { mx: 1, sprint: true, jump: true }), 560); }, [0.62, 0.78, 0.92, 1.05, 1.25, 1.5]],
  splash: ['survivor', () => { const o = t.water(); t.away(); t.put(t.me(), o.x + 20, o.z); t.put(t.world().players[1], o.x, o.z, o.way, { y: 6, grounded: false }); t.look(o.x, o.z, { away: 5.4, up: 1.3, at: 0.4, angle: o.way + 2.2, base: 0 }); }, 0, () => {}, [0.6, 0.72, 0.85, 1, 1.2, 1.6]],
  swim: ['survivor', () => { const o = t.water(); t.away(); t.put(t.me(), o.x + 20, o.z); t.put(t.world().players[1], o.x - 2, o.z, 1.57, { y: -1.05, pose: 5 }); t.look(o.x, o.z, { away: 5, up: 1.6, at: 0, angle: o.way + 2.4, base: 0 }); }, 0.1, () => t.keys(1, { mx: 1, sprint: true }), [0.5, 0.7, 0.9, 1.1, 1.3, 1.5]],
  hook: ['survivor', () => { const o = t.open(24, -24, 8); const k = t.sim().killer; const v = t.world().players.find((p) => p.id && p !== k); t.away(); t.world().killerWait = 0; t.put(t.me(), o.x + 14, o.z); t.put(k, o.x - 1, o.z, 1.57); t.put(v, o.x + 0.9, o.z, -1.57); t.look(o.x + 0.6, o.z, { away: 6, up: 1.5, at: 1.1, angle: 0.25, fov: 48 }); }, 0.6, () => t.tap(t.sim().killer.id, 'act'), [0.33, 0.4, 0.5, 0.62, 0.8, 1.1]],
  stars: ['survivor', () => { const o = t.open(24, -24, 8); const k = t.sim().killer; t.away(); t.world().killerWait = 0; t.put(t.me(), o.x + 14, o.z); t.put(k, o.x, o.z, 0.4); t.put(t.me(), o.x + 2.7, o.z - 0.8, -1.3); t.look(o.x, o.z, { away: 6, up: 1.7, at: 1, angle: 0.2, fov: 46 }); }, 0.6, () => t.sim().floor(t.sim().killer, 2.6, 1, 3, 1), [0.3, 0.7, 1.1, 1.5, 1.9, 2.3]],
  rope: ['survivor', () => { const o = t.open(24, -24, 8); const k = t.sim().killer; const v = t.world().players.find((p) => p.id && p !== k); t.away(); t.world().killerWait = 0; t.world().killerLook = 'fisherman'; t.put(t.me(), o.x + 14, o.z + 9); t.put(k, o.x - 3.4, o.z, 1.57, { trick: 0 }); t.put(v, o.x + 3.4, o.z, -1.57); t.look(o.x, o.z, { away: 8.5, up: 1.7, at: 1.1, angle: 0.15, fov: 50 }); }, 0.6, () => t.tap(t.sim().killer.id, 'feed'), [0.45, 0.6, 0.68, 0.76, 0.86, 1]],
  falls: ['survivor', () => { const f = window.game().view.effects.waters[0]; t.away(); t.put(t.me(), f.x + Math.sin(f.yaw) * 5, f.z + Math.cos(f.yaw) * 5); t.look(f.x, f.z, { away: 8, up: 2, at: 1.2, angle: f.yaw + 0.35, base: f.y0, fov: 55 }); }, 3, () => {}, STEADY],
  boo: ['survivor', () => { const o = t.open(24, -24, 8); t.away(); t.me().status = 'ghost'; t.put(t.me(), o.x + 9, o.z); t.put(t.world().players[1], o.x, o.z, 0.6, { status: 'ghost', trick: 0 }); t.look(o.x, o.z, { away: 5, angle: 0.3, up: 1.4, at: 1 }); }, 0.6, () => t.sim().boo(t.world().players[1]), [0.1, 0.25, 0.4, 0.6, 0.8, 1.1]],
  crate: ['survivor', () => { const o = t.open(24, -24, 8); const w = t.world(); t.away(); t.put(t.me(), o.x + 14, o.z); const i = w.props.findIndex((p) => p.kind === 'crate'); const s = t.sim(); s.physics.letGo(i, 0, 0, 0); const b = s.physics.props?.[i]; const y = t.land(o.x, o.z); t.put(t.me(), o.x + 3, o.z - 1.4, -1.2); if (b) { b.setTranslation({ x: o.x - 2.4, y: y + 2.4, z: o.z }, true); b.setLinvel({ x: 5, y: 1, z: 0 }, true); } t.look(o.x, o.z, { away: 5, up: 1.1, at: 0.6, angle: 0.2, fov: 50 }); }, 0.1, () => {}, [0.45, 0.55, 0.65, 0.8, 1, 1.2]],
  coconut: ['survivor', () => { const o = t.open(24, -24, 8); const w = t.world(); t.away(); t.put(t.me(), o.x + 14, o.z); const i = w.items.find((i) => i.kind === 'coconut'); const y = t.land(o.x, o.z); t.put(t.me(), o.x + 1.8, o.z - 1.2, -1.2); t.sim().physics.placeItem(i.id, o.x - 0.7, y + 2.4, o.z, 1.2, 0, 0); t.look(o.x + 0.3, o.z, { away: 3.4, up: 0.8, at: 0.3, angle: 0.2, fov: 45 }); }, 0, () => {}, [0.4, 0.5, 0.6, 0.72, 0.85, 1.05]],
  take: ['survivor', () => { const o = t.open(24, -24, 8); t.away(); const i = t.sim().parts[1]; t.put(t.me(), o.x + 14, o.z); t.put(t.world().players[1], o.x - 0.7, o.z, 1.57); t.sim().physics.placeItem(i.id, o.x + 0.6, t.land(o.x, o.z) + 0.3, o.z); t.look(o.x, o.z, { away: 4, up: 1.2, at: 0.7, angle: 0.2 }); }, 0.8, () => t.tap(1, 'tapUse'), [0.06, 0.16, 0.28, 0.4, 0.55, 0.75]],
  fitted: ['survivor', () => { const b = t.boat(); t.away(); t.put(t.me(), b.x + 25, b.z); t.look(b.x, b.z, { away: 7, up: 2.4, at: 0.6, angle: t.water().way + 2.2, base: 0, fov: 48 }); }, 0.8, () => { t.sim().parts[0].holder = -2; }, [0.06, 0.16, 0.3, 0.5, 0.7, 1]],
  engine: ['survivor', () => { const b = t.boat(); t.away(); t.put(t.me(), b.x + 25, b.z); t.sim().parts.forEach((i) => (i.holder = -2)); t.look(b.x, b.z, { away: 7, up: 2.4, at: 0.8, angle: t.water().way + 2.2, base: 0, fov: 48 }); window.pull = setInterval(() => (t.world().engine = Math.min(0.95, t.world().engine + 0.004)), 16); }, 1.6, () => {}, STEADY],
  leaving: ['survivor', () => { clearInterval(window.pull); const b = t.boat(); t.away(); t.put(t.me(), b.x + 25, b.z); t.sim().parts.forEach((i) => (i.holder = -2)); t.world().engine = 1; t.world().sailing = 3.2; t.look(b.x, b.z, { away: 9, up: 3, at: 0.6, angle: t.water().way + 2.5, base: 0, fov: 55 }); }, 1.2, () => {}, [0.1, 0.5, 0.9, 1.2, 1.5, 1.8]],
  'totem-talk': ['survivor', () => { const o = t.open(24, -24, 8); const i = t.sim().totem; t.away(); t.put(t.me(), o.x + 14, o.z); t.sim().physics.placeItem(i.id, o.x, t.land(o.x, o.z) + 0.1, o.z); t.look(o.x, o.z, { away: 2.7, angle: 0.4, up: 0.9, at: 0.5 }); }, 1.2, () => window.game().view.speak(), STEADY],
  'totem-fed': ['survivor', () => { const o = t.open(24, -24, 8); const i = t.sim().totem; t.away(); t.put(t.me(), o.x + 14, o.z); t.put(t.world().players[1], o.x + 1.1, o.z, -1.57, { food: 3 }); t.sim().physics.placeItem(i.id, o.x, t.land(o.x, o.z) + 0.1, o.z); t.look(o.x + 0.3, o.z, { away: 3, angle: 0.3, up: 1, at: 0.55 }); }, 1.2, () => t.tap(1, 'feed'), [0.08, 0.2, 0.32, 0.45, 0.6, 0.8]],
  'totem-starving': ['survivor', () => { const o = t.open(24, -24, 8); const i = t.sim().totem; t.away(); t.put(t.me(), o.x + 14, o.z); t.world().belly = 2; t.put(t.world().players[1], o.x, o.z, 0.3); i.holder = 1; t.world().players[1].carry = i.id; t.sim().yellClock = 1.4; t.look(o.x, o.z, { away: 3.6, angle: 0.4, up: 1.2, at: 0.9 }); }, 1.2, () => {}, [0.25, 0.4, 0.6, 0.85, 1.3, 1.7]],
  down: ['survivor', () => { const o = t.open(24, -24, 8); t.away(); t.world().belly = 60; t.put(t.me(), o.x + 14, o.z); t.put(t.world().players[1], o.x, o.z, 1.2, { status: 'down', bleed: 25, hp: 0, carry: -1 }); t.look(o.x, o.z, { away: 4.4, angle: 0.3, up: 1.4, at: 0.6 }); }, 1.4, () => {}, [0.1, 0.3, 0.5, 0.7, 0.9, 1.1]],
  help: ['survivor', () => { const o = t.open(24, -24, 8); t.away(); const [, a, b] = t.world().players.filter((p) => p.role !== 'killer'); t.put(t.me(), o.x + 14, o.z); t.put(a, o.x, o.z, 1.2, { status: 'down', bleed: 25, hp: 0 }); t.put(b, o.x + 1.1, o.z, -1.57); t.keys(b.id, { use: true }); t.look(o.x + 0.3, o.z, { away: 4.6, angle: 0.3, up: 1.4, at: 0.7 }); }, 1.3, () => {}, [0.2, 1, 1.8, 2.25, 2.45, 2.8]],
  ghost: ['survivor', () => { const o = t.open(24, -24, 8); t.away(); t.me().status = 'ghost'; t.put(t.me(), o.x + 9, o.z); t.put(t.world().players[1], o.x, o.z, 0.6, { status: 'down', bleed: 0.5 }); t.look(o.x, o.z, { away: 4.6, angle: 0.3, up: 1.4, at: 1 }); }, 0.2, () => {}, [0.4, 0.6, 0.8, 1.1, 1.6, 2.4]],
  killer: ['survivor', () => { const o = t.open(24, -24, 8); const k = t.sim().killer; t.away(); t.world().killerWait = 0; t.put(t.me(), o.x + 14, o.z); t.put(k, o.x + 1, o.z - 3.5, 0.25); t.keys(k.id, { mx: 0.05, mz: 0.45 }); t.look(o.x, o.z, { away: 6.4, up: 1.7, at: 1.2, angle: 0.25, fov: 46 }); }, 1.4, () => {}, [0.1, 0.5, 0.9, 1.3, 1.7, 2.1]],
  'hide-bush': ['survivor', () => { const d = window.game().decor.find((d) => d.kind === 'bush'); t.away(); t.put(t.me(), d.x + 14, d.z); t.put(t.world().players[1], d.x + 1.2, d.z, -1.57); t.look(d.x, d.z, { away: 4.4, up: 1.5, at: 0.7, angle: 0.5, base: d.y }); }, 0.8, () => t.tap(1, 'tapUse'), [0.06, 0.18, 0.32, 0.5, 0.75, 1.1]],
  volcano: ['survivor', () => { const v = t.place('volcano'); t.away(); t.put(t.me(), v.x + 60, v.z); t.look(v.x, v.z, { away: 60, up: 14, at: 10, angle: Math.atan2(-v.x, -v.z), fov: 60, base: 12 }); }, 9, () => {}, [0.1, 0.8, 1.5, 2.2, 2.9, 3.6]],
  lava: ['survivor', () => { const v = t.place('volcano'); t.away(); t.put(t.me(), v.x + 30, v.z); t.look(v.x, v.z, { away: 6.5, up: 3.4, at: 0.2, angle: 0.4, fov: 55 }); }, 3, () => {}, STEADY],
  'blood-moon': ['survivor', () => { const c = t.place('camp'); t.away(); t.put(t.me(), c.x + 9, c.z + 9); t.aim(-2.36); }, 0.8, () => { t.world().bloodMoon = true; }, [0.3, 0.7, 1.1, 1.6, 2.4, 4]],
  'fp-camp': ['survivor', () => { const c = t.place('camp'); t.away(); t.put(t.me(), c.x + 4, c.z + 4); t.aim(-2.36); }, 3, () => {}, STEADY],
  'fp-punch': ['survivor', () => { const o = t.open(24, -24, 8); t.away(); t.put(t.me(), o.x, o.z); t.aim(0); t.put(t.world().players[1], o.x, o.z + 1.3, 3.14); }, 0.8, () => t.tap(0, 'act'), [0.04, 0.09, 0.15, 0.22, 0.32, 0.5]],
  'fp-hurt': ['survivor', () => { const o = t.open(24, -24, 8); const k = t.sim().killer; t.away(); t.put(t.me(), o.x, o.z); t.aim(0); t.world().killerWait = 0; t.put(k, o.x, o.z + 2, 3.14); }, 0.8, () => t.tap(t.sim().killer.id, 'act'), [0.32, 0.38, 0.45, 0.55, 0.7, 1]],
  'fp-take': ['survivor', () => { const o = t.open(24, -24, 8); t.away(); t.put(t.me(), o.x, o.z); t.aim(0, 0.35); const i = t.sim().parts[2]; t.sim().physics.placeItem(i.id, o.x, t.land(o.x, o.z) + 0.3, o.z + 1.5); }, 0.8, () => t.tap(0, 'tapUse'), [0.06, 0.16, 0.26, 0.38, 0.5, 0.7]],
  'fp-land': ['survivor', () => { const o = t.open(24, -24, 8); t.away(); t.put(t.me(), o.x, o.z); t.aim(0, 0.3); }, 0.8, () => { t.me().y += 3.4; t.me().grounded = false; }, [0.5, 0.56, 0.64, 0.74, 0.88, 1.1]],
  'fp-dive': ['survivor', () => { const o = t.open(t.place('dock').x, t.place('dock').z, 9, 'sand'); t.away(); t.put(t.me(), o.x - 5, o.z); t.aim(1.57, 0.12); }, 0.6, () => { t.keys(0, { mx: 1, sprint: true }); setTimeout(() => t.keys(0, { mx: 1, sprint: true, jump: true }), 300); setTimeout(() => t.keys(0, { mx: 1, sprint: true }), 380); setTimeout(() => t.keys(0, { mx: 1, sprint: true, jump: true }), 560); }, [0.62, 0.75, 0.9, 1.05, 1.2, 1.4]],
  'fp-feed': ['survivor', () => { const o = t.open(24, -24, 8); t.away(); const i = t.sim().totem; t.put(t.me(), o.x, o.z, 0, { food: 3 }); t.aim(0); i.holder = 0; t.me().carry = i.id; }, 0.8, () => t.tap(0, 'feed'), [0.08, 0.2, 0.32, 0.45, 0.6, 0.8]],
  'fp-killer': ['killer', () => { const o = t.open(24, -24, 8); t.world().killerWait = 0; t.away(); t.put(t.me(), o.x, o.z); t.aim(0); t.put(t.world().players[1], o.x, o.z + 2.2, 3.14); }, 0.8, () => t.tap(0, 'act'), [0.31, 0.37, 0.44, 0.55, 0.7, 1]],
  win: ['survivor', () => { const b = t.boat(); t.away(); const y = window.game().view.boat.rotation.y; const p = t.me(); t.put(p, b.x - Math.cos(y) * 2.6, b.z + Math.sin(y) * 2.6, y, { y: 1.3 }); t.aim(y); t.sim().parts.forEach((i) => (i.holder = -2)); t.world().engine = 1; t.world().sailing = 0.4; }, 0, () => {}, [2, 4, 6, 8, 10, 13]],
  lose: ['survivor', () => { const o = t.open(24, -24, 8); t.away(); t.put(t.me(), o.x, o.z); t.world().players.forEach((p) => p.role !== 'killer' && (p.status = 'ghost')); }, 0, () => {}, [2, 4, 6, 8, 10, 13]],
};
if (args.includes('--list')) {
  console.log([...Object.keys(SCENES), 'cost'].join('\n'));
  process.exit(0);
}

const out = resolve(opt('out', 'out'));
mkdirSync(out, { recursive: true });
let dist = opt('dist');
let temp;
if (!dist) {
  temp = dist = mkdtempSync(join(tmpdir(), 'totem-effects-'));
  const r = spawnSync('npx', ['vite', 'build', '--outDir', dist, '--emptyOutDir', '--logLevel', 'error'], { encoding: 'utf8' });
  if (r.status) { console.log('BUILD FAILED', r.stdout, r.stderr); process.exit(1); }
}
const url = await serve(dist);
const phone = args.includes('--phone');
const given = args.filter((a, i) => !a.startsWith('--') && !['--out', '--map', '--dist'].includes(args[i - 1])).join(',').split(',').filter(Boolean);
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=vulkan', '--enable-features=Vulkan', '--ignore-gpu-blocklist', '--mute-audio'] });

async function playing(role) {
  const context = await browser.newContext(phone ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { viewport: { width: 1200, height: 675 } });
  const page = await context.newPage();
  page.on('pageerror', (e) => console.log('PAGE ERROR', e.stack?.slice(0, 700)));
  page.on('console', (m) => m.type() === 'error' && console.log('console', m.text().slice(0, 1500)));
  await page.goto(`${url}/?test&map=${opt('map', '7')}&seed=3`);
  await page.waitForFunction(() => window.game);
  await page.waitForTimeout(1200);
  await page.evaluate(() => document.getElementById('practice').click());
  await page.evaluate((r) => document.querySelector(`[data-role=${r}]`).click(), role);
  await page.waitForFunction(() => window.game().session?.world.phase === 'reveal' && window.game().view.ready, null, { timeout: 90000 });
  await page.waitForTimeout(700);
  await page.evaluate(() => { window.game().session.game.world.time = 7; });
  await page.waitForFunction(() => window.game().session.world.phase === 'play', null, { timeout: 30000 });
  await page.evaluate(helpers);
  return page;
}

const pages = {};
for (const name of given.length ? given : Object.keys(SCENES)) {
  try {
    if (name === 'cost') {
      const page = await playing('survivor');
      await page.evaluate(() => { const c = t.place('camp'); t.world().bloodMoon = true; t.put(t.me(), c.x + 5, c.z + 5); t.aim(-2.36); t.world().players.forEach((p, i) => { if (i) { t.put(p, c.x + Math.sin(i) * 3, c.z + Math.cos(i) * 3); t.keys(p.id, { mx: Math.sin(i * 2), mz: Math.cos(i * 2), sprint: true }); } }); });
      await page.waitForTimeout(3000);
      const r = await page.evaluate(async () => {
        const { view } = window.game();
        const fx = view.effects;
        const update = fx.update.bind(fx);
        const spent = [];
        fx.update = (...a) => { const s = performance.now(); update(...a); spent.push(performance.now() - s); };
        const frames = (ms) => new Promise((done) => { let n = 0; const from = performance.now(); const f = () => { n++; performance.now() - from > ms ? done(ms / n) : requestAnimationFrame(f); }; requestAnimationFrame(f); });
        // Back and forth, because other work comes and goes on this machine.
        const on = [], off = [];
        for (let i = 0; i < 5; i++) { fx.mesh.visible = true; on.push(await frames(1200)); fx.mesh.visible = false; off.push(await frames(1200)); }
        fx.mesh.visible = true;
        const mid = (l) => l.sort((a, b) => a - b)[Math.floor(l.length / 2)];
        return { 'script ms': mid(spent), 'script p99': spent[Math.floor(spent.length * 0.99)], 'frame with': mid(on), 'frame without': mid(off), born: fx.dots.born / fx.dots.now, ...view.stats };
      });
      console.log('cost', JSON.stringify(r));
      await page.context().close();
      continue;
    }
    if (!SCENES[name]) { console.log('no such scene', name); continue; }
    const [role, setup, settle, then, at] = SCENES[name];
    const page = pages[role] ?? (pages[role] = await playing(role));
    await page.evaluate((free) => { t.reset(); document.getElementById('hud').style.opacity = free ? 0 : 1; }, !name.startsWith('fp-'));
    await page.evaluate(`(${setup})()`);
    await page.waitForTimeout(settle * 1000);
    const film = page.evaluate(`t.film(${JSON.stringify(at)}, ${then})`);
    writeFileSync(join(out, `${name}${phone ? '-phone' : ''}.jpg`), Buffer.from((await film).split(',')[1], 'base64'));
    console.log('saved', join(out, `${name}${phone ? '-phone' : ''}.jpg`));
    // These end the match, or leave the island red.
    if (['win', 'lose', 'blood-moon', 'ghost', 'boo', 'leaving'].includes(name)) {
      delete pages[role];
      await page.context().close();
    }
  } catch (e) { console.log('FAILED', name, e.message.slice(0, 500)); }
}
await browser.close();
if (temp) rmSync(temp, { recursive: true, force: true });
process.exit(0);
