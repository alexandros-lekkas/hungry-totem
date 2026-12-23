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
