/** What the big choices cost: the offer, the debt, the mark, the way back, and the loyal ones (docs/hill-climb/weight.md). */
import { beforeAll, describe, expect, it } from 'vitest';
import { packFrame, packInfo, mayHear } from '../src/net/wire';
import { GONE, IN_BOAT, ON_GROUND, TICK, didWin, idleInput, type Game, type GameEvent, type Input, type Player } from '../src/sim/game';
import { BOAT, HELM, PIER_SIZE, dist } from '../src/sim/island';
import { physicsReady } from '../src/sim/physics';
import { loadGame, saveGame } from '../src/sim/save';
import { calm } from '../src/sim/minder';
import { ownOffer } from '../src/sim/offer';
import { DEAF, Deal, FLARE, GRACE, OFFER_TIME, cryAt } from '../src/sim/weight';
import { LONG, botMatch, meadow, moveTo, run, started, tap } from './play';

beforeAll(() => physicsReady);

const board = (p: Player) => moveTo(p, HELM.x, HELM.z, PIER_SIZE.top + 0.3);
const fit = (game: Game, n = game.parts.length) => game.parts.slice(0, n).forEach((part) => {
  Object.assign(part, { holder: IN_BOAT, stuck: 0 });
  game.physics.takeItem(part.id);
});
/** P1 hurt and alone in a meadow, the killer asleep far away, everybody else together elsewhere. */
function night(n = 5, seed = 1): { game: Game; a: Player; b: Player; m: { x: number; z: number } } {
  const game = started(n, seed);
  const m = meadow();
  const [killer, a, b, ...rest] = game.world.players;
  Object.assign(killer, { stun: 999 });
  game.world.killerWait = 999;
  // Far out, so that nothing here is near him.
  moveTo(killer, m.x > 0 ? m.x - 70 : m.x + 70, m.z);
  moveTo(a, m.x, m.z);
  a.hp = 1;
  a.lantern = false;
  for (const p of [b, ...rest]) moveTo(p, m.x + 3 + p.id, m.z + 5);
  game.world.time = 61;
  return { game, a, b, m };
}
const ask = (game: Game) => run(game, DEAF + 0.1);
const signed = (seed = 1) => {
  const all = night(5, seed);
  ask(all.game);
  tap(all.game, 1, { feed: true });
  expect(all.a.role).toBe('traitor');
  // Not by pressing it twice.
  tap(all.game, 1, { feed: true });
  expect(all.game.weight.acts).toEqual([]);
  all.a.trick = 0;
  return all;
};

