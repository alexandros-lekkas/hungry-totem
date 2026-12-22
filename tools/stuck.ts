/**
 * Counts the times anyone gets stuck, over many islands. Three kinds of walker:
 *   wander: random keys, mostly aimed at the nearest wall, trunk or crate
 *   routes: follows a path to somewhere, indoors or out, pressing straight at the next corner
 *   bots:   whole matches of computer players
 * node build/stuck.mjs [islands] [first] [kinds]
 */
import { Game, TICK, idleInput, type Input, type Player } from '../src/sim/game';
import { DECOR, HIDING_SPOTS, PLACES, SOLIDS, dist, floorAt, isBlocked, landHeight, makeRng, type Vec2 } from '../src/sim/island';
import { Pose, movePlayer } from '../src/sim/move';
import { findPath, clearWalk } from '../src/sim/path';
import { physicsReady } from '../src/sim/physics';

export interface Jam {
  kind: string;
  map: number;
  x: number;
  y: number;
  z: number;
  near: string;
  pose: number;
  /** Not even trying every direction, jumping too, gets this body out. */
  trapped: boolean;
}

const LOOK = Math.round(2 / TICK);

/** What stands closest, in words. */
function nearby(p: Vec2 & { y: number }, game: Game): string {
  let best = 'open ground';
  let near = 1.2;
  for (const o of SOLIDS) {
    if (Math.abs(o.x - p.x) > 14 || Math.abs(o.z - p.z) > 14 || o.y1 < p.y + 0.42 || o.y0 > p.y + 1.6) continue;
    const dx = p.x - o.x;
    const dz = p.z - o.z;
    const gap = o.r ? Math.hypot(dx, dz) - o.r
      : Math.hypot(Math.max(0, Math.abs(dx * o.cos - dz * o.sin) - o.hx), Math.max(0, Math.abs(dx * o.sin + dz * o.cos) - o.hz));
    if (gap >= near) continue;
    near = gap;
    const decor = o.r ? DECOR.find((d) => d.x === o.x && d.z === o.z)?.kind : undefined;
    best = decor ?? (o.r ? 'post' : `block ${(o.hx * 2).toFixed(1)}x${(o.hz * 2).toFixed(1)} top ${(o.y1 - p.y).toFixed(1)}`);
  }
  for (const o of game.world.props) if (dist(o, p) < near + 0.4) best += ` + ${o.kind}`;
  const place = PLACES.reduce((a, b) => (dist(a, p) < dist(b, p) ? a : b));
  return `${best} @ ${place.name} ${dist(place, p).toFixed(0)}m`;
}

export function trapped(p: Player, blood = false): boolean {
  for (const jump of [false, true]) {
    for (let a = 0; a < 6.28; a += Math.PI / 8) {
      const c = structuredClone(p);
      c.stamina = 100;
      c.heldBy = -1;
      for (let i = 0; i < 240; i++) {
        movePlayer(c, { ...idleInput(a), mx: Math.sin(a), mz: Math.cos(a), jump: jump && i % 30 < 6 }, TICK, blood, false);
        // Out means back on ground that is joined to the rest of the island, or in the sea.
        if (Math.hypot(c.x - p.x, c.z - p.z) > 1.8 && (!isBlocked(c.x, c.z) || c.y < -0.3)) return false;
      }
    }
  }
  return true;
}

/** The widest slice of directions nobody tried. Pushing at one wall over and over is not being stuck. */
function widestGap(angles: number[]): number {
  const sorted = angles.map((a) => Math.atan2(Math.sin(a), Math.cos(a))).sort((a, b) => a - b);
  return sorted.reduce((most, a, i) => Math.max(most, i ? a - sorted[i - 1] : a + Math.PI * 2 - sorted.at(-1)!), 0);
}

/** Watches one body for two seconds of trying without getting anywhere. */
class Watch {
  private trail: Vec2[] = [];
  private angles: number[] = [];
  private floored = 0;
  private base = { x: 0, z: 0, aim: 0, since: 0 };

