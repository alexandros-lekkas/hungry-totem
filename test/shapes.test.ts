/** A host may say nonsense about the night, or leave half of a moment out. A guest's page draws from all of it, so none may get that far. */
import { beforeAll, describe, expect, it } from 'vitest';
import { GuestSession } from '../src/net/session';
import { cleanInfo, fits, packFrame, packInfo, writeSnap, type Frame, type Info } from '../src/net/wire';
import { clues } from '../src/sim/clues';
import { Game, idleInput } from '../src/sim/game';
import { withLock } from '../src/sim/island';
import { mainOffer, ownOffer } from '../src/sim/offer';
import { physicsReady } from '../src/sim/physics';
import { looseSolids } from '../src/sim/twists';
import { people } from './play';

beforeAll(() => physicsReady);

const match = () => {
  const game = new Game(people(4), 3, withLock(3), undefined, undefined, 'drop');
  Object.assign(game.world, { phase: 'play', killerWait: 0 });
  return game;
};
const told = (world: Game['world']) => JSON.parse(JSON.stringify(packInfo(world))) as Info;
const snap = (n: number, frame: Frame) => writeSnap({ match: 7, n, base: 0, tick: n * 3, ack: 0, events: [] }, frame, undefined);
/** What is done for every picture, as far as it goes without one. */
const picture = (s: GuestSession) => {
  s.tick({ ...idleInput(), mx: 1 });
  s.tick(idleInput());
  s.frame(1);
  looseSolids(s.world);
  s.world.nests.flatMap(clues);
  for (const p of s.world.players) {
    mainOffer(s.world, p);
    ownOffer(s.world, p);
    if (p.carry >= 0) expect(s.world.items[p.carry]).toBeDefined();
  }
};

describe('a host who talks nonsense about the night', () => {
  const { world } = match();
  const vault = { ...world.vaults![0] };
  const nest = { x: 5, y: 1, z: 5, item: 0, kind: 'battery' };
  const boar = { name: 'beast', mode: 'run', since: 5, to: { x: 1, z: 1 }, speed: 9, yaw: 0 };
  const flock = { name: 'parrots', trees: [{ x: 1, z: 1, yaw: 0 }], on: 0, from: 0, since: 0 };
  const lesson = { step: 'heal', n: 3, done: [] };
  const honest = [{}, { vaults: undefined, twist: undefined }, { nests: [nest, { ...nest, went: 2 }] }, { twist: boar }, { twist: { ...boar, at: { x: 0, z: 0 } } }, { twist: flock }, { twist: { ...flock, trees: [] } }, { lesson }];
  const odd: object[] = [
    ...[undefined, null, [null], [{}], [{ ...nest, x: 1e300 }], [{ ...nest, kind: 'constructor' }], [{ ...nest, item: 999 }]].map((nests) => ({ nests })),
    ...[null, [null], [{}], [{ ...vault, off: null }], [{ ...vault, under: 9 }], [{ ...vault, drums: [1] }]].map((vaults) => ({ vaults })),
    ...[null, 5, 'drop', {}, { name: 'nope' }, { name: 'constructor' }, { name: 'drop' }, { ...boar, to: undefined, at: { x: 1, z: 1 } }, { ...boar, mode: 'fly' }, { name: 'parrots' }, { ...flock, on: 4 }].map((twist) => ({ twist })),
    ...[null, 5, {}, { ...lesson, step: 'toString' }, { ...lesson, done: undefined }, { ...lesson, item: 999 }, { ...lesson, step: 'friend' }].map((l) => ({ lesson: l })),
  ];
  const spoilt = (by: object) => { const info = told(world); Object.assign(info.world, by); return info; };

  it('is not believed, and an honest one is', () => {
    for (const by of honest) expect(cleanInfo(spoilt(by)), JSON.stringify(by)).toBeDefined();
    for (const by of odd) expect(cleanInfo(spoilt(by)), JSON.stringify(by)).toBeUndefined();
  });

  it('stops no picture, neither at the start nor in the middle', () => {
    const guest = GuestSession.begin(snap(1, packFrame(world, 1)), 7, told(world), 1, () => undefined)!;
    let n = 1;
    for (const by of odd) {
      const info = spoilt(by);
      const first = GuestSession.begin(snap(1, packFrame(world, 1)), 7, info, 1, () => undefined);
      if (first) picture(first);
      if (fits(info)) guest.learn(info);
      guest.receive(snap(++n, packFrame(world, 1)));
      picture(guest);
    }
    // Nor with fewer or more people and things than there were.
    for (const kind of ['players', 'items', 'props'] as const) for (const change of [(l: unknown[][]) => l.slice(0, 2), (l: unknown[][]) => [...l, ...l]]) {
      const info = told(world);
      info[kind] = change(info[kind]);
      guest.learn(info);
      guest.receive(snap(++n, packFrame(world, 1)));
      picture(guest);
    }
    expect(guest.stats.broken).toBe(0);
  });
});

describe('a moment with something missing', () => {
  it('counts for nothing', () => {
    const { world } = match();
    const whole = packFrame(world, 1);
    const guest = GuestSession.begin(snap(1, whole), 7, told(world), 1, () => undefined)!;
    let n = 1;
    for (let list = 0; list < 4; list++) for (const keep of [0, 1, whole[list].length - 1]) {
      const cut = whole.map((l, i) => (i === list ? l.slice(0, keep) : l));
      expect(GuestSession.begin(snap(1, cut), 7, told(world), 1, () => undefined)).toBeUndefined();
      guest.receive(snap(++n, cut));
      picture(guest);
      expect(Number.isFinite(guest.world.time)).toBe(true);
      expect(guest.world.items).toHaveLength(world.items.length);
    }
    guest.receive(snap(++n, whole));
    expect(guest.stats.broken).toBe(12);
  });

  it('puts nothing into a hand that is not there', () => {
    const { world } = match();
    world.players[2].carry = 9999;
    const guest = GuestSession.begin(snap(1, packFrame(world, 1)), 7, told(world), 1, () => undefined)!;
    picture(guest);
    expect(guest.world.players[2].carry).toBe(-1);
  });
});
