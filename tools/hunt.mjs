/**
 * How good is the hunt? Plays bot matches and measures meetings, chases, rescues and dull stretches.
 *   node tools/matches.mjs --make /tmp/sim.mjs && node tools/hunt.mjs /tmp/sim.mjs --n 100 [--players 5] [--seed 1] [--jobs 2] [--json file]
 * Each match is added to the file as it ends. --report a.json,b.json puts runs side by side, unfinished ones too,
 * counting only matches they all have. A match is stopped after 15 minutes. Times are counted from when the killer may move.
 */
import { appendFileSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

const TICK = 1 / 60;
const LOOKS = ['fisherman', 'clown', 'hermit'];
const START = 24;

async function play({ bundle, seed, players, killer }) {
  const sim = await import(bundle);
  await sim.physicsReady;
  const { Game, Bots, didWin, dist, clearLine, nearestPlace, ON_GROUND, IN_BOAT, isPart } = sim;
  const game = new Game(Array.from({ length: players }, (_, i) => ({ name: `P${i}`, bot: true, look: i })), seed);
  const w = game.world;
  w.killerLook = killer;
  const bots = new Bots(game, seed);
  const k = game.killer;
  const m = { first: 0, meetings: 0, chases: [], downs: [], moods: {}, hits: 0, swings: 0, circles: 0, hidden: 0, found: 0, hides: 0 };
  const own = w.players.map((p) => ({ met: -99, stir: START, dull: 0, hp: p.hp, status: p.status, carry: p.carry, hiding: -1, anchor: { x: p.x, z: p.z }, since: START, circled: false, food: p.food, limp: 0, trick: 0, busy: START, strict: 0, live: START, empty: 0, why: '', states: {}, sum: 0, gaps: 0, finds: new Set(), places: new Set(), friends: new Map(), up: 0, visit: START, away: 0 }));
  const gapsBy = {};
  const warn = [];
  let heart = w.players.map(() => -1);
  /** Same rules as `dull` in matches.mjs: something happened to them. */
  const busy = (id) => {
    if (w.time < START) return;
    const o = own[id];
    o.strict = Math.max(o.strict, w.time - o.busy);
    o.busy = w.time;
    live(id);
  };
  /** A choice, a find or a threat. `far` marks our own signals (birds, his call): `near` leaves them out, so a version is not praised for making a noise. */
  const live = (id, far) => {
    if (!far && w.time >= START && id !== k.id) { const o = own[id], gap = w.time - (o.nearAt ?? START); o.near = Math.max(o.near ?? 0, gap); if (gap > 30) o.nearSum = (o.nearSum ?? 0) + gap; o.nearAt = w.time; }
    if (w.time < START || id === k.id) return;
    const o = own[id];
    const long = w.time - o.live;
    if (long > o.empty) o.empty = long;
    if (long > 45) {
      o.gaps++;
      const [state] = Object.entries(o.states).sort((a, b) => b[1] - a[1])[0] ?? ['?'];
      gapsBy[state] = (gapsBy[state] ?? 0) + long;
    }
    if (long > 30) o.sum += long;
    o.live = w.time;
    o.states = {};
  };
  let chase;
  let kLead = START, kDull = 0, kMeet = START, kAlone = 0, swings = 0, bad = false;
  const stir = (id) => {
    if (w.time < START) return;
    const o = own[id];
    o.dull = Math.max(o.dull, w.time - o.stir);
    o.stir = w.time;
  };
  const lead = () => {
    if (w.time < START) return;
    kDull = Math.max(kDull, w.time - kLead);
    kLead = w.time;
  };
  const endChase = (why) => {
    if (!chase) return;
    m.chases.push({ long: chase.last - chase.from, hits: chase.hits, why });
    chase = undefined;
  };
  while (w.phase !== 'over' && w.time < 900 + START) {
    for (const p of w.players) game.drive(p, bots.think(p));
    game.step();
    for (const e of game.events) {
      bots.hear(e);
      if (e.type === 'tip') busy(e.to);
      // They hear him in the distance.
      if (e.type === 'sound' && e.name === 'call') { m.calls = (m.calls ?? 0) + 1; for (const p of w.players) if (p !== k && p.status !== 'ghost' && dist(p, e) < sim.CALL_FAR) live(p.id, true); }
      // The totem points at them on everybody's map.
      if (e.type === 'ping' && e.why === 'reveal') for (const p of w.players) if (p !== k && p.status === 'up' && dist(p, e) < 10) { m.smelt = (m.smelt ?? 0) + 1; if (sim.TOLD) live(p.id, true); }
      if (e.type === 'sound' && e.name === 'birds') { m.birds = (m.birds ?? 0) + 1; for (const p of w.players) if (p !== k && p.status === 'up' && dist(p, e) < 11) live(p.id, true); }
      if (e.type === 'ping' && (e.why === 'reveal' || e.why === 'yell' || e.why === 'boat')) lead();
    }
    game.events = [];
    if (w.phase === 'reveal') continue;
    const brain = bots.mind(k.id);
    const mood = brain?.mood ?? '-';
    if (w.killerWait <= 0) m.moods[mood] = (m.moods[mood] ?? 0) + TICK;
    if (k.swings !== swings) (swings = k.swings), m.swings++;
    // One chase is one victim, with gaps of under 4 seconds joined up.
    if (mood === 'chase' || mood === 'gloat') {
      if (chase && chase.id !== brain.target) endChase('other');
      chase ??= { id: brain.target, from: w.time, hits: 0 };
      chase.last = w.time;
    } else if (chase && w.time - chase.last > 4) endChase('lost');
    for (const p of w.players) {
      const o = own[p.id];
      if (p.hp < o.hp && p !== k) {
        m.hits++;
        if (heart[p.id] >= 0 && w.time - o.met > 0.01) warn.push(w.time - heart[p.id]);
        if (chase?.id === p.id) chase.hits++;
        if (o.hiding >= 0) m.found++;
      }
      if (p.hp < o.hp || p.status !== o.status || p.carry !== o.carry || p.hiding !== o.hiding || p.hold > 0.5 || p.food !== o.food || (p.limp > 0 && o.limp <= 0)) busy(p.id);
      if (p.trick > o.trick) live(p.id);
      if (p.hp !== o.hp || p.status !== o.status || p.carry !== o.carry || p.hiding !== o.hiding || p.hold > 0.5) stir(p.id);
      if (p.status !== o.status) {
        if (p.status === 'down') {
          const free = w.players.filter((q) => q !== p && q !== k && q.role === 'survivor' && q.status === 'up').map((q) => dist(p, q));
          m.downs.push({ id: p.id, at: w.time, friend: free.length ? Math.min(...free) : -1, helped: false, long: 40 });
          if (chase?.id === p.id) endChase('down');
        } else if (o.status === 'down') {
          const d = m.downs.findLast((x) => x.id === p.id);
          if (p.status === 'up') d.helped = true;
          d.long = w.time - d.at;
        }
      }
      if (p.hiding >= 0 && o.hiding < 0) m.hides++;
      Object.assign(o, { hp: p.hp, status: p.status, carry: p.carry, hiding: p.hiding, food: p.food, limp: p.limp, trick: p.trick });
      if (p === k || p.status === 'escaped') continue;
      if (p.status === 'ghost') {
        o.stir = o.busy = o.nearAt = o.live = o.visit = w.time;
        continue;
      }
      const d = dist(p, k);
      const thing = w.items[p.carry];
      const state = p.status !== 'up' ? p.status : thing && isPart(thing) ? 'carrying' : p.hiding >= 0 ? 'hiding' : dist(p, sim.BOAT) < 14 ? 'at the boat' : w.sailing > 0 || game.boatReady() ? 'to the boat' : p.speed < 0.5 ? 'standing' : 'searching';
      o.states[state] = (o.states[state] ?? 0) + 1;
      if (w.time > START && p.status === 'up') o.up += TICK;
      if (Math.round(w.time * 60) % 15 === 0 && p.status === 'up') {
        for (const i of w.items) {
          if (i.holder !== ON_GROUND || o.finds.has(i.id) || dist(i, p) > (isPart(i) ? 20 : 10) || !clearLine(p, i)) continue;
          o.finds.add(i.id);
          live(p.id);
        }
        const place = nearestPlace(p);
        if (dist(p, place) < Math.max(12, place.flat) && !o.places.has(place)) o.places.add(place), live(p.id);
        for (const n of w.nests ?? []) {
          // The first shining mark of a trail.
          if (o.finds.has(`n${n.item}`) || n.went !== undefined || dist(n, p) > 60) continue;
          if (sim.clues && sim.clues(n).some((c) => c.way < 8 && dist(c, p) < 9 && bots.sees(p, c, 9, 0.9))) o.finds.add(`n${n.item}`), live(p.id);
        }
        if (thing && isPart(thing) && dist(p, sim.BOAT) < 25) busy(p.id);
      }
      if (w.killerWait <= 0 && p.status === 'up') {
        if (d < 22) live(p.id), (o.away = Math.max(o.away, w.time - o.visit)), (o.visit = w.time);
        // He stands there in the mist, and they see him.
        else if (d < 34 && Math.round(w.time * 60) % 15 === 0 && bots.sees(p, k, 34, 0.7)) live(p.id);
        if (p.hiding >= 0 ? d < 13 : d < 13 && clearLine(k, p)) busy(p.id);
        // How long the heart beats before he strikes.
        if (d < 22) { if (heart[p.id] < 0) heart[p.id] = w.time; } else if (d > 26) heart[p.id] = -1;
      }
      if (w.killerWait <= 0 && p.status === 'up') {
        if (d < 22) stir(p.id);
        if (p.hiding < 0 && d < 18 && clearLine(k, p)) {
          m.first ||= w.time;
          if (w.time - o.met > 10) m.meetings++;
          o.met = w.time;
          lead();
          kAlone = Math.max(kAlone, w.time - kMeet);
          kMeet = w.time;
        }
      }
      // Company counts, once in a while.
      if (Math.floor(w.time) % 25 === 0 && w.players.some((q) => q !== p && q !== k && q.status !== 'ghost' && dist(p, q) < 9)) stir(p.id);
      // Going round in circles: a minute inside 12 m, up, not hiding, not at the boat, nothing to do with the hands.
      if (p.hiding >= 0 || p.status !== 'up' || p.hold > 0 || dist(p, sim.BOAT) < 25 || dist(p, o.anchor) > 12) Object.assign(o, { anchor: { x: p.x, z: p.z }, since: w.time, circled: false });
      else if (w.time - o.since > 60 && !o.circled) (o.circled = true), m.circles++;
    }
  }
  bad = w.phase !== 'over';
  endChase('end');
  w.players.forEach((p) => p.status !== 'ghost' && p.status !== 'escaped' && (stir(p.id), busy(p.id), (own[p.id].away = Math.max(own[p.id].away, w.time - own[p.id].visit))));
  lead();
  kAlone = Math.max(kAlone, w.time - kMeet);
  const crew = w.players.filter((p) => p.role === 'survivor');
  const out = {
    ...m, seed, players, look: killer, long: w.time - START, bad, away: crew.filter((p) => p.status === 'escaped').length, crew: crew.length,
    killerWon: didWin(k, w.players), gapsBy, warn, emptyNear: own.filter((_, i) => i !== k.id).map((o) => o.near ?? o.empty), strict: own.filter((_, i) => i !== k.id).map((o) => o.strict), empty: own.filter((_, i) => i !== k.id).map((o) => o.empty), unseen: own.filter((_, i) => i !== k.id).map((o) => o.away), emptyShare: own.filter((_, i) => i !== k.id).map((o) => o.sum / Math.max(o.up, 1)), nearShare: own.filter((_, i) => i !== k.id).map((o) => (o.nearSum ?? 0) / Math.max(o.up, 1)), dull: own.filter((_, i) => i !== k.id).map((o) => o.dull), kDull, kAlone, fitted: w.items.filter((i) => isPart(i) && i.holder === IN_BOAT).length,
  };
  game.physics.free();
  return out;
}

const arg = (name, or) => (process.argv.includes(`--${name}`) ? process.argv[process.argv.indexOf(`--${name}`) + 1] : or);
if (!isMainThread) {
  parentPort.on('message', async (job) => parentPort.postMessage(await play({ ...workerData, ...job })));
} else if (arg('report')) {
  const rows = {};
  const runs = arg('report').split(',').map((f) => [f.split('/').at(-1).replace('.json', ''), load(f)]);
  const both = (r) => runs.every(([, list]) => list.some((q) => q.seed === r.seed && q.players === r.players));
  for (const [name, list] of runs) rows[name] = row(list.filter(both));
  show(rows);
} else {
  const players = arg('players', '5,8').split(',').map(Number);
  const jobs = Array.from({ length: Number(arg('n', 100)) }, (_, i) => ({ seed: Number(arg('seed', 1)) + i, players: players[i % players.length], killer: arg('killer') ?? LOOKS[Math.floor(i / players.length) % 3] }));
  const done = [];
  await Promise.all(Array.from({ length: Number(arg('jobs', 2)) }, () => new Promise((ok, no) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: { bundle: resolve(process.argv[2]) } });
    const next = () => (jobs.length ? worker.postMessage(jobs.shift()) : worker.terminate().then(ok));
    worker.on('message', (r) => (done.push(r), arg('json') && appendFileSync(arg('json'), `${JSON.stringify(r)}\n`), next()));
    worker.on('error', no);
    next();
  })));
  const rows = { all: row(done) };
  for (const n of players) rows[`${n} players`] = row(done.filter((r) => r.players === n));
  for (const look of LOOKS) rows[look] = row(done.filter((r) => r.look === look));
  show(rows);
}

