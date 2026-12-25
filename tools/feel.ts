/**
 * Measures how moving, throwing and being hit feel, in metres and seconds.
 *   npx esbuild tools/feel.ts --bundle --platform=node --format=esm --outfile=/tmp/feel.mjs && node /tmp/feel.mjs
 */
import { Game, TICK, idleInput, type Input, type Player } from '../src/sim/game';
import { packFrame, packInfo, packInput, unpackFrame, unpackInput } from '../src/net/wire';
import { DECOR, EDGE, GRID, HEIGHTS, PLACES, SOLIDS, buildIsland, indexSolids, landHeight, setMovable, sizeFor, type LooseKind, type Solid } from '../src/sim/island';
import { Pose, movePlayer, type Mover } from '../src/sim/move';
import { physicsReady } from '../src/sim/physics';
import { propSolid } from '../src/sim/props';

const MAP = 5;
const GROUND = 60;
const HALF = 34;
let fresh: { decor: object; heights: typeof HEIGHTS; solids: Solid[] } | undefined;

/** An empty square of level ground, tilted by `slope` along x, in the middle of a real match. */
export function arena(slope: number | ((x: number, z: number) => number) = 0, extra: Solid[] = []): Game {
  const tilt = typeof slope === 'number' ? (x: number) => x * slope : slope;
  const size = sizeFor(3);
  if (fresh?.decor === DECOR) {
    // Still the island of last time: only what was changed on it goes back.
    HEIGHTS.set(fresh.heights);
    SOLIDS.splice(0, SOLIDS.length, ...fresh.solids);
  } else {
    buildIsland(MAP + 1, size);
    buildIsland(MAP, size);
    fresh = { decor: DECOR, heights: HEIGHTS.slice(), solids: [...SOLIDS] };
  }
  for (let z = -HALF; z <= HALF; z++) for (let x = -HALF; x <= HALF; x++) HEIGHTS[(z + EDGE) * GRID + x + EDGE] = GROUND + tilt(x, z);
  const inside = (o: Solid) => Math.abs(o.x) < HALF && Math.abs(o.z) < HALF;
  for (let i = SOLIDS.length - 1; i >= 0; i--) if (inside(SOLIDS[i])) SOLIDS.splice(i, 1);
  SOLIDS.push(...extra);
  indexSolids();
  const game = new Game([{ name: 'K', bot: false, look: 0, wants: 'killer' }, { name: 'A', bot: false, look: 1, wants: 'survivor' }, { name: 'B', bot: false, look: 2, wants: 'survivor' }], 1, MAP);
  for (const q of game.world.players) put(q, -30 + q.id * 3, 30, GROUND + tilt(-30 + q.id * 3, 30));
  for (const q of game.world.players) q.here = true;
  // Past the opening, without playing it.
  Object.assign(game.world, { phase: 'play', killerWait: 0, time: 25 });
  // Everything loose goes away, so nothing gets in the way.
  bodies(game).forEach((b, i) => b.setTranslation({ x: -28 + i, y: GROUND + 1 + tilt(-28 + i, -30), z: -30 }, true));
  run(game, 1);
  return game;
}

interface Movable { setTranslation(v: object, wake: boolean): void; setRotation(v: object, wake: boolean): void; setLinvel(v: object, wake: boolean): void }
const bodies = (game: Game) => (game.physics as unknown as { props: Movable[] }).props;

export function run(game: Game, seconds: number, press: (id: number) => Partial<Input> = () => ({}), each?: () => boolean | void): number {
  let t = 0;
  for (; t < seconds - 1e-6; t += TICK) {
    for (const p of game.world.players) game.drive(p, { ...idleInput(p.aim), ...press(p.id) });
    game.step();
    if (each?.()) break;
  }
  return t;
}

export function put(p: Player, x: number, z: number, y = GROUND): Player {
  return Object.assign(p, { x, z, y, vx: 0, vy: 0, vz: 0, grounded: true, pose: Pose.stand, stamina: 100, tired: false, yaw: Math.PI / 2, aim: Math.PI / 2, stun: 0 });
}

export function place(game: Game, kind: LooseKind, x: number, z: number, y = GROUND + 0.5): number {
  const n = game.world.props.findIndex((o) => o.kind === kind);
  bodies(game)[n].setTranslation({ x, y, z }, true);
  bodies(game)[n].setRotation(kind === 'log' ? { x: Math.SQRT1_2, y: 0, z: 0, w: Math.SQRT1_2 } : { x: 0, y: 0, z: 0, w: 1 }, true);
  bodies(game)[n].setLinvel({ x: 0, y: 0, z: 0 }, true);
  return n;
}

const east: Partial<Input> = { mx: 1, yaw: Math.PI / 2 };
const only = (id: number, input: Partial<Input>) => (n: number) => (n === id ? input : {});
const box = (x: number, z: number, hx: number, hz: number, y1: number, turn = 0, y0 = GROUND - 1): Solid => ({ x, z, y0, y1, r: 0, hx, hz, sin: Math.sin(turn), cos: Math.cos(turn), bounce: 0 });

/** Moves one body on its own, without a match around it. */
export function alone(p: Mover, seconds: number, input: Partial<Input>, each?: (t: number) => boolean | void): number {
  let t = 0;
  for (; t < seconds - 1e-6; t += TICK) {
    movePlayer(p, { ...idleInput(p.aim), ...input }, TICK, false, false);
    if (each?.(t + TICK)) return t + TICK;
  }
  return t;
}

