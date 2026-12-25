/** Every match comes to an end, and the right people have won it. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Game, IN_BOAT, PERSON, TICK, didWin, idleInput, sailTime, type GameEvent, type Player, type Role, type Seat, type Status } from '../src/sim/game';
import { HostSession } from '../src/net/session';
import { HELM, HIDING_SPOTS, PIER_SIZE, setMovable } from '../src/sim/island';
import { propSolids } from '../src/sim/props';
import { physicsReady } from '../src/sim/physics';
import { moveTo, run, started } from './play';

beforeAll(() => physicsReady);

const winners = (game: Game) => game.world.players.filter((p) => didWin(p, game.world.players)).map((p) => p.name);
const board = (p: Player) => moveTo(p, HELM.x, HELM.z, PIER_SIZE.top + 0.3);
/** Knocked down for good. */
const bleed = (p: Player) => Object.assign(p, { status: 'down', hp: 0, bleed: 0.05 });
function ready(game: Game, left = 0.5): Game {
  for (const part of game.parts) {
    part.holder = IN_BOAT;
    game.physics.takeItem(part.id);
  }
  game.world.sailing = left;
  return game;
}

describe('who wins', () => {
  const players = (roles: string) => roles.split(' ').map((w, id) => {
    const role: Role = w[0] === 'K' ? 'killer' : w[0] === 'T' ? 'traitor' : 'survivor';
    const status: Status = w[1] === '+' ? 'escaped' : w[1] === '-' ? 'ghost' : 'up';
    return { id, role, status, paid: w[2] === '$' } as Player;
  });
  /** K killer, T traitor, S survivor; + got away, - died, $ did all the totem asked. Then: does the killer win, and the traitor? */
  it.each([
    ['K S- S- S-', true], ['K S+ S- S-', true], ['K S+ S+ S-', false], ['K S+ S+ S+', false],
    ['K S+ S-', false], ['K S-', true], ['K S+', false],
    ['K T+$ S- S- S-', true], ['K T-$ S- S- S-', true], ['K T+$ S+ S+ S-', false], ['K T+$ S+ S- S-', true],
  ])('%s', (roles, dark) => {
    const all = players(roles);
    for (const p of all) expect(didWin(p, all), `${p.id} ${p.role}`).toBe(p.role === 'survivor' ? p.status === 'escaped' : dark);
  });

  /** With six, three have to get away, whether one of them sold the rest or not. So the number can be told. */
  it.each([
    ['K T- S+ S+ S- S-', true], ['K T-$ S+ S+ S+ S-', false], ['K S+ S+ S- S- S-', true], ['K S+ S+ S+ S- S-', false],
    ['K T- S+ S+ S+ S- S-', false], ['K T- S+ S+ S- S- S-', true], ['K T- S+ S+ S+ S- S- S-', false],
  ])('in a bigger room: %s', (roles, dark) => {
    const all = players(roles);
    expect(didWin(all[0], all)).toBe(dark);
  });

  it('not a traitor who still owes the totem', () => {
    const all = players('K T+ S- S- S-');
    expect(all.map((p) => didWin(p, all))).toEqual([true, false, false, false, false]);
  });
});

describe('a match ends', () => {
  it('when the last survivor is gone, and the killer has won', () => {
    const game = started(3);
    game.world.players.slice(1).forEach(bleed);
    run(game, 0.5);
    expect(game.world.phase).toBe('over');
    expect(winners(game)).toEqual(['P0']);
    const time = game.world.players.map((p) => p.status).join();
    run(game, 1);
    expect(game.world.players.map((p) => p.status).join()).toBe(time);
  });

  it('when only a traitor is left standing', () => {
    const game = started(5);
    game.world.players[4].role = 'traitor';
    game.world.players.slice(1, 4).forEach(bleed);
    run(game, 0.5);
    expect(game.world.phase).toBe('over');
    // The totem got nothing for its trouble, so neither does he.
    expect(winners(game)).toEqual(['P0']);
  });

  it('when the boat leaves: whoever is on it got away, whoever is not has lost', () => {
    const game = ready(started(4));
    const [killer, a, b, c] = game.world.players;
    board(a);
    board(b);
    moveTo(c, 0, 0);
    // Standing on it does not make the killer a passenger.
    board(killer);
    killer.stun = 99;
    run(game, 1);
    expect(game.world.phase).toBe('over');
    expect(game.world.players.map((p) => p.status)).toEqual(['up', 'escaped', 'escaped', 'up']);
    expect(winners(game)).toEqual(['P1', 'P2']);
  });

  it('when the boat has waited long enough, even if nobody touches a key', () => {
    const game = ready(started(3), 1);
    let seconds = 0;
    for (; game.world.phase === 'play' && seconds < sailTime(3) + 120; seconds++) run(game, 1);
    expect(game.world.phase).toBe('over');
    expect(seconds).toBeGreaterThan(30);
    expect(winners(game)).toEqual(['P0']);
  });
});

