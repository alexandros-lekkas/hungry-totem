/** The prizes and the Junkman: while he lies there as a part, nothing about them gives him away or lets him have one. */
import { beforeAll, describe, expect, it } from 'vitest';
import { stuck as cannonStuck } from '../src/sim/cannon';
import { aimsAt } from '../src/sim/coin';
import { GADGETS, uses } from '../src/sim/gadgets';
import { HIMSELF, asSeen, decoyOf, posing } from '../src/sim/gimmick';
import { GONE, IN_BOAT, ON_GROUND, type Game, type Item } from '../src/sim/game';
import { mainOffer } from '../src/sim/offer';
import { physicsReady } from '../src/sim/physics';
import { farEnd } from '../src/sim/walkie';
import { meadow, moveTo, run, started, tap } from './play';

beforeAll(() => physicsReady);
const WEST = -Math.PI / 2, EAST = Math.PI / 2;
const KINDS = Object.keys(GADGETS);

/** He lies in a meadow, P1 stands 1.6 m east of him and looks at him. */
function lying(before: (g: Game) => void = () => undefined) {
  const g = started(4);
  g.world.killerLook = 'junkman';
  const [k, a, b, c] = g.world.players;
  const at = meadow();
  moveTo(k, at.x, at.z);
  moveTo(a, at.x + 1.6, at.z);
  moveTo(b, at.x + 50, at.z);
  moveTo(c, at.x + 54, at.z);
  // The real ones are far from here, in the boat, but for one.
  g.parts.forEach((i, n) => { if (n) i.holder = IN_BOAT; });
  before(g);
  tap(g, 0, { feed: true });
  expect(posing(k)).toBe(true);
  return { g, w: g.world, k, a, b, at };
}
/** Makes a prize out of a coconut and lays it down. */
function prize(g: Game, kind: string, x: number, z: number, y: number, n = 0): Item {
  const i = g.world.items.filter((o) => (o.kind === 'coconut' || KINDS.includes(o.kind)) && !(o as { mine?: boolean }).mine)[n];
  Object.assign(i, { kind, holder: ON_GROUND, hot: 0, lost: 0, stuck: 0, mine: true });
  g.physics.placeItem(i.id, x, y + 0.2, z, 0, 0, 0);
  Object.assign(i, { x, y: y + 0.2, z });
  return i;
}
const looks = (g: Game, seconds: number, yaw = WEST, keys: object = {}) => run(g, seconds, (id) => (id === 1 ? { yaw, ...keys } : {}));

describe('a prize beside the Junkman', () => {
  for (const kind of KINDS) it(`${kind}: E takes what the sign says, him or it, and he stays what he is`, () => {
    for (const him of [true, false]) {
      const { g, w, k, a } = lying();
      const i = prize(g, kind, a.x + 1, a.z, a.y);
      looks(g, 0.4, him ? WEST : EAST);
      expect(posing(k)).toBe(true);
      expect((mainOffer(w, a)?.on as { id?: number }).id).toBe(him ? w.items.length : i.id);
      const { hp } = a;
      tap(g, 1, { tapUse: true, yaw: him ? WEST : EAST });
      expect([a.gadget, a.hp < hp, posing(k)]).toEqual(him ? [-1, true, false] : [i.id, false, true]);
      g.physics.free();
    }
  });

  it('what is in a pocket stays the same thing on every screen while he lies there', () => {
    const { g, w, a } = lying();
    const i = prize(g, 'umbrella', a.x + 1, a.z, a.y);
    g.gadgets.take(a, i);
    for (const me of [0, 1, 2]) {
      const { items, players } = asSeen(w, me).eyes;
      expect(items[players[1].gadget]).toBe(i);
      expect(items.at(-1)).toMatchObject({ id: w.items.length, kind: decoyOf(w)!.kind });
    }
    g.physics.free();
  });
});

describe('the Junkman himself', () => {
  for (const kind of KINDS) it(`cannot pocket or use ${kind}, up or lying`, () => {
    const { g, w, k, a } = lying();
    const i = prize(g, kind, k.x + 0.7, k.z, k.y);
    moveTo(a, a.x + 40, a.z);
    expect(g.canTake(k, i)).toBe(false);
    tap(g, 0, { tapUse: true, yaw: EAST });
    tap(g, 0, { gadget: true, yaw: EAST });
    expect([k.gadget, k.using, i.holder]).toEqual([-1, 0, ON_GROUND]);
    if (posing(k)) tap(g, 0, { feed: true });
    run(g, 1);
    expect(k.guise).toBe(HIMSELF);
    tap(g, 0, { tapUse: true, yaw: EAST });
    tap(g, 0, { gadget: true, yaw: EAST });
    expect([k.gadget, k.using, i.holder, mainOffer(w, k)?.uses === kind]).toEqual([-1, 0, ON_GROUND, false]);
    g.physics.free();
  });

  it('is no end of a walkie-talkie, though he lies beside it', () => {
    const { g, w, k, a } = lying();
    const mine = prize(g, 'walkie', a.x + 1, a.z, a.y), other = prize(g, 'walkie', k.x + 0.6, k.z, k.y);
    g.gadgets.take(a, mine);
    looks(g, 0.5, EAST, { gadget: true });
    expect(uses(a, 'walkie')).toBe(true);
    expect(farEnd(w, a.id)).toMatchObject({ x: other.x, z: other.z });
    expect(farEnd(w, a.id)!.who).toBeUndefined();
    expect(farEnd(w, k.id)).toBeUndefined();
    expect(posing(k)).toBe(true);
    g.physics.free();
  });

  it('jams no cannon while he passes for a part: that would give him away', () => {
    const { g, w, k, a } = lying();
    expect(cannonStuck(w, a)).toBe(false);
    tap(g, 0, { feed: true });
    run(g, 0.6);
    expect([k.guise, cannonStuck(w, a)]).toEqual([HIMSELF, true]);
    g.physics.free();
  });
});

describe('what is thrown at a part that is him', () => {
  it('a coin does not know him, and knows him once he is up', () => {
    const { g, w, k, a } = lying();
    moveTo(a, k.x + 8, k.z);
    looks(g, 0.4);
    expect(aimsAt(w, a, 0)).toBeUndefined();
    const i = prize(g, 'coin', a.x + 1, a.z, a.y);
    g.gadgets.take(a, i);
    const was = { x: k.x, z: k.z };
    looks(g, 0.4, WEST, { gadget: true });
    looks(g, 1.5);
    // It lies there to be picked up again, and nobody has changed places.
    expect([i.holder, posing(k), Math.hypot(k.x - was.x, k.z - was.z) < 0.3]).toEqual([ON_GROUND, true, true]);
    run(g, 0.5, (id) => (id === 0 ? { mz: -1 } : id === 1 ? { yaw: WEST } : {}));
    expect(k.guise).toBe(HIMSELF);
    looks(g, 0.2, Math.atan2(k.x - a.x, k.z - a.z));
    expect(aimsAt(w, a, 0)).toBe(k);
    g.physics.free();
  });

  it('an umbrella stops his leap out of the heap', () => {
    const { g, k, a } = lying();
    const i = prize(g, 'umbrella', a.x + 1, a.z, a.y);
    g.gadgets.take(a, i);
    looks(g, 1);
    tap(g, 1, { gadget: true, yaw: WEST });
    expect(uses(a, 'umbrella')).toBe(true);
    run(g, 1.4, (id) => (id === 0 ? { act: true, yaw: EAST } : id === 1 ? { yaw: WEST } : {}));
    expect([a.hp, i.holder, k.guise]).toEqual([3, GONE, HIMSELF]);
    g.physics.free();
  });
});
