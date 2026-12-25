import { expect, it } from 'vitest';
import { ON_GROUND, TICK, type Game } from '../src/sim/game';
import { EDGE, buildIsland, isBlocked, landHeight, sizeFor } from '../src/sim/island';
import { meadow, moveTo, run, started } from './play';

type Inside = { advance: () => void; quiet: () => boolean };
const inside = (game: Game) => game.physics as unknown as Inside;
/** How often the physics is worked out in these seconds. */
function worked(game: Game, seconds: number, press?: Parameters<typeof run>[2]): number {
  const physics = inside(game);
  const { advance } = physics;
  let n = 0;
  physics.advance = () => { n++; advance.call(physics); };
  run(game, seconds, press);
  physics.advance = advance;
  return n;
}
const gather = (game: Game) => {
  const at = meadow();
  game.world.players.forEach((p, i) => moveTo(p, at.x + i * 2 - 2, at.z));
};

it('rests while everything lies still, and wakes when somebody walks into a crate', () => {
  const game = started(3, 4);
  gather(game);
  // The last coconut has rolled out by then.
  run(game, 18);
  expect(worked(game, 2)).toBe(0);
  const i = game.world.props.findIndex((o) => o.kind === 'crate');
  const crate = game.world.props[i];
  const [p] = game.world.players;
  const before = { x: crate.x, z: crate.z };
  // From four metres off, straight at it. What stands in the way turns up from one side at most.
  for (const a of [0, 1.57, 3.14, 4.71]) {
    moveTo(p, before.x + Math.sin(a) * 4, before.z + Math.cos(a) * 4, crate.y + 0.5);
    if (!worked(game, 1.5, (id) => (id === p.id ? { mx: -Math.sin(a), mz: -Math.cos(a) } : {}))) continue;
    if (Math.hypot(crate.x - before.x, crate.z - before.z) > 0.05) return;
  }
  expect.unreachable('the crate never moved');
});

it('a match goes the same way whether it rests or not', () => {
  const [a, b] = [started(3, 4), started(3, 4)];
  inside(b).quiet = () => false;
  for (const game of [a, b]) {
    gather(game);
    run(game, 14);
    // A hard blow in the middle of the rest.
    game.topple(game.world.players[1], 0.95, 9.5, 5.2, 0);
    run(game, 4);
  }
  expect(a.world.players).toEqual(b.world.players);
  expect(a.world.props).toEqual(b.world.props);
  expect(a.world.items).toEqual(b.world.items);
});

/** Leaves a thing here, and what it does when it may sleep and when it may not. */
function lying(place: { x: number; y: number; z: number }, seconds: number) {
  return [true, false].map((may) => {
    const game = started(3, 4);
    gather(game);
    const item = game.world.items.find((i) => i.kind === 'fuel can')!;
    // Free: a riddle (knots.ts) is held fast where it was tied, and never lies in the water.
    Object.assign(item, { holder: ON_GROUND, hot: 0, lost: 0, thrower: -1, stuck: 0, ...place });
    game.physics.placeItem(item.id, place.x, place.y, place.z);
    const physics = game.physics as unknown as { still: number[]; items: { isSleeping: () => boolean; wakeUp: () => void }[] };
    for (let t = 0; t < seconds; t += 0.5) {
      if (!may) physics.still.fill(0);
      run(game, 0.5);
    }
    return { game, item, body: physics.items[item.id] };
  });
}

it('sleeps on a slope without hanging there, close to where it would be anyway, and wakes when it is moved', () => {
  buildIsland(4, sizeFor(3));
  const steep = [];
  for (let x = -EDGE + 12; x < EDGE - 12 && steep.length < 5; x += 9) for (let z = -EDGE + 12; z < EDGE - 12 && steep.length < 5; z += 9) {
    const [h, a, b] = [landHeight(x, z), landHeight(x + 1, z) - landHeight(x - 1, z), landHeight(x, z + 1) - landHeight(x, z - 1)];
    const rise = Math.hypot(a, b) / 2;
    if (h > 1 && rise > 0.35 && rise < 0.9 && !isBlocked(x, z)) { steep.push({ x, y: h + 0.8, z }); z += 40; }
  }
  expect(steep.length).toBe(5);
  let slept = 0;
  for (const at of steep) {
    const [sleeps, wakes] = lying(at, 10);
    expect(Math.hypot(sleeps.item.x - wakes.item.x, sleeps.item.y - wakes.item.y, sleeps.item.z - wakes.item.z), JSON.stringify(at)).toBeLessThan(1);
    if (!sleeps.body.isSleeping()) continue;
    slept++;
    // It hung in the air if it fell now.
    const { y } = sleeps.item;
    sleeps.body.wakeUp();
    run(sleeps.game, 0.5);
    expect(y - sleeps.item.y, JSON.stringify(at)).toBeLessThan(0.1);
    // Put down again higher up, without a push, it falls at once.
    run(sleeps.game, 6);
    sleeps.game.physics.placeItem(sleeps.item.id, sleeps.item.x, sleeps.item.y + 2, sleeps.item.z);
    const high = sleeps.item.y + 2;
    run(sleeps.game, 1.5);
    expect(high - sleeps.item.y, JSON.stringify(at)).toBeGreaterThan(1.5);
  }
  expect(slept).toBeGreaterThan(2);
});