  /** `turns` asks that several directions were tried, or that none would help. */
  see(p: Player, input: Input, turns: boolean): boolean {
    // Never getting up again is being stuck too.
    this.floored = p.limp > 0 && p.status === 'up' ? this.floored + TICK : 0;
    if (this.floored > 8) {
      this.floored = 0;
      return true;
    }
    const trying = Math.hypot(input.mx, input.mz) > 0.3 && p.status === 'up' && p.limp <= 0 && p.stun <= 0 && p.heldBy < 0 && p.hiding < 0;
    if (!trying) {
      this.base.since = 0;
      this.trail.length = this.angles.length = 0;
      return false;
    }
    // So is hopping up and down in one place with the same keys held.
    const aim = Math.atan2(input.mx, input.mz);
    this.base.since += TICK;
    if (Math.abs(Math.sin((aim - this.base.aim) / 2)) > 0.3 || dist(p, this.base) > 1) this.base = { x: p.x, z: p.z, aim, since: 0 };
    if (this.base.since > 6) {
      this.base.since = 0;
      return true;
    }
    this.trail.push({ x: p.x, z: p.z });
    this.angles.push(Math.atan2(input.mx, input.mz));
    if (this.trail.length < LOOK) return false;
    if (this.trail.length > LOOK) {
      this.trail.shift();
      this.angles.shift();
    }
    const xs = this.trail.map((q) => q.x);
    const zs = this.trail.map((q) => q.z);
    if (Math.max(...xs) - Math.min(...xs) > 0.5 || Math.max(...zs) - Math.min(...zs) > 0.5) return false;
    const pushing = turns && widestGap(this.angles) > 2.8;
    this.trail.length = this.angles.length = 0;
    return !pushing || trapped(p);
  }
}

const seats = (n: number, bot: boolean) => Array.from({ length: n }, (_, i) => ({ name: `${i}`, bot, look: i, ...(bot ? {} : { wants: i ? 'survivor' as const : 'killer' as const }) }));

/** Bodies driven by `press`, with nobody fighting. */
function drive(kind: string, map: number, seconds: number, turns: boolean, press: (p: Player, now: number, rng: () => number) => Partial<Input>): Jam[] {
  const game = new Game(seats(8, false), map, map);
  const rng = makeRng(map * 7 + 3);
  const jams: Jam[] = [];
  const watch = game.world.players.map(() => new Watch());
  game.world.phase = 'play';
  game.world.killerWait = 0;
  for (let t = 0; t < seconds; t += TICK) {
    for (const p of game.world.players) {
      p.hp = 3;
      p.stamina = Math.max(p.stamina, 30);
      const input = { ...idleInput(p.aim), ...press(p, t, rng) };
      game.drive(p, input);
      if (watch[p.id].see(p, input, turns)) jams.push({ kind, map, x: p.x, y: p.y, z: p.z, near: nearby(p, game), pose: p.pose, trapped: trapped(p) });
    }
    game.step();
    game.events = [];
    game.world.time = 10;
  }
  game.physics.free();
  return jams;
}

const spot = (rng: () => number): Vec2 & { y: number } => {
  for (;;) {
    const place = PLACES[Math.floor(rng() * PLACES.length)];
    const s = { x: place.x + (rng() - 0.5) * 50, z: place.z + (rng() - 0.5) * 50 };
    if (!isBlocked(s.x, s.z)) return { ...s, y: floorAt(s.x, s.z, landHeight(s.x, s.z) + 0.5, 0.3).y };
  }
};

export function wander(map: number, seconds = 40): Jam[] {
  const keys: { until: number; input: Partial<Input>; hop: number; dive: boolean }[] = [];
  return drive('wander', map, seconds, true, (p, now, rng) => {
    // Somewhere else every ten seconds.
    if (!keys[p.id] || Math.floor(now / 10) !== Math.floor((now - TICK) / 10)) {
      Object.assign(p, spot(rng), { vx: 0, vy: 0, vz: 0, limp: 0, pose: Pose.stand });
      keys[p.id] = { until: 0, input: {}, hop: 0, dive: false };
    }
    const k = keys[p.id];
    if (now >= k.until) {
      k.until = now + 0.25 + rng() * 0.8;
      let a = rng() * Math.PI * 2;
      if (rng() < 0.65) {
        const near = [...SOLIDS, ...HIDING_SPOTS].filter((o) => dist(o, p) < 7);
        const at = near[Math.floor(rng() * near.length)];
        if (at) a = Math.atan2(at.x - p.x, at.z - p.z) + (rng() - 0.5) * 0.7;
      }
      k.input = { mx: Math.sin(a), mz: Math.cos(a), yaw: a, sprint: rng() < 0.6 };
      k.hop = rng() < 0.3 ? now + 0.12 : 0;
      k.dive = rng() < 0.4;
      k.input.grab = rng() < 0.2;
    }
    return { ...k.input, jump: now < k.hop || (k.dive && now > k.hop + 0.05 && now < k.hop + 0.15) };
  });
}

