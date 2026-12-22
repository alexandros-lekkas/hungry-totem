/**
 * How long people search for boat parts, measured over bot matches. Run through tools/finding.mjs.
 * Works with any version of the game: what a version does not have (nests) counts as nothing.
 */
import { Bots } from '../src/sim/bots';
import { Game, IN_BOAT, ON_GROUND, TICK, isFood, isPart } from '../src/sim/game';
import { clearLine, dist, nearestPlace } from '../src/sim/island';
import { angleBetween } from '../src/sim/move';
import { physicsReady } from '../src/sim/physics';
import * as sim from './finding-clues';

const { process } = globalThis as unknown as { process: { argv: string[] } };
const [, , seedText, seatsText, bare] = process.argv;
await physicsReady;
const seed = Number(seedText);
const seats = Array.from({ length: Number(seatsText) }, (_, i) => ({ name: `P${i}`, bot: true, look: i }));
const game = new Game(seats, seed);
const bots = new Bots(game, seed);
const w = game.world;
// The same match with nothing on the ground to follow.
if (bare === 'bare') w.nests = [];
const crew = w.players.filter((p) => p.role !== 'killer');
const m = crew.map(() => ({ saw: 0, touched: 0, up: 0, empty: 0, gap: 0, last: 6, busy: 6, tip: -99, known: new Set<number>(), places: new Set<string>() }));
/** What everybody was up to in each stretch of more than 30 seconds with nothing in it. */
const gaps: { id: number; state: string; long: number; at: number }[] = [];
const states = crew.map(() => new Map<string, number>());
const tips: { at: number; about: string; place: string; ok?: boolean }[] = [];
let saw = 0;
let touch = 0;
let ready = 0;
/** Seconds in which somebody was up and looking while parts still lay about that nobody had seen. */
let blind = 0;
const seenBy = new Set<number>();
const first = new Map<number, number>();
let tick = 0;
while (w.phase !== 'over' && w.time < 1500) {
  for (const p of w.players) game.drive(p, bots.think(p));
  game.step();
  for (const e of game.events) {
    bots.hear(e);
    if (e.type === 'tip') {
      const i = crew.findIndex((p) => p.id === e.to);
      if (i >= 0) m[i].tip = w.time;
      const about = (e as { about?: string }).about ?? (/fuel can|battery|propeller/i.exec(e.text)?.[0].toLowerCase() ?? '');
      if (e.place && ['fuel can', 'battery', 'propeller'].includes(about)) tips.push({ at: w.time, about, place: e.place });
    }
  }
  game.events = [];
  if (w.phase !== 'play') continue;
  const { killer } = game;
  // Forty seconds later, about when somebody gets there: is it still true?
  for (const t of tips) if (t.ok === undefined && w.time - t.at > 40) t.ok = w.items.some((i) => i.kind === t.about && i.holder === ON_GROUND && nearestPlace(i).name === t.place);
  if (++tick % 6) continue;
  const dt = TICK * 6;
  const sees = (p: (typeof crew)[number], q: { x: number; z: number }, far: number) => dist(p, q) < far && (dist(p, q) < 1.8 || Math.abs(angleBetween(p.aim, Math.atan2(q.x - p.x, q.z - p.z))) < 1) && clearLine(p, q);
  crew.forEach((p, n) => {
    const t = m[n];
    const over = () => {
      const long = w.time - t.busy;
      if (long > 30) gaps.push({ id: p.id, long, at: t.busy, state: [...states[n]].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '' });
      states[n].clear();
      t.busy = w.time;
    };
    if (p.status !== 'up') return over();
    t.up += dt;
    let full = p.carry >= 0 || p.hold > 0 || (killer && killer.status === 'up' && dist(p, killer) < 22) || w.time - t.tip < 8 || w.sailing > 0 || game.boatReady();
    for (const i of w.items) {
      if (i.holder !== ON_GROUND || i.lost > 0 || t.known.has(i.id)) continue;
      const part = isPart(i);
      if (!(part ||i.kind === 'totem' || i.kind === 'bandage' || isFood(i)) || !sees(p, i, part ? 21 : 12)) continue;
      full = true;
      t.known.add(i.id);
      if (!part) continue;
      t.saw ||= w.time;
      saw ||= w.time;
      seenBy.add(i.id);
      if (!first.has(i.id)) first.set(i.id, w.time);
    }
    if (p.carry >= 0 && isPart(w.items[p.carry])) {
      t.touched ||= w.time;
      touch ||= w.time;
    }
    full ||= sim.near(w, p, (q) => sees(p, q, 9));
    const { name } = nearestPlace(p);
    if (!t.places.has(name) && dist(p, nearestPlace(p)) < 12) {
      t.places.add(name);
      full = true;
    }
    if (full) over();
    const mood = (bots.mind(p.id) as { mood?: string } | undefined)?.mood ?? '';
    states[n].set(mood, (states[n].get(mood) ?? 0) + 1);
    const quiet = w.time - t.busy;
    t.gap = Math.max(t.gap, quiet);
    // More than eight seconds with nothing new.
    if (quiet > 8) t.empty += dt;
  });
  if (game.parts.some((i) => i.holder === ON_GROUND && !seenBy.has(i.id))) blind += dt;
  if (!ready && game.boatReady()) ready = w.time;
}
const mates = w.players.filter((p) => p.role === 'survivor');
const away = mates.filter((p) => p.status === 'escaped').length;
const judged = tips.filter((t) => t.ok !== undefined);
console.log(JSON.stringify({
  seed, seats: seats.length, time: w.time, done: w.phase === 'over', away, crew: mates.length, fitted: game.parts.filter((i) => i.holder === IN_BOAT).length, parts: game.parts.length, ready,
  saw, touch, blind, lastSeen: first.size === game.parts.length ? Math.max(...first.values()) : 0,
  sawEach: m.map((t) => t.saw), touchedEach: m.map((t) => t.touched), empty: m.reduce((n, t) => n + t.empty, 0), up: m.reduce((n, t) => n + t.up, 0), gap: m.map((t) => t.gap), gaps,
  tips: judged.length, stale: judged.filter((t) => !t.ok).length,
}));
