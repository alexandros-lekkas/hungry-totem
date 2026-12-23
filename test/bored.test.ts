import { describe, expect, it } from 'vitest';
import { packFrame, packInfo, unpackFrame } from '../src/net/wire';
import { ARMED, MOVED, STANDS, sunk } from '../src/sim/bored';
import { dist } from '../src/sim/island';
import { unarmed } from '../src/sim/prowl';
import { loadGame, saveGame } from '../src/sim/save';
import { run, started } from './play';

/** The ground that takes the killer (sim/bored.ts). When it does is tested with the rules for it. */
function hunt() {
  const game = started(3);
  const { world } = game;
  world.killerWait = 0;
  const k = world.players.find((p) => p.role === 'killer')!;
  const a = world.players.find((p) => p !== k)!;
  return { game, world, k, a };
}

describe('the bored totem', () => {
  it('takes him down, moves him while nobody sees him, and gives the others a start', () => {
    const { game, k, a } = hunt();
    const from = { x: k.x, z: k.z };
    const to = { x: a.x, y: a.y, z: a.z, yaw: 1 };
    game.ground.pull(k, to);
    run(game, MOVED - 0.1, (id) => (id === k.id ? { mz: 1, act: true } : {}));
    expect(dist(k, from)).toBeLessThan(0.6);
    run(game, 0.2);
    expect(dist(k, to)).toBeLessThan(0.6);
    expect(sunk(MOVED)).toBeGreaterThan(0.98);
    run(game, STANDS - MOVED);
    expect(sunk(k.under)).toBe(0);
    const swings = k.swings;
    run(game, 1, (id) => (id === k.id ? { act: true } : {}));
    expect(k.swings).toBe(swings);
    expect(unarmed(game.world, k)).toBe(true);
    run(game, ARMED - STANDS - 0.9);
    expect(k.under).toBe(0);
    expect(unarmed(game.world, k)).toBe(false);
  });

  it('lets nothing else have him meanwhile, and a new host goes on where the old one stopped', () => {
    for (const at of [0.5, MOVED + 0.3, 2.4]) {
      const { game, k, a } = hunt();
      const to = { x: a.x, y: a.y, z: a.z };
      game.ground.pull(k, { ...to, yaw: 1 });
      run(game, at);
      // A tackle, a crate on the head, a ball from a musket: they all end here.
      game.topple(k, 2, 6, 4, 6);
      expect(k.limp).toBe(0);
      const heir = loadGame(JSON.parse(JSON.stringify(saveGame(game))), () => 0.5);
      for (const g of [game, heir]) {
        run(g, STANDS - at + 0.1);
        expect(dist(g.killer!, to)).toBeLessThan(1);
        g.topple(g.killer!, 1, 0, 3, 0);
        expect(g.killer!.limp).toBeGreaterThan(0);
      }
    }
  });

  it('grumbles at him alone, and everybody sees the ground', () => {
    const { world, k, a } = hunt();
    Object.assign(k, { bored: 0.7, under: 1.5 });
    const as = (id: number) => unpackFrame(packFrame(world, id), packInfo(world)).players[k.id];
    expect(as(k.id)).toMatchObject({ bored: 0.7, under: 1.5 });
    expect(as(a.id).bored).toBe(0);
    expect(as(a.id).under).toBe(1.5);
  });
});