/** Seconds until a body walking towards a point gets there, 6 at most. */
function walkTo(p: Mover, way: () => { x: number; z: number }): number {
  let t = 0;
  for (; t < 6; t += TICK) {
    const { x, z } = way();
    const d = Math.hypot(x, z);
    if (d < 0.4) break;
    movePlayer(p, { ...idleInput(p.aim), mx: x / d, mz: z / d }, TICK, false, false);
  }
  return t;
}

export type Numbers = Record<string, number>;

/** The most a guest's guess of its own place is out, in metres, after replaying 12 ticks of keys from what the host sent. */
export function guestDrift(kind: 'survivor' | 'killer' | 'carrying' | 'swimming' = 'survivor'): number {
  const game = arena();
  const id = kind === 'killer' ? 0 : 1;
  const me = game.world.players[id];
  const spot = PLACES[3];
  Object.assign(me, { x: spot.x + 6, z: spot.z + 6, y: 20, grounded: false });
  if (kind === 'carrying') me.carry = game.world.items.findIndex((i) => i.kind === 'battery');
  if (kind === 'swimming') while (landHeight(me.x, me.z) > -2.5) me.x += 1;
  const blood = kind === 'killer';
  let worst = 0;
  for (let round = 0; round < 60; round++) {
    const guest = unpackFrame(packFrame(game.world, id), packInfo(game.world)).players[id];
    for (let i = 0; i < 12; i++) {
      const t = round * 12 + i;
      const a = Math.sin(t / 47) * 4;
      const sent = { ...idleInput(a), mx: Math.sin(a), mz: Math.cos(a), sprint: t % 200 < 150, jump: t % 53 < 9 || t % 53 === 20, first: t % 300 < 150 };
      const input = unpackInput(packInput(t, sent));
      movePlayer(me, input, TICK, blood, false);
      movePlayer(guest, input, TICK, blood, false);
    }
    worst = Math.max(worst, Math.hypot(me.x - guest.x, me.y - guest.y, me.z - guest.z));
  }
  game.physics.free();
  return worst;
}

