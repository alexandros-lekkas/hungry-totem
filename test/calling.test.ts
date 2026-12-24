import { expect, it } from 'vitest';
import { calling } from '../src/render/calling';

it('lets the glow over the boat swell and die down, stronger at the end', () => {
  const over = (hurry: number) => Array.from({ length: 50 }, (_, i) => calling(3 + i / 50, hurry));
  for (const h of [0, 1]) expect(Math.max(...over(h))).toBeGreaterThan(4 * Math.min(...over(h)));
  expect(Math.max(...over(1))).toBeGreaterThan(Math.max(...over(0)));
  expect(Math.min(...over(0))).toBeGreaterThan(0);
});