/** Drops a body beside solid things all over the island, wherever one fits, and checks it can leave. */
export function trappedSpots(map: number, tries = 600): string[] {
  const game = new Game(seats(8, false), map, map);
  const rng = makeRng(map + 99);
  const found: string[] = [];
  for (let i = 0; i < tries; i++) {
    const p = game.world.players[i % 2];
    const o = SOLIDS[Math.floor(rng() * SOLIDS.length)];
    const a = rng() * Math.PI * 2;
    const far = (o.r || Math.hypot(o.hx, o.hz) * rng()) + 0.6;
    const at = { x: o.x + Math.sin(a) * far, z: o.z + Math.cos(a) * far };
    // From above, as if jumping or being thrown there, or slid in along the ground.
    const y = i % 3 ? Math.max(landHeight(at.x, at.z), o.y1) + 0.6 : floorAt(at.x, at.z, Math.max(landHeight(at.x, at.z), o.y0) + 0.1, 0.3).y;
    Object.assign(p, at, { y, vx: 0, vy: 0, vz: 0, grounded: false, pose: Pose.stand, status: 'up' });
    for (let t = 0; t < 90; t++) movePlayer(p, idleInput(a), TICK, false, false);
    if (trapped(p)) found.push(`map ${map} ${p.role} (${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)}) ${nearby(p, game)}`);
  }
  game.physics.free();
  return found;
}

/** Runs a survivor through every window of an island from both sides, and says how long each took. */
export function windows(map: number, mash = false, who = 1): { at: string; seconds: number; from: string }[] {
  const game = new Game(seats(8, false), map, map);
  const out: { at: string; seconds: number; from: string }[] = [];
  const blocks = SOLIDS.filter((o) => !o.r);
  for (const sill of blocks) {
    const top = blocks.find((o) => Math.abs(o.x - sill.x) < 0.01 && Math.abs(o.z - sill.z) < 0.01 && o.y0 - sill.y1 > 0.9 && o.y0 - sill.y1 < 2);
    if (!top || Math.min(sill.hx, sill.hz) > 0.3) continue;
    const thinX = sill.hx < sill.hz;
    const n = thinX ? { x: sill.cos, z: -sill.sin } : { x: sill.sin, z: sill.cos };
    for (const side of [1, -1]) for (const off of [0, 0.4, -0.55]) {
      const p = game.world.players[who];
      const dir = { x: -n.x * side, z: -n.z * side };
      const from = { x: sill.x + n.x * side * 1.9 + n.z * off, z: sill.z + n.z * side * 1.9 - n.x * off };
      const y = floorAt(from.x, from.z, sill.y1 - 0.8, 0.3).y;
      if (sill.y1 - y > 1.9 || sill.y1 - y < 0.5) continue;
      Object.assign(p, from, { y, vx: 0, vy: 0, vz: 0, grounded: true, pose: Pose.stand, status: 'up', stamina: 100, jumpHeld: false });
      let t = 0;
      for (; t < 4; t += TICK) {
        const past = (p.x - sill.x) * dir.x + (p.z - sill.z) * dir.z;
        if (past > 1) break;
        movePlayer(p, { ...idleInput(0), mx: dir.x, mz: dir.z, sprint: true, jump: past > -1.3 && past < 0 && (!mash || Math.floor(t * 8) % 2 === 0) }, TICK, false, false);
      }
      out.push({ at: `map ${map} (${sill.x.toFixed(1)}, ${sill.y1.toFixed(1)}, ${sill.z.toFixed(1)}) sill ${(sill.y1 - y).toFixed(2)} gap ${(top.y0 - sill.y1).toFixed(2)} off ${off} ${nearby(p, game)} pose ${p.pose}`, seconds: t, from: side > 0 ? 'a' : 'b' });
    }
  }
  game.physics.free();
  return out;
}