export function measure(): Numbers {
  const out: Numbers = {};
  const game = arena();
  const [killer, a] = game.world.players;
  const top = (p: Player, sprint: boolean) => {
    put(p, 0, 0);
    alone(p, 1.5, { ...east, sprint });
    return p.speed;
  };
  for (const [name, p] of [['', a], ['killer ', killer]] as const) {
    for (const [pace, sprint] of [['walk', false], ['sprint', true]] as const) {
      const v = (out[`${name}${pace} m/s`] = top(p, sprint));
      put(p, 0, 0);
      out[`${name}${pace} to 90% s`] = alone(p, 2, { ...east, sprint }, () => p.speed >= v * 0.9);
      alone(p, 1, { ...east, sprint });
      const x = p.x;
      out[`${name}${pace} stop s`] = alone(p, 2, {}, () => p.speed < 0.1);
      out[`${name}${pace} stop m`] = p.x - x;
    }
    put(p, 0, 0);
    alone(p, 1, { ...east, sprint: true });
    const full = p.speed;
    out[`${name}reverse s`] = alone(p, 3, { mx: -1, sprint: true }, () => p.vx <= -full * 0.9);
    put(p, 0, 0);
    alone(p, 1, { ...east, sprint: true });
    out[`${name}turn 90 s`] = alone(p, 3, { mz: 1, sprint: true }, () => p.vz >= full * 0.9 && Math.abs(p.vx) < full * 0.15);
    put(p, 0, 0);
    p.yaw = 0;
    out[`${name}body turns deg/s`] = 90 / alone(p, 3, east, () => Math.abs(p.yaw - Math.PI / 2) < 0.02);
    // Jumping.
    put(p, 0, 0);
    let high = 0;
    let up = 0;
    out[`${name}hang s`] = alone(p, 2, { jump: true }, (t) => {
      if (p.y - GROUND > high) { high = p.y - GROUND; up = t; }
      return t > 0.1 && p.grounded;
    });
    out[`${name}jump m`] = high;
    out[`${name}rise s`] = up;
    put(p, 0, 0);
    high = 0;
    alone(p, TICK, {});
    alone(p, TICK * 4, { jump: true });
    alone(p, 1, {}, () => { high = Math.max(high, p.y - GROUND); });
    out[`${name}tap jump m`] = high;
    put(p, 0, 0);
    alone(p, 1, { ...east, sprint: true });
    const x = p.x;
    alone(p, 2, { ...east, sprint: true, jump: true }, (t) => t > 0.1 && p.grounded);
    out[`${name}sprint jump m`] = p.x - x;
  }

  // Forgiveness: how late after an edge, and how early before landing, a jump still works.
  const edge = [box(-5, 0, 5, 4, GROUND + 2)];
  for (let late = 0; late < 30; late++) {
    setMovable(edge);
    put(a, -3, 0, GROUND + 2);
    let off = -1;
    alone(a, 3, { ...east, sprint: true }, () => { if (!a.grounded) off++; return off >= late; });
    alone(a, TICK, { ...east, sprint: true, jump: true });
    if (a.vy < 4) break;
    out['coyote s'] = (late + 1) * TICK;
  }
  setMovable([]);
  for (let early = 1; early < 30; early++) {
    put(a, 0, 0, GROUND + 1.6);
    a.grounded = false;
    const land = Math.round(alone(a, 2, {}, () => a.grounded) / TICK);
    put(a, 0, 0, GROUND + 1.6);
    a.grounded = false;
    a.stamina = 0;
    alone(a, (land - early) * TICK, {});
    alone(a, TICK * 2, { jump: true });
    alone(a, TICK * (early + 1), {});
    if (a.vy < 3) break;
    out['jump buffer s'] = early * TICK;
  }

  // Dive.
  put(a, 0, 0);
  alone(a, 1, { ...east, sprint: true });
  let x = a.x;
  alone(a, 0.15, { ...east, sprint: true, jump: true });
  alone(a, TICK, { ...east, sprint: true });
  alone(a, TICK, { ...east, sprint: true, jump: true });
  out['dive m/s'] = Math.hypot(a.vx, a.vz);
  const t = alone(a, 5, {}, () => a.pose === Pose.stand && a.grounded);
  out['dive m'] = a.x - x;
  out['dive to feet s'] = t;

  // Ledges and steps.
  for (const [name, p] of [['', a], ['killer ', killer]] as const) {
    for (let h = 0.1; h < 4; h += 0.05) {
      setMovable([box(6, 0, 3, 4, GROUND + h)]);
      put(p, 1, 0);
      alone(p, 1.6, east);
      if (p.y >= GROUND + h - 0.02) out[`${name}walks up m`] = h;
      put(p, 1, 0);
      alone(p, 1, east, () => p.x > 2);
      const s = alone(p, 3, { ...east, jump: true }, () => p.y >= GROUND + h - 0.02 && p.x > 3.1 && p.grounded);
      if (p.y >= GROUND + h - 0.02 && p.grounded) {
        out[`${name}climbs up m`] = h;
        if (Math.abs(h - 1.5) < 0.01) out[`${name}onto 1.5 m s`] = s;
        if (Math.abs(h - 0.8) < 0.01) out[`${name}onto 0.8 m s`] = s;
      }
    }
  }
  // Sliding along a wall at an angle: how much of the speed is left.
  for (const deg of [20, 45, 70]) {
    const turn = (deg * Math.PI) / 180;
    setMovable([box(4, 0, 0.2, 30, GROUND + 3)]);
    put(a, 3, 0);
    alone(a, 1.2, { mx: Math.sin(turn), mz: Math.cos(turn), sprint: true });
    out[`along wall at ${deg} deg`] = a.vz / 7;
  }
  // A post in the way, hit slightly off centre.
  for (const off of [0.05, 0.2, 0.4]) {
    setMovable([{ ...box(3, 0, 0, 0, GROUND + 5), r: 0.42 }]);
    put(a, 0, off);
    out[`past a trunk, ${off} off s`] = alone(a, 5, { ...east, sprint: true }, () => a.x > 4.2);
  }
  // A doorway, walked into off centre.
  for (const off of [0.3, 0.8, 1.1, 1.3]) {
    setMovable([box(3, 6.05, 0.14, 5, GROUND + 3), box(3, -6.05, 0.14, 5, GROUND + 3)]);
    put(a, 0, off);
    out[`doorway, ${off} off s`] = alone(a, 5, { ...east, sprint: true }, () => a.x > 4);
  }
  // Stairs like the hotel's.
  setMovable(Array.from({ length: 12 }, (_, i) => box(2 + i * 0.42, 0, 0.22, 1.1, GROUND + 0.31 * (i + 1))));
  put(a, 0, 0);
  out['stairs up s'] = alone(a, 5, { ...east, sprint: true }, () => a.y > GROUND + 3.6);
  setMovable([]);
  game.physics.free();

  // Slopes.
  for (const slope of [0.3, 0.6, 0.9, 1.2, 1.5]) {
    const g = arena(slope);
    const p = g.world.players[1];
    put(p, 0, 0, GROUND);
    alone(p, 1.2, { ...east, sprint: true });
    out[`up slope ${slope} m/s`] = p.vx;
    put(p, 0, 0, GROUND);
    alone(p, 1.2, { mx: -1, sprint: true });
    out[`down slope ${slope} m/s`] = -p.vx;
    let air = 0;
    put(p, 10, 0, GROUND + 10 * slope);
    alone(p, 1.2, { mx: -1, sprint: true }, () => { if (!p.grounded) air++; });
    out[`down slope ${slope} airborne s`] = air * TICK;
    put(p, 0, 0, GROUND);
    alone(p, 2, {});
    out[`standing on ${slope} slides m`] = -p.x;
    g.physics.free();
  }

  Object.assign(out, throwing(), moments());
  return out;
}

