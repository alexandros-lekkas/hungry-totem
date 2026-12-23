import { beforeAll, expect, it } from 'vitest';
import { Bots } from '../src/sim/bots';
import { IN_BOAT, Game } from '../src/sim/game';
import { BOAT, HELM, dist } from '../src/sim/island';
import { physicsReady } from '../src/sim/physics';
import { moveTo, people } from './play';

beforeAll(() => physicsReady);

it('a computer friend who comes to the helm with a part puts it in, from whichever side', () => {
  const game = new Game(people(3).map((s) => ({ ...s, bot: true })), 5);
  Object.assign(game.world, { phase: 'play', killerWait: 1e6 });
  const bots = new Bots(game, 5);
  const part = game.parts[0];
  const friend = game.world.players[1];
  // From the far side of the helm, one step short of it: there one stood for a quarter of an hour.
  const away = { x: (HELM.x - BOAT.x) / dist(HELM, BOAT), z: (HELM.z - BOAT.z) / dist(HELM, BOAT) };
  const side = { x: away.z, z: -away.x };
  for (const s of [-0.7, 0.7]) {
    moveTo(friend, HELM.x + away.x * 0.65 + side.x * s, HELM.z + away.z * 0.65 + side.z * s, 1.6);
    expect(friend.y).toBeGreaterThan(1);
    Object.assign(part, { holder: friend.id, stuck: 0 });
    friend.carry = part.id;
    for (let t = 0; t < 6 && part.holder !== IN_BOAT; t += 1 / 60) {
      for (const p of game.world.players) game.drive(p, bots.think(p));
      game.step();
      game.events = [];
    }
    expect(part.holder).toBe(IN_BOAT);
  }
});
