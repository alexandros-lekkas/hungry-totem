/**
 * Plays whole matches without a screen and writes down what every bot did.
 * Run through tools/botlab.mjs, which bundles it:
 *   node tools/botlab.mjs [--from 1] [--games 8] [--seats 5] [--ease 0] [--human] [--out dir] [--quiet]
 * --human puts someone who is not a bot in seat 0: a simple, slow player who explores and picks things up.
 */
import { Bots } from '../src/sim/bots';
import { Game, IN_BOAT, TICK, type Input, type Player } from '../src/sim/game';
import { BLOCKED, BOAT, DECOR, EDGE, GRID, HEIGHTS, PAVED, PLACES, SPOTS, dist } from '../src/sim/island';
import { Pose, angleBetween } from '../src/sim/move';
import { physicsReady } from '../src/sim/physics';

// The project has no types for Node, and the game should not get them.
interface Node { argv: string[]; threadCpuUsage(): { user: number; system: number } }
const { process } = globalThis as unknown as { process: Node };
const { mkdirSync, readFileSync, writeFileSync } = (await import('node:fs' as string)) as { readFileSync(f: string, as: string): string; mkdirSync(d: string, o: object): void; writeFileSync(f: string, s: string): void };
/** Milliseconds this thread really worked, whatever else the machine is doing. */
const worked = () => {
  const { user, system } = process.threadCpuUsage();
  return (user + system) / 1000;
};
const args = process.argv.slice(2);
const num = (name: string, other: number) => (args.includes(`--${name}`) ? Number(args[args.indexOf(`--${name}`) + 1]) : other);
const has = (name: string) => args.includes(`--${name}`);
const out = has('out') ? args[args.indexOf('--out') + 1] : '';
const COLORS = ['#ff6b6b', '#ffd166', '#06d6a0', '#4cc9f0', '#f78c6b', '#c77dff', '#90be6d', '#f4a7d3'];

interface Track {
  line: { x: number; z: number; t: number; mood: string }[];
  notes: string[];
  mood: string;
  stuck: number;
  stuckWorst: number;
  stuckNow: number;
  spells: string[];
  mark: { x: number; z: number; y: number };
  idle: number;
  walls: number;
  tries: number;
  flips: number;
  aim: number;
  spin: number;
  fastest: number;
  up: number;
  moods: Record<string, number>;
  last: { hp: number; status: string; carry: number; hiding: number; food: number; swings: number };
}

function merged(files: string[]) {
  const all = files.map((f) => JSON.parse(readFileSync(f, 'utf8')) as { totals: Record<string, number>[]; results: string[] });
  return { totals: all.flatMap((a) => a.totals), results: all.flatMap((a) => a.results) };
}

const clock = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
const placeOf = (p: { x: number; z: number }) => {
  const q = PLACES.reduce((a, b) => (dist(b, p) - b.flat < dist(a, p) - a.flat ? b : a));
  const d = Math.round(dist(q, p) - q.flat);
  return d <= 3 ? `at ${q.name}` : `${d} m from ${q.name}`;
};

await physicsReady;
const { totals, results } = has('merge')
  ? merged(args[args.indexOf('--merge') + 1].split(','))
  : { totals: [] as Record<string, number>[], results: [] as string[] };
