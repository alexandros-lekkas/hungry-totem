/** Somebody carried is drawn over a shoulder (src/sim/shoulder.ts), and only drawn there. */
import { beforeAll, expect, it } from 'vitest';
import { packFrame } from '../src/net/wire';
import { PERSON, TICK } from '../src/sim/game';
import { landHeight } from '../src/sim/island';
import { physicsReady } from '../src/sim/physics';
import { ride, shoulder } from '../src/sim/shoulder';
import { meadow, moveTo, run, started } from './play';

beforeAll(() => physicsReady);

function carrying() {
  const game = started(4);
  const at = meadow();
  game.world.players.forEach((p, i) => moveTo(p, at.x - 5 + i * 2.5, at.z - 6));
  const [, a, b, c] = game.world.players;
  moveTo(a, at.x, at.z);
  moveTo(b, at.x, at.z + 1);
  a.yaw = a.aim = 0;
  Object.assign(b, { status: 'down', hp: 0, bleed: 60 });
  run(game, 0.3, (id) => (id === a.id ? { grab: true } : {}));
  expect([a.grip, b.heldBy]).toEqual([PERSON + b.id, a.id]);
  return { game, a, b, c };
}

it('lies over the left shoulder, whichever way they turn, and the rules know nothing of it', () => {
  const { game, a, b, c } = carrying();
  const before = [JSON.stringify(game.world), JSON.stringify(packFrame(game.world, 1))];
  for (const yaw of [0, 1.3, -2.6]) {
    const drawn = structuredClone(game.world);
    drawn.players[a.id].yaw = yaw;
    expect(ride(drawn, 1, b.id)).toBe(true);
    expect(ride(drawn, 1, c.id)).toBe(false);
    const q = drawn.players[b.id];
    // To the left of whoever looks along yaw, on their shoulder.
    expect((q.x - a.x) * Math.cos(yaw) - (q.z - a.z) * Math.sin(yaw)).toBeCloseTo(0.27, 5);
    expect(q.y - a.y).toBeCloseTo(1.02, 5);
    expect(Math.hypot(...q.q)).toBeCloseTo(1, 5);
    expect(drawn.players[c.id]).toEqual(c);
  }
  expect([JSON.stringify(game.world), JSON.stringify(packFrame(game.world, 1))]).toEqual(before);
  game.physics.free();
});

it('nobody rides who stands, or whom nobody holds', () => {
  const { game, a, b } = carrying();
  for (const change of [{ status: 'up' }, { heldBy: -1 }] as const) {
    const drawn = structuredClone(game.world);
    Object.assign(drawn.players[b.id], change);
    const was = structuredClone(drawn);
    expect(ride(drawn, 1, b.id)).toBe(false);
    expect(drawn).toEqual(was);
  }
  run(game, TICK, () => ({}));
  expect([a.grip, b.heldBy]).toEqual([-1, -1]);
  expect(shoulder(a).y).toBeGreaterThan(a.y);
  game.physics.free();
});

it('let go of, they come down from the shoulder and not from over the head', () => {
  const { game, a, b } = carrying();
  const picture = structuredClone(game.world);
  const show = () => { picture.time = game.world.time; game.world.players.forEach((p, i) => Object.assign(picture.players[i], structuredClone(p))); ride(picture, picture.time); return picture.players[b.id]; };
  let old = { ...show() };
  run(game, TICK, (id) => (id === a.id ? { grab: true, drop: true } : {}));
  expect(b.heldBy).toBe(-1);
  let [most, high] = [0, 0];
  for (let t = 0; t < 2; t += TICK) {
    const now = show();
    most = Math.max(most, Math.hypot(now.x - old.x, now.y - old.y, now.z - old.z));
    high = Math.max(high, now.y - a.y);
    expect(now.y).toBeGreaterThan(landHeight(now.x, now.z) - 0.1);
    old = { ...now };
    run(game, TICK, () => ({}));
  }
  expect(most).toBeLessThan(0.25);
  expect(high).toBeLessThan(1.3);
  // In the end picture and rules are one again.
  expect([old.x, old.y, old.z]).toEqual([b.x, b.y, b.z].map((v) => expect.closeTo(v, 1)));
  game.physics.free();
});

it('picked up, they swing up to the shoulder and are never there all at once', () => {
  const { game, a, b } = carrying();
  const picture = structuredClone(game.world);
  // First on the ground before the feet, then in the hands.
  const show = (time: number, heldBy: number) => {
    const p = picture.players[b.id];
    Object.assign(p, structuredClone(b), { heldBy, x: a.x, y: a.y, z: a.z + 1 });
    ride(picture, time);
    return { ...p };
  };
  let old = show(10, -1);
  let most = 0;
  for (let i = 1; i < 60; i++) {
    const now = show(10 + i / 60, a.id);
    most = Math.max(most, Math.hypot(now.x - old.x, now.y - old.y, now.z - old.z));
    old = now;
  }
  expect(most).toBeLessThan(0.25);
  expect([old.x, old.y, old.z]).toEqual([shoulder(a).x, shoulder(a).y, shoulder(a).z].map((v) => expect.closeTo(v, 5)));
  game.physics.free();
});
