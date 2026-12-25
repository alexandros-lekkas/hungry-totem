/** One complication each night: what it does, what it must not give away, and that a plain night stays exactly as it was. */
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { GONE, Game, ON_GROUND, didWin, TICK, type Player } from '../src/sim/game';
import { BOAT, PIER, dist, isBlocked, landHeight, type Vec2 } from '../src/sim/island';
import { mainOffer, ownOffer } from '../src/sim/offer';
import { physicsReady } from '../src/sim/physics';
import { guessGame, loadGame, saveGame } from '../src/sim/save';
import { rowedOff } from '../src/sim/twists';
import { beastAt, type Beast } from '../src/sim/twists/beast';
import { FALL, PLANE, type Drop } from '../src/sim/twists/drop';
import { flight, perched, type Parrots } from '../src/sim/twists/parrots';
import { spotOf, type Rowboat } from '../src/sim/twists/rowboat';
import { packFrame, packInfo, unpackFrame } from '../src/net/wire';
import { heard, moveTo, people, run, tap } from './play';

beforeAll(() => physicsReady);
afterEach(() => void vi.restoreAllMocks());

/** A night with a twist, past the opening. P0 is the killer. */
function night(n = 4, seed = 1): Game {
  const game = new Game(people(n), seed, seed, undefined, undefined, 'drop');
  Object.assign(game.world, { phase: 'play', killerWait: 0, time: PLANE - 1 });
  game.world.players.forEach((p, i) => moveTo(p, BOAT.x + i, BOAT.z));
  return game;
}
const drop = (game: Game) => game.world.twist as Drop;
const cake = (game: Game) => game.world.items.find((i) => i.kind === 'cake')!;
/** The crate is down and `p` stands at it. */
function atCrate(p: number, game = night()): Game {
  run(game, 2);
  game.world.time = drop(game).lands - TICK / 2;
  run(game, 0.2);
  const { at } = drop(game);
  moveTo(game.world.players[p], at!.x, at!.z + 1.2, at!.y + 0.5);
  return game;
}
function holding(p: number): Game {
  const game = night();
  Object.assign(cake(game), { holder: p });
  game.world.players[p].carry = cake(game).id;
  const { totem } = game;
  moveTo(game.world.players[p], totem.x, totem.z + 1, totem.y + 0.5);
  return game;
}

describe('a plain night', () => {
  it('knows nothing of any of it', () => {
    const { world } = new Game(people(3), 1);
    expect(world.twist).toBeUndefined();
    expect(world.items.some((i) => i.kind === 'cake')).toBe(false);
  });

  it('has the same roles, things and places as the same night with a twist', () => {
    const [plain, other] = [new Game(people(5), 3, 3), night(5, 3)];
    expect(other.world.players.map((p) => p.role)).toEqual(plain.world.players.map((p) => p.role));
    expect(other.world.items.filter((i) => i.kind !== 'cake').map((i) => i.kind)).toEqual(plain.world.items.map((i) => i.kind));
  });
});

