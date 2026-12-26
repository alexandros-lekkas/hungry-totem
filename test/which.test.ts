/** The host picks which killer comes. Who plays him stays a secret, and without a choice nothing is other than before. */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import house from '../src/house.ts?raw';
import { cleanRules, isPlain, keepRules, keptRules, sameRules } from '../src/rules';
import { Game, type KillerLook, type Seat } from '../src/sim/game';
import { physicsReady } from '../src/sim/physics';
import { Browser, FakeNet, run } from './fakenet';
import { sameLuck } from './play';

beforeAll(() => physicsReady);
beforeEach(() => void (sameLuck(), vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout', 'Date'] })));
afterEach(() => void vi.useRealTimers());

const ALL: KillerLook[] = ['fisherman', 'clown', 'hermit', 'junkman'];
const seats = (fresh?: number): Seat[] => ['Ana', 'Ben', 'Cleo', 'Dora', 'Emil'].map((name, look) => ({ name, look, bot: look > 1, ...(fresh && !look ? { fresh } : {}) }));
const made = (seed: number, killer?: KillerLook, fresh?: number) => new Game(seats(fresh), seed, 4, undefined, undefined, undefined, false, undefined, killer).world;

let rooms = 0;
function room(guests: number) {
  const net = new FakeNet(), code = `WHCH${String.fromCharCode(65 + rooms++)}`;
  const all = ['Host', ...Array.from({ length: guests }, (_, i) => `G${i + 1}`)].map((name, i) => new Browser(net, code, !i, name));
  run(all, 1);
  all[0].lobby.prepare(5);
  return { net, all, host: all[0] };
}
function begin(all: Browser[]) {
  all[0].lobby.start(5);
  run(all, 0.5);
  return all[0].host.world;
}

describe('in the match', () => {
  it('the one asked for comes, and nothing else on the island is other than by luck', () => {
    for (const seed of [3, 11]) {
      const luck = made(seed);
      for (const killer of ALL) {
        const { killerLook, ...rest } = made(seed, killer);
        expect(killerLook).toBe(killer);
        expect({ ...rest, killerLook: luck.killerLook }).toEqual(luck);
      }
    }
  });
  it('by luck all four come, and to somebody new never the Junkman', () => {
    const luck = (fresh?: number) => new Set(Array.from({ length: 24 }, (_, seed) => new Game(seats(fresh), seed + 1, 4, undefined, undefined, undefined, true).world.killerLook));
    expect([...luck()].sort()).toEqual([...ALL].sort());
    expect(luck(1)).not.toContain('junkman');
  });
  it('asked for, he comes to somebody new as well', () => expect(made(5, 'junkman', 1).killerLook).toBe('junkman'));
  it('a duel keeps its own', () => {
    const duel = { round: 0 } as never;
    const by = (killer?: KillerLook) => new Game(seats().slice(0, 2), 5, 4, undefined, undefined, undefined, false, duel, killer).world.killerLook;
    expect(by('clown')).toBe(by());
  });
});

describe('in a room', () => {
  it.each(ALL)('%s: everybody hears which one, he comes, and again in the next match', (killer) => {
    const { all, host } = room(2);
    host.lobby.choose({ killer });
    run(all, 0.5);
    expect(all.slice(1).map((b) => b.lobby.rules)).toEqual([{ killer }, { killer }]);
    for (let i = 0; i < 2; i++) {
      expect(begin(all).killerLook).toBe(killer);
      expect(all.slice(1).map((b) => b.session?.world.killerLook)).toEqual([killer, killer]);
      host.lobby.finish();
      run(all, 0.5);
    }
  });
  it.each(['chaos', 'boar', 'crate', 'balloon', 'drums'] as const)('together with a night: %s', (night) => {
    const { all, host } = room(4);
    host.lobby.choose({ killer: 'junkman', night });
    expect(begin(all).killerLook).toBe('junkman');
  });
  it('who hunts is said to nobody, also when both are chosen', () => {
    const { net, all, host } = room(2);
    run(all, 0.5);
    net.keep = true;
    /** What is sent when a killer is asked for, with this one picked to play him. */
    const heard = (who?: number) => {
      host.lobby.choose({});
      run(all, 0.5);
      const from = net.log.length;
      host.lobby.pick(who);
      host.lobby.choose({ killer: 'hermit' });
      run(all, 0.5);
      return net.log.slice(from).filter((m) => (m.message as { t?: string }).t === 'lobby').map((m) => [m.to, m.message]);
    };
    const [nobody, first, second] = [heard(), heard(1), heard(2)];
    expect(nobody.length).toBeGreaterThan(0);
    expect(first).toEqual(nobody);
    expect(second).toEqual(nobody);
    begin(all);
    expect(host.host.game.killer!.id).toBe(2);
  });
});

it('whatever is no killer is luck, and one is kept like the other rules', () => {
  for (const killer of ['Clown', 'toString', '__proto__', '', 0, 3, null, true, {}, ['clown'], 'traitor', '<b>']) {
    expect(cleanRules({ killer })).toEqual({});
    expect(cleanRules({ killer, bots: 2 })).toEqual({ bots: 2 });
  }
  const memory = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => memory.get(k) ?? null, setItem: (k: string, v: string) => void memory.set(k, v), removeItem: (k: string) => void memory.delete(k) });
  for (const killer of ALL) {
    keepRules({ killer });
    expect(keptRules()).toEqual({ killer });
    expect(isPlain({ killer })).toBe(false);
    expect(sameRules({ killer }, {})).toBe(false);
  }
  vi.unstubAllGlobals();
});

it('the board has a name and a line for each of them', () => {
  for (const killer of ALL) expect(house).toMatch(new RegExp(`^  ${killer}: \\['${killer[0].toUpperCase()}${killer.slice(1)}', '`, 'm'));
});