describe('the offer', () => {
  it('goes to whoever hurts most, and nobody is the traitor before it', () => {
    const { game, a } = night();
    expect(game.world.players.some((p) => p.role === 'traitor')).toBe(false);
    run(game, 0.1);
    expect(game.world.players.map((p) => p.deal)).toEqual([0, Deal.asked, 0, 0, 0]);
    expect(a.dealTime).toBeGreaterThan(OFFER_TIME - 1);
  });

  it('is not made to the healthy, beside the killer, too early, or with too few friends left', () => {
    const cases: ((g: Game, a: Player) => void)[] = [
      (_g, a) => (a.hp = 3),
      (g, a) => moveTo(g.killer!, a.x + 8, a.z),
      (g) => (g.world.time = 40),
      (g) => g.world.players.slice(3).forEach((p) => (p.status = 'ghost')),
    ];
    for (const change of cases) {
      const { game, a } = night();
      change(game, a);
      run(game, 1);
      expect(game.world.players.every((p) => p.deal === 0)).toBe(true);
    }
  });

  it('is never answered for somebody who is away', () => {
    const { game, a } = night();
    run(game, 0.1);
    const keys = () => ({ ...idleInput(0), feed: true, tapUse: true });
    expect(calm(game.world, a, 0, keys())).toMatchObject({ feed: false, tapUse: false });
    a.deal = Deal.none;
    expect(calm(game.world, a, 0, keys())).toMatchObject({ feed: true, tapUse: true });
  });

  it('cannot be signed by accident, and F does nothing else meanwhile', () => {
    const { game, a } = night();
    a.food = 2;
    run(game, 0.2);
    tap(game, 1, { feed: true });
    expect([a.role, a.food, a.deal]).toEqual(['survivor', 2, Deal.asked]);
  });

  it('yes: a heart, breath that does not end, and a debt', () => {
    const { game, a } = signed();
    expect([a.hp, a.deal]).toEqual([2, Deal.tell]);
    expect(a.grace).toBeGreaterThan(GRACE - 1);
    run(game, 8, (id) => (id === 1 ? { sprint: true, mx: Math.sin(game.world.time), mz: Math.cos(game.world.time) } : {}));
    expect(a.stamina).toBeGreaterThan(95);
  });

  it('no: the same heart, no debt, and never again', () => {
    const { game, a } = night();
    ask(game);
    tap(game, 1, { tapUse: true });
    expect([a.role, a.hp, a.deal, a.grace]).toEqual(['survivor', 2, 0, 0]);
    a.hp = 1;
    run(game, 21);
    expect(a.deal).toBe(0);
  });

  it('silence: it asks once more, and then somebody else', () => {
    const { game, a, b } = night();
    run(game, OFFER_TIME + 0.5);
    expect([a.role, a.deal, a.hp]).toEqual(['survivor', 0, 1]);
    run(game, 21);
    expect(a.deal).toBe(Deal.asked);
    run(game, OFFER_TIME);
    b.hp = 1;
    run(game, 21);
    expect([a.deal, b.deal]).toEqual([0, Deal.asked]);
  });

  it('looks the same from outside, yes or no', () => {
    const after = (keys: Partial<Input>) => {
      const { game } = night();
      ask(game);
      game.events = [];
      tap(game, 1, keys);
      const heard = game.events.filter((e) => mayHear(e, game.world.players[2], game.world));
      return JSON.stringify([packFrame(game.world, 2), packInfo(game.world), heard]);
    };
    const yes = after({ feed: true });
    const no = after({ tapUse: true });
    expect(yes).toBe(no);
    expect(yes).not.toBe(after({}));
  });

  it('is told to that player alone', () => {
    const seen = (viewer: number, hurt: boolean) => {
      const { game, a } = night();
      if (!hurt) a.deal = 0;
      run(game, 0.5);
      if (!hurt) Object.assign(a, { deal: 0, dealTime: 0 });
      return JSON.stringify(packFrame(game.world, viewer));
    };
    for (const viewer of [0, 2, 3]) expect(seen(viewer, true)).toBe(seen(viewer, false));
    expect(seen(1, true)).not.toBe(seen(1, false));
  });
});

describe('the killer', () => {
  it('is led to somebody else for a while, and not at the moment of the answer', () => {
    const { game, a, m } = signed();
    game.world.killerWait = 0;
    moveTo(game.killer!, m.x - 22, m.z);
    for (const p of game.world.players.slice(2)) moveTo(p, m.x + 45, m.z);
    const smells: { at: number; e: GameEvent & { type: 'ping' } }[] = [];
    const from = game.world.time;
    for (let t = 0; t < 26; t += 0.5) {
      game.events = [];
      a.hp = 3;
      run(game, 0.5);
      for (const e of game.events) if (e.type === 'ping' && e.why === 'reveal') smells.push({ at: game.world.time - from, e });
    }
    expect(smells.length).toBeGreaterThan(1);
    expect(smells[0].at).toBeGreaterThan(3);
    // A smell is up to ten metres off.
    for (const { e } of smells) expect(dist(e, a)).toBeGreaterThan(25);
  });
});