describe('the crate', () => {
  it('is announced from the first steps on by a plane far out', () => {
    const game = new Game(people(4), 1, 1, undefined, undefined, 'drop');
    Object.assign(game.world, { phase: 'play', killerWait: 0, time: 6 });
    run(game, 50);
    const far = game.events.flatMap((e) => (e.type === 'sound' && e.name === 'plane' ? [Math.hypot(e.x, e.z)] : []));
    expect(far.length).toBeGreaterThan(2);
    expect(Math.min(...far)).toBeGreaterThan(200);
    expect(drop(game).at).toBeUndefined();
  });

  it('comes down after the plane, on land, away from the boat', () => {
    const game = night();
    run(game, 0.5);
    expect(drop(game).at).toBeUndefined();
    run(game, 1);
    const { at, lands } = drop(game);
    expect(heard(game, 'plane')).toBe(1);
    expect(lands).toBeCloseTo(PLANE + FALL, 0);
    expect(at!.y).toBeGreaterThan(0.5);
    expect(dist(at!, BOAT)).toBeGreaterThan(40);
    game.world.time = lands - 0.1;
    run(game, 0.3);
    expect(heard(game, 'landing')).toBe(1);
  });

  it('knocks over whoever stands under it, and leaves them outside', () => {
    const game = night();
    run(game, 2);
    const { at, lands } = drop(game);
    const p = game.world.players[1];
    moveTo(p, at!.x + 0.2, at!.z, at!.y + 0.5);
    game.world.time = lands - TICK / 2;
    run(game, 0.1);
    expect(p.limp).toBeGreaterThan(0);
    expect(dist(p, at!)).toBeGreaterThan(0.9);
    expect(p.hp).toBe(3);
  });

  it('opens for whoever works at it, beeping, and quicker for two', () => {
    const time = (who: number[]) => {
      const game = atCrate(1);
      const { at } = drop(game);
      if (who.includes(2)) moveTo(game.world.players[2], at!.x + 1.2, at!.z, at!.y + 0.5);
      let t = 0;
      while (cake(game).holder === GONE && t++ < 40) run(game, 0.5, (id) => ({ use: who.includes(id) }));
      expect(heard(game, 'beep')).toBeGreaterThan(2);
      expect(cake(game).holder).toBe(ON_GROUND);
      return t;
    };
    const [one, two] = [time([1]), time([1, 2])];
    expect(one).toBeGreaterThan(17);
    expect(two).toBeLessThan(one * 0.65);
  });

  it('stands in the way until it is open', () => {
    const game = atCrate(1);
    const p = game.world.players[1];
    const { at } = drop(game);
    run(game, 1.5, (id) => (id === 1 ? { mz: -1, aim: 0 } : {}));
    expect(dist(p, at!)).toBeGreaterThan(0.6);
  });

  it('is not told to a guest more than it changes', () => {
    const game = atCrate(1);
    const seen = new Set<string>();
    for (let i = 0; i < 60; i++) {
      run(game, 0.1, (id) => ({ use: id === 1 }));
      seen.add(JSON.stringify(game.world.twist));
    }
    expect(seen.size).toBeLessThan(10);
  });
});

describe('the cake', () => {
  const hurt = (game: Game) => { for (const p of game.world.players) p.hp = 1; };
  it('from a survivor or the traitor does the same: the totem is full and whoever is near gets a heart', () => {
    const after = (role: Player['role']) => {
      const game = holding(1);
      game.world.players[1].role = role;
      game.world.belly = 20;
      hurt(game);
      const [, p, q] = game.world.players;
      moveTo(q, p.x + 3, p.z);
      tap(game, 1, { use: true, tapUse: true });
      expect(game.world.belly).toBeGreaterThan(98);
      expect(cake(game).holder).toBe(GONE);
      expect(game.world.players[1].carry).toBe(-1);
      expect(game.world.players.map((p) => p.hp)).toEqual([1, 2, 2, 1]);
      return game.events.filter((e) => e.type !== 'tip').map((e) => [e.type, 'name' in e && e.name]);
    };
    expect(after('traitor')).toEqual(after('survivor'));
  });

  it('from the killer shows him everybody', () => {
    const game = holding(0);
    hurt(game);
    tap(game, 0, { use: true, tapUse: true });
    expect(game.world.belly).toBeGreaterThan(98);
    expect(game.events.filter((e) => e.type === 'ping' && e.why === 'reveal')).toHaveLength(3);
    expect(game.world.players.every((p) => p.hp === 1)).toBe(true);
  });

  it('can be eaten alone, but not by the killer', () => {
    const game = holding(1);
    hurt(game);
    tap(game, 1, { feed: true });
    expect(game.world.players.map((p) => p.hp)).toEqual([1, 3, 1, 1]);
    expect(drop(game).ate).toBe(1);
    const his = holding(0);
    tap(his, 0, { feed: true });
    expect(cake(his).holder).toBe(0);
  });

  it('shows what can be done with it', () => {
    const game = holding(1);
    const [, p] = game.world.players;
    expect(mainOffer(game.world, p)).toMatchObject({ key: 'E', does: 'totem', uses: 'cake' });
    expect(ownOffer(game.world, p)).toMatchObject({ key: 'F', does: 'heart', uses: 'cake' });
  });
});

