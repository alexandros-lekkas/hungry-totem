/** Bad messages, on purpose: from a guest to the host and from a host to a guest. Nothing crashes, stops or grows, and nobody is worse off than the one who sent them. */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { squeeze, unsqueeze } from '../src/net/heir';
import { Lobby, fillWithBots } from '../src/net/lobby';
import type { LinkEvents } from '../src/net/link';
import { GuestSession, HostSession } from '../src/net/session';
import { Loud, Reader, cleanInfo, fits, isIsland, packFrame, packInfo, packInput, readKeys, readSnap, writeKeys, writeSnap, type Frame, type Info } from '../src/net/wire';
import { Game, TICK, idleInput } from '../src/sim/game';
import { clearLine, makeRng, sizeFor } from '../src/sim/island';
import { physicsReady } from '../src/sim/physics';
import { loadGame, saveGame } from '../src/sim/save';
import { beats, type Show } from '../src/sim/show';
import { people, sameLuck, started } from './play';

beforeAll(() => physicsReady);
beforeEach(() => { vi.useFakeTimers(); sameLuck(); });
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

const uint = (v: number): number[] => (v > 127 ? [(v % 128) + 128, ...uint(Math.floor(v / 128))] : [v]);
/** A number of so many empty bytes that the scale runs out: it used to be read as NaN. */
const NAN = [...Array<number>(200).fill(128), 1];
const finite = (host: HostSession) => {
  for (const p of host.game.world.players) for (const key of ['x', 'y', 'z', 'vx', 'vy', 'vz', 'yaw', 'aim', 'tilt'] as const) expect(Number.isFinite(p[key]), `${p.name} ${key}`).toBe(true);
};

/** A match with one guest in seat 1, past its opening. */
function match(seed = 1): HostSession {
  const host = new HostSession(people(4), new Map([['bad', 1]]), 0, seed, () => undefined, 7);
  Object.assign(host.game.world, { phase: 'play', killerWait: 0 });
  return host;
}
const tick = (host: HostSession) => { vi.advanceTimersByTime(TICK * 1000); host.tick(idleInput()); };

describe('a hostile guest', () => {
  it('cannot send a number that is none', () => {
    expect(() => new Reader(Uint8Array.from(NAN)).uint()).toThrow();
    for (const v of [0, 1, 127, 128, 2 ** 31, 2 ** 34]) expect(new Reader(Uint8Array.from(uint(v))).uint()).toBe(v);
    const host = match();
    for (const bit of [1, 2, 3, 4, 5]) {
      const bad = Uint8Array.from([2, ...uint(host.match), 0, 0, 1, 5, 1 << bit, ...NAN]);
      expect(readKeys(bad)).toBeUndefined();
      host.receive('bad', bad);
      for (let i = 0; i < 10; i++) tick(host);
    }
    for (const bad of [[2, ...NAN], [2, ...uint(host.match), ...NAN, 0, 0], [2, ...uint(host.match), 0, 0, ...NAN], [2, ...uint(host.match), 0, 0, 1, ...NAN, 0]]) expect(readKeys(Uint8Array.from(bad))).toBeUndefined();
    finite(host);
    host.end();
  });

  it('does no harm with any bytes at all', () => {
    const host = match(3);
    const rng = makeRng(11);
    const byte = () => (rng() < 0.3 ? 128 : Math.floor(rng() * 256));
    let read = 0;
    for (let i = 0; i < 300; i++) {
      const good = writeKeys({ match: host.match, got: Math.floor(rng() * 50), heard: 0, inputs: Array.from({ length: 6 }, (_, n) => packInput(i * 6 + n + 1, { ...idleInput(rng() * 2e6), mx: rng() * 9 - 4, mz: rng() * 9 - 4, jump: rng() < 0.3, act: rng() < 0.3, use: rng() < 0.5, grab: rng() < 0.3, sprint: true })) });
      for (let k = Math.floor(rng() * 4); k > 0; k--) good[4 + Math.floor(rng() * (good.length - 4))] = byte();
      if (readKeys(good)) read++;
      host.receive('bad', good);
      host.receive('bad', Uint8Array.from({ length: Math.floor(rng() * 60) }, byte));
      host.receive('nobody', good);
      tick(host);
    }
    expect(read).toBeGreaterThan(40);
    finite(host);
    host.end();
  });

  it('is not faster for sending more, sooner or in clumps', () => {
    const used = (send: (host: HostSession, t: number) => void) => {
      const host = match();
      let n = 0;
      const { game } = host;
      const drive = game.drive.bind(game);
      game.drive = (p, input) => { if (p.id === 1 && input.mx) n++; drive(p, input); };
      for (let t = 0; t < 300; t++) { send(host, t); tick(host); }
      host.end();
      return n;
    };
    let seq = 1;
    const keys = (host: HostSession, count: number) => {
      host.receive('bad', writeKeys({ match: host.match, got: 0, heard: 0, inputs: Array.from({ length: count }, () => packInput(seq++, { ...idleInput(), mx: 1 })) }));
    };
    expect(used((h) => { keys(h, 40); keys(h, 40); })).toBeLessThanOrEqual(301);
    // Silent for a second, then everything at once, over and over.
    expect(used((h, t) => { if (t % 60 === 59) { keys(h, 40); keys(h, 20); } })).toBeLessThanOrEqual(301);
  });
});

