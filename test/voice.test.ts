import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { physicsReady } from '../src/sim/physics';
import { FAR, NEAR, Voice, hears, loudness, placed, sends, shouldSend } from '../src/voice';
import { Browser, FakeNet, run } from './fakenet';
import { sameLuck } from './play';

type Status = 'up' | 'down' | 'ghost' | 'escaped';
const at = (x: number, z: number, status: Status = 'up', y = 0) => ({ x, y, z, status });
const world = (players: ReturnType<typeof at>[], phase: 'reveal' | 'play' | 'over' = 'play') => ({ phase, players });

describe('distance', () => {
  it('is full up close, silent at 25 m, and never jumps', () => {
    expect(loudness(0)).toBe(1);
    expect(loudness(NEAR)).toBe(1);
    expect(loudness(FAR)).toBe(0);
    expect(loudness(200)).toBe(0);
    for (let d = 0; d < 30; d += 0.1) {
      const step = loudness(d) - loudness(d + 0.1);
      expect(step).toBeGreaterThanOrEqual(0);
      expect(step).toBeLessThan(0.011);
    }
  });

  it('comes from the right side, and is duller from behind and through walls', () => {
    // Looking along +z, with +x on the left hand as everywhere in the game.
    const ear = { ...at(0, 0), aim: 0 };
    expect(placed(ear, at(10, 0)).pan).toBeCloseTo(-0.85);
    expect(placed(ear, at(-10, 0)).pan).toBeCloseTo(0.85);
    expect(placed(ear, at(0, 10)).pan).toBeCloseTo(0);
    expect(placed(ear, at(0, 0)).pan).toBe(0);
    expect(placed({ ...ear, aim: Math.PI }, at(10, 0)).pan).toBeCloseTo(0.85);
    expect(placed(ear, at(0, -10)).tune).toBeLessThan(placed(ear, at(0, 10)).tune * 0.6);
    expect(placed(ear, at(0, 10), 1).tune).toBeLessThan(1000);
    expect(placed(ear, at(0, 10), 1).gain).toBeLessThan(placed(ear, at(0, 10)).gain * 0.6);
  });
});

describe('who hears whom', () => {
  it('lets everybody hear everybody in the waiting room and at the results', () => {
    expect(hears(-1, -1)).toBe('plain');
    const w = world([at(0, 0), at(500, 0, 'ghost'), at(0, 500, 'escaped')], 'over');
    for (const a of [0, 1, 2]) for (const b of [0, 1, 2]) expect(hears(a, b, w)).toBe('plain');
  });

  it('keeps the waiting room and the match apart', () => {
    const w = world([at(0, 0), at(1, 0)]);
    expect(hears(-1, 0)).toBe('no');
    expect(hears(0, -1, w)).toBe('no');
    expect(hears(0, 7, w)).toBe('no');
  });

  it('never lets the living hear the dead', () => {
    const w = world([at(0, 0), at(1, 0, 'ghost'), at(90, 0, 'ghost'), at(2, 0, 'down'), at(3, 0, 'escaped')]);
    for (const alive of [0, 3]) for (const dead of [1, 2, 4]) {
      expect(hears(alive, dead, w)).toBe('no');
      expect(shouldSend(alive, dead, w, true)).toBe(false);
    }
    expect(hears(1, 2, w)).toBe('plain');
    // A ghost may listen, and someone on the ground can still call for help.
    expect(hears(1, 0, w)).toBe('placed');
    expect(hears(0, 3, w)).toBe('placed');
  });

  it('lets the killer and the people near him hear each other, both ways, whatever happens to them', () => {
    const states = {
      standing: {}, hiding: { hiding: 3 }, stunned: { stun: 3.5 }, 'off their feet': { limp: 2.5 }, held: { heldBy: 0 }, 'in a snare': { snared: 4 },
      holding: { carry: 7 }, 'in disguise': { guise: 2 }, down: { status: 'down' as const },
    };
    const says = { on: true, muted: false };
    for (const [a, b] of [['killer', 'survivor'], ['killer', 'traitor'], ['survivor', 'traitor'], ['survivor', 'survivor']]) for (const [name, his] of Object.entries(states)) for (const [other, hers] of Object.entries(states)) {
      const players: object[] = [{ ...at(0, 0), role: a, ...his }, { ...at(9, 0), role: b, ...hers }];
      const w = world(players as ReturnType<typeof at>[]);
      for (const [ear, mouth] of [[0, 1], [1, 0]]) {
        expect(hears(ear, mouth, w), `${a} ${name}, ${b} ${other}`).toBe('placed');
        expect(sends({ ...says, mic: true, seat: mouth }, { says, known: true, seat: ear }, w)).toBe(true);
      }
    }
  });

  it('sends nothing to anyone out of earshot, and does not flicker at the edge', () => {
    const w = (d: number) => world([at(0, 0), at(d, 0)]);
    expect(shouldSend(0, 1, w(FAR))).toBe(true);
    expect(shouldSend(0, 1, w(40), true)).toBe(false);
    expect(shouldSend(0, 1, w(30))).toBe(false);
    expect(shouldSend(0, 1, w(30), true)).toBe(true);
  });
});

