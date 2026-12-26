/** Two versions of the game in one room, as right after a release. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { APP, type LinkEvents } from '../src/net/link';
import { Lobby, type LobbyEvents } from '../src/net/lobby';
import { busy, goTo, lost, otherPage, roomPage } from '../src/net/newpage';
import { FakeNet } from './fakenet';
import { sameLuck } from './play';

const CODE = 'ABCDE';
const nobody: LinkEvents = { joined() {}, host() {}, left() {}, told() {}, tossed() {}, failed() {} };

describe('a friend with another version', () => {
  beforeEach(() => void (sameLuck(), vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout', 'Date'] })));
  afterEach(() => void vi.useRealTimers());
  const pass = (s: number) => vi.advanceTimersByTime(s * 1000);
  const friend = (net: FakeNet, other = true) => {
    const seen = { reason: '', names: [] as string[], other: [] as unknown[] };
    const on: LobbyEvents = {
      members: (list) => void (seen.names = list.map((m) => m.name)), start() {}, closed: (why) => void (seen.reason = why),
      ...(other && { other: (playing: boolean, again: boolean) => void seen.other.push([playing, again]) }),
    };
    return { seen, lobby: new Lobby(CODE, false, { name: 'Fred', look: 1 }, on, net.join('Fred'), 'key-Fred') };
  };
  /** A host of another version: it only ever says so. */
  const elder = (net: FakeNet, playing?: boolean) => {
    const link = net.join('Old')(CODE, true, { ...nobody, told: (who, m: any) => void (m.t === 'hello' && link.tell(who, { t: 'old', ...(playing !== undefined && { playing }) })) });
    return link;
  };

  it('can be met at all: a new number here would leave every open page alone in a room of its own, without a word', () => {
    expect(APP).toBe('hungry-totem.aflekkas.com/15');
  });
  it('stays in the room, and is in as soon as the host has the new page', () => {
    const net = new FakeNet();
    const old = elder(net);
    const { seen, lobby } = friend(net);
    pass(3);
    expect(seen.other).toEqual([[false, false]]);
    // Longer than anybody looks for a room that is not there.
    pass(60);
    expect(seen.reason).toBe('');
    expect(seen.other.at(-1)).toEqual([false, true]);
    old.close();
    pass(4);
    const host = new Lobby(CODE, true, { name: 'Hanna', look: 0 }, { members() {}, start() {}, closed() {} }, net.join('New'), 'key-Hanna');
    pass(12);
    expect(seen.names).toEqual(['Hanna', 'Fred']);
    pass(40);
    expect(seen.reason).toBe('');
    lobby.close();
    host.close();
  });
  it('hears that a match is on', () => {
    const net = new FakeNet();
    const old = elder(net, true);
    const { seen, lobby } = friend(net);
    pass(20);
    expect(seen.other.every((o) => (o as boolean[])[0])).toBe(true);
    lobby.close();
    old.close();
  });
  it('is not left waiting for a host who never comes back', () => {
    const net = new FakeNet();
    const old = elder(net);
    const { seen } = friend(net);
    pass(5);
    old.close();
    pass(120);
    expect(seen.reason).toBe('');
    pass(65);
    expect(seen.reason).toMatch(/host left/);
  });
  it('when the host presses Leave, a waiting friend gets the room and the others find them', async () => {
    const net = new FakeNet();
    const host = new Lobby(CODE, true, { name: 'Host', look: 0 }, { members() {}, start() {}, closed() {} }, net.join('Host'), 'key-Host');
    const { lobby } = friend(net);
    pass(1);
    const left = host.handOver();
    pass(1);
    expect(await left).toBe(true);
    expect(lobby.hosting).toBe(true);
    expect(lobby.who.map((m) => m.name)).toEqual(['Fred']);
    const next = new Lobby(CODE, false, { name: 'Next', look: 1 }, { members() {}, start() {}, closed() {} }, net.join('Next'), 'key-Next');
    pass(1);
    expect(next.who.map((m) => m.name)).toEqual(['Fred', 'Next']);
  });
  it('only listening from the menu, stops', () => {
    const net = new FakeNet();
    const old = elder(net);
    const { seen } = friend(net, false);
    pass(3);
    expect(seen.reason).toMatch(/different versions/);
    old.close();
  });
  it('makes the host look for a new page too, and takes no place', async () => {
    const net = new FakeNet();
    const other = vi.fn();
    let names: string[] = [];
    const host = new Lobby(CODE, true, { name: 'Hanna', look: 0 }, { members: (l) => void (names = l.map((m) => m.name)), start() {}, closed() {}, other }, net.join('Hanna'), 'key-Hanna');
    await Promise.resolve();
    const said: unknown[] = [];
    const link = net.join('Fred')(CODE, false, { ...nobody, told: (_, m) => void said.push(m) });
    pass(0.2);
    link.tell('Hanna', { t: 'hello', build: 'last week', key: 'k', member: { name: 'Fred', look: 1 } });
    pass(1);
    expect(other).toHaveBeenCalledTimes(1);
    expect(said).toEqual([{ t: 'old', playing: false }]);
    expect(names).toEqual(['Hanna']);
    host.close();
  });
});

