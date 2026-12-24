/** The host says who hunts, for one match, and nobody else hears of it. */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { after } from '../src/pick';
import { COMPUTER } from '../src/net/lobby';
import { physicsReady } from '../src/sim/physics';
import { Browser, FakeNet, run } from './fakenet';
import { sameLuck } from './play';

// The page remembers its last riddles from one evening to the next. Here every island is only a number.
vi.mock('../src/nights', async (real) => ({ ...(await real<object>()), nextIsland: () => crypto.getRandomValues(new Uint32Array(1))[0] }));
beforeAll(() => physicsReady);
beforeEach(() => void (sameLuck(), vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout', 'Date'] })));
afterEach(() => void vi.useRealTimers());

const wait = setTimeout;
let rooms = 0;
/** Each has a room of its own: whose turn it was is remembered by its code. */
function room(guests: number) {
  const net = new FakeNet();
  const code = `PICK${String.fromCharCode(65 + rooms++)}`;
  const all = ['Host', ...Array.from({ length: guests }, (_, i) => `G${i + 1}`)].map((name, i) => new Browser(net, code, !i, name));
  run(all, 1);
  return { net, code, all, host: all[0] };
}
function hunter(host: Browser, all: Browser[]) {
  host.lobby.start(5);
  run(all, 0.2);
  return host.host.game.killer!;
}

describe('whoever the host picks', () => {
  it.each([1, 3, 8])('hunts, in a room of %i', (people) => {
    const { all, host } = room(people - 1);
    for (let who = 0; who < people; who++) {
      host.lobby.pick(who);
      expect(host.lobby.picked).toBe(who);
      expect(hunter(host, all).name).toBe(all[who].name);
      expect(host.host.world.players.filter((p) => p.role !== 'survivor').length).toBe(1);
    }
  });

  it('may be a computer player, as long as one comes along', () => {
    const { net, code, all, host } = room(3);
    for (let i = 0; i < 3; i++) {
      host.lobby.pick(COMPUTER);
      expect(hunter(host, all).bot).toBe(true);
      host.lobby.finish();
    }
    host.lobby.prepare(5, false);
    host.lobby.pick(COMPUTER);
    const fifth = new Browser(net, code, false, 'Fifth');
    run([...all, fifth], 1);
    expect(host.lobby.picked).toBeUndefined();
    expect(hunter(host, [...all, fifth]).bot).toBe(false);
  });

  it('is asked for once: after that it goes by turns, and this was one', () => {
    const { all, host } = room(2);
    host.lobby.pick(1);
    expect(hunter(host, all).name).toBe('G1');
    expect(host.lobby.picked).toBeUndefined();
    expect([hunter(host, all).name, hunter(host, all).name].sort()).toEqual(['G2', 'Host']);
  });

  it('takes it along when they go, and does not bring it back', () => {
    const { net, code, all, host } = room(2);
    host.lobby.pick(1);
    all[1].lobby.close();
    run([host, all[2]], 1);
    expect(host.lobby.picked).toBeUndefined();
    const back = new Browser(net, code, false, 'G1');
    run([host, all[2], back], 1);
    expect(host.lobby.who.map((w) => w.name)).toContain('G1');
    expect(host.lobby.picked).toBeUndefined();
  });

  it('stays the same person when somebody before them goes', () => {
    const { all, host } = room(3);
    host.lobby.pick(3);
    all[1].lobby.close();
    const rest = [host, all[2], all[3]];
    run(rest, 1);
    expect(host.lobby.picked).toBe(2);
    expect(hunter(host, rest).name).toBe('G3');
  });
});

it('without a pick, or with one taken back, everything is dealt as before', () => {
  const evening = (touch: boolean) => {
    sameLuck();
    const { all, host } = room(2);
    const nights = Array.from({ length: 5 }, () => {
      if (touch) { host.lobby.pick(1); host.lobby.pick(COMPUTER); host.lobby.pick(); }
      const { id } = hunter(host, all);
      const { map, killerLook, items } = host.host.world;
      return [id, map, killerLook, items.map((i) => [i.kind, i.x, i.z])];
    });
    // This room must not draw numbers while the next one plays.
    all.forEach((b) => b.lobby.close());
    vi.clearAllTimers();
    return nights;
  };
  expect(evening(true)).toEqual(evening(false));
});

it('guests hear nothing: not at that moment, not at the start, not in what is sealed for the next host', () => {
  /** Every sure message of one start, by its kinds of words. */
  const shape = (v: unknown): unknown => (Array.isArray(v) ? v.slice(0, 1).map(shape) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, shape(x)])) : typeof v);
  const told = (who?: number) => {
    sameLuck();
    const { net, all, host } = room(3);
    run(all, 2);
    net.keep = true;
    host.lobby.pick(who);
    run(all, 3);
    expect(net.log).toEqual([]);
    hunter(host, all);
    const pack = host.lobby.pack()!;
    expect(pack).not.toMatch(/wish|wants|picked/);
    const words = net.log.filter((m) => m.from === 'Host' && m.sure).map((m) => m.message);
    expect(JSON.stringify(words)).not.toMatch(/wish|wants|picked/);
    expect(words.length).toBeGreaterThan(3);
    return words.filter((m) => ['start', 'lobby'].includes((m as { t: string }).t)).map(shape);
  };
  const plain = told();
  for (const who of [0, 2, COMPUTER]) expect(told(who)).toEqual(plain);
});

it('only the host has a word in it, and whoever takes over begins with the dice', async () => {
  const { all, host } = room(3);
  all[1].lobby.pick(1);
  expect(all[1].lobby.picked).toBeUndefined();
  hunter(host, all);
  /** Sealing takes real time, whatever the pretend clock says. */
  const flow = async (tabs: Browser[], seconds: number) => {
    for (let t = 0; t < seconds; t += 0.25) { run(tabs, 0.25); await new Promise<void>((done) => void wait(done, 4)); }
  };
  await flow(all, 4);
  host.lobby.pick(2);
  expect(host.lobby.picked).toBe(2);
  const given = host.lobby.handOver();
  const rest = all.slice(1);
  await flow(rest, 4);
  expect(await given).toBe(true);
  const [next, ...more] = rest.filter((b) => b.lobby.hosting);
  expect([!!next, more.length]).toEqual([true, 0]);
  expect(next.lobby.picked).toBeUndefined();
});

it('the button goes through everybody, then a computer player, then back to the dice', () => {
  const round = (people: number, bots: boolean) => {
    const seen: (number | undefined)[] = [];
    let now = after(undefined, people, bots);
    for (; now !== undefined && seen.length < 20; now = after(now, people, bots)) seen.push(now);
    return seen;
  };
  expect(round(1, true)).toEqual([0, COMPUTER]);
  expect(round(3, true)).toEqual([0, 1, 2, COMPUTER]);
  expect(round(8, false)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
});

it('its marks are nobody else\'s: a name used twice painted the names pale and moved a sign in the match', () => {
  const sheets = import.meta.glob('../src/**/*.css', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
  expect(Object.keys(sheets).length).toBeGreaterThan(5);
  for (const [file, css] of Object.entries(sheets)) if (!file.endsWith('/screens.css')) expect(css, file).not.toMatch(/\.(culprit|choosing)\b/);
});
