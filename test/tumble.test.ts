import { describe, expect, it } from 'vitest';
import { packFrame, packInfo, unpackFrame } from '../src/net/wire';
import { TICK, type Game } from '../src/sim/game';
import { meadow, moveTo, run, started } from './play';

const apart = (a: number[], b: number[]) => 2 * Math.acos(Math.min(1, Math.abs(a.reduce((s, v, i) => s + v * b[i], 0))));
const luck = (game: Game) => (game as unknown as { rng: () => number }).rng();
/** Which way each throw twisted. */
function watch(game: Game): number[] {
  const seen: number[] = [];
  const { tumble } = game.physics;
  game.physics.tumble = (id, x, y, z, spin, round) => { seen.push(round ?? spin); tumble.call(game.physics, id, x, y, z, spin, round); };
  return seen;
}
/** One hard blow on open ground: which way up they were on the way, for the host and a guest, and where they ended. */
function blow(game: Game) {
  const p = game.world.players[1];
  const at = meadow();
  moveTo(game.world.players[0], at.x - 6, at.z - 6);
  moveTo(game.world.players[2], at.x + 6, at.z - 6);
  moveTo(p, at.x, at.z);
  p.yaw = p.aim = 0;
  game.topple(p, 0.95, 9.5, 5.2, 0);
  const path: number[][] = [];
  let off = 0;
  let t = 0;
  for (; t < 5 && p.limp > 0; t += TICK) {
    run(game, TICK);
    path.push([...p.q]);
    if (p.limp > 0) off = Math.max(off, apart(p.q, unpackFrame(packFrame(game.world, 2), packInfo(game.world)).players[1].q));
  }
  return { path, off, t, far: Math.hypot(p.x - at.x, p.z - at.z) };
}

describe('thrown by a hard blow', () => {
  it('flies one of three ways, lands as far, and a guest sees the same', () => {
    const game = started(3, 4);
    const seen = watch(game);
    const ways = new Map<number, ReturnType<typeof blow>>();
    for (let i = 0; i < 12 && ways.size < 3; i++) { const b = blow(game); if (!ways.has(seen.at(-1)!)) ways.set(seen.at(-1)!, b); run(game, 1.5); }
    expect([...ways.keys()].sort((a, b) => a - b)).toEqual([-7, 1.1, 7]);
    const [left, over, right] = [-7, 1.1, 7].map((w) => ways.get(w)!);
    for (const [a, b] of [[left, over], [over, right], [left, right]]) expect(apart(a.path[17], b.path[17])).toBeGreaterThan(0.6);
    for (const w of [left, over, right]) {
      // Thousandths on the wire: as this is measured that makes 0.07, in a plain fall too.
      expect(w.off).toBeLessThan(0.1);
      expect(Math.abs(w.far - over.far)).toBeLessThan(1.5);
      expect(Math.abs(w.t - over.t)).toBeLessThan(0.3);
    }
  });
  it('flies the same way when the match is played again, and shifts no other draw', () => {
    const [a, b, calm] = [started(3, 4), started(3, 4), started(3, 4)];
    const [first, second] = [watch(a), watch(b)];
    for (const game of [a, b]) for (let i = 0; i < 8; i++) game.topple(game.world.players[1], 0.1, 9.5, 5.2, 0);
    expect(first).toEqual(second);
    expect(luck(a)).toBe(luck(calm));
  });
  it('starts the way they faced, not the way they lay the last time', () => {
    const game = started(3, 4);
    const p = game.world.players[1];
    for (const yaw of [0, 2, -2.5]) {
      const at = meadow();
      moveTo(p, at.x, at.z);
      p.yaw = p.aim = yaw;
      game.topple(p, 0.5, 5, 3.5, 0);
      expect(apart(p.q, [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)])).toBeLessThan(0.01);
      run(game, 3);
    }
  });
  it('a shove or a tackle stays a plain fall', () => {
    const game = started(3, 4);
    const seen = watch(game);
    for (let i = 0; i < 8; i++) game.topple(game.world.players[1], 0.1, 5, 3.5, 0);
    expect(new Set(seen)).toEqual(new Set([1.1]));
  });
});
