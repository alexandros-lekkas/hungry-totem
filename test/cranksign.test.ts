/** An open gate asks nobody to crank. */
import { beforeAll, expect, it } from 'vitest';
import { Game, TICK, idleInput, type Input } from '../src/sim/game';
import { LOCKS, withLock } from '../src/sim/island';
import { mainOffer } from '../src/sim/offer';
import { physicsReady } from '../src/sim/physics';
import { BOARD, PROJECTOR, fromHouse, plateX } from '../src/sim/vaulthouse';
import { plateAt, projectorAt, touchFor } from '../src/sim/vaults';

beforeAll(() => physicsReady);

function begin() {
  const game = new Game(Array.from({ length: 5 }, (_, i) => ({ name: `P${i}`, bot: false, look: i, wants: i === 1 ? 'killer' as const : 'survivor' as const })), 7, withLock(7, 'slides'));
  Object.assign(game.world, { phase: 'play', killerWait: 9999, time: 25 });
  const l = LOCKS[0];
  const m = {
    l,
    get w() { return game.world; },
    get v() { return game.world.vaults![0]; },
    put: (id: number, x: number, z: number, look: { x: number; z: number }) => {
      const p = m.w.players[id];
      Object.assign(p, fromHouse(l, x, z), { y: l.y, vx: 0, vy: 0, vz: 0, stun: 0, limp: 0, grounded: true });
      p.aim = p.yaw = Math.atan2(look.x - p.x, look.z - p.z);
    },
    run: (seconds: number, keys: Record<number, Partial<Input>> = {}) => {
      for (let t = 0; t < seconds - TICK / 2; t += TICK) {
        for (const p of m.w.players) game.drive(p, { ...idleInput(p.aim), here: true, ...keys[p.id] });
        game.step();
      }
    },
    crank: (id: number) => m.put(id, PROJECTOR.x + 1.2, PROJECTOR.z, projectorAt(l)),
    push: (id: number, k: number, keys: Record<number, Partial<Input>> = {}) => { m.put(id, plateX(k), BOARD.z + 1, plateAt(l, k)); m.run(TICK, { ...keys, [id]: { tapUse: true, use: true } }); },
  };
  return m;
}

it('leaves the hands of whoever cranks as the gate opens, and asks for nothing while it is open', () => {
  const m = begin(), hold = { 0: { use: true } }, [a] = m.w.players;
  // A traitor who holds on beside a friend confesses nothing by it.
  a.role = 'traitor';
  m.crank(0);
  m.put(3, PROJECTOR.x - 0.75, PROJECTOR.z, projectorAt(m.l));
  m.run(5, hold);
  const sign = () => [touchFor(m.w, a)?.do, mainOffer(m.w, a)?.does === 'wind'];
  expect([...sign(), a.hold > 4]).toEqual(['wind', true, true]);
  for (const k of [...m.v.answer]) { m.push(2, k, hold); m.run(0.4, hold); }
  expect([m.v.open, m.v.helps, a.hold, ...sign()]).toEqual([true, false, 0, undefined, false]);
  const { lit } = m.v;
  m.run(3, hold);
  expect([a.hold, m.v.lit]).toEqual([0, lit]);
  // A plate lets the gate down again: then it is wanted again.
  m.push(2, 0);
  expect([m.v.open, ...sign()]).toEqual([false, 'wind', true]);
});
