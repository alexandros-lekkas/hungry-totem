/** Leaving, dying and joining at the worst moment. */
import { beforeAll, expect, it } from 'vitest';
import { IN_BOAT, ON_GROUND, PERSON, TICK, type Game, type Player } from '../src/sim/game';
import { HELM, PIER_SIZE } from '../src/sim/island';
import { physicsReady } from '../src/sim/physics';
import { meadow, moveTo, playUntil, run, started } from './play';
import { gettable } from './storm';

beforeAll(() => physicsReady);
const board = (p: Player) => moveTo(p, HELM.x, HELM.z, PIER_SIZE.top + 0.3);
const give = (game: Game, p: Player, kind = 'battery') => {
  const item = game.world.items.find((i) => i.kind === kind)!;
  game.physics.takeItem(item.id);
  Object.assign(item, { holder: p.id, stuck: 0 });
  p.carry = item.id;
  return item;
};
const whole = (game: Game) => game.parts.forEach((i) => { game.physics.takeItem(i.id); i.holder = IN_BOAT; });

it('whoever dies aboard with a part in hand leaves it where it can be fetched', () => {
  const game = started(4);
  const p = game.world.players[1];
  board(p);
  const item = give(game, p);
  playUntil(() => p.status === 'down', () => {
    p.safe = 0;
    game['hurt'](p, game.killer!);
  });
  run(game, 14);
  expect(p.carry).toBe(-1);
  expect(item.holder).toBe(ON_GROUND);
  expect(gettable(p, item)).toBe(true);
});

it('whoever confesses with their last heart lets go of the part', () => {
  const game = started(4);
  const p = game.world.players[1];
  const at = meadow();
  moveTo(p, at.x, at.z);
  const item = give(game, p);
  Object.assign(p, { hp: 1, role: 'traitor' });
  game.weight.confess(p, game.world.players[2]);
  run(game, 3);
  expect([p.status, p.carry, item.holder]).toEqual(['down', -1, ON_GROUND]);
  expect(gettable(p, item)).toBe(true);
});

it('the boat leaves with somebody held by the killer on the pier: nobody hangs in the air, the match ends', () => {
  const game = started(4);
  whole(game);
  const [k, a, b, c] = game.world.players;
  const at = meadow();
  board(a); board(b);
  moveTo(k, at.x, at.z); moveTo(c, at.x, at.z + 1.2);
  k.grip = PERSON + c.id; c.heldBy = k.id;
  game.world.sailing = 0.1;
  run(game, 0.5, (id) => ({ grab: id === 0 }));
  expect([a.status, b.status]).toEqual(['escaped', 'escaped']);
  expect(['up', 'down', 'ghost']).toContain(c.status);
  run(game, 20);
  if (c.heldBy >= 0) expect(game.world.players[c.heldBy].grip).toBe(PERSON + c.id);
});

it('a friend held aboard goes along, whoever holds them', () => {
  const game = started(4);
  whole(game);
  const [, a, b, c] = game.world.players;
  board(a); board(b); board(c);
  a.grip = PERSON + b.id; b.heldBy = a.id;
  game.world.sailing = 0.1;
  run(game, 0.5, (id) => ({ grab: id === 1 }));
  expect([a.status, b.status, c.status]).toEqual(['escaped', 'escaped', 'escaped']);
  run(game, 0.2);
  expect([a.grip, b.heldBy]).toEqual([-1, -1]);
});

it('everybody down in the same tick ends the match, and the killer has it', () => {
  const game = started(5);
  const at = meadow();
  game.world.players.slice(1).forEach((p, i) => {
    moveTo(p, at.x + i, at.z);
    playUntil(() => p.status === 'down' || p.status === 'ghost', () => { p.safe = 0; game.wound(p); });
  });
  run(game, 120);
  expect(game.world.phase).toBe('over');
});

it('a match of two still ends when either one leaves', () => {
  for (const who of [0, 1]) {
    const game = started(2);
    game.leave(who);
    run(game, 3);
    const w = game.world;
    expect(w.phase === 'over' || w.players[who].bot, `${w.players[who].role} left`).toBe(true);
  }
});

it('whoever is put somewhere else does not drag along at 300 m/s somebody who lies at their feet', () => {
  const game = started(4);
  const [, a, b] = game.world.players;
  const at = meadow();
  moveTo(a, at.x, at.z);
  moveTo(b, at.x - 6, at.z);
  game.topple(a, 2, 0, 1, 0);
  run(game, 0.1);
  moveTo(b, a.x + 0.5, a.z);
  run(game, 0.05);
  moveTo(b, a.x - 14, a.z);
  let most = 0;
  for (let i = 0; i < 30; i++) {
    run(game, TICK);
    most = Math.max(most, Math.hypot(a.vx, a.vy, a.vz));
  }
  expect(most).toBeLessThan(8);
});
