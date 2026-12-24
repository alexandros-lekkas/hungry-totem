/** Whom the totem smells for the killer. */
import { beforeAll, expect, it, vi } from 'vitest';
import { PLACES, dist } from '../src/sim/island';
import { physicsReady } from '../src/sim/physics';
import { moveTo, run, started } from './play';

beforeAll(() => physicsReady);

it('the totem does not send the killer to the same person all night', () => {
  const game = started(5, 1);
  const [killer, ...crew] = game.world.players;
  const far = PLACES.filter((p) => dist(p, killer) > 45);
  crew.forEach((p, i) => moveTo(p, far[i % far.length].x, far[i % far.length].z));
  const named: number[] = [];
  const smell = game.smell.bind(game);
  vi.spyOn(game, 'smell').mockImplementation((q, ...rest) => {
    named.push(q.id);
    smell(q, ...rest);
  });
  // Nobody meets anybody, so it goes on helping him.
  run(game, 150);
  expect(named.length).toBeGreaterThan(10);
  expect(new Set(named).size, named.join(' ')).toBe(4);
  for (const p of crew) expect(named.filter((id) => id === p.id).length / named.length, named.join(' ')).toBeLessThan(0.45);
});
