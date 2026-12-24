/** After a hitch a guest is not late for the rest of the match. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Browser, FakeNet, run } from './fakenet';
import { sameLuck } from './play';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout', 'Date'] });
  // Always the same island. On some, the ring below runs into a loose log, which pulls a guest back for another reason.
  sameLuck(2);
});
afterEach(() => void (vi.useRealTimers(), vi.restoreAllMocks()));

it('works off the keys that came too late, and loses none that presses something', () => {
  const net = new FakeNet({ delay: 30, jitter: 8 });
  const all = [new Browser(net, 'ABCDE', true, 'Host'), new Browser(net, 'ABCDE', false, 'Guest')];
  run(all, 1);
  all[0].lobby.start(3);
  run(all, 1);
  const { host } = all[0], { guest } = all[1];
  Object.assign(host.game.world, { phase: 'play', killerWait: 99 });
  const waiting = () => (guest as unknown as { pending: unknown[] }).pending.length;
  const usual = waiting();
  for (let i = 0; i < 3; i++) {
    net.cut.add('Guest');
    run(all, 0.5);
    net.cut.clear();
    run(all, 0.5);
  }
  // A lantern goes on or off with one short press, in the middle of it.
  let pressed = 0, heard = 0;
  const drive = host.game.drive.bind(host.game);
  host.game.drive = (p, input) => { if (p.id === guest.me && input.lantern) heard++; drive(p, input); };
  all[1].press = (t) => (t % 9 === 0 ? (pressed++, { lantern: true }) : {});
  run(all, 5);
  all[1].press = () => ({});
  run(all, 0.5);
  expect(heard).toBe(pressed);
  expect(waiting()).toBeLessThan(usual + 4);
});

it('does not pull a runner back while it works them off', () => {
  const net = new FakeNet({ delay: 30, jitter: 8 });
  const all = [new Browser(net, 'ABCDE', true, 'Host'), new Browser(net, 'ABCDE', false, 'Guest')];
  run(all, 1);
  all[0].lobby.start(3);
  run(all, 1);
  const { host } = all[0], { guest } = all[1];
  Object.assign(host.game.world, { phase: 'play', killerWait: 99 });
  const waiting = () => (guest as unknown as { pending: unknown[] }).pending.length;
  const usual = waiting();
  net.cut.add('Guest');
  run(all, 0.6);
  net.cut.clear();
  // Round in a ring, so nothing is in the way for long.
  all[1].press = (t) => ({ mx: Math.sin(t / 40), mz: Math.cos(t / 40), yaw: t / 40, sprint: true });
  guest.stats.fixes.length = 0;
  run(all, 6);
  const far = [...guest.stats.fixes].sort((a, b) => b - a);
  // Never more than one step at a time, and hardly ever.
  expect(far[0]).toBeLessThan(0.15);
  expect(far.filter((v) => v > 0.03).length).toBeLessThan(4);
  expect(waiting()).toBeLessThan(usual + 9);
});

it('sees a log he pushes roll on ahead of him, as it does for the host', () => {
  const net = new FakeNet({ delay: 30, jitter: 5 });
  const all = [new Browser(net, 'ABCDE', true, 'Host'), new Browser(net, 'ABCDE', false, 'Guest')];
  run(all, 1);
  all[0].lobby.start(3);
  run(all, 1);
  const { guest } = all[1];
  // One log goes on at a running pace, a little further with each piece of news.
  const g = guest as unknown as { moments: { time: number; world: { props: { x: number; z: number }[] } }[]; self: { x: number; z: number }; rolling: unknown; roll(): unknown; rolled(ticks: number): { props: { x: number; z: number }[] } };
  const [a, b] = g.moments.slice(-2);
  // What lay still is one and the same in both. This one does not.
  a.world.props[0] = { ...a.world.props[0] };
  const [was, now] = [a.world.props[0], b.world.props[0]];
  Object.assign(was, { x: g.self.x, z: g.self.z + 1 });
  Object.assign(now, { x: g.self.x, z: was.z + 7 * (b.time - a.time) / 1000 });
  g.rolling = g.roll();
  expect(g.rolled(6).props[0].z - now.z).toBeCloseTo(0.7, 5);
  // What lies still stays, and so does the news itself.
  expect(g.rolled(6).props[1]).toBe(b.world.props[1]);
  expect(g.rolled(0).props[0]).toBe(now);
  // Nothing far away is worth the trouble.
  Object.assign(now, { x: g.self.x + 30 });
  Object.assign(was, { x: g.self.x + 30 });
  expect(g.roll()).toBeUndefined();
});

it.each([[30, 60], [60, 150]])('does not leap up again when he falls from high up and tumbles, %i to %i ms late', (delay, jitter) => {
  const net = new FakeNet({ delay, jitter });
  const all = [new Browser(net, 'ABCDE', true, 'Host'), new Browser(net, 'ABCDE', false, 'Guest')];
  run(all, 1);
  all[0].lobby.start(3);
  run(all, 1);
  const { host } = all[0], { guest } = all[1];
  Object.assign(host.game.world, { phase: 'play', killerWait: 99 });
  const p = host.game.world.players[guest.me];
  for (let n = 0; n < 3; n++) {
    const ground = p.y;
    Object.assign(p, { y: ground + 40, vy: 0, limp: 0, hp: 3, status: 'up' });
    run(all, 0.6);
    // The highest he is once he has been down, for the host and on his own screen.
    let real = 0, shown = 0;
    run(all, 4, () => {
      const { y } = guest.world.players[guest.me];
      if (p.limp > 0) real = Math.max(real, p.y);
      if (shown || y < ground + 0.3) shown = Math.max(shown, y);
    });
    expect(real).toBeGreaterThan(ground);
    expect(shown).toBeLessThan(real + 0.1);
  }
});
