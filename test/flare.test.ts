import { expect, test } from 'vitest';
import { BANK } from '../src/audio/bank';
import { SAYS } from '../src/audio/prizes';
import { CLIMBS, HANGS, burns, litUp, starOf } from '../src/sim/flare';
import { GONE, ON_GROUND, TICK, idleInput } from '../src/sim/game';
import { SPOTS, landHeight, roomAt } from '../src/sim/island';
import { useOf } from '../src/sim/uses';
import { meadow, started } from './play';

function armed() {
  const game = started(4, 5);
  const w = game.world;
  const p = w.players.find((q) => q.role === 'survivor')!;
  const at = meadow();
  Object.assign(p, { x: at.x, z: at.z, y: landHeight(at.x, at.z), hiding: -1 });
  const flare = Object.assign(w.items.find((i) => i.kind === 'coconut' && !i.fake)!, { kind: 'flare', hot: 0, lost: 0 }) as (typeof w.items)[number];
  game.gadgets.take(p, flare);
  game.events.length = 0;
  const fire = () => { game.drive(p, { ...idleInput(p.aim), gadget: true }); game.drive(p, idleInput(p.aim)); };
  const run = (seconds: number) => { for (let t = 0; t < seconds; t += TICK) game.gadgets.step(TICK); };
  return { game, w, p, flare, fire, run };
}
const calls = (game: ReturnType<typeof armed>['game']) => game.events.filter((e) => e.type === 'ping' && e.why === 'redstar').length;

test('a red star climbs over whoever fires it, calls everybody once, and burns down', () => {
  const { game, w, p, flare, fire, run } = armed();
  fire();
  expect([p.gadget, flare.holder, burns(flare), calls(game)]).toEqual([-1, ON_GROUND, false, 0]);
  run(CLIMBS + 0.1);
  expect([burns(flare), calls(game), litUp(w, p)]).toEqual([true, 1, true]);
  const star = starOf(flare, 3);
  expect(star.y - p.y).toBeGreaterThan(15);
  expect(litUp(w, { x: p.x + 40, z: p.z, y: p.y })).toBe(false);
  run(HANGS);
  expect([flare.holder, litUp(w, p), calls(game)]).toEqual([GONE, false, 1]);
});

test('in a room it throws everybody near over, him too, and is soon out', () => {
  const { game, w, p, flare, run } = armed();
  const s = SPOTS.find((o) => o.rooms.length && roomAt(o.x, o.y + 1, o.z) > 0.3)!;
  const k = w.players.find((q) => q.role === 'killer')!;
  const far = w.players.find((q) => q !== k && q !== p)!;
  Object.assign(p, { x: s.x, z: s.z, y: s.y });
  Object.assign(k, { x: s.x + 1.5, z: s.z, y: s.y, under: 0 });
  Object.assign(far, { x: s.x + 30, z: s.z });
  game.gadgets.drive(p, { ...idleInput(0), gadget: true }, true);
  expect([p.limp > 0, k.limp > 0, far.limp > 0, k.hp]).toEqual([true, true, false, 3]);
  expect(litUp(w, p)).toBe(false);
  run(3.2);
  expect(flare.holder).toBe(GONE);
});

test('a computer player with a load too heavy for one calls, unless he is about', () => {
  const { w, p } = armed();
  const ask = (near: number, load: number) => useOf('flare')!.bot!(w, Object.assign(p, { carry: 1, load }), { near, unseen: 99, chance: () => true });
  expect([ask(0, 0.6), ask(0.3, 0.6), ask(0, 1)]).toEqual([true, false, false]);
});

test('its sounds are there', () => { for (const n of Object.values(SAYS)) expect(BANK).toHaveProperty([n]); });
