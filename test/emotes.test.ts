/** Emotes: sent, seen by everybody, ended by whatever happens, never a flood, and never a word about roles. */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { EMOTES, EMOTE_PAUSE, EMOTE_TIME, Emote } from '../src/sim/emotes';
import { Game, idleInput, type Input, type Player, type World } from '../src/sim/game';
import { Manners } from '../src/sim/manners';
import { packInput, unpackInput } from '../src/net/wire';
import { physicsReady } from '../src/sim/physics';
import { Browser, FakeNet, run as runAll } from './fakenet';
import { meadow, moveTo, run, started, tap } from './play';

beforeAll(() => physicsReady);

describe('one emote', () => {
  /** P1 on open ground, everybody else far off. */
  function stage(role: Player['role'] = 'survivor'): { game: Game; p: Player } {
    const game = started(4);
    const spot = meadow();
    const p = game.world.players[1];
    game.world.players.forEach((q, i) => moveTo(q, spot.x + (i === 1 ? 0 : 60 + i * 3), spot.z));
    const killer = game.killer!;
    killer.stun = 1e5;
    if (role === 'killer') killer.role = 'survivor';
    p.role = role;
    run(game, 0.5);
    return { game, p };
  }

  it('starts, runs its time and is over', () => {
    const { game, p } = stage();
    for (let n = 1; n < Emote.own; n++) {
      tap(game, 1, { emote: n });
      expect(p.emote, EMOTES[n - 1]).toBe(n);
      const long = EMOTE_TIME[n];
      run(game, Math.min(long, 9) - 0.2);
      expect(p.emote, EMOTES[n - 1]).toBe(n);
      if (long === Infinity) tap(game, 1, { emote: n });
      else run(game, 0.3);
      expect(p.emote, EMOTES[n - 1]).toBe(0);
      run(game, 1.2);
    }
  });

  const ends: [string, Partial<Input>][] = [['walking', { mx: 1 }], ['jumping', { jump: true }], ['hitting', { act: true }], ['holding on', { grab: true }], ['using', { use: true }]];
  it.each(ends)('ends at once by %s', (_, keys) => {
    const { game, p } = stage();
    for (const n of [Emote.wave, Emote.sit, Emote.dance]) {
      run(game, 1.5);
      tap(game, 1, { emote: n });
      run(game, 0.3);
      expect(p.emote).toBe(n);
      tap(game, 1, keys);
      expect(p.emote).toBe(0);
      run(game, 1);
    }
  });

  it('ends when somebody hits you, holds you, ties you or knocks you over', () => {
    const { game, p } = stage();
    const blows: [string, () => void, () => void][] = [
      ['hit', () => (p.hp -= 1), () => (p.hp = 3)],
      ['held', () => (p.heldBy = 2), () => (p.heldBy = -1)],
      ['snared', () => (p.snared = 3), () => (p.snared = 0)],
      ['down', () => (p.status = 'down'), () => (p.status = 'up')],
      ['stunned', () => (p.stun = 1), () => (p.stun = 0)],
    ];
    for (const [name, blow, heal] of blows) {
      p.emote = 0;
      run(game, 1.5);
      tap(game, 1, { emote: Emote.dance });
      expect(p.emote, name).toBe(Emote.dance);
      blow();
      game.step();
      expect(p.emote, name).toBe(0);
      heal();
    }
  });

  it('cannot be started while running, carrying or hiding', () => {
    const { game, p } = stage();
    run(game, 1, (id) => (id === 1 ? { mz: 1, sprint: true, emote: Emote.wave } : {}));
    expect(p.emote).toBe(0);
    run(game, 1.5);
    p.hiding = 0;
    game.drive(p, { ...idleInput(p.aim), emote: Emote.wave });
    expect(p.emote).toBe(0);
  });

  it('leaves a pause however fast the key is pressed', () => {
    const { game, p } = stage();
    let starts = 0;
    let last = 0;
    let n = 0;
    run(game, 10, (id) => {
      if (id !== 1) return {};
      if (p.emote && p.emote !== last) starts++;
      last = p.emote;
      return { emote: (n++ % 5) + 1 };
    });
    expect(starts).toBeGreaterThan(3);
    expect(starts).toBeLessThanOrEqual(10 / EMOTE_PAUSE + 1);
  });

  it('keeps the ninth for the killer, and takes no nonsense', () => {
    for (const role of ['survivor', 'traitor'] as const) {
      const { game, p } = stage(role);
      for (const bad of [Emote.own, 10, -1, 0.4, NaN, 1e9]) {
        tap(game, 1, { emote: bad });
        run(game, 0.2);
        expect(p.emote, `${role} ${bad}`).toBe(0);
      }
    }
    const { game, p } = stage('killer');
    tap(game, 1, { emote: Emote.own });
    expect(p.emote).toBe(Emote.own);
  });

  it('fits into the keys next to everything else', () => {
    for (let n = 0; n <= Emote.own; n++) {
      const input = { ...idleInput(1), mx: 0.5, act: true, lantern: true, first: true, emote: n };
      const back = unpackInput(packInput(7, input));
      expect(back).toMatchObject({ act: true, lantern: true, jump: false, first: true, emote: n });
    }
  });
});

