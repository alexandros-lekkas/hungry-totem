import { expect, test } from 'vitest';
import { aimsAt, maySwap } from '../src/sim/coin';
import { SPOTS } from '../src/sim/island';
import { Pose } from '../src/sim/move';
import { GONE, Game, ON_GROUND, TICK, idleInput, type Input, type Item, type Player } from '../src/sim/game';
import { packFrame, packInfo, unpackFrame } from '../src/net/wire';
import { botMatch, heard, meadow, moveTo, started } from './play';

function set() {
  const game = started(4, 5);
  const w = game.world;
  const [k, p, q, r] = w.players;
  const at = meadow();
  moveTo(p, at.x, at.z);
  moveTo(q, at.x + 9, at.z);
  moveTo(r, at.x - 60, at.z + 9);
  moveTo(k, at.x - 60, at.z);
  const item = Object.assign(w.items.find((i) => i.kind === 'coconut' && i.holder === ON_GROUND)!, { kind: 'coin', hot: 0 }) as Item;
  game.gadgets.take(p, item);
  const go = (seconds: number, keys: Partial<Input> = {}, more: (o: Player) => Partial<Input> = () => ({})) => {
    let n = 0;
    for (let t = 0; t < seconds / TICK - 1e-6; t++) {
      for (const o of w.players) game.drive(o, { ...idleInput(o === p ? Math.PI / 2 : o.aim), here: true, ...(o === p ? keys : more(o)) });
      game.events.length = 0;
      game.step();
      n += heard(game, 'coinswap');
    }
    return n;
  };
  const seen = (viewer: number) => unpackFrame(packFrame(w, viewer), packInfo(w));
  go(0.2);
  return { game, w, k, p, q, r, item, go, seen, at };
}

const place = (o: Player) => [o.x, o.z].map((v) => Math.round(v * 10) / 10);

test('held up, thrown, and the two have changed places; the coin is gone', () => {
  const { w, p, q, item, go } = set();
  const [a, b] = [place(p), place(q)];
  expect(aimsAt(w, p, 0)).toBe(q);
  go(0.3, { gadget: true });
  expect(p.using).toBe(8);
  expect(place(p)).toEqual(a);
  expect(go(0.7)).toBe(2);
  expect([place(p), place(q)]).toEqual([b, a]);
  expect([p.gadget, item.holder]).toEqual([-1, GONE]);
});

test('him too, and whatever he was about to do comes to nothing', () => {
  const { k, p, q, at, go } = set();
  moveTo(q, at.x - 50, at.z);
  moveTo(k, at.x + 9, at.z);
  const b = place(k);
  k.windup = 2;
  go(0.05, { gadget: true });
  expect(go(0.7)).toBe(2);
  expect(place(p)).toEqual(b);
  expect(k.windup).toBe(0);
});

test('a loyal friend and a traitor look the same to it', () => {
  const said = ['survivor', 'traitor'].map((role) => {
    const { game, q, go } = set();
    q.role = role as Player['role'];
    const all: unknown[] = [];
    go(0.05, { gadget: true });
    for (let t = 0; t < 40; t++) { go(TICK); all.push(...game.events.filter((e) => e.type !== 'tip')); }
    return JSON.stringify(all);
  });
  expect(said[0]).toBe(said[1]);
  expect(said[0]).toContain('coinswap');
});

test('nobody is swapped out of a hiding place, a basket, the cannon or a riddle, and then it can be picked up again', () => {
  const ways: ((q: Player, w: Game['world']) => void)[] = [(q) => { q.hiding = 0; }, (q) => { q.seat = 1; }, (q) => { q.status = 'ghost'; }];
  const barrel = (Pose as { barrel?: number }).barrel;
  if (barrel) ways.push((q, w) => { q.pose = barrel; Object.assign(w, { cannon: { who: q.id, at: 0, dead: 0 } }); });
  for (const way of ways) {
    const { w, p, q, item, go } = set();
    go(0.05, { gadget: true });
    go(TICK * 3);
    way(q, w);
    expect(maySwap(w, p, q)).toBe(false);
    expect(go(1.2)).toBe(0);
    expect([item.holder, item.stuck, p.gadget]).toEqual([ON_GROUND, 0, -1]);
  }
  expect(SPOTS.length).toBeGreaterThan(0);
});

test('a guest sees it fly and sees both where they are', () => {
  const { w, k, p, q, item, go, seen } = set();
  go(0.05, { gadget: true });
  for (let t = 0; t < 20; t++) {
    go(0.05);
    for (const v of [k.id, q.id]) {
      const f = seen(v);
      expect([f.items[item.id].kind, f.items[item.id].holder]).toEqual(['coin', item.holder]);
      for (const o of [p, q]) expect(Math.hypot(f.players[o.id].x - o.x, f.players[o.id].z - o.z)).toBeLessThan(0.05);
    }
  }
  void w;
});

test('a match between computers with one in every pocket still ends', () => {
  const step = Game.prototype.step;
  let used = 0;
  Game.prototype.step = function (this: Game) {
    if (this.world.phase === 'play' && Math.floor(this.world.time * 60) % 900 === 0) {
      for (const p of this.world.players) if (p.role !== 'killer' && p.status === 'up' && p.gadget < 0) {
        const i = this.world.items.find((o) => o.holder === GONE && (o.kind as string) === 'coin' && o.stuck <= 0 && !this.world.players.some((q) => q.gadget === o.id)) ?? this.world.items.find((o) => o.kind === 'coconut' && o.holder === ON_GROUND && !o.fake);
        if (i) { Object.assign(i, { kind: 'coin', hot: 0 }); this.gadgets.take(p, i); }
      }
    }
    step.call(this);
    used += heard(this, 'coinswap');
  };
  try {
    // Not every night somebody stands right for it.
    for (const seed of [4, 10]) {
      const { over, log } = botMatch(seed, 5);
      expect(over, log).toBe(true);
    }
    expect(used).toBeGreaterThan(0);
  } finally { Game.prototype.step = step; }
});