const from = num('from', 1);
for (let seed = from; seed < from + (has('merge') ? 0 : num('games', 8)); seed++) {
  const seats = Array.from({ length: num('seats', 5) }, (_, i) => ({
    name: i === 0 && has('human') ? 'Human' : ['Ada', 'Bo', 'Cy', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal'][i], bot: true, look: i,
    ...(i === 0 && has('human') ? { wants: 'survivor' as const } : {}),
  }));
  const game = new Game(seats, seed);
  const bots = new Bots(game, seed);
  bots.ease = num('ease', 0);
  const w = game.world;
  // The stand-in thinks like a bot but the others take them for a person.
  const guest = has('human') ? new Bots(game, seed + 77) : undefined;
  if (guest) w.players[0].bot = false;
  const tracks: Track[] = w.players.map((p) => ({
    line: [], notes: [], mood: '', stuck: 0, stuckWorst: 0, stuckNow: 0, spells: [], mark: { x: p.x, z: p.z, y: p.y }, idle: 0, walls: 0, tries: 0, flips: 0, aim: p.aim, spin: 0, fastest: 0, up: 0, moods: {},
    last: { hp: p.hp, status: p.status, carry: p.carry, hiding: p.hiding, food: p.food, swings: p.swings },
  }));
  const news: string[] = [];
  const chases: { with: number; from: number; gone: number; hit: boolean }[] = [];
  let chase: (typeof chases)[number] | undefined;
  const costs: number[] = [];
  const slow: [number, number, string][] = [];
  let quiet = 0;
  let downs = 0;
  let helped = 0;
  let met = 0;
  let longestQuiet = 0;
  const startPlaces = w.players.map((p) => ({ x: p.x, z: p.z }));
  while (w.phase !== 'over' && w.time < 1500) {
    const inputs: Input[] = [];
    let cost = 0;
    for (const p of w.players) {
      const t0 = worked();
      const input = (p.bot ? bots : guest!).think(p);
      const spent = worked() - t0;
      if (p.bot) cost += spent;
      if (p.bot && spent > 1.5) slow.push([spent, w.time, `${p.name} ${tracks[p.id].mood}`]);
      inputs.push(input);
      game.drive(p, input);
    }
    if (w.phase === 'play') costs.push(cost);
    game.step();
    for (const e of game.events) {
      bots.hear(e);
      guest?.hear(e);
      if (e.type === 'news') news.push(`${clock(w.time)}  ${e.text}`);
      if (e.type === 'ping' && e.why !== 'boat') news.push(`${clock(w.time)}  (ping: ${e.why})`);
    }
    game.events = [];
    if (w.phase !== 'play') continue;
    w.players.forEach((p, i) => {
      const t = tracks[i];
      const input = inputs[i];
      if (!Number.isFinite(p.x + p.y + p.z)) throw new Error(`lost ${p.name}`);
      const say = (s: string) => t.notes.push(`${clock(w.time)}  ${s}`);
      const mood = p.status !== 'up' ? p.status : p.limp > 0 ? 'knocked over' : ((p.bot ? bots : guest!).mind(p.id) as unknown as { mood: string } | undefined)?.mood ?? '';
      t.moods[mood] = (t.moods[mood] ?? 0) + TICK;
      if (mood !== t.mood) {
        const near = p.role === 'killer' ? '' : ` (killer ${Math.round(dist(p, game.killer!))} m)`;
        say(`${mood.padEnd(12)} ${placeOf(p)}${near}`);
        t.mood = mood;
      }
      if (p.status !== t.last.status) {
        if (p.status === 'down') downs++;
        if (t.last.status === 'down' && p.status === 'up') helped++;
      }
      if (p.hp < t.last.hp) say(`HIT, ${p.hp} left`);
      if (p.carry !== t.last.carry) say(p.carry >= 0 ? `takes the ${w.items[p.carry].kind}` : `no longer has the ${w.items[t.last.carry].kind}${w.items[t.last.carry].holder === IN_BOAT ? ' (fitted)' : ''}`);
      if (p.food !== t.last.food) say(p.food > t.last.food ? 'takes food' : dist(p, game.totem) < 4 ? 'feeds the totem' : 'throws food');
      if ((p.hiding >= 0) !== (t.last.hiding >= 0)) say(p.hiding >= 0 ? `hides in a ${'spot'}` : 'comes out');
      if (p.role === 'killer' && p.swings !== t.last.swings) say('swings');
      t.last = { hp: p.hp, status: p.status, carry: p.carry, hiding: p.hiding, food: p.food, swings: p.swings };
      if (p.status !== 'up') return;
      if (t.line.length === 0 || w.time - t.line.at(-1)!.t > 0.25) t.line.push({ x: p.x, z: p.z, t: w.time, mood });
      t.up += TICK;
      const free = p.limp <= 0 && p.stun <= 0 && p.hiding < 0 && p.heldBy < 0 && !game.frozen(p);
      const trying = free && Math.hypot(input.mx, input.mz) > 0.3 && p.pose !== Pose.climb;
      if (trying) {
        t.tries += TICK;
        if (p.grounded && p.speed < 0.6 * (Math.hypot(input.mx, input.mz) * 3.4) && Math.hypot(p.vx, p.vz) < 2) t.walls += TICK;
      }
      // Stuck: wants to go somewhere and has not left a circle of 0.8 m.
      if (!trying || dist(p, t.mark) > 0.8 || Math.abs(p.y - t.mark.y) > 0.8) {
        if (t.stuckNow > 1.2) t.spells.push(`${clock(w.time)} ${t.stuckNow.toFixed(1)}s ${mood} at ${p.x.toFixed(1)},${p.z.toFixed(1)} y${p.y.toFixed(1)}`);
        t.mark = { x: p.x, z: p.z, y: p.y };
        t.stuckNow = 0;
      } else {
        t.stuckNow += TICK;
        if (t.stuckNow > 0.7) t.stuck += TICK;
        t.stuckWorst = Math.max(t.stuckWorst, t.stuckNow);
      }
      if (free && !trying && p.speed < 0.3 && !input.use) t.idle += TICK;
      const spin = angleBetween(t.aim, p.aim) / TICK;
      t.aim = p.aim;
      t.fastest = Math.max(t.fastest, Math.abs(spin));
      if (Math.abs(spin) > 0.6 && Math.abs(t.spin) > 0.6 && Math.sign(spin) !== Math.sign(t.spin)) t.flips++;
      if (Math.abs(spin) > 0.6) t.spin = spin;
      else t.spin *= 0.9;
    });
    // Chases, as seen from outside.
    const mind = bots.mind(game.killer!.id) as unknown as { mood: string; target: number } | undefined;
    const target = game.killer!.bot && mind && ['chase', 'gloat', 'search'].includes(mind.mood) ? w.players[mind.target] : undefined;
    if (target && mind!.mood === 'chase') {
      quiet = 0;
      met ||= w.time;
      if (!chase || chase.with !== target.id) chases.push((chase = { with: target.id, from: w.time, gone: w.time, hit: false }));
      chase.gone = w.time;
      if (target.limp > 0) chase.hit = true;
    } else {
      quiet += TICK;
      longestQuiet = Math.max(longestQuiet, quiet);
      if (chase && w.time - chase.gone > 8) chase = undefined;
    }
  }
  const boat = game.parts.filter((i) => i.holder === IN_BOAT).length;
  const crew = w.players.filter((p) => p.role === 'survivor');
  const away = crew.filter((p) => p.status === 'escaped').length;
  const survivors = w.players.filter((p) => p.role !== 'killer');
  costs.sort((a, b) => a - b);
  const sum = (f: (t: Track, p: Player) => number, list = w.players) => list.reduce((s, p) => s + f(tracks[p.id], p), 0);
  const up = sum((t) => t.up);
  const row = {
    seed, time: w.time, away, crew: crew.length, boat, unfinished: w.phase === 'over' ? 0 : 1,
    stuckShare: (sum((t) => t.stuck) / up) * 100, stuckWorst: Math.max(...tracks.map((t) => t.stuckWorst)),
    idleShare: (sum((t) => t.idle, survivors) / sum((t) => t.up, survivors)) * 100,
    wallShare: (sum((t) => t.walls) / sum((t) => t.tries)) * 100,
    flips: sum((t) => t.flips) / (up / 60), fastestTurn: Math.max(...tracks.map((t) => t.fastest)),
    chases: chases.length, chaseMean: chases.reduce((s, c) => s + c.gone - c.from, 0) / Math.max(1, chases.length),
    chaseMax: Math.max(0, ...chases.map((c) => c.gone - c.from)), chaseHit: (chases.filter((c) => c.hit).length / Math.max(1, chases.length)) * 100,
    downs, helped, firstChase: met, quietMax: longestQuiet, ms: costs.reduce((a, b) => a + b, 0) / costs.length, msP999: costs[Math.floor(costs.length * 0.999)], msMax: costs.at(-1)!,
  };
  totals.push(row);
  if (has('slow')) for (const [ms, at, who] of slow.sort((a, b) => b[0] - a[0]).slice(0, 12)) results.push(`    ${ms.toFixed(1)} ms at ${clock(at)} ${who}`);
  results.push(`map ${seed}: ${clock(w.time)}, ${away}/${crew.length} away, ${boat} parts${row.unfinished ? ', UNFINISHED' : ''}, ${chases.length} chases, worst stuck ${row.stuckWorst.toFixed(1)}s`);
  if (!has('quiet')) for (const p of w.players) for (const s of tracks[p.id].spells) results.push(`    ${p.name} ${p.role} ${s}`);
  if (out) {
    mkdirSync(out, { recursive: true });
    const text = [results.at(-1) ?? '', `traitor: ${w.players.find((p) => p.role === 'traitor')?.name ?? 'none'}`, '', 'NEWS', ...news.map((n) => `  ${n}`)];
    text[0] = `Map ${seed}. The ${w.killerLook}. Ended ${clock(w.time)}. ${away} of ${crew.length} survivors got away. ${boat} parts fitted.`;
    for (const p of w.players) {
      const t = tracks[p.id];
      const share = Object.entries(t.moods).sort((a, b) => b[1] - a[1]).map(([m, s]) => `${m} ${Math.round(s)}s`).join(', ');
      text.push('', `${p.name.toUpperCase()}, ${p.role}${p.bot ? '' : ' (stand-in for a real person)'}: ends ${p.status}. ${share}`, ...t.notes.map((n) => `  ${n}`));
    }
    text.push('', 'CHASES', ...chases.map((c) => `  ${clock(c.from)}  ${w.players[c.with].name}, ${(c.gone - c.from).toFixed(1)}s${c.hit ? ', hit' : ', no hit'}`));
    writeFileSync(`${out}/match-${seed}.txt`, text.join('\n'));
    writeFileSync(`${out}/match-${seed}.svg`, picture(game, tracks, startPlaces));
  }
  game.physics.free();
}
const keys = Object.keys(totals[0]).filter((k) => k !== 'seed');
const mean = (k: string) => totals.reduce((s, r) => s + r[k], 0) / totals.length;
const worst = (k: string) => Math.max(...totals.map((r) => r[k]));
const summary = keys.map((k) => `${k.padEnd(13)} mean ${mean(k).toFixed(2).padStart(8)}   worst ${worst(k).toFixed(2).padStart(8)}`).join('\n');
const wins = totals.filter((r) => r.away > 0).length;
if (has('json')) writeFileSync(args[args.indexOf('--json') + 1], JSON.stringify({ totals, results }));
const report = `${results.join('\n')}\n\nsomebody got away in ${wins} of ${totals.length}\n${summary}`;
if (!has('json')) console.log(report);
if (out && !has('json')) writeFileSync(`${out}/summary.txt`, report);

/** The island from above with everyone's way through it. */
function picture(game: Game, tracks: Track[], starts: { x: number; z: number }[]): string {
  const w = game.world;
  const parts: string[] = [];
  const X = (v: number) => (v + EDGE).toFixed(1);
  // Ground, in runs so the file stays small.
  const shade = (c: number) => (HEIGHTS[c] < -0.75 ? '' : PAVED[c] > 100 ? '#4a4335' : BLOCKED[c] ? '#1c2622' : '#2c3a31');
  for (let j = 0; j < GRID; j++) {
    for (let i = 0; i < GRID; ) {
      const color = shade(j * GRID + i);
      let n = 1;
      while (i + n < GRID && shade(j * GRID + i + n) === color) n++;
      if (color) parts.push(`<rect x="${i - 0.5}" y="${j - 0.5}" width="${n}" height="1.05" fill="${color}"/>`);
      i += n;
    }
  }
  for (const s of SPOTS) for (const b of s.blocks) {
    if (b.hy < 0.5 || Math.min(b.hx, b.hz) > 2) continue;
    const x = s.x + b.x * Math.cos(s.turn) + b.z * Math.sin(s.turn);
    const z = s.z - b.x * Math.sin(s.turn) + b.z * Math.cos(s.turn);
    parts.push(`<rect x="${-b.hx}" y="${-b.hz}" width="${b.hx * 2}" height="${b.hz * 2}" fill="#8b7a5c" transform="translate(${X(x)} ${X(z)}) rotate(${(-(s.turn + b.turn) * 180) / Math.PI})"/>`);
  }
  for (const d of DECOR) if (d.kind === 'barrel' || d.kind === 'locker' || d.kind === 'tent' || d.kind === 'bush') parts.push(`<circle cx="${X(d.x)}" cy="${X(d.z)}" r="0.8" fill="#55745b"/>`);
  w.players.forEach((p, i) => {
    const { line } = tracks[i];
    const color = p.role === 'killer' ? '#ff2d2d' : COLORS[(i % 7) + 1];
    let run: string[] = [];
    let hot = false;
    const flush = () => {
      if (run.length > 1) parts.push(`<polyline points="${run.join(' ')}" fill="none" stroke="${color}" stroke-width="${hot ? 1.3 : 0.6}" opacity="${hot ? 1 : 0.75}"/>`);
    };
    line.forEach((q, n) => {
      const now = q.mood === 'flee' || q.mood === 'chase';
      const jump = n > 0 && dist(q, line[n - 1]) > 6;
      if (now !== hot || jump) {
        flush();
        run = jump ? [] : run.slice(-1);
        hot = now;
      }
      run.push(`${X(q.x)},${X(q.z)}`);
      if (n % 240 === 0 && n) parts.push(`<text x="${X(q.x)}" y="${X(q.z)}" font-size="4" fill="${color}">${clock(q.t)}</text>`);
    });
    flush();
    parts.push(`<circle cx="${X(starts[i].x)}" cy="${X(starts[i].z)}" r="2" fill="none" stroke="${color}" stroke-width="1"/>`);
    parts.push(`<text x="4" y="${10 + i * 8}" font-size="7" fill="${color}">${p.name}, ${p.role}, ${p.status}</text>`);
  });
  for (const p of PLACES) parts.push(`<text x="${X(p.x)}" y="${X(p.z)}" font-size="5" fill="#fff" text-anchor="middle" opacity="0.8">${p.name}</text>`);
  parts.push(`<rect x="${Number(X(BOAT.x)) - 1.5}" y="${Number(X(BOAT.z)) - 1.5}" width="3" height="3" fill="#ff8c42"/>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${GRID} ${GRID}" width="1500" height="1500" font-family="sans-serif"><rect width="100%" height="100%" fill="#0d1a22"/>${parts.join('')}</svg>`;
}

