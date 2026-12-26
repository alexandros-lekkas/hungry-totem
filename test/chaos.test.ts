/** The night of everything: one trick after another, never two loud things at once, and a match that still ends. */
import { beforeAll, describe, expect, it } from 'vitest';
import { wanted } from '../src/audio';
import { nightOf, card } from '../src/deck';
import { cleanInfo, packFrame, packInfo, unpackFrame } from '../src/net/wire';
import { HostSession } from '../src/net/session';
import { Emote } from '../src/sim/emotes';
import { HIMSELF, POSED, SUNK, UNSEEN } from '../src/sim/gimmick';
import { Game, ON_GROUND, TICK, type GameEvent } from '../src/sim/game';
import { LOCKED, PLACES, dist } from '../src/sim/island';
import { physicsReady } from '../src/sim/physics';
import { loadGame, saveGame } from '../src/sim/save';
import { twistOf } from '../src/sim/twists';
import { made, type Chaos, type Trick } from '../src/sim/twists/chaos';
import { heard, meadow, moveTo, people, run } from './play';

beforeAll(() => physicsReady);

/** Past the opening, everybody awake. P0 is the killer. */
function night(n = 5, seed = 1): Game {
  const host = new HostSession(people(n), new Map(), 0, seed, () => undefined, LOCKED + seed, undefined, undefined, undefined, undefined, 'chaos').kegs(false);
  const { game } = host;
  Object.assign(game.world, { phase: 'play', killerWait: 0, time: 10 });
  return game;
}
const chaos = (g: Game) => g.world.twist as Chaos;
/** The next trick is this one, and it happens now. */
function play(g: Game, trick: Trick): void {
  const { mischief } = (g as any).twists;
  Object.assign(mischief, { trick, laughed: g.world.time - 3.1, loud: g.world.time - 9, next: 1 });
  run(g, TICK);
  expect(chaos(g).what).toBe(trick);
}

