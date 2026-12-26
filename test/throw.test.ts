/** What a newcomer is shown about throwing: only when it helps, only when the key then does it, and never whom they cannot see. */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { GONE, ON_GROUND, TICK, isFood, type Game, type Player, type World } from '../src/sim/game';
import { UNSEEN, asSeen } from '../src/sim/gimmick';
import { handOffer, ownOffer } from '../src/sim/offer';
import { physicsReady } from '../src/sim/physics';
import { loadGame, saveGame } from '../src/sim/save';
import { moveTo, run, sameLuck, started } from './play';
import { Browser, run as online } from './fakenet';
import { Lines } from './slowline';

beforeAll(() => physicsReady);

/** A survivor on open sand, the killer some metres ahead. */
function meet(far: number): { game: Game; a: Player; k: Player; friend: Player } {
  const game = started();
  const { world } = game;
  const k = game.killer!;
  const [a, friend] = world.players.filter((p) => p.role === 'survivor');
  for (const p of world.players) if (p !== a) moveTo(p, a.x + 60 + p.id * 3, a.z);
  moveTo(k, a.x, a.z + far);
  k.y = a.y;
  Object.assign(a, { aim: 0, yaw: 0, food: 1, carry: -1, stun: 0, limp: 0 });
  world.killerWait = 0;
  // What is in the bag is out of the world.
  game.physics.takeItem(world.items.find((i) => isFood(i) && !i.fake)!.id);
  world.items.find((i) => isFood(i) && !i.fake)!.holder = GONE;
  moveTo(game.totem as unknown as Player, a.x - 40, a.z);
  return { game, a, k, friend };
}

describe('the sign for throwing', () => {
  it('hangs on the killer in front of whoever has food, and the key then floors him', () => {
    const { game, a, k } = meet(6);
    const offer = ownOffer(game.world, a);
    expect(offer).toMatchObject({ key: 'F', does: 'throw', uses: 'coconut', on: { kind: 'person', id: k.id } });
    run(game, TICK, (id) => (id === a.id ? { yaw: 0, feed: true } : {}));
    let floored = false;
    for (let t = 0; t < 1.5; t += TICK) {
      run(game, TICK, (id) => (id === a.id ? { yaw: 0 } : {}));
      floored ||= k.limp > 0;
    }
    expect(a.food).toBe(0);
    expect(floored).toBe(true);
  });

  it('is not there without food, behind your back, too far away or in the first night', () => {
    const { game, a, k } = meet(6);
    const sign = () => ownOffer(game.world, a);
    a.food = 0;
    expect(sign()).toBeUndefined();
    a.food = 1;
    a.aim = Math.PI;
    expect(sign()).toBeUndefined();
    a.aim = 0;
    k.z = a.z + 16;
    expect(sign()).toBeUndefined();
    k.z = a.z + 6;
    expect(sign()).toBeDefined();
    game.world.lesson = { step: 'lob' } as World['lesson'];
    expect(sign()).toBeUndefined();
  });

  it('never gives away a killer who is out of sight', () => {
    const { game, a, k } = meet(6);
    for (const guise of [UNSEEN, 0]) {
      k.guise = guise;
      expect(ownOffer(asSeen(game.world, a.id).signs, a)).toBeUndefined();
    }
  });

  it('shows a hurt friend, and not the traitor, whose key does something else', () => {
    const { game, a, k, friend } = meet(6);
    moveTo(k, a.x + 60, a.z);
    moveTo(friend, a.x, a.z + 6);
    friend.y = a.y;
    expect(ownOffer(game.world, a)).toBeUndefined();
    friend.hp = 1;
    expect(ownOffer(game.world, a)).toMatchObject({ key: 'F', does: 'throw', uses: 'heart' });
    a.role = 'traitor';
    expect(ownOffer(game.world, a)?.does).not.toBe('throw');
  });

  it('offers what you carry as well', () => {
    const { game, a, k } = meet(5);
    const part = game.parts[0];
    a.food = 0;
    Object.assign(part, { holder: a.id, stuck: 0 });
    a.carry = part.id;
    expect(handOffer(game.world, a)).toMatchObject({ key: 'hit', does: 'throw', uses: part.kind, on: { id: k.id } });
    run(game, TICK, (id) => (id === a.id ? { yaw: 0, act: true } : {}));
    expect(part.holder).toBe(ON_GROUND);
    let floored = false;
    for (let t = 0; t < 1.5; t += TICK) {
      run(game, TICK, (id) => (id === a.id ? { yaw: 0 } : {}));
      floored ||= k.limp > 0;
    }
    expect(floored).toBe(true);
  });
});

it.each([false, true])('one throw per press, even through a host change (bot %s)', (bot) => {
  const { game, a } = meet(20);
  for (const i of game.world.items.filter((i) => isFood(i) && !i.fake).slice(0, 3)) {
    game.physics.takeItem(i.id);
    i.holder = GONE;
  }
  Object.assign(a, { food: 3, bot });
  const held = (id: number) => ({ feed: id === a.id });
  run(game, 0.1, held);
  expect(a.food).toBe(2);
  const next = loadGame(saveGame(game));
  const p = next.world.players[a.id];
  run(next, TICK);
  run(next, 0.8, held);
  expect(p.food).toBe(2);
  run(next, TICK);
  run(next, 0.8, held);
  expect(p.food).toBe(1);
});

it('resending a guest press and catching up a stalled line drives the throw only once', () => {
  sameLuck();
  vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout', 'Date'] });
  try {
    const net = new Lines();
    const host = new Browser(net, 'ABCDE', true, 'Host'), guest = new Browser(net, 'ABCDE', false, 'Guest');
    const all = [host, guest];
    online(all, 1);
    host.lobby.start(4);
    online(all, 1);
    const { game } = host.host;
    Object.assign(game.world, { phase: 'play', killerWait: 0 });
    game.world.players.forEach((p, i) => Object.assign(p, { role: i === 3 ? 'killer' : 'survivor', stun: i === 3 ? 100 : 0 }));
    const p = game.world.players[guest.guest.me];
    for (const i of game.world.items.filter((i) => isFood(i) && !i.fake).slice(0, 3)) {
      game.physics.takeItem(i.id);
      i.holder = GONE;
    }
    p.food = 3;
    const drive = vi.spyOn(game, 'drive');
    net.weather = { delay: 75, jitter: 60, loss: 0.05 };
    net.stall.set('Guest', performance.now() + 260);
    const press = guest.ticks + 3;
    guest.press = (tick) => ({ feed: tick === press });
    online(all, 2);
    expect(drive.mock.calls.filter(([who, input]) => who === p && input.feed)).toHaveLength(1);
    expect(p.food).toBe(2);
  } finally {
    vi.useRealTimers();
  }
});
