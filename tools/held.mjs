/**
 * Films what you hold in the real game, frame by frame, so a slow computer gives the same pictures as a fast one.
 *   node tools/held.mjs [take,take,...] [--out dir] [--shapes desk,phone,side,wide] [--dist dir] [--stills] [--third] [--map 7] [--look 0]
 * A take gives a looping GIF, a strip of frames and one still. --list prints the takes. --stills skips the GIFs and strips.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { helpers } from './helpers.mjs';
import { serve } from './serve.mjs';

const args = process.argv.slice(2);
const opt = (name, other) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : other);
if (!process.env.SHOOT_LOCKED && !args.includes('--list')) {
  // Waits for a place on the graphics card, and for it to be cool.
  const turn = join(process.env.HOME, '.local/share/totem-climb/gpu-turn');
  process.exit(spawnSync(turn, [process.execPath, ...process.argv.slice(1)], { stdio: 'inherit' }).status ?? 1);
}

/** Runs in the page before each frame. `f` counts frames of 1/30 s, `c` is the controls, `p` is you, `on(key)` and `tap(key)` press keys. */
const KILLERS = { hermit: 5, clown: 6, fisherman: 3 };
const camp = 'const o = t.place("camp"); t.put(p, o.x + 9, o.z + 9); t.aim(-2.36);';
const clear = 'const o = t.open(0, 0, 5); t.put(p, o.x, o.z); t.aim(0.6);';
/** The longest clear, flat run near the middle, so walking takes do not end in a tree. */
const lane = `let best = { n: -1 }; const { land, decor } = window.game();
  for (let x = -40; x <= 40; x += 4) for (let z = -40; z <= 40; z += 4) for (let a = 0; a < 6.28; a += 0.52) {
    let n = 0; for (; n < 22; n++) { const [px, pz] = [x + Math.sin(a) * n, z + Math.cos(a) * n]; const h = land(px, pz); if (h < 0.7 || Math.abs(land(px + Math.sin(a), pz + Math.cos(a)) - h) > 0.22 || decor.some((d) => Math.abs(d.x - px) < 1.7 && Math.abs(d.z - pz) < 1.7)) break; }
    if (n > best.n) best = { n, x, z, a };
  } t.put(p, best.x, best.z); t.aim(best.a);`;
const take = (kind) => `{ const i = t.world().items.find((i) => i.kind === ${JSON.stringify(kind)}) ?? t.sim().parts[0]; i.holder = 0; p.carry = i.id; }`;
/** You with two coconuts, looking along open ground, and him `far` metres off. `stay(right, ahead, speed)` keeps him somewhere. */
const foe = (far) => `${lane} const way = c.yaw; p.food = 2; { const l = w.items.filter((i) => i.kind === "coconut" && !i.fake).slice(0, 2); l.forEach((i) => { t.sim().physics.takeItem(i.id); i.holder = -3; }); }
  c.first = false; localStorage.removeItem("signs"); w.killerWait = 0; window.k0 = t.sim().killer; t.sim().steady.clear(); t.sim().musket.struck = -99; window.game().view.effects.firm.until = 0; const [sx, sz] = [p.x, p.z];
  window.stay = (r, a, vr = 0, va = 0) => { const [s, o] = [Math.sin(way), Math.cos(way)]; t.put(k0, sx + s * a + o * r, sz + o * a - s * r, way + Math.PI, { vx: s * va + o * vr, vz: o * va - s * vr, speed: Math.hypot(va, vr), stun: 0, limp: 0, hp: 9 }); }; stay(0, ${far});
  window.onto = (r = 0, a = 9, up = 0) => { const l = window.game().view.eye.lead; c.yaw = way + Math.atan2(r, a) - l.yaw; c.pitch = up - l.pitch; };`;
const prey = 'const f = t.world().players.find((q) => q !== p); t.put(f, p.x + Math.sin(c.yaw) * 2.1, p.z + Math.cos(c.yaw) * 2.1, c.yaw + 3.14, { hp: 99 });';
/** In the sea, `far` metres off the land and swimming away from it. */
const sea = `let at; const { land } = window.game();
  for (let r = 40; r < 400 && !at; r += 2) for (let a = 0; a < 6.28 && !at; a += 0.26) { const [x, z] = [Math.sin(a) * r, Math.cos(a) * r]; if ([0, 4, 8, 12, 16].every((d) => land(x + Math.sin(a) * d, z + Math.cos(a) * d) < -2.2)) at = [x, z, a]; }
  t.put(p, at[0], at[1]); p.y = -1.05; p.grounded = false; t.aim(at[2] + 2.3);`;