describe('the night of everything', () => {
  it('has a boar, a crate, a locked house and kegs, and says so', () => {
    const { world } = night();
    expect(twistOf(world, 'beast')).toBeDefined();
    expect(twistOf(world, 'drop')).toBeDefined();
    expect(twistOf(world, 'rowboat')).toBeUndefined();
    expect(world.vaults!.length).toBeGreaterThan(0);
    expect(world.kegs!.filter((k) => !k.gone).length).toBeGreaterThan(2);
    expect(nightOf(world)).toBe('chaos');
    expect(card('chaos')).toMatchObject({ on: false, host: true });
  });

  it('gets through to a guest', () => {
    const { world } = night();
    expect(cleanInfo(packInfo(world))).toBeTruthy();
    expect(unpackFrame(packFrame(world, 1), packInfo(world)).twist).toEqual(world.twist);
  });

  it('has the sounds of the crate, the boar and the kegs made as well as its own', () => {
    const { world } = night();
    expect(wanted(world, world.players[1])).toEqual(expect.arrayContaining(['chaos', 'airdrop', 'beast', 'blast']));
  });

  it('rains coconuts, and they hit', () => {
    const g = night();
    const lie = () => g.world.items.filter((i) => i.kind === 'coconut' && i.holder === ON_GROUND).length;
    const before = lie();
    play(g, 'nuts');
    expect(lie()).toBeGreaterThan(before + 5);
    let limp = 0;
    for (let i = 0; i < 180; i++) { g.step(); limp = Math.max(limp, g.world.players.filter((p) => p.limp > 0 || p.stun > 0).length); }
    expect(limp).toBeGreaterThan(1);
    expect(g.world.players.every((p) => p.hp === 3)).toBe(true);
  });

  it('drops burning kegs one after the other, and they can come again', () => {
    const g = night();
    for (let round = 0; round < 2; round++) {
      play(g, 'kegs');
      const bangs: number[] = [];
      for (let i = 0; i < 60 * 13; i++) {
        g.events.length = 0;
        g.step();
        if (g.events.some((e: GameEvent) => e.type === 'blast')) bangs.push(g.world.time);
      }
      expect(bangs.length).toBeGreaterThan(1);
    }
    expect(g.world.players.every((p) => p.hp > 0)).toBe(true);
  });

  it('has them hop, all of them', () => {
    const g = night();
    play(g, 'hop');
    run(g, 0.3);
    expect(g.world.players.every((p) => p.limp > 0)).toBe(true);
  });

  it('changes places, and nobody is lost or doubled', () => {
    const g = night();
    const at = g.world.players.map((p) => ({ x: p.x, z: p.z }));
    play(g, 'swap');
    const now = g.world.players;
    now.forEach((p, i) => expect(dist(p, at[i])).toBeGreaterThan(0.5));
    for (const o of at) expect(now.filter((p) => dist(p, o) < 0.3).length).toBeGreaterThan(0);
  });

  it('makes everybody dance, him too, and lets go of them', () => {
    const g = night();
    play(g, 'dance');
    for (const p of g.world.players) expect([p.emote, made(g.world, p)]).toEqual([Emote.dance, true]);
    const [killer] = g.world.players;
    const from = { x: killer.x, z: killer.z };
    run(g, 1.5, () => ({ mz: 1, act: true }));
    expect(killer.emote).toBe(Emote.dance);
    expect(killer.windup).toBe(0);
    expect(dist(killer, from)).toBeLessThan(0.3);
    run(g, 2.5);
    expect(g.world.players.some((p) => p.emote)).toBe(false);
  });

  it('leaves a held killer alone: then nobody dances', () => {
    const g = night();
    g.world.players[0].limp = 5;
    expect((g as any).twists && (() => { const { mischief } = (g as any).twists; Object.assign(mischief, { trick: 'dance', laughed: g.world.time - 3.1, loud: 0, next: 1 }); g.step(); return chaos(g).what; })()).toBe('');
  });

  it('laughs before each, with three seconds between loud things, something new every half a minute', () => {
    const g = night();
    const tricks: { at: number; what: string }[] = [];
    const laughs: number[] = [];
    let n = 0;
    while (g.world.time < 300 && g.world.phase === 'play') {
      g.events.length = 0;
      run(g, TICK);
      for (const p of g.world.players) p.hp = 3;
      if (heard(g, 'laugh')) laughs.push(g.world.time);
      if (chaos(g).n > n) { n = chaos(g).n; tricks.push({ at: g.world.time, what: chaos(g).what }); }
    }
    expect(tricks.length).toBeGreaterThan(5);
    const lands = twistOf(g.world, 'drop')!.lands;
    const news = [...tricks.map((t) => t.at), lands].sort((a, b) => a - b);
    for (let i = 1; i < news.length; i++) expect(news[i] - news[i - 1]).toBeLessThan(55);
    for (const { at } of tricks) expect(laughs.some((l) => at - l > 2.9 && at - l < 12)).toBe(true);
    for (let i = 1; i < tricks.length; i++) expect(tricks[i].what).not.toBe(tricks[i - 1].what);
    // None twice before the others have had their turn. The boar may be too far from everybody.
    expect(new Set(tricks.slice(0, 5).map((t) => t.what)).size).toBeGreaterThan(3);
  });

  it('hears a keg go off, and leaves it its three seconds', () => {
    const g = night();
    const { mischief } = (g as any).twists;
    Object.assign(mischief, { trick: 'hop', laughed: g.world.time - 2.8, loud: 0, next: 1 });
    Object.assign(g.world.kegs!.find((k) => !k.gone)!, { lit: g.world.time, end: g.world.time + TICK });
    let bang = 0;
    for (let i = 0; i < 60 * 8 && !chaos(g).n; i++) {
      // As the host does it: what one tick has said is gone in the next.
      g.events = [];
      g.step();
      if (g.events.some((e: GameEvent) => e.type === 'blast')) bang = g.world.time;
    }
    expect(bang).toBeGreaterThan(0);
    expect(chaos(g).what).toBe('hop');
    expect(g.world.time - bang).toBeGreaterThan(2.9);
  });

  it.each([[SUNK, 0], [UNSEEN, 0], [POSED, 0], [HIMSELF, 0.5]])('does nothing where he hides (%i, %d)', (guise, under) => {
    for (const trick of ['nuts', 'hop', 'kegs', 'swap'] as const) {
      const g = night(4);
      // He keeps the number that is put on him.
      g.world.killerLook = 'clown';
      const [him, ...rest] = g.world.players;
      // Far from everybody, so that whatever happens there happens because of him.
      const o = meadow();
      moveTo(him, o.x, o.z);
      const away = [...PLACES].sort((a, b) => dist(b, o) - dist(a, o))[0];
      rest.forEach((p, i) => moveTo(p, away.x + i * 1.5, away.z));
      run(g, 0.5);
      Object.assign(him, { guise, under });
      const spot = { x: him.x, z: him.z };
      const { mischief } = (g as any).twists;
      Object.assign(mischief, { trick, laughed: g.world.time - 3.1, loud: g.world.time - 9, next: 1 });
      g.events.length = 0;
      const before = g.world.items.filter((i) => i.kind === 'coconut' && i.holder === ON_GROUND && dist(i, spot) < 9).length;
      for (let i = 0; i < 60 * 9; i++) {
        Object.assign(him, { guise, under });
        g.step();
        expect(dist(him, spot)).toBeLessThan(1);
        for (const n of g.world.kegs!) if (n.lit) expect(dist(g.world.props[n.prop], spot)).toBeGreaterThan(9);
      }
      expect(chaos(g).what).toBe(trick);
      expect(g.world.items.filter((i) => i.kind === 'coconut' && i.holder === ON_GROUND && dist(i, spot) < 9).length).toBe(before);
      expect(g.events.filter((e) => e.type === 'sound' && ['jolt', 'poof'].includes(e.name) && dist(e, spot) < 9)).toEqual([]);
    }
  });

  it('is quiet once the boat is leaving', () => {
    const g = night();
    g.world.sailing = 30;
    Object.assign((g as any).twists.mischief, { next: 1 });
    run(g, 6);
    expect(chaos(g).n).toBe(0);
  });

  it('goes on after a change of host', () => {
    const g = night();
    play(g, 'dance');
    const back = loadGame(saveGame(g));
    expect(back.world.twist).toEqual(g.world.twist);
    run(back, 5);
    expect(back.world.players.some((p) => p.emote)).toBe(false);
  });
});
