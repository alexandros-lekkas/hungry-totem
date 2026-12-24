/** Animals look for a place to sit on everything that is built. That is a lot to sort, so it comes in steps, with the same answers. */
import * as THREE from 'three';
import { expect, test, vi } from 'vitest';
import { buildIsland, sizeFor } from '../src/sim/island';
import './measure';

vi.stubGlobal('addEventListener', () => undefined);
const { Probe } = await import('../src/render/probe');
const { Creatures } = await import('../src/render/creatures');
const { shapeOf } = await import('../src/render/land');

/** Hills of many triangles, as wide as an island. */
const hills = (squares: number) => {
  const g = new THREE.PlaneGeometry(400, 400, squares, squares).rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, Math.sin(p.getX(i) * 0.31) * 2 + Math.cos(p.getZ(i) * 0.23) * 3);
  return new THREE.Mesh(g, new THREE.MeshBasicMaterial());
};

test('what was sorted ahead gives the answers of a ray', () => {
  const mesh = hills(160);
  // Only what is drawn counts.
  mesh.geometry.setDrawRange(300, 120000);
  const [ahead, late] = [new Probe(), new Probe()];
  for (const _ of ahead.learn([mesh]));
  const ray = new THREE.Raycaster();
  let met = 0;
  for (let i = 0; i < 60; i++) {
    const from = new THREE.Vector3(((i * 137.3) % 400) - 200, 40, ((i * 71.9) % 400) - 200);
    ray.set(from, new THREE.Vector3(0, -1, 0));
    const [hit] = ray.intersectObject(mesh);
    const y = ahead.hit([mesh], from)?.y;
    expect(y).toBe(late.hit([mesh], from)?.y);
    if (hit) { met++; expect(y).toBeCloseTo(hit.point.y, 6); } else expect(y).toBeUndefined();
  }
  expect(met).toBeGreaterThan(30);
});

test('no question of the animals has to wait until everything built is sorted', () => {
  buildIsland(7, sizeFor(3));
  const land = new THREE.Group().add(hills(500));
  const hit = vi.spyOn(Probe.prototype, 'hit');
  let steps = 0;
  for (const _ of new Creatures().raise(land, shapeOf)) if (!hit.mock.calls.length) steps++;
  expect(hit).toHaveBeenCalled();
  // Half a million triangles, twice over.
  expect(steps).toBeGreaterThan(70);
  hit.mockRestore();
});
