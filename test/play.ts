/** Small helpers for playing out one moment of a match. */
import { vi } from 'vitest';
import { Bots } from '../src/sim/bots';
import { Game, IN_BOAT, TICK, idleInput, type Input, type Player, type Role, type Seat } from '../src/sim/game';
import { LOOSE, floorAt, isBlocked, landHeight, makeRng } from '../src/sim/island';

/** `npm run test:long` plays more islands and more matches. */
export const LONG = import.meta.env.MODE === 'long';

/** The first is the killer, the rest survivors. */
export const people = (n: number): Seat[] =>
  Array.from({ length: n }, (_, i) => ({ name: `P${i}`, bot: false, look: i, wants: i === 0 ? 'killer' : 'survivor' }));

/** Everybody has loaded, unless `press` says otherwise. */
export function run(game: Game, seconds: number, press: (id: number) => Partial<Input> = () => ({})): void {
  for (let t = 0; t < seconds / TICK - 1e-6; t++) {
    for (const p of game.world.players) game.drive(p, { ...idleInput(p.aim), here: true, ...press(p.id) });
    game.step();
  }
}
/** Goes on until something is so. A bare `while` would stand still for ever on the day it never comes, and nothing could stop it. */
export function playUntil(so: () => boolean, step: () => void, most = 3600): void {
  for (let i = 0; !so(); i++) {
    if (i >= most) throw new Error(`after ${most} steps still not: ${so}`);
    step();
  }
}
export const tap = (game: Game, who: number, keys: Partial<Input>) => run(game, TICK, (id) => (id === who ? keys : {}));

/** A match past its opening, without playing the opening. */
export function started(n = 3, seed = 1): Game {
  const game = new Game(people(n), seed);
  Object.assign(game.world, { phase: 'play', killerWait: 0 });
  game.world.players.forEach((p) => (p.here = true));
  // Crates and coconuts come to rest.
  run(game, 1.5);
  game.world.time = 25;
  game.events = [];
  return game;
}

export const moveTo = (p: Player, x: number, z: number, y = landHeight(x, z) + 0.5) =>
  Object.assign(p, { x, z, y: floorAt(x, z, y, 0.3).y, vx: 0, vy: 0, vz: 0, grounded: true });

/** An open stretch of flat ground, with nothing lying about on it. */
export function meadow(): { x: number; z: number } {
  for (let r = 14; r < 120; r += 2) {
    for (let a = 0; a < 6.28; a += 0.2) {
      const p = { x: Math.cos(a) * r, z: Math.sin(a) * r };
      let ok = !LOOSE.some((o) => Math.hypot(o.x - p.x, o.z - p.z) < 9);
      for (let x = -7; x <= 7 && ok; x++) for (let z = -7; z <= 7 && ok; z++) ok = !isBlocked(p.x + x, p.z + z) && Math.abs(landHeight(p.x + x, p.z + z) - landHeight(p.x, p.z)) < 0.8;
      if (ok) return p;
    }
  }
  throw new Error('no meadow');
}

export const heard = (game: Game, name: string) => game.events.filter((e) => e.type === 'sound' && e.name === name).length;

/**
 * A whole match between computer players, from the opening to the end. `asleep`: these roles do nothing at all.
 * The clock is the match's own: half an hour of play is far more than any needs.
 */
export function botMatch(seed: number, n = 5, asleep?: Role) {
  const game = new Game(Array.from({ length: n }, (_, i) => ({ name: `B${i}`, bot: true, look: i })), seed);
  const bots = new Bots(game, seed);
  const { world } = game;
  while (world.phase !== 'over' && world.time < 1800) {
    for (const p of world.players) {
      const lazy = asleep && (p.role === 'killer') === (asleep === 'killer');
      game.drive(p, lazy ? idleInput(p.aim) : bots.think(p));
      if (!Number.isFinite(p.x + p.z + p.y)) throw new Error(`lost ${p.name} at ${world.time}`);
    }
    game.step();
    for (const e of game.events.splice(0)) if (e.type === 'ping') bots.hear(e);
  }
  const away = world.players.filter((p) => p.status === 'escaped' && p.role === 'survivor').length;
  const parts = game.parts.filter((i) => i.holder === IN_BOAT).length;
  game.physics.free();
  return { world, away, over: world.phase === 'over', log: `match ${seed}, ${n} players: ${Math.round(world.time)} s, ${away} away, ${parts} parts, ${world.phase}` };
}

/** Real browsers draw room codes, keys and islands from `crypto`. Here they are the same every time, so no test fails by bad luck. */
export function sameLuck(seed = 1): void {
  const rng = makeRng(seed);
  vi.spyOn(crypto, 'getRandomValues').mockImplementation((list) => {
    const all = list as unknown as Uint32Array;
    const most = 2 ** (8 * all.BYTES_PER_ELEMENT);
    for (let i = 0; i < all.length; i++) all[i] = Math.floor(rng() * most);
    return list;
  });
}