const swing = (hit) => ['killer', `${clear} ${hit ? prey : ''}`, 'if (f === 8) tap("Click");', 52, 19];
/** On the pier, facing the sea. The boat lies 20 m out and 3.6 m to the side. `eye` films from beside the end. */
const pier = (eye) => `const [d, b] = [t.place("dock"), window.game().boat];
  const a = Math.atan2(b.x - d.x, b.z - d.z) - Math.atan(3.6 / 20);
  const at = (out, side) => [d.x + Math.sin(a) * out + Math.cos(a) * side, d.z + Math.cos(a) * out - Math.sin(a) * side];
  t.put(p, ...at(18, -0.4)); p.y = 1.25; p.grounded = true; t.aim(a, 0.12);
  window.farOut = () => (p.x - d.x) * Math.sin(a) + (p.z - d.z) * Math.cos(a);
  ${eye ? 'const [ex, ez] = at(29, -7.2), [lx, lz] = at(27, 0); window.game().view.still = { from: [ex, 1.7, ez], to: [lx, 0.7, lz], fov: 50 }; c.first = false;' : ''}`;
const runOff = 'if (f === 4) { on("KeyW"); on("ShiftLeft"); } if (!window.leapt && farOut() > 23) { window.leapt = true; tap("Space"); } if (f === 0) window.leapt = false;';
const TAKES = {
  'lantern-still': ['survivor', camp, '', 90, 30],
  'lantern-walk': ['survivor', lane, 'if (f === 0) on("KeyW");', 75, 40],
  'lantern-run': ['survivor', lane, 'if (f === 0) { on("KeyW"); on("ShiftLeft"); }', 75, 40],
  'lantern-stop': ['survivor', lane, 'if (f === 0) { on("KeyW"); on("ShiftLeft"); } if (f === 26) c.down.clear();', 75, 32],
  'lantern-turn': ['survivor', camp, 'const u = Math.max(0, Math.min(1, (f - 8) / 9)); c.yaw = -2.36 + 1.5 * u * u * (3 - 2 * u); if (f > 45) { const w = Math.min(1, (f - 45) / 9); c.yaw -= 1.5 * w * w * (3 - 2 * w); }', 78, 14],
  'lantern-look': ['survivor', camp, 'c.pitch = Math.sin(f * 0.09) * 0.8;', 70, 17],
  'lantern-jump': ['survivor', lane, 'if (f === 0) on("KeyW"); if (f === 10) tap("Space");', 60, 30],
  'lantern-away': ['survivor', camp, 'if (f === 10 || f === 40) tap("KeyL");', 70, 14],
  'lantern-wall': ['survivor', 'const d = window.game().decor.find((d) => d.kind === "palm" || d.kind === "tree" || d.kind === "jungle"); t.put(p, d.x + 1, d.z); t.aim(-1.57);', 'if (f === 0) on("KeyW");', 45, 30],
  'lantern-fear': ['survivor', camp + 'window.k0 = w.players.find((q) => q.role === "killer"); t.put(k0, p.x - 14, p.z - 14, 0, { stun: 99 });', 'k0.stun = 99; const d = Math.max(4, 16 - f * 0.18); k0.x = p.x + d; k0.z = p.z + 1;', 90, 80],
  'can-walk': ['survivor', lane + take('fuel can'), 'if (f === 0) on("KeyW");', 75, 40],
  'can-turn': ['survivor', camp + take('fuel can'), 'const u = Math.max(0, Math.min(1, (f - 8) / 9)); c.yaw = -2.36 + 1.5 * u * u * (3 - 2 * u);', 50, 14],
  'can-pick': ['survivor', camp + '{ const i = t.world().items.find((i) => i.kind === "fuel can"); t.put(i, p.x + Math.sin(c.yaw) * 1.2, p.z + Math.cos(c.yaw) * 1.2); t.sim().physics.placeItem(i.id, i.x, i.y + 0.2, i.z); }', 'if (f === 8) tap("KeyE"); if (f === 45) tap("KeyG");', 75, 13],
  'can-throw': ['survivor', camp + take('fuel can'), 'if (f === 10) tap("Click");', 50, 13],
  'battery-walk': ['survivor', lane + take('battery'), 'if (f === 0) on("KeyW");', 75, 40],
  'battery-run': ['survivor', lane + take('battery'), 'if (f === 0) { on("KeyW"); on("ShiftLeft"); }', 75, 40],
  'battery-put': ['survivor', camp + take('battery'), 'if (f === 8) tap("KeyG");', 40, 14],
  'totem-put': ['survivor', camp + '{ const i = t.sim().totem; i.holder = 0; p.carry = i.id; }', 'if (f === 8) tap("KeyG");', 40, 14],
  'coconut-walk': ['survivor', lane + 'p.lantern = false; p.food = 2;', 'if (f === 0) on("KeyW");', 75, 40],
  'coconut-run': ['survivor', lane + 'p.lantern = false; p.food = 2;', 'if (f === 0) { on("KeyW"); on("ShiftLeft"); }', 75, 40],
  // Throwing and shooting at him: what the dot, the sign and the stars say.
  'aim-still': ['survivor', foe(8), 'k0.stun = 0; stay(0, 8); onto();', 30, 20],
  'aim-far': ['survivor', foe(12), 'stay(0, 8 + f * 0.1, 0, 6.6); onto();', 30, 20],
  'aim-run': ['survivor', foe(8), 'const x = -2.4 + f * 0.11; stay(x, 8, 6.6, 0); onto(x + 3.7, 8);', 45, 22],
  'aim-floor': ['survivor', foe(6), 'onto(); if (f < 14) stay(0, 6); if (f === 8) tap("KeyF");', 80, 40],
  'gun-far': ['survivor', foe(30) + take('musket') + 't.world().items[p.carry].loaded = true;', 'stay(0, 30); onto();', 30, 20],
  'gun-sure': ['survivor', foe(12) + take('musket') + 't.world().items[p.carry].loaded = true;', 'stay(0, 12); onto();', 30, 20],
  'gun-knee': ['survivor', foe(7) + take('musket') + 't.world().items[p.carry].loaded = true;', 'onto(); if (f < 14) stay(0, 7); if (f === 6) tap("Click");', 150, 60],
  // Hit again too early, and the same later: when nothing puts him down.
  'dial-firm': ['survivor', foe(6), 'onto(); if (f < 14 || f > 64) stay(0, 6); if (f === 8 || f === 72) tap("KeyF");', 150, 95],
  'dial-firm-late': ['survivor', foe(6), 'onto(); if (f < 14 || f > 64) stay(0, 6); if (f === 8 || f === 72) tap("KeyF");', 190, 145],
  'dial-knee-late': ['survivor', foe(7) + take('musket') + 't.world().items[p.carry].loaded = true;', 'onto(); if (f < 14) stay(0, 7); if (f === 6) tap("Click");', 150, 98],
  'propeller': ['survivor', camp + take('propeller'), '', 40, 20],
  'battery': ['survivor', camp + take('battery'), '', 40, 20],
  'totem-walk': ['survivor', lane + '{ const i = t.sim().totem; i.holder = 0; p.carry = i.id; }', 'if (f === 0) on("KeyW");', 75, 40],
  'food-find': ['survivor', camp + 'p.lantern = false;', 'if (f === 8) p.food = 2; if (f === 45) tap("KeyF");', 75, 25],
  'food-throw': ['survivor', camp + 'p.food = 2;', 'if (f === 10) tap("KeyF"); if (f === 40) tap("KeyF");', 70, 12],
  'punch': ['survivor', clear + 'p.lantern = false; p.food = 0;', 'if (f === 8 || f === 24) tap("Click");', 50, 11],
  'swim': ['survivor', sea, 'if (f === 0) on("KeyW");', 100, 40],
  'swim-still': ['survivor', sea, '', 100, 40],
  'swim-can': ['survivor', sea + take('fuel can'), 'if (f === 0) on("KeyW");', 75, 40],
  'pier': ['survivor', pier(false), runOff, 120, 50],
  'pier-side': ['survivor', pier(true), runOff, 120, 50],
  'punch-lantern': ['survivor', clear + prey.replaceAll('2.1', '1.35'), 'if (f === 8 || f === 24) tap("Click");', 50, 12],
  ...Object.fromEntries(Object.keys(KILLERS).flatMap((k) => [
    [`${k}-swing`, swing(false)], [`${k}-hit`, swing(true)],
    [`${k}-walk`, ['killer', lane, 'if (f === 0) on("KeyW");', 75, 40]],
    [`${k}-still`, ['killer', clear, '', 60, 30]],
  ])),
};
if (args.includes('--list')) { console.log(Object.keys(TAKES).join('\n')); process.exit(0); }

