import { expect, it } from 'vitest';
import { Bots } from '../src/sim/bots';
import { Game, ON_GROUND } from '../src/sim/game';
import { isKnot, logsOn, sidesOf } from '../src/sim/knots';
import { LONG, moveTo, people } from './play';

it('computer friends think at a puzzle about as long as people do, and are wrong now and then', () => {
  const took: Record<string, number[]> = { propeller: [], 'fuel can': [] };
  let wrong = 0;
  for (let map = 1; map <= (LONG ? 40 : 12); map++) for (const kind of ['propeller', 'fuel can']) {
    // One computer friend, on their own at it.
    const g = new Game(people(5).map((s, i) => ({ ...s, bot: i === 1 })), 5, map);
    const item = g.world.items.find((i) => isKnot(i) && i.kind === kind);
    if (!item) { g.physics.free(); continue; }
    Object.assign(g.world, { phase: 'play', killerWait: 9999, time: 25 });
    g.world.players.forEach((p) => (p.here = true));
    const bots = new Bots(g, map), p = g.world.players[1], a = sidesOf(item)[0];
    moveTo(p, item.x + Math.sin(a) * 1.5, item.z + Math.cos(a) * 1.5, item.y + 0.5);
    while (item.stuck > 0 && item.holder === ON_GROUND && g.world.time < 145) {
      const was = item.stuck;
      g.drive(p, bots.think(p));
      g.step();
      if (kind === 'propeller' && item.stuck > 0 && item.stuck !== was && logsOn(item.stuck) === logsOn(was)) wrong++;
    }
    expect(item.stuck, `${kind} on ${map}`).toBe(0);
    took[kind].push(g.world.time - 25);
    g.physics.free();
  }
  const middle = (kind: string) => took[kind].sort((x, y) => x - y)[took[kind].length >> 1];
  console.log('logs', took.propeller.map(Math.round).join(' '), '| pointers', took['fuel can'].map(Math.round).join(' '), '| wrong pulls', wrong);
  expect(middle('propeller')).toBeGreaterThan(8.5);
  expect(middle('propeller')).toBeLessThan(16);
  expect(middle('fuel can')).toBeGreaterThan(14);
  // A wrong turn costs several more, so a few take long.
  expect(middle('fuel can')).toBeLessThan(60);
  expect(wrong).toBeGreaterThan(0);
});