describe('the debt', () => {
  it('is paid with a friend, and doing more leaves a stronger mark', () => {
    const { game, a, b, m } = signed();
    moveTo(b, m.x + 4, m.z);
    tap(game, 1, { feed: true });
    run(game, 0.1);
    expect([a.deal, a.mark]).toEqual([Deal.paid, 2]);
    fit(game, 1);
    board(a);
    a.trick = 0;
    tap(game, 1, { feed: true });
    run(game, 0.1);
    expect([a.deal, a.mark]).toEqual([Deal.paid, 3]);
    expect(game.weight.acts.map((x) => x.what)).toEqual(['told', 'stole']);
  });

  it('with nobody near, F is a scream somewhere else: it pays nothing, marks nobody, and only the killer gets a tip', () => {
    const { game, a, b, m } = signed();
    for (const p of game.world.players.slice(2)) moveTo(p, m.x + 40 + p.id, m.z);
    const far = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => k * 0.785).find((aim) => cryAt({ ...a, aim }))!;
    a.aim = far;
    expect(ownOffer(game.world, a)).toMatchObject({ key: 'F', does: 'scream', dark: true });
    const { mark, deal } = a;
    game.events = [];
    run(game, TICK, (id) => (id === 1 ? { feed: true } : {}));
    const heard = (p: Player) => game.events.filter((e) => (e.type === 'ping' || (e.type === 'sound' && e.name === 'down')) && mayHear(e, p, game.world)).map((e) => e.type);
    expect(heard(b)).toEqual(['sound']);
    expect(heard(game.killer!).sort()).toEqual(['ping', 'sound']);
    for (const e of game.events) if (e.type === 'ping') expect(dist(e, a)).toBeGreaterThan(20);
    expect([a.mark, a.deal, a.trick > 20]).toEqual([mark, deal, true]);
    expect(ownOffer(game.world, a)).toBeUndefined();
  });

  it('is paid with a part off the boat', () => {
    const { game, a } = signed();
    fit(game, 1);
    run(game, 0.1);
    expect(a.deal).toBe(Deal.steal);
    board(a);
    tap(game, 1, { feed: true });
    expect(a.deal).toBe(Deal.paid);
  });

  it('flares when it is put off too long', () => {
    const { game, a } = signed();
    let most = 0;
    Object.assign(game.weight, { late: 70 });
    for (let i = 0; i < 6; i++) {
      run(game, 1);
      most = Math.max(most, a.mark);
    }
    expect(most).toBe(FLARE);
  });

  it('stops the boat when it leaves without them, once a match', () => {
    const { game, a } = night();
    fit(game);
    game.world.sailing = 40;
    expect(dist(a, BOAT)).toBeGreaterThan(60);
    run(game, 0.1);
    expect(a.deal).toBe(Deal.left);
    ask(game);
    tap(game, 1, { feed: true });
    expect([game.world.sailing, game.world.engine, a.deal]).toEqual([0, 0, Deal.paid]);
    expect(game.weight.acts.map((x) => x.what)).toEqual(['stopped']);
    expect(game.boatReady()).toBe(true);
  });

  it('gives them away when a friend knocks them over after a deed, and not before', () => {
    const { game, a, b, m } = signed();
    const floor = () => {
      Object.assign(a, { limp: 0, safe: 0, stun: 0 });
      run(game, 2);
      for (let i = 0; i < 6; i++) {
        moveTo(a, m.x, m.z + 1);
        moveTo(b, m.x, m.z);
        b.aim = 0;
        run(game, TICK, (id) => (id === 2 ? { act: true } : {}));
        run(game, 0.4);
      }
    };
    floor();
    expect(a.caught).toBe(false);
    moveTo(b, m.x + 4, m.z);
    Object.assign(a, { limp: 0, stun: 0, trick: 0 });
    run(game, 2);
    tap(game, 1, { feed: true });
    expect(game.weight.acts.at(-1)?.what).toBe('told');
    floor();
    expect(a.caught).toBe(true);
  });
});

describe('the mark', () => {
  it('comes to loyal people too, and wears off', () => {
    const { game, b, m } = night();
    const { totem } = game;
    game.world.players[1].hp = 3;
    game.physics.takeItem(totem.id);
    Object.assign(totem, { holder: b.id });
    b.carry = totem.id;
    run(game, 21);
    expect(b.mark).toBe(1);
    run(game, 26);
    expect(b.mark).toBe(2);
    b.carry = -1;
    Object.assign(totem, { holder: ON_GROUND, x: m.x + 30, z: m.z });
    run(game, 61);
    expect(b.mark).toBe(1);
  });
});

