/** What the host of a room may change for its matches: who hears of it, what it does, and that nothing changes when nobody touches it. */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { NIGHTS, card, nightOf } from '../src/deck';
import { isIsland } from '../src/net/wire';
import { CHAOS, cleanRules, islandFor, keepRules, keptRules, nightsToChoose, seatsFor, type Rules } from '../src/rules';
import { MAX_PLAYERS } from '../src/sim/game';
import { lockOf, sizeFor } from '../src/sim/island';
import { physicsReady } from '../src/sim/physics';
import house from '../src/house.ts?raw';
import main from '../src/main.ts?raw';
import words from '../src/nightwords.ts?raw';
import { Browser, FakeNet, run } from './fakenet';
import { sameLuck } from './play';

beforeAll(() => physicsReady);
beforeEach(() => void (sameLuck(), vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout', 'Date'] })));
afterEach(() => void vi.useRealTimers());

let rooms = 0;
function room(guests: number) {
  const net = new FakeNet();
  const code = `RULE${String.fromCharCode(65 + rooms++)}`;
  const all = ['Host', ...Array.from({ length: guests }, (_, i) => `G${i + 1}`)].map((name, i) => new Browser(net, code, !i, name));
  run(all, 1);
  all[0].lobby.prepare(5);
  return { net, code, all, host: all[0] };
}
function played(all: Browser[], rules: Rules) {
  const [host] = all;
  host.lobby.choose(rules);
  run(all, 0.5);
  const told = all.slice(1).map((b) => b.lobby.rules);
  const [map, size] = host.lobby.ahead(5);
  host.lobby.start(5);
  run(all, 0.5);
  const { world } = host.host;
  // What was built ahead is what is played on.
  expect([world.map, world.size]).toEqual([map, size]);
  expect(isIsland(world.map, world.size)).toBe(true);
  return { world, told };
}

describe('whatever comes from a browser\'s memory or from another page', () => {
  it.each([null, undefined, 7, 'x', [], [3], { bots: '3' }, { bots: -1 }, { bots: 8 }, { bots: 1.5 }, { bots: NaN }, { bots: 1e9 }, { gentle: 1 }, { gentle: 'true' }, { night: 'toString' }, { night: '__proto__' }, { night: 'parrots' }, { night: ['boar'] }, { island: 'huge' }, { island: {} }, { killer: 0, wish: 'k', html: '<b>' }])('%j is no rule', (bad) => {
    expect(cleanRules(bad)).toEqual({});
  });
  it('keeps the good ones beside a bad one, and nothing else', () => {
    expect(cleanRules({ bots: 0, gentle: true, night: 'boar', island: 'large', picked: 2 })).toEqual({ bots: 0, gentle: true, night: 'boar', island: 'large' });
    expect(cleanRules({ bots: 99, night: 'crate' })).toEqual({ night: 'crate' });
  });
  it('and what is kept is read the same way', () => {
    const memory = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => memory.get(k) ?? null, setItem: (k: string, v: string) => void memory.set(k, v), removeItem: (k: string) => void memory.delete(k) });
    keepRules({ bots: 2, island: 'small' });
    expect(keptRules()).toEqual({ bots: 2, island: 'small' });
    for (const bad of ['{', 'null', '[]', '{"bots":400,"island":"<img>"}']) {
      localStorage.setItem('house', bad);
      expect(keptRules()).toEqual({});
    }
    keepRules({});
    expect(localStorage.getItem('house')).toBeNull();
    vi.unstubAllGlobals();
  });
});

const board = words + house;
it('explains every sign of the board in at most eight words, and every night there is to choose', () => {
  // [picture, 'Name', 'What it does.'] in one place, tell: in the other.
  const said = [...board.matchAll(/'((?:[A-Z][^'|]*[.] ?))'/g)].map((m) => m[1]);
  expect(said.length).toBeGreaterThan(14);
  for (const line of said) expect(line.trim().split(/\s+/).length, line).toBeLessThanOrEqual(8);
  const nights = board.slice(board.indexOf('const NIGHT:'), board.indexOf('};'));
  for (const night of nightsToChoose()) expect(nights).toMatch(new RegExp(`^  ${(night as string) === CHAOS ? '\\[CHAOS\\]' : night}: \\[`, 'm'));
});

