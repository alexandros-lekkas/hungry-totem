import { expect, test } from 'vitest';
import { BANGS, BANG_AT, DROWNS, FIZZ, HOT, bangs, banging, drowned } from '../src/sim/crackers';
import { Bots } from '../src/sim/bots';
import { Game, ON_GROUND, TICK, idleInput, type Input, type Item } from '../src/sim/game';
import { carries } from '../src/sim/noise';
import { packFrame, packInfo, unpackFrame } from '../src/net/wire';
import { botMatch, heard, meadow, moveTo, started } from './play';
import { goesOn } from './goeson';

function set() {
  const game = started(4, 5);
  const w = game.world;
  const [k, p, q] = w.players;
  const at = meadow();
  moveTo(p, at.x, at.z);
  moveTo(q, at.x + 3, at.z + 3);
  moveTo(k, at.x - 60, at.z);
  const item = Object.assign(w.items.find((i) => i.kind === 'coconut' && i.holder === ON_GROUND)!, { kind: 'crackers', hot: 0 }) as Item;
  const give = () => { game.gadgets.take(p, item); };
  give();
  const go = (seconds: number, keys: Partial<Input> = {}, more: (id: number) => Partial<Input> = () => ({})) => {
    for (let t = 0; t < seconds / TICK - 1e-6; t++) {
      for (const o of w.players) game.drive(o, { ...idleInput(o.aim), here: true, ...(o === p ? keys : more(o.id)) });
      game.step();
    }
  };
  return { game, w, k, p, q, item, go };
}

test('lit while R is held, thrown when it is let go, and gone after four seconds of bangs', () => {
  const { game, p, item, go } = set();
  go(0.3, { gadget: true });
  expect([p.using > 0, p.gadget]).toEqual([true, item.id]);
  game.events = [];
  go(TICK);
  expect([p.using, p.gadget, item.holder]).toEqual([0, -1, ON_GROUND]);
  go(FIZZ + 0.1);
  expect(banging(item)).toBe(true);
  expect(Math.hypot(item.x - p.x, item.z - p.z)).toBeGreaterThan(4);
  go(BANGS);
  expect(item.holder).not.toBe(ON_GROUND);
  // One mark on the map and one word to the ears, however many bangs.
  expect([heard(game, 'crackers'), game.events.filter((e) => e.type === 'ping' && e.why === 'shot').length]).toEqual([1, 1]);
});

test('every bang falls once, whatever the steps of the clock', () => {
  for (const by of [TICK, 0.05, 0.1]) {
    let n = 0;
    for (let left = BANGS + 0.001; left > 0; left -= by) n += bangs(left, Math.max(0, left - by));
    expect(n).toBe(BANG_AT.length);
  }
});

test('whoever holds on too long has them go off in the hand, and it costs no heart', () => {
  const { p, item, go } = set();
  go(HOT + 0.1, { gadget: true });
  expect([p.limp > 0, p.hp, p.gadget, banging(item)]).toEqual([true, 3, -1, true]);
});

test('near them nobody hears a step', () => {
  const { w, q, item, go } = set();
  q.speed = 7;
  expect(carries(w, q)).toBeGreaterThan(20);
  go(TICK, { gadget: true });
  go(FIZZ + 0.2);
  q.speed = 7;
  expect([drowned(w, q), carries(w, q)]).toEqual([true, 0]);
  expect(drowned(w, { x: item.x + DROWNS + 1, z: item.z })).toBe(false);
  go(BANGS);
  q.speed = 7;
  expect(carries(w, q)).toBeGreaterThan(20);
});

test('a computer killer goes to look, once', () => {
  const { game, w, k, p, q, item, go } = set();
  k.bot = true;
  const bots = new Bots(game, 3);
  for (const o of w.players) if (o !== k) Object.assign(o, { bot: false });
  go(TICK, { gadget: true });
  const from = { x: k.x, z: k.z };
  for (const o of [p, q, w.players[3]]) moveTo(o, from.x + (o.id * 4), from.z - 95);
  let marks = 0;
  for (let t = 0; t < 8 / TICK; t++) {
    for (const o of w.players) game.drive(o, o === k ? bots.think(o) : { ...idleInput(o.aim), here: true });
    game.step();
    for (const e of game.events.splice(0)) { if (e.type === 'sound' && e.name === 'crackers') marks++; bots.hear(e); }
  }
  expect(marks).toBe(1);
  expect(Math.hypot(k.x - item.x, k.z - item.z)).toBeLessThan(Math.hypot(from.x - item.x, from.z - item.z) - 12);
});

test('a guest has the same string in the same hand, and its bangs at the same moments', () => {
  const { game, w, k, p, item, go } = set();
  const seen = (viewer: number) => unpackFrame(packFrame(w, viewer), packInfo(w));
  go(0.5, { gadget: true });
  for (const v of [k.id, p.id]) expect(seen(v).players[p.id].using).toBe(p.using);
  expect(p.using).toBe(7);
  let n = 0, left = BANGS + FIZZ;
  for (let t = 0; t < 6 * 20; t++) {
    go(0.05);
    for (const v of [k.id, p.id]) {
      const i = seen(v).items[item.id];
      expect([i.kind, i.holder, banging(i)]).toEqual([item.kind, item.holder, banging({ ...item, stuck: Math.round(item.stuck * 10) / 10 })]);
      expect(Math.abs(i.stuck - item.stuck)).toBeLessThan(0.06);
      // Nobody is told who threw it.
      expect(i.thrower).toBe(-1);
    }
    if (item.holder === ON_GROUND && item.stuck < left) { n += bangs(Math.min(left, BANGS + 1e-6), item.stuck); left = item.stuck; }
  }
  expect(n).toBe(BANG_AT.length);
  void game;
});

test('a night saved while they burn in the hand, or bang, goes on as if nothing had been', () => {
  const held = set();
  held.go(1.5, { gadget: true });
  // Held on for too long, counted from when they were lit and not from the save.
  goesOn(held.game, (id) => (id === held.p.id ? { gadget: true } : {}), 1.2);
  expect([held.p.limp > 0, held.p.using]).toEqual([true, 0]);
  const lies = set();
  lies.go(TICK, { gadget: true });
  lies.go(FIZZ + 1);
  goesOn(lies.game, () => ({}), 2);
  expect(banging(lies.item)).toBe(true);
});

test('a match between computers with one in every pocket still ends', () => {
  const take = Game.prototype.step;
  let lit = 0;
  Game.prototype.step = function (this: Game) {
    // Again and again, so that it is used often.
    if (this.world.phase === 'play' && Math.floor(this.world.time * 60) % 900 === 0) {
      for (const p of this.world.players) if (p.role !== 'killer' && p.status === 'up' && p.gadget < 0) {
        const i = this.world.items.find((o) => o.holder === -3 && (o.kind as string) === 'crackers' && o.stuck <= 0 && !this.world.players.some((q) => q.gadget === o.id)) ?? this.world.items.find((o) => o.kind === 'coconut' && o.holder === ON_GROUND && !o.fake);
        if (i) { Object.assign(i, { kind: 'crackers', hot: 0 }); this.gadgets.take(p, i); }
      }
    }
    take.call(this);
    lit += heard(this, 'crackers');
  };
  try {
    // Not every night somebody has a use for it.
    for (const seed of [4, 5]) {
      const { over, log } = botMatch(seed, 5);
      expect(over, log).toBe(true);
    }
    expect(lit).toBeGreaterThan(0);
  } finally { Game.prototype.step = take; }
});
