import { beforeAll, describe, expect, it } from 'vitest';
import { ELBOW_ROOM, roomy, viewFrom } from '../src/sim/arrive';
import { Game } from '../src/sim/game';
import { inRavine } from '../src/sim/island';
import { physicsReady } from '../src/sim/physics';
import { LONG, people, run } from './play';

beforeAll(() => physicsReady);

/** Bug 30: three of ten came back in the Waterfall gorge or with their nose to a rock, and saw only black. */
describe('where people are put down', () => {
  const maps = Array.from({ length: LONG ? 200 : 40 }, (_, i) => i + 1);

  it('nobody begins or comes back in the ravine or at a wall, and all of them look at open ground', () => {
    const faults: string[] = [];
    for (const map of maps) {
      const game = new Game(people(5), map, map);
      const { world } = game;
      const look = (when: string, far: number, share?: number) => {
        for (const p of world.players.slice(1)) {
          const view = viewFrom(p, p.aim);
          if (inRavine(p) || !roomy(p, share) || view < far) faults.push(`map ${map} ${when} ${p.id}: ${inRavine(p) ? 'ravine ' : ''}sees ${view.toFixed(1)} m`);
        }
      };
      // At the start they look at the first mark of a trail, which may stand before a bush or a slope.
      look('start', ELBOW_ROOM, 0.2);
      Object.assign(world, { phase: 'play', killerWait: 0 });
      for (const p of world.players.slice(1)) Object.assign(p, { status: 'ghost', hp: 0 });
      // One has to be alive, or the match is over.
      Object.assign(world.players[1], { status: 'up', hp: 3 });
      world.hunger = 100;
      run(game, 0.02);
      expect(world.bloodMoon).toBe(true);
      world.players.splice(1, 1);
      look('back', 9);
    }
    expect(faults).toEqual([]);
  });
});