export const routeNotes = { done: 0, late: 0, none: 0, metres: 0, seconds: 0 };
export function routes(map: number, seconds = 45): Jam[] {
  const plans: { to: Vec2; path: Vec2[]; due: number }[] = [];
  return drive('routes', map, seconds, false, (p, now, rng) => {
    let plan = plans[p.id];
    if (!plan || dist(p, plan.to) < 0.9 || now > plan.due) {
      if (plan) {
        const there = dist(p, plan.to) < 0.9;
        routeNotes[there ? 'done' : 'late']++;
        if (!there) console.log(`late           map ${map} (${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)}) to (${plan.to.x.toFixed(1)}, ${plan.to.z.toFixed(1)}) next (${plan.path[0].x.toFixed(1)}, ${plan.path[0].z.toFixed(1)}) ${dist(p, plan.to).toFixed(0)} m left`);
      }
      const to = rng() < 0.3 ? HIDING_SPOTS[Math.floor(rng() * HIDING_SPOTS.length)] : spot(rng);
      const path = findPath(p, to);
      if (!path.length) {
        routeNotes.none++;
        return {};
      }
      const long = path.reduce((sum, q, i) => sum + dist(q, i ? path[i - 1] : p), 0);
      // Half as long again as walking it takes.
      plan = plans[p.id] = { to: path.at(-1)!, path, due: now + 4 + (long / (p.id % 2 ? 4 : 5)) * 1.5 };
    }
    const { path } = plan;
    while (path.length > 1 && (dist(p, path[0]) < 0.35 || clearWalk(p, path[1]) && dist(p, path[1]) < 10 && dist(p, path[0]) < 2)) path.shift();
    const a = Math.atan2(path[0].x - p.x, path[0].z - p.z);
    routeNotes.seconds += TICK;
    routeNotes.metres += p.speed * TICK;
    return { mx: Math.sin(a), mz: Math.cos(a), yaw: a, sprint: p.id % 2 === 0 };
  });
}

export async function matches(map: number, players = map % 2 ? 8 : 5): Promise<Jam[]> {
  const { Bots } = await import('../src/sim/bots');
  const game = new Game(seats(players, true), map, map);
  const bots = new Bots(game, map);
  const watch = game.world.players.map(() => new Watch());
  const jams: Jam[] = [];
  while (game.world.phase !== 'over' && game.world.time < 1200) {
    for (const p of game.world.players) {
      const input = bots.think(p);
      game.drive(p, input);
      if (!game.frozen(p) && watch[p.id].see(p, input, false)) jams.push({ kind: `bots ${p.role}`, map, x: p.x, y: p.y, z: p.z, near: nearby(p, game), pose: p.pose, trapped: trapped(p) });
    }
    game.step();
    for (const e of game.events) if (e.type === 'ping') bots.hear(e);
    game.events = [];
  }
  game.physics.free();
  return jams;
}

const args = (globalThis as unknown as { process?: { argv: string[] } }).process?.argv;
if (args?.[1]?.endsWith('stuck.mjs')) {
  await physicsReady;
  const count = Number(args[2] ?? 10);
  const first = Number(args[3] ?? 0);
  const kinds = (args[4] ?? 'wander,routes,bots').split(',');
  const show = (j: Jam) => console.log(`${j.kind.padEnd(14)} map ${j.map} (${j.x.toFixed(1)}, ${j.y.toFixed(1)}, ${j.z.toFixed(1)}) pose ${j.pose}${j.trapped ? ' TRAPPED' : ''} ${j.near}`);
  const total: Record<string, number> = {};
  for (let map = first; map < first + count; map++) {
    for (const kind of kinds) {
      if (kind === 'windows') {
        const all = [...windows(map), ...windows(map, true)];
        const slow = all.filter((w) => w.seconds > 1.6);
        slow.forEach((w) => console.log(`windows ${w.at} ${w.seconds.toFixed(1)} s`));
        total.windows = (total.windows ?? 0) + all.length;
        total.slow = (total.slow ?? 0) + slow.length;
        total.seconds = (total.seconds ?? 0) + all.reduce((a, w) => a + w.seconds, 0);
        total.average = total.seconds / Math.max(1, total.windows);
        total.killer = (total.killer ?? 0) + windows(map, true, 0).filter((w) => w.seconds < 3.9).length;
        continue;
      }
      if (kind === 'spots') {
        const found = trappedSpots(map);
        found.forEach((f) => console.log(`spots ${f} TRAPPED`));
        total.spots = (total.spots ?? 0) + found.length;
        continue;
      }
      const jams = kind === 'wander' ? wander(map) : kind === 'routes' ? routes(map) : await matches(map);
      jams.forEach(show);
      total[kind] = (total[kind] ?? 0) + jams.length;
      total[`${kind} trapped`] = (total[`${kind} trapped`] ?? 0) + jams.filter((j) => j.trapped).length;
    }
  }
  console.log(JSON.stringify(total), `routes finished ${routeNotes.done}, late ${routeNotes.late}, no way ${routeNotes.none}, ${(routeNotes.metres / Math.max(1, routeNotes.seconds)).toFixed(2)} m/s`);
}
