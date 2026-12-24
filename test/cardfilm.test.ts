/** A card shows what it says, or there is none (src/show/awards.ts). */
import { beforeAll, expect, it } from 'vitest';
import { Track, moments } from '../src/reel/moments';
import type { Tape } from '../src/reel/tape';
import { candidates } from '../src/show/awards';
import { TICK, idleInput, type Input, type World } from '../src/sim/game';
import { physicsReady } from '../src/sim/physics';
import { meadow, moveTo, started } from './play';

beforeAll(() => physicsReady);

/** Plays on for some seconds and keeps what was to be seen, as the tape does. */
function filmed(n: number) {
  const game = started(n);
  const { world } = game;
  const shots: { time: number; world: World; events: [] }[] = [];
  const at = meadow();
  world.players.forEach((p, i) => moveTo(p, at.x + (i ? i * 2 : 60), at.z));
  const run = (seconds: number, press: (id: number) => Partial<Input> = () => ({})) => {
    for (let t = 0; t < seconds / TICK; t++) {
      for (const p of world.players) game.drive(p, { ...idleInput(p.aim), ...press(p.id) });
      game.step();
      if (t % 3 === 0) shots.push({ time: world.time, world: structuredClone(world), events: [] });
    }
  };
  const track = async () => {
    world.phase = 'over';
    run(0.5);
    return Track.from({ read: () => shots } as unknown as Tape);
  };
  return { game, world, at, run, track };
}

it.each([[false, 1], [true, 0]])('no card for what nobody can see: hidden %s', async (hides, cards) => {
  const { world, run, track } = filmed(4);
  const p = world.players[2];
  run(6);
  // Four snacks, and six seconds in a bush before and after them.
  if (hides) p.hiding = 0;
  run(6);
  for (let i = 0; i < 4; i++) { p.food++; run(0.3); }
  run(6);
  p.hiding = -1;
  run(6);
  const t = await track();
  const mine = (await candidates(t, moments(t))).filter((c) => c.who === p.id && c.title === 'picnic');
  expect(mine.length).toBe(cards);
  for (const { film } of mine) expect(Math.abs(film.at - (world.time - 13.5))).toBeLessThan(3);
});
