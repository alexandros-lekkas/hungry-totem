/** Plays parts of the game into a file instead of the speakers, using the real code. Driven by listen.mjs. */
import { Sound } from '../src/audio';
import { GuestSession, HostSession } from '../src/net/session';
import { fillWithBots } from '../src/net/lobby';
import { TICK, idleInput, type Game, type Input, type KillerLook, type Player, type World } from '../src/sim/game';
import { BLOCKS, BOAT, DECOR, FALLS, HIDING_SPOTS, PIER, PLACES, STREAMS, clearLine, inRavine, landHeight, pavedAt, pierPoint, type Vec2 } from '../src/sim/island';
import { groundAt, roofed, sea, walled } from '../src/audio/ground';
import { Pose } from '../src/sim/move';
import { physicsReady } from '../src/sim/physics';
import { Leveller, Pause, aside, loudness, mouthpiece } from '../src/voice';

interface Stage {
  sound: Sound;
  session: HostSession;
  game: Game;
  world: World;
  me: Player;
  killer: Player;
  /** Seconds since the start. */
  t: number;
  once(at: number, name: string, what: () => void): void;
  put(p: Player, at: Vec2, more?: Partial<Player>): void;
}
interface Scene {
  seconds: number;
  /** Bots play and you are one of them. */
  bots?: boolean;
  role?: 'survivor' | 'killer' | 'traitor';
  look?: KillerLook;
  begin?(s: Stage): void;
  step?(s: Stage): Input | void;
  /** You are a friend in someone else's room and know only what the host sends. */
  guest?: boolean;
  /** The totem keeps its mouth shut. */
  hush?: boolean;
  /** No match at all. */
  menu?: boolean;
}

const place = (name: string) => PLACES.find((p) => p.name === name) ?? PLACES[1];
const walk = (yaw: number, sprint = false): Input => ({ ...idleInput(yaw), mx: Math.sin(yaw), mz: Math.cos(yaw), sprint });
/** Flat ground of one kind, for walking on. */
function find(ok: (x: number, z: number, h: number) => boolean): Vec2 {
  for (let r = 0; r < 200; r += 2) for (let a = 0; a < 6.28; a += 0.11) {
    const [x, z] = [Math.sin(a) * r, Math.cos(a) * r];
    if (DECOR.some((d) => Math.hypot(d.x - x, d.z - z) < 3)) continue;
    if (ok(x, z, landHeight(x, z)) && ok(x + 1, z + 1, landHeight(x + 1, z + 1))) return { x, z };
  }
  return { x: 0, z: 0 };
}
const open = () => find((x, z, h) => h > 2.2 && pavedAt(x, z) < 0.1);
const LOOKS: KillerLook[] = ['fisherman', 'clown', 'hermit'];
/** Moves a body along by hand, so foley hears real motion. */
const glide = (p: Player, from: Vec2, to: Vec2, t: number, speed: number) => {
  const long = Math.hypot(to.x - from.x, to.z - from.z);
  const u = Math.min(1, (t * speed) / long);
  const [x, z] = [from.x + (to.x - from.x) * u, from.z + (to.z - from.z) * u];
  const yaw = Math.atan2(to.x - from.x, to.z - from.z);
  Object.assign(p, { x, z, y: Math.max(0, landHeight(x, z)), yaw, aim: yaw, speed: u < 1 ? speed : 0, vx: 0, vz: 0, vy: 0, grounded: true, limp: 0 });
};

let spots: Record<'wet' | 'sea' | 'beach' | 'land', Vec2> | undefined;
let quiet: Vec2 | undefined;
let path: { yaw: number; at(r: number): Vec2 } | undefined;

/** How far somebody has come after `t` seconds of walking, standing, running and walking again. */
const PLAN: [seconds: number, speed: number][] = [[8, 5], [1.3, 0], [5, 5], [4, 7], [1.7, 5]];
const LAP = PLAN.reduce((n, [s]) => n + s, 0);
function gone(t: number): { far: number; speed: number } {
  let far = Math.floor(t / LAP) * PLAN.reduce((n, [s, v]) => n + s * v, 0);
  let left = t % LAP;
  for (const [s, v] of PLAN) { if (left < s) return { far: far + left * v, speed: v }; far += s * v; left -= s; }
  return { far, speed: 0 };
}
/** Round and round a circle, by the plan above. */
function roam(p: Player, c: Vec2 & { y?: number }, radius: number, t: number, from = 0, steady = false): void {
  const { far, speed } = steady ? { far: t * 5, speed: 5 } : gone(t);
  const a = from + far / radius;
  const [x, z] = [c.x + Math.sin(a) * radius, c.z + Math.cos(a) * radius];
  Object.assign(p, { x, z, y: c.y ?? Math.max(0, landHeight(x, z)), yaw: a + 1.57, aim: a + 1.57, speed, vx: 0, vy: 0, vz: 0, grounded: true, limp: 0, pose: Pose.stand });
}
/** The middle of a ring of ground of one kind with nothing standing on it, and trees or not about it. */
function ring(radius: number, kind: string, ok: (x: number, z: number) => boolean = () => true): Vec2 {
  for (let r = 0; r < 200; r += 3) for (let a = 0; a < 6.28; a += 0.13) {
    const [x, z] = [Math.sin(a) * r, Math.cos(a) * r];
    if (!ok(x, z)) continue;
    let good = true;
    for (let i = 0; good && i < 24; i++) {
      const [u, v] = [x + Math.sin(i * 0.262) * radius, z + Math.cos(i * 0.262) * radius];
      good = groundAt({ x: u, z: v, y: landHeight(u, v) }) === kind && !DECOR.some((d) => Math.hypot(d.x - u, d.z - v) < 1) && !BLOCKS.some((b) => Math.hypot(b.x - u, b.z - v) < Math.hypot(b.hx, b.hz) + 0.4);
    }
    if (good) return { x, z };
  }
  throw new Error(`no ring of ${kind}`);
}
const jungle = () => ring(9, 'grass', (x, z) => sea({ x, z }).away > 25 && DECOR.filter((d) => ['jungle', 'tree', 'palm'].includes(d.kind) && Math.hypot(d.x - x, d.z - z) < 22).length > 8);
/** A wooden floor under a roof. */
const indoors = () => {
  for (const b of BLOCKS) {
    const y = b.y + b.hy;
    if (b.hx > 2.2 && b.hz > 2.2 && roofed({ x: b.x, z: b.z, y }) && [0, 1, 2, 3].every((i) => { const q = { x: b.x + Math.sin(i * 1.57) * 1.6, z: b.z + Math.cos(i * 1.57) * 1.6, y }; return groundAt(q) === 'planks' && roofed(q); })) return { x: b.x, z: b.z, y };
  }
  throw new Error('no floor');
};
const memo = new Map<string, Vec2 & { y?: number }>();
const spot = (name: string, make: () => Vec2 & { y?: number }) => { if (!memo.has(name)) { memo.set(name, make()); console.log(name, JSON.stringify(memo.get(name))); } return memo.get(name)!; };
const alone = (s: Stage, ...but: Player[]) => s.world.players.forEach((p, i) => { if (p !== s.me && !but.includes(p)) s.put(p, { x: 185 + i, z: 185 }); });

