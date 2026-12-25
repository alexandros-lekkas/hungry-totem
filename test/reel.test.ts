/** The reel after a match: what is kept, what is found in it, and that everybody sees the same. */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { GuestSession, HostSession } from '../src/net/session';
import type { Tape as TapeType } from '../src/reel/tape';
import { cut } from '../src/reel/cut';
import { Tape } from '../src/reel/tape';
import { FINDERS, Track, choose, moments, rolesOf, type Moment } from '../src/reel/moments';
import type { Bots } from '../src/sim/bots';
import { Game, IN_BOAT, ON_GROUND, TICK, idleInput, isPart, type Input, type World } from '../src/sim/game';
import { HIMSELF } from '../src/sim/gimmick';
import { BOAT, makeRng } from '../src/sim/island';
import { beastAt, type Beast } from '../src/sim/twists/beast';
import { packFrame, packInfo } from '../src/net/wire';
import { plan } from '../src/show/plan';
import { physicsReady } from '../src/sim/physics';
import { LONG, moveTo, people, sameLuck } from './play';

const seats = (n: number, humans = 2) => Array.from({ length: n }, (_, i) => ({ name: `P${i}`, bot: i >= humans, look: i }));
const find = async (tape: TapeType, only = -1) => {
  const track = await Track.from(tape);
  const all = moments(track);
  return { track, all, best: choose(all, 4, only) };
};
const told = (list: Moment[]) => list.map((m) => `${m.kind} ${m.at.toFixed(1)} ${m.who}`);

/** A whole match with a host and a guest on a line that loses some of what is sent. Computer players press the keys of both. */
function together(seed: number, loss = 0) {
  const luck = makeRng(seed);
  let guest: GuestSession | undefined;
  const mail: { to: 'host' | 'guest'; message: Uint8Array; due: number }[] = [];
  const post = (to: 'host' | 'guest', message: Uint8Array) => { if (luck() >= loss) mail.push({ to, message, due: performance.now() + 40 }); };
  const host = new HostSession(seats(5), new Map([['g', 1]]), 0, seed, (_, m) => post('guest', m), seed);
  const bots = (host as unknown as { bots: Bots }).bots;
  const tapes = [new Tape(), new Tape()];
  host.tape = tapes[0];
  let secret = '';
  for (let after = 0; after < 5 / TICK;) {
    vi.advanceTimersByTime(TICK * 1000);
    const { world } = host.game;
    while (mail.length && mail[0].due <= performance.now()) {
      const { to, message } = mail.shift()!;
      if (to === 'host') host.receive('g', message);
      else if (guest) guest.receive(message);
      else {
        guest = GuestSession.begin(message, host.match, host.about, 1, (m) => post('host', m));
        if (guest) guest.tape = tapes[1];
      }
    }
    guest?.tick(bots.think(world.players[1]));
    host.tick(bots.think(world.players[0]));
    if (world.phase === 'over') after++;
    // Shortly before the end, and in the middle of it: what could somebody read who looks into the memory?
    else if (Math.abs(world.time - 120) < TICK) for (const t of tapes) secret += [...t.read()].flatMap((s) => s.world.players.filter((p) => p.id !== t.me).map((p) => p.role)).filter((r) => r === 'traitor').length;
    if (world.time > 1500) throw new Error('no end');
  }
  const { world } = host.game;
  host.end();
  return { tapes, world, secret, acts: host.game.weight.acts };
}

