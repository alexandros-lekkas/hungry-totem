/** Whoever answers the totem must look the same to everybody, whichever key it was (docs/hill-climb/weight.md). */
import { beforeAll, describe, expect, it } from 'vitest';
import { packFrame } from '../src/net/wire';
import { TICK } from '../src/sim/game';
import { physicsReady } from '../src/sim/physics';
import { DEAF, Deal, EVEN, OFFER_TIME, isAsked } from '../src/sim/weight';
import { meadow, moveTo, run, started } from './play';

beforeAll(() => physicsReady);

const KEYS = { F: { feed: true }, E: { tapUse: true }, nothing: {} };
/** P1 stands or walks with their back to the view and presses a key while F is deaf, or right after. Their yaw, and what P2 is sent. */
function press(deal: number, key: keyof typeof KEYS, deaf: boolean, walks: boolean) {
  const game = started(5);
  const m = meadow();
  const { world } = game;
  Object.assign(world, { killerWait: 999, time: deal ? 200 : 30 });
  world.players.forEach((p, i) => moveTo(p, m.x + (i ? i * 2.5 : 70 * (m.x > 0 ? -1 : 1)), m.z));
  world.players[0].stun = 999;
  const p = world.players[1];
  Object.assign(p, { hp: deal ? 1 : 3, yaw: 0.4, deal, dealTime: OFFER_TIME - (deaf ? 0.5 : DEAF) });
  const yaw: number[] = [], sent: string[] = [];
  const when = 6;
  for (let n = 0; n < when + 0.6 / TICK; n++) {
    run(game, TICK, (id) => (id === 1 ? { yaw: 2.6, mz: walks ? 1 : 0, ...(n === when && KEYS[key]) } : {}));
    yaw.push(p.yaw);
    if (n % 4 === 0) sent.push(JSON.stringify(packFrame(world, 2)));
  }
  return { yaw, sent, role: p.role };
}

const OFFERS: [string, number][] = [['a friend', Deal.asked], ['the boat', Deal.left], ...[0, 2, 4].map((seat): [string, number] => [`seat ${seat}`, EVEN + seat]), ['one still to come', 34]];
describe.each(OFFERS)('an offer about %s', (_, deal) => {
  it.each([['while F is deaf', true], ['once it counts', false]])('looks the same for yes, no and nothing, %s', (_, deaf) => {
    expect(isAsked(deal)).toBe(true);
    for (const walks of [false, true]) {
      const [yes, no, none] = (['F', 'E', 'nothing'] as const).map((k) => press(deal, k, deaf, walks));
      expect(yes.yaw).toEqual(none.yaw);
      expect(no.yaw).toEqual(none.yaw);
      expect(yes.sent).toEqual(no.sent);
      expect([yes.role, no.role]).toEqual([deaf ? 'survivor' : 'traitor', 'survivor']);
    }
  });
});

it('and without an offer F turns the body, as ever', () => {
  const [f, nothing] = (['F', 'nothing'] as const).map((k) => press(Deal.none, k, false, false).yaw.at(-1)!);
  expect(Math.abs(f - nothing)).toBeGreaterThan(1);
});
