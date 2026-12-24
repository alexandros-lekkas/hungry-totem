/** The show after a match, and somebody who came in the middle of it. */
import { beforeAll, expect, it } from 'vitest';
import { Track, moments } from '../src/reel/moments';
import type { Tape } from '../src/reel/tape';
import { candidates, revealOf } from '../src/show/awards';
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

it('does not give somebody who came late what the computer player did before', async () => {
  const { world, run, track } = filmed(4);
  const [, seller, late] = world.players;
  late.bot = true;
  seller.role = 'traitor';
  late.food = 0;
  run(3);
  for (let i = 0; i < 4; i++) { late.food++; run(0.3); }
  const sold = { what: 'told', by: seller.id, to: late.id, at: world.time } as const;
  run(3);
  Object.assign(late, { bot: false, name: 'Newcomer' });
  run(6);
  late.name = 'Renamed';
  run(6);
  const t = await track();
  const all = moments(t);
  expect((await candidates(t, all)).filter((c) => c.who === late.id && c.title === 'picnic')).toEqual([]);
  expect(revealOf(t, [...all, { kind: 'part', at: 30, from: 29, to: 31, who: [seller.id], score: 1 }], [sold])).toMatchObject({ by: seller.id, to: -1 });
  expect(t.time(t.people[late.id].since)).toBeCloseTo(sold.at + 3, 0);
});

it('leaves somebody who was only away what they did before', async () => {
  const { world, run, track } = filmed(4);
  const p = world.players[2];
  run(3);
  for (let i = 0; i < 4; i++) { p.food++; run(0.3); }
  p.bot = true;
  run(3);
  p.bot = false;
  run(6);
  const t = await track();
  expect((await candidates(t, moments(t))).find((c) => c.who === p.id && c.title === 'picnic')?.n).toBe(4);
});