describe('the reel', () => {
  let match: ReturnType<typeof together>;
  beforeAll(async () => {
    await physicsReady;
    sameLuck();
    vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout', 'Date'] });
    match = together(2);
  });
  afterAll(() => void vi.useRealTimers());

  it('keeps nine minutes in less than 3 MB', () => {
    for (const tape of match.tapes) expect((tape.size / match.world.time) * 540).toBeLessThan(3e6);
  });

  it('holds nothing secret before the end, and everybody\'s part after it', async () => {
    expect(match.secret).toMatch(/^0+$/);
    for (const tape of match.tapes) {
      const { track } = await find(tape);
      expect(track.people.map((p) => p.role)).toEqual(match.world.players.map((p) => p.role));
    }
    // Without the end there is no reel at all.
    const half = new Tape();
    for (const r of match.tapes[1].runs.slice(0, 20)) half.runs.push(r);
    expect((await find(half)).all).toEqual([]);
  });

  it('finds a few different moments, all of them whole', async () => {
    const { best, track } = await find(match.tapes[0]);
    expect(best.length).toBeGreaterThanOrEqual(3);
    expect(new Set(best.map((m) => m.kind)).size).toBeGreaterThan(best.length - 2);
    for (const m of best) {
      expect(m.from).toBeLessThan(m.at + 0.05);
      expect(m.to).toBeGreaterThan(m.at);
      expect(m.to).toBeLessThanOrEqual(track.time(track.length));
      const shots = [...match.tapes[0].read(m.from, m.to)];
      expect(shots.length).toBeGreaterThan((m.to - m.from) * 18);
    }
  });

  it('is the same for host and guest, and each has one of their own', async () => {
    const [a, b] = await Promise.all(match.tapes.map((t) => find(t)));
    expect(told(b.best)).toEqual(told(a.best));
    for (const tape of match.tapes) for (const m of (await find(tape, tape.me)).best) expect(m.who).toContain(tape.me);
  });

  it('gives the show after it: awards that can be filmed, and nothing of it before the end', async () => {
    const [tape] = match.tapes;
    expect([...tape.read()].some((s) => s.world.show)).toBe(false);
    const night = { titles: [] as string[], people: [] as string[][] };
    // However long the match was: a slow host takes longer to read it all again than anybody waits for the show.
    const read = vi.spyOn(tape, 'read');
    const { show } = (await plan(tape, match.acts, match.world, night))!;
    expect(read).not.toHaveBeenCalled();
    read.mockRestore();
    expect((await plan(tape, match.acts, match.world, { titles: [], people: [] }))!.show).toEqual(show);
    expect(show.awards.length).toBe(3);
    expect(night.titles).toEqual(show.awards.map((a) => a.title));
    for (const { film } of [...show.awards, ...(show.reveal ? [show.reveal] : [])]) {
      expect([...match.tapes[1].read(film.from, film.to)].length).toBeGreaterThan((film.to - film.from) * 18);
      expect(film.to - film.from).toBeGreaterThan(2);
    }
    if (show.reveal) expect(match.world.players[show.reveal.by].role).toBe('traitor');
    // It travels with the names, small and whole.
    const info = JSON.parse(JSON.stringify(packInfo({ ...match.world, show })));
    expect(info.world.show).toEqual(show);
    expect(JSON.stringify(show).length).toBeLessThan(1500);
  });

  it('lays the match out while it runs just as the tape has it, for a guest as well', async () => {
    const plain = (t: Track) => JSON.stringify({ ...t, old: undefined, items: t.items.map((o) => o.kind) });
    const [, tape] = match.tapes;
    const read = await Track.from(tape);
    expect(read.length).toBeGreaterThan(1000);
    expect(plain(tape.laid()!)).toBe(plain(read));
    // Only once: from then on there is the tape.
    expect(tape.laid()).toBeUndefined();
  });

  it('forgets what did not happen when somebody else takes the match over from a moment ago', async () => {
    const shots = [...match.tapes[0].read()].slice(0, 1200);
    const tape = new Tape();
    const show = (list: typeof shots) => list.forEach((s) => tape.take(packFrame(s.world, 0), packInfo(s.world), Math.round(s.time / TICK), 0));
    show(shots);
    // Two seconds back, and there everybody stays where they were.
    const from = shots[1160];
    show([...Array(100)].map((_, i) => ({ ...from, time: from.time + i * 0.05, world: { ...from.world, time: from.time + i * 0.05 } })));
    const read = await Track.from(tape);
    const laid = tape.laid()!;
    expect(laid.length).toBe(read.length);
    for (const key of ['x', 'status', 'carry', 'hp'] as const) expect(laid.people.map((p) => p[key])).toEqual(read.people.map((p) => p[key]));
    expect(laid.held).toEqual(read.held);
    expect(laid.gap).toEqual(read.gap);
  });

  it('shows nothing of which there is no tape any more', () => {
    const shots = [...match.tapes[0].read()].slice(0, 400);
    const tape = new Tape();
    for (const s of shots) tape.take(packFrame(s.world, 0), packInfo(s.world), Math.round(s.time / TICK), 0);
    tape.runs.shift();
    const laid = tape.laid()!;
    const from = tape.runs[0].times[0];
    expect(laid.gap.map((_, k) => laid.time(k) < from)).toEqual(laid.gap);
    expect(laid.gap.filter(Boolean).length).toBeGreaterThan(20);
  });

  it('shows nothing across a gap', async () => {
    const [m] = (await find(match.tapes[0])).best;
    const tape = new Tape();
    // Away for a second just then, and back with a whole frame.
    for (const r of match.tapes[0].runs) {
      const cut = r.times.findIndex((t) => t > m.at - 0.5);
      if (r.times[0] > m.at - 0.5 && r.times[0] < m.at + 0.5) continue;
      tape.runs.push(cut < 0 || r.times[0] > m.at ? r : { ...r, times: r.times.slice(0, cut), ends: r.ends.slice(0, cut) });
    }
    const { all } = await find(tape);
    expect(all.length).toBeGreaterThan(0);
    expect(all.some((o) => o.from < m.at - 0.5 && o.to > m.at - 0.5)).toBe(false);
  });

  it.runIf(LONG)('is found again on a line that loses one message in twenty', async () => {
    let [same, of] = [0, 0];
    for (const seed of [1, 2, 3, 4]) {
      const { tapes } = together(seed, 0.05);
      const [a, b] = (await Promise.all(tapes.map((t) => find(t)))).map(({ best }) => best);
      of += a.length;
      same += a.filter((m) => b.some((o) => o.kind === m.kind && o.who[0] === m.who[0] && Math.abs(o.at - m.at) < 0.3)).length;
    }
    console.log(`same moments with 5% lost: ${same} of ${of}`);
    expect(same / of).toBeGreaterThanOrEqual(0.75);
  });
});

