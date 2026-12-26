import { expect, it } from 'vitest';
import { SOLIDS, indexSolids } from '../src/sim/island';
import { meadow, moveTo, run, started, tap } from './play';

it.each(['runner', 'wall', 'bot'])('the hook catches a sideways step after aim locks, with a clear path and human aim (%s)', (kind) => {
  const game = started();
  game.world.killerLook = 'fisherman';
  const [killer, target, other] = game.world.players;
  const { x, z } = meadow();
  moveTo(killer, x, z - 5);
  moveTo(target, x, z + 5);
  moveTo(other, x - 6, z);
  killer.bot = kind === 'bot';
  tap(game, killer.id, { feed: true, yaw: 0 });
  run(game, 0.37);
  // The line up the middle is clear. Only the path to the runner is blocked.
  const wall = { x: x + 0.6, z, y0: killer.y - 1, y1: killer.y + 4, r: 0, hx: 0.24, hz: 0.2, sin: 0, cos: 1, bounce: 0 };
  if (kind === 'wall') {
    SOLIDS.push(wall);
    indexSolids();
  }
  try {
    moveTo(target, x + 1.18, z + 5);
    run(game, 0.25);
    expect(game.events.find((e) => e.type === 'hook')?.hit).toBe(kind === 'runner' ? target.id : -1);
  } finally {
    if (kind === 'wall') {
      SOLIDS.splice(SOLIDS.indexOf(wall), 1);
      indexSolids();
    }
  }
});
