import { expect, it } from 'vitest';
import * as wire from '../src/net/wire';
it('a blast gets to a friend', () => {
  const s = { match: 1, n: 1, base: 0, tick: 9, ack: 0, events: [{ n: 1, tick: 9, e: { type: 'blast', x: 1, y: 2, z: 3 } as const }, { n: 2, tick: 9, e: { type: 'sound', name: 'fuse', x: 1, z: 3 } as const }] };
  const got = wire.readSnap(wire.writeSnap(s, [[], [], [], []], undefined), 1, new Map());
  expect(got?.events.map((o) => o.e.type)).toEqual(['blast', 'sound']);
});
