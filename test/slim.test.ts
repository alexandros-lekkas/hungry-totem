/** Simpler versions of a shape: only those that are used are kept, and each is what the worker made. */
import * as THREE from 'three';
import { MeshoptSimplifier } from 'meshoptimizer';
import { expect, test, vi } from 'vitest';
import type { Done, Task } from '../src/render/thin.worker';

test('keeps the versions that are used, and nothing else', async () => {
  await MeshoptSimplifier.ready;
  const { thin } = await import('../src/render/thin.worker');
  let made: Done | undefined;
  vi.stubGlobal('Worker', class {
    onmessage?: (e: { data: Done }) => void;
    postMessage(task: Task): void {
      made = thin(task);
      this.onmessage!({ data: { ...made, lists: made.lists.map((l) => l.slice()) } });
    }
  });
  // Bumps everywhere, so that some steps save next to nothing.
  const g = new THREE.SphereGeometry(0.5, 48, 32);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + Math.sin(p.getX(i) * 40) * 0.004);
  g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(p.count * 4).fill(1), 4));
  const before = Array.from(g.index!.array);
  const { slim } = await import('../src/render/thrift');
  slim(g, { done: (cuts, index) => {
    const of = (c: { from: number; count: number }) => Array.from(index.subarray(c.from, c.from + c.count));
    const lists = made!.lists.map((l) => Array.from(l));
    const shade = lists.pop()!;
    const worth = lists.filter((l, i) => l.length < (i ? lists[i - 1].length : before.length) * 0.92);
    expect(of(cuts.full)).toEqual(before);
    expect(cuts.seen.map(of)).toEqual(worth);
    expect(of(cuts.shade!)).toEqual(shade);
    expect(worth.length).toBeGreaterThan(1);
    expect(index.length).toBe([before, ...worth, shade].reduce((n, l) => n + l.length, 0));
  } });
  expect(made).toBeDefined();
  vi.unstubAllGlobals();
});
