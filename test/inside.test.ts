/** Whoever the killer stands in is hit whichever way he looks. A step behind him stays safe. */
import { beforeAll, expect, it } from 'vitest';
import { Game, TICK, idleInput, type KillerLook } from '../src/sim/game';
import { isBlocked, landHeight } from '../src/sim/island';
import { physicsReady } from '../src/sim/physics';
import { people } from './play';

beforeAll(() => physicsReady);

function match(look: KillerLook) {
  const game = new Game(people(3), 5, 7), { world } = game;
  Object.assign(world, { phase: 'play', killerWait: 0, killerLook: look, time: 60, bloodMoon: false });
  const k = game.killer!, [p, other] = world.players.filter((q) => q !== k);
  world.players.forEach((q) => (q.here = true));
  // Flat, open ground for all of it.
  let at = { x: 0, z: 0 };
  for (let r = 10; r < 120 && !at.x; r += 3) for (let a = 0; a < 6.28 && !at.x; a += 0.3) {
    const [x, z] = [Math.cos(a) * r, Math.sin(a) * r], h = landHeight(x, z);
    let ok = h > 0.8;
    for (let i = -3; i <= 3 && ok; i++) for (let j = -3; j <= 3 && ok; j++) ok = !isBlocked(x + i, z + j) && Math.abs(landHeight(x + i, z + j) - h) < 0.4;
    if (ok) at = { x, z };
  }
  expect(at.x).not.toBe(0);
  /** One blow of his, with them so far off and so far round from where he looks. Does it land? */
  const blow = (d: number, round: number) => {
    const put = (q: typeof k, x: number, z: number) => Object.assign(q, { x, z, y: landHeight(x, z) + 0.05, vx: 0, vy: 0, vz: 0, yaw: 0, aim: 0, status: 'up', hp: 3, stun: 0, limp: 0, safe: 0, cooldown: 0, windup: 0, hiding: -1, guise: -1, snared: 0, carry: -1, grip: -1 });
    put(other, at.x + 40, at.z + 40); put(k, at.x, at.z);
    const swings = k.swings;
    for (let t = 0; t < 0.5; t += TICK) {
      // Held there, whatever the blow and the shove do.
      if (k.swings === swings) { put(p, at.x + Math.sin(round) * d, at.z + Math.cos(round) * d); Object.assign(k, { x: at.x, z: at.z, vx: 0, vz: 0, yaw: 0, aim: 0 }); }
      for (const q of world.players) game.drive(q, { ...idleInput(0), act: q === k && t < TICK });
      game.step();
    }
    expect(k.swings).toBe(swings + 1);
    return p.hp < 3;
  };
  return { game, blow };
}

it.each(['fisherman', 'clown', 'hermit', 'junkman'] as const)('the %s hits whom he stands in, and nobody a step behind him', (look) => {
  const { game, blow } = match(look);
  const all = [2, 2.4, 2.8, Math.PI, -2.8, -2.4, -2];
  const inside = [0.05, 0.3, 0.55].flatMap((d) => all.map((round) => [d, round] as const)), behind = [0.65, 0.9, 1.3, 1.6, 2.2].flatMap((d) => all.map((round) => [d, round] as const));
  expect(inside.filter(([d, round]) => !blow(d, round))).toEqual([]);
  expect(behind.filter(([d, round]) => blow(d, round))).toEqual([]);
  // Before him it is as it was.
  expect([0.3, 1, 2, 2.6].map((d) => blow(d, 0))).toEqual([true, true, true, true]);
  game.physics.free();
});
