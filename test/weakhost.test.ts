/** A host whose page stops now and then. Friends must not jump on the others' screens, and a blow counts where it was aimed. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Pace } from '../src/pace';
import { TICK } from '../src/sim/game';
import { Browser, FakeNet, run } from './fakenet';
import { sameLuck } from './play';

beforeEach(() => void (sameLuck(), vi.useFakeTimers()));
afterEach(() => void vi.useRealTimers());

function room(weather: ConstructorParameters<typeof FakeNet>[0]) {
  const net = new FakeNet(weather, 3);
  const all = [new Browser(net, 'ABCDE', true, 'Host'), new Browser(net, 'ABCDE', false, 'G1'), new Browser(net, 'ABCDE', false, 'G2')];
  run(all, 3);
  all[0].lobby.start(3);
  run(all, 3);
  Object.assign(all[0].host.game.world, { phase: 'play', killerWait: 1e6 });
  // Round and round, out of each other's way.
  all.forEach((b, i) => (b.press = (t) => ({ mx: Math.sin(t / 40 + i * 2), mz: Math.cos(t / 40 + i * 2) })));
  run(all, 3);
  return { all, host: all[0].host, guest: all[1].guest };
}

it.each(['at once', 'bit by bit'])('shows friends gliding on after the host stood still for half a second, and makes it good %s', (how) => {
  const { all, host, guest } = room({ delay: 20 });
  // The killer still waits and stands, so it is the one who looks on. Both friends run.
  host.game.world.players.forEach((p) => (p.role = p.id === guest.me ? 'killer' : 'survivor'));
  run(all, 1);
  const at = () => guest.world.players.filter((p) => p.id !== guest.me && !p.bot).map(({ x, z }) => ({ x, z }));
  let old = at();
  let most = 0;
  const look = () => {
    const now = at();
    now.forEach((p, i) => (most = Math.max(most, Math.hypot(p.x - old[i].x, p.z - old[i].z))));
    old = now;
  };
  run(all, 1, look);
  const usual = most;
  run(all.slice(1), 0.5, look);
  if (how === 'at once') for (let i = 0; i < 0.5 / TICK; i++) all[0].tick();
  else {
    // As its page does it (main.ts): a quarter of a second at once, and then a little faster than the clock.
    const pace = new Pace();
    const tick = all[0].tick.bind(all[0]);
    pace.pass(0.5, true);
    all[0].tick = () => {
      pace.pass(TICK, true);
      while (pace.step()) tick();
    };
  }
  run(all, 3, look);
  expect(usual).toBeGreaterThan(0.02);
  expect(most).toBeLessThan(usual * 2);
  // And it has caught up. After a slow catching up a friend's picture waits longer for a while, with or without this.
  if (how === 'bit by bit') run(all, 7);
  expect(guest.delay).toBeLessThan(120);
});

it('judges a blow by the picture it was aimed at, on a poor line as on a good one', () => {
  const middles = [{ delay: 20 }, { delay: 60, jitter: 40, loss: 0.03 }, { delay: 20, jitter: 100, loss: 0.03 }].map((weather) => {
    const { all, host, guest } = room(weather);
    const inside = host as unknown as { lateOf(id: number): number; ticks: number; remotes: Map<string, { seat: number; last: number }> };
    const picture = guest as unknown as { showing: number; count: { seq: number } };
    const shown = new Map<number, number>();
    const tick = guest.tick.bind(guest);
    guest.tick = (input) => {
      shown.set(picture.count.seq + 1, picture.showing / (TICK * 1000));
      tick(input);
    };
    run(all, 1);
    const off: number[] = [];
    run(all, 3, () => {
      const { last } = [...inside.remotes.values()].find((r) => r.seat === guest.me)!;
      off.push(inside.lateOf(guest.me) - (inside.ticks - shown.get(last)!));
    });
    all.forEach((b) => b.lobby.close());
    return off.sort((a, b) => a - b)[off.length >> 1];
  });
  // In ticks.
  expect(Math.max(...middles) - Math.min(...middles)).toBeLessThan(1.5);
});

it('is not late with the keys of friends for the rest of the match when the stop is never made good', () => {
  const { all, host } = room({ delay: 20 });
  const inside = host as unknown as { remotes: Map<string, { queue: unknown[] }> };
  const waits = () => {
    let sum = 0, n = 0;
    run(all, 1, () => { for (const r of inside.remotes.values()) { sum += r.queue.length; n++; } });
    return sum / n;
  };
  const usual = waits();
  run(all.slice(1), 0.5);
  run(all, 8);
  expect(waits()).toBeLessThan(usual + 2);
  all.forEach((b) => b.lobby.close());
});