describe('leaving and coming back', () => {
  it('keeps the crate half open, and the rest of the work is enough', () => {
    const game = atCrate(1);
    run(game, 5.5, (id) => ({ use: id === 1 }));
    expect(drop(game).open).toBeGreaterThan(0.4);
    const back = loadGame(JSON.parse(JSON.stringify(saveGame(game))));
    expect(back.world.twist).toEqual(game.world.twist);
    run(back, 6, (id) => ({ use: id === 1 }));
    expect(cake(back).holder).toBe(ON_GROUND);
  });

  it('goes on from what a friend saw of it when they play on alone', () => {
    const game = atCrate(1);
    run(game, 7, (id) => ({ use: id === 1 }));
    expect(drop(game).open).toBe(0.7);
    const alone = guessGame(structuredClone(game.world));
    run(alone, 0.1, (id) => ({ use: id === 1 }));
    expect(drop(alone).open).toBe(0.7);
    run(alone, 3.1, (id) => ({ use: id === 1 }));
    expect(drop(alone).open).toBe(1);
  });

  it('reaches a guest whole', () => {
    const { world } = atCrate(1);
    expect(unpackFrame(packFrame(world, 1), packInfo(world)).twist).toEqual(world.twist);
  });
});

describe('the rowing boat', () => {
  /** It lies on the beach. P0 is the killer. */
  function aground(seed = 1): { game: Game; t: Rowboat } {
    const game = new Game(people(5), seed, seed, undefined, undefined, 'rowboat');
    Object.assign(game.world, { phase: 'play', killerWait: 0, time: 300 });
    game.world.players.forEach((p, i) => moveTo(p, BOAT.x + i, BOAT.z));
    run(game, 0.1);
    const t = game.world.twist as Rowboat;
    game.world.time = t.comes + 0.1;
    run(game, 0.1);
    return { game, t };
  }
  /** Behind its stern, wherever that is now. */
  const behind = (game: Game, t: Rowboat, who: number, side = 0) => {
    const b = spotOf(t, game.world.time)!;
    moveTo(game.world.players[who], b.x - Math.sin(t.yaw) * 2.2 + Math.cos(t.yaw) * side, b.z - Math.cos(t.yaw) * 2.2 - Math.sin(t.yaw) * side);
  };
  const push = (game: Game, t: Rowboat, who: number[]): number => {
    let s = 0;
    while (!t.floats && s < 40) {
      who.forEach((p, i) => behind(game, t, p, i ? 0.6 : -0.6));
      run(game, 0.5, (id) => ({ use: who.includes(id) }));
      s += 0.5;
    }
    return s;
  };

  it('takes whoever holds E along with it', () => {
    const { game, t } = aground(1);
    behind(game, t, 1);
    run(game, 26, (id) => ({ use: id === 1 }));
    expect(t.floats).toBeGreaterThan(0);
    // Still holding E: nobody leaves by mistake.
    expect(t.left).toBe(0);
    run(game, 0.2);
    run(game, 2.2, (id) => ({ use: id === 1 }));
    expect(t.rower).toBe(1);
  });

  it('finds a beach far from the pier on every island, and open water', () => {
    for (let seed = 1; seed <= 5; seed++) {
      const { t } = aground(seed);
      expect(t.at, `island ${seed}`).toBeDefined();
      expect(dist(t.at!, PIER)).toBeGreaterThan(60);
      expect(landHeight(t.at!.x, t.at!.z)).toBeGreaterThan(0.2);
      const far = { x: t.at!.x + Math.sin(t.yaw) * (t.run + 45), z: t.at!.z + Math.cos(t.yaw) * (t.run + 45) };
      expect(landHeight(far.x, far.z)).toBeLessThan(-0.4);
    }
  });

  it('takes one about 20 seconds and two half of that', () => {
    const [a, b] = [aground(), aground()];
    const one = push(a.game, a.t, [1]);
    expect(one).toBeGreaterThan(18);
    expect(one).toBeLessThan(24);
    expect(push(b.game, b.t, [1, 2])).toBeLessThan(13);
    expect(heard(a.game, 'shove')).toBeGreaterThan(10);
  });

  it('has one seat: whoever sits in it is away, and the others play on', () => {
    const { game, t } = aground();
    push(game, t, [1, 2]);
    run(game, 0.2);
    behind(game, t, 1, -0.6);
    behind(game, t, 2, 0.6);
    run(game, 2.2, (id) => ({ use: id === 1 }));
    expect(t.rower).toBe(1);
    expect(game.world.players[1].status).toBe('escaped');
    behind(game, t, 2);
    run(game, 3, (id) => ({ use: id === 2 }));
    expect(game.world.players[2].status).toBe('up');
    expect(game.world.phase).toBe('play');
    // It carries them out to sea.
    expect(landHeight(game.world.players[1].x, game.world.players[1].z)).toBeLessThan(-0.4);
  });

  it('is no win for the crew', () => {
    const { game, t } = aground();
    push(game, t, [1]);
    run(game, 0.2);
    behind(game, t, 1);
    run(game, 2.2, (id) => ({ use: id === 1 }));
    const { players } = game.world;
    players[2].status = 'escaped';
    expect(rowedOff(game.world)).toBe(1);
    // Two of four away, but one of them alone.
    expect(didWin(players[0], players, 1)).toBe(true);
    expect(didWin(players[1], players, 1)).toBe(true);
  });

  it('goes off empty when the killer pushes it out, or when nobody dares', () => {
    const his = aground();
    push(his.game, his.t, [0]);
    expect(his.t).toMatchObject({ rower: -1 });
    expect(his.t.left).toBeGreaterThan(0);
    const { game, t } = aground();
    push(game, t, [1]);
    expect(t.left).toBe(0);
    run(game, 42);
    expect(t.left).toBeGreaterThan(0);
    expect(t.rower).toBe(-1);
  });

  it('is the same after a change of host, half pushed', () => {
    const { game, t } = aground();
    behind(game, t, 1);
    run(game, 4, (id) => ({ use: id === 1 }));
    expect(t.push).toBeGreaterThan(0);
    const back = loadGame(JSON.parse(JSON.stringify(saveGame(game))));
    expect(back.world.twist).toEqual(t);
    expect(push(back, back.world.twist as Rowboat, [1])).toBeLessThan(19);
  });
});