/** A desk, a phone upright, a phone on its side, and a very wide desk. */
const SHAPES = { desk: ['', [1600, 900]], phone: ['-phone', [390, 844]], side: ['-side', [844, 390]], wide: ['-wide', [2560, 1080]] };
let [tag, size] = SHAPES.desk;
const out = resolve(opt('out', 'out'));
mkdirSync(out, { recursive: true });
const temp = mkdtempSync(join(tmpdir(), 'totem-held-'));
let dist = opt('dist');
if (!dist) {
  dist = join(temp, 'dist');
  // Vite builds one at a time, and others may be building.
  for (let n = 0; ; n++) {
    const r = spawnSync('npx', ['vite', 'build', '--outDir', dist, '--emptyOutDir', '--logLevel', 'error'], { encoding: 'utf8' });
    if (!r.status && existsSync(join(dist, 'index.html'))) break;
    if (n > 40) { console.log('BUILD FAILED', r.stdout, r.stderr); process.exit(1); }
    if (n % 8 === 0) console.log('waiting to build:', (r.stderr || r.stdout).split('\n').find((l) => /rror/.test(l)) ?? '');
    spawnSync('sleep', ['3']);
  }
}
const url = await serve(dist);
const { chromium } = createRequire('/usr/local/lib/node_modules/')('playwright');
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=vulkan', '--ignore-gpu-blocklist', '--mute-audio'] });
const given = args.filter((a, i) => !a.startsWith('--') && !['--out', '--map', '--dist', '--shapes', '--look'].includes(args[i - 1])).join(',').split(',').filter(Boolean);
const list = given.length ? given.flatMap((g) => Object.keys(TAKES).filter((k) => k === g || (g.endsWith('-') && k.startsWith(g)))) : Object.keys(TAKES);