describe('nobody learns who the traitor is', () => {
  /** The same evening twice: the only difference is what the second player really is. */
  function evening(role: Player['role']): string {
    const game = started(4);
    const spot = meadow();
    game.world.players.forEach((q, i) => moveTo(q, spot.x + i * 2, spot.z + (i ? 0 : 40)));
    game.killer!.stun = 1e5;
    game.world.players[1].role = role;
    const seen: string[] = [];
    let t = 0;
    run(game, 14, (id) => {
      if (id !== 1) return {};
      const n = Math.floor(t++ / 45);
      seen.push(`${game.world.players[1].emote}/${game.world.players[1].tilt.toFixed(2)}`);
      return { emote: t % 45 === 1 ? (n % 10) + 1 : 0, pitch: 0.3 };
    });
    return seen.join();
  }
  it('emotes go the same way for a traitor and a survivor', () => {
    expect(evening('traitor')).toBe(evening('survivor'));
  });

  it('a computer traitor uses them exactly like a computer survivor', () => {
    const moves = (role: Player['role']) => {
      const game = started(4);
      const spot = meadow();
      const [killer, waver, bot] = game.world.players;
      moveTo(killer, spot.x + 17, spot.z);
      moveTo(waver, spot.x - 3, spot.z);
      moveTo(bot, spot.x + 1, spot.z);
      moveTo(game.world.players[3], spot.x, spot.z + 3);
      killer.stun = 1e5;
      bot.role = role;
      const manners = new Manners(5);
      const list: number[] = [];
      const view = game.world as World;
      run(game, 120, (id) => {
        if (id !== 2) return {};
        const input = manners.add(view, bot, idleInput(bot.aim));
        list.push(input.emote);
        return input;
      });
      return list;
    };
    const survivor = moves('survivor');
    expect(survivor.some((n) => n > 0)).toBe(true);
    expect(moves('traitor')).toEqual(survivor);
  });
});

describe('computer friends', () => {
  it('wave back at whoever waves at them, once', () => {
    const game = started(4);
    const spot = meadow();
    const [killer, me, bot, other] = game.world.players;
    moveTo(killer, spot.x + 90, spot.z);
    moveTo(me, spot.x, spot.z - 3);
    moveTo(bot, spot.x, spot.z + 3);
    moveTo(other, spot.x + 80, spot.z);
    killer.stun = 1e5;
    me.aim = me.yaw = 0;
    const manners = new Manners(3);
    let waved = 0;
    let was = 0;
    let t = 0;
    run(game, 6, (id) => {
      t++;
      if (id === 1) return { yaw: 0, emote: t < 5 ? Emote.wave : 0 };
      if (id !== 2) return {};
      if (bot.emote === Emote.wave && !was) waved++;
      was = bot.emote;
      return manners.add(game.world, bot, idleInput(bot.aim));
    });
    expect(waved).toBe(1);
  });
});

describe('between browsers', () => {
  beforeEach(() => void vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout', 'Date'] }));
  afterEach(() => void vi.useRealTimers());
  const room = () => {
    const net = new FakeNet({ delay: 40, jitter: 15, loss: 0.03 });
    const all = [new Browser(net, 'ABCDE', true, 'Host'), new Browser(net, 'ABCDE', false, 'G1'), new Browser(net, 'ABCDE', false, 'G2')];
    const heard = all.map((b) => {
      const list: string[] = [];
      (b.lobby as unknown as { on: { emote: (who: number, seat: number, n: number) => void } }).on.emote = (who, _seat, n) => void list.push(`${who}:${n}`);
      return list;
    });
    runAll(all, 1);
    return { net, all, heard };
  };

  it('a guest waves in a match and everybody sees it start and end', () => {
    const { all } = room();
    const [host, guest, third] = all;
    host.lobby.start(5);
    runAll(all, 1);
    const { game } = host.host;
    Object.assign(game.world, { phase: 'play', killerWait: 0 });
    game.world.players.forEach((p, i) => (p.role = i === 4 ? 'killer' : 'survivor'));
    game.killer!.stun = 1e5;
    runAll(all, 2);
    const me = guest.session!.me;
    let press = false;
    guest.press = () => { const now = press; press = false; return now ? { emote: Emote.wave } : {}; };
    press = true;
    runAll(all, 0.6);
    for (const b of all) expect(b.session!.world.players[me].emote, b.name).toBe(Emote.wave);
    // Walking off ends it, for everybody.
    guest.press = () => ({ mx: 1 });
    runAll(all, 0.6);
    for (const b of all) expect(b.session!.world.players[me].emote, b.name).toBe(0);
    expect(third.session!.me).not.toBe(me);
  });

  it('in the room the host passes it on, one a second, and only what exists', () => {
    const { all, heard } = room();
    const [host, guest] = all;
    expect(all.map((b) => b.lobby.me).sort()).toEqual([0, 1, 2]);
    expect(guest.members[guest.lobby.me].name).toBe('G1');
    const me = guest.lobby.me;
    guest.lobby.emote(Emote.dance);
    runAll(all, 0.4);
    expect(heard).toEqual([[`${me}:8`], [`${me}:8`], [`${me}:8`]]);
    for (let i = 0; i < 25; i++) guest.lobby.emote(1 + (i % 8));
    runAll(all, 0.4);
    for (const list of heard) expect(list).toHaveLength(1);
    runAll(all, 1);
    for (const bad of [0, 10, -1, 1.5, NaN, '3' as unknown as number]) { guest.lobby.emote(bad); runAll(all, 1.1); }
    for (const list of heard) expect(list).toHaveLength(1);
    host.lobby.emote(Emote.sit);
    runAll(all, 0.4);
    for (const list of heard) expect(list.at(-1)).toBe('0:7');
  });
});
