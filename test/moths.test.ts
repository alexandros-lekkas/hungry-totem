import { expect, it } from 'vitest';
import { IN_BOAT, ON_GROUND, type Player, type World } from '../src/sim/game';
import { FLIGHT, Moths } from '../src/sim/moths';

const lay = () => {
  const items = [IN_BOAT, IN_BOAT, ON_GROUND].map((holder, id) => ({ id, kind: ['fuel can', 'battery', 'propeller'][id], holder, lost: 0, x: 0, z: 100 }));
  const who = { id: 1, x: 0, z: 0, lantern: true, role: 'survivor', status: 'up', hiding: -1, carry: -1 };
  const world = { items, phase: 'play', time: 0, bloodMoon: false, players: [who] };
  return { items, who, world: world as unknown as World, p: who as unknown as Player, moths: new Moths() };
};
/** Every flight of so many seconds: how far off the way it was. */
const watch = (s: ReturnType<typeof lay>, seconds: number, from = 0) => {
  const off = new Map<number, number>();
  for (let t = from; t < from + seconds; t += 0.2) {
    s.world.time = t;
    s.moths.step(s.world);
    const f = s.moths.at(s.world, s.p);
    if (f) off.set(f.n, Math.abs(f.way));
    if (f) expect(f.t).toBeLessThanOrEqual(FLIGHT);
  }
  return [...off.values()];
};

it('show the way to the last part, better and better', () => {
  const off = watch(lay(), 400);
  expect(off.length).toBeGreaterThan(20);
  expect(Math.max(...off)).toBeLessThan(0.91);
  expect(Math.max(...off.slice(10))).toBeLessThan(0.23);
  // It is never quite right: a direction, not an arrow.
  expect(off.filter((o) => o > 0.05).length).toBeGreaterThan(off.length / 2);
});

it('stay at the lamp for everything else', () => {
  const cases: ((s: ReturnType<typeof lay>) => void)[] = [
    (s) => (s.items[1].holder = ON_GROUND), (s) => (s.items[2].holder = 4), (s) => (s.items[2].lost = 3), (s) => (s.world.bloodMoon = true),
    (s) => (s.who.lantern = false), (s) => (s.who.role = 'killer'), (s) => (s.who.hiding = 2), (s) => (s.who.status = 'down'), (s) => (s.who.z = 90),
  ];
  for (const change of cases) {
    const s = lay();
    change(s);
    expect(watch(s, 200), String(change)).toEqual([]);
  }
});

it('begin anew when somebody had it and lost it', () => {
  const s = lay();
  watch(s, 200);
  s.items[2].holder = 3;
  watch(s, 1, 200);
  s.items[2].holder = ON_GROUND;
  expect(watch(s, 10, 201)).toEqual([]);
  expect(watch(s, 40, 211).length).toBeGreaterThan(0);
});