let page;
let open = '';
let errors = 0;
async function play(role, seed) {
  if (open === `${role}${seed}${tag}`) return;
  open = `${role}${seed}${tag}`;
  const mobile = tag === '-phone' || tag === '-side';
  await page?.context().close();
  const context = await browser.newContext({ viewport: { width: size[0], height: size[1] }, ...(mobile ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}) });
  page = await context.newPage();
  page.on('pageerror', (e) => ++errors < 4 && console.log('PAGE ERROR', e.stack?.slice(0, 300)));
  // From `hold` on the game's own clock only moves when told to.
  await page.addInitScript(() => {
    const clock = performance.now.bind(performance);
    const frame = window.requestAnimationFrame.bind(window);
    let now;
    const waiting = [];
    performance.now = () => now ?? clock();
    window.requestAnimationFrame = (f) => (now === undefined ? frame(f) : waiting.push(f));
    window.film = { hold: () => (now = clock()), step: (ms) => { now += ms; waiting.splice(0).forEach((f) => f(now)); } };
  });
  await page.addInitScript((look) => localStorage.setItem('look', look), opt('look', '0'));
  await page.goto(`${url}/?test&map=${opt('map', '7')}&seed=${seed}`);
  await page.waitForFunction(() => window.game);
  await page.waitForTimeout(1200);
  await (mobile ? page.tap('#practice') : page.click('#practice'));
  await (mobile ? page.tap(`[data-role=${role}]`) : page.click(`[data-role=${role}]`));
  await page.waitForFunction(() => window.game().session?.world.phase === 'reveal' && window.game().view.ready, null, { timeout: 120000 });
  await page.waitForTimeout(500);
  await page.evaluate(() => { const w = window.game().session.game.world; w.phase === 'reveal' && (w.time = 0); });
  await page.waitForFunction(() => window.game().session.world.phase === 'play', null, { timeout: 60000 });
  await page.evaluate(helpers);
  await page.evaluate(() => {
    const { session, idleInput, studio, controls, view } = window.game();
    session.bots.think = (p) => idleInput(p.aim);
    studio.still = true;
    film.hold();
    // The resolution must not follow the speed of this computer.
    view.keepUp = () => undefined;
    window.go = () => { const w = window.game().session; for (let i = 0; i < 2; i++) { w.tick(controls.read()); film.step(1000 / 60); } };
  });
  await page.waitForTimeout(400);
}

