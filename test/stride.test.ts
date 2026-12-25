/** A killer who is a guest: his blow carries him on and then slows him, and his own screen must not find that out a round trip late. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { GuestSession, HostSession } from '../src/net/session';
import { TICK, idleInput } from '../src/sim/game';
import { physicsReady } from '../src/sim/physics';
import { meadow, moveTo, people, sameLuck } from './play';

beforeEach(async () => {
  await physicsReady;
  sameLuck();
  vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout', 'Date'] });
});
afterEach(() => void (vi.useRealTimers(), vi.restoreAllMocks()));

/** The second one plays the killer from another browser, `delay` ms away. */
function away(delay: number) {
  const seats = people(3).map((s, i) => ({ ...s, wants: i === 1 ? 'killer' as const : 'survivor' as const }));
  let guest: GuestSession | undefined;
  const later = (go: () => void) => void setTimeout(go, delay);
  const host: HostSession = new HostSession(seats, new Map([['g', 1]]), 0, 7, (_peer, m) => later(() => {
    if (guest) guest.receive(m);
    else guest = GuestSession.begin(m, host.match, structuredClone(host.about), 1, (keys) => later(() => host.receive('g', keys)));
  }), 3);
  Object.assign(host.game.world, { phase: 'play', killerWait: 0 });
  host.game.world.players.forEach((p) => (p.here = true));
  const run = (ticks: number, act: (t: number) => boolean, each: () => void = () => undefined) => {
    for (let t = 0; t < ticks; t++) {
      host.tick(idleInput());
      const way = t * 0.026;
      guest?.tick({ ...idleInput(way), mx: Math.sin(way), mz: Math.cos(way), sprint: true, here: true, act: act(t) });
      vi.advanceTimersByTime(TICK * 1000);
      guest?.frame(1);
      each();
    }
  };
  run(60, () => false);
  const [, k, q] = host.game.world.players;
  const at = meadow();
  moveTo(k, at.x, at.z);
  run(60, () => false);
  return { host, guest: guest!, k, q, run };
}

it.each([80, 200])('is not pulled back by his own misses, %i ms away', (delay) => {
  const { host, guest, k, run } = away(delay);
  const { swings } = k;
  guest.stats.fixes.length = 0;
  let slowed = 0;
  run(600, (t) => t % 150 === 60, () => { if (k.load === 0.55) slowed++; });
  expect(k.swings - swings).toBe(4);
  expect(slowed).toBeGreaterThan(100);
  expect(Math.max(...guest.stats.fixes)).toBeLessThan(0.15);
  host.end();
});

it('nor by a blow that lands, which slows him for longer', () => {
  const { host, guest, k, q, run } = away(80);
  // Nobody falls: only his own feet are looked at.
  (host.game as unknown as { hurt: () => void }).hurt = () => undefined;
  // Judged by where they are now: they were set down there this moment.
  host.game.seenBy = undefined;
  guest.stats.fixes.length = 0;
  let slowed = 0;
  run(300, (t) => t % 150 === 60, () => {
    if (k.windup > 0) Object.assign(q, { x: k.x + Math.sin(k.aim) * 1.8, y: k.y, z: k.z + Math.cos(k.aim) * 1.8 });
    if (k.load === 0.55) slowed++;
  });
  // Two hits of 1.1 s, not two misses of 0.6 s.
  expect(slowed).toBeGreaterThan(120);
  expect(Math.max(...guest.stats.fixes)).toBeLessThan(0.15);
  host.end();
});