/** Awkward moments that once went wrong. Each number has one right side to be on. */
export function moments(): Numbers {
  const out: Numbers = {};
  const wallAt = (x: number, extra: Solid[] = []) => arena(0, [box(x, 0, 0.14, 12, GROUND + 3.3), ...extra]);
  const facing = { yaw: Math.PI / 2 };
  let g = wallAt(2.2);
  let [killer, a, b] = g.world.players;
  put(a, 0, 0);
  let n = place(g, 'crate', 1.1, 0);
  run(g, 0.3);
  run(g, 0.5, only(1, { ...facing, grab: true }));
  run(g, 1, only(1, { ...east, grab: true }));
  run(g, 0.1, only(1, { ...east, drop: true, grab: true }));
  run(g, 1, only(1, east));
  out['put a crate down at a wall, wall at 2.2, body at'] = a.x;
  put(a, 1.8, 0);
  put(b, 1.4, 0);
  Object.assign(b, { status: 'down', hp: 0, bleed: 60 });
  bodies(g)[n].setTranslation({ x: -20, y: GROUND + 1, z: -20 }, true);
  run(g, 0.1);
  run(g, 0.3, only(1, { yaw: -Math.PI / 2, grab: true }));
  out['downed friend carried'] = a.grip >= 1000 ? 1 : 0;
  run(g, 0.2, only(1, { ...facing, grab: true }));
  run(g, 1.5, only(1, facing));
  out['downed friend let go at a wall, wall at 2.2, friend at'] = b.x;
  Object.assign(b, { status: 'up', hp: 3 });
  put(killer, 1.5, 6);
  put(b, 2.9, 6);
  run(g, TICK, only(0, { ...facing, act: true }));
  run(g, 0.6, only(0, facing));
  out['hammered through a wall, hearts left'] = b.hp;
  put(a, 1, -6);
  put(b, 2.7, -6);
  run(g, 0.3, only(1, { ...facing, grab: true }));
  out['grabbed through a wall'] = a.grip >= 0 ? 1 : 0;
  g.physics.free();

  g = wallAt(3, [box(3.6, 0, 0.4, 0.45, GROUND + 2)]);
  a = g.world.players[1];
  put(a, 1, 0);
  let climbs = 0;
  let last = 0;
  run(g, 4, only(1, { ...east, jump: true }), () => { if (a.pose === Pose.climb && last !== Pose.climb) climbs++; last = a.pose; });
  out['climbs at a cupboard behind a wall'] = climbs;
  g.physics.free();

  g = arena(0, [box(6, 0, 1.2, 4, GROUND + 3, 0, GROUND + 1)]);
  a = g.world.players[1];
  put(a, 0, 0);
  run(g, 0.75, only(1, { ...east, sprint: true }));
  run(g, 0.1, only(1, { ...east, sprint: true, jump: true }));
  run(g, TICK, only(1, east));
  run(g, TICK, only(1, { ...east, jump: true }));
  let step = 0;
  let was = a.x;
  run(g, 3, undefined, () => { step = Math.max(step, Math.abs(a.x - was)); was = a.x; });
  out['slid in under a slab, biggest jump sideways in a tick m'] = step;
  g.physics.free();

  g = arena();
  [killer, a, b] = g.world.players;
  put(a, 0, 0);
  n = place(g, 'crate', 1.1, 0);
  run(g, 0.3);
  run(g, 0.5, only(1, { ...facing, grab: true }));
  run(g, TICK, only(1, { ...facing, grab: true, act: true }));
  run(g, 1.2, only(1, { ...facing, grab: true }));
  out['click-throw with the button held, crate at'] = g.world.props[n].x;
  bodies(g)[n].setTranslation({ x: -20, y: GROUND + 1, z: -20 }, true);
  put(a, 0, 0);
  put(b, 1.1, 0);
  run(g, 0.1);
  run(g, 0.2, only(1, { ...facing, grab: true }));
  run(g, 2, only(1, { ...east, grab: true, sprint: true }));
  out['dragging someone, still held'] = b.heldBy === 1 ? 1 : 0;
  out['dragging someone, m/s'] = a.vx;
  out['dragging someone, trails m'] = a.x + 1.05 - b.x;
  run(g, 0.3, (id) => (id === 1 ? { ...facing, grab: true } : id === 2 ? { jump: true } : {}));
  out['jumped free'] = b.heldBy < 0 && a.grip < 0 ? 1 : 0;
  put(a, 0, 0);
  put(b, 1.1, 0);
  run(g, TICK * 2);
  run(g, 0.3, only(1, { ...facing, grab: true }));
  run(g, 3, only(1, facing));
  out['someone thrown m'] = b.x - 1.1;
  put(killer, 0, 10);
  g.physics.tumble(0, 0, 0, 0, 0);
  killer.limp = 0.4;
  n = place(g, 'crate', 0.9, 10);
  let up = 0;
  run(g, 1.5, undefined, () => { up = Math.max(up, g.physics.propVelocity(n).y); });
  out['killer stands up beside a crate, crate flies up at m/s'] = up;
  g.physics.free();

  // Everything you can carry, let go gently and thrown with a wall right behind it, and pressed against somebody.
  for (const kind of ['crate', 'keg', 'log'] as const) {
    g = wallAt(2.2);
    [killer, a, b] = g.world.players;
    let worst = -9;
    let thing = -9;
    for (const way of ['drop', 'throw', 'pin'] as const) {
      put(a, way === 'pin' ? -1 : 0, 0);
      n = place(g, kind, way === 'pin' ? 0.1 : 1.1, 0);
      run(g, 0.3);
      run(g, 0.6, only(1, { ...facing, grab: true }));
      if (way === 'pin') put(b, 1.7, 0);
      run(g, 1, only(1, { ...east, grab: true, sprint: true }));
      if (way === 'pin') {
        const z = b.z;
        run(g, 1, (id) => (id === 1 ? { ...east, grab: true } : id === 2 ? { mz: 1 } : {}));
        out[`${kind}: pinned to a wall by it, walks out m`] = b.z - z;
        thing = Math.max(thing, b.x);
      } else {
        run(g, 0.1, only(1, { ...east, grab: way === 'drop', drop: way === 'drop' }));
        run(g, 1, only(1, east));
      }
      worst = Math.max(worst, a.x);
      thing = Math.max(thing, g.world.props[n].x);
    }
    out[`${kind}: let go at a wall, wall at 2.2, body at`] = worst;
    out[`${kind}: let go at a wall, wall at 2.2, it or a friend at`] = thing;
    g.physics.free();
  }

  // Straight at the corner of a thin post, from every side.
  g = arena(0, [box(0, 0, 0.1, 0.1, GROUND + 1.6, 0.6)]);
  a = g.world.players[1];
  let longest = 0;
  for (let i = 0; i < 24; i++) {
    const at = { x: Math.sin(i * 0.2618), z: Math.cos(i * 0.2618) };
    put(a, -at.x * 2, -at.z * 2);
    // Aimed at a spot behind it, as someone following a path does.
    longest = Math.max(longest, walkTo(a, () => ({ x: at.x * 2 - a.x, z: at.z * 2 - a.z })));
  }
  out['past a thin post, slowest of 24 s'] = longest;
  g.physics.free();

  // Running, diving and being knocked at a thin wall from all angles.
  let through = 0;
  for (const turn of [0, 0.3, 0.785]) {
    g = arena(0, [box(0, 0, 0.14, 25, GROUND + 6, turn)]);
    const n = { x: Math.cos(turn), z: -Math.sin(turn) };
    for (const id of [0, 1]) for (let lean = -1.2; lean <= 1.21; lean += 0.3) for (const way of ['run', 'dive', 'knock']) {
      const p = put(g.world.players[id], -n.x * 3, -n.z * 3);
      const to = { x: n.x * Math.cos(lean) + n.z * Math.sin(lean), z: n.z * Math.cos(lean) - n.x * Math.sin(lean) };
      const go = { mx: to.x, mz: to.z, yaw: Math.atan2(to.x, to.z), sprint: true };
      if (way === 'knock') {
        g.physics.tumble(id, to.x * 16, 4, to.z * 16, 5);
        p.limp = 1;
      }
      let t = 0;
      run(g, 1.6, (q) => (q !== id ? {} : { ...go, jump: way === 'dive' && (t < 0.1 || t > 0.15) }), () => { t += TICK; return p.x * n.x + p.z * n.z > 0; });
      if (p.x * n.x + p.z * n.z > 0) through++;
      p.limp = 0;
      g.physics.standUp(id);
    }
    g.physics.free();
  }
  out['through a thin wall, of 162'] = through;

  g = arena(() => -GROUND - 3);
  a = g.world.players[1];
  Object.assign(a, { x: 0, z: 0, y: -0.5 });
  run(g, 1.5);
  const float = a.y;
  let hop = 0;
  run(g, 0.8, only(1, { jump: true }), () => { hop = Math.max(hop, a.y - float); });
  out['hop out of the water m'] = hop;
  g.physics.free();

  // Things on the other side of a wall stay where they are, whatever hits the wall.
  g = wallAt(2.2);
  [killer, a, b] = g.world.players;
  n = place(g, 'crate', 2.85, 0);
  put(a, 1.8, 0);
  run(g, 0.4);
  const rest = g.world.props[n].x;
  run(g, TICK, only(1, { ...facing, act: true }));
  run(g, 0.5);
  put(a, 1.8, 8);
  put(killer, 1.6, 0);
  run(g, TICK, only(0, { ...facing, act: true }));
  run(g, 1, only(0, facing));
  out['crate hit through a wall, moves m'] = g.world.props[n].x - rest;
  g.physics.free();

  // The killer gets up under something 1.5 m above the ground.
  g = arena(0, [box(0, 0, 3, 8, GROUND + 1.8, 0, GROUND + 1.5)]);
  killer = put(g.world.players[0], 0, 0);
  g.physics.tumble(0, 0, 0, 0, 0);
  killer.limp = 0.5;
  step = 0;
  was = killer.x;
  run(g, 1.5, undefined, () => { step = Math.max(step, Math.hypot(killer.x - was)); was = killer.x; });
  out['killer stands up under a low roof, biggest jump sideways in a tick m'] = step;
  run(g, 4, only(0, east));
  out['and walks out, at x'] = killer.x;
  g.physics.free();

  // A window: people yes, the killer no. The wall is too high for his arms, as a house has a roof on it.
  for (const id of [1, 0]) {
    g = arena(0, [box(3, 0, 0.14, 6, GROUND + 0.95), box(3, 0, 0.14, 6, GROUND + 4.6, 0, GROUND + 2.2), box(3, 3.6, 0.14, 3, GROUND + 4.6), box(3, -3.6, 0.14, 3, GROUND + 4.6)]);
    const p = put(g.world.players[id], 0, 0);
    let t = 0;
    run(g, 5, (q) => (q === id ? { ...east, sprint: true, jump: p.x > 1.4 && Math.floor(t * 4) % 2 === 0 } : {}), () => { t += TICK; return p.x > 4; });
    out[`${id ? '' : 'killer '}through a window`] = p.x > 3.2 ? 1 : 0;
    g.physics.free();
  }

  // Jumping under ceilings of all heights, by a wall at the edge of the ceiling.
  let shoved = 0;
  for (let h = 0; h < 40; h++) for (const id of [1, 0]) {
    const top = GROUND + (id ? 1.7 : 2.65) + h * 0.027;
    setMovable([]);
    SOLIDS.length = 0;
    SOLIDS.push(box(3, 0, 3, 3, top + 0.3, 0, top), box(0, 0, 0.14, 3, GROUND + 0.9), box(0, 0, 0.14, 3, top, 0, GROUND + 2.2));
    indexSolids();
    const p = put(g.world.players[id], 1, 0);
    alone(p, 2, { mx: -1, jump: true }, (t) => { p.jumpHeld = Math.floor(t * 6) % 2 === 0; return p.x < 0; });
    if (p.x < 0 && id === 0) shoved++;
    const from = put(p, 2, 0).x;
    alone(p, 1.5, { jump: true });
    if (Math.abs(p.x - from) > 0.01) shoved++;
  }
  out['thrown sideways by a ceiling, of 160'] = shoved;

  // A log lying down a slope is stepped over at its low end too.
  g = arena(0.6);
  a = g.world.players[1];
  setMovable(propSolid({ kind: 'log', x: 4, y: GROUND + 2.4 + 0.33, z: 0, q: [0, 0, Math.sin((Math.atan(0.6) - Math.PI / 2) / 2), Math.cos((Math.atan(0.6) - Math.PI / 2) / 2)] }, 0));
  put(a, 1, 0);
  out['walks up over a log on a slope s'] = alone(a, 5, east, () => a.x > 6);
  g.physics.free();

  // Knocked over while lying right beside a thin wall, head first towards it.
  g = wallAt(0);
  a = g.world.players[1];
  let out2 = 0;
  for (let i = 0; i < 16; i++) {
    put(a, -0.5, 0);
    Object.assign(a, { pose: i % 2 ? Pose.slide : Pose.low, yaw: (i * Math.PI) / 8 });
    g.physics.tumble(1, i % 4 < 2 ? 6 : 0, 2, 0, 1);
    a.limp = 0.8;
    run(g, 1.5);
    if (a.x > 0) out2++;
    g.physics.standUp(1);
    a.limp = 0;
  }
  out['knocked over beside a thin wall, through it, of 16'] = out2;
  // Sliding along it with the keys held against it.
  for (const keys of [{}, { mx: Math.SQRT1_2, mz: Math.SQRT1_2 }]) {
    put(a, -0.4, -8);
    Object.assign(a, { vx: 6.4, vz: 6.4, yaw: Math.PI / 4, pose: Pose.slide, poseTime: 0, speed: 9 });
    alone(a, 0.8, keys);
    out[`slides along a wall, keys ${'mx' in keys ? 'held' : 'free'} m`] = a.z + 8;
  }
  g.physics.free();

  // Jumping, falling and bouncing with a crate in your arms.
  g = arena();
  a = g.world.players[1];
  b = g.world.players[2];
  put(a, 0, 0);
  n = place(g, 'crate', 1.1, 0);
  run(g, 0.3);
  run(g, 0.6, only(1, { ...facing, grab: true }));
  let lag = 0;
  run(g, 0.8, (id) => (id === 1 ? { ...facing, grab: true, jump: true } : {}), () => { lag = Math.max(lag, Math.abs(a.y + 1.05 - g.world.props[n].y)); });
  out['crate in your arms, lags in a jump m'] = lag;
  a.y += 5;
  a.grounded = false;
  bodies(g)[n].setTranslation({ x: 1.05, y: a.y + 1.05, z: 0 }, true);
  run(g, 1.5, only(1, { ...facing, grab: true }));
  out['still held after falling 5 m'] = a.grip === n ? 1 : 0;
  // Somebody punches it out of them.
  put(b, 2.4, 0);
  run(g, TICK, (id) => (id === 1 ? { ...facing, grab: true } : id === 2 ? { yaw: -Math.PI / 2, act: true } : {}));
  out['punched out of your arms'] = a.grip === n ? 0 : 1;
  bodies(g)[n].setTranslation({ x: -20, y: GROUND + 1, z: -20 }, true);
  // Vault, and a jump pressed just as you come over the top.
  setMovable([box(3, 0, 0.3, 2, GROUND + 0.6)]);
  put(a, 1, 0);
  let was2 = 0;
  let dived = 0;
  let press = 0;
  for (let i = 0; i < 90; i++) {
    movePlayer(a, { ...idleInput(Math.PI / 2), ...east, sprint: true, jump: press-- > 0 }, TICK, false, false);
    if (was2 === Pose.climb && a.pose !== Pose.climb) press = 6;
    was2 = a.pose;
    if (a.pose === Pose.dive) dived = 1;
  }
  out['jump at the end of a vault dives'] = dived;
  g.physics.free();

  // Somebody thrown at a friend knocks them over.
  g = arena();
  [killer, a, b] = g.world.players;
  put(killer, 0, 0);
  put(a, 1.6, 0);
  put(b, 4, 0);
  run(g, TICK, only(0, { ...facing, act: true }));
  let bowled = 0;
  run(g, 1.5, only(0, facing), () => { if (b.limp > 0) bowled = 1; });
  out['hammered into a friend, who falls'] = bowled;
  g.physics.free();

  // Turn right round and throw: it goes where you look, and not into your back.
  g = arena();
  [killer, a, b] = g.world.players;
  put(a, 0, 0);
  n = place(g, 'crate', 1.1, 0);
  run(g, 0.3);
  run(g, 0.6, only(1, { ...facing, grab: true }));
  run(g, TICK * 4, only(1, { yaw: -Math.PI / 2, grab: true }));
  run(g, 1, only(1, { yaw: -Math.PI / 2 }));
  out['flick round and throw, crate at'] = g.world.props[n].x;
  // Diving away from somebody close behind.
  put(killer, -0.95, 10);
  put(a, 0, 10);
  Object.assign(a, { vx: 6, vy: 3, grounded: false });
  run(g, 0.5, only(1, { ...east, sprint: true, jump: true }));
  out['dive away floors who is behind'] = killer.limp > 0 ? 1 : 0;
  g.physics.free();

  // Jumping in a low room with a friend on your shoulder, and letting go.
  g = arena(0, [box(0, 0, 5, 5, GROUND + 3.2, 0, GROUND + 3)]);
  [killer, a, b] = g.world.players;
  put(a, 0, 0);
  put(b, 1, 0);
  Object.assign(b, { status: 'down', hp: 0, bleed: 60 });
  run(g, 0.3, only(1, { ...facing, grab: true }));
  run(g, 0.25, only(1, { ...facing, grab: true, jump: true }));
  run(g, 2, only(1, facing));
  out['friend let go under a ceiling, lies at m'] = b.y - GROUND;
  g.physics.free();

  // Hanging limp over the top of a wall does not last for ever.
  g = arena(0, [box(0, 0, 0.14, 6, GROUND + 2)]);
  a = g.world.players[1];
  put(a, 0, 0, GROUND + 2.1);
  g.physics.tumble(1, 0, 0, 0, 0);
  a.limp = 0.5;
  out['knocked out on top of a wall, up after s'] = run(g, 10, undefined, () => a.limp <= 0);
  g.physics.free();

  // A cliff ten metres high, three times as steep as it is wide.
  g = arena((x) => Math.min(10, Math.max(0, (x - 4) * 3)));
  for (const [name, id] of [['', 1], ['killer ', 0]] as const) {
    const p = g.world.players[id];
    for (const mash of [false, true]) {
      put(p, 0, id * 4);
      let high = 0;
      let t = 0;
      run(g, 6, () => ({ ...east, sprint: true, jump: mash && Math.floor(t * 3) % 2 === 0 }), () => { t += TICK; high = Math.max(high, p.y - GROUND); });
      out[`${name}up a cliff ${mash ? 'jumping' : 'walking'} m`] = high;
    }
  }
  g.physics.free();
  g = arena(1.1);
  a = g.world.players[1];
  put(a, -10, 0, GROUND - 11);
  let deep = 0;
  run(g, 3, only(1, { ...east, sprint: true, jump: true }), () => { deep = Math.max(deep, landHeight(a.x, a.z) - a.y); });
  run(g, 1.5, only(1, { ...east, sprint: true }));
  out['jumping uphill, feet under the ground m'] = deep;
  g.physics.free();
  return out;
}

