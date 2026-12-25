/** Clothes are painted: a triangle whose corners lie in two places of the painting shows everything between them, as a torn line. */
import { expect, it } from 'vitest';
import './measure';
import { VIEW } from '../src/render/mould';
import { shapes } from '../src/render/shapes';

const FILES = import.meta.glob<string>('../src/people/*.bin', { query: '?url', import: 'default', eager: true });

it('no triangle of the straw hat reaches from one place of the painting to another', async () => {
  const { body } = await shapes('moulds', FILES['../src/people/2.bin']);
  const [at, uv, index] = [body.position, body.uv!, body.index!];
  let torn = 0;
  let hat = 0;
  for (let i = 0; i < index.length; i += 3) {
    const t = [index[i], index[i + 1], index[i + 2]];
    // The corner of the painting is for what has only one colour.
    if (t.some((v) => at[v * 3 + 1] < 1.35 || uv[v * 2 + 1] > 0.99)) continue;
    hat++;
    const far = Math.max(...[0, 1, 2].map((k) => {
      const [a, b] = [t[k], t[(k + 1) % 3]];
      return Math.hypot((uv[a * 2] - uv[b * 2]) * 2, uv[a * 2 + 1] - uv[b * 2 + 1]) * VIEW;
    }));
    if (far > 0.3) torn++;
  }
  expect(hat).toBeGreaterThan(300);
  expect(torn).toBe(0);
});
