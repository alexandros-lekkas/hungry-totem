/** The gulls on the pier tell whether somebody walks there, never who, and nothing of whoever creeps, hides or keeps under. */
import * as THREE from 'three';
import { beforeAll, expect, test, vi } from 'vitest';
import { Game, type Player, type World } from '../src/sim/game';
import { SUNK, UNSEEN } from '../src/sim/gimmick';
import { PIER, PIER_SIZE, alongPier, pierPoint } from '../src/sim/island';
import { Pose } from '../src/sim/move';
import { physicsReady } from '../src/sim/physics';
import { people } from './play';
import './measure';

vi.stubGlobal('addEventListener', () => undefined);
const { Creatures } = await import('../src/render/creatures');
const { shapeOf } = await import('../src/render/land');

let creatures: InstanceType<typeof Creatures>;
let world: World;
let clock = 100;
const camera = new THREE.PerspectiveCamera();
const gulls = () => creatures.animals.filter((a) => a.kind === 'gull' && Math.hypot(a.home.x - PIER.x, a.home.z - PIER.z) < 30);
const flying = () => gulls().filter((a) => a.state === 'away').length;
const asleep = () => gulls().filter((a) => a.state === 'idle').length;
const put = (p: Player, out: number, more: Partial<Player> = {}) => Object.assign(p, { ...pierPoint(out), y: PIER_SIZE.top, status: 'up', hiding: -1, pose: Pose.stand, speed: 0, guise: -1, under: 0, role: 'survivor' }, more);
function wait(seconds: number, each?: () => void): void {
  for (let i = 0; i < seconds * 20; i++) {
    each?.();
    creatures.update(world, 1, camera, [], 0.05, (clock += 0.05));
  }
}
/** P1 looks on from the land, away from the pier. P0 is far out until a test moves them. */
function quiet(): void {
  world.players.forEach((p) => put(p, -200));
  put(world.players[1], -26);
  const { x, z } = world.players[1];
  camera.position.set(x, 3, z);
  camera.lookAt(x + (x - PIER.x), 3, z + (z - PIER.z));
  camera.updateMatrixWorld();
  wait(45);
  expect(asleep()).toBe(gulls().length);
}

beforeAll(async () => {
  await physicsReady;
  world = new Game(people(4), 3, 3).world;
  Object.assign(world, { phase: 'play', killerWait: 0 });
  const land = new THREE.Group();
  for (let z = 0.6; z < PIER_SIZE.length; z += 3.6) for (const side of [-1.98, 1.98]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.9, 2, 0.9), new THREE.MeshBasicMaterial());
    const p = pierPoint(z, side);
    post.position.set(p.x, PIER_SIZE.top - 0.3, p.z);
    land.add(post);
  }
  creatures = new Creatures();
  creatures.build(land, shapeOf);
}, 60000);

test('a row of them sleeps on every pier', () => {
  quiet();
  // One more may sit on a boat drawn up beside it.
  const posts = gulls().filter((a) => Math.abs(Math.abs(alongPier(a.home).side) - 1.98) < 0.05 && a.home.y > PIER_SIZE.top);
  expect(posts.length).toBe(5);
  // They go up together.
  expect(new Set(posts.map((a) => a.row)).size).toBe(1);
});

test('somebody walks onto the pier behind your back: all of them go up, wheel while they are there, and come down after', () => {
  quiet();
  const walker = world.players[2];
  let out = -3;
  wait(9, () => put(walker, (out = Math.min(PIER_SIZE.length - 2, out + 0.15)), { speed: 3 }));
  expect(flying()).toBe(gulls().length);
  // Standing there is enough to keep them up.
  let least = Infinity;
  wait(50, () => { put(walker, out); least = Math.min(least, flying()); });
  expect(least).toBe(gulls().length);
  for (const g of gulls()) expect(g.y).toBeGreaterThan(g.home.y + 4);
  put(walker, -200);
  wait(45);
  expect(asleep()).toBe(gulls().length);
});

test('they do the same for a friend, for him, and for him in a borrowed face', () => {
  const ways = [{ role: 'survivor' }, { role: 'killer' }, { role: 'survivor', guise: 3 }] as Partial<Player>[];
  const seen = ways.map((more) => {
    quiet();
    const when: number[] = [];
    let out = -8;
    wait(8, () => { put(world.players[2], (out += 0.15), { speed: 3, ...more }); when.push(flying() ? 1 : 0); });
    return when.indexOf(1);
  });
  expect(seen[0]).toBeGreaterThan(0);
  // Each goes up after a moment of its own, so not to the very picture.
  for (const at of seen) expect(Math.abs(at - seen[0])).toBeLessThan(5);
});

test('nothing is told of whoever creeps, hides, swims, keeps under or lies there', () => {
  const secret: Partial<Player>[] = [
    { pose: Pose.low, speed: 1.4 }, { hiding: 0 }, { pose: Pose.swim, speed: 4 }, { role: 'killer', guise: SUNK, speed: 4 },
    { role: 'killer', guise: UNSEEN }, { role: 'killer', under: 1, speed: 4 }, { status: 'down' }, { status: 'ghost', speed: 6 },
  ];
  quiet();
  for (const more of secret) {
    let out = -3;
    wait(9, () => put(world.players[2], (out += 0.15), more));
    expect(asleep(), JSON.stringify(more)).toBe(gulls().length);
  }
});

test('a shot nearby wakes them too', () => {
  quiet();
  creatures.scare(PIER.x + 20, PIER.z);
  wait(2);
  expect(flying()).toBe(gulls().length);
});