/** A host with two guests on a line that only takes notes. */
async function room() {
  let on!: LinkEvents;
  const sent: { to: string; message: any }[] = [];
  const lobby = new Lobby('ABCDE', true, { name: 'Host', look: 0 }, { members() {}, start() {}, closed() {} }, (_code, _hosting, events) => {
    on = events;
    return { tell: (to, message) => void sent.push({ to, message }), toss() {}, close() {} };
  }, 'HOSTKEYHOSTKEYAA');
  await Promise.resolve();
  const hello = (peer: string, key: string) => on.told(peer, { t: 'hello', build: 'dev', key, member: { name: peer, look: 1 } });
  for (const peer of ['ann', 'bad']) { on.joined(peer); hello(peer, `key-${peer}`); }
  return { lobby, on, sent, hello };
}

describe('a hostile guest in the room', () => {
  it('cannot fill the match with people who never were', async () => {
    const { lobby, sent, hello } = await room();
    lobby.start(5);
    sent.length = 0;
    const before = lobby.pack()!.length;
    for (let i = 0; i < 400; i++) { vi.advanceTimersByTime(25); hello('bad', `another ${i}`); }
    expect(sent.filter((m) => m.to === 'ann' && m.message.t === 'lobby').length).toBeLessThan(60);
    expect(lobby.pack()!.length).toBeLessThan(before + 2000);
    expect(lobby.who.filter((w) => w.peer === 'ann')).toHaveLength(1);
    lobby.close();
  });

  it('is let in when a place gets free, however often it had to ask', async () => {
    const { lobby, on, sent, hello } = await room();
    for (let i = 0; i < 5; i++) { on.joined(`more ${i}`); hello(`more ${i}`, `key ${i}`); }
    on.joined('late');
    for (let i = 0; i < 40; i++) { vi.advanceTimersByTime(4000); hello('late', 'patient'); }
    expect(sent.some((m) => m.to === 'late' && m.message.t === 'full')).toBe(true);
    expect(lobby.who.some((w) => w.peer === 'late')).toBe(false);
    on.left('more 0');
    // It is kept for a minute, for whoever has gone.
    vi.advanceTimersByTime(61000);
    hello('late', 'patient');
    expect(lobby.who.some((w) => w.peer === 'late')).toBe(true);
    lobby.close();
  });

  it('is cut off for sending without end, but not for what a frozen page missed', () => {
    const clump = new Loud();
    let now = 0;
    for (; now < 5000; now += 33) expect(clump.ok(now)).toBe(true);
    // A minute asleep, then everything within a third of a second, then as before.
    now += 60_000;
    for (let i = 0; i < 2400; i++) expect(clump.ok(now + i / 8)).toBe(true);
    for (now += 300; now < 75_000; now += 33) expect(clump.ok(now)).toBe(true);
    const flood = new Loud();
    let cut = 0;
    for (now = 0; !cut && now < 5000; now++) if (!flood.ok(now)) cut = now;
    expect(cut).toBe(1700);
  });

  it('says whatever it likes, and the room stands', async () => {
    const { lobby, on } = await room();
    lobby.start(5);
    const rng = makeRng(4);
    const odd = [null, undefined, NaN, Infinity, -1, 1e308, '', 'x'.repeat(5000), [], {}, [[[]]], true, JSON.parse('{"__proto__":{"t":"hello"}}'), { toString: null }, 'constructor'];
    const any = () => odd[Math.floor(rng() * odd.length)];
    for (let i = 0; i < 1500; i++) {
      if (i % 20 === 0) vi.advanceTimersByTime(1000);
      const t = ['hello', 'emote', 'newer', 'share', 'lobby', 'yours', 'start', any()][Math.floor(rng() * 8)];
      on.told('bad', { t, build: rng() < 0.8 ? 'dev' : any(), key: any(), member: rng() < 0.5 ? any() : { name: any(), look: any(), fresh: any() }, emote: any(), term: any(), match: any(), guests: any(), dice: rng() < 0.5 ? any() : undefined, rest: any(), id: any(), share: any(), data: any() });
      on.told('bad', any());
      on.tossed('bad', new Uint8Array(3));
    }
    expect(lobby.hosting).toBe(true);
    expect(lobby.who.some((w) => w.peer === 'ann')).toBe(true);
    for (const w of lobby.who) {
      expect(w.name.length).toBeLessThan(15);
      expect(w.look >= 0 && w.look < 8).toBe(true);
    }
    expect(({} as any).t).toBeUndefined();
    lobby.close();
  });
});

