/** What the computer killer does when somebody hides: he knows what he saw and heard, and no more. */
import { beforeAll, expect, it } from 'vitest';
import { Bots } from '../src/sim/bots';
import { HIDING_SPOTS, clearLine, isBlocked, landHeight, type Vec2 } from '../src/sim/island';
import { findPath } from '../src/sim/path';
import { physicsReady } from '../src/sim/physics';
import { moveTo, started } from './play';

beforeAll(() => physicsReady);

type Mind = { mood: string; target: number; lose(): void; prey: Map<number, object>; checks: { spot: number; leaves?: boolean }[]; noise?: { bush?: boolean } };

/** He stands 9.5 m from a hiding place in a clear line, and somebody beside it. Nothing when there is no room for it. */
function scene(spot: number) {
  const game = started(5, 3);
  const [killer, me, ...others] = game.world.players;
  const h = HIDING_SPOTS[spot];
  const round = (a: number, r: number): Vec2 => ({ x: h.x + Math.sin(a) * r, z: h.z + Math.cos(a) * r });
  const a = Array.from({ length: 16 }, (_, i) => i * 0.4).find((t) => {
    const [at, him] = [round(t, 1.4), round(t, 9.5)];
    const y = landHeight(him.x, him.z);
    return !isBlocked(at.x, at.z) && !isBlocked(him.x, him.z) && Math.abs(y - h.y) < 1 && clearLine({ ...him, y }, at) && findPath(him, at).length > 0;
  });
  if (a === undefined) return undefined;
  others.forEach((q) => moveTo(q, 0, 0));
  moveTo(me, round(a, 1.4).x, round(a, 1.4).z);
  moveTo(killer, round(a, 9.5).x, round(a, 9.5).z);
  killer.aim = killer.yaw = a + Math.PI;
  killer.bot = true;
  /** A killer with other luck, in the same place. */
  const other = (luck: number, ease = 0) => {
    const bots = new Bots(game, luck);
    bots.ease = ease;
    bots.think(killer);
    return { bots, mind: bots.mind(0) as unknown as Mind };
  };
  return { game, killer, me, other };
}

/** They were seen here, nobody saw where they went. What he means to do, for forty throws of the dice. */
const plans = (s: NonNullable<ReturnType<typeof scene>>, spot: number, ease = 0, into = -1) => Array.from({ length: 40 }, (_, luck) => {
  const { mind } = s.other(luck + 1, ease);
  const { x, y, z } = HIDING_SPOTS[spot];
  mind.target = 1;
  mind.prey.set(1, { notice: 1, seen: s.game.world.time - 1.3, x, z, y, vx: 0, vz: 0, hp: 3, bored: 0, hits: 0, downs: 0, out: false, slips: 0, slipped: -99, mercy: 0, into });
  mind.lose();
  return mind.checks;
});

it('did he see them get in, he sometimes goes straight for it, and else strolls off first', () => {
  const s = scene(113)!;
  const all = plans(s, 113, 0, 113);
  const straight = all.filter((c) => c[0].spot === 113);
  expect(straight.length / all.length).toBeGreaterThan(0.1);
  expect(straight.length / all.length).toBeLessThan(0.55);
  for (const c of all.filter((c) => !straight.includes(c))) {
    const leaves = c.findIndex((x) => x.leaves);
    const there = c.findIndex((x) => x.spot === 113);
    expect(leaves).toBeGreaterThan(0);
    expect(there === -1 || there > leaves).toBe(true);
  }
});

it('did he not see it, he mostly tries the nearest place, but not always, and sometimes only pretends to leave', () => {
  const s = scene(113)!;
  const all = plans(s, 113);
  const share = (f: (c: (typeof all)[number]) => boolean) => all.filter(f).length / all.length;
  // First where they vanished.
  expect(share((c) => c[0].spot === -1)).toBe(1);
  const nearest = share((c) => c.some((s) => s.spot === 113));
  expect(nearest).toBeGreaterThan(0.6);
  expect(nearest).toBeLessThan(1);
  const leaves = share((c) => c.some((s) => s.leaves));
  expect(leaves).toBeGreaterThan(0.2);
  expect(leaves).toBeLessThan(0.9);
  // On a beginner's night he seldom looks.
  expect(plans(s, 113, 1).filter((c) => c.some((s) => s.spot === 113)).length / 40).toBeLessThan(0.45);
});

it('hears leaves and lids only close by', () => {
  const s = scene(113)!;
  const heard = (far: number) => Array.from({ length: 30 }, (_, luck) => {
    const { bots, mind } = s.other(luck + 1);
    mind.noise = undefined;
    bots.hear({ type: 'sound', name: 'hide', x: s.killer.x + far, z: s.killer.z });
    return mind.noise as { bush?: boolean } | undefined;
  }).filter((n) => n?.bush).length;
  expect(heard(5)).toBeGreaterThan(8);
  expect(heard(5)).toBeLessThan(28);
  expect(heard(9)).toBe(0);
});
