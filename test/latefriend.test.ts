import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { physicsReady } from '../src/sim/physics';
import { hears, sends } from '../src/voice';
import { Browser, FakeNet, run } from './fakenet';
import { sameLuck } from './play';

describe('a friend who comes while the others look at the results', () => {
  beforeAll(() => physicsReady);
  beforeEach(() => void (sameLuck(), vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout', 'Date'] })));
  afterEach(() => void vi.useRealTimers());
  it('hears them and is heard', () => {
    const net = new FakeNet();
    const host = new Browser(net, 'ABCDE', true, 'Host');
    const a = new Browser(net, 'ABCDE', false, 'A');
    run([host, a], 1);
    host.lobby.start(5);
    run([host, a], 0.5);
    host.host.game.world.phase = 'over';
    run([host, a], 0.5);
    const late = new Browser(net, 'ABCDE', false, 'Late');
    run([host, a, late], 1);
    const says = { on: true, muted: false };
    /** What `ear` hears of `mouth`, and whether it is sent, each by what they know themselves. */
    const line = (ear: Browser, mouth: Browser) => {
      const seat = (of: Browser, whom: string) => of.lobby.who.find((w) => w.name === whom)!.seat;
      const me = (b: Browser) => b.session?.me ?? -1;
      const sent = sends({ ...says, mic: true, seat: me(mouth) }, { says, known: true, seat: seat(mouth, ear.name) }, mouth.session?.world);
      return sent && hears(me(ear), seat(ear, mouth.name), ear.session?.world);
    };
    for (const [x, y] of [[late, host], [host, late], [late, a], [a, late], [a, host]]) expect(line(x, y), `${x.name} hears ${y.name}`).toBe('plain');
  }, 30_000);
});