it('untouched, a room has as many players as ever, on an island a tenth to a sixth smaller that still grows with them', () => {
  for (let people = 1; people <= 8; people++) {
    const seats = seatsFor({}, people, 5);
    expect(seats).toBe(Math.max(5, people));
    const [small, usual, large] = (['small', undefined, 'large'] as const).map((island) => islandFor({ island }, seats));
    expect(usual / sizeFor(seats)).toBeGreaterThan(0.84);
    expect(usual / sizeFor(seats)).toBeLessThan(0.9);
    expect(small).toBeLessThan(usual);
    expect(usual).toBeLessThan(large);
    if (seats > 5) expect(usual).toBeGreaterThan(islandFor({}, seats - 1));
  }
});
it('alone, the match is played on the island that was built for it', () => {
  expect(main).not.toMatch(/sizeFor\(/);
  expect(main.match(/islandFor\(\{\}, crowd\(\)\)/g)).toHaveLength(2);
});
it('every choice gives two to eight players and an island guests accept', () => {
  for (let people = 1; people <= 8; people++) for (const bots of [undefined, 0, 1, 4, 7]) for (const island of [undefined, 'small', 'large'] as const) {
    const seats = seatsFor({ bots }, people, 5);
    expect(seats).toBeGreaterThanOrEqual(Math.max(2, people));
    expect(seats).toBeLessThanOrEqual(MAX_PLAYERS);
    expect(isIsland(5, islandFor({ island }, seats))).toBe(true);
  }
});

describe('in a room', () => {
  it('two people alone: one hunts, one flees, and nobody can be a traitor', () => {
    const { all } = room(1);
    const { world, told } = played(all, { bots: 0 });
    expect(told).toEqual([{ bots: 0 }]);
    expect(world.players.map((p) => p.bot)).toEqual([false, false]);
    expect(world.players.map((p) => p.role).sort()).toEqual(['killer', 'survivor']);
  });
  it('one person alone keeps one computer player', () => {
    const { all } = room(0);
    expect(played(all, { bots: 0 }).world.players.map((p) => p.bot)).toEqual([false, true]);
  });
  it('as many computer players as asked for, and fewer when friends fill the places', () => {
    const { net, code, all, host } = room(1);
    expect(played(all, { bots: 6 }).world.players.length).toBe(8);
    host.lobby.finish();
    all.push(new Browser(net, code, false, 'G2'));
    run(all, 1);
    expect(played(all, { bots: 6 }).world.players.filter((p) => p.bot).length).toBe(5);
  });
  it.each(nightsToChoose().filter((n) => (n as string) !== CHAOS))('the night asked for comes, also with somebody new: %s', (night) => {
    const { all, host } = room(1);
    for (let i = 0; i < 2; i++) {
      expect(nightOf(played(all, { night }).world)).toBe(night);
      host.lobby.finish();
      run(all, 0.5);
    }
  });
  it('back on surprise, the island fits the night of the deck again', () => {
    const { all, host } = room(1);
    for (const night of ['slides', undefined, 'drums', 'plain', undefined] as const) {
      const { world } = played(all, { night });
      if (night) expect(nightOf(world)).toBe(night);
      if (lockOf(world.map)) expect(nightOf(world)).toBe(NIGHTS.find((n) => card(n).house === lockOf(world.map)));
      host.lobby.finish();
      run(all, 0.5);
    }
  });
  it('gentle computer players, only when asked for', () => {
    const { all, host } = room(1);
    const ease = () => (host.host as unknown as { bots: { ease: number } }).bots.ease;
    played(all, {});
    expect(ease()).toBe(0);
    host.lobby.finish();
    played(all, { gentle: true });
    expect(ease()).toBeGreaterThan(0.5);
  });
  it('guests hear of the rules and never of a pick, and hear nothing new when nothing is changed', () => {
    const { net, all, host } = room(2);
    net.keep = true;
    const from = net.log.length;
    const heard = () => JSON.stringify(net.log.slice(from));
    host.lobby.choose({});
    run(all, 0.3);
    expect(net.log.length).toBeGreaterThan(from);
    expect(heard()).not.toContain('rules');
    host.lobby.choose({ night: 'boar', bots: 3 });
    host.lobby.pick(1);
    run(all, 0.3);
    expect(all[2].lobby.rules).toEqual({ night: 'boar', bots: 3 });
    expect(heard()).not.toMatch(/wish|picked|wants/);
    // Back to normal is heard as well.
    host.lobby.choose({});
    run(all, 0.3);
    expect(all[2].lobby.rules).toEqual({});
  });
  it('a guest has no word in it, and a strange host cannot make them choke', () => {
    const { net, all, host } = room(1);
    const [, guest] = all;
    guest.lobby.choose({ bots: 0 });
    run(all, 0.3);
    expect(host.lobby.rules).toEqual({});
    // The guest has good ones, and then this arrives.
    host.lobby.choose({ bots: 2 });
    run(all, 0.3);
    expect(guest.lobby.rules).toEqual({ bots: 2 });
    net.keep = true;
    host.lobby.choose({ bots: 3 });
    run(all, 0.3);
    const good = net.log.find((m) => (m.message as { rules?: unknown }).rules)!;
    const [wires] = (net as unknown as { rooms: Map<string, Map<string, { told(from: string, message: unknown): void }>> }).rooms.values();
    const send = (rules: unknown) => wires.get(good.to)!.told(good.from, { ...(good.message as object), rules });
    send({ bots: 4 });
    expect(guest.lobby.rules).toEqual({ bots: 4 });
    send({ bots: 1e9, night: '<b>', island: { x: 1 }, extra: 'y'.repeat(99) });
    expect(guest.lobby.rules).toEqual({});
  });
});
