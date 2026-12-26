/** Which killer a match gets: the Junkman as often as the others, on every night, but not while somebody plays for the first time. */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Bots } from '../src/sim/bots';
import { Game, TICK, type KillerLook, type Seat } from '../src/sim/game';
import { posing } from '../src/sim/gimmick';
import { physicsReady } from '../src/sim/physics';
import type { NightName } from '../src/sim/twists';
import { Browser, FakeNet, run as pass } from './fakenet';
import { people, sameLuck } from './play';

beforeAll(() => physicsReady);

const deal = (seats: Seat[], seed: number, twist?: NightName) => new Game(seats, seed, 7, undefined, undefined, twist, true).world.killerLook;
function count(seats: Seat[], n: number, twist?: NightName) {
  const had: Record<KillerLook, number> = { fisherman: 0, clown: 0, hermit: 0, junkman: 0 };
  for (let seed = 1; seed <= n; seed++) had[deal(seats, seed, twist)]++;
  return had;
}

describe('the killer of a match', () => {
  it('is each of the four equally often', () => {
    for (const n of Object.values(count(people(5), 400))) expect(Math.abs(n - 100)).toBeLessThan(30);
  });
  it('can be the Junkman on every kind of night', () => {
    for (const twist of ['beast', 'drop', 'balloon', 'chaos'] as const) expect(count(people(5), 40, twist).junkman, twist).toBeGreaterThan(0);
  });
  it('is one of the other three when somebody plays for the first time', () => {
    const { junkman, ...others } = count(people(5).map((s, i) => (i === 3 ? { ...s, fresh: 1 } : s)), 90);
    expect(junkman).toBe(0);
    for (const n of Object.values(others)) expect(n).toBeGreaterThan(15);
  });
});

describe('in a room', () => {
  beforeEach(() => void (sameLuck(), vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout', 'Date'] })));
  afterEach(() => void vi.useRealTimers());
  it('a guest who is new keeps him away, and only for that one match', () => {
    const net = new FakeNet();
    const all = [new Browser(net, 'ABCDE', true, 'Host'), new Browser(net, 'ABCDE', false, 'New')];
    pass(all, 1);
    const [host] = all;
    const [guest] = (host.lobby as unknown as { guests: Map<string, { member: { fresh?: number } }> }).guests.values();
    const play = (fresh?: number) => {
      if (fresh) guest.member.fresh = fresh;
      host.lobby.start(5);
      return host.host.game.world.killerLook;
    };
    expect(Array.from({ length: 6 }, () => play(1))).not.toContain('junkman');
    expect(guest.member.fresh).toBe(0);
    expect(Array.from({ length: 16 }, () => play())).toContain('junkman');
  });
});

it('the Junkman plays the crazy night to its end, against computers and as one', () => {
  const game = new Game(people(5).map((s) => ({ ...s, bot: true })), 4, 12, undefined, undefined, 'chaos');
  game.world.killerLook = 'junkman';
  const bots = new Bots(game, 4);
  const { world } = game;
  let lay = 0;
  while (world.phase !== 'over' && world.time < 1800) {
    for (const p of world.players) game.drive(p, bots.think(p));
    game.step();
    for (const e of game.events.splice(0)) if (e.type === 'ping') bots.hear(e);
    if (world.players.some(posing)) lay += TICK;
  }
  game.physics.free();
  expect(world.phase).toBe('over');
  expect(world.twist?.name).toBe('chaos');
  expect(lay).toBeGreaterThan(1);
});
