import { expect, test } from 'vitest';
import { HIC_AT, HICS, RUNS } from '../src/sim/drink';
import { GONE, Game, ON_GROUND, TICK, idleInput, type Input, type Item, type Player } from '../src/sim/game';
import { packFrame, packInfo, unpackFrame } from '../src/net/wire';
import { botMatch, heard, meadow, moveTo, started } from './play';
import { goesOn } from './goeson';

function set() {
  const game = started(4, 5);
  const w = game.world;
  const [k, p, q, r] = w.players;
  const at = meadow();
  moveTo(p, at.x, at.z);
  moveTo(q, at.x + 9, at.z);
  moveTo(r, at.x - 60, at.z + 9);
  moveTo(k, at.x - 60, at.z);
  const item = Object.assign(w.items.find((i) => i.kind === 'coconut' && i.holder === ON_GROUND)!, { kind: 'drink', hot: 0 }) as Item;
  game.gadgets.take(p, item);
  const go = (seconds: number, keys: Partial<Input> = {}, more: (o: Player) => Partial<Input> = () => ({})) => {
    let n = 0;
    for (let t = 0; t < seconds / TICK - 1e-6; t++) {
      for (const o of w.players) game.drive(o, { ...idleInput(o === p ? Math.PI / 2 : o.aim), here: true, ...(o === p ? keys : more(o)) });
      game.events.length = 0;
      game.step();
      n += heard(game, 'hiccup');
    }
    return n;
  };
  const seen = (viewer: number) => unpackFrame(packFrame(w, viewer), packInfo(w));
  go(0.2);
  return { game, w, k, p, q, r, item, go, seen, at };
}

const RUN = { mz: 1, sprint: true };

test('eight seconds of running cost no breath, and then come the hiccups', () => {
  const { k, p, item, go, seen } = set();
  p.stamina = 20;
  go(TICK, { gadget: true });
  expect(p.using).toBe(9);
  expect(seen(k.id).players[p.id].using).toBe(9);
  expect(go(RUNS - 0.2, RUN)).toBe(0);
  expect([p.stamina, p.tired]).toEqual([100, false]);
  expect(go(HICS + 0.4)).toBe(HIC_AT.length);
  expect([p.using, p.gadget, item.holder]).toEqual([0, -1, GONE]);
  expect(go(3)).toBe(0);
  go(2, RUN);
  expect(p.stamina).toBeLessThan(90);
});

test('they come in a hiding place too, and also if the can is thrown away', () => {
  const { game, item, p, go } = set();
  go(TICK, { gadget: true });
  go(1);
  game.gadgets.empty(p);
  p.hiding = 0;
  expect(go(HICS + 0.2)).toBeGreaterThanOrEqual(HIC_AT.length - 1);
  expect(item.holder).toBe(GONE);
});

test('one at a time', () => {
  const { game, w, p, go } = set();
  go(TICK, { gadget: true });
  go(RUNS + 0.1);
  const next = Object.assign(w.items.find((i) => i.kind === 'coconut' && i.holder === ON_GROUND)!, { kind: 'drink', hot: 0 }) as Item;
  game.gadgets.take(p, next);
  go(TICK, { gadget: true });
  expect([p.using, p.gadget]).toEqual([0, next.id]);
});

test('a night saved while they run, or while they have the hiccups, goes on as if nothing had been', () => {
  for (const [before, after] of [[2, RUNS], [RUNS + 1, HICS]]) {
    const { game, p, go } = set();
    go(TICK, { gadget: true });
    go(before);
    const said = goesOn(game, (id) => (id === p.id ? { mz: 0.5 } : {}), after);
    expect(said.filter((n) => n === 'hiccup').length).toBeGreaterThan(1);
  }
});

test('a match between computers with one in every pocket still ends', () => {
  const step = Game.prototype.step;
  let used = 0;
  Game.prototype.step = function (this: Game) {
    if (this.world.phase === 'play' && Math.floor(this.world.time * 60) % 900 === 0) {
      for (const p of this.world.players) if (p.role !== 'killer' && p.status === 'up' && p.gadget < 0) {
        const i = this.world.items.find((o) => o.holder === GONE && (o.kind as string) === 'drink' && o.stuck <= 0 && !this.world.players.some((q) => q.gadget === o.id)) ?? this.world.items.find((o) => o.kind === 'coconut' && o.holder === ON_GROUND && !o.fake);
        if (i) { Object.assign(i, { kind: 'drink', hot: 0 }); this.gadgets.take(p, i); }
      }
    }
    step.call(this);
    used += heard(this, 'gulp');
  };
  try {
    // Not every night somebody has a use for it.
    for (const seed of [4, 5]) {
      const { over, log } = botMatch(seed, 5);
      expect(over, log).toBe(true);
    }
    expect(used).toBeGreaterThan(0);
  } finally { Game.prototype.step = step; }
});
