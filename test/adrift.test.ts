/** A part that somebody keeps far out at sea, where no friend and no killer comes. */
import { beforeAll, describe, expect, it } from 'vitest';
import { Game, ON_GROUND, TICK, type Player, type Role } from '../src/sim/game';
import { BOAT, PIER_SIZE, buildIsland, dist, inlandAt, landHeight, pierPoint, sizeFor, type Vec2 } from '../src/sim/island';
import { Pose } from '../src/sim/move';
import { physicsReady } from '../src/sim/physics';
import { joined } from '../src/sim/stranded';
import { run } from './play';
import { gettable } from './storm';

beforeAll(() => physicsReady);

/** The sea takes a part after this long. Not imported: the test also runs on the game as it was. */
const TAKES = 25;

function match(role: Role, seed = 1) {
  const game = new Game((['killer', role, 'survivor', 'survivor'] as Role[]).map((wants, i) => ({ name: `P${i}`, bot: false, look: i, wants })), seed);
  Object.assign(game.world, { phase: 'play', killerWait: 0, time: 25 });
  const p = game.world.players[1];
  const part = game.parts[0];
  game.physics.takeItem(part.id);
  Object.assign(part, { holder: p.id, stuck: 0 });
  p.carry = part.id;
  return { game, p, part };
}
const swim = (p: Player, at: Vec2) => Object.assign(p, { ...at, y: -1.05, vx: 0, vy: 0, vz: 0, pose: Pose.swim, grounded: true });
/** As far from land as anybody can swim, in this direction from the middle of the island. */
function outAt(way: number): Vec2 {
  let r = 290;
  const at = () => ({ x: Math.cos(way) * r, z: Math.sin(way) * r });
  while (inlandAt(at().x, at().z) < -27) r -= 0.5;
  return at();
}
/** Seconds until it is out of their hands, or `most`. */
function held(game: Game, p: Player, most: number): number {
  for (let t = 0; t < most / TICK; t++) {
    if (p.carry < 0) return t * TICK;
    run(game, TICK);
  }
  return most;
}

describe('a part kept out at sea', () => {
  it.each(['traitor', 'survivor'] as const)('is taken by the sea from a %s, and comes ashore at the nearest beach', (role) => {
    // Off the pier, and off other coasts.
    for (const way of [-1, 0.5, 2.2, 4]) {
      const { game, p, part } = match(role, 1);
      const at = way < 0 ? pierPoint(40) : outAt(way);
      swim(p, at);
      expect(p.role).toBe(role);
      // Away from the pier the current has whoever holds it sooner (current.ts), and the part with them.
      const after = held(game, p, 40);
      if (way < 0) expect(after).toBeCloseTo(TAKES, 0);
      else expect([after > 8, after < TAKES + 0.5]).toEqual([true, true]);
      expect(game.world.players.every((q) => q.carry !== part.id)).toBe(true);
      run(game, 8);
      expect([part.holder, part.lost <= 0]).toEqual([ON_GROUND, true]);
      expect(landHeight(part.x, part.z)).toBeGreaterThan(0);
      expect(joined(part.x, part.z)).toBe(true);
      // No other dry ground is much nearer to where they were.
      let nearest = Infinity;
      for (let x = -70; x <= 70; x++) for (let z = -70; z <= 70; z++) {
        const spot = { x: at.x + x, z: at.z + z };
        if (joined(spot.x, spot.z) && landHeight(spot.x, spot.z) > 0.4) nearest = Math.min(nearest, dist(spot, at));
      }
      expect(dist(part, at)).toBeLessThan(nearest + 3);
      expect(gettable(game.world.players[2], part)).toBe(true);
      game.physics.free();
    }
  });

  it('is gone after the same time whoever holds it, so it gives nobody away', () => {
    const [a, b] = (['traitor', 'survivor'] as const).map((role) => {
      const { game, p } = match(role);
      swim(p, pierPoint(40));
      const at = held(game, p, 40);
      const splashes = game.events.filter((e) => e.type === 'sound' && e.name === 'splash').length;
      game.physics.free();
      return { at, splashes };
    });
    expect(a).toEqual(b);
    expect(a.at).toBeLessThan(40);
  });

  it('is not saved by a moment nearer to land', () => {
    const { game, p } = match('traitor');
    swim(p, pierPoint(40));
    run(game, TAKES - 5);
    swim(p, pierPoint(26));
    run(game, 4);
    expect(p.carry).toBeGreaterThanOrEqual(0);
    swim(p, pierPoint(40));
    expect(held(game, p, 40)).toBeLessThan(10);
    game.physics.free();
  });

  it('stays with whoever only swims past, or waits in the water beside the boat', () => {
    const { game, p, part } = match('survivor');
    swim(p, pierPoint(40));
    run(game, TAKES - 5);
    swim(p, pierPoint(PIER_SIZE.length + 1.5, 3.6));
    run(game, 45);
    expect([p.carry, part.holder]).toEqual([part.id, p.id]);
    game.physics.free();
  });

  it('is never taken at the pier or the boat, on any island', () => {
    for (const map of [35 * 7919, 103 * 7919, 1]) {
      buildIsland(map, sizeFor(8));
      for (let out = 0; out <= PIER_SIZE.length + 1.5; out += 1.5) for (const side of [-6, 1, 8]) expect(inlandAt(pierPoint(out, side).x, pierPoint(out, side).z)).toBeGreaterThan(-21);
      expect(inlandAt(BOAT.x, BOAT.z)).toBeGreaterThan(-21);
    }
  });
});
