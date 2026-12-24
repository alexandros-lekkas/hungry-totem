/** Who knocked over whom, in the show after a match. */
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

it('does not say that somebody knocked over a friend who dived into them', async () => {
  const { world, at, run, track } = filmed(4);
  const [, diver, other] = world.players;
  moveTo(world.players[3], at.x, at.z + 40);
  moveTo(diver, at.x - 3, at.z);
  moveTo(other, at.x + 0.5, at.z);
  Object.assign(diver, { yaw: Math.PI / 2, aim: Math.PI / 2 });
  run(3);
  let jumped = 0;
  run(1.2, (id) => (id === diver.id ? { mx: 1, sprint: true, yaw: Math.PI / 2, jump: diver.x > at.x - 1.9 && (jumped++ < 3 || (jumped > 8 && jumped < 12)) } : {}));
  run(4);
  const t = await track();
  const falls = t.people.map((p) => p.limp.some((v) => v > 0));
  expect(falls.slice(1, 3)).toEqual([true, true]);
  const blamed = (await candidates(t, moments(t))).filter((c) => c.title === 'friendly').map((c) => [c.who, c.to]);
  expect(blamed).toEqual([[diver.id, other.id]]);
});
