/** Work on something stuck gives itself away after a while: where, never who, and with a pause. */
import { describe, expect, it } from 'vitest';
import { Bots } from '../src/sim/bots';
import { isJammed, isLocked, type Game, type GameEvent } from '../src/sim/game';
import { dist } from '../src/sim/island';
import { AGAIN, LONG, Toll } from '../src/sim/toll';
import { heard, moveTo, run, started } from './play';

const world = (time: number) => ({ phase: 'play', killerWait: 0, sailing: 0, time }) as Game['world'];
/** A blow a second there, from one time to another. When it groaned. */
const hits = (toll: Toll, from: number, to: number, x = 0) => {
  const told: number[] = [];
  for (let t = from; t <= to; t++) if (toll.heard(world(t), 'clang', { x, z: 0 })) told.push(t);
  return told;
};

describe('the groan', () => {
  it('comes after twenty seconds of work, never at the start, and the same thing keeps quiet for a while', () => {
    const told = hits(new Toll(), 100, 200);
    expect(told[0]).toBe(100 + LONG);
    expect(told[1]).toBe(100 + LONG + AGAIN);
  });
  it('forgets work that was left alone, and hears a second place', () => {
    const toll = new Toll();
    expect(hits(toll, 100, 115)).toEqual([]);
    expect(hits(toll, 160, 175)).toEqual([]);
    expect(hits(toll, 200, 221, 80)).toEqual([220]);
  });
  it('comes when a propeller gives way, there, and says no more than that', () => {
    const game = started(3, 2);
    const jam = game.world.items.find(isJammed)!;
    expect(jam).toBeTruthy();
    const [k, a, b] = game.world.players;
    moveTo(k, jam.x + 60, jam.z); moveTo(b, jam.x + 70, jam.z);
    moveTo(a, jam.x + 0.8, jam.z, jam.y + 0.5);
    const at = { x: jam.x, z: jam.z };
    run(game, 5, (id) => (id === 1 ? { use: true } : {}));
    expect(heard(game, 'groan')).toBe(0);
    run(game, 8, (id) => (id === 1 ? { use: true } : {}));
    const all = game.events.filter((e) => e.type === 'sound' && e.name === 'groan') as Extract<GameEvent, { type: 'sound' }>[];
    expect(all.length).toBe(1);
    expect(dist(all[0], at)).toBeLessThan(3);
    expect(Object.keys(all[0]).sort()).toEqual(['name', 'type', 'x', 'z']);
  });
  it('draws the computer killer from afar more often than not, but not always', () => {
    let goes = 0;
    for (let s = 0; s < 40; s++) {
      const game = started(3, 2);
      const bots = new Bots(game, s), k = game.killer!;
      bots.think(k);
      const lock = game.world.items.find((i) => isLocked(i) || isJammed(i))!;
      moveTo(k, lock.x + 70, lock.z);
      const mind = bots.mind(k.id) as unknown as { noise?: { x: number; z: number } };
      mind.noise = undefined;
      bots.hear({ type: 'sound', name: 'groan', x: lock.x, z: lock.z });
      if (mind.noise && dist(mind.noise, lock) < 25) goes++;
    }
    expect(goes).toBeGreaterThan(20);
    expect(goes).toBeLessThan(40);
  });
});
