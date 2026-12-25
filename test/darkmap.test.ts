/** The slides for somebody who does not know that there is a room behind the wall. */
import { beforeAll, expect, it } from 'vitest';
import { Game, idleInput, TICK } from '../src/sim/game';
import { LOCKS, withLock } from '../src/sim/island';
import { physicsReady } from '../src/sim/physics';
import { BOARD, fromHouse } from '../src/sim/vaulthouse';

beforeAll(() => physicsReady);

/** Somebody stands so long at (x, z) in the front room and presses E now and then. Does the lock help in the end? */
function helped(x: number, z: number, seconds: number): boolean {
  const game = new Game(Array.from({ length: 3 }, (_, i) => ({ name: `P${i}`, bot: false, look: i, wants: i === 1 ? 'killer' as const : 'survivor' as const })), 7, withLock(7, 'slides'));
  const { world } = game;
  Object.assign(world, { phase: 'play', killerWait: 9999, time: 25 });
  world.players.forEach((p) => (p.here = true));
  const l = LOCKS[0];
  const [p, board] = [world.players[0], fromHouse(l, BOARD.x, BOARD.z)];
  Object.assign(p, fromHouse(l, x, z), { y: l.y, vx: 0, vy: 0, vz: 0 });
  p.aim = p.yaw = Math.atan2(board.x - p.x, board.z - p.z);
  for (let t = 0; t < seconds; t += TICK) {
    const press = t % 5 < TICK;
    for (const q of world.players) game.drive(q, { ...idleInput(q.aim), ...(q === p && press && { tapUse: true, use: true }) });
    game.step();
  }
  return world.vaults![0].helps;
}

it('helps whoever has only tried the dark map, and not too soon', () => {
  expect(helped(BOARD.x, BOARD.z + 1.2, 60)).toBe(false);
  expect(helped(BOARD.x, BOARD.z + 1.2, 80)).toBe(true);
});

it('does not count for whoever is only in the room', () => {
  expect(helped(3.2, 2.8, 80)).toBe(false);
});