function load(file) {
  return readFileSync(file, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
}

function show(rows) {
  const names = Object.keys(rows);
  const width = Math.max(12, ...names.map((n) => n.length + 2));
  console.log(' '.repeat(34) + names.map((n) => n.padStart(width)).join(''));
  for (const key of Object.keys(rows[names[0]])) console.log(key.padEnd(34) + names.map((n) => String(rows[n][key]).padStart(width)).join(''));
}

function row(list) {
  if (!list.length) return {};
  const at = (xs, q) => Math.round([...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(xs.length * q))] ?? 0);
  const spread = (xs) => `${at(xs, 0.1)}/${at(xs, 0.5)}/${at(xs, 0.9)}`;
  const mean = (f) => (list.reduce((n, r) => n + f(r), 0) / list.length).toFixed(1);
  const pc = (xs, f) => (xs.length ? `${Math.round((100 * xs.filter(f).length) / xs.length)}%` : '-');
  const avg = (xs) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
  /** Mean over matches, give or take two standard errors. */
  const pm = (f, k = 1, unit = '') => {
    const xs = list.map((r) => f(r) * k), a = avg(xs);
    const e = 2 * Math.sqrt(avg(xs.map((x) => (x - a) ** 2)) / Math.max(1, xs.length - 1));
    return `${a.toFixed(a < 10 ? 1 : 0)}${unit} ±${e.toFixed(e < 10 ? 1 : 0)}`;
  };
  const chases = list.flatMap((r) => r.chases);
  const downs = list.flatMap((r) => r.downs);
  const helpable = downs.filter((d) => d.friend >= 0);
  const moods = {};
  let all = 0;
  for (const r of list) for (const [k, v] of Object.entries(r.moods)) (moods[k] = (moods[k] ?? 0) + v), (all += v);
  const mood = (...names) => `${Math.round((100 * names.reduce((n, x) => n + (moods[x] ?? 0), 0)) / all)}%`;
  return {
    matches: list.length,
    'killer wins': pm((r) => r.killerWon, 100, '%'),
    'someone escapes': pm((r) => r.away > 0, 100, '%'),
    'crew saved': pm((r) => r.away / r.crew, 100, '%'),
    'lone escapes, of escapes': pc(list.filter((r) => r.away), (r) => r.away === 1),
    'STRICT dull per player, s': pm((r) => avg(r.strict)),
    'EMPTY longest per player, s': pm((r) => avg(r.empty)),
    '  the same, birds and call not counted': pm((r) => avg(r.emptyNear ?? r.empty)),
    'empty, 10/50/90%': spread(list.flatMap((r) => r.empty)),
    'share of time in 30 s+ holes': pm((r) => avg(r.emptyShare), 100, '%'),
    '  the same, birds and call not counted ': pm((r) => avg(r.nearShare ?? r.emptyShare), 100, '%'),
    'longest without him near, s': pm((r) => avg(r.unseen)),
    'smells that found someone': mean((r) => r.smelt ?? 0),
    'birds / calls': `${mean((r) => r.birds ?? 0)}/${mean((r) => r.calls ?? 0)}`,
    'heart to hit, s 10/50/90': spread(list.flatMap((r) => r.warn)),
    'hits under 3 s of heart': pc(list.flatMap((r) => r.warn), (x) => x < 3),
    'survivors who escape': `${Math.round((100 * list.reduce((n, r) => n + r.away, 0)) / list.reduce((n, r) => n + r.crew, 0))}%`,
    'length, s (10/50/90%)': spread(list.map((r) => r.long)),
    'first meeting, s': spread(list.map((r) => (r.first ? r.first - START : r.long))),
    'meetings a match': mean((r) => r.meetings),
    'chases a match': mean((r) => r.chases.length),
    'chase length, s': spread(chases.map((c) => c.long)),
    'longest chase, s': at(chases.map((c) => c.long), 1),
    'chases without a hit': pc(chases, (c) => !c.hits),
    'chases ending in a fall': pc(chases, (c) => c.why === 'down'),
    'swings / hits': `${mean((r) => r.swings)}/${mean((r) => r.hits)}`,
    'hides / found hiding': `${mean((r) => r.hides)}/${mean((r) => r.found)}`,
    'downs a match': mean((r) => r.downs.length),
    'helped, with a friend up': pc(helpable, (d) => d.helped),
    'helped, friend within 60 m': pc(helpable.filter((d) => d.friend < 60), (d) => d.helped),
    'nearest friend, m': spread(helpable.map((d) => d.friend)),
    'seconds down when helped': spread(downs.filter((d) => d.helped).map((d) => d.long)),
    'survivor dull, s': spread(list.flatMap((r) => r.dull)),
    'killer without a lead, s': spread(list.map((r) => r.kDull)),
    'killer without a meeting, s': spread(list.map((r) => r.kAlone)),
    'walking round one spot': mean((r) => r.circles),
    'killer hunting / searching / roaming': `${mood('chase', 'creep', 'stare', 'gloat', 'stalk')}/${mood('search', 'check', 'listen', 'ambush', 'leave', 'track')}/${mood('roam')}`,
    'holes over 45 s by': (() => { const t = {}; let n = 0; for (const r of list) for (const [k, v] of Object.entries(r.gapsBy)) (t[k] = (t[k] ?? 0) + v), (n += v); return Object.entries(t).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => `${k} ${Math.round((100 * v) / n)}`).join(' '); })(),
    'over 15 minutes': list.filter((r) => r.bad).length,
  };
}
