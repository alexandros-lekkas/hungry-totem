import { expect, test } from 'vitest';
import { GONE, TICK, idleInput } from '../src/sim/game';
import { landHeight } from '../src/sim/island';
import { PLAYS, WINDS, plays } from '../src/sim/monkey';
import { LOUD } from '../src/sim/noise';
import { meadow, started } from './play';

function wound() {
  const game = started(4, 5);
  const w = game.world;
  const p = w.players.find((q) => q.role === 'survivor')!;
  const k = w.players.find((q) => q.role === 'killer')!;
  const at = meadow();
  Object.assign(p, { x: at.x, z: at.z, y: landHeight(at.x, at.z), hiding: -1 });
  const toy = Object.assign(w.items.find((i) => i.kind === 'coconut' && !i.fake)!, { kind: 'monkey', hot: 0, lost: 0 }) as (typeof w.items)[number];
  game.gadgets.take(p, toy);
  game.drive(p, { ...idleInput(p.aim), gadget: true });
  game.events.length = 0;
  const run = (seconds: number) => { for (let t = 0; t < seconds; t += TICK) game.gadgets.step(TICK); };
  const claps = () => game.events.filter((e) => e.type === 'sound' && e.name === 'cymbals').length;
  return { game, w, p, k, toy, run, claps };
}

test('it waits eight seconds, claps until it has run down, and he is told once where', () => {
  const { game, toy, run, claps } = wound();
  run(WINDS - 0.3);
  expect([plays(toy), claps()]).toEqual([false, 0]);
  run(1);
  expect(plays(toy)).toBe(true);
  run(PLAYS);
  expect(toy.holder).toBe(GONE);
  expect(claps()).toBeGreaterThan(18);
  expect(game.events.filter((e) => e.type === 'ping' && e.why === 'reveal').length).toBe(1);
  expect(LOUD.cymbals).toBeGreaterThan(60);
});

test('his blow ends it', () => {
  const { game, k, toy, run } = wound();
  run(WINDS + 1);
  Object.assign(k, { x: toy.x, z: toy.z - 1, y: toy.y, aim: 0 });
  game.gadgets.smash(k);
  expect([toy.holder, toy.stuck]).toEqual([GONE, 0]);
});