describe('a hostile host', () => {
  const { world } = { get world() { return started(4).world; } };
  const good = () => JSON.parse(JSON.stringify(packInfo(world))) as Info;

  it('gets no island built that is none, and no endless lists', () => {
    expect(fits(good())).toBe(true);
    for (let n = 1; n <= 10; n++) expect(isIsland(7, sizeFor(n))).toBe(true);
    const spoil = (change: (i: any) => void) => { const i = good(); change(i); return i; };
    const bad = [null, 5, {}, [], { world: null }, ...[1e9, NaN, -1, '181', null, 181.5].map((size) => spoil((i) => (i.world.size = size))), ...[1.5, -1, 1e300, null, '7'].map((map) => spoil((i) => (i.world.map = map))),
      spoil((i) => (i.world.nests = Array(5000).fill({ x: 0, z: 0 }))), spoil((i) => (i.items = Array(5000).fill(['bread']))), spoil((i) => (i.players = [5])), spoil((i) => (i.props = 'x'))];
    for (const info of bad) expect(fits(info)).toBe(false);
  });

  it('cannot tell of kegs that are none', () => {
    const told = (kegs: unknown) => { const i = good(); i.world.kegs = kegs; return cleanInfo(i); };
    expect(told([{ prop: 0, lit: 0, end: 0, gone: 0 }, { prop: 1, lit: 3, end: 6.5, gone: 0 }])).toBeDefined();
    for (const bad of [5, 'x', [null], [{ prop: 9999, lit: 0, end: 0, gone: 0 }], [{ prop: 0, lit: 'x', end: 0, gone: 0 }], Array(5000).fill({ prop: 0, lit: 0, end: 0, gone: 0 })]) expect(told(bad)).toBeUndefined();
  });

  it('cannot stop a guest with places a million metres off', () => {
    const first = writeSnap({ match: 7, n: 1, base: 0, tick: 10, ack: 0, events: [] }, packFrame(world, 1), undefined);
    const guest = GuestSession.begin(first, 7, good(), 1, () => undefined, () => performance.now())!;
    const rng = makeRng(2);
    const frame = packFrame(world, 1);
    for (let n = 2; n < 50; n++) {
      const odd: Frame = frame.map((list) => list.map((v) => (rng() < 0.05 ? Math.round((rng() - 0.5) * 4e9) : v)));
      guest.receive(writeSnap({ match: 7, n, base: 0, tick: 10 + n * 3, ack: 0, events: [] }, odd, undefined));
      vi.advanceTimersByTime(50);
      guest.tick({ ...idleInput(), mx: 1 });
      guest.frame(1);
      for (const p of guest.world.players) expect(Math.abs(p.x) + Math.abs(p.z)).toBeLessThan(4300);
      for (const p of guest.world.players) clearLine(p, guest.world.players[1]);
    }
    // Nor with a snapshot that says a number is none, or adds up to one without end.
    expect(readSnap(Uint8Array.from([1, 7, 90, 0, 9, 0, 1, 0, 1, ...NAN, 0, 0, 0]), 7, new Map())).toBeUndefined();
    expect(readSnap(writeSnap({ match: 7, n: 90, base: 0, tick: 9, ack: 0, events: [] }, [[3e9], [], [], []], undefined), 7, new Map())).toBeUndefined();
  });

  it('cannot make a show that never ends, or that nobody can draw', () => {
    const film = { kind: 'part', at: 50, from: 48, to: 52, who: [1, -1] };
    const honest = (): Show => ({ start: 90, reveal: { by: 1, to: 2, what: 'told', film }, awards: [{ title: 'porter', who: 0, to: -1, n: 80, film }, { title: 'butter', who: 3, to: 1, n: 2, what: 'fuel can', film }] });
    const hear = (show: unknown) => { const i = good(); i.world.show = show; return cleanInfo(JSON.parse(JSON.stringify(i)))!.world.show as Show | undefined; };
    expect(hear(honest())).toEqual(honest());
    const even = { ...honest(), reveal: { ...honest().reveal!, why: 'even' as const } };
    expect(hear(even)).toEqual(even);
    expect('show' in cleanInfo(good())!.world).toBe(false);
    for (const none of [5, 'x', null, [], {}, { start: 90 }, { start: null, awards: honest().awards }, { ...honest(), start: 1e9 }, { ...honest(), awards: [null, 3, {}] }]) expect(hear(none)).toBeUndefined();
    expect(beats(hear({ ...honest(), awards: Array(20000).fill(honest().awards[0]) })!).length).toBeLessThan(8);
    const one = (change: object) => hear({ ...honest(), awards: [honest().awards[1], { ...honest().awards[0], ...change }] })!.awards;
    for (const bad of [{ who: 99 }, { who: -1 }, { who: 1.5 }, { to: 4 }, { n: 'many' }, { n: null }, { title: 'constructor' }, { title: '<b>' }, { what: 'x'.repeat(5000) }, { film: undefined },
      ...[{ from: -1e9 }, { to: 1e9 }, { at: null }, { kind: '__proto__' }, { who: [99] }, { who: 3 }].map((f) => ({ film: { ...film, ...f } }))]) expect(one(bad)).toEqual([honest().awards[1]]);
    expect(one({})).toHaveLength(2);
    for (const bad of [{ by: 99 }, { to: 1e9 }, { what: 'toString' }, { why: 'toString' }, { why: 5 }, { film: undefined }]) expect(hear({ ...honest(), reveal: { ...honest().reveal, ...bad } })).toEqual({ start: 90, awards: honest().awards });
    // Nor by handing the match over with one in it.
    const game = new Game(people(4), 2);
    game.world.show = { start: 90 } as Show;
    const next = loadGame(saveGame(game));
    expect(next.world.show).toBeUndefined();
    for (const g of [game, next]) g.physics.free();
  });

  it('cannot hand over a match that never ends unfolding, or with a million seats', async () => {
    vi.useRealTimers();
    const honest = 'match '.repeat(30000);
    expect(await unsqueeze(await squeeze(honest))).toBe(honest);
    const bomb = await squeeze('0'.repeat(3_900_000)).then(async (z) => (await unsqueeze(z)).length);
    expect(bomb).toBe(3_900_000);
    const big = new Uint8Array(await new Response(new Blob([new Uint8Array(20_000_000)]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
    expect(big.length).toBeLessThan(24_000);
    await expect(unsqueeze(big)).rejects.toThrow('too big');
    expect(fillWithBots([], 1e9)).toHaveLength(8);
  });

  it('cannot put anything in the place of the rules', () => {
    const saved = saveGame(new Game(people(3), 2));
    Object.assign(saved.parts[''], { step: 5, drive: null, constructor: 1 });
    const game = loadGame(saved);
    expect(typeof game.step).toBe('function');
    expect(typeof game.drive).toBe('function');
    game.physics.free();
  });
});
