/** The puzzles in buildings that are not theirs: every piece somewhere else and turned, and they work as before. */
import { beforeAll, expect, it } from 'vitest';
import { Game, TICK, type Player } from '../src/sim/game';
import { LOCKS, dist, withLock } from '../src/sim/island';
import { physicsReady } from '../src/sim/physics';
import { Site } from '../src/sim/site';
import { BOARD, BOARDS, CAGE, COVERS, DRUMS, GATE, PROJECTOR, fitLock, fromHouse, inCage, inHouse, plateX, type Frame, type LockKind } from '../src/sim/vaulthouse';
import { SIGNS, barred, coverAt, drumAt, firstVaults, gateAt, plateAt, projectorAt, shelfOf, shut, touchFor } from '../src/sim/vaults';

beforeAll(() => physicsReady);
/** A hall of 13 x 11 m: cage back left, drums or map on the right wall, projector far off, covers all over. */
const HALL = {
  w: 13, d: 11, cage: { x: -4, z: -2.9, turn: Math.PI / 2 }, works: { x: 5.2, z: 0, turn: -Math.PI / 2 }, lamp: { x: 2, z: 3, turn: Math.PI },
  covers: [{ x: 0, z: -5.2, turn: 0 }, { x: -6.2, z: 3, turn: Math.PI / 2 }, { x: 0.5, z: 1, turn: 1 }],
};

it.each(['wheels', 'slides'] as LockKind[])('%s work wherever their pieces are put', (kind) => {
  const game = new Game(Array.from({ length: 5 }, (_, i) => ({ name: `P${i}`, bot: false, look: i, wants: i === 1 ? 'killer' as const : 'survivor' as const })), 7, withLock(7, kind));
  const { world } = game;
  const old = LOCKS[0];
  LOCKS.length = 0;
  const l = fitLock(new Site('Hall', old.x, old.z, 0.7, old.y - 0.15), kind, HALL);
  world.vaults = firstVaults(world.items, withLock(7, kind));
  const [v] = world.vaults;
  Object.assign(world.items[v.item], shelfOf(l));
  Object.assign(world, { phase: 'play', killerWait: 9999, time: 25 });
  // Where it was asked for: the middle of the gate, and what is behind it.
  expect(dist(gateAt(l), fromHouse(l, HALL.cage.x, HALL.cage.z))).toBeLessThan(1e-6);
  expect(inCage(l, world.items[v.item])).toBe(true);
  expect(inHouse(l, world.items[v.item])).toBe(true);
  const me = world.players[0];
  // Without the walls and trees of the island: only the rules count here.
  const at = (p: Player, f: Frame, x: number, z: number, look: { x: number; z: number }) => {
    Object.assign(p, fromHouse(f, x, z), { y: l.y });
    p.aim = p.yaw = Math.atan2(look.x - p.x, look.z - p.z);
  };
  const tap = () => { world.time += 1; return game.vaults.tap(me); };
  const out = { ...fromHouse(l.cage, GATE.x, GATE.z + 1) };
  expect(barred(world, out, world.items[v.item])).toBe(true);
  if (kind === 'wheels') {
    COVERS.forEach((c, k) => {
      at(me, l.covers[k], c.x + Math.sin(c.out) * 1.2, c.z + Math.cos(c.out) * 1.2, coverAt(l, k));
      expect(touchFor(world, me)).toEqual({ do: 'pull', vault: 0, cover: k });
      expect(tap()).toBe(true);
      expect(v.off[k]).toBeGreaterThan(0);
    });
    DRUMS.forEach((d, k) => {
      at(me, l.works, d.x, d.z + 1, drumAt(l, k));
      for (let i = 0; i < SIGNS && v.drums[k] !== v.answer[k]; i++) tap();
    });
  } else {
    at(me, l.lamp, PROJECTOR.x + 1.3, PROJECTOR.z, projectorAt(l));
    expect(touchFor(world, me)?.do).toBe('wind');
    game.vaults.hold(me, 0.34, TICK);
    expect(v.lit).toBeGreaterThan(world.time);
    for (const k of [...v.answer]) {
      at(me, l.works, plateX(k), BOARD.z + 1, plateAt(l, k));
      expect(touchFor(world, me)).toEqual({ do: 'push', vault: 0, place: k });
      tap();
    }
  }
  expect(shut(v)).toBe(false);
  expect(barred(world, out, world.items[v.item])).toBe(false);
  // The way out for whoever is shut in goes with the cage.
  const boards = fromHouse(l.cage, BOARDS.x, BOARDS.z);
  expect(dist(boards, fromHouse(l.cage, CAGE.right, (CAGE.front + CAGE.back) / 2))).toBeLessThan(0.01);
});
