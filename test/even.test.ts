/** Whoever was sold or left behind last time is told by whom, may have him sent there, and the show says so (docs/hill-climb/weight.md). */
import { beforeAll, describe, expect, it } from 'vitest';
import { cleanWrongs } from '../src/net/lobby';
import { mayHear, packFrame } from '../src/net/wire';
import { Game, TICK, type GameEvent, type Player } from '../src/sim/game';
import { physicsReady } from '../src/sim/physics';
import { loadGame, saveGame } from '../src/sim/save';
import { DEAF, Deal, EVEN, GRACE, OFFER_TIME, type Act, type Grudge } from '../src/sim/weight';
import { revealOf } from '../src/show/awards';
import { meadow, moveTo, people, run, tap } from './play';

beforeAll(() => physicsReady);
type Tip = Extract<GameEvent, { type: 'tip' }>;

/** P1 is hurt. Last time P4 did something to them, and P4 stands further off than P2 and P3. */
function night(grudge: Grudge | undefined, seed = 1, time = 61) {
  const seats = people(5);
  Object.assign(seats[1], { owed: !!grudge });
  const game = new Game(seats, seed);
  if (grudge) game.weight.grudges.set(1, grudge);
  Object.assign(game.world, { phase: 'play', killerWait: 0 });
  run(game, 1.5);
  const m = meadow();
  const [killer, a, ...rest] = game.world.players;
  Object.assign(game.world, { killerWait: 999, time });
  killer.stun = 999;
  moveTo(killer, m.x > 0 ? m.x - 70 : m.x + 70, m.z);
  moveTo(a, m.x, m.z);
  a.hp = 1;
  for (const p of rest) moveTo(p, m.x + 2 * p.id, m.z + 3);
  game.events = [];
  return { game, killer, a, foe: game.world.players[4], m };
}
const sold: Grudge = { by: 4, what: 'told' };
/** Everything said to P1 in this time. */
function said(game: Game, seconds: number): Tip[] {
  const all: Tip[] = [];
  for (let t = 0; t < seconds / TICK; t++) {
    game.events = [];
    run(game, TICK);
    for (const e of game.events) if (e.type === 'tip' && e.to === 1) all.push(e);
  }
  return all;
}

describe('whoever was let down last time', () => {
  it.each(['told', 'left'] as const)('is asked about the one who did it, by name (%s)', (what) => {
    const { game, a } = night({ by: 4, what });
    const tips = said(game, 1);
    expect(a.deal).toBe(EVEN + 4);
    expect(tips).toHaveLength(1);
    expect(tips[0].text).toMatch(/P4/);
    expect(tips[0].about).toBe('deal');
    for (const p of game.world.players) expect(mayHear(tips[0], p, game.world)).toBe(p === a);
  });

  it('is asked as anybody else when that one is gone, hunts tonight, or was never here', () => {
    const cases: [Grudge | undefined, (foe: Player) => void][] = [[undefined, () => undefined], [{ by: 0, what: 'told' }, () => undefined], [sold, (foe) => (foe.status = 'ghost')], [sold, (foe) => (foe.status = 'down')]];
    for (const [grudge, change] of cases) {
      const { game, a, foe } = night(grudge);
      change(foe);
      const tips = said(game, 1);
      expect(a.deal).toBe(Deal.asked);
      expect(tips.map((t) => t.text).join()).not.toMatch(/P4|P0/);
    }
  });

  it('needs to be hurt less to be asked', () => {
    const ask = (grudge?: Grudge) => { const { game, a } = night(grudge); Object.assign(a, { hp: 2, food: 1 }); run(game, 0.1); return a.deal; };
    expect([ask(), ask(sold)]).toEqual([Deal.none, EVEN + 4]);
  });

  it('hears nothing twice when that one falls while the totem still asks, and can still answer', () => {
    const { game, a, foe } = night(sold);
    said(game, 1);
    foe.status = 'down';
    foe.bleed = 60;
    expect(said(game, 1)).toEqual([]);
    expect(a.deal).toBe(Deal.asked);
    run(game, DEAF);
    tap(game, 1, { feed: true });
    expect(a.role).toBe('traitor');
  });

  it('yes sends him there, not to whoever is nearest to him', () => {
    const scents = (grudge?: Grudge) => {
      const { game, killer, a, m } = night(grudge);
      run(game, DEAF + 0.1);
      tap(game, 1, { feed: true });
      expect([a.role, a.grace > GRACE - 1]).toEqual(['traitor', true]);
      game.world.killerWait = 0;
      // P2 is by far the nearest to him.
      moveTo(game.world.players[2], m.x + (killer.x > m.x ? 6 : -6), m.z);
      const at: number[] = [];
      game.smell = (q) => void at.push(q.id);
      for (let t = 0; t < 40 / TICK; t++) {
        killer.stun = 999;
        // Not the scent he gets when he has met nobody for long.
        (game as unknown as { lonely: number }).lonely = 0;
        run(game, TICK);
      }
      return at;
    };
    const [plain, even] = [scents(), scents(sold)];
    expect(plain.length).toBeGreaterThan(1);
    expect(even.length).toBeGreaterThan(1);
    expect(new Set(plain)).toEqual(new Set([2]));
    expect(new Set(even)).toEqual(new Set([4]));
  });

  it('no is as good as any no', () => {
    const { game, a } = night(sold);
    run(game, DEAF + 0.1);
    tap(game, 1, { tapUse: true });
    expect([a.role, a.hp, a.deal]).toEqual(['survivor', 2, Deal.none]);
  });

  it('nobody else can tell this offer from another, or that there is one', () => {
    const frames = (deal: number) => {
      const { game, a } = night(sold);
      Object.assign(a, { deal, dealTime: deal ? OFFER_TIME : 0 });
      return [0, 2, 3, 4].map((id) => packFrame(game.world, id));
    };
    expect(frames(EVEN + 4)).toEqual(frames(Deal.none));
  });

  it('is still so after the match has changed hands', () => {
    const { game, a } = night(sold);
    const next = loadGame(JSON.parse(JSON.stringify(saveGame(game))));
    run(next, 0.1);
    expect(next.world.players[a.id].deal).toBe(EVEN + 4);
  });
});

