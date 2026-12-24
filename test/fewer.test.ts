/** Numbers and names from another browser that are out of all measure: how much somebody carries, and who a match that is handed over says they are. */
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { GuestSession } from '../src/net/session';
import { isHonest, packFrame, packInfo, writeSnap, type Info } from '../src/net/wire';
import { Game, type Player } from '../src/sim/game';
import { physicsReady } from '../src/sim/physics';
import { loadGame, saveGame } from '../src/sim/save';
import { people, started } from './play';

beforeAll(() => physicsReady);
afterAll(() => { vi.unstubAllGlobals(); });

/** As much of a page as the HUD needs. */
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
  get children(): Fake[] { return (this.kids.length ? this.kids : (this.kids = [new Fake(), new Fake()])); }
  get firstElementChild(): Fake { return this.children[0]; }
  get lastElementChild(): Fake { return this.children[1]; }
  get previousElementSibling() { return new Fake(); }
  addEventListener() {}
  append() {}
  remove() {}
  querySelector() { return null; }
}
const page = new Map<string, Fake>();
const at = (id: string) => page.get(id) ?? page.set(id, new Fake()).get(id)!;
vi.stubGlobal('matchMedia', () => ({ matches: false }));
vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined });
vi.stubGlobal('document', { getElementById: at, querySelector: () => null, createElement: () => new Fake(), body: new Fake(), addEventListener: () => undefined });
vi.stubGlobal('addEventListener', () => undefined);
vi.mock('../src/hud-map', () => ({ drawMap: () => undefined, placeIcon: () => '', paintIsland: () => ({ next: () => ({ done: true, value: {} }) }) }));
vi.mock('../src/hud-icons', async (real) => ({ ...(await real<object>()), fetchIcons: () => undefined }));
const { Hud } = await import('../src/hud');

/** The pictures in a guest's pocket when the host says this about them. */
function pocket(by: Partial<Player>): number {
  const game = started(4), { world } = game;
  const info = JSON.parse(JSON.stringify(packInfo(world))) as Info;
  Object.assign(world.players[1], { food: 0, powder: 0 }, by);
  const first = writeSnap({ match: 7, n: 1, base: 0, tick: 3, ack: 0, events: [] }, packFrame(world, 1), undefined);
  const guest = GuestSession.begin(first, 7, info, 1, () => undefined)!;
  game.physics.free();
  const hud = new Hud();
  hud.begin(guest.world.players[1], guest.world.killerLook);
  hud.update(guest.world, 1, guest.world.time, 0.1, false, true);
  return at('bag').innerHTML.match(/<(img|svg)/g)?.length ?? 0;
}

it('a host cannot fill the page with coconuts: there is a picture for each', () => {
  const none = pocket({});
  expect(pocket({ food: 3 })).toBeGreaterThanOrEqual(none + 3);
  expect(pocket({ food: 20000, powder: 20000 })).toBeLessThan(40);
  // So many that no text is long enough, or less than none: this threw at every picture.
  expect(pocket({ food: 2e9 })).toBeLessThan(40);
  expect(pocket({ food: -5, powder: -1 })).toBe(none);
});

it('a match that is handed over brings only names and looks as a room has them', () => {
  const game = new Game(people(4), 2);
  const [a, b, c] = game.world.players;
  a.name = 'x'.repeat(5000);
  b.name = 'An\u202Ena\u200B';
  b.look = 2.5;
  c.look = -1e9;
  const next = loadGame(JSON.parse(JSON.stringify(saveGame(game))), undefined, isHonest);
  expect(next.world.players[0].name).toBe('x'.repeat(14));
  expect(next.world.players[1].name).toBe('Anna');
  for (const p of next.world.players) expect([0, 1, 2, 3, 4, 5, 6, 7]).toContain(p.look);
  // An honest one stays as it was.
  const good = new Game(people(4), 2);
  const same = loadGame(JSON.parse(JSON.stringify(saveGame(good))), undefined, isHonest);
  expect(same.world.players).toEqual(good.world.players);
  for (const g of [game, next, good, same]) g.physics.free();
});
