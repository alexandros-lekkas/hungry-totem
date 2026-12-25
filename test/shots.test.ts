import { expect, it } from 'vitest';
import { Scout, type Plant } from '../src/opening/shots';
import { dress } from '../src/render/dressing';
import { buildIsland, landHeight, withLock } from '../src/sim/island';
import { LONG } from './play';

it('the film before a match has a clear view on any island', () => {
  for (let i = 0; i < (LONG ? 60 : 4); i++) {
    const map = 11 + i * 37;
    buildIsland(i % 2 ? withLock(map, i % 4 === 1 ? 'wheels' : 'slides') : map, 136 + 9 * (3 + (i % 6)));
    const green = dress();
    let step = green.next();
    while (!step.done) step = green.next();
    const scout = new Scout(step.value as Plant[]);
    const [shots, short] = [scout.all(), scout.all(true)];
    expect(shots.map((s) => s.name)).toEqual(['boat', 'island', 'hunter', 'totem']);
    expect(shots.reduce((t, s) => t + s.sec, 0)).toBeLessThanOrEqual(8.001);
    expect(short.reduce((t, s) => t + s.sec, 0)).toBeLessThanOrEqual(3.001);
    expect(short.every((s) => !s.line)).toBe(true);
    // The boat from the open water, not over the pier.
    for (const at of shots[0].from) expect(scout.beside(at), `boat on island ${map}`).toBeGreaterThan(5);
    expect(shots[2].sky, `eyes before the sky on island ${map}`).toBe(0);
    for (const s of shots) {
      expect(s.hidden, `${s.name} on island ${map}`).toBe(0);
      for (const [x, y, z] of s.from) expect(y, `${s.name} on island ${map}`).toBeGreaterThan(Math.max(0, landHeight(x, z)) + 0.2);
    }
  }
}, 120000);
