import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { GONE, Game, KILLER_WAIT, ON_GROUND, TICK, idleInput, isPart, type Item, type Player } from '../src/sim/game';
import { DOCK, SOLIDS, dist, indexSolids } from '../src/sim/island';
import { HIMSELF } from '../src/sim/gimmick';
import { FUSE, KICKED, Pose } from '../src/sim/move';
import { FLAT, FLOORED, HARDENED, KNEEL, RAM, RANGE } from '../src/sim/musket';
import { physicsReady } from '../src/sim/physics';
import { handOffer, refusal } from '../src/sim/offer';
import { loadGame, saveGame } from '../src/sim/save';
import { Browser, FakeNet, run as runAll } from './fakenet';
import { heard, meadow, moveTo, run, sameLuck, started, tap } from './play';

beforeAll(() => physicsReady);
afterEach(() => void (vi.useRealTimers(), vi.restoreAllMocks()));

const gun = (game: Game): Item => game.world.items.find((i) => i.kind === 'musket')!;
const horn = (game: Game): Item => game.world.items.find((i) => i.kind === 'powder')!;
const lit = (FUSE + 2) * TICK;

/** 1 holds the musket on a meadow and looks along +z. The killer 0 and the friend 2 stand elsewhere. */
function armed(n = 4, seed = 1): { game: Game; me: Player; killer: Player; friend: Player; at: { x: number; z: number } } {
  const game = started(n, seed);
  const at = meadow();
  const [killer, me, friend, ...rest] = game.world.players;
  for (const i of game.world.items) if (dist(i, at) < 12) i.holder = GONE;
  moveTo(me, at.x, at.z - 5);
  moveTo(killer, at.x - 6, at.z - 6);
  moveTo(friend, at.x + 6, at.z - 6);
  rest.forEach((p, i) => moveTo(p, at.x + 6, at.z + i * 2 - 2));
  me.aim = me.yaw = 0;
  give(game, me);
  return { game, me, killer, friend, at };
}
function give(game: Game, p: Player): void {
  game.physics.takeItem(gun(game).id);
  Object.assign(gun(game), { holder: p.id, loaded: true });
  p.carry = gun(game).id;
}
const shots = (game: Game) => game.events.filter((e) => e.type === 'shot');
/** With a pitch it looks a little down, for meadows that slope. */
function fire(game: Game, who = 1, seconds = lit, pitch = 0): void {
  tap(game, who, { act: true, first: true, pitch });
  run(game, seconds, (id) => (id === who ? { first: true, pitch } : {}));
}