for (const shape of opt('shapes', 'desk').split(',')) for (const name of list) {
  [tag, size] = SHAPES[shape];
  const [role, setup, act, frames, still] = TAKES[name];
  try {
    await play(role, role === 'killer' ? KILLERS[name.split('-')[0]] : 3);
    await page.evaluate(`(() => {
      const c = window.game().controls; const w = t.world(); const p = w.players[0];
      c.down.clear(); c.first = ${!args.includes('--third')}; window.game().view.still = undefined;
      w.killerWait = p.role === 'killer' ? 0 : 600;
      const o0 = t.open(0, 0, 5);
      w.players.forEach((q, i) => q !== p && t.put(q, o0.x + 60 + i * 2, o0.z + 40, 0, { hp: 3, status: 'up', limp: 0, stun: q.role === 'killer' ? 99 : 0 }));
      w.items.forEach((i) => { i.stuck = 0; if (i.holder === 0) i.holder = -1; });
      // Nothing may lie in the picture by chance, and there is food to be found.
      w.items.filter((i) => i.holder === -1).forEach((i, n) => { t.put(i, o0.x + 60 + n, o0.z + 46); t.sim().physics.placeItem(i.id, i.x, i.y + 0.2, i.z); });
      w.items.filter((i) => (i.kind === 'coconut' || i.kind === 'fish') && !i.fake).slice(0, 2).forEach((i) => { i.holder = -3; });
      Object.assign(p, { carry: -1, grip: -1, food: 0, lantern: true, stun: 0, windup: 0, cooldown: 0, limp: 0, status: 'up', hp: 3, stamina: 100 });
      ${setup}
      const on = (k) => c.down.add(k), tap = (k) => c.taps.add(k);
      for (let i = 0; i < 45; i++) go();
      window.act = (f) => { ${act} };
    })()`);
    const shots = [];
    for (let f = 0; f < frames; f++) {
      if (args.includes('--stills') && f > still) break;
      const small = args.includes('--stills') ? 0 : Math.min(960, size[0]);
      const jpg = await page.evaluate(([f, w]) => {
        act(f); go();
        if (!w) return '';
        // The picture is only there until this task ends.
        const from = window.game().view.element;
        const to = (window.small ??= document.createElement('canvas'));
        to.width = w; to.height = Math.round((w * from.height) / from.width / 2) * 2;
        to.getContext('2d').drawImage(from, 0, 0, to.width, to.height);
        return to.toDataURL('image/jpeg', 0.92).split(',')[1];
      }, [f, small]);
      if (jpg) { shots.push(join(temp, `${String(f).padStart(4, '0')}.jpg`)); writeFileSync(shots[f], Buffer.from(jpg, 'base64')); }
      if (f === still) await page.screenshot({ path: join(out, `${name}${tag}.png`) });
    }
    if (shots.length) {
      const scale = (frames > 60 ? 'fps=20,' : '') + (size[0] > size[1] ? 'scale=560:-2' : 'scale=300:-2');
      spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '30', '-i', join(temp, '%04d.jpg'), '-vf', `${scale},split[a][b];[a]palettegen=max_colors=160[p];[b][p]paletteuse=dither=bayer:bayer_scale=4`, '-loop', '0', join(out, `${name}${tag}.gif`)], { stdio: 'inherit' });
      // Swings every other frame round the blow, slower things spread out.
      const fast = /swing|hit|punch|throw/.test(name);
      const pick = fast ? shots.slice(9, 25) : Array.from({ length: 12 }, (_, i) => shots[Math.floor((i * (shots.length - 1)) / 11)]);
      spawnSync('montage', [...pick, '-resize', size[0] > size[1] ? '480x' : '220x', '-tile', '4x', '-geometry', '+3+3', '-background', 'black', join(out, `${name}${tag}-strip.jpg`)]);
      shots.forEach((s) => rmSync(s));
    }
    console.log('saved', join(out, `${name}${tag}`));
  } catch (e) {
    console.log('FAILED', name, e.message.slice(0, 500));
    open = '';
  }
}
await browser.close();
rmSync(temp, { recursive: true, force: true });
process.exit(0);
