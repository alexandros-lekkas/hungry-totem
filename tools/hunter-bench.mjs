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
  const w = game.world;
  w.killerLook = LOOKS[seed % 3];
  const bots = new Bots(game, seed);
  const k = w.players[0];
  const me = new PersonKiller(game, bots, k, sim.makeRng(seed + 77), deaf ? undefined : sim.prowl);
  const r = { look: w.killerLook, sight: 0, hit: 0, down: 0, hits: 0, downs: 0, swings: 0, empty: 0, tears: 0, trick: 0 };
  const hp = w.players.map((p) => p.hp);
  let last = 6, trick = 0;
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
  }
  r.empty = Math.max(r.empty, w.time - last);
  const crew = w.players.filter((p) => p.role === 'survivor');
  const out = { ...r, seed, time: w.time - 6, won: didWin(k, w.players), away: crew.filter((p) => p.status === 'escaped').length, crew: crew.length };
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
  process.exit();
}