describe('the way back', () => {
  it('telling a friend costs a heart, flares, and ends the debt', () => {
    const { game, a, b, m } = signed();
    moveTo(b, m.x, m.z + 1.2);
    a.aim = a.yaw = 0;
    game.events = [];
    run(game, 2.2, (id) => (id === 1 ? { use: true } : {}));
    expect([a.role, a.hp, a.deal, a.mark]).toEqual(['survivor', 1, 0, FLARE]);
    expect(game.events.some((e) => e.type === 'ping' && e.why === 'reveal')).toBe(true);
    expect(game.weight.acts.at(-1)).toMatchObject({ what: 'confessed', by: 1, to: 2 });
    a.status = 'escaped';
    expect(didWin(a, game.world.players)).toBe(true);
  });

  it('with one heart left it puts them down, for the friend to decide', () => {
    const { game, a, b, m } = signed();
    a.hp = 1;
    moveTo(b, m.x, m.z + 1.2);
    a.aim = a.yaw = 0;
    run(game, 2.1, (id) => (id === 1 ? { use: true } : {}));
    expect([a.role, a.status]).toEqual(['survivor', 'down']);
    run(game, 4, (id) => (id === 2 ? { use: true } : {}));
    expect(a.status).toBe('up');
  });
});

describe('loyal choices', () => {
  it('a coconut thrown to a hurt friend heals them, and knocks nobody over', () => {
    const { game, a, b, m } = night();
    game.world.time = 30;
    moveTo(b, m.x, m.z - 4);
    Object.assign(b, { aim: 0, yaw: 0, food: 1 });
    // The one in their bag.
    game.world.items.find((i) => i.kind === 'coconut' && !i.fake)!.holder = GONE;
    run(game, 1.2, (id) => (id === 2 ? { yaw: 0, feed: b.food > 0 } : {}));
    expect([a.hp, a.limp, b.food]).toEqual([2, 0, 0]);
    expect(game.weight.acts).toMatchObject([{ what: 'gave', by: 2, to: 1 }]);
  });

  it('a rescue while the boat is running is worth two hearts', () => {
    for (const [sailing, hearts] of [[0, 1], [60, 2]]) {
      const { game, a, b, m } = night();
      game.world.time = 30;
      game.world.sailing = sailing;
      Object.assign(a, { status: 'down', hp: 0, bleed: 30 });
      moveTo(b, m.x + 1, m.z);
      run(game, 3.7, (id) => (id === 2 ? { use: true } : {}));
      expect([a.status, a.hp]).toEqual(['up', hearts]);
    }
  });

  it('leaving early is slower with a friend ashore, and is remembered', () => {
    const hurry = (ashore: boolean) => {
      const { game, a, b } = night();
      game.world.players.slice(2).forEach(board);
      if (!ashore) board(a);
      fit(game);
      game.world.sailing = 60;
      game.world.time = 30;
      run(game, 3, (id) => (id === b.id ? { use: true } : {}));
      return game;
    };
    const game = hurry(true);
    expect(game.world.sailing).toBeGreaterThan(45);
    game.world.sailing = 0.2;
    run(game, 1);
    expect(game.world.phase).toBe('over');
    expect(game.weight.acts.filter((x) => x.what === 'left')).toMatchObject([{ by: 2, to: 1 }]);
    expect(game.weight.letDown).toEqual([1]);
  });
});

describe('the end', () => {
  it('the totem takes whoever still owes it out of the boat', () => {
    const { game, a } = signed();
    game.world.players.slice(1).forEach(board);
    fit(game);
    game.world.sailing = 0.2;
    run(game, 1);
    expect(game.world.players.slice(1).map((p) => p.status)).toEqual(['ghost', 'escaped', 'escaped', 'escaped']);
    expect(game.weight.acts.at(-1)?.what).toBe('taken');
    expect(didWin(a, game.world.players)).toBe(false);
  });

  it('nothing says who paid before it is over', () => {
    const { game, a } = signed();
    run(game, 3);
    expect(a.paid).toBe(false);
  });

  it('a saved match goes on with the same debt', () => {
    const { game, a } = signed();
    const back = loadGame(JSON.parse(JSON.stringify(saveGame(game))));
    const p = back.world.players[1];
    expect([p.role, p.deal, p.hp]).toEqual([a.role, a.deal, a.hp]);
    run(back, 0.5);
    expect(p.deal).toBe(a.deal);
    expect(back.weight.acts).toEqual(game.weight.acts);
  });
});

it('computer players answer, and matches end', () => {
  for (const seed of LONG ? [1, 2, 3, 4, 5, 6, 7, 8] : [3]) {
    const { over, log } = botMatch(seed);
    expect(over, log).toBe(true);
  }
});