describe('when somebody leaves in the middle of', () => {
  const seats: Seat[] = Array.from({ length: 5 }, (_, i) => ({ name: `P${i}`, bot: false, look: i, wants: i === 1 ? 'killer' : i === 2 ? 'traitor' : 'survivor' }));
  const all: HostSession[] = [];
  afterAll(() => all.forEach((h) => h.end()));
  /** Seat 0 hosts. */
  function match() {
    const host = new HostSession(seats, new Map([1, 2, 3, 4].map((n) => [`p${n}`, n])), 0, 6, () => undefined, 1);
    all.push(host);
    setMovable(propSolids(host.game.world.props));
    Object.assign(host.game.world, { phase: 'play', killerWait: 0 });
    return host;
  }
  const play = (host: HostSession, seconds: number, each: () => void = () => undefined) => {
    const events: GameEvent[] = [];
    for (let t = 0; t < seconds / TICK && host.game.world.phase !== 'over'; t++) {
      host.tick({ ...idleInput(), here: true });
      each();
      events.push(...host.takeEvents());
    }
    return events;
  };
  /** Whoever holds something is held to have it, and nobody is held by nobody. */
  const sound = ({ world }: Game) => {
    for (const p of world.players) {
      expect(Number.isFinite(p.x + p.y + p.z), p.name).toBe(true);
      if (p.carry >= 0) expect(world.items[p.carry].holder).toBe(p.id);
      if (p.heldBy >= 0) expect(world.players[p.heldBy].grip).toBe(PERSON + p.id);
      if (p.grip >= PERSON) expect(world.players[p.grip - PERSON].heldBy, `held by ${p.name}`).toBe(p.id);
    }
    for (const i of world.items) if (i.holder >= 0) expect(world.players[i.holder].carry, i.kind).toBe(i.id);
  };
  const cases: Record<string, (g: Game, p: Player) => void> = {
    'carrying a part': (g, p) => { const part = g.parts[0]; Object.assign(part, { holder: p.id, stuck: 0 }); g.physics.takeItem(part.id); p.carry = part.id; },
    'hiding': (_g, p) => { const s = HIDING_SPOTS[3]; Object.assign(p, { hiding: 3, x: s.x, y: s.y, z: s.z }); },
    'lying on the ground': (_g, p) => void Object.assign(p, { status: 'down', hp: 0, bleed: 5 }),
    'being carried': (g, p) => { const f = g.world.players[4]; Object.assign(p, { status: 'down', hp: 0, bleed: 30, heldBy: 4, x: f.x, z: f.z }); f.grip = PERSON + p.id; },
    'carrying a friend': (g, p) => { const f = g.world.players[4]; Object.assign(f, { status: 'down', hp: 0, bleed: 30, heldBy: p.id, x: p.x, z: p.z }); p.grip = PERSON + 4; },
    'a tumble': (_g, p) => void Object.assign(p, { limp: 0.8 }),
  };

  it.each(Object.keys(cases))('%s, a bot takes over and nothing is left hanging', (name) => {
    const host = match();
    const { game } = host;
    const p = game.world.players[3];
    cases[name](game, p);
    host.drop('p3');
    // The bot gets to work at once.
    play(host, 6, () => sound(game));
    expect(p.bot).toBe(true);
    // And the match still ends.
    game.world.players.forEach((q) => q.role === 'survivor' && q.status !== 'ghost' && bleed(q));
    play(host, 3);
    expect(game.world.phase).toBe('over');
    expect(didWin(game.world.players[1], game.world.players)).toBe(true);
  });

  it('the opening or the sailing, also as killer or traitor, everyone keeps what they won', () => {
    const early = match();
    Object.assign(early.game.world, { phase: 'reveal', time: 5.5, killerWait: 1 });
    ['p1', 'p2', 'p3', 'p4'].forEach((peer) => early.drop(peer));
    play(early, 2);
    expect(early.game.world.phase).toBe('play');
    expect(early.game.world.players.map((p) => p.bot)).toEqual([false, true, true, true, true]);

    const late = match();
    ready(late.game, 1);
    const { players } = late.game.world;
    players.forEach((p) => p.role === 'survivor' && board(p));
    players[1].stun = 99;
    play(late, 0.3);
    ['p1', 'p2', 'p3', 'p4'].forEach((peer) => late.drop(peer));
    play(late, 5);
    expect(late.game.world.phase).toBe('over');
    expect(players.map((p) => p.role)).toEqual(['survivor', 'killer', 'traitor', 'survivor', 'survivor']);
    expect(players.map((p) => didWin(p, players))).toEqual([true, false, false, true, true]);
  });
});