describe('the beast', () => {
  /** P0 is the killer. Everybody far away, and it sleeps. */
  function den(seed = 1): { game: Game; t: Beast; at: Vec2 } {
    const game = new Game(people(4), seed, seed, undefined, undefined, 'beast');
    Object.assign(game.world, { phase: 'play', killerWait: 0, time: 40 });
    game.world.players.forEach((p, i) => moveTo(p, BOAT.x + i, BOAT.z));
    run(game, 6);
    game.events = [];
    const t = game.world.twist as Beast;
    return { game, t, at: beastAt(t, game.world.time)! };
  }
  const noise = (game: Game, at: Vec2) => game.events.push({ type: 'sound', name: 'clang', x: at.x, z: at.z });
  /** An open spot this far away that it can run to. */
  const near = (at: Vec2, far: number): Vec2 => {
    for (let a = 0; a < 6.28; a += 0.1) {
      let ok = true;
      for (let d = 0; d < far + 3 && ok; d += 0.5) {
        const o = { x: at.x + Math.sin(a) * d, z: at.z + Math.cos(a) * d };
        ok = !isBlocked(o.x, o.z) && Math.abs(landHeight(o.x, o.z) - landHeight(at.x, at.z)) < 1.2;
      }
      if (ok) return { x: at.x + Math.sin(a) * far, z: at.z + Math.cos(a) * far };
    }
    throw new Error('no way');
  };
  /** Two noises, a little apart. */
  function wake(game: Game, at: Vec2): void {
    noise(game, at);
    run(game, 1.5);
    noise(game, at);
    run(game, 0.1);
  }

  it('sleeps beside a part on every island', () => {
    for (let seed = 1; seed <= 5; seed++) {
      const { game, t, at } = den(seed);
      expect(t.mode).toBe('sleep');
      expect(Math.min(...game.parts.map((i) => dist(i, at))), `island ${seed}`).toBeLessThan(22);
    }
  });

  it('roars once in its sleep as the night begins, so that everybody knows', () => {
    const game = new Game(people(4), 1, 1, undefined, undefined, 'beast');
    Object.assign(game.world, { phase: 'play', killerWait: 0, time: 6 });
    game.world.players.forEach((p, i) => moveTo(p, BOAT.x + i, BOAT.z));
    run(game, 9);
    expect(heard(game, 'roar')).toBe(1);
    expect((game.world.twist as Beast).mode).toBe('sleep');
  });

  it('snores, stirs at the first noise, forgets it, and gets up at the second', () => {
    const { game, t, at } = den();
    run(game, 6);
    expect(heard(game, 'snore')).toBeGreaterThan(0);
    noise(game, at);
    run(game, 0.1);
    expect(t.mode).toBe('stir');
    run(game, 8);
    expect(t.mode).toBe('sleep');
    wake(game, at);
    expect(t.mode).toBe('rise');
    expect(heard(game, 'roar')).toBe(1);
  });

  it('knocks over whoever is loud, the killer too, and takes no heart', () => {
    for (const who of [0, 1]) {
      const { game, t, at } = den();
      const p = game.world.players[who];
      const spot = near(at, 7);
      moveTo(p, spot.x, spot.z);
      wake(game, p);
      let flew = false;
      for (let i = 0; i < 80 && !flew; i++) {
        if (i % 5 === 0) noise(game, p);
        run(game, 0.1);
        flew = p.limp > 0;
      }
      expect(flew, `player ${who}`).toBe(true);
      expect(t.mode === 'run' || t.mode === 'look').toBe(true);
      expect(p.hp).toBe(3);
    }
  });

  it('leaves whoever stands still alone, and goes back to sleep', () => {
    const { game, t, at } = den();
    const p = game.world.players[1];
    const spot = near(at, 6);
    moveTo(p, spot.x, spot.z);
    wake(game, { x: at.x, z: at.z });
    run(game, 12);
    expect(p.limp).toBe(0);
    expect(t.mode).toBe('sleep');
  });

  it('goes to a coconut and eats it', () => {
    const { game, t, at } = den();
    const nut = game.world.items.find((i) => i.kind === 'coconut' && i.holder === ON_GROUND)!;
    const spot = near(at, 3);
    Object.assign(nut, { thrower: 1, hot: 0, lost: 0, fake: false });
    game.physics.placeItem(nut.id, spot.x, landHeight(spot.x, spot.z) + 0.2, spot.z);
    run(game, 4);
    expect(t.mode).toBe('eat');
    expect(nut.holder).toBe(GONE);
    run(game, 11);
    expect(t.mode).toBe('sleep');
  });

  it('is told in few words and is the same after a change of host', () => {
    const { game, t, at } = den();
    wake(game, at);
    const back = loadGame(JSON.parse(JSON.stringify(saveGame(game))));
    expect(back.world.twist).toEqual(t);
    const seen = new Set<string>();
    for (let i = 0; i < 100; i++) {
      if (i % 5 === 0) noise(back, { x: at.x + 5, z: at.z });
      run(back, 0.1);
      seen.add(JSON.stringify(back.world.twist));
    }
    // Fewer than two messages a second, also while it rages.
    expect(seen.size).toBeLessThan(20);
  });
});

