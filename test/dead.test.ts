import { beforeAll, describe, expect, it } from 'vitest';
import { TICK, type Game, type Player } from '../src/sim/game';
import { landHeight } from '../src/sim/island';
import { ownOffer } from '../src/sim/offer';
import { physicsReady } from '../src/sim/physics';
import { meadow, moveTo, run, started, tap } from './play';

beforeAll(() => physicsReady);

/** 0 is the killer in the middle of a meadow, 1 a ghost, 2 a friend 6 m from him, 3 far off. */
function field(powder = false) {
  const game = started(4);
  if (powder) game.powder.lay();
  const at = meadow();
  const [killer, ghost, friend, other] = game.world.players;
  moveTo(killer, at.x, at.z);
  moveTo(friend, at.x + 6, at.z);
  moveTo(other, at.x + 40, at.z);
  Object.assign(ghost, { status: 'ghost', hp: 0, trick: 0 });
  return { game, at, killer, ghost, friend };
}
/** Puts a thing of this kind down there and tells which it is. */
function bring(game: Game, kind: string, x: number, z: number): number {
  const n = game.world.props.findIndex((o) => o.kind === kind);
  const spots = game.world.props.map((o) => ({ ...o }));
  const bodies = game.physics.where();
  const y = landHeight(x, z) + 0.5;
  Object.assign(spots[n], { x, y, z });
  bodies[n] = [1, x, y, z, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0];
  game.physics.put(spots, game.world.items, bodies);
  Object.assign(game.world.props[n], { x, y, z });
  return n;
}
/** The ghost stands `far` from him with a thing beside it, and looks at him. */
function aims(game: Game, ghost: Player, at: Player, far: number, kind: string): number {
  moveTo(ghost, at.x - far, at.z);
  ghost.yaw = ghost.aim = Math.PI / 2 + Math.asin(1.2 / far);
  return bring(game, kind, ghost.x + 1.5, ghost.z);
}

describe('what the dead may not do', () => {
  it('a shout does not give away a killer with a borrowed face', () => {
    for (const guise of [-1, 3]) {
      const { game, killer, ghost } = field();
      moveTo(ghost, killer.x + 2, killer.z);
      Object.assign(killer, { guise, trick: 20 });
      expect(ownOffer(game.world, ghost)?.does === 'ghost', `sign, face ${guise}`).toBe(guise < 0);
      tap(game, 1, { act: true });
      expect([killer.stun > 0.3, ghost.hp], `face ${guise}`).toEqual(guise < 0 ? [true, 1] : [false, 0]);
      game.physics.free();
    }
  });

  it('nothing is earned on a killer whom the ground has', () => {
    for (const how of ['shout', 'throw']) {
      const { game, killer, ghost } = field();
      if (how === 'throw') aims(game, ghost, killer, 9, 'crate');
      else moveTo(ghost, killer.x + 2, killer.z);
      killer.under = 0.3;
      tap(game, 1, { feed: true });
      for (let i = 0; i < 100; i++) {
        killer.under = 0.3;
        run(game, TICK);
      }
      expect([how, ghost.hp]).toEqual([how, 0]);
      game.physics.free();
    }
  });

  it('powder is not thrown, and no friend loses a heart by it', () => {
    const { game, killer, ghost, friend } = field(true);
    moveTo(killer, killer.x, killer.z + 45);
    const keg = aims(game, ghost, friend, 13, 'powderkeg');
    expect(ownOffer(game.world, ghost)).toBeUndefined();
    tap(game, 1, { feed: true });
    run(game, 5);
    const k = game.world.kegs!.find((o) => o.prop === keg)!;
    expect([k.lit, k.gone, friend.hp]).toEqual([0, 0, 3]);
    game.physics.free();
  });

  it('what a ghost threw fells and unmasks nobody when the ghost comes back meanwhile', () => {
    const { game, killer, ghost, friend } = field();
    moveTo(killer, killer.x, killer.z + 45);
    friend.role = 'traitor';
    (game as unknown as { weight: { ripe(p: Player): boolean } }).weight.ripe = () => true;
    aims(game, ghost, friend, 9, 'ball');
    tap(game, 1, { feed: true });
    run(game, 0.55);
    game.world.hunger = 100;
    let limp = 0;
    for (let i = 0; i < 84; i++) {
      run(game, TICK);
      limp = Math.max(limp, friend.limp);
    }
    expect([ghost.status, limp, friend.caught]).toEqual(['up', 0, false]);
    game.physics.free();
  });
});