describe('the musket', () => {
  it('lies loaded somewhere worth the walk, never by the boat, a part or a start', () => {
    const places = new Set<string>();
    for (let seed = 1; seed <= 6; seed++) {
      const game = new Game(Array.from({ length: 5 }, (_, i) => ({ name: `${i}`, bot: true, look: i })), seed);
      const g = gun(game);
      expect(g.loaded && g.holder === ON_GROUND).toBe(true);
      expect(game.world.items.filter((i) => i.kind === 'musket')).toHaveLength(1);
      expect(dist(g, DOCK)).toBeGreaterThan(25);
      for (const i of game.world.items) if (isPart(i)) expect(dist(g, i)).toBeGreaterThan(14);
      for (const p of game.world.players) expect(dist(g, p)).toBeGreaterThan(14);
      places.add(`${Math.round(g.x)} ${Math.round(g.z)}`);
      game.physics.free();
    }
    expect(places.size).toBe(6);
  });

  it('takes the borrowed face off the Clown and the leaves off the Hermit', () => {
    for (const [look, guise] of [['clown', 3], ['hermit', 99]] as const) {
      const { game, killer, at } = armed();
      game.world.killerLook = look;
      moveTo(killer, at.x, at.z + 5);
      killer.guise = guise;
      fire(game);
      expect(shots(game)).toMatchObject([{ hit: 0 }]);
      expect(killer.guise, look).toBe(HIMSELF);
    }
  });

  it('goes past a killer whom the ground has', () => {
    const { game, killer, at } = armed();
    moveTo(killer, at.x, at.z + 5);
    game.ground.pull(killer, { x: at.x - 40, y: killer.y, z: at.z - 40, yaw: 0 });
    fire(game);
    expect(shots(game)).toMatchObject([{ hit: -1 }]);
    expect(killer.stun).toBeLessThan(0.5);
  });

  it('burns a moment, then puts the killer on one knee, and he drops whoever he carries', () => {
    const { game, me, killer, friend, at } = armed();
    moveTo(killer, at.x, at.z + 5);
    Object.assign(friend, { status: 'down', hp: 0, bleed: 40, heldBy: 0 });
    killer.grip = 1002;
    tap(game, 1, { act: true });
    expect(me.fuse).toBeGreaterThan(0);
    expect(heard(game, 'fuse')).toBe(1);
    run(game, (FUSE - 3) * TICK, () => ({ first: true }));
    expect(shots(game)).toHaveLength(0);
    run(game, 4 * TICK, () => ({ first: true }));
    expect(shots(game)).toMatchObject([{ by: 1, hit: 0 }]);
    expect(killer.stun).toBeGreaterThan(KNEEL - 0.2);
    expect(killer.limp).toBe(0);
    expect(killer.grip).toBe(-1);
    expect(friend.heldBy).toBe(-1);
    // He can do nothing meanwhile, and jumping does not help.
    run(game, KNEEL - 0.5, (id) => (id === 0 ? { act: true, jump: game.world.time % 0.2 < 0.1, mx: 1 } : {}));
    expect(killer.stun).toBeGreaterThan(0);
    expect(killer.swings).toBe(0);
    run(game, 1);
    expect(killer.stun).toBe(0);
    // Straight away again does nothing.
    gun(game).loaded = true;
    moveTo(killer, me.x, me.z + 8);
    fire(game);
    expect(shots(game).at(-1)).toMatchObject({ hit: 0 });
    expect(killer.stun).toBe(0);
    run(game, HARDENED);
    gun(game).loaded = true;
    moveTo(killer, me.x, me.z + 8);
    fire(game);
    expect(killer.stun).toBeGreaterThan(3);
  });

  it('shoots the same from behind as through your own eyes: where the body aims', () => {
    for (const first of [true, false]) for (const [aside, hit] of [[0, 2], [0.9, -1]]) {
      const { game, friend, at } = armed();
      moveTo(friend, at.x + aside, at.z + 4);
      tap(game, 1, { act: true, first, pitch: 0.04 });
      run(game, lit, (id) => (id === 1 ? { first, pitch: 0.04 } : {}));
      expect(shots(game)).toMatchObject([{ hit }]);
      game.physics.free();
    }
  });

  it('knocks a friend off their feet, who drops everything but loses no heart', () => {
    const { game, friend, at } = armed();
    moveTo(friend, at.x, at.z + 3);
    const part = game.parts[0];
    Object.assign(part, { holder: 2, stuck: 0 });
    friend.carry = part.id;
    fire(game, 1, lit, 0.04);
    expect(shots(game)).toMatchObject([{ hit: 2 }]);
    expect(friend.limp).toBeGreaterThan(FLAT - 0.4);
    expect(friend.stun).toBeGreaterThan(FLOORED - 0.4);
    expect(friend.carry).toBe(-1);
    expect(friend.hp).toBe(3);
    // Sits there for a moment first, and cannot walk off.
    run(game, FLAT + 0.3);
    expect(friend.limp).toBe(0);
    expect(friend.stun).toBeGreaterThan(0);
    const { x, z } = friend;
    run(game, 0.5, (id) => (id === 2 ? { mx: 1 } : {}));
    expect(dist(friend, { x, z })).toBeLessThan(0.3);
    run(game, FLOORED - FLAT);
    expect(friend.stun).toBe(0);
  });

  it('stops at walls and trunks, at whoever is nearer, and after 25 m', () => {
    const { game, me, killer, friend, at } = armed();
    const wall = { x: at.x, z: at.z, y0: me.y - 1, y1: me.y + 4, r: 0, hx: 2, hz: 0.2, sin: 0, cos: 1, bounce: 0 };
    SOLIDS.push(wall);
    indexSolids();
    moveTo(killer, at.x, at.z + 4);
    fire(game);
    expect(shots(game)).toMatchObject([{ hit: -1 }]);
    expect((shots(game)[0] as { tz: number }).tz).toBeLessThan(at.z);
    SOLIDS.splice(SOLIDS.indexOf(wall), 1);
    indexSolids();
    moveTo(me, at.x, at.z - 5);
    moveTo(friend, at.x, at.z);
    gun(game).loaded = true;
    run(game, KICKED * TICK);
    fire(game);
    expect(shots(game).at(-1)).toMatchObject({ hit: 2 });
    expect(killer.stun).toBe(0);
    // Straight up there is nothing.
    moveTo(friend, at.x + 6, at.z);
    gun(game).loaded = true;
    run(game, 1);
    tap(game, 1, { act: true });
    run(game, lit, (id) => (id === 1 ? { pitch: -1.4 } : {}));
    const last = shots(game).at(-1) as { x: number; y: number; z: number; tx: number; ty: number; tz: number; hit: number };
    expect(last.hit).toBe(-1);
    expect(Math.hypot(last.tx - last.x, last.ty - last.y, last.tz - last.z)).toBeCloseTo(RANGE, 0);
  });

  it('empty it only clicks, and a horn of powder loads it for whoever stands still', () => {
    const { game, me } = armed();
    fire(game);
    expect(gun(game).loaded).toBe(false);
    run(game, 1);
    tap(game, 1, { act: true });
    expect(heard(game, 'empty')).toBe(1);
    expect(me.carry).toBe(gun(game).id);
    run(game, RAM + 1);
    expect(gun(game).loaded).toBe(false);
    // The horn goes into the pocket though the hands are full.
    Object.assign(horn(game), { x: me.x, y: me.y, z: me.z + 0.5, holder: ON_GROUND });
    game.physics.placeItem(horn(game).id, me.x, me.y + 0.2, me.z + 0.5);
    tap(game, 1, { tapUse: true });
    expect(me.powder).toBe(1);
    expect(me.carry).toBe(gun(game).id);
    run(game, 3);
    expect(me.ram).toBeGreaterThan(2);
    run(game, 0.3, (id) => (id === 1 ? { mz: -1 } : {}));
    expect(me.ram).toBe(0);
    run(game, RAM + 1);
    expect(gun(game).loaded).toBe(true);
    expect(me.powder).toBe(0);
    expect(heard(game, 'loaded')).toBe(1);
  });

  it('is only something to throw for the killer, and comes back from the sea empty', () => {
    const { game, killer, me } = armed();
    me.carry = -1;
    give(game, killer);
    tap(game, 0, { act: true });
    run(game, lit);
    expect(shots(game)).toHaveLength(0);
    expect(killer.carry).toBe(-1);
    game.physics.placeItem(gun(game).id, 400, -1, 400);
    run(game, 0.1);
    expect(gun(game).lost).toBeGreaterThan(0);
    run(game, 7);
    expect(gun(game)).toMatchObject({ holder: ON_GROUND, loaded: false, wet: true });
    Object.assign(gun(game), { holder: me.id });
    Object.assign(me, { carry: gun(game).id, powder: 1 });
    expect(refusal(game.world, me, 'hit')?.lacks).toBe('waves');
    run(game, RAM + 1);
    expect(gun(game)).toMatchObject({ loaded: true, wet: false });
  });

  it('is picked up and thrown away by the killer, and still shoots for whoever finds it', () => {
    const { game, killer, me, friend, at } = armed();
    const g = gun(game);
    game.world.items.forEach((i) => { if (i.id === me.carry) me.carry = -1; });
    game.physics.placeItem(g.id, at.x, me.y + 0.3, at.z);
    g.holder = ON_GROUND;
    moveTo(killer, at.x, at.z - 0.8);
    killer.aim = killer.yaw = 0;
    run(game, 0.3);
    run(game, 1 / 60, (id) => (id === 0 ? { use: true, tapUse: true } : {}));
    expect(killer.carry).toBe(g.id);
    // His hands are full: a click throws, it neither shoots nor strikes whoever stands within his reach. Beside the way it flies,
    // for off somebody's body it comes back to his feet.
    moveTo(friend, at.x + 0.95, at.z + 0.6);
    tap(game, 0, { act: true });
    run(game, 0.2);
    expect(shots(game)).toHaveLength(0);
    expect(killer.carry).toBe(-1);
    run(game, 2);
    expect(friend.hp).toBe(3);
    expect(g).toMatchObject({ holder: ON_GROUND, loaded: true });
    expect(dist(g, { x: at.x, z: at.z - 0.8 })).toBeGreaterThan(1);
    moveTo(killer, at.x + 4, at.z - 6);
    moveTo(me, g.x, g.z - 0.6);
    me.y = g.y;
    run(game, 1 / 60, (id) => (id === 1 ? { use: true, tapUse: true } : {}));
    expect(me.carry).toBe(g.id);
    fire(game);
    expect(shots(game)).toHaveLength(1);
  });

  it('goes out when its holder is knocked over, and the dead leave their powder behind', () => {
    const { game, me } = armed();
    me.powder = 1;
    horn(game).holder = GONE;
    tap(game, 1, { act: true });
    game.topple(me, 1, 0, 3, 0);
    run(game, 1.5);
    expect(shots(game)).toHaveLength(0);
    expect(gun(game)).toMatchObject({ holder: ON_GROUND, loaded: true });
    Object.assign(me, { status: 'down', hp: 0, bleed: TICK });
    run(game, 0.1);
    expect(me.status).toBe('ghost');
    expect(me.powder).toBe(0);
    expect(dist(horn(game), me)).toBeLessThan(3);
  });

  it('goes on in the middle of a fuse when another browser takes over', () => {
    const { game, killer, at } = armed();
    moveTo(killer, at.x, at.z + 5);
    tap(game, 1, { act: true });
    const back = loadGame(JSON.parse(JSON.stringify(saveGame(game))), Math.random);
    run(back, lit, () => ({ first: true }));
    expect(shots(back)).toMatchObject([{ hit: 0 }]);
  });

  it('shoots at what somebody far away saw', () => {
    const { game, me, killer, at } = armed();
    for (const [late, told, hit] of [[0, 0, 0], [12, 12, 0], [12, 0, -1]]) {
      gun(game).loaded = true;
      game.events = [];
      moveTo(me, at.x, at.z - 5);
      moveTo(killer, at.x - 4, at.z + 3);
      killer.stun = 0;
      game['steady'].set(0, 0);
      game.musket.late.set(1, told);
      const was: { x: number; z: number }[] = [];
      run(game, 1, (id) => {
        if (id === 0) {
          was.push({ x: killer.x, z: killer.z });
          return { mx: 1, sprint: true };
        }
        const o = was.at(-1 - late) ?? was[0];
        return id === 1 ? { act: was.length === 30, first: true, yaw: Math.atan2(o.x - me.x, o.z - me.z) } : {};
      });
      expect(shots(game)).toMatchObject([{ hit }]);
      run(game, 3);
    }
  });
});

