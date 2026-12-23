import { expect, it } from 'vitest';
import { IN_BOAT, ON_GROUND, type Player, type World } from '../src/sim/game';
import { Fallen } from '../src/fallen';

const part = (id: number, holder = ON_GROUND) => ({ id, kind: 'battery', holder, lost: 0, x: 0, z: 0 });
const watch = (far: number, role = 'survivor') => {
  const items = [part(0), part(1)];
  const memory = new Fallen();
  const see = (time: number) => memory.update({ items } as unknown as World, { x: far, z: 0, role } as Player, time);
  see(0);
  return { items, memory, see };
};

it('says nothing about a part nobody has found', () => {
  const { memory, see } = watch(3);
  see(1);
  expect(memory.handled.size + memory.fell.size).toBe(0);
});

it('remembers where a part fell only for who was near, and until it is picked up', () => {
  for (const [far, role, sees] of [[10, 'survivor', true], [40, 'survivor', false], [10, 'killer', false]] as const) {
    const { items, memory, see } = watch(far, role);
    items[0].holder = 2;
    see(1);
    items[0].holder = ON_GROUND;
    see(2);
    expect(memory.handled.has(0)).toBe(true);
    expect(memory.fell.has(0), `${role} at ${far} m`).toBe(sees);
    items[0].holder = IN_BOAT;
    see(3);
    expect(memory.fell.size).toBe(0);
  }
});

it('forgets a part that the sea took', () => {
  const { items, memory, see } = watch(5);
  items[1].holder = 1;
  see(1);
  Object.assign(items[1], { holder: ON_GROUND });
  see(2);
  expect(memory.fell.has(1)).toBe(true);
  items[1].lost = 6;
  see(3);
  expect(memory.fell.size).toBe(0);
});
