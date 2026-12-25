/** The dial over the killer, as a guest on a slow line sees it: only from what is sent anyway. */
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { TICK, type Player } from '../src/sim/game';
import { physicsReady } from '../src/sim/physics';
import { Firm } from '../src/render/dial';
import { Browser, FakeNet, run } from './fakenet';
import { meadow, moveTo, sameLuck } from './play';

beforeAll(() => physicsReady);
beforeEach(() => void (sameLuck(), vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout', 'queueMicrotask'] })));
afterEach(() => void vi.useRealTimers());

it.each([30, 120])('shows the shield for a blow in vain, not for one that fells him nor for his own, %s ms away', (delay) => {
  const net = new FakeNet({ delay, jitter: delay / 4 });
  const all = [new Browser(net, 'DIALS', true, 'Ann'), new Browser(net, 'DIALS', false, 'Ben')];
  run(all, 1);
  // Room for a meadow.
  all[0].lobby.choose({ island: 'large' });
  all[0].lobby.start(5);
  run(all, 1);
  const { game } = all[0].host;
  Object.assign(game.world, { phase: 'play', killerWait: 0 });
  const him = game.killer!;
  const at = meadow();
  const friends = game.world.players.filter((p) => p !== him);
  const inside = game as unknown as { bonk(p: Player, x: number, z: number, heavy: number): void; hurt(p: Player, by: Player): void };
  const firm = new Firm();
  let seen: string[] = [];
  let along = 0;
  // He runs, and one friend stays a step beside him.
  const play = (seconds: number) => run(all, seconds, () => {
    friends.forEach((p, i) => { if (i && p.limp <= 0) moveTo(p, at.x - 80 - i, at.z); });
    if (him.limp <= 0) moveTo(him, at.x + Math.sin(along) * 3, at.z + Math.cos((along += TICK * 1.6)) * 3);
    if (friends[0].limp <= 0) moveTo(friends[0], him.x + 1.5, him.z);
    const { world } = all[1].session!;
    for (const e of all[1].session!.takeEvents()) firm.event(e, world);
    const dial = firm.update(world);
    const now = dial ? (dial.firm ? 'firm' : 'out') : '';
    if (now !== (seen.at(-1) ?? '')) seen.push(now);
  });
  play(1);
  inside.bonk(him, 0, 5, 1.5);
  play(2.2);
  expect(seen).toEqual(['out', '']);
  seen = [];
  inside.hurt(friends[0], him);
  play(0.8);
  expect(seen).toEqual([]);
  inside.bonk(him, 0, 5, 1.5);
  play(4);
  expect(seen).toEqual(['firm', '']);
  all.forEach((b) => b.lobby.close());
});
