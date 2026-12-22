import { describe, expect, it } from 'vitest';
import { Bots } from '../src/sim/bots';
import { BLEED_TIME, Game, IN_BOAT, KILLER_WAIT, ON_GROUND, TICK, idleInput, type Input, type Seat } from '../src/sim/game';
import { BOAT, OBSTACLES, PIER, PLACES, clearLine, dist, groundHeight, moveBody } from '../src/sim/island';

const people = (n: number): Seat[] =>
  Array.from({ length: n }, (_, i) => ({ name: `P${i}`, bot: false, look: i, wants: i === 0 ? 'killer' : 'survivor' }));

function run(game: Game, seconds: number, press: (id: number) => Partial<Input> = () => ({})) {
  for (let t = 0; t < seconds / TICK; t++) {
    for (const p of game.world.players) game.drive(p, { ...idleInput(p.yaw), ...press(p.id) });
    game.step();
  }
}

function started(n = 3, seed = 1): Game {
  const game = new Game(people(n), seed);
  run(game, 6.1 + KILLER_WAIT);
  game.events = [];
  return game;
}

const moveTo = (p: { x: number; y: number; z: number }, x: number, z: number) =>
  Object.assign(p, { x, z, y: groundHeight(x, z) });

describe('island', () => {
  it('has dry land at every place and a pier out to the boat', () => {
    for (const p of PLACES) expect(groundHeight(p.x, p.z)).toBeGreaterThan(0.5);
    for (let z = PIER.from; z < PIER.to; z += 0.5) expect(groundHeight(PIER.x, z)).toBeGreaterThan(0.5);
    expect(OBSTACLES.length).toBeGreaterThan(200);
  });

  it('stops people at deep water and at trees', () => {
    const body = { x: 0, z: 0 };
    for (let i = 0; i < 3000; i++) moveBody(body, 0.06, 0.01, 0.4);
    expect(groundHeight(body.x, body.z)).toBeGreaterThan(-0.6);
    const tree = OBSTACLES.find((o) => o.kind === 'tree')!;
    const near = { x: tree.x + 0.1, z: tree.z };
    moveBody(near, 0, 0, 0.4);
    expect(dist(near, tree)).toBeGreaterThan(tree.r + 0.35);
    expect(clearLine({ x: tree.x - 1, z: tree.z }, { x: tree.x + 1, z: tree.z })).toBe(false);
  });
});

describe('match', () => {
  it('holds the killer still at the start, then lets it move', () => {
    const game = new Game(people(3), 4);
    const killer = game.killer!;
    const from = { x: killer.x, z: killer.z };
    run(game, 10, () => ({ mx: 1 }));
    expect(dist(from, killer)).toBeLessThan(0.7);
    run(game, 16, () => ({ mz: 1 }));
    expect(dist(from, killer)).toBeGreaterThan(3);
  });

  it('is won by fitting three parts and starting the boat', () => {
    const game = started();
    const [, a] = game.world.players;
    for (const part of game.parts) {
      moveTo(a, part.x, part.z);
      run(game, TICK, (id) => ({ tapUse: id === 1 }));
      expect(a.carry).toBe(part.id);
      moveTo(a, PIER.x, BOAT.z);
      run(game, TICK, (id) => ({ tapUse: id === 1 }));
      expect(part.holder).toBe(IN_BOAT);
    }
    run(game, 26, (id) => ({ use: id === 1 }));
    expect(game.world.phase).toBe('over');
    expect(a.status).toBe('escaped');
    expect(game.world.players[2].status).toBe('up');
  });

  it('knocks out after three hits, and a friend can help', () => {
    const game = started();
    const [killer, a, b] = game.world.players;
    for (let i = 0; i < 3; i++) {
      moveTo(killer, 0, 6);
      moveTo(a, 1.5, 6);
      killer.yaw = Math.PI / 2;
      run(game, TICK, (id) => ({ act: id === 0 }));
      run(game, 2.2);
    }
    expect(a.status).toBe('down');
    moveTo(b, a.x + 1, a.z);
    run(game, 4, (id) => ({ use: id === 2 }));
    expect(a.status).toBe('up');
    expect(a.hp).toBe(1);
    a.status = 'down';
    a.bleed = BLEED_TIME;
    run(game, BLEED_TIME + 1);
    expect(a.status).toBe('ghost');
  });

  it('stuns the killer with a thrown coconut', () => {
    const game = started();
    const [killer, a] = game.world.players;
    const nut = game.world.items.find((i) => i.kind === 'coconut')!;
    moveTo(a, nut.x, nut.z);
    run(game, TICK, (id) => ({ tapUse: id === 1 }));
    expect(a.food).toBe(1);
    moveTo(a, 0, 5);
    moveTo(killer, 0, 9);
    a.yaw = 0;
    run(game, TICK, (id) => ({ act: id === 1 }));
    run(game, 0.5);
    expect(killer.stun).toBeGreaterThan(0.5);
  });

  it('makes the totem more honest when fed, and gives tips only to its holder', () => {
    const game = started();
    const [, a] = game.world.players;
    const { totem } = game;
    moveTo(a, totem.x, totem.z);
    run(game, TICK, (id) => ({ tapUse: id === 1 }));
    expect(a.carry).toBe(totem.id);
    a.food = 1;
    const before = game.lieChance;
    run(game, TICK, (id) => ({ feed: id === 1 }));
    expect(game.lieChance).toBeLessThan(before);
    run(game, 12);
    const tips = game.events.filter((e) => e.type === 'tip');
    expect(tips.length).toBeGreaterThan(0);
    expect(tips.every((t) => t.type === 'tip' && t.to === 1)).toBe(true);
  });

  it('returns things thrown into the sea', () => {
    const game = started();
    const { totem } = game;
    Object.assign(totem, { flying: true, x: PIER.x + 6, z: PIER.to + 6, y: 2, vx: 0, vz: 0 });
    run(game, 9);
    expect(totem.holder).toBe(ON_GROUND);
    expect(groundHeight(totem.x, totem.z)).toBeGreaterThan(0);
  });
});

describe('bots', () => {
  it('finish whole matches, and neither side always wins', () => {
    let escapes = 0;
    let wipes = 0;
    const log: string[] = [];
    for (let seed = 1; seed <= 24; seed++) {
      const game = new Game(Array.from({ length: 5 }, (_, i) => ({ name: `B${i}`, bot: true, look: i })), seed);
      const bots = new Bots(game, seed);
      while (game.world.phase !== 'over' && game.world.time < 1200) {
        for (const p of game.world.players) game.drive(p, bots.think(p));
        game.step();
        for (const e of game.events) if (e.type === 'ping') bots.hear(e);
        game.events = [];
        for (const p of game.world.players) {
          if (!Number.isFinite(p.x + p.z + p.y)) throw new Error(`lost ${p.name} at ${game.world.time}`);
        }
      }
      expect(game.world.phase, `seed ${seed}`).toBe('over');
      const away = game.world.players.filter((p) => p.status === 'escaped' && p.role === 'survivor').length;
      if (away) escapes++;
      else wipes++;
      log.push(`${Math.round(game.world.time)}s ${away}`);
    }
    console.log(`escapes ${escapes}, wipes ${wipes}:`, log.join(' | '));
    expect(escapes).toBeGreaterThan(3);
    expect(wipes).toBeGreaterThan(3);
  }, 120000);
});
