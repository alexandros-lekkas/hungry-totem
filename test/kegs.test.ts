/** Who gets powder kegs: everybody, from the third match somebody plays. In a real room, on the fake line. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Lobby, type Member } from '../src/net/lobby';
import type { HostSession, Session } from '../src/net/session';
import { booming, nightOver, toBang } from '../src/nights';
import { setMovable } from '../src/sim/island';
import { propSolids } from '../src/sim/props';
import { idleInput } from '../src/sim/game';
import { FakeNet } from './fakenet';
import { sameLuck } from './play';

const wait = setTimeout;
beforeEach(() => void (sameLuck(), vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout', 'Date'] })));
afterEach(() => void (vi.useRealTimers(), vi.unstubAllGlobals()));

describe('booming', () => {
  it('spares whoever has seen fewer than two matches end', () => {
    expect(booming([0, 0])).toBe(true);
    expect(booming([1, 0])).toBe(false);
    expect(booming([2])).toBe(false);
    expect(booming([0, 0, 2])).toBe(false);
  });

  it('counts matches in this browser, and a browser that keeps nothing is always new', () => {
    expect(booming([toBang()])).toBe(false);
    const kept = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) });
    expect(booming([toBang()])).toBe(false);
    nightOver();
    expect(booming([toBang()])).toBe(false);
    nightOver();
    expect(booming([toBang()])).toBe(true);
  });

  it('can be asked for in the address', () => {
    vi.stubGlobal('location', { search: '?test&boom' });
    expect(booming([2])).toBe(true);
  });
});

/** Two people in a room, and what each of them gets in the matches that follow. */
async function room(guest: Partial<Member>, host: Partial<Member> = {}) {
  const net = new FakeNet();
  const sessions: Record<string, Session | undefined> = {};
  const open = (name: string, hosting: boolean, more: Partial<Member>) => new Lobby('ABCDE', hosting, { name, look: 1, ...more }, {
    members: () => undefined, start: (s) => { sessions[name] = s; }, closed: () => undefined, waiting: () => undefined,
  }, net.join(name), `key-${name}`);
  const pass = async (seconds: number) => {
    for (let t = 0; t < seconds; t += 0.05) {
      vi.advanceTimersByTime(50);
      for (const s of Object.values(sessions)) for (let i = 0; s && i < 3; i++) s.tick(idleInput());
      await new Promise<void>((done) => void wait(done, 0));
    }
  };
  const a = open('Host', true, host);
  const b = open('Guest', false, guest);
  await pass(2);
  const match = async () => {
    a.start(4);
    setMovable(propSolids((sessions.Host as HostSession).game.world.props));
    await pass(1);
    return [sessions.Host!.world.kegs?.length ?? 0, sessions.Guest!.world.kegs?.length ?? 0];
  };
  return { match, close: () => (b.close(''), a.close('')) };
}

describe('a room', () => {
  it('has kegs when everybody knows the game, the same for both', async () => {
    const r = await room({});
    const [host, guest] = await r.match();
    expect(host).toBeGreaterThan(2);
    expect(guest).toBe(host);
    r.close();
  });

  it('has none in the first two matches of a friend, and has them in the third', async () => {
    const r = await room({ fresh: 1, quiet: 2 });
    expect(await r.match()).toEqual([0, 0]);
    expect(await r.match()).toEqual([0, 0]);
    const [host, guest] = await r.match();
    expect(host).toBeGreaterThan(2);
    expect(guest).toBe(host);
    r.close();
  });

  it('has none in the second match of the host either', async () => {
    const r = await room({}, { quiet: 1 });
    expect(await r.match()).toEqual([0, 0]);
    r.close();
  });
});
