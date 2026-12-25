/** What is different tonight: the plank on the card and on the open map, the row on the open map, and the padlock over the house. */
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { Box, madeUpPage } from './page';
import { people } from './play';

const at = madeUpPage();
// Signs are taken away again.
Object.assign(Box.prototype, { remove() {} });
afterAll(() => void vi.unstubAllGlobals());
vi.mock('../src/hud-icons', async (real) => ({ ...(await real<object>()), fetchIcons: () => undefined }));
vi.mock('../src/hud-map', async (real) => ({ ...(await real<object>()), drawMap: () => undefined, paintIsland: () => ({ next: () => ({ done: true, value: {} }) }) }));

const { Hud } = await import('../src/hud');
const { tonightStrip } = await import('../src/tonight');
const { NIGHT } = await import('../src/nightwords');
const { NIGHTS, card } = await import('../src/deck');
const { Game, IN_BOAT, isPart } = await import('../src/sim/game');
const land = await import('../src/sim/island');
const { withLock } = land;
const { physicsReady } = await import('../src/sim/physics');
beforeAll(() => physicsReady);

const island = (n: (typeof NIGHTS)[number]) => (card(n).house ? withLock(3, card(n).house) : 3);

it('every special night of the deck has its sign, its name and one short line; a plain one and a lesson have nothing', () => {
  for (const n of NIGHTS) {
    const about = card(n);
    if (!about.on && !('host' in about)) continue;
    const strip = tonightStrip({ map: island(n), twist: about.twist && ({ name: about.twist } as never), lesson: undefined });
    if (n === 'plain') { expect(strip).toBe(''); continue; }
    const [look, name, tell] = NIGHT[n];
    expect(strip, n).toContain(`${look}<b>${name}</b><span>${tell}</span>`);
    expect(name.split(' ').length, n).toBe(1);
    expect(tell.split(' ').length, n).toBeLessThanOrEqual(6);
  }
  expect(tonightStrip({ map: island('drums'), twist: undefined, lesson: {} as never })).toBe('');
});

it('it is the same whoever is the killer', () => {
  const seen = new Set<string>();
  for (let seed = 1; seed < 9; seed++) seen.add(tonightStrip(new Game(people(5), seed, withLock(3, 'slides')).world));
  expect(seen.size).toBe(1);
  expect([...seen][0]).toContain('Slides');
});

it('the open map has the same plank, and a plain night has none there', () => {
  for (const [map, says] of [[withLock(3, 'slides'), 'Slides'], [3, '']] as const) {
    const { world } = new Game(people(5), 7, map);
    Object.assign(world, { phase: 'play', killerWait: 0, time: 100 });
    const hud = new Hud();
    hud.begin(world.players[0], world.killerLook);
    for (let t = 50; t < 58; t += 0.1) hud.update(world, 0, t, 0.1, true, true);
    if (says) expect(at('night-row').innerHTML).toContain(`<b>${says}</b>`);
    else expect(at('night-row').innerHTML || '').toBe('');
  }
});

it.each([2, 8])('with %i people the row has a tick for what is in the boat', (n) => {
  const { world } = new Game(people(n), 7, 3);
  Object.assign(world, { phase: 'play', killerWait: 0, time: 100 });
  const me = world.players.findIndex((p) => p.role !== 'killer');
  const hud = new Hud();
  hud.begin(world.players[me], world.killerLook);
  world.items.find(isPart)!.holder = IN_BOAT;
  for (let t = 50; t < 58; t += 0.1) hud.update(world, me, t, 0.1, false, true);
  expect(at('goal').innerHTML.split('slot fitted"').length - 1).toBe(1);
});

it('the padlock stands over the locked house, for both sides, until the gate is open, and never inside', () => {
  const { world } = new Game(people(5), 3, withLock(3, 'wheels'));
  Object.assign(world, { phase: 'play', killerWait: 0, time: 100 });
  for (const role of ['survivor', 'killer'] as const) {
    const me = world.players.findIndex((p) => p.role === role);
    const p = world.players[me];
    const hud = new Hud();
    hud.begin(p, world.killerLook);
    hud.see = () => ({ x: innerWidth / 2, y: innerHeight / 2, behind: false });
    let t = 50;
    const locks = (away: number) => {
      const [house] = land.LOCKS;
      Object.assign(p, { x: house.x + away, z: house.z });
      for (const end = t + 8; t < end; t += 0.1) hud.update(world, me, t, 0.1, false, true);
      return [...(hud as unknown as { marks: Map<string, unknown> }).marks.keys()].filter((k) => k.startsWith('lock')).length;
    };
    expect([locks(15), locks(3), locks(60)], role).toEqual([1, 0, 0]);
    world.vaults![0].open = true;
    expect(locks(15), role).toBe(0);
    world.vaults![0].open = false;
  }
});
