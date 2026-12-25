import { beforeAll, expect, it } from 'vitest';
import { Game, ON_GROUND } from '../src/sim/game';
import * as I from '../src/sim/island';
import { unsteady } from '../src/sim/arrive';
import { physicsReady } from '../src/sim/physics';
import { HOUSE } from '../src/sim/vaulthouse';
import { islandFor } from '../src/rules';
import { people } from './play';

beforeAll(() => physicsReady);

it('nothing lies on the lava, and the radio mast stands clear of the roof', () => {
  // Islands on which coconuts, a totem or a bandage lay on the lava's edge.
  let masts = 0;
  for (const n of [2, 5, 8, 21]) {
    const g = new Game(people(5), 1, I.withLock(n * 31, 'wheels'), undefined, islandFor({} as never, 5) as never);
    const lava = I.LAVA!;
    expect(unsteady({ x: lava.x + 4.5, z: lava.z }, [])).toBe(true);
    for (const i of g.world.items) if (i.holder === ON_GROUND) expect(Math.hypot(i.x - lava.x, i.z - lava.z), `${i.kind} on island ${n}`).toBeGreaterThan(5);
    // The eave of the post office ends 5.2 m from its middle.
    for (const l of I.LOCKS.filter((o) => o.house === 'post office')) for (const m of I.DECOR.filter((o) => o.kind === 'mast' && Math.hypot(o.x - l.x, o.z - l.z) < HOUSE.r)) {
      const across = Math.abs((m.x - l.x) * Math.cos(l.turn) - (m.z - l.z) * Math.sin(l.turn));
      masts++;
      expect(across - 0.35, `mast on island ${n}`).toBeGreaterThan(5.3);
    }
    g.physics.free();
  }
  expect(masts).toBeGreaterThan(0);
});
