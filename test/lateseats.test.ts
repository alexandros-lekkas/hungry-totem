/** Once a match is over everybody in the room talks with everybody, also whoever had no seat in it. */
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { physicsReady } from '../src/sim/physics';
import { hears, sends } from '../src/voice';
import { Browser, FakeNet, run } from './fakenet';
import { sameLuck } from './play';

vi.mock('../src/net/heir', async (heir) => (await import('./sealing')).watched(heir));
const { sealed } = await import('./sealing');
beforeAll(() => physicsReady);
beforeEach(() => void (sameLuck(), vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout', 'Date'] })));
afterEach(() => void vi.useRealTimers());
const CODE = 'ABCDE';

/** What `ear` hears of `mouth`, and whether it is sent at all, each by what their own page knows. */
function line(ear: Browser, mouth: Browser) {
  const says = { on: true, muted: false };
  const seat = (of: Browser, whom: string) => of.lobby.who.find((w) => w.name === whom)!.seat;
  const me = (b: Browser) => b.session?.me ?? -1;
  return sends({ ...says, mic: true, seat: me(mouth) }, { says, known: true, seat: seat(mouth, ear.name) }, mouth.session?.world) && hears(me(ear), seat(ear, mouth.name), ear.session?.world);
}
const talk = (all: Browser[]) => all.flatMap((ear) => all.filter((o) => o !== ear).map((mouth) => `${ear.name} hears ${mouth.name}: ${line(ear, mouth)}`)).filter((l) => !l.endsWith('plain'));

/** A match in which nobody's body is free, and a friend who waits for the next one. */
function waiting() {
  const net = new FakeNet({ delay: 20 });
  const host = new Browser(net, CODE, true, 'Host');
  const [a, b] = ['A', 'B'].map((n) => new Browser(net, CODE, false, n));
  run([host, a, b], 1);
  host.lobby.start(3);
  run([host, a, b], 1);
  host.host.game.world.phase = 'play';
  const late = new Browser(net, CODE, false, 'Late');
  run([host, a, b, late], 2);
  expect([late.session, late.running]).toEqual([undefined, true]);
  // As long as it runs they hear nothing of it, and nobody in it hears them.
  for (const o of [host, a, b]) expect([line(late, o), line(o, late)]).toEqual([false, false]);
  return { host, a, b, late, all: [host, a, b, late] };
}

it('whoever already waited when the match ended', () => {
  const { host, all } = waiting();
  host.host.game.world.phase = 'over';
  run(all, 3);
  expect(talk(all)).toEqual([]);
});
it('also when a friend took the room over on the results, whatever is told to everybody after that', async () => {
  const { host, a, b, late, all } = waiting();
  // The page keeps the results on the screen when the host goes (main.ts).
  for (const o of [a, b]) (o.lobby as unknown as { on: { waiting(): void } }).on.waiting = () => undefined;
  host.host.game.world.phase = 'over';
  for (let i = 0; i < 12; i++) { run(all, 0.25); await sealed(); }
  const gone = host.lobby.handOver();
  const rest = [a, b, late];
  for (let i = 0; i < 20; i++) { await sealed(); run(rest, 0.25); }
  expect(await gone).toBe(true);
  const heir = rest.find((r) => r.lobby.hosting)!;
  heir.lobby.change({ name: heir.name, look: 5 });
  run(rest, 1);
  expect(talk(rest)).toEqual([]);
});
