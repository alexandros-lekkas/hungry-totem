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

it('somebody new gets another one at once, and the friend their own when they are back', () => {
  const { net, cleo, seat } = late();
  go(cleo);
  const dora = come(net, 'Dora');
  const hers = dora.session?.me;
  expect(hers).toBeGreaterThan(1);
  expect(hers).not.toBe(seat);
  expect(come(net, 'Cleo').session?.me).toBe(seat);
  run(all, 3);
  expect(dora.session!.me).toBe(hers);
});

it('with two of them away somebody new waits until one is back', () => {
  const { net, cleo, seat } = late();
  const eve = come(net, 'Eve');
  const other = eve.session!.me;
  vi.advanceTimersByTime(10500);
  go(cleo);
  go(eve);
  const dora = come(net, 'Dora');
  run(all, 5);
  expect([dora.session, dora.running]).toEqual([undefined, true]);
  expect(come(net, 'Eve').session?.me).toBe(other);
  run(all, 3);
  expect(dora.session?.me).toBeGreaterThan(1);
  expect([seat, other]).not.toContain(dora.session!.me);
  expect(come(net, 'Cleo').session?.me).toBe(seat);
});

it('after a minute it is free, and goes first', () => {
  const { net, cleo, seat } = late();
  go(cleo);
  vi.advanceTimersByTime(61000);
  expect(come(net, 'Dora').session?.me).toBe(seat);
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
  for (let i = 0; i < 16; i++) {
    const spy = come(net, `Spy${i}`);
    vi.advanceTimersByTime(10500);
    run(all, 0.5);
    seen.add(spy.session?.me);
    go(spy);
  }
  seen.delete(undefined);
  // One more than the friend's, however long they go on: in 16 visits, some three minutes, everybody's place has run out twice.
  seen.delete(seat);
  expect(seen.size).toBe(1);
});
