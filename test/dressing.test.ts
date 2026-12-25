import { expect, it } from 'vitest';
import { dress } from '../src/render/dressing';
import { SPOTS, buildIsland, sizeFor } from '../src/sim/island';

it('no drawn plant stands so near a house that its leaves come through the wall', () => {
  // The islands where leaves up to 1 m long stood in a room.
  for (const [map, players] of [[7, 5], [719, 7]]) {
    buildIsland(map, sizeFor(players));
    const work = dress();
    let step = work.next();
    while (!step.done) step = work.next();
    const huts = SPOTS.filter((s) => s.gaps.length > 1 && s.kind === 'Hut');
    expect(huts.length).toBeGreaterThan(2);
    let near = 0;
    for (const h of huts) {
      const [w, d] = [Math.max(...h.gaps.map((g) => Math.abs(g.x))), Math.max(...h.gaps.map((g) => Math.abs(g.z)))];
      const [sin, cos] = [Math.sin(h.turn), Math.cos(h.turn)];
      for (const o of step.value) {
        if (o.kind !== 'thick') continue;
        const [x, z] = [o.x - h.x, o.z - h.z];
        const far = Math.hypot(Math.max(0, Math.abs(x * cos - z * sin) - w), Math.max(0, Math.abs(x * sin + z * cos) - d));
        if (far > 5) continue;
        near++;
        expect(far, `map ${map}, plant at ${o.x.toFixed(1)}, ${o.z.toFixed(1)}`).toBeGreaterThan(o.scale * 2.19);
      }
    }
    expect(near).toBeGreaterThan(0);
  }
});