describe('what leaves my browser', () => {
  const me = { mic: true, on: true, muted: false, seat: 0 };
  const friend = { says: { on: true, muted: false }, known: true, seat: 1 };
  const w = world([at(0, 0), at(5, 0)]);
  it('is my voice when everything is right, also to a friend who only listens', () => {
    expect(sends(me, friend, w)).toBe(true);
    expect(sends(me, { ...friend, says: { on: true, muted: true } }, w)).toBe(true);
  });
  it('is nothing when I am muted, off or have no microphone, or they are not listening or not in the room', () => {
    for (const change of [{ muted: true }, { on: false }, { mic: false }]) expect(sends({ ...me, ...change }, friend, w, true)).toBe(false);
    expect(sends(me, { ...friend, says: { on: false, muted: false } }, w, true)).toBe(false);
    expect(sends(me, { ...friend, known: false }, w, true)).toBe(false);
  });
  it('is nothing to the living once I am dead, and does not care who the traitor or killer is', () => {
    expect(sends(me, friend, world([at(0, 0, 'ghost'), at(1, 0)]), true)).toBe(false);
    for (const role of ['survivor', 'traitor', 'killer']) {
      const players = w.players.map((p) => ({ ...p, role }));
      expect(sends(me, friend, { ...w, players })).toBe(true);
    }
  });
});

describe('who sits where', () => {
  beforeAll(() => physicsReady);
  beforeEach(() => void (sameLuck(), vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout', 'Date'] })));
  afterEach(() => void vi.useRealTimers());
  const seats = (b: Browser) => b.lobby.who.map((w) => [w.name, w.peer, w.seat]);

  it('is the same list for everyone, before, during and after a match', () => {
    const net = new FakeNet();
    const host = new Browser(net, 'ABCDE', true, 'Host');
    const [a, b] = ['A', 'B'].map((n) => new Browser(net, 'ABCDE', false, n));
    run([host, a, b], 1);
    expect(seats(a)).toEqual([['Host', 'Host', -1], ['A', 'A', -1], ['B', 'B', -1]]);
    host.lobby.start(5);
    run([host, a, b], 0.5);
    expect(seats(a)).toEqual([['Host', 'Host', 0], ['A', 'A', 1], ['B', 'B', 2]]);
    expect(seats(b)).toEqual(seats(a));
    const late = new Browser(net, 'ABCDE', false, 'Late');
    run([host, a, b, late], 1);
    const row = a.lobby.who.find((w) => w.name === 'Late')!;
    expect(row.seat).toBe(late.session!.me);
    host.lobby.finish();
    run([host, a, b, late], 0.5);
    expect(a.lobby.who.map((w) => w.seat)).toEqual([-1, -1, -1, -1]);
  });

  it('lets friends in a match go on talking while the host is away, and the dead still only to the dead', () => {
    const net = new FakeNet();
    const host = new Browser(net, 'ABCDE', true, 'Host');
    const [a, b] = ['A', 'B'].map((n) => new Browser(net, 'ABCDE', false, n));
    run([host, a, b], 1);
    const friend = { id: 'B', name: '', seat: -1, known: false };
    const voice = Object.assign(Object.create(Voice.prototype), { friends: new Map([['B', friend]]), silencedNames: new Set() });
    host.lobby.start(5);
    run([host, a, b], 0.5);
    // The page keeps the match on screen while it waits.
    const session = a.session!;
    voice.meet(a.lobby, session);
    net.kill('ABCDE', 'Host');
    run([a, b], 6);
    expect(a.lobby.awaited).toBe('Host');
    voice.meet(a.lobby, session);
    const w = { phase: 'play' as const, players: session.world.players.map((p) => ({ ...at(p.x, p.z), y: p.y })) };
    Object.assign(w.players[2], { x: w.players[1].x + 3, z: w.players[1].z, y: w.players[1].y });
    expect([friend.known, shouldSend(friend.seat, session.me, w), hears(session.me, friend.seat, w)]).toEqual([true, true, 'placed']);
    w.players[1].status = 'ghost';
    expect(shouldSend(friend.seat, session.me, w, true)).toBe(false);
    // Back in the room, or in another match: only the list counts.
    voice.meet(a.lobby, undefined);
    expect(friend.seat).toBe(-1);
  });

});
