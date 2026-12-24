import { beforeAll, expect, test } from 'vitest';
import { Game } from '../src/sim/game';
import { buildIsland, landHeight, sizeFor } from '../src/sim/island';
import { idleInput } from '../src/sim/move';
import { physicsReady } from '../src/sim/physics';

beforeAll(() => physicsReady);

const begin = (map: number, players: number, seed: number) => {
  buildIsland(map, sizeFor(players));
  const game = new Game(Array.from({ length: players }, (_, i) => ({ name: `B${i}`, bot: true, look: i })), seed, map, undefined, sizeFor(players));
  game.world.phase = 'play';
  game.world.killerWait = 999;
  return game;
};
/** What is lost or stays under the ground while nobody moves. */
const gone = (game: Game, seconds: number) => {
  const w = game.world;
  const below = w.items.map(() => 0);
  const bad = new Set<string>();
  for (let t = 0; t < seconds * 60; t++) {
    for (const p of w.players) game.drive(p, idleInput(p.aim));
    game.step();
    for (const i of w.items) {
      if (i.holder !== -1) continue;
      below[i.id] = i.lost <= 0 && i.y < landHeight(i.x, i.z) - 0.25 ? below[i.id] + 1 : 0;
      if (i.lost > 0 || below[i.id] > 5) bad.add(`${i.kind} ${i.id}`);
    }
  }
  return [...bad];
};

test('nothing starts where it does not stay', () => {
  // A fuel can and a bandage under a log, the totem half in the foot of a cliff, and a propeller that rolled off the volcano. They turned up elsewhere.
  for (const [map, players] of [[7075642573, 8], [4691404575, 3], [7141411153, 3], [8155315379, 3]]) expect(gone(begin(map, players, (map * 31 + 7) >>> 0), 5.5)).toEqual([]);
});

test('what is pressed through the ground comes back up beside it', () => {
  const game = begin(7075642573, 8, 5);
  const { items, props } = game.world;
  const things = items.filter((i) => i.holder === -1);
  const logs = props.filter((p) => p.kind === 'log').slice(0, things.length);
  const put = game as unknown as { putDown(i: unknown, at: unknown): void };
  logs.forEach((o, k) => put.putDown(things[k], { x: o.x + 0.1, z: o.z + 0.6, y: landHeight(o.x + 0.1, o.z + 0.6) }));
  expect(gone(game, 6)).toEqual([]);
  logs.forEach((o, k) => expect(Math.hypot(things[k].x - o.x, things[k].z - o.z)).toBeLessThan(8));
});

test('what is let go of against a cliff does not start inside it', () => {
  const game = begin(4294968405, 5, 5);
  const { items, players } = game.world;
  const [p, thing] = [players[1], items.find((i) => i.kind === 'fuel can' && i.holder === -1)!];
  const let_ = game as unknown as { release(p: unknown, push: number, lift: number): void };
  game.physics.takeItem(thing.id);
  let cliffs = 0;
  for (let x = -120; x <= 120 && cliffs < 40; x += 1.5) for (let z = -120; z <= 120 && cliffs < 40; z += 1.5) {
    const y = landHeight(x, z);
    const aim = [0, 1.57, 3.14, -1.57].find((a) => landHeight(x + Math.sin(a) * 0.7, z + Math.cos(a) * 0.7) > y + 1.8);
    if (aim === undefined || y < 0.5) continue;
    cliffs++;
    Object.assign(p, { x, y, z, aim, vx: 0, vz: 0, carry: thing.id });
    thing.holder = p.id;
    let_.release(p, 1.2, 1);
    expect(thing.y).toBeGreaterThan(landHeight(thing.x, thing.z));
    game.physics.takeItem(thing.id);
  }
  expect(cliffs).toBeGreaterThan(20);
});
