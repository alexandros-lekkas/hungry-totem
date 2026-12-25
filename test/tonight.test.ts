/** What is different tonight: the photo on the card, the row on the open map, and the padlock over the house. */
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
const node = 'node:fs';
const { existsSync } = (await import(node)) as { existsSync(path: string): boolean };
const { PHOTOS, photoOf } = await import('../src/tonight');
const { NIGHTS, card } = await import('../src/deck');
const { Game, IN_BOAT, isPart } = await import('../src/sim/game');
const land = await import('../src/sim/island');
const { withLock } = land;
const { physicsReady } = await import('../src/sim/physics');
beforeAll(() => physicsReady);

const island = (n: (typeof NIGHTS)[number]) => (card(n).house ? withLock(3, card(n).house) : 3);

it('every special night of the deck has its photo, and a plain one has none', () => {
  for (const n of NIGHTS) {
    const photo = photoOf({ map: island(n), twist: card(n).twist && ({ name: card(n).twist } as never), lesson: undefined });
    expect(photo, n).toBe(PHOTOS.includes(n) ? n : undefined);
    // Also one that only a host asks for.
    const about = card(n);
    if (about.on || about.host) expect(!!photo, n).toBe(n !== 'plain');
    if (photo) expect(existsSync(`public/art/tonight-${photo}.webp`), photo).toBe(true);
  }
  expect(photoOf({ map: island('drums'), twist: undefined, lesson: {} as never })).toBeUndefined();
});

it('the photo is the same whoever is the killer', () => {
  const seen = new Set<string | undefined>();
  for (let seed = 1; seed < 9; seed++) seen.add(photoOf(new Game(people(5), seed, withLock(3, 'slides')).world));
  expect([...seen]).toEqual(['slides']);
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
