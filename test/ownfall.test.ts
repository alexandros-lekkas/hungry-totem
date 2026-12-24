/** Through your own eyes: a blow never throws the picture about. */
import * as THREE from 'three';
import { expect, it } from 'vitest';
import { Eye } from '../src/render/camera';
import type { Player } from '../src/sim/game';
import { Pose } from '../src/sim/move';
import { meadow, moveTo, run, started } from './play';

const DEG = 180 / Math.PI;

/** Every picture of a first-person player while `each` plays: height, pitch and roll. */
function watch(seconds: number, begin: (game: ReturnType<typeof started>, me: Player) => void, keys = {}) {
  const game = started(3, 5), me = game.world.players[1], at = meadow();
  moveTo(me, at.x, at.z);
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.06, 150), eye = new Eye(camera);
  eye.begin();
  const seen: { y: number; feet: number; pitch: number; roll: number; inside: boolean; limp: number; x: number; z: number; px: number; pz: number }[] = [];
  const look = (n: number) => {
    eye.update(game.world, 1, { yaw: 0, pitch: 0, first: true }, undefined, 0, 1 / 60, n / 60);
    const e = new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ');
    seen.push({ y: camera.position.y, feet: me.y, pitch: e.x * DEG, roll: e.z * DEG, inside: eye.inside, limp: me.limp, x: camera.position.x, z: camera.position.z, px: me.x, pz: me.z });
  };
  for (let n = 0; n < 40; n++) look(n);
  seen.length = 0;
  begin(game, me);
  for (let n = 0; n < seconds * 60; n++) { run(game, 1 / 60, (id) => (id === 1 ? { yaw: 0, first: true, ...keys } : {})); look(40 + n); }
  return { seen, me };
}
const most = (list: number[]) => Math.max(...list.map(Math.abs));
const steps = (list: number[]) => list.slice(1).map((v, i) => v - list[i]);

it.each([['back', 0, -8], ['on your face', 0, 8], ['aside', 8, 0], ['aslant', -6, -6]])('keeps your eyes in your head when a blow throws you %s', (_, vx, vz) => {
  const { seen, me } = watch(3, (game, p) => game.topple(p, 1.1, vx, 4, vz));
  expect(seen.every((s) => s.inside)).toBe(true);
  // Never sick: no more than a quarter of a right angle over, and level again soon.
  expect(most(seen.map((s) => s.roll))).toBeLessThan(23);
  expect(most(seen.map((s) => s.pitch))).toBeLessThan(26);
  expect(most(seen.slice(40, 60).map((s) => s.roll))).toBeLessThan(4);
  // No jump: neither the eye nor where it looks.
  expect(most(steps(seen.map((s) => s.y)))).toBeLessThan(0.16);
  expect(most(steps(seen.map((s) => s.roll)))).toBeLessThan(4);
  // Close to the ground, then up again.
  expect(Math.min(...seen.map((s) => s.y - s.feet))).toBeLessThan(0.7);
  expect(me.pose).toBe(Pose.stand);
  expect(seen.at(-1)!.y - me.y).toBeGreaterThan(1.4);
});
