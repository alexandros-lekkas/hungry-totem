/** The one place that glints for the Junkman (src/sim/nook.ts). */
import { beforeAll, expect, it } from 'vitest';
import { ON_GROUND, TICK, isPart } from '../src/sim/game';
import { BOAT, CAMP, dist } from '../src/sim/island';
import { Nook } from '../src/sim/nook';
import { physicsReady } from '../src/sim/physics';
import { moveTo, run, started } from './play';

beforeAll(() => physicsReady);

/** Matches as they begin, he somewhere on the island and the crew at the camp. */
function begun(seed: number) {
  const g = started(5, seed);
  g.world.killerLook = 'junkman';
  run(g, TICK);
  g.world.killerWait = 0;
  return { g, w: g.world, k: g.world.players[0] };
}

it('lies a short walk off, away from every real part, the camp and the boat, and is found on most islands', () => {
  let found = 0;
  for (let seed = 1; seed <= 8; seed++) {
    const { g, w, k } = begun(seed);
    // Half way between somebody and a part.
    const [q, part] = [w.players[1], w.items.find((i) => isPart(i) && i.holder === ON_GROUND)!];
    moveTo(k, (q.x + part.x) / 2, (q.z + part.z) / 2);
    // Nobody walks: nothing to wait for.
    expect(new Nook().update(w, k)).toBeUndefined();
    for (const p of w.players) p.speed = 3;
    const at = new Nook().update(w, k);
    if (at) {
      found++;
      expect(dist(at, k)).toBeGreaterThanOrEqual(12);
      expect(dist(at, k)).toBeLessThanOrEqual(42);
      for (const o of [CAMP, BOAT]) expect(dist(at, o)).toBeGreaterThan(12);
      for (const i of w.items) if (isPart(i) && i.holder === ON_GROUND) expect(dist(at, i)).toBeGreaterThanOrEqual(15);
      // It stays while the crew walk about, and is gone while he cannot use it.
      const nook = new Nook();
      nook.update(w, k);
      for (const p of w.players) if (p !== k) moveTo(p, p.x + 15, p.z + 9);
      w.time += 5;
      expect(nook.update(w, k)).toEqual(at);
      k.trick = 5;
      expect(nook.update(w, k)).toBeUndefined();
    }
    g.physics.free();
  }
  expect(found).toBeGreaterThan(4);
});

it('tells nothing of whoever is hidden, and is for no other killer', () => {
  const { g, w, k } = begun(3);
  const [q, part] = [w.players[1], w.items.find((i) => isPart(i) && i.holder === ON_GROUND)!];
  moveTo(k, (q.x + part.x) / 2, (q.z + part.z) / 2);
  for (const p of w.players) Object.assign(p, { speed: 3, hiding: 0 });
  expect(new Nook().update(w, k)).toBeUndefined();
  for (const p of w.players) p.hiding = -1;
  w.killerLook = 'hermit';
  expect(new Nook().update(w, k)).toBeUndefined();
  g.physics.free();
});