describe('moments', () => {
  beforeAll(() => physicsReady);
  /** A small match in which only this happens. `act` is called every tick with the seconds so far. */
  async function scene(set: (w: World) => void, act: (g: Game, s: number) => Partial<Input> | void, secs = 6, keep?: (t: TapeType) => void): Promise<Moment[]> {
    const game = new Game(people(4), 5);
    Object.assign(game.world, { phase: 'play', killerWait: 0 });
    const s = new HostSession(game, new Map(), 1, 5, () => undefined);
    s.tape = new Tape();
    set(game.world);
    for (const p of game.world.players) p.bot = false;
    for (let t = 0; t < secs; t += TICK) {
      s.tick({ ...idleInput(), ...act(game, t) });
    }
    game.world.phase = 'over';
    for (let t = 0; t < 5; t += TICK) s.tick(idleInput());
    s.end();
    keep?.(s.tape);
    return (await find(s.tape)).all;
  }
  const far = (w: World) => w.players.forEach((p, i) => moveTo(p, i * 14 - 20, 0));

  it('sees a friend helped up under his nose', async () => {
    const all = await scene((w) => {
      far(w);
      const [k, a, b] = w.players;
      Object.assign(a, { status: 'down', hp: 0, bleed: 30 });
      moveTo(b, a.x + 1, a.z);
      moveTo(k, a.x + 6, a.z);
      k.stun = 99;
    }, (g, s) => { if (Math.abs(s - 3) < TICK / 2) Object.assign(g.world.players[1], { status: 'up', hp: 1 }); });
    expect(all.find((m) => m.kind === 'rescue')).toMatchObject({ who: [1, 2, 0] });
  });

  it('sees the friend beside you turn into the Clown, and keeps the face until then', async () => {
    const all = await scene((w) => {
      far(w);
      w.killerLook = 'clown';
      const [k, a] = w.players;
      moveTo(a, k.x + 3, k.z);
      k.guise = 5;
    }, (g, s) => { g.world.players[0].guise = s < 3 ? 5 : HIMSELF; g.world.players[0].stun = 0.9; });
    expect(all.find((m) => m.kind === 'face')).toMatchObject({ who: [1, 0] });
  });

  it('sees the boar run somebody down, and knows where it was at any moment', async () => {
    let tape!: TapeType;
    const all = await scene((w) => {
      far(w);
      const { x, z } = w.players[1];
      w.twist = { name: 'beast', mode: 'sleep', since: 0, at: { x: x - 11, z }, to: { x: x - 11, z }, speed: 0, yaw: 0 };
    }, (g, s) => {
      const { twist, players: [, a], time } = g.world;
      a.hiding = -1;
      if (Math.abs(s - 2.5) < TICK / 2) Object.assign(twist!, { mode: 'run', since: time, to: { x: a.x + 5, z: a.z }, speed: 11 });
      if (Math.abs(s - 3.4) < TICK / 2) a.limp = 1;
    }, 6, (t) => { tape = t; });
    const m = all.find((o) => o.kind === 'boar')!;
    expect(m.who).toEqual([1]);
    // It does not jump: whoever watches is told at once that it runs.
    const at = [...tape.read(m.from, m.to)].map((s) => beastAt(s.world.twist as Beast, s.time)!.x);
    expect(Math.max(...at.slice(1).map((x, i) => Math.abs(x - at[i])))).toBeLessThan(1.3);
  });

  it('sees whom the boat left behind', async () => {
    const all = await scene((w) => {
      far(w);
      Object.assign(w.players[1], { x: BOAT.x, z: BOAT.z });
    }, (g, s) => {
      const [, a, b] = g.world.players;
      if (s > 5.9) a.status = 'escaped';
      Object.assign(b, { x: BOAT.x + 14, z: BOAT.z });
    });
    expect(all.at(-1)).toMatchObject({ kind: 'left', who: [2, 1] });
  });

  it('lets nobody tumble through the boat when it leaves', async () => {
    let tape!: TapeType;
    const all = await scene((w) => { far(w); }, (g, s) => {
      const [k, a] = g.world.players;
      moveTo(k, BOAT.x + 0.5, BOAT.z);
      if (s > 5.9) a.status = 'escaped';
    }, 6, (t) => { tape = t; });
    const m = all.find((o) => o.kind === 'away' || o.kind === 'left')!;
    const [piece] = await cut(tape, [m], ['killer', 'survivor', 'survivor', 'survivor'], false, async () => () => true, () => undefined);
    for (let u = 0; u < piece.long; u += 0.2) {
      piece.set(piece.time(u));
      expect(piece.world.players[1].status).toBe('up');
      expect(piece.world.players[0].status).toBe('escaped');
    }
  });

  it('does not mind a part that nobody was seen carrying into the boat', async () => {
    // One is fitted in peace. The other is dropped at the boat, and then two quick taps: up, and in. Keys only, as anybody could press them.
    const keys: Record<number, Partial<Input>> = { 240: { use: true, tapUse: true }, 300: { drop: true }, 360: { use: true, tapUse: true }, 363: { use: true, tapUse: true } };
    let [tape, tick]: [TapeType | undefined, number] = [undefined, 0];
    const all = await scene((w) => {
      far(w);
      moveTo(w.players[1], BOAT.x, BOAT.z);
    }, ({ world }) => {
      const p = world.players[1];
      const [one, other] = world.items.filter(isPart);
      if (tick === 210 || tick === 270) Object.assign(tick < 250 ? one : other, { holder: 1, stuck: 0 }), (p.carry = (tick < 250 ? one : other).id);
      return keys[tick++];
    }, 8, (t) => { tape = t; });
    const { held, items } = await Track.from(tape!);
    expect(held.filter((h, i) => isPart(items[i]) && h.at(-1) === IN_BOAT).length).toBe(2);
    expect(held.some((h) => h.some((v, k) => v === IN_BOAT && h[k - 1] === ON_GROUND))).toBe(true);
    // Only the one that was seen in somebody's hands is a scene.
    expect(all.filter((m) => m.kind === 'part').map((m) => m.who)).toEqual([[1]]);
  });

  it('leaves out only what fails: one kind of moment, one scene', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const fails = () => { throw new Error('on purpose'); };
    FINDERS.unshift(fails);
    try {
      let tape!: TapeType;
      const all = await scene((w) => {
        far(w);
        const [k, a, b] = w.players;
        Object.assign(a, { status: 'down', hp: 0, bleed: 30 });
        moveTo(b, a.x + 1, a.z);
        moveTo(k, a.x + 6, a.z);
        k.stun = 99;
      }, (g, s) => { if (Math.abs(s - 3) < TICK / 2) Object.assign(g.world.players[1], { status: 'up', hp: 1 }); }, 6, (t) => { tape = t; });
      const m = all.find((o) => o.kind === 'rescue')!;
      expect(m).toBeTruthy();
      let asked = 0;
      const roles = rolesOf(await Track.from(tape));
      // The first of them cannot be looked at.
      const pieces = await cut(tape, [m, m], roles, false, async () => { if (!asked++) throw new Error('on purpose'); return () => true; }, () => undefined);
      expect(pieces.length).toBe(1);
      expect(quiet).toHaveBeenCalledTimes(2);
    } finally {
      FINDERS.splice(FINDERS.indexOf(fails), 1);
      quiet.mockRestore();
    }
  });

  it('goes on with the film without a scene that cannot be played, and closes when none can', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    // Only so that its files can be read: nothing here draws.
    const thing: unknown = new Proxy(() => undefined, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : thing), apply: () => thing, set: () => true });
    for (const name of ['document', 'window', 'addEventListener', 'matchMedia', 'screen', 'localStorage']) vi.stubGlobal(name, thing);
    vi.doMock('../src/reel/signs', () => ({ ADDRESS: '' }));
    vi.stubGlobal('location', { search: '', hash: '', href: '' });
    const { Reel } = await import('../src/reel/reel');
    /** The real steps of the film, with nothing on the screen. */
    const film = (works: boolean[]) => {
      const shown: number[] = [];
      const pieces = works.map((ok, i) => ({ i, ok, long: 1, moment: { kind: 'hit' }, time: (u: number) => u }));
      const reel = Object.assign(Object.create(Reel.prototype), {
        pieces, playing: true, at: 0, u: 0, card: -1, last: 0, files: new Map(), open: () => undefined, say: () => undefined, paint: () => undefined,
        picture: (piece: { i: number; ok: boolean }) => { if (!piece.ok) throw new Error('on purpose'); if (shown.at(-1) !== piece.i) shown.push(piece.i); },
        close(this: { playing: boolean }) { this.playing = false; },
      }) as { step(now: number): boolean; playing: boolean };
      let has = true;
      for (let n = 1; n < 400 && has; n++) has = reel.step(n * 20);
      // It goes round and round.
      return { shown: shown.slice(0, 3), playing: reel.playing, has };
    };
    try {
      expect(film([true, false, true])).toMatchObject({ shown: [0, 2, 0], playing: true, has: true });
      expect(film([false, true]).shown).toEqual([1]);
      expect(film([true, false]).shown).toEqual([0]);
      expect(film([false, false])).toEqual({ shown: [], playing: false, has: false });
    } finally { quiet.mockRestore(); vi.unstubAllGlobals(); vi.doUnmock('../src/reel/signs'); }
  });

  it('prefers different people and different things', () => {
    const m = (kind: Moment['kind'], at: number, who: number[], score: number): Moment => ({ kind, at, from: at - 2, to: at + 2, who, score });
    const best = choose([m('hit', 10, [1, 0], 6), m('hit', 20, [1, 0], 5.9), m('hit', 30, [2, 0], 5.8), m('sea', 40, [3, 1], 5), m('hit', 41, [3, 1], 4.9)], 3);
    expect(best.map((b) => b.at)).toEqual([10, 30, 40]);
    expect(choose([m('hit', 10, [1, 0], 6), m('hit', 20, [2, 0], 6)], 3, 2).map((b) => b.at)).toEqual([20]);
  });
});

describe('the tape', () => {
  it('goes on when somebody else runs the match from a moment before', async () => {
    await physicsReady;
    const tape = new Tape();
    const game = new Game(people(3), 4);
    game.world.players.forEach((p) => (p.here = true));
    const play = (secs: number) => {
      const s = new HostSession(game, new Map(), 0, 4, () => undefined);
      s.tape = tape;
      for (let t = 0; t < secs; t += TICK) s.tick(idleInput());
    };
    play(8);
    const at = game.world.time;
    game.world.time -= 2;
    play(4);
    const times = [...tape.read()].map((s) => s.time);
    expect(times.every((t, i) => !i || t > times[i - 1])).toBe(true);
    expect(times.at(-1)! - at).toBeGreaterThan(1.8);
    expect(times[0]).toBeLessThan(0.2);
    game.physics.free();
  });
});
