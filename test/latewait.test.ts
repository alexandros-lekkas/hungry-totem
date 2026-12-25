/** Whoever waits for a body gets one as soon as the late friend is back, even if only for a moment. */
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { physicsReady } from '../src/sim/physics';
import { Browser, FakeNet, run } from './fakenet';
import { sameLuck } from './play';
beforeAll(() => physicsReady);
beforeEach(() => void (sameLuck(), vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout', 'Date'] })));
afterEach(() => void vi.useRealTimers());
let all: Browser[] = [], pages = 0;
afterEach(() => { for (const b of all.splice(0)) b.lobby.close('', true); });
const come = (net: FakeNet, name: string) => { const b = new Browser(net, 'ABCDE', false, name, `${name}${++pages}`); all.push(b); run(all, 0.5); return b; };
const go = (b: Browser) => { b.lobby.close('', true); all.splice(all.indexOf(b), 1); run(all, 0.1); };
const room = () => { const net = new FakeNet(), host = new Browser(net, 'ABCDE', true, 'A'); all = [host]; come(net, 'B'); host.lobby.start(5); run(all, 0.5); return { net, host }; };
it('a friend who is back only for a moment, again and again, keeps nobody waiting', () => {
  const { net } = room(); const cleo = come(net, 'Cleo'), eve = come(net, 'Eve'); vi.advanceTimersByTime(10500); go(cleo); go(eve);
  const dora = come(net, 'Dora'); let waited = 0; expect(dora.session).toBeUndefined();
  for (let i = 0; i < 5 && !dora.session; i++) { vi.advanceTimersByTime(54000); run(all, 0.1); const c = come(net, 'Cleo'); go(c); waited += 55; }
  expect(dora.session).toBeDefined(); expect(waited).toBeLessThan(65);
});
