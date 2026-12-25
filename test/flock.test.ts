/** Birds go up where the killer runs, never where he walks, and the coast is the quiet way round him. */
import { describe, expect, it } from 'vitest';
import { APART, FED_UP, Flocks } from '../src/sim/flock';
import { HIMSELF, SUNK, UNSEEN } from '../src/sim/gimmick';
import { Game, TICK, type GameEvent, type Player } from '../src/sim/game';
import { DOCK, dist, landHeight } from '../src/sim/island';
import { carries } from '../src/sim/noise';
import { heard, meadow, moveTo, started } from './play';

const far = (game: Game) => game.world.players.slice(1).forEach((p, i) => moveTo(p, DOCK.x + i, DOCK.z));
/** He goes at this pace for so long, as if the ground had no end. Counts the flocks. */
function goes(flocks: Flocks, game: Game, speed: number, seconds: number, more: Partial<Player> = {}): number {
  const k = game.killer!;
  let n = 0;
  for (let t = 0; t < seconds; t += TICK) {
    Object.assign(k, { speed, vx: 0, vz: speed, grounded: true, limp: 0 }, more);
    game.world.time += TICK;
    if (flocks.step(game.world, k, TICK)) n++;
  }
  return n;
}

describe('the flock', () => {
  it('goes up when he runs, and not again at once', () => {
    const game = started(3);
    moveTo(game.killer!, 0, 0);
    game.world.players.slice(1).forEach((p) => moveTo(p, 60, 60));
    const flocks = new Flocks();
    expect(goes(flocks, game, 6.6, FED_UP - 0.2)).toBe(0);
    expect(goes(flocks, game, 6.6, 0.5)).toBe(1);
    expect(goes(flocks, game, 6.6, APART - 2)).toBe(0);
    expect(goes(flocks, game, 6.6, 3)).toBe(1);
  });
  it('stays in the trees when he walks, also at his angriest', () => {
    const game = started(3);
    moveTo(game.killer!, 0, 0);
    game.world.players.slice(1).forEach((p) => moveTo(p, 60, 60));
    expect(goes(new Flocks(), game, 4.7 * 1.15 * 1.05, 60)).toBe(0);
  });
  it('is silent in a chase, before he wakes, once the boat leaves and in the first night', () => {
    const game = started(3);
    const { world } = game;
    const [k, a, b] = world.players;
    moveTo(k, 0, 0); moveTo(a, 60, 60); moveTo(b, 12, 0);
    expect(goes(new Flocks(), game, 6.6, 8)).toBe(0);
    moveTo(b, 60, 60);
    for (const wrong of [{ killerWait: 5 }, { sailing: 20 }]) {
      const was = { killerWait: world.killerWait, sailing: world.sailing };
      Object.assign(world, wrong);
      expect(goes(new Flocks(), game, 6.6, 8)).toBe(0);
      Object.assign(world, was);
    }
    expect(goes(new Flocks(), game, 6.6, 8)).toBe(1);
  });
  it('does not prove who he is while he wears a face or cannot be seen', () => {
    const game = started(3);
    moveTo(game.killer!, 0, 0);
    game.world.players.slice(1).forEach((p) => moveTo(p, 60, 60));
    const flocks = new Flocks();
    for (const guise of [2, SUNK, UNSEEN]) expect(goes(flocks, game, 6.6, 8, { guise })).toBe(0);
    // Nor the moment he takes it off.
    expect(goes(flocks, game, 6.6, 1, { guise: HIMSELF })).toBe(0);
    expect(goes(flocks, game, 6.6, 3, { guise: HIMSELF })).toBe(1);
  });
  it('reaches everybody from the real rules, tells a place near him and no name', () => {
    const game = started(3);
    far(game);
    const at = meadow();
    moveTo(game.killer!, at.x, at.z);
    let up: GameEvent | undefined;
    for (let t = 0; t < 6 && !up; t += TICK) {
      game.step();
      // Held to his pace: this is about the rule, not the ground.
      moveTo(game.killer!, at.x, at.z);
      Object.assign(game.killer!, { speed: 6.6, vx: 6.6 });
      up = game.events.find((e) => e.type === 'sound' && e.name === 'flock');
    }
    expect(up).toBeDefined();
    expect(Object.keys(up!).sort()).toEqual(['name', 'type', 'x', 'z']);
    expect(dist(up as { x: number; z: number }, game.killer!)).toBeLessThan(10);
    expect(heard(game, 'flock')).toBe(1);
  });
});

describe('the way round', () => {
  it('sand swallows steps, a floor over it does not', () => {
    const game = started(3);
    const [, q] = game.world.players;
    const on = (x: number, z: number, up = 0) => { moveTo(q, x, z); q.y = landHeight(x, z) + up; Object.assign(q, { speed: 7, grounded: true, status: 'up', hiding: -1, pose: 0 }); return carries(game.world, q); };
    const grass = meadow();
    let sand = { x: 0, z: 0 };
    for (let a = 0; a < 6.28 && !sand.x; a += 0.05) for (let r = 60; r < 200; r += 0.5) { const s = { x: Math.sin(a) * r, z: Math.cos(a) * r }; const h = landHeight(s.x, s.z); if (h > 0.4 && h < 1.1) { sand = s; break; } }
    const usual = landHeight(grass.x, grass.z) > 1.35 ? on(grass.x, grass.z) : 44;
    expect(on(sand.x, sand.z)).toBeLessThan(usual * 0.7);
    expect(on(sand.x, sand.z, 1)).toBeCloseTo(usual, 5);
  });
});