it('does the same in the water as ever', () => {
  // The island the water is looked for on.
  buildIsland(4, sizeFor(3));
  const at = { x: 0, y: 0.6, z: 0 };
  for (let a = 0; a < 6.28 && !at.x; a += 0.3) for (let r = 40; r < EDGE - 4 && !at.x; r += 2) if (landHeight(Math.sin(a) * r, Math.cos(a) * r) < -1) Object.assign(at, { x: Math.sin(a) * r, z: Math.cos(a) * r });
  expect(at.x).not.toBe(0);
  const [one, other] = lying(at, 12);
  expect(one.item).toEqual(other.item);
});

it('wakes when what it lies on is taken away, or a gate is, and falls all the way', () => {
  const game = started(3, 4);
  gather(game);
  const i = game.world.props.findIndex((o) => o.kind === 'crate');
  const crate = game.world.props[i];
  const item = game.world.items.find((o) => o.kind === 'fuel can')!;
  const place = meadow();
  const y = landHeight(place.x, place.z);
  type Body = { setTranslation: (at: object, wake: boolean) => void; setRotation: (q: object, wake: boolean) => void; setLinvel: (v: object, wake: boolean) => void; sleep: () => void; isSleeping: () => boolean };
  const bodies = game.physics as unknown as { props: Body[]; items: Body[] };
  // Out of everybody's way.
  game.world.players.forEach((p, n) => moveTo(p, place.x + 5 + n, place.z));
  bodies.props[i].setTranslation({ x: place.x, y: y + 0.6, z: place.z }, true);
  bodies.props[i].setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
  bodies.props[i].setLinvel({ x: 0, y: 0, z: 0 }, true);
  run(game, 1);
  Object.assign(item, { holder: ON_GROUND, hot: 0, lost: 0, thrower: -1, stuck: 0 });
  game.physics.placeItem(item.id, crate.x, crate.y + 0.7, crate.z);
  run(game, 2);
  bodies.items[item.id].sleep();
  bodies.props[i].sleep();
  run(game, 0.5);
  expect(bodies.items[item.id].isSleeping()).toBe(true);
  const high = item.y;
  expect(high - y).toBeGreaterThan(0.5);
  // Somebody carries the crate off.
  bodies.props[i].setTranslation({ x: place.x - 3, y: y + 0.6, z: place.z }, true);
  run(game, 3);
  expect(item.y - landHeight(item.x, item.z)).toBeLessThan(0.3);
  // And a gate that things lean on.
  const gate = { x: item.x, z: item.z, y0: y + 2, y1: y + 2.2, r: 0, hx: 1, hz: 1, sin: 0, cos: 1, bounce: 0 };
  const own = game.physics.doors.bind(game.physics);
  game.physics.doors = (now) => own([...now, gate]);
  run(game, TICK);
  game.physics.placeItem(item.id, gate.x, y + 2.4, gate.z);
  run(game, 2);
  bodies.items[item.id].sleep();
  run(game, 0.5);
  expect(item.y - y).toBeGreaterThan(1.9);
  game.physics.doors = own;
  run(game, 3);
  expect(item.y - landHeight(item.x, item.z)).toBeLessThan(0.3);
});

it('falls when it is lifted out of its sleep without a push, a thing as well as a crate', () => {
  const game = started(3, 4);
  gather(game);
  run(game, 14);
  type Body = { translation: () => { x: number; y: number; z: number }; setTranslation: (at: object, wake: boolean) => void; sleep: () => void; wakeUp: () => void; isSleeping: () => boolean };
  const physics = game.physics as unknown as { still: number[]; calm: number[]; items: Body[]; props: Body[] };
  const thing = game.world.items.findIndex((i) => i.holder === ON_GROUND && i.lost <= 0 && !(i.stuck > 100));
  const crate = game.world.props.findIndex((o) => o.kind === 'crate' && landHeight(o.x, o.z) > 1);
  for (const [body, count, i] of [[physics.items[thing], physics.still, thing], [physics.props[crate], physics.calm, crate]] as const) {
    // All else is asleep, and this one is about to be after three calm seconds.
    for (const b of [...physics.items, ...physics.props]) b.sleep();
    body.wakeUp();
    count[i] = 180;
    run(game, TICK);
    expect(body.isSleeping()).toBe(true);
    run(game, 0.2);
    const at = body.translation();
    body.setTranslation({ x: at.x, y: at.y + 1.5, z: at.z }, true);
    run(game, 1.5);
    expect(at.y + 1.5 - body.translation().y).toBeGreaterThan(1);
  }
});
