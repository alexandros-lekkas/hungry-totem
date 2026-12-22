/** The sign on a thing must say what the key then does. */
import { beforeAll, describe, expect, it } from 'vitest';
import { BOAT_REACH, IN_BOAT, ON_GROUND, isPart, type Game, type Player } from '../src/sim/game';
import { BOAT, HELM, HIDING_SPOTS, PIER_SIZE } from '../src/sim/island';
import { physicsReady } from '../src/sim/physics';
import { mainOffer, ownOffer, refusal } from '../src/sim/offer';
import { moveTo, run, started } from './play';

/** Any survivor. */
const someone = (game: Game) => game.world.players.find((p) => p.role === 'survivor')!;

beforeAll(() => physicsReady);

describe('signs', () => {
  it('say what E does, wherever somebody stands', () => {
    const game = started();
    const { world } = game;
    const a = someone(game);
    let checked = 0;
    const press = () => run(game, 1 / 60, (id) => (id === a.id ? { use: true, tapUse: true } : {}));
    for (const kind of ['coconut', 'fish', 'bandage', 'battery', 'totem', 'spot'] as const) for (const food of [0, 2, 3]) {
      for (const p of game.world.players) if (p !== a) Object.assign(p, { bot: false, hiding: -1 });
      Object.assign(a, { hp: 2, food, carry: -1, hiding: -1, status: 'up', stun: 0, limp: 0 });
      const item = world.items.find((i) => i.kind === kind && i.holder === ON_GROUND && i.lost <= 0 && !i.stuck);
      const at = kind === 'spot' ? HIDING_SPOTS[7] : item;
      if (!at) continue;
      moveTo(a, at.x + 0.6, at.z);
      a.y = at.y;
      a.aim = a.yaw = -Math.PI / 2;
      const offer = mainOffer(world, a);
      const before = { food: a.food, hp: a.hp, belly: world.belly };
      if (!offer) expect(refusal(world, a, 'E'), kind).toBeDefined();
      press();
      const did = a.hiding >= 0 ? 'hide' : a.carry >= 0 ? 'take' : world.belly > before.belly + 1 ? 'totem' : a.food > before.food ? 'take' : a.hp > before.hp ? 'heart' : undefined;
      expect(offer?.does, `${kind} with ${food}`).toBe(did);
      if (did) checked++;
      if (a.carry >= 0) game.world.items[a.carry].holder = ON_GROUND;
    }
    expect(checked).toBeGreaterThan(9);
  });

  it('never tell anyone but the traitor about treachery', () => {
    const game = started();
    const { world } = game;
    for (const part of world.items.filter(isPart)) part.holder = IN_BOAT;
    for (const p of world.players) {
      moveTo(p, HELM.x, HELM.z);
      p.y = PIER_SIZE.top;
      p.food = 1;
      const all = [mainOffer(world, p), ownOffer(world, p)];
      expect(Math.hypot(p.x - BOAT.x, p.z - BOAT.z)).toBeLessThan(BOAT_REACH);
      expect(all.some((o) => o?.dark), p.role).toBe(p.role === 'traitor');
    }
  });

  it('always answer a wrong press', () => {
    const game = started();
    const a = someone(game);
    const alone = (p: Player) => Object.assign(p, { food: 0, carry: -1, grip: -1 });
    alone(a);
    for (const key of ['E', 'F', 'G'] as const) if (key !== 'E' || !mainOffer(game.world, a)) expect(refusal(game.world, a, key), key).toBeDefined();
  });
});