describe('the parrots', () => {
  /** P0 is the killer, and everybody is far from all of their trees. */
  function flock(seed = 1, time = 121): { game: Game; t: Parrots; put: (who: number, d: number, tree?: number) => void } {
    const game = new Game(people(4), seed, seed, undefined, undefined, 'parrots');
    Object.assign(game.world, { phase: 'play', killerWait: 0, time });
    game.world.players.forEach((p, i) => moveTo(p, BOAT.x + i, BOAT.z));
    run(game, 0.1);
    const t = game.world.twist as Parrots;
    return { game, t, put: (who, d, tree = t.on) => moveTo(game.world.players[who], t.trees[tree].x + d, t.trees[tree].z) };
  }
  const say = (game: Game, name: 'down' | 'clang', at: { x: number; z: number }) => void game.events.push({ type: 'sound', name, x: at.x, z: at.z });

  it('have at least three trees on every island, far apart and in nobody\'s way', () => {
    for (let seed = 1; seed <= 5; seed++) {
      const { t } = flock(seed);
      expect(t.trees.length).toBeGreaterThanOrEqual(3);
      for (const a of t.trees) for (const b of t.trees) if (a !== b) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(34);
    }
  });

  it('say nothing before they have heard something, then that, and no longer than a while', () => {
    const { game, t } = flock();
    run(game, 20);
    expect(heard(game, 'mimic')).toBe(0);
    const tree = t.trees[t.on];
    say(game, 'down', { x: tree.x + 15, z: tree.z });
    run(game, 0.2);
    // A lesser thing right after it does not wipe it out.
    say(game, 'clang', { x: tree.x + 15, z: tree.z });
    run(game, 12);
    expect(t.says).toBe('down');
    const at = heard(game, 'mimic');
    expect(at).toBeGreaterThan(0);
    run(game, 110);
    const all = heard(game, 'mimic');
    run(game, 30);
    expect(heard(game, 'mimic')).toBe(all);
  });

  it('stay for whoever creeps past and fly from whoever runs, killer or not, and tell it in the next tree', () => {
    for (const who of [0, 1]) {
      const { game, t, put } = flock();
      const from = t.on;
      put(who, 4);
      run(game, 6);
      expect(heard(game, 'burst')).toBe(0);
      say(game, 'down', { x: t.trees[from].x + 20, z: t.trees[from].z });
      run(game, 0.2);
      put(who, 8);
      run(game, 1.5, (id) => ({ mx: id === who ? -1 : 0, run: id === who }));
      expect(heard(game, 'burst')).toBe(1);
      expect(t.on).not.toBe(from);
      expect(perched(t, game.world.time)).toBe(false);
      expect(heard(game, 'mimic')).toBe(0);
      moveTo(game.world.players[who], BOAT.x, BOAT.z);
      run(game, flight(t) + 2);
      expect(heard(game, 'mimic')).toBe(1);
      expect(t.says).toBe('down');
    }
  });

  it('show themselves to everybody as the night begins, and the first flight gives nobody away', () => {
    // Some wake where no such tree can stand near, and which island has them changes with every new place. So all nights together.
    let seen = 0;
    for (let seed = 1; seed <= 3; seed++) {
      const game = new Game(people(5), seed, seed, undefined, undefined, 'parrots');
      Object.assign(game.world, { phase: 'play', killerWait: 0, time: 6 });
      run(game, 0.1);
      const t = game.world.twist as Parrots;
      const crew = game.world.players.filter((p) => p.role !== 'killer');
      for (const p of crew) expect(Math.hypot(p.x - t.trees[t.on].x, p.z - t.trees[t.on].z)).toBeGreaterThan(22);
      const visited = new Set<number>();
      let loud = 0;
      for (let i = 0; i < 75; i++) {
        run(game, 1);
        loud += heard(game, 'burst');
        game.events = [];
        if (perched(t, game.world.time)) crew.forEach((p) => Math.hypot(p.x - t.trees[t.on].x, p.z - t.trees[t.on].z) < 26 && visited.add(p.id));
      }
      expect(loud).toBe(1);
      seen += visited.size;
      game.physics.free();
    }
    // Of twelve. Without their round it is three or four.
    expect(seen).toBeGreaterThan(7);
  });

  it('are the same for whoever comes back, and after a change of host', () => {
    const { game, t } = flock();
    say(game, 'down', { x: t.trees[t.on].x + 15, z: t.trees[t.on].z });
    run(game, 0.2);
    const back = loadGame(JSON.parse(JSON.stringify(saveGame(game))));
    expect(back.world.twist).toEqual(t);
    run(back, 12);
    expect((back.world.twist as Parrots).says).toBe('down');
    expect(unpackFrame(packFrame(game.world, 1), packInfo(game.world)).twist).toEqual(t);
  });
});
