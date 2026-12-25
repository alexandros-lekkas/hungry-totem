/** Nobody has an empty ring at their name in the waiting room. */
import { beforeEach, expect, it, vi } from 'vitest';
import type { Member } from '../src/net/lobby';

const node = 'node:fs';
const { readFileSync } = await import(/* @vite-ignore */ node);

class Thing {
  id = ''; className = ''; hidden = false; textContent = ''; src = '';
  children: Thing[] = []; over?: Thing;
  dataset: Record<string, string> = {};
  style = { setProperty() {} };
  constructor(public tag: string) {}
  classList = { toggle() {}, add: (name: string) => void (this.className += ` ${name}`), remove: (name: string) => void (this.className = this.className.replace(name, '').trim()) };
  get firstChild() { return this; }
  get all(): Thing[] { return this.children.flatMap((c) => [c, ...c.all]); }
  append(...all: Thing[]) { for (const c of all) { c.over = this; this.children.push(c); } }
  appendChild(c: Thing) { this.append(c); return c; }
  remove() { if (this.over) this.over.children = this.over.children.filter((c) => c !== this); }
  querySelector(css: string) { return this.all.find((c) => (css[0] === '.' ? c.className.split(' ').includes(css.slice(1)) : c.tag === css)) ?? null; }
}
let page: Record<string, Thing>;
vi.stubGlobal('ResizeObserver', class { observe() {} });
vi.stubGlobal('document', { createElement: (tag: string) => new Thing(tag), getElementById: (id: string) => page[id] });
const { fillRoom } = await import('../src/screens');

beforeEach(() => {
  page = Object.fromEntries(['self', 'members', 'invite'].map((id) => [id, new Thing('div')]));
  page.self.append(new Thing('label'));
});
const people = ['Olive', 'Mango', 'Pip'].map((name, look) => ({ name, look })) as unknown as Member[];
const rings = () => [...page.self.all, ...page.members.all].filter((t) => /\b(been|culprit)\b/.test(t.className));

it.each([['the host', 0], ['a guest', 1]])('a fresh room shows no ring to %s', (_, me) => {
  // The host's page once asked for them with a word more.
  (fillRoom as (...all: unknown[]) => void)(people, me, [], me === 0);
  expect(page.members.children.length).toBe(3);
  expect(rings()).toEqual([]);
});
it('whoever has been the killer has his face there, and only they', () => {
  fillRoom(people, 0, [0, 'hermit', 0]);
  expect(rings().map((r) => r.children.map((c) => c.src))).toEqual([['/art/face-hermit.webp']]);
  fillRoom(people, 0, [0, 0, 0]);
  expect(rings()).toEqual([]);
});
it('no sheet draws an empty one', () => {
  const css = readFileSync('src/screens.css', 'utf8') as string;
  expect(css).toContain('.been');
  expect(css).not.toMatch(/data-killer=["']?none/);
});