function throwing(): Numbers {
  const out: Numbers = {};
  const game = arena();
  const [killer, a, b] = game.world.players;
  const settle = (n: number) => {
    const o = game.world.props[n];
    let still = 0;
    let lx = o.x;
    return run(game, 6, undefined, () => { still = Math.abs(o.x - lx) < 0.002 ? still + 1 : 0; lx = o.x; return still > 20; });
  };
  for (const kind of ['crate', 'keg', 'ball', 'log'] as const) {
    // Walk into it, then stop.
    put(a, 0, 0);
    let n = place(game, kind, 1.4, 0);
    const o = game.world.props[n];
    run(game, 0.4);
    let x = o.x;
    run(game, 1, only(1, east));
    out[`${kind}: pushed 1 s, moves m`] = o.x - x;
    out[`${kind}: pusher keeps m/s`] = a.vx;
    x = o.x;
    settle(n);
    out[`${kind}: rolls on m`] = o.x - x;
    put(a, 0, 0);
    n = place(game, kind, 3, 0);
    run(game, 0.4);
    x = o.x;
    let fastest = 0;
    run(game, 1, only(1, { ...east, sprint: true }), () => { fastest = Math.max(fastest, game.physics.propVelocity(n).x); });
    out[`${kind}: sprinted into, m/s`] = fastest;
    // Pick up and throw.
    put(a, 0, 0);
    place(game, kind, 1.1, 0);
    run(game, 0.4);
    out[`${kind}: lifted s`] = run(game, 1.5, only(1, { grab: true, yaw: Math.PI / 2 }), () => a.grip === n && o.y > GROUND + 0.9);
    run(game, 0.6, only(1, { grab: true, yaw: Math.PI / 2 }));
    run(game, 0.6, only(1, { grab: true, yaw: 0 }));
    // How far a held thing swings when you spin round and stop.
    let swing = 0;
    run(game, 0.5, only(1, { grab: true, yaw: Math.PI / 2 }));
    run(game, 0.5, only(1, { grab: true, yaw: Math.PI / 2 }), () => { swing = Math.max(swing, Math.hypot(o.x - a.x - 1.05, o.z - a.z)); });
    out[`${kind}: held, off centre m`] = swing;
    const turned = Math.abs(2 * (o.q[0] * o.q[1] - o.q[3] * o.q[2])) + Math.abs(2 * (o.q[1] * o.q[2] + o.q[3] * o.q[0]));
    out[`${kind}: held, tilt`] = Math.min(turned, Math.abs(1 - turned));
    out[`${kind}: carried at m/s`] = (run(game, 0.8, only(1, { ...east, grab: true, sprint: true })), a.vx);
    run(game, 0.5, only(1, { grab: true, yaw: Math.PI / 2 }));
    x = a.x;
    let y = 0;
    let landed = 0;
    run(game, 2, only(1, { yaw: Math.PI / 2, pitch: 0 }), () => {
      y = Math.max(y, o.y - GROUND);
      if (!landed && o.y < GROUND + 0.6 && game.physics.propVelocity(n).y > -1 && a.grip < 0) landed = o.x - x;
    });
    out[`${kind}: thrown level, lands m`] = landed;
    out[`${kind}: thrown level, peak m`] = y;
    settle(n);
    out[`${kind}: thrown level, rests m`] = o.x - x;
    // Punch.
    put(a, 0, 0);
    place(game, kind, 1.1, 0);
    run(game, 0.4);
    x = o.x;
    run(game, TICK, only(1, { act: true, yaw: Math.PI / 2 }));
    settle(n);
    out[`${kind}: punched m`] = o.x - x;
    bodies(game)[n].setTranslation({ x: -28, y: GROUND + 1, z: -26 }, true);
  }
  // Food.
  put(a, 0, 0);
  a.food = 2;
  const nut = game.world.items.find((i) => i.kind === 'coconut')!;
  game.physics.takeItem(nut.id);
  nut.holder = -3;
  for (const pitch of [0, -0.4]) {
    put(a, 0, 0);
    a.food = 1;
    run(game, TICK, only(1, { feed: true, yaw: Math.PI / 2, pitch }));
    let first = 0;
    const item = game.world.items.find((i) => i.thrower === 1 && i.hot > 0)!;
    let air = 0;
    run(game, 3, undefined, () => { if (!first) { air += TICK; if (item.y < GROUND + 0.2) first = item.x; } });
    out[`coconut at ${pitch}, lands m`] = first;
    out[`coconut at ${pitch}, flies s`] = air;
    out[`coconut at ${pitch}, rests m`] = item.x;
    game.physics.takeItem(item.id);
    item.holder = -3;
  }
  // Knockback.
  put(killer, 0, 0);
  put(a, 1.6, 0);
  let up = 0;
  run(game, TICK, only(0, { act: true, yaw: Math.PI / 2 }));
  let x = a.x;
  let time = run(game, 5, only(0, { yaw: Math.PI / 2 }), () => { up = Math.max(up, a.y - GROUND); return a.limp <= 0 && a.x > x + 0.5; });
  out['mallet: thrown back m'] = a.x - x;
  out['mallet: peak m'] = up;
  out['mallet: back on feet s'] = time;
  put(b, 1, 5);
  put(a, 0, 5);
  put(killer, -20, 0);
  x = b.x;
  run(game, TICK, only(1, { act: true, yaw: Math.PI / 2 }));
  run(game, 1);
  out['punch: shoves m'] = b.x - x;
  let hits = 0;
  for (; hits < 20 && b.limp <= 0; hits++) {
    put(a, b.x - 1, b.z);
    run(game, TICK, only(1, { act: true, yaw: Math.PI / 2 }));
    run(game, 0.4);
  }
  out['punch: hits to knock out'] = hits + 1;
  x = b.x;
  out['knocked out s'] = run(game, 6, undefined, () => b.limp <= 0) + 0.4;
  out['knocked out, slides m'] = b.x - x;
  // Tackle, once they can be floored again.
  run(game, 2);
  put(a, 0, 8);
  put(b, 8, 8);
  run(game, 0.8, only(1, { ...east, sprint: true }));
  run(game, 0.1, only(1, { ...east, sprint: true, jump: true }));
  run(game, TICK, only(1, { ...east, sprint: true }));
  time = run(game, 0.6, only(1, { ...east, sprint: true, jump: true }), () => b.limp > 0);
  out['tackle lands'] = b.limp > 0 ? 1 : 0;
  x = b.x;
  out['tackle: victim down s'] = run(game, 5, undefined, () => b.limp <= 0);
  out['tackle: victim slides m'] = b.x - x;
  out['tackle: tackler down longer s'] = run(game, 5, undefined, () => a.limp <= 0);
  // Doll on a hill.
  game.physics.free();
  const hill = arena(-0.45);
  const p = put(hill.world.players[1], 0, 0);
  hill.physics.tumble(1, 5, 3, 0, 1);
  p.limp = 1;
  run(hill, 4, undefined, () => p.limp <= 0);
  out['knocked down a hill, slides m'] = p.x;
  hill.physics.free();
  return out;
}

const args = (globalThis as unknown as { process?: { argv: string[] } }).process?.argv;
if (args?.[1]?.endsWith('feel.mjs')) {
  await physicsReady;
  for (const kind of ['survivor', 'killer', 'carrying', 'swimming'] as const) console.log(`guest drift, ${kind} m`.padEnd(36), guestDrift(kind).toFixed(3));
  const numbers = measure();
  for (const [k, v] of Object.entries(numbers)) console.log(k.padEnd(36), v.toFixed(2));
}
