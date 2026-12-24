/** The first night: somebody's line drops in the middle of a dive, and they come back. */
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { TICK } from '../src/sim/game';
import { Pose } from '../src/sim/move';
import { physicsReady } from '../src/sim/physics';
import { Browser, FakeNet, run } from './fakenet';
import { sameLuck } from './play';

beforeAll(() => physicsReady);
beforeEach(() => void (sameLuck(), vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout', 'queueMicrotask'] })));
afterEach(() => void vi.useRealTimers());

it.each([['the line breaks', true], ['the page is loaded again', true], ['the line breaks', false]] as const)('%s, in a dive: %s. Then they can walk again', (how, dives) => {
  const net = new FakeNet({ delay: 30 });
  const ann = new Browser(net, 'NIGHT', true, 'Ann');
  let ben = new Browser(net, 'NIGHT', false, 'Ben');
  run([ann, ben], 1);
  ann.lobby.start(5, true);
  run([ann, ben], 1);
  const p = ann.host.game.world.players[ben.session!.me];
  if (dives) {
    let n = 0;
    // Jump, let go, and again in the air.
    ben.press = () => ({ mx: Math.sin(p.aim), mz: Math.cos(p.aim), yaw: p.aim, sprint: true, jump: n++ % 60 < 5 || (n % 60 > 10 && n % 60 < 15) });
    for (let i = 0; i < 300 && p.pose !== Pose.dive; i++) run([ann, ben], TICK);
    expect(p.pose).toBe(Pose.dive);
  }
  // Both of them see it break.
  if (how === 'the line breaks') net.flap('NIGHT', 'Ann', 'Ben'), net.flap('NIGHT', 'Ben', 'Ann');
  else ben.lobby.close('', true);
  for (let i = 0; i < 60 && p.status !== 'ghost'; i++) run([ann], TICK);
  expect(p.status).toBe('ghost');
  if (how !== 'the line breaks') ben = new Browser(net, 'NIGHT', false, 'Ben', 'Ben2', 'key-Ben');
  ben.press = () => ({});
  const all = [ann, ben];
  for (let i = 0; i < 20 && p.status !== 'up'; i++) run(all, 0.5);
  expect(p.status).toBe('up');
  run(all, 2);
  const { x, z } = p;
  let far = 0;
  // Whichever way is free: nobody walks through a wall.
  for (let turn = 0; turn < 4; turn++) {
    const way = p.aim + 1.57;
    ben.press = () => ({ mx: Math.sin(way), mz: Math.cos(way), yaw: way });
    run(all, 1);
    far = Math.max(far, Math.hypot(p.x - x, p.z - z));
  }
  expect(far, `pose ${p.pose}`).toBeGreaterThan(1.5);
  all.forEach((b) => b.lobby.close());
});