describe('when somebody else becomes the host', () => {
  it('he still cannot be put out again straight away, and it is still empty', () => {
    const { game, killer, at } = armed();
    moveTo(killer, at.x, at.z + 5);
    fire(game);
    expect(killer.stun).toBeGreaterThan(1);
    const back = loadGame(JSON.parse(JSON.stringify(saveGame(game))), Math.random);
    expect(gun(back)).toMatchObject({ loaded: false, holder: 1 });
    run(back, KNEEL);
    expect(back.killer!.stun).toBe(0);
    gun(back).loaded = true;
    moveTo(back.killer!, at.x, at.z + 5);
    fire(back);
    expect(shots(back).at(-1)).toMatchObject({ hit: 0 });
    expect(back.killer!.stun).toBe(0);
  });
});

describe('over a slow line', () => {
  it('whoever holds it can drop out in the middle of the fuse and come back', () => {
    sameLuck();
    vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout', 'Date'] });
    const net = new FakeNet({ delay: 40 });
    const [host, guest, other] = ['Host', 'G1', 'G2'].map((n, i) => new Browser(net, 'ABCDE', !i, n));
    const all = [host, guest, other];
    runAll(all, 1);
    host.lobby.start(5);
    runAll(all, 1);
    const { game } = host.host;
    Object.assign(game.world, { phase: 'play', killerWait: KILLER_WAIT + 100 });
    const seat = guest.guest.me;
    const mine = game.world.players[seat];
    game.world.players.forEach((p) => { p.role = p.id === game.world.players.length - 1 ? 'killer' : 'survivor'; });
    const at = meadow();
    moveTo(mine, at.x, at.z);
    give(game, mine);
    runAll(all, 0.5);
    guest.press = () => ({ act: true, first: true });
    for (let n = 0; n < 20 && mine.fuse <= 0; n++) runAll(all, 0.1);
    expect(mine.fuse).toBeGreaterThan(0);
    net.kill('ABCDE', 'G1');
    runAll([host, other], 8);
    // It went off or not, but there is still one, and everybody agrees who has it.
    const g = gun(game);
    expect(mine.fuse).toBe(0);
    const again = new Browser(net, 'ABCDE', false, 'G1', 'G1b', 'key-G1');
    runAll([host, other, again], 3);
    expect(again.guest.me).toBe(seat);
    for (const b of [other, again]) {
      const same = b.guest.world.items.filter((i) => i.kind === 'musket');
      expect(same).toMatchObject([{ holder: g.holder, loaded: g.loaded }]);
    }
  });

  it('a guest feels the shot at once, and hits whom they see', () => {
    vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout', 'Date'] });
    /** An island without a meadow does not count, and the next one takes its place. */
    const room = (luck: number): { all: Browser[]; at: ReturnType<typeof meadow> } => {
      expect(luck).toBeLessThan(20);
      sameLuck(luck);
      const net = new FakeNet({ delay: 80, jitter: 10 });
      const all = [new Browser(net, 'ABCDE', true, 'Host'), new Browser(net, 'ABCDE', false, 'G1')];
      runAll(all, 1);
      all[0].lobby.start(5);
      runAll(all, 1);
      try { return { all, at: meadow() }; } catch { return room(luck + 1); }
    };
    const { all, at } = room(1);
    const [host, guest] = all;
    const { game } = host.host;
    const mine = game.world.players[guest.guest.me];
    game.world.players.forEach((p) => {
      p.role = p.bot && p.id === game.world.players.length - 1 ? 'killer' : 'survivor';
      moveTo(p, at.x + 40, at.z + 40);
    });
    Object.assign(game.world, { phase: 'play', killerWait: KILLER_WAIT + 100 });
    const killer = game.killer!;
    killer.bot = false;
    moveTo(mine, at.x, at.z - 5);
    give(game, mine);
    // He runs across, and the guest keeps the dot on what they see.
    let way = 1;
    const seen = () => guest.guest.world.players[killer.id];
    // At the cheek: from the hip it may go half a metre beside the dot at this distance.
    guest.press = () => ({ first: true, grab: true, yaw: Math.atan2(seen().x - mine.x, seen().z - mine.z) });
    moveTo(killer, at.x, at.z + 5);
    let lights = 0;
    const before = game.drive.bind(game);
    game.world.killerWait = 0;
    const steer = () => {
      if (killer.x > at.x + 4) way = -1;
      if (killer.x < at.x - 4) way = 1;
      before(killer, { ...idleInput(), mx: way, sprint: true });
    };
    runAll(all, 1.5, steer);
    guest.guest.stats.fixes.length = 0;
    for (let n = 0; n < 6; n++) {
      Object.assign(gun(game), { loaded: true });
      killer.stun = 0;
      game['steady'].set(killer.id, 0);
      runAll(all, 0.6, steer);
      const aim = guest.press;
      guest.press = (t) => ({ ...aim(t), act: lights === n && ++lights > n });
      let first = -1;
      const start = performance.now();
      runAll(all, 1.2, () => {
        steer();
        if (first < 0 && guest.guest.world.players[mine.id].fuse < 0) first = performance.now() - start;
      });
      guest.press = aim;
      expect(first).toBeGreaterThan(FUSE * TICK * 1000 - 30);
      expect(first).toBeLessThan(FUSE * TICK * 1000 + 60);
      expect(killer.stun).toBeGreaterThan(1);
    }
    expect(Math.max(...guest.guest.stats.fixes)).toBeLessThan(0.25);
  });
});

it.each(['hit', 'grab'] as const)('shows why the musket cannot fire on %s', (key) => {
  const { game, me } = armed();
  const why = () => refusal(game.world, me, key)?.lacks;
  expect(why()).toBeUndefined();
  me.pose = Pose.swim;
  expect(why()).toBe('waves');
  expect(handOffer(game.world, me)).toBeUndefined();
  me.pose = Pose.stand;
  gun(game).loaded = false;
  expect(why()).toBe('powder');
  me.powder = 1;
  expect(why()).toBe('wait');
});