const SCENES: Record<string, Scene> = {
  /** One walk on grass among trees, then the same on a wooden floor. */
  steps: {
    seconds: 40, hush: true, begin: (s) => alone(s),
    step: (s) => {
      alone(s);
      if (s.t < 20) roam(s.me, spot('jungle', jungle), 9, s.t);
      else roam(s.me, spot('indoors', indoors), 1.7, s.t - 20);
      s.once(20, 'wood', () => undefined);
    },
  },
  'steps-steady': { seconds: 20, hush: true, begin: (s) => alone(s), step: (s) => { alone(s); roam(s.me, spot('jungle', jungle), 9, s.t, 0, true); } },
  'mix-alone': { seconds: 120, begin: (s) => alone(s), step: (s) => { alone(s); roam(s.me, spot('jungle', jungle), 9, s.t); } },
  'mix-friends': { seconds: 120, begin: (s) => alone(s), step: (s) => {
    const c = spot('jungle', jungle);
    const friends = s.world.players.filter((p) => p !== s.me && p !== s.killer);
    alone(s, ...friends);
    roam(s.me, c, 9, s.t);
    friends.slice(0, 3).forEach((p, i) => { roam(p, c, 9 - i * 1.5, s.t, 0.35 + i * 0.3); p.lantern = i < 2; });
    friends.slice(3).forEach((p) => s.put(p, { x: 185, z: 185 }));
  } },
  'mix-part': { seconds: 120, begin: (s) => alone(s), step: (s) => {
    alone(s);
    const k = s.world.items.findIndex((i) => i.kind === (s.t < 60 ? 'fuel can' : 'battery'));
    s.world.items.forEach((o, i) => { if (o.holder === 0 && i !== k) { o.holder = -1; Object.assign(o, { x: 180, z: 180 }); } });
    s.world.items[k].holder = 0; s.me.carry = k;
    roam(s.me, spot('jungle', jungle), 9, s.t);
  } },
  /** He comes from forty metres, runs after you, loses you, and comes again. */
  'mix-hunted': { seconds: 120, begin: (s) => { alone(s); s.world.killerWait = 0; }, step: (s) => {
    alone(s, s.killer); s.world.killerWait = 0;
    const c = spot('jungle', jungle);
    roam(s.me, c, 9, s.t);
    const u = s.t % 40;
    const gap = u < 14 ? 45 - u * 2.6 : u < 28 ? 7 - 3.5 * Math.sin((u - 14) / 14 * 3.14) : 7 + (u - 28) * 4;
    const a = Math.atan2(s.me.x - c.x, s.me.z - c.z) - Math.min(2.2, gap / 9);
    const out = 9 + Math.max(0, gap - 14);
    const at = { x: c.x + Math.sin(a) * out, z: c.z + Math.cos(a) * out };
    const speed = u < 14 ? 5.3 : 6.6;
    Object.assign(s.killer, { ...at, y: Math.max(0, landHeight(at.x, at.z)), yaw: a + 1.57, aim: a + 1.57, speed, vx: 0, vy: 0, vz: 0, grounded: true, limp: 0 });
    s.me.stamina = u > 14 && u < 28 ? 40 : 90;
  } },
  'mix-sea': { seconds: 120, begin: (s) => alone(s), step: (s) => { alone(s); roam(s.me, spot('beach', () => ring(5, 'sand', (x, z) => sea({ x, z }).away < 12)), 5, s.t); } },
  'mix-house': { seconds: 120, begin: (s) => alone(s), step: (s) => { alone(s); roam(s.me, spot('indoors', indoors), 1.7, s.t); } },
  'mix-killer': { seconds: 120, role: 'killer', begin: (s) => { s.world.killerWait = 0; }, step: (s) => {
    s.world.killerWait = 0;
    const c = spot('jungle', jungle);
    roam(s.me, c, 9, s.t);
    s.world.players.filter((p) => p !== s.me).forEach((p, i) => roam(p, c, i < 2 ? 13 + 2 * i : 28 + 3 * i, s.t + i * 5, 0.4 + i * 0.6));
  } },
  /** He is on your heels and strikes every eight seconds; friends hit back in between. As loud as it gets. */
  'mix-hits': { seconds: 60, begin: (s) => { alone(s); s.world.killerWait = 0; }, step: (s) => {
    const mate = s.world.players.find((p) => p !== s.me && p !== s.killer)!;
    alone(s, s.killer, mate); s.world.killerWait = 0; s.me.hp = 3; s.me.status = 'up';
    const c = spot('jungle', jungle);
    const a = (s.t * 6.4) / 9;
    [[s.me, a], [s.killer, a - 0.32], [mate, a + 0.4]].forEach(([p, at]) => { const [q, w] = [p as Player, at as number]; const [x, z] = [c.x + Math.sin(w) * 9, c.z + Math.cos(w) * 9]; Object.assign(q, { x, z, y: Math.max(0, landHeight(x, z)), yaw: w + 1.57, aim: w + 1.57, speed: 6.4, vx: 0, vy: 0, vz: 0, grounded: true, limp: 0, pose: Pose.stand }); });
    s.me.stamina = 40;
    const push = (name: 'swing' | 'hit' | 'punch', p: Player) => s.game.events.push({ type: 'sound', name, x: p.x, z: p.z });
    for (let i = 0; i < 7; i++) {
      s.once(4 + i * 8, i ? '' : 'he swings', () => { s.killer.windup = 0.3; });
      s.once(4.3 + i * 8, i ? '' : 'hit', () => { s.killer.windup = 0; push('swing', s.killer); push('hit', i % 2 ? mate : s.me); });
      for (let k = 0; k < 4; k++) s.once(6.5 + i * 8 + k * 0.45, i || k ? '' : 'punches', () => { push('swing', mate); push('punch', s.killer); });
    }
  } },
  'mix-moon': { seconds: 60, begin: (s) => alone(s), step: (s) => { alone(s); roam(s.me, spot('jungle', jungle), 9, s.t); s.once(5, 'blood moon', () => { s.game.world.bloodMoon = true; s.game.events.push({ type: 'sound', name: 'moon', x: 0, z: 0 }); }); } },
  /** On the pier, the engine going, and he comes along it. */
  'mix-boat': { seconds: 60, begin: (s) => { alone(s); s.game.parts.forEach((p) => { p.holder = -2; }); s.world.time = 200; }, step: (s) => {
    alone(s, s.killer);
    const w = s.game.world;
    s.put(s.me, pierPoint(15 + 2 * Math.sin(s.t))); s.me.speed = 2;
    s.put(s.killer, s.t > 30 ? pierPoint(Math.max(0, 11 - Math.abs(s.t - 42))) : { x: 185, z: 185 }); s.killer.speed = 5; s.world.killerWait = 0;
    for (let i = 0; i < 8; i++) s.once(3 + i * 0.5, i ? '' : 'crank', () => { w.engine = i / 8; s.game.events.push({ type: 'sound', name: 'engine', x: BOAT.x, z: BOAT.z }); });
    s.once(7.2, 'it starts', () => { w.engine = 1; w.sailing = 45; });
  } },
  /** Under a roof with a lock: drums turned, covers pulled, bars beaten, boards broken, the gate up and down. */
  'mix-lock': { seconds: 60, hush: true, begin: (s) => alone(s), step: (s) => {
    alone(s);
    const c = spot('indoors', indoors);
    roam(s.me, c, 1.7, s.t < 8 ? s.t : 9);
    const push = (name: 'drum' | 'latch' | 'gate' | 'gatefall' | 'wreck' | 'tug' | 'smear' | 'bars' | 'crack') => s.game.events.push({ type: 'sound', name, x: c.x + 2.5, z: c.z });
    for (let i = 0; i < 24; i++) s.once(8 + i * 0.4, i ? '' : 'drums', () => push(i % 6 === 5 ? 'latch' : 'drum'));
    s.once(19, 'tug', () => push('tug')); s.once(21, 'smear', () => push('smear')); s.once(24, 'gate', () => push('gate')); s.once(28, 'gatefall', () => push('gatefall'));
    for (let i = 0; i < 24; i++) s.once(32 + i * 0.5, i ? '' : 'bars', () => push('bars'));
    for (let i = 0; i < 4; i++) s.once(46 + i * 1.2, i ? '' : 'boards', () => push('crack'));
    s.once(52, 'wreck', () => push('wreck'));
  } },
  match: { seconds: 300, bots: true },
  /** From the first second to the results: give it --seconds, and a --map and --seed that end in time. */
  whole: { seconds: 240, bots: true },
  wholehunt: { seconds: 240, bots: true, role: 'killer' },
  match2: { seconds: 240, bots: true, look: 'clown' },
  huntmatch: { seconds: 150, bots: true, role: 'killer' },
  guestmatch: { seconds: 150, bots: true, guest: true },
  menu: { seconds: 40, menu: true },
  /** Four seconds on each ground: walk, then run. The labels say which. */
  feet: {
    seconds: 32,
    step: (s) => {
      const spots: [string, () => Vec2][] = [
        ['grass', open], ['sand', () => find((_, __, h) => h > 0.4 && h < 1.1)], ['dirt', () => find((x, z, h) => h > 1.5 && pavedAt(x, z) > 0.8)], ['planks', () => pierPoint(2)],
        ['water', () => find((_, __, h) => h < 0 && h > -0.3)], ['stone', () => ({ x: place('Volcano').x + 10, z: place('Volcano').z })], ['mud', () => find((x, z, h) => h > 0.1 && groundAt({ x, z, y: h }) === 'mud')], ['grass, tired', open],
      ];
      const n = Math.min(spots.length - 1, Math.floor(s.t / 4));
      s.once(n * 4, spots[n][0], () => s.put(s.me, spots[n][1]()));
      if (n === 7) s.me.stamina = 5;
      return walk(n === 3 ? PIER.yaw : 1, s.t % 4 > 2);
    },
  },
  /** The killer walks in from fifty metres, stops, and swings. Then the chase. */
  ...Object.fromEntries(LOOKS.map((look) => [`approach-${look}`, {
    seconds: 40, look,
    begin: (s: Stage) => { const o = open(); s.put(s.me, o); s.put(s.killer, { x: o.x, z: o.z + 50 }); s.world.killerWait = 0; },
    step: (s: Stage) => {
      const o = { x: s.me.x, z: s.me.z };
      if (s.t < 14.5) glide(s.killer, { x: o.x, z: o.z + 50 }, { x: o.x, z: o.z + 2 }, s.t, 3.6);
      s.once(15, 'wind-up', () => { s.killer.windup = 0.3; s.killer.cooldown = 1.1; s.game.events.push({ type: 'sound', name: 'swing', x: s.killer.x, z: s.killer.z }); });
      s.once(15.32, 'hit', () => undefined);
      s.once(17, 'chase', () => undefined);
      if (s.t > 17 && s.t < 29) {
        // He starts six metres behind, gains to three, and falls back to nine.
        s.me.stamina = Math.max(12, 100 - (s.t - 17) * 9);
        const gap = s.t < 23 ? 6 - (s.t - 17) * 0.5 : 3 + (s.t - 23);
        const at = { x: s.me.x - gap, z: s.me.z };
        Object.assign(s.killer, { ...at, y: Math.max(0, landHeight(at.x, at.z)), yaw: 1.57, aim: 1.57, speed: 6.6, vx: 0, vy: 0, vz: 0, grounded: true, limp: 0 });
        return walk(Math.PI / 2, true);
      }
      s.once(29, 'he loses you', () => s.put(s.killer, { x: s.me.x + 70, z: s.me.z }));
      return idleInput(0);
    },
  } satisfies Scene])),
  /** Standing still in place after place, six seconds each. */
  places: {
    seconds: 73,
    step: (s) => {
      const all = PLACES.slice(0, 16);
      const n = Math.min(all.length - 1, Math.floor(s.t / 6));
      s.once(n * 6, all[n].name, () => { const p = all[n]; s.put(s.me, { x: p.x + 4, z: p.z + 3 }); });
      return idleInput(s.t);
    },
  },
  /** Eyes closed: seven kinds of place, seven seconds each, nobody near. */
  rooms: {
    seconds: 57, hush: true,
    begin: (s) => { s.world.players.forEach((p) => { if (p !== s.me) s.put(p, { x: 190, z: 190 }); }); },
    step: (s) => {
      const trees = DECOR.filter((d) => ['jungle', 'tree', 'palm'].includes(d.kind));
      const count = (x: number, z: number) => trees.reduce((n, d) => n + (Math.hypot(d.x - x, d.z - z) < 22 ? 1 : 0), 0);
      const kinds: [string, () => Vec2 & { y?: number }][] = [
        ['beach', () => find((x, z, h) => h > 0.4 && h < 0.9 && !inRavine({ x, z }) && sea({ x, z }).away < 8 && FALLS.every((f) => Math.hypot(f.x - x, f.z - z) > 60))], ['jungle', () => find((x, z, h) => h > 2 && sea({ x, z }).away > 30 && !inRavine({ x, z }) && place('Waterfall') && Math.hypot(place('Waterfall').x - x, place('Waterfall').z - z) > 70 && count(x, z) > 17)],
        ['ravine', () => find((x, z, h) => h > 0.1 && inRavine({ x, z }) && walled({ x, z }) > 0.9 && FALLS.every((f) => Math.hypot(f.x - x, f.z - z) > 48))], ['dock', () => ({ ...pierPoint(12), y: 1.25 })], ['camp', () => ({ x: 3, z: 3 })],
        ['hut', () => { for (const b of BLOCKS) { const y = landHeight(b.x, b.z); if (!inRavine(b) && STREAMS.flat().every((q) => Math.hypot(q.x - b.x, q.z - b.z) > 26) && roofed({ x: b.x, z: b.z, y })) return { x: b.x, z: b.z, y }; } return { x: 0, z: 0 }; }], ['waterfall', () => ({ x: FALLS[0].x + 6, z: FALLS[0].z + 3 })], ['under water', () => find((_, __, h) => h < -1.2)],
      ];
      const n = Math.min(kinds.length - 1, Math.floor(s.t / 7));
      s.once(n * 7, kinds[n][0], () => { const at = kinds[n][1](); s.put(s.me, at, at.y === undefined ? {} : { y: at.y }); });
      if (n === 7) Object.assign(s.me, { y: Math.max(-0.6, 5 - 11 * (s.t - 49) ** 2), vy: -22 * (s.t - 49), grounded: false, pose: s.t > 49.8 ? Pose.swim : 0 });
      return idleInput(0.6);
    },
  },
  /** The same blow on the same planks from seven places: only distance, direction, walls and roofs differ. */
  where: {
    seconds: 18, hush: true,
    begin: (s) => {
      // Only the blow: no night, no frogs, no band.
      const { mix, ambience, score } = s.sound as unknown as { mix: { air: GainNode }; ambience: Record<string, () => void>; score: { band: { update(): void } } };
      mix.air.disconnect(); ambience.nearby = ambience.faraway = ambience.fixtures = () => undefined; score.band.update = () => undefined;
      s.world.players.forEach((p) => { if (p !== s.me) s.put(p, { x: 190, z: 190 }); }); },
    step: (s) => {
      const { mix } = s.sound as unknown as { mix: { play(name: string, o: object): void } };
      const free = quiet ??= find((x, z, h) => h > 2.2 && Math.hypot(x, z) > 45 && Array.from({ length: 24 }, (_, a) => ({ x: x + Math.sin(a / 3.8) * 6, z: z + Math.cos(a / 3.8) * 6 })).every((p) => clearLine({ x, z }, p)) && clearLine({ x, z }, { x, z: z + 24 }));
      const house = BLOCKS.find((b) => roofed({ x: b.x, z: b.z, y: landHeight(b.x, b.z) })) ?? BLOCKS[0];
      const hidden = [0, 1, 2, 3, 4, 5].map((n) => ({ x: house.x + Math.sin(n * 1.047) * 16, z: house.z + Math.cos(n * 1.047) * 16 })).find((p) => !clearLine(p, house)) ?? free;
      const spots: [string, Vec2, Vec2, boolean][] = [
        ['5 m ahead', free, { x: free.x, z: free.z + 5 }, false], ['5 m to one side', free, { x: free.x + 5, z: free.z }, false], ['5 m to the other', free, { x: free.x - 5, z: free.z }, false], ['5 m behind', free, { x: free.x, z: free.z - 5 }, false],
        ['24 m ahead', free, { x: free.x, z: free.z + 24 }, false], ['16 m, behind a wall', hidden, house, false], ['3 m, both under a roof', house, { x: house.x, z: house.z + 3 }, true],
      ];
      spots.forEach(([name, me, it], n) => {
        s.once(n * 2.5, '', () => s.put(s.me, me));
        s.once(n * 2.5 + 1.2, name, () => mix.play('boot-planks', { at: { ...it, y: n === 6 ? s.me.y + 1 : landHeight(it.x, it.z) }, take: 0, far: 60, near: 4 }));
      });
      return idleInput(0);
    },
  },
  /** From the middle of the island to the water. */
  shore: {
    seconds: 40,
    begin: (s) => s.put(s.me, { x: PIER.x - Math.sin(PIER.yaw) * 60, z: PIER.z - Math.cos(PIER.yaw) * 60 }),
    step: (s) => { const to = pierPoint(20); glide(s.me, { x: PIER.x - Math.sin(PIER.yaw) * 60, z: PIER.z - Math.cos(PIER.yaw) * 60 }, to, s.t, 2.4); if (s.t > 25) s.me.y = 1.2; return idleInput(PIER.yaw + (s.t > 34 ? 1.57 : 0)); },
  },
  goals: {
    seconds: 72,
    begin: (s) => s.put(s.me, pierPoint(17)),
    step: (s) => {
      const push = (name: 'pickup' | 'install' | 'engine' | 'eat' | 'yell' | 'moon' | 'revive', at: Vec2 = s.me) => s.game.events.push({ type: 'sound', name, x: at.x, z: at.z });
      const [part] = s.game.parts;
      s.once(1, 'part found', () => { part.holder = s.me.id; s.me.carry = part.id; push('pickup'); });
      const dir = s.t < 4 ? PIER.yaw + Math.PI : PIER.yaw;
      s.once(7, 'fitted', () => { part.holder = -2; s.me.carry = -1; push('install', BOAT); });
      s.once(10, 'feeding', () => { s.game.totem.holder = s.me.id; s.me.carry = s.game.totem.id; push('eat'); });
      s.once(13, 'tip', () => s.game.events.push({ type: 'tip', to: s.me.id, text: 'The propeller? Look by the Fishing Village.', mood: 1 }));
      s.once(16.5, 'hungry tip', () => s.game.events.push({ type: 'tip', to: s.me.id, text: 'Footsteps... near the Old Hotel.', mood: 2 }));
      s.once(20, 'FEED ME', () => push('yell'));
      s.once(24, 'revive', () => push('revive'));
      for (let i = 0; i < 8; i++) s.once(27 + i * 0.5, i ? '' : 'engine', () => { s.world.engine = s.game.world.engine = i / 8; push('engine', BOAT); });
      s.once(31, 'sailing', () => { s.game.world.engine = 1; s.game.world.sailing = 38; });
      if (s.t < 9) return s.t > 1 && s.t < 7 ? walk(dir, s.t > 4) : idleInput(PIER.yaw);
      return idleInput(PIER.yaw);
    },
  },
  fights: {
    seconds: 30,
    begin: (s) => { const c = s.game.world.props.findIndex((p) => p.kind === 'crate'); const o = { x: s.game.world.props[c].x + 2.5, z: s.game.world.props[c].z }; s.put(s.me, o); s.put(s.killer, { x: o.x + 90, z: o.z }); },
    step: (s) => {
      const at = (x: number, z: number) => ({ x: s.me.x + x, z: s.me.z + z });
      const push = (name: 'punch' | 'swing' | 'hit' | 'splash' | 'bounce' | 'throw' | 'grab' | 'snap' | 'honk' | 'hook' | 'bite' | 'down' | 'boo', p: Vec2 = s.me) => s.game.events.push({ type: 'sound', name, x: p.x, z: p.z });
      for (let i = 0; i < 4; i++) s.once(1 + i * 0.45, i ? '' : 'punches', () => { push('swing'); push('punch', at(0, 1.4)); });
      const drop = (id: number, h: number) => { const o = at(2, 3); s.game.physics.placeItem(id, o.x, landHeight(o.x, o.z) + h, o.z, 5, 2, 3); };
      s.once(4, 'coconuts', () => s.world.items.filter((i) => i.kind === 'coconut').slice(0, 3).forEach((i, n) => drop(i.id, 2 + n)));
s.once(6, 'crates and kegs', () => s.game.world.props.forEach((p, n) => { if (Math.hypot(p.x - s.me.x, p.z - s.me.z) < 14) s.game.physics.shove(n, 2 - n % 4, 7 + n % 3, 1); }));
      s.once(7, 'throw', () => { push('grab'); push('throw'); });
      s.once(8.5, 'splash', () => push('splash', at(6, 3)));
      s.once(10, 'bounce', () => push('bounce', at(-3, 3)));
      s.once(12, 'snare', () => push('snap'));
      s.once(14, 'honk', () => push('honk', at(3, 5)));
      s.once(16, 'hook', () => push('hook', at(0, 8)));
      s.once(18, 'bite', () => push('bite'));
      s.once(20.5, 'boo', () => push('boo', at(-4, 4)));
      s.once(23, 'friend down', () => push('down', at(9, 14)));
      s.once(26, 'fall', () => { s.me.y += 5; s.me.grounded = false; });
      return idleInput(0);
    },
  },
  states: {
    seconds: 50,
    begin: (s) => s.put(s.me, open()),
    step: (s) => {
      s.once(5, 'hiding', () => { s.me.hiding = 0; const h = HIDING_SPOTS[0]; Object.assign(s.me, { x: h.x, z: h.z, y: h.y }); });
      s.once(14, 'out', () => { s.me.hiding = -1; });
      s.once(19, 'blood moon', () => { s.game.world.bloodMoon = true; s.game.events.push({ type: 'sound', name: 'moon', x: 0, z: 0 }); });
      s.once(31, 'down', () => { s.me.status = 'down'; s.me.bleed = 30; });
      s.once(39, 'ghost', () => { s.me.status = 'ghost'; });
      return idleInput(0);
    },
  },
  /** Somebody holds the helm twice, then the boat waits for one more, then it goes. */
  castoff: {
    seconds: 46,
    begin: (s) => s.put(s.me, pierPoint(4)),
    step: (s) => {
      const w = s.game.world;
      s.once(1, 'sailing', () => { w.engine = 1; w.sailing = 40; });
      if ((s.t > 8 && s.t < 9.5) || (s.t > 14 && s.t < 15)) w.sailing = Math.max(0.02, w.sailing - 9 / 30);
      s.once(8, 'helm', () => undefined); s.once(14, 'helm again', () => undefined);
      s.once(41, 'away', () => { w.phase = 'over'; s.sound.play('win'); });
      return idleInput(PIER.yaw);
    },
  },
  /** Into the water by a hop and by a jump, swimming, out again on wet feet, and loads put down. Then gestures, what the totem wants, a part near by. */
  body: {
    seconds: 66, hush: true,
    begin: (s) => { s.world.killerWait = 900; s.put(s.killer, { x: 150, z: 0 }); s.world.players.forEach((p) => { if (p !== s.me) s.put(p, { x: 150, z: 5 }); }); },
    step: (s) => {
      const w = s.game.world;
      const { wet, sea, beach, land } = (spots ??= { wet: find((_, __, h) => h < -1.2), sea: find((_, __, h) => h < -0.45 && h > -0.7), beach: find((_, __, h) => h > 0.5 && h < 1.2), land: find((x, z, h) => h > 2.2 && Math.hypot(x, z) > 45 && pavedAt(x, z) < 0.1 && FALLS.every((f) => Math.hypot(f.x - x, f.z - z) > 60)) });
      const fall = (from: number, high: number) => { const t = s.t - from; const y = high - 11 * t * t; Object.assign(s.me, { x: wet.x, z: wet.z, y: Math.max(-0.6, y), vy: y > -0.6 ? -22 * t : 0, grounded: false, pose: y > -0.6 ? 0 : Pose.swim }); };
      s.once(0, 'hop in', () => undefined); s.once(3, 'jump in', () => undefined); s.once(6, 'swim', () => undefined); s.once(12, 'wade out', () => undefined); s.once(15, 'wet feet', () => undefined);
      if (s.t < 3) fall(0.5, 0.6);
      else if (s.t < 6) fall(3.5, 5);
      else if (s.t < 12) { Object.assign(s.me, { x: wet.x + (s.t - 6) * 1.8, z: wet.z, y: -0.6, pose: Pose.swim, grounded: false, vy: 0 }); }
      else if (s.t < 15) { glide(s.me, sea, { x: sea.x + 5, z: sea.z }, s.t - 12, 1.7); Object.assign(s.me, { pose: 0, y: -0.5 }); }
      else if (s.t < 24) { glide(s.me, { x: beach.x, z: beach.z }, { x: beach.x + 25, z: beach.z }, s.t - 15, 2.6); s.me.pose = 0; }
      s.once(24, '', () => { s.put(s.me, land); });
      ['fuel can', 'battery', 'propeller', 'totem'].forEach((kind, n) => s.once(25 + n * 2, `${kind} put down`, () => { const i = w.items.find((o) => o.kind === kind); if (i) { i.holder = -1; s.game.physics.placeItem(i.id, land.x + 1.5, landHeight(land.x + 1.5, land.z) + 1.3, land.z, 0, 0, 0); } }));
      ['wave', 'point', 'come', 'hush', 'thumb', 'shiver'].forEach((name, n) => { s.once(33 + n * 2.6, name, () => { s.me.emote = n + 1; }); s.once(35 + n * 2.6, '', () => { s.me.emote = 0; }); });
      s.once(48.8, 'dance', () => { s.me.emote = 8; }); s.once(53.5, '', () => { s.me.emote = 0; });
      (['offer', 'sworn', 'debt', 'collected'] as const).forEach((what, n) => s.once(54 + n * 3, what, () => s.sound.moment(what)));
      return idleInput(0);
    },
  },
  /** For a listener: a quiet walk, he comes, the chase, and into a bush while he looks for you. */
  tale: {
    seconds: 43, look: 'fisherman', hush: true,
    begin: (s) => {
      const bushes = HIDING_SPOTS.filter((h) => h.kind === 'bush');
      for (const far of [true, false]) for (const h of bushes) for (let a = 0; a < 6.28; a += 0.2) {
        const at = (r: number) => ({ x: h.x - Math.sin(a) * r, z: h.z - Math.cos(a) * r });
        if (!path && Array.from({ length: 50 }, (_, i) => at(i * 2.2)).every((p) => landHeight(p.x, p.z) > 1.6 && Math.hypot(p.x, p.z) > 22 && [...STREAMS.flat(), ...FALLS].every((q) => Math.hypot(q.x - p.x, q.z - p.z) > (far ? 34 : 14)))) path = { yaw: a, at };
      }
      path ??= { yaw: 0, at: (r) => ({ x: bushes[0].x, z: bushes[0].z - r }) };
      s.world.killerWait = 0;
      s.world.time = 60;
      s.put(s.me, path.at(84));
      s.put(s.killer, path.at(145));
    },
    step: (s) => {
      const { yaw, at } = path!;
      const stand = (p: Player, r: number, speed: number, dir = yaw) => { const q = at(r); Object.assign(p, { ...q, y: Math.max(0, landHeight(q.x, q.z)), yaw: dir, aim: dir, speed, vx: 0, vy: 0, vz: 0, grounded: true, limp: 0 }); };
      s.once(0, 'a quiet walk', () => undefined); s.once(11, 'he comes', () => undefined); s.once(19, 'chase', () => undefined); s.once(30, 'into a bush', () => { s.me.hiding = HIDING_SPOTS.findIndex((h) => Math.hypot(h.x - at(0).x, h.z - at(0).z) < 0.1); const h = HIDING_SPOTS[s.me.hiding]; Object.assign(s.me, { x: h.x, z: h.z, y: h.y }); s.game.events.push({ type: 'sound', name: 'hide', x: h.x, z: h.z }); });
      const mine = s.t < 14 ? 84 - s.t * 2 : s.t < 19 ? 56 : 56 - (s.t - 19) * 5.1;
      if (s.t < 30) stand(s.me, Math.max(0, mine), s.t < 14 ? 2 : s.t < 19 ? 0 : 5.1, s.t > 14 && s.t < 19 ? yaw + Math.PI : yaw);
      const gap = s.t < 9 ? 55 : s.t < 19 ? 55 - (s.t - 9) * 4.6 : s.t < 25 ? 9 - (s.t - 19) * 1.1 : 2.6 + (s.t - 25) * 1.1;
      if (s.t < 30) stand(s.killer, Math.max(0, mine) + gap, 5);
      else if (s.t < 36) stand(s.killer, Math.max(3.5, 8.1 - (s.t - 30) * 1.2), 1.2);
      else stand(s.killer, 3.5 + (s.t - 36) * 4, 4, yaw + Math.PI);
      s.me.stamina = s.t < 19 ? 100 : Math.max(8, 100 - (s.t - 19) * 9);
      s.once(24.2, 'he swings', () => { s.killer.windup = 0.3; });
      s.once(24.5, 'and misses', () => { s.killer.windup = 0; s.game.events.push({ type: 'sound', name: 'swing', x: s.killer.x, z: s.killer.z }); });
      return idleInput(s.me.aim);
    },
  },
  /** For a listener: the last part goes in, the engine starts, and everybody is away. */
  cast: {
    seconds: 43,
    begin: (s) => { s.put(s.me, pierPoint(15)); s.game.parts.slice(1).forEach((p) => { p.holder = -2; }); s.world.time = 200; },
    step: (s) => {
      const w = s.game.world;
      const push = (name: 'install' | 'engine') => s.game.events.push({ type: 'sound', name, x: BOAT.x, z: BOAT.z });
      s.once(2, 'last part fitted', () => { s.game.parts[0].holder = -2; push('install'); });
      for (let i = 0; i < 8; i++) s.once(6.5 + i * 0.5, i ? '' : 'crank', () => { w.engine = i / 8; push('engine'); });
      s.once(10.6, 'it starts', () => { w.engine = 1; w.sailing = 20; });
      s.once(31, 'away', () => { w.phase = 'over'; s.sound.play('win'); });
      return idleInput(PIER.yaw);
    },
  },
  /** Got away, then caught: each from the middle of a match, as in the game. */
  ends: {
    seconds: 32, hush: true,
    step: (s) => {
      const over = (how: 'win' | 'lose') => () => { s.world.phase = 'over'; s.sound.play(how); };
      s.once(1, 'win', over('win'));
      s.once(15.5, '', () => { s.world.phase = 'play'; Object.assign(s.sound, { world: undefined }); });
      s.once(17, 'lose', over('lose'));
      return idleInput(s.me.aim);
    },
  },
};

