/** Every icon for a home screen is there, as large as it says, and a full square: iOS takes none at all when one of the manifest's is an SVG (WebKit bug 256429), and puts black behind holes. */
import { expect, it } from 'vitest';
import page from '../index.html?raw';

// Only the tests run in Node; the types here are the browser's.
const node = 'node:fs';
const { readFileSync } = await import(/* @vite-ignore */ node);
interface File { [at: number]: number; length: number; readUInt32BE(at: number): number; toString(how: string, from: number, to: number): string }
const read = (file: string): File => readFileSync(file);
const { icons } = JSON.parse(String(read('public/manifest.webmanifest'))) as { icons: { src: string; sizes: string; type: string }[] };
const links = [...page.matchAll(/<link rel="apple-touch-icon"([^>]*)>/g)].map(([, more]) => ({ src: /href="([^"]+)"/.exec(more)?.[1] ?? '', sizes: /sizes="([^"]+)"/.exec(more)?.[1] ?? '', type: 'image/png' }));

it('the page names one of its own for iPhones, also where they look without being told', () => expect(links).toEqual([{ src: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }]));
it('the manifest has a small and a large one for any use', () => expect(icons.map((i) => i.sizes)).toEqual(expect.arrayContaining(['192x192', '512x512'])));
it.each([...links, ...icons])('$src', ({ src, sizes, type }) => {
  expect(type).toBe('image/png');
  const file = read(`public${src}`);
  expect(file.toString('latin1', 1, 4)).toBe('PNG');
  expect(`${file.readUInt32BE(16)}x${file.readUInt32BE(20)}`).toBe(sizes);
  // Kinds 4 and 6 have transparency of their own, the others a list of it.
  expect([4, 6]).not.toContain(file[25]);
  for (let at = 8; at < file.length; at += file.readUInt32BE(at) + 12) expect(file.toString('latin1', at + 4, at + 8)).not.toBe('tRNS');
});
