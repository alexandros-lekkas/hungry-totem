import { expect, test } from 'vitest';
import { GADGETS, Gadgets, pocketOf, running, uses } from '../src/sim/gadgets';
import { GONE, ON_GROUND, TICK, idleInput, type Item, type Player } from '../src/sim/game';
import { packInput, unpackInput } from '../src/net/wire';
import { mainOffer } from '../src/sim/offer';
import { started } from './play';

// The pocket itself, with two kinds that only exist here.
Object.assign(GADGETS, { squib: 91, lamp: 92 });
const seen = { steps: 0 };
const use = (kind: string) => ({
  squib: { name: 'squib', deed: 'Throw', breaks: true, press: (g: any, p: any) => g.gadgets.toss(p, 6, 3, 2), step: (g: any, i: any, dt: number) => { seen.steps++; i.stuck -= dt; if (i.stuck <= 0) g.gadgets.end(i); } },
  lamp: { name: 'lamp', deed: 'Light', held: (g: any, p: any, _i: any, _k: any, down: boolean, able: boolean) => g.gadgets.turn(p, down && able) },
} as any)[kind];

function set() {
  const game = started(4, 5);
  // Its own two, instead of those of the island.
  Object.assign(game, { gadgets: new Gadgets(game, use) });
  const w = game.world;
  const p = w.players.find((q) => q.role === 'survivor')!;
  // Out of everybody's way, and nothing else within reach.
  for (const q of w.players) if (q !== p) Object.assign(q, { x: p.x + 40 + q.id * 3, z: p.z + 40 });
  for (const i of w.items) if (Math.hypot(i.x - p.x, i.z - p.z) < 6 && i.holder === ON_GROUND) game.putAway(i);
  // Two things nobody misses become two others.
  const spare = w.items.filter((i) => i.kind === 'coconut' && !i.fake).slice(0, 2);
  const [squib, lamp] = spare.map((i, n) => Object.assign(i, { kind: n ? 'lamp' : 'squib', hot: 0, lost: 0 })) as unknown as Item[];
  const lay = (i: Item, side = 0) => { game.putDown(i, { x: p.x + Math.sin(p.aim + side) * 0.9, z: p.z + Math.cos(p.aim + side) * 0.9, y: p.y + 0.3 }); i.hot = 0; };
  const keys = (who: Player, k: Partial<ReturnType<typeof idleInput>> = {}) => game.drive(who, { ...idleInput(who.aim), ...k });
  return { game, w, p, squib, lamp, lay, keys };
}

test('E puts it in the pocket, beside what the arms hold, and another one takes its place', () => {
  const { w, p, squib, lamp, lay, keys } = set();
  p.carry = w.items.find((i) => i.kind === 'battery')!.id;
  lay(squib);
  expect(mainOffer(w, p)?.uses).toBe('squib');
  keys(p, { tapUse: true });
  expect([p.gadget, squib.holder, p.carry >= 0]).toEqual([squib.id, GONE, true]);
  p.carry = -1;
  lay(lamp);
  keys(p, { tapUse: true });
  expect([p.gadget, squib.holder, lamp.holder]).toEqual([lamp.id, ON_GROUND, GONE]);
});

test('R uses it once a press, and it runs until it is over', () => {
  const { game, w, p, squib, lay, keys } = set();
  lay(squib);
  keys(p, { tapUse: true });
  keys(p, { gadget: true });
  expect([p.gadget, squib.holder, running(squib)]).toEqual([-1, ON_GROUND, true]);
  keys(p, { gadget: true });
  for (let t = 0; t < 2.2; t += TICK) game.gadgets.step(TICK);
  expect([squib.holder, squib.stuck, pocketOf(w, p)]).toEqual([GONE, 0, undefined]);
  expect(seen.steps).toBeGreaterThan(10);
});

test('one that is switched on is known by its number, and goes off with a fall', () => {
  const { p, lamp, lay, keys } = set();
  lay(lamp);
  keys(p, { tapUse: true });
  keys(p, { gadget: true });
  expect(uses(p, 'lamp') && !uses(p, 'squib')).toBe(true);
  p.limp = 1;
  keys(p, { gadget: true });
  expect(p.using).toBe(0);
});

test('the killer has no pocket, but his blow breaks what runs', () => {
  const { game, w, p, squib, lay } = set();
  const k = w.players.find((q) => q.role === 'killer')!;
  lay(squib);
  Object.assign(k, { x: p.x, z: p.z, y: p.y, aim: p.aim });
  expect(game.canTake(k, squib)).toBe(false);
  game.gadgets.smash(k);
  expect(squib.holder).toBe(ON_GROUND);
  squib.stuck = 2;
  expect(game.canTake(p, squib)).toBe(false);
  game.gadgets.smash(k);
  expect(squib.holder).toBe(GONE);
});

test('the key travels, and leaves the others and the emote alone', () => {
  const sent = { ...idleInput(0), gadget: true, here: true, emote: 3 };
  expect(unpackInput(packInput(1, sent))).toMatchObject({ gadget: true, here: true, act: false, emote: 3 });
});
