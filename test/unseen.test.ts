/** The Hermit's sign among the plants: it promises nothing while whoever watched him go in still knows, and never tells him that somebody did. */
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { SUNK, UNSEEN, lush } from '../src/sim/gimmick';
import { DECOR, clearLine, dist, landHeight } from '../src/sim/island';
import { idleInput } from '../src/sim/move';
import { physicsReady } from '../src/sim/physics';
import type { Player } from '../src/sim/game';
import { Bots } from '../src/sim/bots';
import { moveTo, started } from './play';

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
beforeAll(() => physicsReady);

/** He goes into a bush, with a friend looking on or turned away. What his sign says, and whether the friend still knows, ten times a second. */
function hides(watched: boolean) {
  const g = started(3), w = g.world;
  w.killerLook = 'hermit';
  const [k, a, b] = w.players;
  const bush = DECOR.find((d) => d.kind === 'bush' && landHeight(d.x, d.z) > 1 && lush({ x: d.x + 1.3, z: d.z }) && w.props.every((p) => dist(p, d) > 4)
    && landHeight(d.x + 11, d.z) > 0.6 && clearLine({ x: d.x + 11, z: d.z }, { x: d.x + 1.3, z: d.z }))!;
  moveTo(k, bush.x + 1.3, bush.z);
  moveTo(a, bush.x + 11, bush.z);
  moveTo(b, bush.x + 60, bush.z);
  a.lantern = b.lantern = false;
  a.yaw = a.aim = watched ? -Math.PI / 2 : Math.PI / 2;
  const bots = new Bots(g, 1);
  const hud = new Hud();
  hud.begin(k, 'hermit');
  const said: string[] = [];
  const knew: boolean[] = [];
  let from = 0;
  for (let n = 0; n < 60 * 12 && (!from || w.time < from + 9); n++) {
    for (const p of w.players) g.drive(p, idleInput(p.aim));
    // The friend only looks: what they would do about it is not asked here.
    if (n % 6 === 0) bots.think(a);
    g.step();
    if (n % 6) continue;
    hud.update(w, 0, w.time, 0.1, false, true);
    if (k.guise !== UNSEEN) continue;
    from ||= w.time;
    said.push(at('as').innerHTML);
    knew.push(!!(bots as unknown as { brains: Map<number, { killer?: Player }> }).brains.get(a.id)!.killer);
  }
  g.physics.free();
  return { said, knew };
}

it('does not say he is hidden while a friend who watched still knows, and does after', () => {
  const { said, knew } = hides(true);
  expect(knew.filter(Boolean).length).toBeGreaterThan(40);
  said.forEach((s, i) => { if (knew[i]) expect(s, `${i / 10} s`).not.toContain('Only your eyes show'); });
  expect(said.at(-1)).toContain('Only your eyes show');
  // Between the leaves they shine for whoever is near.
  expect(said.join()).not.toContain('Unseen');
  expect(knew.at(-1)).toBe(false);
});

it('promises the Fisherman nothing under water: a picture, no word', () => {
  const g = started(3), k = g.world.players[0];
  g.world.killerLook = 'fisherman';
  const hud = new Hud();
  hud.begin(k, 'fisherman');
  k.guise = SUNK;
  for (let t = 0; t < 30; t += 0.5) {
    g.world.time += 0.5;
    hud.update(g.world, 0, g.world.time, 0.5, false, true);
    expect(at('as').innerHTML).toContain('class="sheeted"');
    expect(at('as').innerHTML.replace(/<[^>]*>/g, '').trim()).toBe('');
  }
  Object.assign(hud, { touch: true });
  hud.update(g.world, 0, g.world.time, 0.5, false, true);
  expect(at('as').innerHTML).toBe('');
  g.physics.free();
});

it('says the same whether anybody watched or not', () => {
  const alone = hides(false);
  expect(alone.knew.some(Boolean)).toBe(false);
  expect(alone.said).toEqual(hides(true).said);
});
