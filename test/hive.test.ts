import { expect, test } from 'vitest';
import { BEES, SWARM, pestered, swarming } from '../src/sim/hive';
import { mayStrike } from '../src/sim/prowl';
import { clearLine, dist, isBlocked, landHeight } from '../src/sim/island';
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
  const item = Object.assign(w.items.find((i) => i.kind === 'coconut' && i.holder === ON_GROUND)!, { kind: 'hive', hot: 0 }) as Item;
  game.gadgets.take(p, item);
  const go = (seconds: number, keys: Partial<Input> = {}, more: (o: Player) => Partial<Input> = () => ({})) => {
    let n = 0;
    for (let t = 0; t < seconds / TICK - 1e-6; t++) {
      for (const o of w.players) game.drive(o, { ...idleInput(o === p ? Math.PI / 2 : o.aim), here: true, ...(o === p ? keys : more(o)) });
      game.events.length = 0;
      game.step();
      n += heard(game, 'hivebreak');
    }
    return n;
  };
  const seen = (viewer: number) => unpackFrame(packFrame(w, viewer), packInfo(w));
  go(0.2);
  return { game, w, k, p, q, r, item, go, seen, at };
}

test('it breaks where it lands, and the bees are after whoever is nearest for six seconds', () => {
  const { w, p, q, item, go } = set();
  const part = w.items.find((i) => i.kind === 'battery')!;
  Object.assign(part, { holder: q.id });
  q.carry = part.id;
  expect(go(TICK, { gadget: true }) + go(1.95)).toBe(1);
  expect(swarming(item)).toBe(true);
  go(1.4);
  expect(dist(item, q)).toBeLessThan(0.5);
  expect([pestered(w, q), pestered(w, p), q.carry]).toEqual([true, false, -1]);
  const hp = q.hp;
  go(SWARM);
  expect([q.hp, item.holder, item.stuck]).toEqual([hp, GONE, 0]);
});

test('whoever runs gets away from them, whoever walks does not', () => {
  for (const sprint of [true, false]) {
    const { w, q, r, item, go } = set();
    go(TICK, { gadget: true });
    for (let t = 0; t < 200 && !swarming(item); t++) go(TICK);
    void r;
    // Where nothing stands in the way.
    const way = Array.from({ length: 32 }, (_, k) => (k * Math.PI) / 16).find((a) => Array.from({ length: 30 }, (_, d) => ({ x: q.x + Math.sin(a) * d, z: q.z + Math.cos(a) * d }))
      .every((o) => !isBlocked(o.x, o.z) && Math.abs(landHeight(o.x, o.z) - landHeight(q.x, q.z)) < 2 && landHeight(o.x, o.z) > 0.3 && clearLine({ x: q.x, z: q.z, y: q.y }, { ...o, y: q.y })))!;
    expect(way).toBeGreaterThan(-1);
    let hit = 0;
    for (let t = 0; t < 4 * 60; t++) { go(TICK, {}, (o) => (o === q ? { mx: Math.sin(way), mz: Math.cos(way), sprint } : {})); if (t > 90 && pestered(w, q)) hit++; }
    expect(hit > 20, `${sprint} ${hit}`).toBe(!sprint);
  }
  expect(BEES).toBeGreaterThan(4.7);
});

test('he cannot strike in the middle of them, and they hurt nobody', () => {
  const { w, k, p, q, at, item, go } = set();
  moveTo(q, at.x - 50, at.z);
  moveTo(k, at.x + 9, at.z);
  w.killerWait = 0;
  expect(mayStrike(w, k)).toBe(true);
  go(TICK, { gadget: true });
  for (let t = 0; t < 200 && !swarming(item); t++) go(TICK);
  go(1.5);
  expect([pestered(w, k), mayStrike(w, k)]).toEqual([true, false]);
  const n = k.swings;
  go(1, {}, (o) => (o === k ? { act: true } : {}));
  expect([k.swings, p.hp]).toEqual([n, 3]);
});

test('a guest has the bees where the host has them, and nobody is told who threw them', () => {
  const { w, k, q, item, go, seen } = set();
  go(TICK, { gadget: true });
  for (let t = 0; t < 7 * 20; t++) {
    go(0.05);
    for (const v of [k.id, q.id]) {
      const i = seen(v).items[item.id];
      expect(i.holder).toBe(item.holder);
      expect(i.thrower).toBe(-1);
      if (swarming(item) && item.stuck > 0.1) expect([swarming(i), dist(i, item) < 0.05]).toEqual([item.stuck < SWARM + 0.04, true]);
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
        const i = this.world.items.find((o) => o.holder === GONE && (o.kind as string) === 'hive' && o.stuck <= 0 && !this.world.players.some((q) => q.gadget === o.id)) ?? this.world.items.find((o) => o.kind === 'coconut' && o.holder === ON_GROUND && !o.fake);
        if (i) { Object.assign(i, { kind: 'hive', hot: 0 }); this.gadgets.take(p, i); }
      }
    }
    step.call(this);
    used += heard(this, 'hivebreak');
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
