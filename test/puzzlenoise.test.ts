import { expect, it } from 'vitest';
import { Game, type GameEvent } from '../src/sim/game';
import { isKnot, nextOf, sidesOf } from '../src/sim/knots';
import { dist } from '../src/sim/island';
import { AGAIN } from '../src/sim/toll';
import { heard, moveTo, people, run, tap } from './play';

/** Somebody stands at a puzzle, on the side they press next. */
const at = (kind: string) => {
  const g = new Game(people(5), 5, 3);
  Object.assign(g.world, { phase: 'play', killerWait: 0, time: 25 });
  g.world.players.forEach((p) => (p.here = true));
  const item = g.world.items.find((i) => isKnot(i) && i.kind === kind)!, p = g.world.players[1];
  const stand = (k: number) => {
    const a = sidesOf(item)[k];
    moveTo(p, item.x + Math.sin(a) * 1.15, item.z + Math.cos(a) * 1.15, item.y + 0.5);
  };
  const [k] = g.world.players;
  moveTo(k, item.x > 0 ? item.x - 80 : item.x + 80, item.z);
  return { g, item, press: (k: number) => { stand(k); tap(g, 1, { tapUse: true }); } };
};

it('a puzzle groans at the first pull or turn, right or wrong, there, and then keeps quiet as any stuck part does', () => {
  for (const kind of ['propeller', 'fuel can']) for (const wrong of [false, true]) {
    const { g, item, press } = at(kind);
    const right = nextOf(g.world, item);
    press(wrong ? (right + 1) % sidesOf(item).length : right);
    const all = g.events.filter((e) => e.type === 'sound' && e.name === 'groan') as Extract<GameEvent, { type: 'sound' }>[];
    expect(all.length, `${kind}, ${wrong ? 'wrong' : 'right'}`).toBe(1);
    expect(dist(all[0], item)).toBeLessThan(1);
    expect(Object.keys(all[0]).sort()).toEqual(['name', 'type', 'x', 'z']);
    run(g, 1.2);
    press(nextOf(g.world, item));
    expect(heard(g, 'groan')).toBeLessThanOrEqual(1);
    expect(AGAIN).toBeGreaterThan(30);
    g.physics.free();
  }
});
