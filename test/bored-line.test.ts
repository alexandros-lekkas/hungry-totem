/** The ground takes a killer who is a guest: over a slow line everybody sees him go and come alike, and never on the way between. */
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { Lobby, type LobbyEvents } from '../src/net/lobby';
import { HostSession, type Session } from '../src/net/session';
import { TICK, idleInput } from '../src/sim/game';
import { ARMED, STANDS, sunk } from '../src/sim/bored';
import { dist, setMovable } from '../src/sim/island';
import { physicsReady } from '../src/sim/physics';
import { propSolids } from '../src/sim/props';
import { FakeNet } from './fakenet';
import { sameLuck } from './play';

beforeAll(() => physicsReady);
beforeEach(() => void (sameLuck(), vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout', 'Date'] })));
afterEach(() => void vi.useRealTimers());

it('looks the same to the killer as a guest, to another guest and to the host', () => {
  const net = new FakeNet({ delay: 60, jitter: 20 });
  const tabs = ['Host', 'G1', 'G2'].map((name, i) => {
    const tab: { session?: Session; lobby?: Lobby } = {};
    const on: LobbyEvents = { members: () => undefined, start: (s) => { tab.session = s; }, closed: () => undefined, waiting: () => undefined, keep: () => undefined };
    tab.lobby = new Lobby('ABCDE', i === 0, { name, look: 1 }, on, net.join(name), `key-${name}`, undefined, false);
    return tab;
  });
  const step = (walk = false) => {
    for (const { session } of tabs) {
      if (!session) continue;
      if (session instanceof HostSession) setMovable(propSolids(session.game.world.props));
      // The killer leans on his keys all the while.
      session.tick({ ...idleInput(), ...(walk && session.world.players[session.me]?.role === 'killer' ? { mz: 1, act: true } : {}) });
      session.frame(1);
    }
    vi.advanceTimersByTime(TICK * 1000);
  };
  const go = (s: number, walk = false, each?: () => void) => { for (let t = 0; t < s; t += TICK) { step(walk); each?.(); } };
  go(1);
  // Until one of the guests is the killer.
  let host!: HostSession;
  for (let i = 0; i < 12; i++) {
    sameLuck(i + 1);
    tabs[0].lobby!.start(3);
    go(1);
    host = tabs[0].session as HostSession;
    if (host.game.killer!.id === tabs[1].session!.me || host.game.killer!.id === tabs[2].session!.me) break;
  }
  const w = host.game.world;
  const k = host.game.killer!;
  expect(k.id).not.toBe(host.me);
  Object.assign(w, { phase: 'play', killerWait: 0 });
  go(0.5);

  const prey = w.players.find((p) => p !== k)!;
  const from = { x: k.x, z: k.z };
  const to = { x: prey.x + 1.5, y: prey.y, z: prey.z };
  // Far enough apart that a glide between the two would show.
  Object.assign(to, w.players.map((p) => ({ x: p.x, y: p.y, z: p.z })).sort((a, b) => dist(b, from) - dist(a, from))[0]);
  expect(dist(to, from)).toBeGreaterThan(4);
  host.game.ground.pull(k, { ...to, yaw: 0 });
  const swings = k.swings;
  const seen = tabs.map(() => ({ last: 0, back: 0, between: 0, shown: 0 }));
  go(ARMED - 0.3, true, () => tabs.forEach(({ session }, i) => {
    const p = session!.world.players[k.id];
    const s = seen[i];
    if (p.under < s.last - 0.001) s.back++;
    if (p.under > 0 && p.under < STANDS && Math.min(dist(p, from), dist(p, to)) > 0.8) s.between++;
    // The leap itself, while some of him still shows.
    if (s.last > 0 && s.last < STANDS && dist(p, from) > 1 !== s.shown > 0) { s.shown = 1; if (sunk(p.under) < 0.95) s.between += 100; }
    s.last = p.under;
  }));
  for (const s of seen) expect(s).toMatchObject({ back: 0, between: 0, shown: 1 });
  expect(k.swings).toBe(swings);
  go(1);
  for (const { session } of tabs) expect(session!.world.players[k.id].under).toBe(0);
  go(1.5);
  for (const { session } of tabs) expect(dist(session!.world.players[k.id], k)).toBeLessThan(0.6);
}, 30_000);
