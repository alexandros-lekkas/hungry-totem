/** The match a leaving host hands to a friend. It may be anything, and the friend's page has to run it. */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { base64, squeeze, unbase64, unsqueeze } from '../src/net/heir';
import { cut } from '../src/net/parts';
import { HostSession } from '../src/net/session';
import { isHonest } from '../src/net/wire';
import { Game, idleInput } from '../src/sim/game';
import { physicsReady } from '../src/sim/physics';
import { loadGame, saveGame } from '../src/sim/save';
import { Browser, FakeNet, run } from './fakenet';
import { people, sameLuck } from './play';
import { sealed } from './sealing';

vi.mock('../src/net/heir', async (heir) => (await import('./sealing')).watched(heir));
beforeAll(() => physicsReady);

const world = (s: any) => s.table[s.parts[''].world[1]][1];
const rows = (s: any, kind: string): any[] => s.table[world(s)[kind][1]][1].map((r: any) => s.table[r[1]][1]);
const odd: Record<string, (s: any) => void> = {
  'no locks but a number': (s) => (world(s).vaults = 5),
  'no kegs but a number': (s) => (world(s).kegs = 5),
  'no nests': (s) => (world(s).nests = null),
  'a killer there is not': (s) => (world(s).killerLook = 'x'),
  'time in words': (s) => (world(s).time = 'x'),
  'somebody nowhere': (s) => (rows(s, 'players')[1].x = ['n', 'NaN']),
  'somebody without a turn': (s) => (rows(s, 'players')[1].q = null),
  'a thing without a name': (s) => (rows(s, 'items')[1].kind = 5),
  'rules made of nothing': (s) => { for (const [name, part] of Object.entries<any>(s.parts)) if (name) for (const key of Object.keys(part)) part[key] = null; },
  'a crowd': (s) => { const list = s.table[world(s).players[1]][1]; while (list.length < 20000) list.push(list[1]); },
  'things without end': (s) => { const list = s.table[world(s).items[1]][1]; while (list.length < 20000) list.push(list[1]); },
};

describe('a match handed over', () => {
  const text = () => { const game = new Game(people(4), 2); const t = JSON.stringify(saveGame(game)); game.physics.free(); return t; };

  it('is refused when it is none, at once', () => {
    const good = text();
    for (const [name, spoil] of Object.entries(odd)) {
      const saved = JSON.parse(good);
      spoil(saved);
      expect(() => loadGame(saved, undefined, isHonest), name).toThrow();
    }
    const host = new HostSession(loadGame(JSON.parse(good), undefined, isHonest), new Map([['a', 2]]), 1, 0, () => undefined);
    for (let i = 0; i < 60; i++) host.tick(idleInput());
    host.end();
  });

  it('holds nobody a million metres off', () => {
    const saved = JSON.parse(text());
    rows(saved, 'players')[1].x = 1e12;
    const game = loadGame(saved, undefined, isHonest);
    expect(game.world.players[1].x).toBe(2000);
    game.physics.free();
  });
});

describe('a friend who is handed nonsense', () => {
  beforeEach(() => { sameLuck(); vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout', 'Date'] }); });
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

  it('goes on with the match as they saw it', async () => {
    const net = new FakeNet({ delay: 20 });
    const [host, ann, bob] = [new Browser(net, 'ABCDE', true, 'Host'), new Browser(net, 'ABCDE', false, 'Ann'), new Browser(net, 'ABCDE', false, 'Bob')];
    run([host, ann, bob], 1);
    host.lobby.start(5);
    run([host, ann, bob], 1);
    Object.assign(host.host.game.world, { phase: 'play', killerWait: 0 });
    run([host, ann, bob], 1);
    const [seat, time] = [ann.guest.me, ann.guest.world.time];
    const pack = JSON.parse(host.lobby.pack()!);
    odd['no locks but a number'](pack.match.game);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const data = base64(await squeeze(JSON.stringify(pack)));
    expect(await unsqueeze(unbase64(data))).toContain('"vaults":5');
    // What handOver does, with another pack.
    for (const part of cut(data)!) (host.lobby as unknown as { tell(peer: string, message: object): void }).tell('Ann', { t: 'yours', ...part });
    host.lobby.close('', true);
    host.session = undefined;
    // Unpacking takes real time, whatever the pretend clock says.
    for (let i = 0; i < 60; i++) { run([ann, bob], 0.1); await sealed(); }
    expect(ann.lobby.hosting).toBe(true);
    expect(ann.session).toBeInstanceOf(HostSession);
    expect(ann.session!.me).toBe(seat);
    expect(ann.session!.world.time).toBeGreaterThan(time + 2);
    // And the other friend is in it again.
    expect(bob.session!.world.time).toBeGreaterThan(time + 2);
    expect(bob.guest.silence).toBeLessThan(1);
    ann.lobby.close();
    bob.lobby.close();
  });
});
