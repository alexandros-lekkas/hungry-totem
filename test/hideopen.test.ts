/** A hiding place opens as an invitation when no heart has beaten for a while: on the screen of whoever is inside, and nowhere else. */
import { beforeAll, expect, it } from 'vitest';
import { Bots } from '../src/sim/bots';
import type { Game } from '../src/sim/game';
import { HIMSELF, SUNK, UNSEEN, asSeen } from '../src/sim/gimmick';
import { HIDING_SPOTS } from '../src/sim/island';
import { physicsReady } from '../src/sim/physics';
import { Quiet, SILENT } from '../src/quiet';
import { started } from './play';
beforeAll(() => physicsReady);

/** Player 1 sits in a hiding place and the killer is `far` away, in whatever guise. */
function scene(kinds = ['barrel', 'bush', 'locker', 'tent']) {
  const { world } = started(5), spot = HIDING_SPOTS.findIndex((h) => kinds.includes(h.kind)), at = HIDING_SPOTS[spot];
  const killer = world.players.find((p) => p.role === 'killer')!, me = world.players.findIndex((p) => p !== killer), mine = world.players[me];
  Object.assign(mine, { x: at.x, z: at.z, y: at.y, hiding: spot, status: 'up' });
  world.killerWait = 0;
  const quiet = new Quiet();
  const wait = (seconds: number, far: number, guise = HIMSELF, eyes = me, q = quiet) => {
    Object.assign(killer, { x: at.x + far, z: at.z, guise });
    for (let k = 0; k < seconds * 20; k++) { world.time += 0.05; q.update(asSeen(world, eyes).signs, eyes); }
    return q.open;
  };
  wait(0.1, 5);
  return { world, killer, me, mine, wait };
}

it('opens after fifteen silent seconds, stays open, and a heart shuts it at once', () => {
  const { mine, wait } = scene();
  expect(wait(SILENT - 1, 100)).toBe(0);
  expect(wait(4, 100)).toBe(1);
  expect(wait(180, 100)).toBe(1);
  expect(mine.hiding).toBeGreaterThanOrEqual(0);
  expect(wait(0.05, 15)).toBe(0);
  expect(wait(SILENT - 1, 100)).toBe(0);
  expect(wait(4, 100)).toBe(1);
});

it('opens beside a killer in disguise as if nobody were there', () => {
  for (const guise of [2, SUNK, UNSEEN]) expect(scene().wait(SILENT + 3, 3, guise), `${guise}`).toBe(1);
  expect(scene().wait(SILENT + 3, 3)).toBe(0);
});

it('is for nobody else, not for trees, and not before he is awake', () => {
  const s = scene(), other = s.world.players.findIndex((p, i) => i !== s.me && p !== s.killer);
  for (const eyes of [other, s.world.players.indexOf(s.killer)]) expect(s.wait(SILENT + 3, 100, HIMSELF, eyes, new Quiet())).toBe(0);
  s.world.killerWait = 5;
  expect(s.wait(SILENT + 3, 100)).toBe(0);
  if (HIDING_SPOTS.some((h) => h.kind === 'perch')) expect(scene(['perch']).wait(SILENT + 3, 100)).toBe(0);
});

it('changes nothing in the match', () => {
  const play = (looks: boolean) => {
    const g: Game = started(5), bots = new Bots(g, 3), quiet = g.world.players.map(() => new Quiet());
    for (let k = 0; k < 60 * 100 && g.world.phase === 'play'; k++) {
      for (const p of g.world.players) g.drive(p, bots.think(p));
      g.step();
      if (looks) quiet.forEach((q, i) => q.update(asSeen(g.world, i).signs, i));
    }
    return JSON.stringify(g.world);
  };
  expect(play(true)).toBe(play(false));
});
