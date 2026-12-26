/** What a ghost is shown of its way back. */
import { beforeAll, expect, it } from 'vitest';
import { physicsReady } from '../src/sim/physics';
import { madeUpPage } from './page';
import { meadow, moveTo, started, tap } from './play';

const box = madeUpPage();
const { Hud } = await import('../src/hud');
const { icon } = await import('../src/hud-icons');
beforeAll(() => physicsReady);

/** 0 is the killer in a meadow, 1 a ghost beside him, 2 a friend 6 m from him, the rest far off. */
function field(players: number) {
  const game = started(players);
  const at = meadow();
  const [killer, ghost, friend, ...others] = game.world.players;
  moveTo(killer, at.x, at.z);
  moveTo(ghost, at.x + 2, at.z);
  moveTo(friend, at.x + 6, at.z);
  others.forEach((p, i) => moveTo(p, at.x + 40, at.z + i * 2));
  Object.assign(ghost, { status: 'ghost', hp: 0, trick: 0 });
  return { game, killer, ghost };
}

it.each([[5, 3], [8, 3]])('a ghost among %i always sees how many frights bring it back: %i', (players, need) => {
  const { game, killer, ghost } = field(players);
  const hud = new Hud();
  hud.begin(ghost, 'fisherman', true);
  let time = 1;
  const hearts = () => {
    // Long after anything changed, too.
    for (const end = time + 12; time < end; time += 0.1) hud.update(game.world, ghost.id, time, 0.1, false, true);
    const html = box('hearts').innerHTML;
    return [box('hearts').hidden, box('hearts').classList.contains('well'), html.split(icon('heart')).length - 1, html.split(icon('no heart')).length - 1];
  };
  expect(hearts()).toEqual([false, false, 0, need]);
  tap(game, 1, { feed: true });
  expect(hearts()).toEqual([false, false, 1, need - 1]);
  // Far from him and with nothing to do they stay.
  moveTo(ghost, killer.x + 60, killer.z);
  expect(hearts()).toEqual([false, false, 1, need - 1]);
  // Alive again they are its own three.
  Object.assign(ghost, { status: 'up', hp: 1 });
  expect(hearts()).toEqual([false, false, 1, 2]);
  game.physics.free();
});

it('the killer sees no hearts', () => {
  const { game, killer } = field(5);
  const hud = new Hud();
  hud.begin(killer, 'fisherman', true);
  hud.update(game.world, killer.id, 1, 0.1, false, true);
  expect(box('hearts').hidden).toBe(true);
  game.physics.free();
});

it('shows which scares earn a heart, including the first one', () => {
  const { game, killer, ghost } = field(4);
  const friend = game.world.players[2];
  const hud = new Hud();
  hud.begin(ghost, 'fisherman', true);
  let t = 0;
  const path = () => {
    hud.update(game.world, ghost.id, ++t, 0.1, false, true);
    return box('hearts').innerHTML;
  };
  expect(path()).toContain(icon('tick'));
  ghost.trick = 1;
  expect(path()).not.toContain(icon('tick'));
  ghost.trick = 0;
  moveTo(friend, killer.x + 15, killer.z);
  expect(path()).toContain(icon('missing'));
  tap(game, ghost.id, { feed: true });
  expect(ghost.hp).toBe(0);
  Object.assign(ghost, { status: 'up', hp: 1, shield: true, safe: 4 });
  expect(path()).toContain(icon('shield'));
  ghost.safe = 0;
  expect(path()).not.toContain(icon('shield'));
  game.physics.free();
});
