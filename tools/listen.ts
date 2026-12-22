/** Plays parts of the game into a file instead of the speakers, using the real code. Driven by listen.mjs. */
import { Sound } from '../src/audio';
import { GuestSession, HostSession } from '../src/net/session';
import { fillWithBots } from '../src/net/lobby';
import { TICK, idleInput, type Game, type Input, type KillerLook, type Player, type World } from '../src/sim/game';
import { BOAT, DECOR, HIDING_SPOTS, PIER, PLACES, landHeight, pavedAt, pierPoint, type Vec2 } from '../src/sim/island';
import { groundAt } from '../src/audio/ground';
import { physicsReady } from '../src/sim/physics';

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

const SCENES: Record<string, Scene> = {
  match: { seconds: 300, bots: true },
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
  ends: { seconds: 15, step: (s) => { s.once(1, 'win', () => s.sound.play('win')); s.once(8, 'lose', () => s.sound.play('lose')); } },
};

const STEP = 1 / 30;

async function record(name: string, map: number, seed: number): Promise<{ rate: number; seconds: number; labels: [number, string][]; track: unknown[]; played: [number, string][]; stats: unknown; left: string; right: string; spent: number }> {
  await physicsReady;
  const scene = SCENES[name];
  // The game's dice are thrown the same way each time, so two versions can be compared.
  let a = seed * 7919;
  Math.random = () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), a | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const rate = 48000;
  const ctx = new OfflineAudioContext({ numberOfChannels: 2, length: rate * scene.seconds, sampleRate: rate });
  const sound = new Sound(ctx);
  await sound.made;
  const labels: [number, string][] = [];
  // Every sound that was really started, and when.
  const played: [number, string][] = [];
  const mix = (sound as unknown as { mix: { start(name: string, ...rest: unknown[]): unknown } }).mix;
  const start = mix.start.bind(mix);
  mix.start = (name, ...rest) => { const v = start(name, ...rest); if (v) played.push([+ctx.currentTime.toFixed(2), name]); return v; };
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
  let owed = 0;
  let spent = 0;
  let over = false;
  const run = (now: number) => {
    if (!stage) { sound.idle(); return; }
    const { session, game } = stage;
    stage.t = now;
    const input = scene.step?.(stage) ?? idleInput(stage.me.aim);
    owed += STEP;
    while (owed >= TICK) {
      owed -= TICK;
      session.tick(scene.bots ? { ...bots!.think(game.world.players[0]), first: true } : input);
      if (guest) guest.tick(bots!.think(game.world.players[1]));
    }
    session.frame(1);
    for (const m of post.splice(0)) m.due <= now ? m.go() : post.push(m);
    if (scene.guest && !guest) return;
    guest?.frame(1);
    const mine = scene.guest ? 1 : 0;
    const seen = guest?.world ?? session.world;
    const from = clock();
    for (const e of (guest ?? session).takeEvents()) {
      sound.hear(e);
      if (e.type === 'sound' && scene.bots) labels.push([now, e.name]);
      if (e.type === 'news' || e.type === 'tip') labels.push([now, `${e.type}: ${e.text}`]);
    }
    sound.tick(STEP, seen, mine);
    if (seen.phase === 'over' && !over) { over = true; labels.push([now, 'over']); sound.play(seen.players[mine].status === 'escaped' ? 'win' : 'lose'); }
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
  return { rate, seconds: scene.seconds, labels, track, played, stats: sound.stats, left: pack(out.getChannelData(0)), right: pack(out.getChannelData(1)), spent };
}

Object.assign(window, { record, scenes: Object.keys(SCENES) });
