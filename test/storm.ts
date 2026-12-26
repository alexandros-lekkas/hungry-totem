/**
 * Players who press anything, anywhere, and a judge who watches every moment of it. The same number gives the same storm, so
 * what goes wrong once can be played again: `node tools/storm.mjs --from <number> --count 1 --trace`.
 */
import { mayHear, packFrame, packInfo, unpackFrame, type Info } from '../src/net/wire';
import { Bots } from '../src/sim/bots';
import { GONE, ON_GROUND, PERSON, REACH, TICK, Game, idleInput, isPart, type Input, type Item, type Player, type Seat } from '../src/sim/game';
import { BOAT, HELM, HIDING_SPOTS, LOCKS, PIER_SIZE, PLACES, dist, floorAt, inlandAt, landHeight, makeRng, setMovable, withLock, type Vec2 } from '../src/sim/island';
import { Pose, movePlayer, reach } from '../src/sim/move';
import { absent } from '../src/sim/prowl';
import { findPath } from '../src/sim/path';
import { loadGame, saveGame } from '../src/sim/save';
import { gripped } from '../src/sim/bored';
import { joined } from '../src/sim/stranded';
import { TWISTS, looseSolids } from '../src/sim/twists';
import { vaultOf } from '../src/sim/vaults';

export interface Fault { storm: number; at: number; what: string }
export interface Report { storm: number; faults: Fault[]; seconds: number; over: boolean; seen: Record<string, number>; about: string }

// --- What can be reached ------------------------------------------------------------------------------------

/** Can anybody get their hands on it? First by looking at the map, then by trying hard. */
export function gettable(p: Player, at: Vec2 & { y: number }): boolean {
  for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) {
    const [x, z] = [Math.round(at.x) + dx, Math.round(at.z) + dz];
    if (joined(x, z) && reach({ x, z, y: floorAt(x, z, landHeight(x, z) + 0.5, 0.3).y }, at) < REACH * 0.95) return true;
    if (landHeight(x, z) < -1.2 && inlandAt(x, z) > -27 && reach({ x, z, y: -1.05 }, at) < REACH * 0.95) return true;
  }
  const rng = makeRng(7);
  const from: Vec2[] = [];
  for (let r = 1; r < 16 && from.length < 24; r++) for (let a = 0; a < 6.28; a += 0.5) {
    const s = { x: at.x + Math.sin(a) * r, z: at.z + Math.cos(a) * r };
    if (joined(s.x, s.z)) from.push(s);
  }
  // From as high as it lies too: a bridge is walked onto from its ends, not from the gorge under it.
  for (let r = 2, more = 0; r < 16 && more < 12; r++) for (let a = 0; a < 6.28; a += 0.25) {
    const s = { x: at.x + Math.sin(a) * r, z: at.z + Math.cos(a) * r };
    if (landHeight(s.x, s.z) > at.y - 1.4 && joined(s.x, s.z) && ++more <= 12) from.push(s);
  }
  for (let n = 0; n < 120 && from.length; n++) {
    const s = from[Math.floor(rng() * from.length)];
    const c: Player = { ...structuredClone(p), ...s, y: floorAt(s.x, s.z, landHeight(s.x, s.z) + 0.5, 0.3).y, role: 'survivor', status: 'up', vx: 0, vy: 0, vz: 0, stun: 0, limp: 0, carry: -1, grip: -1, heldBy: -1, hiding: -1, fuse: 0, pose: Pose.stand, stamina: 100 };
    let off = 0;
    for (let t = 0; t < 600; t++) {
      if (t % 40 === 0) off = (rng() - 0.5) * 2.4;
      const a = Math.atan2(at.x - c.x, at.z - c.z) + off;
      movePlayer(c, { ...idleInput(a), mx: Math.sin(a), mz: Math.cos(a), sprint: true, jump: t % 24 < (n % 2 ? 6 : 20) }, TICK, false, false);
      if (reach(c, at) < REACH) return true;
    }
  }
  return false;
}

/** Not even every direction, jumping too, gets this body back to where people walk, or into the sea. */
export function trapped(p: Player): boolean {
  for (const jump of [false, true]) for (let a = 0; a < 6.28; a += Math.PI / 8) {
    const c: Player = { ...structuredClone(p), stamina: 100, heldBy: -1, stun: 0, snared: 0 };
    for (let i = 0; i < 300; i++) {
      const b = a + (i > 150 ? 0.9 : 0);
      movePlayer(c, { ...idleInput(b), mx: Math.sin(b), mz: Math.cos(b), jump: jump && i % 30 < 8 }, TICK, false, false);
      if ((joined(c.x, c.z) || c.y < -0.6) && (i > 8 || dist(c, p) > 0.5)) return false;
    }
  }
  return true;
}