const STEP = 1 / 30;

/** The last channel, for a friend's voice. */
let spare: (from: AudioNode) => void;
/** Whose sound is whose, each on a channel of its own beside the finished mix. */
const GROUPS = ['own steps', 'friends', 'killer', 'totem', 'interface', 'effects', 'own body', 'music', 'ambience'] as const;
const HIS = /^(boot-|shoe-|bone-|song-|idle-|wind-|miss-|swing$|growl-)/;
const FEET = /^(step-|lantern$|cloth$|squish$|wade$|clank-|land$)/;
function tap(ctx: OfflineAudioContext, mix: { bus: Record<string, AudioNode>; air: AudioNode }): (v: { gain: AudioNode; loop: boolean; at?: unknown; bus: string; name: string }, name: string) => void {
  ctx.destination.channelInterpretation = 'discrete';
  const all = new ChannelMergerNode(ctx, { numberOfInputs: 3 + GROUPS.length, channelInterpretation: 'discrete' });
  all.connect(ctx.destination);
  spare = (from) => from.connect(all, 0, 2 + GROUPS.length);
  const into = GROUPS.map((_, i) => { const g = new GainNode(ctx, { channelCount: 1, channelCountMode: 'explicit' }); g.connect(all, 0, 2 + i); return g; });
  mix.bus.music.connect(into[7]);
  mix.bus.pulse.connect(into[6]);
  mix.air.connect(into[8]);
  return (v, name) => {
    if (v.loop && v.at && v.bus === 'world' && name !== 'running') return; // Those go through the air.
    if (v.loop && v.bus === 'world' && !v.at) return;
    if (v.bus === 'music' || v.bus === 'pulse') return;
    const g = name === 'speech' ? 3 : v.bus === 'ui' ? 4 : HIS.test(name) ? 2 : FEET.test(name) ? (v.bus === 'body' ? 0 : 1) : v.bus === 'body' ? 6 : 5;
    v.gain.connect(into[g]);
  };
}
/** What a friend's microphone sends, put into the scene as src/voice.ts would. */
export interface Talk { /** Loudness of the speech while it goes on, in dB below full. */ mic: number; /** Metres off. */ far: number }
/** Seconds of speech and of silence, over and over: sentences, a word, a long story, a breath. */
const SAYS = [[2.4, 1.1], [0.7, 1.6], [4.2, 0.5], [1.5, 3.4], [3.1, 0.8], [0.5, 2.6]];
/** Long-term speech, a third of an octave at a time from 125 Hz (Byrne and others, 1994, men and women together). */
const SPEECH = [57.7, 56.8, 60.2, 60.3, 59, 62.1, 62.1, 60.5, 56.8, 53.7, 53, 52, 48.7, 48.1, 46.8, 45.6, 44.5, 44.3, 43.7];
async function chatter(seconds: number, mic: number): Promise<{ buffer: AudioBuffer; on: (t: number) => boolean }> {
  const rate = 48000;
  const spans: [number, number][] = [];
  for (let t = 1.5, i = 0; t < seconds; i++) { const [a, b] = SAYS[i % SAYS.length]; spans.push([t, t + a]); t += a + b; }
  const on = (t: number) => spans.some(([a, b]) => t >= a && t < b);
  const ctx = new OfflineAudioContext(1, seconds * rate, rate);
  const raw = ctx.createBuffer(1, seconds * rate, rate);
  const d = raw.getChannelData(0);
  let [seed, phase] = [1, 0];
  for (let i = 0; i < d.length; i++) {
    seed = (seed * 16807) % 2147483647;
    const t = i / rate;
    phase += (150 * (1 + 0.14 * Math.sin(t * 4.1) + 0.07 * Math.sin(t * 11))) / rate;
    const beat = (t * 4.3) % 1;
    // Every third syllable starts or ends without the throat, as an s or a t does.
    const throat = Math.floor(t * 4.3) % 3 === 0 && beat < 0.35 ? 0 : 1;
    d[i] = on(t) ? Math.max(0.06, Math.sin(Math.PI * beat) ** 0.8) * ((phase % 1 < 0.06 ? 4 * throat : 0) + 0.45 * (seed / 1073741824 - 1)) : 0;
  }
  const src = new AudioBufferSourceNode(ctx, { buffer: raw });
  SPEECH.forEach((level, k) => { const frequency = 125 * 2 ** (k / 3); src.connect(new BiquadFilterNode(ctx, { type: 'bandpass', frequency, Q: 4.3 })).connect(new GainNode(ctx, { gain: 10 ** ((level - 62 - 10 * Math.log10(frequency / 125)) / 20) })).connect(ctx.destination); });
  src.start();
  const buffer = await ctx.startRendering();
  const out = buffer.getChannelData(0);
  let [sum, n] = [0, 0];
  for (let i = 0; i < out.length; i++) if (on(i / rate)) { sum += out[i] ** 2; n++; }
  const k = 10 ** (mic / 20) / Math.sqrt(sum / n);
  for (let i = 0; i < out.length; i++) out[i] *= k;
  return { buffer, on };
}

