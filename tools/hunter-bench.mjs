/**
 * Matches with a stand-in for a person as the killer (tools/person-killer.ts) against computer survivors.
 *   ~/.local/share/totem-climb/cpu-turn node tools/hunter-bench.mjs [--n 30] [--players 5] [--src dir/with/src] [--deaf] [--jobs 5]
 * --deaf plays rules without src/sim/prowl.ts, or as somebody who never stands still to listen.
 */
import { existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

const LOOKS = ['fisherman', 'clown', 'hermit'];
async function play({ bundle, deaf, seed, players }) {
  const sim = await import(bundle);
  await sim.physicsReady;
  const { Game, Bots, PersonKiller, dist, didWin } = sim;
  const seats = Array.from({ length: players }, (_, i) => ({ name: `P${i}`, bot: i > 0, look: i, wants: i ? undefined : 'killer' }));
  const game = new Game(seats, seed);
  // Nobody has to load anything, so the match does not stand still for them.
  for (const p of game.world.players) p.here = true;
  const w = game.world;
  w.killerLook = LOOKS[seed % 3];
  const bots = new Bots(game, seed);
  const k = w.players[0];
  const me = new PersonKiller(game, bots, k, sim.makeRng(seed + 77), deaf ? undefined : sim.prowl);
  const r = { look: w.killerLook, sight: 0, hit: 0, down: 0, hits: 0, downs: 0, swings: 0, empty: 0, tears: 0, trick: 0 };
  const hp = w.players.map((p) => p.hp);
  let last = 6, trick = 0;
  // Where the time goes between seeing somebody and hitting them, and how each chase ends.
  const where = {}, chases = [];
  let chase, hits = 0, misses = 0, swings = k.swings, stunned = false;
  // Who or what puts him on the ground, and how far off that somebody was. The rules' own `floor` tells.
  const falls = [], after = {};
  let before = 'never met';
  const floor = game.floor.bind(game);
  game.floor = (p, ...more) => {
    if (p === k) {
      const by = /at (?:Game|_?Game\d*)\.(\w+)/g, names = [...(new Error().stack ?? '').matchAll(by)].map((m) => m[1]).filter((n) => n !== 'floor');
      const q = w.players.filter((o) => o !== k && o.status === 'up').sort((a, b) => dist(a, k) - dist(b, k))[0];
      falls.push({ why: names[0] ?? '?', in: names[1] ?? '', seen: !!q && visible(q), far: q ? dist(q, k) : 99 });
    }
    return floor(p, ...more);
  };
  const visible = (q) => q !== k && q.status === 'up' && q.hiding < 0 && dist(q, k) < 24 && sim.clearLine(k, q) && Math.cos(Math.atan2(q.x - k.x, q.z - k.z) - k.aim) > 0.6;
  const watch = () => {
    if (w.killerWait > 0) return;
    const seen = w.players.filter(visible).sort((a, b) => dist(a, k) - dist(b, k))[0];
    const d = seen ? dist(seen, k) : 99;
    const hurt = r.hits > hits;
    const swung = k.swings > swings;
    hits = r.hits; swings = k.swings;
    if (!r.hit || hurt) {
      const what = k.limp > 0 || k.stun > 0 ? 'floored' : !seen ? 'unseen' : k.load < 0.6 ? 'after a miss' : seen.safe > 0 ? 'prey is safe' : d < 3 ? 'in reach' : d < 8 ? '3-8 m' : '8-24 m';
      if (r.sight && !r.hit) where[what] = (where[what] ?? 0) + sim.TICK;
      if (r.sight && !r.hit && what === 'unseen') after[before] = (after[before] ?? 0) + sim.TICK;
    }
    if (!chase && seen && d < 14 && k.limp <= 0) chase = { from: w.time, near: d, misses: 0, gone: 0, tired: 0, gap: 0, n: 0, speed: 0, run: 0 };
    if (!chase) return;
    if (seen) { chase.gone = 0; chase.near = Math.min(chase.near, d); chase.n++; chase.speed += seen.speed; chase.run += k.speed; chase.tired += k.tired ? 1 : 0; chase.prey = seen.stamina; } else chase.gone += sim.TICK;
    if (swung && !hurt) chase.misses++;
    const end = hurt ? 'hit' : k.limp > 0 ? 'floored' : chase.gone > 4 ? (chase.near < 3 ? 'lost, was in reach' : chase.near < 6 ? 'lost, got to 3-6 m' : 'lost, never near') : '';
    if (end) { before = end; chases.push({ end, first: !r.hit || hurt && r.hits === 1, long: w.time - chase.from - chase.gone, near: chase.near, misses: chase.misses, tired: chase.tired / Math.max(1, chase.n), prey: chase.prey, prSpeed: chase.speed / Math.max(1, chase.n), speed: chase.run / Math.max(1, chase.n), stamina: k.stamina }); chase = undefined; }
  };
  while (w.phase !== 'over' && w.time < 1200) {
    for (const p of w.players) game.drive(p, p === k ? me.think() : bots.think(p));
    const fitted = game.parts.filter((i) => i.holder === sim.IN_BOAT).length;
    game.step();
    for (const e of game.events) { bots.hear(e); me.hear(e); }
    game.events = [];
    if (w.phase === 'reveal') continue;
    const live = () => { r.empty = Math.max(r.empty, w.time - last); last = w.time; };
    if (k.trick >= 35 && trick < 5) r.tears++;
    if (k.trick > trick + 5) { r.trick++; live(); }
    trick = k.trick;
    void fitted;
    for (const q of w.players) {
      if (q === k) continue;
      if (q.status === 'up' && q.hiding < 0 && dist(q, k) < 18 && sim.clearLine(k, q) && Math.cos(Math.atan2(q.x - k.x, q.z - k.z) - k.aim) > 0.75) { r.sight ||= w.time - 6; live(); }
      if (q.hp < hp[q.id]) { r.hits++; r.hit ||= w.time - 6; live(); if (q.hp <= 0) { r.downs++; r.down ||= w.time - 6; } }
      hp[q.id] = q.hp;
    }
    watch();
  }
  r.empty = Math.max(r.empty, w.time - last);
  const crew = w.players.filter((p) => p.role === 'survivor');
  const out = { ...r, where, chases, falls, after, seed, time: w.time - 6, won: didWin(k, w.players), away: crew.filter((p) => p.status === 'escaped').length, crew: crew.length };
  game.physics.free();
  return out;
}

if (!isMainThread) parentPort.on('message', async (job) => parentPort.postMessage(await play({ ...workerData, ...job })));
else {
  const args = process.argv.slice(2);
  const opt = (name, other) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : other);
  const root = resolve(new URL('..', import.meta.url).pathname);
  const src = resolve(opt('src', join(root, 'src')));
  const tmp = mkdtempSync(join(tmpdir(), 'totem-hbench-'));
  const has = existsSync(join(src, 'sim/prowl.ts'));
  writeFileSync(join(tmp, 'entry.ts'), [...['game', 'bots', 'island', 'physics'].map((f) => `export * from '${src}/sim/${f}';`), `export * from '${root}/tools/person-killer';`, has ? `export * as prowl from '${src}/sim/prowl';` : 'export const prowl = undefined;'].join('\n'));
  const { build } = await import('rolldown');
  // The stand-in is always today's, the rules may be older ones.
  const swap = { name: 'swap', resolveId: (id, from) => (from?.endsWith('person-killer.ts') && id.startsWith('../src/') ? join(src, `${id.slice(7)}.ts`) : null) };
  await build({ input: join(tmp, 'entry.ts'), platform: 'node', logLevel: 'warn', plugins: [swap], resolve: { modules: [join(root, 'node_modules')] }, output: { file: join(tmp, 'sim.mjs'), format: 'esm', codeSplitting: false } });
  const base = { bundle: join(tmp, 'sim.mjs'), deaf: args.includes('--deaf') || !has };
  const queue = Array.from({ length: Number(opt('n', 30)) }, (_, i) => ({ seed: 100 + i, players: Number(opt('players', 5)) }));
  const done = [];
  await Promise.all(Array.from({ length: Math.min(queue.length, Number(opt('jobs', 5))) }, () => new Promise((ok, no) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: base });
    const next = () => (queue.length ? worker.postMessage(queue.shift()) : worker.terminate().then(ok));
    worker.on('message', (r) => (done.push(r), next()));
    worker.on('error', no);
    next();
  })));
  const mid = (list) => Math.round([...list].sort((a, b) => a - b)[Math.floor(list.length / 2)] ?? 0);
  const mean = (list) => (list.reduce((a, b) => a + b, 0) / list.length).toFixed(1);
  const row = (list) => ({ n: list.length, won: `${Math.round((100 * list.filter((r) => r.won).length) / list.length)}%`, minutes: (mid(list.map((r) => r.time)) / 60).toFixed(1), sight: mid(list.map((r) => r.sight || r.time)), hit: mid(list.map((r) => r.hit || r.time)), down: mid(list.map((r) => r.down || r.time)), empty: mid(list.map((r) => r.empty)), hits: mean(list.map((r) => r.hits)), downs: mean(list.map((r) => r.downs)), tricks: mean(list.map((r) => r.trick)), tears: mean(list.map((r) => r.tears)) });
  console.table({ all: row(done), ...Object.fromEntries(LOOKS.map((l) => [l, row(done.filter((r) => r.look === l))])) });
  if (args.includes('--where')) {
    const sum = {};
    for (const r of done) for (const [k, v] of Object.entries(r.where)) sum[k] = (sum[k] ?? 0) + v / done.length;
    console.log('Seconds between first sight and first hit, mean of a match:', Object.fromEntries(Object.entries(sum).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, Number(v.toFixed(1))])));
    const ends = (list) => { const n = {}; for (const c of list) (n[c.end] ??= []).push(c); const m = (l, f) => Number((l.reduce((a, c) => a + f(c), 0) / l.length).toFixed(1)); return Object.fromEntries(Object.entries(n).sort((a, b) => b[1].length - a[1].length).map(([k, l]) => [k, { chases: (l.length / done.length).toFixed(1), share: `${Math.round((100 * l.length) / list.length)}%`, seconds: m(l, (c) => c.long), nearest: m(l, (c) => c.near), misses: m(l, (c) => c.misses), 'he tired': `${Math.round(100 * m(l, (c) => c.tired))}%`, 'his run': m(l, (c) => c.speed), 'prey run': m(l, (c) => c.prSpeed), 'his breath left': m(l, (c) => c.stamina), 'prey breath left': m(l, (c) => c.prey ?? 0) }])); };
    const late = {};
    for (const r of done) for (const [k, v] of Object.entries(r.after)) late[k] = Number(((late[k] ?? 0) + v / done.length).toFixed(1));
    console.log('Of that with nobody in view, by how the chase before it ended:', late);
    const by = {};
    for (const f of done.flatMap((r) => r.falls)) { const o = (by[`${f.why} < ${f.in}`] ??= { match: 0, seen: 0, far: 0, n: 0 }); o.n++; o.match += 1 / done.length; o.seen += f.seen ? 1 : 0; o.far += f.far; }
    console.log('Put on the ground, per match:'); console.table(Object.fromEntries(Object.entries(by).map(([k, o]) => [k, { match: o.match.toFixed(1), 'nearest in his view': `${Math.round((100 * o.seen) / o.n)}%`, metres: (o.far / o.n).toFixed(1) }])));
    console.log('Before the first hit only:'); console.table(ends(done.flatMap((r) => r.chases.filter((c) => c.first))));
    console.log('Chases (somebody in view within 14 m), per match:'); console.table(ends(done.flatMap((r) => r.chases)));
    for (const l of LOOKS) { console.log(l); console.table(ends(done.filter((r) => r.look === l).flatMap((r) => r.chases))); }
  }
  process.exit();
}
