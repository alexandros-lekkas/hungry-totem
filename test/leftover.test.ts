/** What the last match left on the screen: nothing of the killer's stays on whoever plays next. */
import { afterAll, expect, it, vi } from 'vitest';

class Fake {
  names = new Set<string>();
  dataset: Record<string, string> = {};
  style = { setProperty: () => undefined };
  hidden = false;
  innerHTML = '';
  textContent = '';
  kids: Fake[] = [];
  classList = {
    add: (n: string) => void this.names.add(n),
    remove: (...n: string[]) => n.forEach((x) => this.names.delete(x)),
    contains: (n: string) => this.names.has(n),
    toggle: (n: string, on = !this.names.has(n)) => (on ? this.names.add(n) : this.names.delete(n), on),
  };
  get className() { return [...this.names].join(' '); }
  set className(s: string) { this.names = new Set(s.split(' ').filter(Boolean)); }
  get children(): Fake[] { return (this.kids.length ? this.kids : (this.kids = [new Fake(), new Fake()])); }
  get firstElementChild(): Fake | null { return this.innerHTML || !this.isPrompt ? this.children[0] : null; }
  get lastElementChild(): Fake { return this.children[1]; }
  isPrompt = false;
  get previousElementSibling() { return new Fake(); }
  addEventListener() {}
  append() {}
  remove() {}
  querySelector() { return null; }
}
const page = new Map<string, Fake>();
const at = (id: string) => {
  if (!page.has(id)) page.set(id, Object.assign(new Fake(), { isPrompt: id === 'prompt' }));
  return page.get(id)!;
};
vi.stubGlobal('matchMedia', () => ({ matches: false }));
vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined });
vi.stubGlobal('document', { getElementById: at, querySelector: () => null, createElement: () => new Fake(), body: new Fake(), addEventListener: () => undefined });
vi.stubGlobal('addEventListener', () => undefined);
vi.mock('../src/hud-map', () => ({ drawMap: () => undefined, placeIcon: () => '', paintIsland: () => ({ next: () => ({ done: true, value: {} }) }) }));
vi.mock('../src/hud-icons', async (real) => ({ ...(await real<object>()), fetchIcons: () => undefined }));
afterAll(() => void vi.unstubAllGlobals());

const { Hud } = await import('../src/hud');
const { Game } = await import('../src/sim/game');
const { fillWithBots } = await import('../src/net/lobby');

/** A match that has begun, with `role` in seat 0. */
function match(role: 'killer' | 'traitor' | 'survivor', map: number) {
  const { world } = new Game(fillWithBots([{ name: 'Ann', look: 0, bot: false, wants: role }], 5), 7, map);
  world.phase = 'play';
  world.killerWait = 0;
  // Who is what is drawn by lot in some rooms: here it must be this one.
  const [me, other] = [world.players[0], world.players.find((p) => p.role === role)!];
  if (me !== other) [me.role, other.role] = [other.role, me.role];
  return world;
}

it('a match as the killer leaves nothing on the next one', () => {
  const hud = new Hud();
  const first = match('killer', 3);
  hud.begin(first.players[0], first.killerLook);
  // The last picture: his hands are full.
  first.players[0].carry = 0;
  hud.update(first, 0, 100, 0.016, false, true);
  hud.update(first, 0, 101, 0.016, false, true);
  expect(at('trick').classList.contains('cant')).toBe(true);

  const second = match('traitor', 4);
  hud.begin(second.players[0], second.killerLook);
  for (let t = 200; t < 215; t += 0.1) hud.update(second, 0, t, 0.1, false, true);
  expect(at('trick').innerHTML).not.toBe('');
  expect([...at('trick').names].filter((n) => ['cant', 'worn'].includes(n))).toEqual([]);
  expect(at('hud').classList.contains('calling')).toBe(false);
});

it('nor does the traitor on the killer', () => {
  const hud = new Hud();
  const first = match('traitor', 3);
  hud.begin(first.players[0], first.killerLook);
  at('hud').classList.add('whisper');
  const second = match('killer', 4);
  hud.begin(second.players[0], second.killerLook);
  for (let t = 200; t < 215; t += 0.1) hud.update(second, 0, t, 0.1, false, true);
  expect(at('hud').classList.contains('whisper')).toBe(false);
});
