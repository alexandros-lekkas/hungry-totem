/** The wheel of emotes places its pictures with names of its own. One that the page sets for all throws the ring out. */
import { expect, it } from 'vitest';

// Vitest hands over style sheets empty, so they are read from the disk. The name in a variable: the types know no node here.
const node = 'node:fs';
const { readdirSync, readFileSync } = await import(/* @vite-ignore */ node) as { readdirSync(at: URL): string[]; readFileSync(at: URL, how: string): string };
const src = new URL('../src/', import.meta.url);
const files = Object.fromEntries(readdirSync(src).filter((name) => name.endsWith('.css')).map((name) => [name, readFileSync(new URL(name, src), 'utf8')]));
const bare = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '');
const wheel = bare(files['emotes.css']);

it('the wheel of emotes sets no name that the whole page has already', () => {
  const page = Object.entries(files).filter(([name]) => name !== 'emotes.css').map(([, text]) => bare(text)).join('\n');
  const forAll = new Set([...page.matchAll(/:root[^{]*\{([^}]*)\}/g)].flatMap(([, rule]) => [...rule.matchAll(/(--[\w-]+)\s*:/g)].map(([, name]) => name)));
  expect(forAll.size).toBeGreaterThan(5);
  const own = [...wheel.matchAll(/(--[\w-]+)\s*:/g)].map(([, name]) => name);
  // A name with something to fall back on is one the wheel expects to be free.
  const free = [...wheel.matchAll(/var\((--[\w-]+)\s*,/g)].map(([, name]) => name);
  expect(own.length).toBeGreaterThan(0);
  expect([...new Set([...own, ...free])].filter((name) => forAll.has(name))).toEqual([]);
});
