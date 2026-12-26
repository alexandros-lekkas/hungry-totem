/** The crank in the post office and a jammed part want somebody close: hands reach them from 1.4 m, so E, its sign and the computers work from there. */
import { beforeAll, expect, it } from 'vitest';
import { Bots } from '../src/sim/bots';
import { AT_HAND, Game, JAM, ON_GROUND, TICK, idleInput, isJammed, movePlayer, type Player } from '../src/sim/game';
import { LOCKS, dist, floorAt, pushOut, withLock, type Vec2 } from '../src/sim/island';
import { reach } from '../src/sim/move';
import { mainOffer } from '../src/sim/offer';
import { physicsReady } from '../src/sim/physics';
import { projectorAt, touchFor } from '../src/sim/vaults';
import { PROJECTOR, fromHouse, inHouse } from '../src/sim/vaulthouse';
import { LONG, people, run } from './play';

beforeAll(() => physicsReady);

function begin(map: number, bots = false) {
  const game = new Game(people(5).map((s, i) => ({ ...s, bot: bots && i !== 0 })), 5, map);
  Object.assign(game.world, { phase: 'play', killerWait: 9999, time: 25 });
  game.world.players.forEach((p) => (p.here = true));
  run(game, 0.5);
  return game;
}
/** A part that is jammed, and not tied up in a riddle. */
const jamOf = (game: Game) => Object.assign(game.world.items.find((i) => isJammed(i) && i.holder === ON_GROUND)!, { stuck: JAM });
const put = (p: Player, at: Vec2, y: number, to: Vec2) => {
  Object.assign(p, { x: at.x, z: at.z, y: floorAt(at.x, at.z, y + 0.8, 0.3).y, vx: 0, vy: 0, vz: 0, stun: 0, limp: 0, grounded: true });
  p.aim = p.yaw = Math.atan2(to.x - p.x, to.z - p.z);
};
const crew = (game: Game) => game.world.players.filter((p) => p.role !== 'killer');

it('pulls a jammed part from 1.4 m, and the sign says so from there on', () => {
  const game = begin(2), jam = jamOf(game), [a, b] = crew(game);
  put(b, { x: jam.x, z: jam.z - 1.9 }, jam.y, jam);
  for (const [d, works] of [[1.95, false], [1.5, false], [1.3, true], [0.8, true]] as const) {
    put(a, { x: jam.x + d, z: jam.z }, jam.y, jam);
    a.hold = b.hold = 0;
    const sign = mainOffer(game.world, a);
    expect(sign?.text === 'Hold to pull it loose' && sign.on.id === jam.id, `sign from ${d} m`).toBe(works);
    const before = jam.stuck;
    run(game, 0.5, (id) => (id === a.id || id === b.id ? { use: true } : {}));
    // The second one stands too far off to count as a helper.
    expect(before - jam.stuck, `from ${d} m`).toBeCloseTo(works ? 0.5 : 0, 1);
  }
  game.physics.free();
});

it('turns the crank from 1.4 m, and the sign says so from there on', () => {
  const game = begin(withLock(7, 'slides')), [a] = crew(game), l = LOCKS[0], v = game.world.vaults![0];
  // Whoever comes in sees it glimmer once: that is over before the first try.
  put(a, fromHouse(l.lamp, PROJECTOR.x + 1.8, PROJECTOR.z), l.y, projectorAt(l));
  run(game, 0.5);
  for (const [d, works] of [[1.8, false], [1.45, false], [1.35, true], [0.8, true]] as const) {
    v.lit = 0;
    put(a, fromHouse(l.lamp, PROJECTOR.x + d, PROJECTOR.z), l.y, projectorAt(l));
    expect(touchFor(game.world, a)?.do === 'wind', `touch from ${d} m`).toBe(works);
    expect(mainOffer(game.world, a)?.does === 'wind', `sign from ${d} m`).toBe(works);
    let most = 0;
    for (let t = 0; t < 1.6; t += TICK) { run(game, TICK, (id) => (id === a.id ? { use: true } : {})); most = Math.max(most, v.lit! - game.world.time); }
    expect(most > 5, `from ${d} m`).toBe(works);
  }
  game.physics.free();
});

