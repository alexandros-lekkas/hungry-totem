/** Boulders are wider and higher for the rules than they are drawn. Whoever climbs one must still be seen to hold on to it. */
import { beforeAll, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { Pose, climbing } from '../src/sim/move';
import { idleInput, type KillerLook } from '../src/sim/game';
import { DECOR, isBlocked, landHeight } from '../src/sim/island';
import { bodies } from './measure';
import { sameLuck, started } from './play';

vi.mock('../src/render/clothes', async () => { const { Texture } = await import('three'); return { clothesOf: () => [new Texture(), undefined] }; });
sameLuck();
const { Person, makeBody, lookKey } = await import('../src/render/person');
const { boulder } = await import('../src/render/plants');
const { drawnBy } = await import('../src/render/grasp');
const { lay } = await import('../src/render/lie');
const shape = boulder();
beforeAll(bodies);

const tri = new THREE.Triangle(), at = new THREE.Vector3();
const pts = (t: ArrayLike<number>, i: number) => [0, 3, 6].map((k) => new THREE.Vector3(t[i + k], t[i + k + 1], t[i + k + 2]));
function gap(tris: ArrayLike<number>, p: THREE.Vector3): number {
  let best = 3;
  for (let i = 0; i < tris.length; i += 9) {
    if (Math.abs(tris[i] - p.x) > best + 1 || Math.abs(tris[i + 1] - p.y) > best + 1 || Math.abs(tris[i + 2] - p.z) > best + 1) continue;
    tri.setFromPointsAndIndices(pts(tris, i), 0, 1, 2);
    best = Math.min(best, tri.closestPointToPoint(p, at).distanceTo(p));
  }
  return best;
}

it.each(['fisherman', 'clown', 'hermit', 'junkman', '0'])('%s holds on to a boulder', (who) => {
  drawnBy(() => shape);
  const game = started(3, 3), { world } = game;
  const killer = who.length > 1, p = world.players.find((q) => (q.role === 'killer') === killer)!;
  if (killer) world.killerLook = who as KillerLook; else p.look = 0;
  // Each hand by itself: hanging, from the first picture on, and pulling.
  const gaps: number[][] = [[], [], [], []];
  const enough = killer ? 2 : 5;
  let climbs = 0;
  for (const d of DECOR.filter((o) => o.kind === 'boulder' && o.y > 1)) for (const way of [0.4, 2.5, 4.6]) {
    if (climbs >= enough) break;
    const far = 2.4 * d.scale + 1.6, x = d.x - Math.sin(way) * far, z = d.z - Math.cos(way) * far;
    if (isBlocked(x, z)) continue;
    for (const q of world.players) if (q !== p) Object.assign(q, { x: d.x + 60, z: d.z + 60 });
    Object.assign(p, { x, z, y: landHeight(x, z), vx: 0, vy: 0, vz: 0, yaw: way, aim: way, pose: Pose.stand, ledge: 0, stamina: 100, tired: false, grounded: true });
    const person = new Person(makeBody(lookKey(p, who as KillerLook)), killer);
    const stone = new THREE.Object3D();
    lay('boulder', d, stone, 0.05);
    stone.updateMatrix();
    const tris = shape.toNonIndexed().getAttribute('position').clone().applyMatrix4(stone.matrix).array;
    const hands = [new THREE.Vector3(), new THREE.Vector3()], mine: number[][] = [[], [], [], []];
    for (let t = 0; t < 170; t++) {
      game.drive(p, { ...idleInput(way), mx: Math.sin(way), mz: Math.cos(way), first: true, sprint: true, jump: t > 14 });
      game.step();
      person.update({ ...p }, 1 / 60, t / 60);
      const left = p.ledge - p.y;
      const hangs = p.pose === Pose.hang;
      if (!(hangs || (p.pose === Pose.haul && left > 0.6)) || t % 3) continue;
      person.root.updateMatrixWorld(true);
      person.fists(hands).forEach((v, s) => mine[s + (hangs ? 0 : 2)].push(gap(tris, v)));
    }
    // Some other stone was in the way.
    if (mine[2].length < 3 || Math.min(...mine[2]) > 2) continue;
    climbs++;
    mine.forEach((m, i) => gaps[i].push(...m));
  }
  expect(climbs).toBe(enough);
  gaps.forEach((g, i) => {
    g.sort((a, b) => a - b);
    const what = `${i % 2 ? 'right' : 'left'} hand, ${i < 2 ? 'hanging' : 'pulling'}`;
    expect(g[g.length >> 1], what).toBeLessThan(i < 2 ? 0.25 : 0.2);
    expect(g[Math.floor((g.length - 1) * 0.9)], `${what}, nearly always`).toBeLessThan(0.4);
  });
}, 30_000);

it.each(['clown', '0'])('%s does not reach for a boulder that is only passed', (who) => {
  drawnBy(() => shape);
  const game = started(3, 3), { world } = game;
  const killer = who.length > 1, p = world.players.find((q) => (q.role === 'killer') === killer)!;
  if (killer) world.killerLook = who as KillerLook; else p.look = 0;
  const person = new Person(makeBody(lookKey(p, who as KillerLook)), killer);
  // Past its flank and over its corner, jump held. "ahead" is how far the body is drawn off its place towards the stone.
  let jumps = 0, reached = 0;
  for (const d of DECOR.filter((o) => o.kind === 'boulder' && o.y > 1).slice(0, 6)) for (const way of [0.4, 2, 3.6, 5.2]) for (const side of [1.2, 2.2, 2.6]) {
    const r = d.scale, a = [Math.sin(way), Math.cos(way)], back = 2.4 * r + 2.2;
    const x = d.x - a[0] * back + a[1] * side * r, z = d.z - a[1] * back - a[0] * side * r;
    if (isBlocked(x, z)) continue;
    for (const q of world.players) if (q !== p) Object.assign(q, { x: d.x + 60, z: d.z + 60 });
    Object.assign(p, { x, z, y: landHeight(x, z), vx: 0, vy: 0, vz: 0, yaw: way, aim: way, pose: Pose.stand, ledge: 0, stamina: 100, tired: false, grounded: true });
    // What is left of the climb before goes first.
    for (let t = 0; t < 30; t++) person.update({ ...p }, 1 / 60, t / 60);
    for (let t = 0, ahead = 0, air = false; t < 70; t++) {
      game.drive(p, { ...idleInput(way), mx: a[0], mz: a[1], first: true, sprint: true, jump: t > 8 });
      game.step();
      person.update({ ...p }, 1 / 60, t / 60);
      if (climbing(p)) break;
      if (!p.grounded) { air = true; ahead = Math.max(ahead, person['off'].ahead); } else if (air) { jumps++; if (ahead > 0.15) reached++; break; }
    }
  }
  expect(jumps).toBeGreaterThan(15);
  expect(reached).toBeLessThanOrEqual(1);
}, 30_000);
