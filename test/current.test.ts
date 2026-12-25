/** The sea takes whoever swims too far out: gently first, then a current one can still beat, and in the deep it costs a heart. */
import { afterAll, afterEach, expect, it, vi } from 'vitest';
import { Bots } from '../src/sim/bots';
import { DEEP, HARDEST, currentAt, offshore } from '../src/sim/current';
import { TICK, type Game, type GameEvent } from '../src/sim/game';
import { EDGE, PIER_SIZE, landHeight, pierPoint, type Vec2 } from '../src/sim/island';
import { Pose } from '../src/sim/move';
import { joined } from '../src/sim/stranded';
import { CARRIED, saysTonight } from '../src/story';
import { Room } from './measure';
import { moveTo, run, started } from './play';

let game: Game | undefined;
const over = () => { game?.physics.free(); game = undefined; };
afterEach(over);

/** Open water this far from land, away from the pier, with nothing in it, and the way out to sea. */
function water(far: number): Vec2 & { out: Vec2 } {
  for (let x = -EDGE + 8; x < EDGE - 8; x += 1.5) for (let z = -EDGE + 8; z < EDGE - 8; z += 1.5) {
    if (Math.abs(offshore(x, z) - far) > 0.3) continue;
    const c = currentAt(x, z);
    if (!c.pull) continue;
    const out = { x: c.x / c.pull, z: c.z / c.pull };
    // Straight home and straight out, nothing but the sea and the beach.
    if ([-far, -far / 2, 6].every((m) => Math.abs(offshore(x + out.x * m, z + out.z * m) - far - m) < 1.5)) return { x, z, out };
  }
  throw new Error('no open water');
}
const begin = () => (over(), (game = started(3)));
function swimmer(far: number) {
  const game = begin();
  const p = game.world.players[1];
  const at = water(far);
  moveTo(p, at.x, at.z);
  p.stamina = 100;
  p.tired = false;
  // Until he swims.
  run(game, 0.3);
  return { game, p, at };
}
/** Stands on ground that leads to the camp, or gets there in a step or two: the sea may lay him against a palm. */
const walksOff = (game: Game, p: Game['world']['players'][number]) => [0, 1, 2, 3, 4].some((k) => {
  if (k) run(game, 0.4, (id) => (id === p.id ? { mx: [1, 0, -1, 0][k - 1], mz: [0, 1, 0, -1][k - 1] } : {}));
  return joined(p.x, p.z);
});
const home = (at: { out: Vec2 }) => ({ mx: -at.out.x, mz: -at.out.z });

it('carries out whoever only floats, slowly by the shore and faster further out', () => {
  const went = [7, 12, 16].map((far) => {
    const { game, p } = swimmer(far);
    const from = offshore(p.x, p.z);
    run(game, 2);
    expect(p.pose).toBe(Pose.swim);
    return offshore(p.x, p.z) - from;
  });
  expect(went[0]).toBeGreaterThan(0.1);
  expect(went[0]).toBeLessThan(0.7);
  expect(went[1]).toBeGreaterThan(went[0]);
  expect(went[2]).toBeGreaterThan(went[1] * 1.5);
});

it('lets go of whoever turns round in time', () => {
  // Without any hurry from where it only pulls, in a hurry even from the strongest of it.
  for (const [far, sprint] of [[DEEP - 2, false], [HARDEST, true]] as const) {
    const { game, p, at } = swimmer(far);
    run(game, 25, (id) => (id === 1 && p.pose === Pose.swim ? { ...home(at), sprint } : {}));
    expect([far, p.hp, p.pose === Pose.swim]).toEqual([far, 3, false]);
  }
});

