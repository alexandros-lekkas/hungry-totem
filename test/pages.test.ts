/** The pages before a match: only Enter, Space or the button turn them, and nobody's page says what others are. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Fake = { id: string; innerHTML: string; dataset: Record<string, string>; classList: Set<string> & { remove(s: string): void }; append(e: Fake): void; remove(): void; querySelector(s: string): Fake; onclick?: () => void };
const parts = new Map<string, Fake>();
const element = (id = ''): Fake => {
  const names = new Set<string>();
  return {
    id, innerHTML: '', dataset: {}, classList: Object.assign(names, { contains: (s: string) => names.has(s), remove: (s: string) => void names.delete(s) }),
    append: () => {}, remove: () => {},
    querySelector: (s) => { const key = s.slice(1); if (!parts.has(key)) parts.set(key, element(key)); return parts.get(key)!; },
  };
};
let keys: ((e: unknown) => void)[] = [];
let made: Fake;
const doc = Object.assign(element(), { body: element(), createElement: () => (made = element()) });
vi.stubGlobal('document', doc);
vi.stubGlobal('addEventListener', (type: string, f: (e: unknown) => void) => { if (type === 'keydown') keys.push(f); });
vi.mock('../src/hud-ways', () => ({ ways: () => [1, 2].map((way) => ({ way, name: `Way ${way}`, words: 'Go.', sign: '', needs: '' })) }));

vi.mock('../src/tonight', () => ({ tonightStrip: () => '' }));

const { Pages } = await import('../src/start/pages');
const world = (role: string) => ({ map: 7, killerLook: 'clown', players: [{ role }] }) as never;
const card = () => doc.querySelector('#card');
const key = (code: string, repeat = false) => {
  const e = { type: 'keydown', code, repeat, eaten: false, preventDefault() {}, stopImmediatePropagation() { this.eaten = true; } };
  keys.forEach((f) => f(e));
  return e.eaten;
};

describe('the pages before a match', () => {
  let pages: InstanceType<typeof Pages>;
  let ready: number;
  beforeEach(() => { keys = []; parts.clear(); ready = 0; pages = new Pages(); });
  const open = (role = 'survivor') => pages.open(world(role), 0, () => void ready++);

  it('waits for Enter on both, once, and eats the key', () => {
    open();
    for (const other of ['KeyW', 'KeyE', 'Escape', 'Tab']) expect(key(other), other).toBe(false);
    expect([pages.page, ready]).toEqual([1, 0]);
    expect(key('Enter')).toBe(true);
    expect([pages.page, ready, card().dataset.page]).toEqual([2, 0, '2']);
    // A key held down turns one page.
    key('Enter', true);
    expect(ready).toBe(0);
    key('Space');
    key('Enter');
    expect(ready).toBe(1);
  });

  it('is ready at once on Skip, from either page', () => {
    open();
    parts.get('skip')!.onclick!();
    expect([pages.page, ready]).toEqual([2, 1]);
    parts.get('next')!.onclick!();
    expect(ready).toBe(1);
  });

  it('keeps the page of whoever reads when the island stands, and leaves nothing behind', () => {
    open();
    key('Enter');
    open();
    expect(pages.page).toBe(2);
    pages.close();
    pages.close();
    expect([pages.page, card().dataset.page, key('Enter')]).toEqual([0, undefined, false]);
  });

  it('shows the same ways to everybody, tells the killer nothing to do, and names no killer', () => {
    const list = (role: string) => { open(role); const html = made.innerHTML; pages.close(); return html; };
    const all = ['survivor', 'traitor', 'killer'].map(list);
    const [survivor, traitor, killer] = all.map((h) => h.slice(h.indexOf('<ul>')));
    expect(traitor).toBe(survivor);
    expect(survivor).toContain('Go.');
    expect(killer).toBe(survivor.replaceAll('<p>Go.</p>', ''));
    for (const html of all) expect(html).not.toMatch(/clown|fisherman|hermit/i);
  });
});
