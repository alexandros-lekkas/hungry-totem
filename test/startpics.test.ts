/** What an iPhone shows while the app on its home screen starts. iOS takes only a real picture of exactly the phone's size (WebKit bug 280262). */
import { expect, it } from 'vitest';
import { START } from '../src/whole';
import config from '../vite.config.ts?raw';

// Only the tests run in Node; the types here are the browser's.
const node = 'node:fs';
const { readFileSync } = await import(/* @vite-ignore */ node);

it.each(START)('%i pixels wide', (wide) => {
  const file = readFileSync(`public/art/start-${wide}.png`);
  expect(file.toString('latin1', 1, 4)).toBe('PNG');
  expect(file.readUInt32BE(16)).toBe(wide);
  // As long as iPhones are: the old kind with a round button, and the ones after it.
  const long = file.readUInt32BE(20) / wide;
  expect(wide === 750 ? Math.abs(long - 16 / 9) < 0.01 : long > 2.16 && long < 2.18).toBe(true);
  expect(file.length).toBeLessThan(100e3);
});
it('is not saved for playing offline', () => {
  const unused = /const UNUSED = \/(.+)\/;/.exec(config)![1];
  for (const wide of START) expect(new RegExp(unused).test(`art/start-${wide}.png`)).toBe(true);
});
