/** In somebody's arms a warm propeller with a round pink end was taken for a part of their body. */
import { expect, it } from 'vitest';
import { unpackThing } from '../src/render/thingfile';

const [fs, zlib] = ['node:fs', 'node:zlib'];
const { readFileSync } = await import(/* @vite-ignore */ fs);
const { inflateRawSync } = await import(/* @vite-ignore */ zlib);

it('the propeller is cold metal all over, never the colour of skin', () => {
  const { color } = unpackThing(new Uint8Array(inflateRawSync(readFileSync('src/things/propeller.bin'))));
  let warm = 0;
  for (let i = 0; i < color.length; i += 4) if (color[i] > 0.03 && color[i] > color[i + 2] * 1.15) warm++;
  expect(warm).toBe(0);
});
