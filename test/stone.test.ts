/** Boulders are wider and higher for the rules than they are drawn. Whoever climbs one must still be seen to hold on to it. */
import { beforeAll, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { Pose } from '../src/sim/move';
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

it.each(['fisherman', 'clown', 'hermit', '0'])('%s holds on to a boulder', (who) => {
  drawnBy(() => shape);
  const game = started(3, 3), { world } = game;
  const killer = who.length > 1, p = world.players.find((q) => (q.role === 'killer') === killer)!;
  if (killer) world.killerLook = who as KillerLook; else p.look = 0;
  const gaps: number[] = [];
  let climbs = 0;
  for (const d of DECOR.filter((o) => o.kind === 'boulder' && o.y > 1)) for (const way of [0.4, 2.5, 4.6]) {
    if (climbs > 1) break;
    const far = 2.4 * d.scale + 1, x = d.x - Math.sin(way) * far, z = d.z - Math.cos(way) * far;
    if (isBlocked(x, z)) continue;
    for (const q of world.players) if (q !== p) Object.assign(q, { x: d.x + 60, z: d.z + 60 });
    Object.assign(p, { x, z, y: landHeight(x, z), vx: 0, vy: 0, vz: 0, yaw: way, aim: way, pose: Pose.stand, ledge: 0, stamina: 100, tired: false, grounded: true });
    const person = new Person(makeBody(lookKey(p, who as KillerLook)), killer);
    const stone = new THREE.Object3D();
    lay('boulder', d, stone, 0.05);
    stone.updateMatrix();
    const tris = shape.toNonIndexed().getAttribute('position').clone().applyMatrix4(stone.matrix).array;
    const hands = [new THREE.Vector3(), new THREE.Vector3()], mine: number[] = [];
    for (let t = 0; t < 170; t++) {
      game.drive(p, { ...idleInput(way), mx: Math.sin(way), mz: Math.cos(way), first: true, jump: t > 5 });
      game.step();
      person.update({ ...p }, 1 / 60, t / 60);
      const left = p.ledge - p.y;
      if (p.pose === Pose.haul && left > 0.6 && left < 1.6 && t % 4 === 0) { person.root.updateMatrixWorld(true); for (const v of person.fists(hands)) mine.push(gap(tris, v)); }
    }
    // Some other stone was in the way.
    if (mine.length < 6 || Math.min(...mine) > 2) continue;
    climbs++;
    gaps.push(...mine);
  }
  expect(climbs).toBe(2);
  gaps.sort((a, b) => a - b);
  expect(gaps[gaps.length >> 1], 'middle').toBeLessThan(0.2);
  expect(gaps[Math.floor(gaps.length * 0.9)], 'nearly all').toBeLessThan(0.4);
}, 30_000);