it('takes a heart from whoever goes on, and gives them back to a beach they can walk home from', () => {
  const { game, p, at } = swimmer(12);
  let t = 0;
  for (; p.hp === 3 && t < 60; t += TICK) run(game, TICK, (id) => (id === 1 ? { mx: at.out.x, mz: at.out.z } : {}));
  expect(p.hp).toBe(2);
  expect(t).toBeGreaterThan(10);
  run(game, 3);
  expect([p.status, p.limp, p.pose]).toEqual(['up', 0, Pose.stand]);
  expect(landHeight(p.x, p.z)).toBeGreaterThan(0.2);
  expect(walksOff(game, p)).toBe(true);
  // It does not go on taking.
  run(game, 6);
  expect(p.hp).toBe(2);
});

it('the totem says so once, to whoever it carries', () => {
  const { game, p, at } = swimmer(7);
  const heard: GameEvent[] = [];
  const listen = (seconds: number) => { for (let t = 0; t < seconds; t += TICK) { run(game, TICK); heard.push(...game.events.splice(0)); } };
  const told = () => heard.filter((e) => e.type === 'tip' && e.text === CARRIED).map((e) => e.type === 'tip' && e.to);
  listen(1);
  expect(told()).toEqual([]);
  for (let k = 0; k < 2; k++) { moveTo(p, at.x + at.out.x * 10, at.z + at.out.z * 10); p.stamina = 100; listen(2); }
  expect(told()).toEqual([1]);
  // The screen may not leave it out like small talk.
  expect(saysTonight(CARRIED)).toBe(true);
});

it('does not take the last heart', () => {
  const { game, p } = swimmer(HARDEST);
  Object.assign(p, { hp: 1, stamina: 5 });
  run(game, 6);
  expect([p.hp, p.status, p.pose]).toEqual([1, 'up', Pose.stand]);
  expect(walksOff(game, p)).toBe(true);
});

it('leaves the water by the pier and the killer alone', () => {
  const { game, at } = swimmer(HARDEST);
  for (const side of [-8, 0, 8]) expect(currentAt(pierPoint(PIER_SIZE.length + 3, side).x, pierPoint(PIER_SIZE.length + 3, side).z).pull).toBe(0);
  const k = game.world.players[0];
  moveTo(k, at.x, at.z);
  run(game, 20);
  expect([Math.hypot(k.x - at.x, k.z - at.z) < 1, k.hp, k.stamina]).toEqual([true, 3, 100]);
});

it('computer players swim home from it', () => {
  const { game, p, at } = swimmer(DEEP + 1);
  p.bot = true;
  const bots = new Bots(game, 1);
  game.world.killerWait = 999;
  // Now and then they jump in the water.
  for (let t = 0; t < 25 && landHeight(p.x, p.z) < 0; t += TICK) { game.drive(p, bots.think(p)); game.step(); }
  expect([p.hp, landHeight(p.x, p.z) >= 0, Math.hypot(p.x - at.x, p.z - at.z) > 5]).toEqual([3, true, true]);
});

it('takes a guest along on his own screen just as on the host, without a jerk', () => {
  vi.useFakeTimers();
  const r = new Room({ delay: 60, killer: 'host', map: 1 });
  const w = r.host.game.world;
  Object.assign(w, { phase: 'play', killerWait: 999 });
  const at = water(13);
  const mine = r.tabs.map((t) => t.session!).find((s) => s.me === r.q)!;
  moveTo(w.players[r.q], at.x, at.z);
  r.run(1);
  let [worst, last] = [0, { ...mine.world.players[r.q] }];
  for (let t = 0; t < 4; t += TICK) {
    r.step((id) => (id === r.q && t < 2 ? { mx: at.out.x, mz: at.out.z } : {}));
    const now = { ...mine.world.players[r.q] };
    worst = Math.max(worst, Math.hypot(now.x - last.x, now.z - last.z));
    last = now;
  }
  vi.useRealTimers();
  // Swimming and the hardest pull together make 0.07 m a tick.
  expect(worst).toBeLessThan(0.1);
  expect(offshore(last.x, last.z)).toBeGreaterThan(17);
}, 60000);

afterAll(() => { vi.useRealTimers(); });
