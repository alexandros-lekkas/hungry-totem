/** While the night with everything at once is not in the deck, nobody can choose it or read of it: not on the host's board, not on a guest's post. */
import { beforeEach, expect, it, vi } from 'vitest';
import type { Night } from '../src/deck';
import type { Lobby } from '../src/net/lobby';

const CHAOS = 'chaos' as Night;
/** The nights there are, whatever the deck holds today. */
const now = vi.hoisted(() => ({ nights: [] as string[] }));
vi.mock('../src/deck', async (real) => {
  const deck = await real<typeof import('../src/deck')>();
  now.nights.push(...deck.NIGHTS);
  return { ...deck, NIGHTS: now.nights, card: (n: Night) => ((n as string) === 'chaos' ? { on: false, host: true } : deck.card(n)) };
});
vi.mock('../src/screens', () => ({ facePicture: () => new Thing(), fit: () => '1' }));

/** As much of a page as the board needs. It keeps everything that was ever written on it. */
let written: string[];
class Thing {
  id = ''; hidden = false; parentElement: Thing | null = null; children: (Thing | string)[] = [];
  onclick?: () => void;
  classList = { toggle: (_: string, on?: boolean) => !!on, add() {}, remove() {} };
  style = { setProperty() {} };
  dataset: Record<string, string> = new Proxy({}, { set: (o, k, v) => (written.push(String(v)), Reflect.set(o, k, v)) });
  constructor() {
    return new Proxy(this, { set: (o, k, v) => { if (typeof v === 'string') written.push(v); return Reflect.set(o, k, v); } });
  }
  append(...all: (Thing | string)[]) { this.children.push(...all); for (const c of all) if (typeof c === 'string') written.push(c); }
  prepend(...all: (Thing | string)[]) { this.append(...all); }
  replaceChildren(...all: (Thing | string)[]) { this.children = []; this.append(...all); }
  setAttribute(_: string, v: string) { written.push(v); }
  removeAttribute() {}
  get childNodes() { return [new Thing()]; }
  get firstChild() { return new Thing(); }
  addEventListener() {} focus() {} querySelector() { return new Thing(); } matches() { return false; }
  all(): Thing[] { return [this, ...this.children.flatMap((c) => (c instanceof Thing ? c.all() : []))]; }
}
let body: Thing, posts: Record<string, Thing>;
beforeEach(() => {
  vi.useFakeTimers();
  written = [];
  body = new Thing();
  posts = {};
  vi.stubGlobal('addEventListener', () => undefined);
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('localStorage', { getItem: () => null, setItem() {}, removeItem() {} });
  vi.stubGlobal('document', { body, createElement: () => new Thing(), querySelector: () => null, getElementById: (id: string) => body.all().find((t) => t.id === id) ?? (posts[id] ??= new Thing()) });
});

const { HouseBoard } = await import('../src/house');
const { cleanRules, nightsToChoose } = await import('../src/rules');

/** A room as a page has it: whatever comes in goes through `cleanRules`, as in lobby.ts. */
const roomOf = (hosting: boolean, rules: unknown) => ({
  hosting, me: 0, rules: cleanRules(rules), picked: undefined, who: [{ name: 'Olive', look: 0 }, { name: 'Mango', look: 1 }],
  fits: () => true, seats: () => 5, pick() {}, choose(this: { rules: unknown }, r: unknown) { this.rules = cleanRules(r); },
}) as unknown as Lobby;
/** Opens everything there is on the host's board and presses every choice once. */
function hostReads(): string {
  const board = new HouseBoard(() => lobby, 5, () => undefined);
  const lobby = roomOf(true, { night: CHAOS });
  const press = (id: string) => { const b = body.all().find((t) => t.id === id); b?.onclick?.(); vi.advanceTimersByTime(1000); return !!b; };
  board.show();
  board.open();
  const ids = () => body.all().map((t) => t.id).filter((id) => id.startsWith('house-'));
  for (const id of ids().filter((i) => /^house-[A-Z]/.test(i))) { board.open(); expect(press(id)).toBe(true); }
  board.open();
  if (!ids().includes('house-night')) press('house-more');
  for (const thing of ['who', 'killer', 'night', 'island']) {
    expect(press(`house-${thing}`), thing).toBe(true);
    const choices = ids().filter((i) => i.startsWith(`house-${thing}-`));
    expect(choices.length, thing).toBeGreaterThan(2);
    for (const id of choices) { press(id); press(`house-${thing}`); }
    board.back();
  }
  return written.join('\n');
}
function guestReads(rules: unknown): string {
  written = [];
  new HouseBoard(() => roomOf(false, rules), 5, () => undefined).show();
  return written.join('\n');
}
const deck = (chaos: boolean) => { const rest = now.nights.filter((n) => n !== 'chaos'); now.nights.splice(0, Infinity, ...rest, ...(chaos ? ['chaos'] : [])); };

it('without that night neither the host nor a guest can read of it, whatever another page sends', () => {
  deck(false);
  expect(nightsToChoose()).not.toContain(CHAOS);
  const host = hostReads();
  // The board was really there, with all its other choices.
  for (const word of ['Normal', 'Gentle', 'Boar', 'Slides', 'Large']) expect(host).toContain(word);
  expect(host).not.toMatch(/chaos|everybody/i);
  expect(guestReads({ night: 'boar' })).toContain('Boar');
  const guest = guestReads({ night: CHAOS, gentle: true });
  expect(guest).toContain('Gentle');
  expect(guest).not.toMatch(/chaos|surprise|everybody/i);
});
it('and with it both do, so this test would see it', () => {
  deck(true);
  expect(hostReads()).toContain('Chaos');
  expect(guestReads({ night: CHAOS })).toContain('Chaos');
});
