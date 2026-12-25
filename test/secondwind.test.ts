/** Out of breath nobody runs before a third of it is back, on any device. */
import { expect, it } from 'vitest';
import { Game, TICK } from '../src/sim/game';
import { WIND, idleInput, movePlayer } from '../src/sim/move';
import { people } from './play';

it.each(['survivor', 'killer'] as const)('a %s who never lets go runs in long stretches, not in little ones', (role) => {
  const { world } = new Game(people(5), 3, 7);
  const p = world.players.find((q) => q.role === role)!;
  const from = { x: p.x, y: p.y, z: p.z };
  const twin = structuredClone(p);
  const began: number[] = [];
  for (let i = 0, ran = false; i < 40 / TICK; i++) {
    for (const q of [p, twin]) {
      // Round and round on the spot where he began, so that nothing stands in his way.
      Object.assign(q, from);
      movePlayer(q, { ...idleInput(0), mz: 1, sprint: true }, TICK, false, false);
    }
    const runs = p.rest === 0;
    if (runs && !ran) began.push(p.stamina);
    ran = runs;
    if (p.tired) expect(p.rest === 0 && p.stamina > 0).toBe(false);
  }
  expect(began.length).toBeGreaterThan(2);
  for (const stamina of began.slice(1)) expect(stamina).toBeGreaterThan(WIND - 1);
  // The guest's own copy goes the same way as the host's.
  expect(twin).toEqual(p);
});
