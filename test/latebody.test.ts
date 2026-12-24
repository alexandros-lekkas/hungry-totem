/** Whoever came late has a body like everybody else: it waits for them while they reload. */
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { physicsReady } from '../src/sim/physics';
import { Browser, FakeNet, run } from './fakenet';
import { sameLuck } from './play';

beforeAll(() => physicsReady);
beforeEach(() => void (sameLuck(), vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout', 'Date'] })));
afterEach(() => void vi.useRealTimers());

const CODE = 'ABCDE';
let all: Browser[] = [];
afterEach(() => { for (const b of all.splice(0)) b.lobby.close('', true); });
let pages = 0;
/** Another page each time, the same person by their key. */
const come = (net: FakeNet, name: string) => { const b = new Browser(net, CODE, false, name, `${name}${++pages}`); all.push(b); run(all, 0.5); return b; };
const go = (b: Browser) => { b.lobby.close('', true); all.splice(all.indexOf(b), 1); run(all, 0.5); };
/** Two friends and three computers play. Later a third friend comes, and is here for a while. */
function late() {
  const net = new FakeNet();
  const host = new Browser(net, CODE, true, 'A');
  all = [host];
  come(net, 'B');
  host.lobby.start(5);
  run(all, 0.5);
  const cleo = come(net, 'Cleo');
  vi.advanceTimersByTime(10500);
  return { net, cleo, seat: cleo.session!.me };
}

it('somebody new does not get it meanwhile, and gets one of their own once the friend is back', () => {
  const { net, cleo, seat } = late();
  go(cleo);
  const dora = come(net, 'Dora');
  run(all, 5);
  expect(dora.session).toBeUndefined();
  expect(come(net, 'Cleo').session?.me).toBe(seat);
  run(all, 3);
  expect(dora.session?.me).toBeGreaterThan(1);
  expect(dora.session!.me).not.toBe(seat);
});

it('after a minute it is free, and goes first', () => {
  const { net, cleo, seat } = late();
  go(cleo);
  const dora = come(net, 'Dora');
  vi.advanceTimersByTime(61000);
  run(all, 0.5);
  expect(dora.session?.me).toBe(seat);
});

it('with Leave it is free at once', async () => {
  const { net, cleo, seat } = late();
  await cleo.lobby.handOver();
  cleo.lobby.close('', true);
  all.splice(all.indexOf(cleo), 1);
  run(all, 0.5);
  expect(come(net, 'Dora').session?.me).toBe(seat);
});

it('and nobody learns one role after the other by staying a while under one name after the other', () => {
  const { net, cleo, seat } = late();
  go(cleo);
  const seen = new Set<number | undefined>();
  for (let i = 0; i < 4; i++) {
    const spy = come(net, `Spy${i}`);
    vi.advanceTimersByTime(10500);
    run(all, 0.5);
    seen.add(spy.session?.me);
    go(spy);
  }
  seen.delete(undefined);
  expect([...seen].every((s) => s === seat)).toBe(true);
});