describe('the new page', () => {
  let page = '', there = true, reloads = 0;
  beforeEach(() => {
    [page, there, reloads] = ['<script src="/assets/index-Bb_2-x.js">', true, 0];
    const kept = new Map<string, string>();
    vi.stubGlobal('sessionStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) });
    vi.stubGlobal('location', { reload: () => void reloads++ });
    vi.stubGlobal('fetch', async (what: string) => (what === '/' ? { text: async () => page } : { ok: there }));
  });
  afterEach(() => void vi.unstubAllGlobals());
  it('is found, and only when it is another one', async () => {
    expect(await otherPage('index-Aa1.js')).toBe('index-Bb_2-x.js');
    expect(await otherPage('index-Bb_2-x.js')).toBeUndefined();
  });
  it('waits for its script', async () => {
    there = false;
    expect(await otherPage('index-Aa1.js')).toBeUndefined();
  });
  it('returns only to the saved build this tab played in that room, once', async () => {
    const build = 'index-before.js';
    sessionStorage.setItem('match page', JSON.stringify([CODE, build]));
    const put = vi.fn();
    const cache = { put, match: async (path: string) => path === '/' ? new Response(`<script src="/assets/${build}"></script>`) : path === '/assets/' + build };
    vi.stubGlobal('caches', { keys: async () => ['hungry-totem-1'], open: async () => cache });
    vi.stubGlobal('navigator', { serviceWorker: { controller: {} } });
    vi.stubGlobal('location', { href: 'https://example.test/#ABCDE' });
    expect(await roomPage('OTHER', build)).toBeUndefined();
    expect(await roomPage(CODE, 'index-fake.js')).toBeUndefined();
    expect(await roomPage(CODE, build)).toMatch(/^https:\/\/example.test\/\?resume=[\w-]+#ABCDE$/);
    expect(await roomPage(CODE, build)).toBeUndefined();
    expect(put).toHaveBeenCalledTimes(1);
  });
  it('is fetched once, never round and round', async () => {
    goTo((await otherPage('index-Aa1.js'))!);
    expect(reloads).toBe(1);
    expect(await otherPage('index-Aa1.js')).toBeUndefined();
  });
  it('is fetched when a file of mine is gone, but never out of a match', async () => {
    busy.now = () => true;
    await lost();
    expect(reloads).toBe(0);
    busy.now = () => false;
    await Promise.all([lost(), lost()]);
    expect(reloads).toBe(1);
    // Now I am on that page. A file that is only late gives no reason to go anywhere.
    await lost();
    expect(reloads).toBe(1);
  });
  it('is not found without a line, and that is all', async () => {
    vi.stubGlobal('fetch', async () => { throw new Error('offline'); });
    expect(await otherPage('index-Aa1.js')).toBeUndefined();
  });
});

describe('the maker waiting for the new host', () => {
  beforeEach(() => {
    sameLuck();
    vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout', 'Date'] });
    vi.stubGlobal('sessionStorage', { getItem: (name: string) => name === 'room' ? JSON.stringify({ code: CODE }) : null });
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
  const wait = (ms: number) => vi.advanceTimersByTime(ms);
  const open = (net: FakeNet, name: string) => new Lobby(CODE, false, { name, look: 1 }, {
    members() {}, start() {}, closed() {}, other() {},
  }, net.join(name), 'key-' + name);
  it('reopens the code after the other version disappears, including on a fresh search', () => {
    const net = new FakeNet();
    const old = net.join('Old')(CODE, true, { ...nobody, told: (who) => old.tell(who, { t: 'old', playing: true }) });
    const maker = open(net, 'Maker');
    wait(20000);
    expect(maker.hosting).toBe(false);
    old.close();
    wait(17000);
    expect(maker.hosting).toBe(true);
    maker.close();
    const fresh = open(net, 'Fresh');
    wait(17000);
    expect(fresh.hosting).toBe(true);
  });
  it('finds a host who reloads, or reopens the same room if nobody returns', () => {
    const net = new FakeNet();
    const old = net.join('Old')(CODE, true, { ...nobody, told: (who, m: any) => {
      if (m.t === 'hello') old.tell(who, { t: 'old', playing: true });
    } });
    const maker = open(net, 'Maker');
    wait(1000);
    old.close();
    wait(9000);
    expect(maker.hosting).toBe(false);
    const back = new Lobby(CODE, true, { name: 'Back', look: 1 }, { members() {}, start() {}, closed() {} }, net.join('Back'), 'key-Back');
    wait(20000);
    expect(maker.hosting).toBe(false);
    expect(maker.who).toHaveLength(2);
    back.close('', true);
    wait(20000);
    expect(maker.hosting).toBe(true);
    expect(maker.who.map((m) => m.name)).toEqual(['Maker']);
    const next = open(net, 'Next');
    wait(500);
    expect(next.who.map((m) => m.name)).toEqual(['Maker', 'Next']);
  });
});