// --- The storm ----------------------------------------------------------------------------------------------

interface Whim { until: number; kind: 'brain' | 'go' | 'mash' | 'still' | 'run'; to?: Vec2; path?: Vec2[]; keys: Partial<Input>; often: number }
const ROOMS = [2, 5, 8, 3, 5, 6, 4, 8, 7, 5];

export interface Options { seconds?: number; trace?: (line: string) => void; /** Then computer players play it to its end. */ finish?: number; /** Some load for long, or never say they have. */ late?: boolean }

export function storm(number: number, { seconds = 90, trace, finish = 1500, late = false }: Options = {}): Report {
  const rng = makeRng(number * 7919 + 17);
  const slow = makeRng(number * 31 + 5);
  const any = <T>(list: readonly T[]): T => list[Math.floor(rng() * list.length)];
  const n = ROOMS[number % ROOMS.length];
  const map = number % 5 === 4 ? withLock(1000 + number) : 1000 + number;
  const twist = number % 3 === 0 ? undefined : TWISTS[number % TWISTS.length];
  const seats: Seat[] = Array.from({ length: n }, (_, i) => ({ name: `P${i}`, bot: false, look: i }));
  /** The tick from which on each is there. The dice of the storm itself stay as they are. */
  const comes = seats.map(() => (!late || slow() < 0.4 ? 0 : slow() < 0.25 ? Infinity : Math.floor(slow() * 45 / TICK)));
  let game = new Game(seats, number, map, undefined, undefined, twist);
  let bots = new Bots(game, number);
  const faults: Fault[] = [];
  const known = new Set<string>();
  const seen: Record<string, number> = {};
  const count = (what: string) => (seen[what] = (seen[what] ?? 0) + 1);
  let tick = 0;
  const fault = (what: string, more = '') => {
    // Each kind once in a storm.
    if (known.has(what)) return;
    known.add(what);
    faults.push({ storm: number, at: tick, what: `${what} ${more}` });
    trace?.(`!! ${tick} ${what} ${more}`);
  };
  const near = (p: Vec2) => `(${p.x.toFixed(1)}, ${p.z.toFixed(1)}) ${PLACES.reduce((a, b) => (dist(a, p) < dist(b, p) ? a : b)).name}`;
  const whims: Whim[] = [];
  const lain = new Map<number, { x: number; z: number; ticks: number; asked: boolean }>();
  let info: Info = packInfo(game.world);
  const w = () => game.world;

  /** Somewhere worth being. */
  const goal = (p: Player): Vec2 => {
    const { items, players } = w();
    const pick = rng();
    if (pick < 0.2) return any(game.parts);
    if (pick < 0.35) return HELM;
    if (pick < 0.45) return any(HIDING_SPOTS);
    if (pick < 0.65) return any(players.filter((q) => q !== p));
    if (pick < 0.75) return any(items.filter((i) => i.holder === ON_GROUND));
    if (pick < 0.8 && LOCKS.length) return any(LOCKS);
    if (pick < 0.87) return { x: BOAT.x + (rng() - 0.5) * 30, z: BOAT.z + (rng() - 0.5) * 30 };
    const a = rng() * 6.28;
    const r = rng() * (w().size + 30);
    return { x: Math.cos(a) * r, z: Math.sin(a) * r };
  };
  const buttons = (): Partial<Input> => ({
    sprint: rng() < 0.6, jump: rng() < 0.2, use: rng() < 0.45, grab: rng() < 0.3, first: rng() < 0.3, pitch: (rng() - 0.5) * 2.4,
    tapUse: rng() < 0.3, act: rng() < 0.3, feed: rng() < 0.25, drop: rng() < 0.1, lantern: rng() < 0.05, emote: rng() < 0.05 ? 1 + Math.floor(rng() * 6) : 0,
  });
  const whim = (p: Player): Whim => {
    const pick = rng();
    const kind = pick < 0.2 ? 'brain' : pick < 0.6 ? 'go' : pick < 0.75 ? 'mash' : pick < 0.83 ? 'still' : 'run';
    const it: Whim = { until: tick + 20 + rng() * (kind === 'go' ? 600 : 240), kind, keys: buttons(), often: 4 + Math.floor(rng() * 30) };
    if (kind === 'go') {
      it.to = goal(p);
      if (rng() < 0.7) it.path = findPath(p, it.to);
    } else if (kind === 'run') {
      const a = rng() * 6.28;
      it.to = { x: p.x + Math.cos(a) * 99, z: p.z + Math.sin(a) * 99 };
    }
    return it;
  };
  const press = (p: Player): Input => {
    if (tick < comes[p.id]) return { ...idleInput(p.aim), here: false };
    let m = whims[p.id];
    if (!m || tick >= m.until) m = whims[p.id] = whim(p);
    if (m.kind === 'brain') return { ...bots.think(p), here: true };
    if (m.kind === 'mash') return { ...idleInput(rng() * 6.28 - 3.14), mx: rng() * 2 - 1, mz: rng() * 2 - 1, ...buttons(), here: true };
    const input = { ...idleInput(p.aim), ...m.keys, here: true };
    // A tap is one tick long.
    if (tick % m.often) Object.assign(input, { tapUse: false, act: false, feed: false, drop: false, lantern: false, emote: 0 });
    input.jump &&= tick % 40 < 10;
    if (m.kind === 'still') return input;
    while (m.path && m.path.length > 1 && dist(p, m.path[0]) < 0.6) m.path.shift();
    const to = m.path?.[0] ?? m.to!;
    const d = dist(p, m.to!);
    const a = Math.atan2(to.x - p.x, to.z - p.z);
    input.yaw = a;
    if (d > 0.8 || m.kind === 'run') Object.assign(input, { mx: Math.sin(a), mz: Math.cos(a) });
    return input;
  };

  /** What would take minutes on foot, or what happens around the match. */
  const fate = () => {
    const { players, items } = w();
    const p = any(players);
    const free = p.status === 'up' && p.limp <= 0 && p.hiding < 0 && p.heldBy < 0 && p.grip < 0 && p.under <= 0 && p.snared <= 0 && p.pose !== Pose.climb;
    const set = (q: Player, at: Vec2, high?: number) => Object.assign(q, { x: at.x, z: at.z, y: floorAt(at.x, at.z, high ?? landHeight(at.x, at.z) + 0.5, 0.3).y, vx: 0, vy: 0, vz: 0, grounded: true, pose: Pose.stand, poseTime: 0 });
    const pick = rng();
    if (pick < 0.4 && free) {
      // A long walk.
      const to = goal(p);
      for (let i = 0; i < 40; i++) {
        const s = { x: to.x + (rng() - 0.5) * (4 + i * 0.3), z: to.z + (rng() - 0.5) * (4 + i * 0.3) };
        if (!joined(s.x, s.z)) continue;
        count('walk');
        return set(p, s);
      }
    } else if (pick < 0.55 && free && p.role !== 'killer') {
      count('aboard');
      set(p, HELM, PIER_SIZE.top + 0.5);
    } else if (pick < 0.7 && free && p.carry < 0) {
      // Somebody worked at it for long.
      const part = any(game.parts.filter((i) => i.holder === ON_GROUND && i.lost <= 0 && vaultOf(w(), i) < 0));
      if (!part || p.role === 'killer') return;
      part.stuck = 0;
      part.holder = p.id;
      p.carry = part.id;
      game.physics.takeItem(part.id);
      count('part');
      if (rng() < 0.5) set(p, HELM, PIER_SIZE.top + 0.5);
    } else if (pick < 0.78) {
      if (!p.bot && rng() < 0.6) game.leave(p.id);
      else p.bot = false;
      count('leaves');
    } else if (pick < 0.84) {
      const text = JSON.stringify(saveGame(game));
      const before = JSON.stringify(w());
      game.physics.free();
      game = loadGame(JSON.parse(text), rng);
      setMovable(looseSolids(w()));
      if (JSON.stringify(w()) !== before) fault('a saved match comes back different');
      bots = new Bots(game, number + tick);
      count('reload');
    } else if (pick < 0.9 && free) {
      p.food = 3;
      if (p.role !== 'killer') p.powder = 1;
    } else if (pick < 0.94) w().hunger += 30;
    else if (pick < 0.97 && free && p.role !== 'killer') p.hp = 1;
    else if (free && p.carry < 0 && p.role !== 'killer') {
      const gun = items.find((i) => i.kind === 'musket' && i.holder === ON_GROUND && i.lost <= 0);
      if (!gun) return;
      Object.assign(gun, { holder: p.id, loaded: true });
      p.carry = gun.id;
      game.physics.takeItem(gun.id);
    }
  };

  // --- The judge ---

  const judge = () => {
    const { players, items, props, phase, twist } = w();
    for (const p of players) {
      for (const [key, v] of Object.entries(p)) if (typeof v === 'number' && !Number.isFinite(v)) fault(`${key} is ${v}`, p.name);
      const who = `${p.name} ${p.role} ${p.status} ${near(p)} y ${p.y.toFixed(1)}`;
      if (p.carry >= 0 && items[p.carry]?.holder !== p.id) fault('carries what is not theirs', who);
      if (p.heldBy >= 0 && players[p.heldBy].grip !== PERSON + p.id) fault('held by nobody', who);
      if (p.grip >= PERSON && players[p.grip - PERSON].heldBy !== p.id) fault('holds nobody', who);
      if (p.carry >= 0 && p.grip >= 0) fault('hands twice full', who);
      if (p.hiding >= 0 && (p.status !== 'up' || p.carry >= 0 || p.grip >= 0 || p.limp > 0)) fault('hides, but', `${who} carry ${p.carry} grip ${p.grip} limp ${p.limp}`);
      if (p.hiding >= 0 && players.some((q) => q !== p && q.hiding === p.hiding)) fault('two in one hide', who);
      // The totem takes a traitor off the boat with whatever they hold, and the match is over (settle in weight.ts).
      if ((p.status === 'down' || (p.status === 'ghost' && !(phase === 'over' && p.role === 'traitor'))) && p.carry >= 0) fault('carries while not on their feet', who);
      if (p.status === 'up' && p.hp <= 0) fault('up without a heart', who);
      if (p.hp > 3 && p.status !== 'ghost') fault('too many hearts', who);
      if (p.food > 3 || p.food < 0) fault('food', `${p.food}`);
      const ground = landHeight(p.x, p.z);
      if (ground > -0.3 && (p.status === 'up' || p.status === 'down') && !gripped(p) && p.y < ground - 0.9 && !(p.limp > 0 && p.y > ground - 1.6)) fault('under the ground', `${who} ground ${ground.toFixed(1)}`);
      if (p.y > ground + 40) fault('up in the sky', who);
      // Whoever rows off still owing the totem is taken by it out there, as the match ends (settle in weight.ts).
      if (p.status !== 'escaped' && !(phase === 'over' && twist?.name === 'rowboat' && twist.rower === p.id) && inlandAt(p.x, p.z) < -46) fault('out at sea', who);
    }
    if (phase !== 'over' && !players.some((p) => p.role === 'survivor' && p.status === 'up') && phase === 'play') fault('goes on with nobody left');
    for (const i of items) {
      if (!Number.isFinite(i.x + i.y + i.z + i.lost + i.hot)) fault('an item is nowhere', i.kind);
      if (i.holder >= 0 && players[i.holder]?.carry !== i.id) fault('held, but not carried', i.kind);
      if (isPart(i) && i.holder === GONE) fault('a part is gone', i.kind);
      if (i.kind === 'totem' && i.holder < ON_GROUND) fault('the totem is gone');
      if (i.y < landHeight(i.x, i.z) - 1.5 && i.holder === ON_GROUND && i.lost <= 0) fault('an item under the ground', `${i.kind} ${near(i)} y ${i.y.toFixed(1)} ground ${landHeight(i.x, i.z).toFixed(1)}`);
    }
    for (const o of props) if (!Number.isFinite(o.x + o.y + o.z)) fault('a crate is nowhere');
  };

  const needed = (i: Item) => isPart(i) || i.kind === 'totem';
  /** Once a second. */
  const look = () => {
    const { players, items, phase } = w();
    if (phase !== 'play') return;
    for (const i of items) {
      if (!needed(i) || i.holder !== ON_GROUND || i.lost > 0) {
        lain.delete(i.id);
        continue;
      }
      const was = lain.get(i.id);
      if (!was || dist(was, i) > 0.5) lain.set(i.id, { x: i.x, z: i.z, ticks: tick, asked: false });
      // It has had time to fall down, or to wash up.
      else if (!was.asked && tick - was.ticks > 60 * 20) {
        was.asked = true;
        if (vaultOf(w(), i) < 0 && !gettable(players[0], i)) fault('out of reach', `${i.kind} at (${i.x.toFixed(1)}, ${i.y.toFixed(1)}, ${i.z.toFixed(1)}) ground ${landHeight(i.x, i.z).toFixed(1)} ${near(i)}, thrown by ${i.thrower}`);
      }
    }
    for (const p of players) {
      if ((tick / 60 + p.id) % 6 === 0 && p.status === 'up' && p.limp <= 0 && p.hiding < 0 && p.under <= 0 && p.pose !== Pose.climb && !LOCKS.some((l) => dist(l, p) < 9) && trapped(p)) fault('stuck', `${p.name} ${p.role} pose ${p.pose} ${near(p)} y ${p.y.toFixed(1)} ground ${landHeight(p.x, p.z).toFixed(1)}`);
    }
    // What a guest is told.
    for (const v of players) {
      const frame = packFrame(w(), v.id);
      if (frame.flat().some((x) => !Number.isSafeInteger(x))) fault('not a number on the wire');
      const got = unpackFrame(frame, info);
      if (got.players.length !== players.length || got.items.length !== items.length) fault('a guest misses somebody or something');
      for (const q of got.players) {
        if (q.id === v.id) continue;
        if (q.role === 'traitor') fault('a guest reads the traitor');
        if (q.deal || q.dealTime || q.grace || q.trick || q.bored || q.stamina || q.cooldown || q.paid) fault('a guest reads somebody\'s secrets');
        // Friends see how long a fallen one has left, in whole seconds. The killer never does.
        if (q.bleed && (v.role === 'killer' || q.status !== 'down' || !Number.isInteger(q.bleed))) fault('a guest reads how long somebody has left');
      }
    }
  };

  const step = (input: (p: Player) => Input) => {
    const spared = late ? w().players.filter((p) => absent(w(), p)).map((p) => ({ p, hp: p.hp })) : [];
    if (spared.length) seen.spared = 1;
    for (const p of w().players) game.drive(p, input(p));
    game.step();
    for (const { p, hp } of spared) if (p.hp < hp || p.snared > 0 || p.heldBy >= 0 && w().players[p.heldBy].role === 'killer') fault('hurt while they load', `${p.name} hp ${p.hp} snared ${p.snared} held by ${p.heldBy}`);
    if (w().phase === 'reveal' && tick > 60 * 30.5) fault('never begins');
    const over = w().phase === 'over';
    for (const e of game.events.splice(0)) {
      if (e.type === 'ping') bots.hear(e);
      for (const v of w().players) if (e.type === 'tip' && e.to !== v.id && mayHear(e, v, w())) fault('a tip for somebody else');
      if (e.type === 'end' && !over) fault('told how it ended before it did');
    }
    tick++;
    judge();
    if (tick % 60 === 0) {
      info = packInfo(w());
      look();
    }
  };

  const status = w().players.map((p) => p.status);
  try {
    while (tick < seconds / TICK && w().phase !== 'over') {
      if (w().phase === 'play' && rng() < 1 / 100) fate();
      step(press);
      w().players.forEach((p, i) => {
        if (p.status !== status[i]) {
          trace?.(`${tick} ${p.name} ${p.role}: ${status[i]} -> ${p.status} ${near(p)}`);
          status[i] = p.status;
          count(p.status);
        }
      });
      if (w().sailing > 0) seen.sails = 1;
      if (tick % 600 === 0) trace?.(`${tick} ${w().players.map((p) => `${p.name} ${p.role[0]}${p.status} ${p.hp} ${whims[p.id]?.kind} ${near(p)}${p.carry >= 0 ? ` ${w().items[p.carry].kind}` : ''}`).join(' | ')}`);
    }
    // Everybody comes to their senses: from anywhere it got to, the match can still be played to its end.
    const from = w().time;
    // Really computer players: friends leave the lock to people, and would wait for each other for ever.
    for (const p of w().players) p.bot = true;
    while (w().phase !== 'over' && w().time < from + finish) step((p) => bots.think(p));
    if (finish >= 900 && w().phase !== 'over') fault('never ends', `after ${Math.round(w().time)} s, parts ${game.parts.map((i) => `${i.kind} ${i.holder} (${i.x.toFixed()}, ${i.y.toFixed(1)}, ${i.z.toFixed()}) stuck ${i.stuck.toFixed()} lost ${i.lost.toFixed()}`).join(', ')}; ${w().players.map((p) => `${p.role} ${p.status} hiding ${p.hiding} ${near(p)}`).join(', ')}`);
  } catch (e) {
    fault(`breaks: ${(e as Error).stack?.split('\n').slice(0, 4).join(' ')}`);
  }
  if (w().players.some((p) => p.status === 'escaped' && !p.role)) fault('who');
  const over = w().phase === 'over';
  game.physics.free();
  return { storm: number, faults, seconds: w().time, over, seen, about: `${n} players, map ${map}, ${twist ?? 'plain'}, ${w().killerLook}` };
}