it('lets everybody come that close: to the crank from every side, to a part from at least half of the directions one can come from', () => {
  for (const map of LONG ? Array.from({ length: 40 }, (_, i) => i) : [2, 5, 26]) for (const crank of [false, true]) {
    const game = begin(crank ? withLock(map, 'slides') : map), l = LOCKS[0];
    const at = crank ? { ...projectorAt(l), y: l.y } : jamOf(game);
    let sides = 0, good = 0;
    for (let a = 0; a < 6.28; a += 0.5236) {
      const p = { ...crew(game)[0] };
      put(p, { x: at.x + Math.sin(a) * 1.85, z: at.z + Math.cos(a) * 1.85 }, at.y, at);
      const free = { x: p.x, y: p.y, z: p.z };
      pushOut(free, 0.33, 1.7);
      if (dist(free, p) > 0.02 || reach(p, at) > 2.1 || (crank && !inHouse(l, p))) continue;
      sides++;
      // Straight on, or a little round what stands there.
      const close = [0, 0.9, -0.9, 1.5, -1.5].some((side) => {
        const q = structuredClone(p);
        for (let t = 0; t < 3; t += TICK) {
          const to = Math.atan2(at.x - q.x, at.z - q.z) + (t > 0.3 && t < 1.5 ? side : 0);
          movePlayer(q, { ...idleInput(to), mx: Math.sin(to), mz: Math.cos(to) }, TICK, false, false);
          if (reach(q, at) < AT_HAND) return true;
        }
        return false;
      });
      if (close) good++;
      // The wall of a house may stand on one side of a part, and then one walks round. Nothing stands round the crank.
      else expect(crank, `island ${map}, crank, from ${a.toFixed(1)}`).toBe(false);
    }
    expect(sides).toBeGreaterThan(3);
    expect(good / sides, `island ${map}, ${crank ? 'crank' : 'part'}: ${good} of ${sides} directions`).toBeGreaterThanOrEqual(0.5);
    game.physics.free();
  }
});

it('is done by computer friends, both of it', () => {
  const took: string[] = [];
  for (const map of LONG ? Array.from({ length: 20 }, (_, i) => i + 1) : [1, 2, 7]) for (const crank of [false, true]) {
    const game = begin(crank ? withLock(map, 'slides') : map, true), l = LOCKS[0], { world } = game;
    const bots = new Bots(game, 5), jam = crank ? undefined : jamOf(game), v = world.vaults?.[0];
    const [p, ...rest] = crew(game).filter((q) => q.bot);
    // The others are far away and stay there.
    for (const q of [...rest, ...world.players.filter((o) => !o.bot || o.role === 'killer')]) Object.assign(q, { status: 'away' as never });
    put(p, crank ? fromHouse(l, -2.2, 1.2) : { x: jam!.x + 1.9, z: jam!.z }, crank ? l.y : jam!.y, crank ? projectorAt(l) : jam!);
    const from = world.time, done = () => (crank ? v!.open : jam!.stuck <= 0), most = crank ? 240 : 60;
    let wound = false;
    while (!done() && world.time - from < most) {
      game.drive(p, bots.think(p));
      game.step();
      wound ||= touchFor(world, p)?.do === 'wind' && p.hold > 1;
    }
    took.push(`${map} ${crank ? 'crank' : 'part'} ${done() && (!crank || wound) ? (world.time - from).toFixed(0) : 'NOT'}`);
    game.physics.free();
  }
  // Alone on some islands it has other plans than the lock.
  expect(took.filter((t) => t.includes('NOT')).length / took.length, took.join(', ')).toBeLessThan(LONG ? 0.15 : 0.01);
});
