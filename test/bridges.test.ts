import { describe, expect, it } from 'vitest';
import { BRIDGES, SPOTS, buildIsland, floorAt, landHeight, sizeFor } from '../src/sim/island';
import { Clay } from '../src/render/clay';
import { bridge, deckAt } from '../src/render/bridges';

/** Finds the highest triangle of a shape under a point. They are sorted by where they are. */
function tops(g: ReturnType<Clay['geometry']>): (x: number, z: number, below: number) => number {
  const p = g.attributes.position.array;
  const index = g.index!.array;
  const cells = new Map<string, number[][]>();
  for (let i = 0; i < index.length; i += 3) {
    const t = [index[i] * 3, index[i + 1] * 3, index[i + 2] * 3];
    const [xs, zs] = [t.map((k) => p[k]), t.map((k) => p[k + 2])];
    for (let x = Math.floor(Math.min(...xs) * 2); x <= Math.max(...xs) * 2; x++) for (let z = Math.floor(Math.min(...zs) * 2); z <= Math.max(...zs) * 2; z++) {
      const key = `${x},${z}`;
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key)!.push(t);
    }
  }
  return (x, z, below) => {
    let best = -Infinity;
    for (const [a, b, c] of cells.get(`${Math.floor(x * 2)},${Math.floor(z * 2)}`) ?? []) {
      const d = (p[b + 2] - p[c + 2]) * (p[a] - p[c]) + (p[c] - p[b]) * (p[a + 2] - p[c + 2]);
      if (Math.abs(d) < 1e-9) continue;
      const u = ((p[b + 2] - p[c + 2]) * (x - p[c]) + (p[c] - p[b]) * (z - p[c + 2])) / d;
      const v = ((p[c + 2] - p[a + 2]) * (x - p[c]) + (p[a] - p[c]) * (z - p[c + 2])) / d;
      if (u < 0 || v < 0 || u + v > 1) continue;
      const y = u * p[a + 1] + v * p[b + 1] + (1 - u - v) * p[c + 1];
      if (y > best && y < below) best = y;
    }
    return best;
  };
}

describe('bridges', () => {
  it('are drawn where people stand', () => {
    for (const map of [7, 21]) {
      buildIsland(map, sizeFor(5));
      for (const [i, b] of BRIDGES.entries()) {
        const clay = new Clay(3);
        expect(bridge(clay, SPOTS.find((s) => s.x === b.x && s.z === b.z)!)).toBe(true);
        const g = clay.geometry();
        expect(g.index!.count / 3, `map ${map} bridge ${i}`).toBeLessThan(8500);
        const top = tops(g);
        const off: number[] = [];
        for (let along = -b.half + 0.1; along < b.half; along += 0.13) for (const side of [-0.7, 0, 0.7]) {
          const [x, z] = [b.x + b.dx * along + b.dz * side, b.z + b.dz * along - b.dx * side];
          const rule = floorAt(x, z, b.y + 0.3, 0.12).y;
          const drawn = deckAt(x, z, rule);
          expect(Math.abs(drawn - rule), `map ${map} bridge ${i} at ${along}`).toBeLessThan(0.13);
          // No bank comes up through the boards.
          expect(drawn, `map ${map} bridge ${i} at ${along}`).toBeGreaterThan(landHeight(x, z) - 0.02);
          // Whatever part of the sole comes nearest: it reaches over the round edge of a board.
          const sole = [-0.09, -0.05, 0, 0.05, 0.09].map((o) => {
            const [sx, sz] = [x + b.dx * o, z + b.dz * o];
            return top(sx, sz, drawn + 0.3) - deckAt(sx, sz, rule);
          });
          off.push(sole.reduce((m, o) => (Math.abs(o) < Math.abs(m) ? o : m)));
        }
        // The gaps between two boards are narrower than a foot.
        const on = off.filter((o) => o > -0.1);
        expect(on.length / off.length).toBeGreaterThan(0.8);
        for (const o of on) expect(Math.abs(o), `map ${map} bridge ${i}`).toBeLessThan(0.02);
      }
    }
  });
});