/** Energy as ears weigh it (BS.1770), in pieces of 50 thousandths of a second. */
function weighed(x: Float32Array): number[] {
  const out: number[] = [];
  let [a1, a2, b1, b2, c1, c2, d1, d2, sum] = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  for (let i = 0; i < x.length; i++) {
    const v = x[i];
    const y = 1.53512485958697 * v - 2.69169618940638 * a1 + 1.19839281085285 * a2 + 1.69065929318241 * b1 - 0.73248077421585 * b2;
    a2 = a1; a1 = v; b2 = b1; b1 = y;
    const z = y - 2 * c1 + c2 + 1.99004745483398 * d1 - 0.99007225036621 * d2;
    c2 = c1; c1 = y; d2 = d1; d1 = z;
    sum += z * z;
    if (i % 2400 === 2399) { out.push(+(-0.691 + 10 * Math.log10(sum / 2400 + 1e-12)).toFixed(1)); sum = 0; }
  }
  return out;
}

async function record(name: string, map: number, seed: number, talk?: Talk, light = false, seconds = 0): Promise<{ silent: [number, string, number][]; voice: string; squeeze: number[]; rate: number; seconds: number; labels: [number, string][]; track: unknown[]; played: [number, string, number][]; groups: Record<string, number[]>; stats: unknown; left: string; right: string; spent: number }> {
  await physicsReady;
  const scene = seconds ? { ...SCENES[name], seconds } : SCENES[name];
  // The game's dice are thrown the same way each time, so two versions can be compared.
  let a = seed * 7919;
  Math.random = () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), a | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  // The match throws dice of its own: a sound more or less must not make it another match.
  const heard = Math.random;
  let c = seed * 104729;
  const rules = () => { c = (c + 0x6d2b79f5) >>> 0; let t = Math.imul(c ^ (c >>> 15), c | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const rate = 48000;
  const ctx = new OfflineAudioContext({ numberOfChannels: 3 + GROUPS.length, length: rate * scene.seconds, sampleRate: rate });
  // What the limiter takes away, thirty times a second.
  const Real = window.DynamicsCompressorNode;
  const limits: DynamicsCompressorNode[] = [];
  window.DynamicsCompressorNode = class extends Real { constructor(...a: ConstructorParameters<typeof Real>) { super(...a); limits.push(this); } };
  const sound = new Sound(ctx, light);
  window.DynamicsCompressorNode = Real;
  const squeeze: number[] = [];
  await sound.made;
  const labels: [number, string][] = [];
  // Every sound that was really started, and when.
  const played: [number, string, number][] = [];
  // The totem's chatter would lie over everything in a scene about something else.
  if (scene.hush) sound.speak = async () => undefined;
  const mix = (sound as unknown as { mix: { start(name: string, ...rest: unknown[]): unknown } }).mix;
  const start = mix.start.bind(mix);
  const taps = tap(ctx, mix as never);
  mix.start = (name, ...rest) => { const v = start(name, ...rest); if (v) { played.push([+ctx.currentTime.toFixed(2), name, Math.round((v as { heard: number }).heard)]); taps(v as never, name); } return v; };
  const speech = talk && (await chatter(scene.seconds, talk.mic));
  let hold = -1;
  let dipped = 1;
  const pause = new Pause();
  const leveller = new Leveller();
  const lift = new GainNode(ctx);
  if (speech) {
    const mono = new GainNode(ctx, { channelCount: 1, channelCountMode: 'explicit' });
    const { into, trim } = mouthpiece(ctx, 1);
    trim.disconnect();
    trim.connect(mono);
    spare(mono);
    const src = new AudioBufferSourceNode(ctx, { buffer: speech.buffer });
    src.connect(new GainNode(ctx, { gain: loudness(talk.far) })).connect(lift).connect(into);
    src.start();
  }
  /** As Voice.step and Voice.dip do. */
  const listen = (now: number) => {
    if (!speech) return;
    if (speech.on(now)) {
      hold = now + 0.35;
      const from = Math.max(0, Math.round(now * 48000) - 1024);
      const rms = Math.sqrt(speech.buffer.getChannelData(0).subarray(from, from + 1024).reduce((n, v) => n + v * v, 0) / 1024);
      if (rms > 0.005) leveller.hear(rms, STEP);
      lift.gain.setTargetAtTime(leveller.gain, now, 0.05);
    }
    const to = pause.next(aside(now < hold ? loudness(talk.far) : 0, true), now * 1000);
    if (Math.abs(to - dipped) < 0.04 && !(to === 1 && dipped !== 1)) return;
    dipped = to;
    sound.dip(to);
  };
  const track: unknown[] = [];
  const done = new Set<string>();
  let stage: Stage | undefined;
  let bots: { think(p: Player): Input } | undefined;
  let guest: GuestSession | undefined;
  const clock = performance.now.bind(performance);
  const post: { due: number; go: () => void }[] = [];
  if (!scene.menu) {
    const seats = fillWithBots([{ name: 'Me', look: 2, bot: false, ...(scene.role && { wants: scene.role }), ...(!scene.role && { wants: 'survivor' as const }) } as never, ...(scene.guest ? [{ name: 'Friend', look: 3, bot: false } as never] : [])], 5);
    // The sound card's clock is the only one, for the network as well. Messages take 40 ms.
    if (scene.guest) performance.now = () => ctx.currentTime * 1000;
    const later = (go: () => void) => post.push({ due: ctx.currentTime + 0.04, go });
    const session: HostSession = new HostSession(seats, new Map(scene.guest ? [['guest', 1]] : []), 0, seed, (_, bytes) => later(() => {
      if (guest) guest.receive(bytes);
      else guest = GuestSession.begin(bytes, session.match, session.about, 1, (keys) => later(() => session.receive('guest', keys)));
    }), map);
    const { game } = session;
    if (scene.look) game.world.killerLook = scene.look;
    bots = (session as unknown as { bots: typeof bots }).bots;
    const think = bots!.think.bind(bots);
    if (!scene.bots) {
      bots!.think = (p) => idleInput(p.aim);
      game.world.phase = 'play';
      game.world.killerWait = 900;
      game.world.time = 6;
    }
    session.frame(1);
    const me = game.world.players[0];
    stage = {
      sound, session, game, world: game.world, me, killer: game.killer!, t: 0,
      once(at, label, what) { const key = `${at}${label}`; if (this.t < at || done.has(key)) return; done.add(key); if (label) labels.push([at, label]); what(); },
      put(p, at, more = {}) { Object.assign(p, { x: at.x, z: at.z, y: Math.max(0, landHeight(at.x, at.z)), vx: 0, vy: 0, vz: 0, limp: 0, grounded: true, ...more }); if (Math.abs(at.x - pierPoint(17).x) + Math.abs(at.z - pierPoint(17).z) < 40) p.y = Math.max(p.y, 1.25); },
    };
    if (scene.bots) bots!.think = think;
    scene.begin?.(stage);
  }
  // The feet as they are drawn, or steps would be told from the ground covered alone, which hears a third too few.
  const arms: { cycle: number; steps: number; x: number; z: number; gone: number }[] = [];
  const feet = (world: World) => world.players.forEach((p, i) => {
    const a = (arms[i] ??= { cycle: 0, steps: 0, x: p.x, z: p.z, gone: 0 });
    a.gone += Math.min(1, Math.hypot(p.x - a.x, p.z - a.z));
    Object.assign(a, { x: p.x, z: p.z });
    if (p.pose === Pose.swim) a.cycle = (a.cycle + STEP * (0.75 + 0.5 * Math.min(1, p.speed / 2))) % 1;
    if (a.gone > (p.role === 'killer' ? 1.55 : 0.3 + 0.165 * Math.min(8, Math.max(1.5, p.speed)))) { a.gone = 0; a.steps++; }
  });
  // What the rules said should be heard, and nothing was: when, what, how far off.
  const silent: [number, string, number][] = [];
  const band = (sound as unknown as { score: { band: { sting(...a: unknown[]): void } } }).score.band;
  const sting = band.sting.bind(band);
  band.sting = (...a) => { played.push([+ctx.currentTime.toFixed(2), `~${String(a[0])}`, -20]); sting(...a); };
  let owed = 0;
  let spent = 0;
  let over = false;
  const run = (now: number) => {
    listen(now);
    squeeze.push(+(limits[0]?.reduction ?? 0).toFixed(1));
    if (!stage) { sound.idle(); return; }
    const { session, game } = stage;
    stage.t = now;
    const input = scene.step?.(stage) ?? idleInput(stage.me.aim);
    owed += STEP;
    Math.random = rules;
    while (owed >= TICK) {
      owed -= TICK;
      session.tick(scene.bots ? { ...bots!.think(game.world.players[0]), first: true, here: true } : input);
      if (guest) guest.tick({ ...bots!.think(game.world.players[1]), here: true });
    }
    session.frame(1);
    Math.random = heard;
    for (const m of post.splice(0)) m.due <= now ? m.go() : post.push(m);
    if (scene.guest && !guest) return;
    guest?.frame(1);
    const mine = scene.guest ? 1 : 0;
    const seen = guest?.world ?? session.world;
    const from = clock();
    for (const e of (guest ?? session).takeEvents()) {
      const n = played.length;
      sound.hear(e);
      if (e.type === 'sound' && played.length === n) silent.push([+now.toFixed(2), e.name, Math.round(Math.hypot(e.x - seen.players[mine].x, e.z - seen.players[mine].z))]);
      if (e.type === 'sound' && scene.bots) labels.push([now, e.name]);
      if (e.type === 'news' || e.type === 'tip') labels.push([now, `${e.type}: ${e.text}`]);
    }
    feet(seen);
    sound.wild([], arms);
    sound.tick(STEP, seen, mine);
    if (seen.phase === 'over' && !over) { over = true; labels.push([now, 'over']); if (!done.has('41away') && !done.has('31away') && !done.has('1win')) sound.play(seen.players[mine].status === 'escaped' ? 'win' : 'lose'); }
    sound.idle();
    spent += clock() - from;
    const me = seen.players[mine];
    const killer = seen.players.find((p) => p.role === 'killer');
    if (Math.round(now * 30) % 15 === 0) track.push({ t: +now.toFixed(2), ...sound.stats, killer: killer && +Math.hypot(killer.x - me.x, killer.z - me.z).toFixed(1), status: me.status, speed: +me.speed.toFixed(1) });
  };
  for (let at = STEP; at < scene.seconds - 0.05; at += STEP) void ctx.suspend(at).then(async () => {
    run(ctx.currentTime);
    // Speech is made in the worker. The real game does not wait for it, but time stands still here.
    for (let i = 0; i < 400 && !sound.settled; i++) await new Promise((r) => setTimeout(r, 1));
    void ctx.resume();
  });
  run(0);
  // Let every stop be booked first.
  await new Promise((r) => setTimeout(r, 500));
  const out = await ctx.startRendering();
  const pack = (x: Float32Array) => {
    const bytes = new Uint8Array(x.buffer);
    let s = '';
    for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768));
    return btoa(s);
  };
  return { silent, voice: pack(out.getChannelData(2 + GROUPS.length)), squeeze, rate, seconds: scene.seconds, labels, track, played, groups: Object.fromEntries([...GROUPS.map((g, i) => [g, weighed(out.getChannelData(2 + i))]), ['all', weighed(out.getChannelData(0))]]), stats: sound.stats, left: pack(out.getChannelData(0)), right: pack(out.getChannelData(1)), spent };
}

Object.assign(window, { record, scenes: Object.keys(SCENES) });