describe('at the end', () => {
  it('only what everybody was shown is remembered: one sale, and who sailed without whom', () => {
    const { game } = night(undefined);
    const { world, weight } = game;
    const act = (what: Act['what'], by: number, to: number, why?: 'even') => weight.acts.push({ what, by, to, at: 70, ...(why && { why }) });
    act('told', 1, 2);
    act('told', 1, 3);
    act('left', 3, 2);
    act('left', 3, 4);
    Object.assign(world, { phase: 'over', engine: 1 });
    // Nobody was the traitor in the end: whoever sold them has confessed, and the show is silent about it.
    expect(weight.wrongs).toEqual([{ by: 3, to: 2, what: 'left' }, { by: 3, to: 4, what: 'left' }]);
    world.players[1].role = 'traitor';
    expect(weight.wrongs).toEqual([{ by: 1, to: 2, what: 'told' }, { by: 3, to: 4, what: 'left' }]);
    act('told', 1, 4, 'even');
    expect(weight.wrongs).toEqual([{ by: 1, to: 4, what: 'told' }, { by: 3, to: 2, what: 'left' }]);
    // Called off: there was no show.
    world.engine = 0;
    expect(weight.wrongs).toEqual([]);
    // Broken off in the middle.
    Object.assign(world, { phase: 'play', engine: 1 });
    expect(weight.wrongs).toEqual([]);
  });
  const tell = (near: number) => {
    const { game, a } = night(sold);
    a.role = 'traitor';
    const p = game.world.players[near];
    moveTo(p, a.x + 0.8, a.z);
    Object.assign(a, { deal: Deal.tell, trick: 0 });
    tap(game, 1, { feed: true });
    return game.weight.acts;
  };
  it('only telling on that very one is getting even', () => {
    expect(tell(4)).toMatchObject([{ what: 'told', by: 1, to: 4, why: 'even' }]);
    expect(tell(2)).toMatchObject([{ what: 'told', by: 1, to: 2 }]);
    expect(tell(2)[0].why).toBeUndefined();
  });
  it('the show says it, whomever else they told on first', () => {
    const track = { people: people(5).map((s, i) => ({ ...s, role: i === 1 ? 'traitor' : 'survivor', since: 0 })), time: (k: number) => k } as unknown as Parameters<typeof revealOf>[0];
    const moment = { kind: 'down', at: 30, from: 28, to: 33, who: [4], score: 5 } as unknown as Parameters<typeof revealOf>[1][0];
    const first: Act = { what: 'told', by: 1, to: 2, at: 10 };
    expect(revealOf(track, [moment], [first, { what: 'told', by: 1, to: 4, at: 20, why: 'even' }])).toMatchObject({ by: 1, to: 4, what: 'told', why: 'even' });
    expect(revealOf(track, [moment], [first])).toMatchObject({ to: 2, what: 'told' });
  });
});

it('a new host reads what the last one kept like a stranger\'s word', () => {
  const good = ['a', 'b', 'told'];
  expect(cleanWrongs([good, ['a', 'b', 'eaten'], ['a', 'b'], ['a', 'b', 'left', 'c'], ['a', 7, 'left'], null, 'told', { 2: 'told' }])).toEqual([good]);
  for (const bad of [undefined, null, 'told', 3, { length: 2 }]) expect(cleanWrongs(bad)).toEqual([]);
  expect(cleanWrongs(Array.from({ length: 5000 }, () => good)).length).toBeLessThan(20);
});

describe('the film behind the reveal', () => {
  const track = { killer: 0, people: people(5).map((s, i) => ({ ...s, role: i === 1 ? 'traitor' : 'survivor', since: 0 })), time: (k: number) => k } as unknown as Parameters<typeof revealOf>[0];
  const clip = (kind: 'down' | 'theft' | 'dodge' | 'left', at: number, ...who: number[]) => ({ kind, at, from: at - 2, to: at + 2, who, score: 5 });
  const told: Act = { what: 'told', by: 1, to: 2, at: 20 };
  it('shows the killer catching the friend, even if they fell earlier on their own', () => {
    expect(revealOf(track, [clip('down', 21, 2), clip('down', 30, 2, 0)], [told])?.film.at).toBe(30);
  });
  it('shows a narrow escape ahead of unrelated theft, only after the tip', () => {
    expect(revealOf(track, [clip('dodge', 10, 2, 0), clip('theft', 15, 1), clip('dodge', 25, 2, 0)], [told])?.film.at).toBe(25);
  });
  it('shows the person left on the pier when the boat goes', () => {
    expect(revealOf(track, [clip('down', 12, 1, 0), clip('left', 30, 2, 3)], [{ ...told, what: 'left', at: 30 }])?.film.kind).toBe('left');
  });
});
