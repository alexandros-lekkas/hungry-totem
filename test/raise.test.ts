/** A friend whose island is not ready when the host begins: it is built in steps, and the match begins on it. */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { idleInput } from '../src/sim/game';
import { GuestSession, HostSession } from '../src/net/session';
import { physicsReady } from '../src/sim/physics';
import { buildIsland, prepareIsland, sizeFor, stands } from '../src/sim/island';
import { Browser, FakeNet, run } from './fakenet';

const SIZE = sizeFor(5);
beforeAll(() => physicsReady);
beforeEach(() => { vi.useFakeTimers(); });
/** Packing a match takes real time, not pretend time. */
const later = setTimeout;
const real = () => new Promise((done) => later(done, 5));
afterEach(() => { vi.useRealTimers(); });

it('waits for the island, asks for it once, and then begins', async () => {
  const net = new FakeNet();
  const host = new Browser(net, 'RAISE', true, 'Ann');
  const guest = new Browser(net, 'RAISE', false, 'Ben');
  run([host, guest], 3);
  let built = () => {};
  const asked: [number, number][] = [];
  const on = Reflect.get(guest.lobby, 'on');
  on.raise = (world: { map: number; size: number }) => {
    asked.push([world.map, world.size]);
    return new Promise<void>((done) => (built = done));
  };
  host.lobby.start(3);
  const { map, size } = host.host.game.world;
  // All browsers of a test share one island: theirs is another one until it has been built.
  buildIsland(map + 1, size);
  await vi.advanceTimersByTimeAsync(500);
  for (let i = 0; i < 20; i++) { host.host.tick(idleInput()); await vi.advanceTimersByTimeAsync(50); }
  expect(guest.session).toBeUndefined();
  expect(asked).toEqual([[map, size]]);
  buildIsland(map, size);
  built();
  await vi.advanceTimersByTimeAsync(0);
  run([host, guest], 1);
  expect(guest.session).toBeInstanceOf(GuestSession);
  expect(guest.guest.world.map).toBe(map);
});

it('goes on with an island that is half built, at the pace of whoever asks last', async () => {
  vi.useRealTimers();
  let slow = 0, fast = 0;
  let free = () => {};
  const first = prepareIsland(4711, SIZE, () => (++slow === 5 ? new Promise<void>((done) => (free = done)) : undefined));
  while (slow < 5) await new Promise((done) => setTimeout(done));
  const second = prepareIsland(4711, SIZE, () => void fast++);
  free();
  await Promise.all([first, second]);
  expect(stands(4711, SIZE)).toBe(true);
  // Not once more from the start.
  expect(slow).toBe(5);
  const steps = fast + slow;
  let all = 0;
  await prepareIsland(4712, SIZE, () => void all++);
  expect(Math.abs(steps - all)).toBeLessThan(all / 2);
  expect(fast).toBeGreaterThan(0);
  // One that was given up for another does not come back.
  const lost = prepareIsland(4711, SIZE, () => new Promise((done) => setTimeout(done)));
  await prepareIsland(4712, SIZE, () => undefined);
  await lost;
  expect(stands(4711, SIZE)).toBe(false);
  expect(stands(4712, SIZE)).toBe(true);
});

describe('the host leaves while a friend\'s island is being built', () => {
  /** A room of two whose guest has just been told to build. */
  async function halfway() {
    const net = new FakeNet();
    const host = new Browser(net, 'GONE', true, 'Ann');
    const guest = new Browser(net, 'GONE', false, 'Ben');
    run([host, guest], 3);
    let built = () => {}, asked = 0;
    Reflect.get(guest.lobby, 'on').raise = () => { asked++; return new Promise<void>((done) => (built = done)); };
    host.lobby.start(3);
    const { map, size } = host.host.game.world;
    buildIsland(map + 1, size);
    for (let i = 0; i < 20; i++) { host.host.tick(idleInput()); await vi.advanceTimersByTimeAsync(50); }
    expect(asked).toBe(1);
    return { net, host, guest, map, size, built: () => built() };
  }
  it('for good: the friend finishes the island and goes on alone', async () => {
    const { net, host, guest, map, size, built } = await halfway();
    net.kill('GONE', 'Ann');
    host.lobby.close('', true);
    // Longer than a friend in the room waits for a host.
    await vi.advanceTimersByTimeAsync(30000);
    expect([guest.reason, guest.starts]).toEqual(['', 0]);
    buildIsland(map, size);
    built();
    await vi.advanceTimersByTimeAsync(0);
    expect(guest.starts).toBe(1);
    await vi.advanceTimersByTimeAsync(25000);
    expect(guest.reason).toBe('');
    expect(guest.session).toBeInstanceOf(HostSession);
    const { time } = guest.session!.world;
    run([guest], 2);
    expect(guest.session!.world.time).toBeGreaterThan(time + 1);
  });
  it('just when it is finished, before anybody notices: the match begins all the same', async () => {
    const { net, host, guest, map, size, built } = await halfway();
    // The host says nothing any more, but the line is not dead yet.
    buildIsland(map, size);
    built();
    await vi.advanceTimersByTimeAsync(0);
    expect(guest.starts).toBe(0);
    net.kill('GONE', 'Ann');
    host.lobby.close('', true);
    await vi.advanceTimersByTimeAsync(35000);
    expect(guest.reason).toBe('');
    expect(guest.session).toBeInstanceOf(HostSession);
  });
  it('and hands the match over: whoever was still building goes on with it', async () => {
    const { host, guest, map, size, built } = await halfway();
    const over = host.lobby.handOver();
    for (let i = 0; i < 40; i++) { await vi.advanceTimersByTimeAsync(50); await real(); }
    expect(await over).toBe(true);
    buildIsland(map, size);
    built();
    for (let i = 0; i < 40; i++) { await vi.advanceTimersByTimeAsync(100); await real(); }
    expect(guest.lobby.hosting).toBe(true);
    expect(guest.session?.world.map).toBe(map);
  });
  it('and comes back: the next match begins for both', async () => {
    const { net, host, guest, map, size, built } = await halfway();
    net.kill('GONE', 'Ann');
    host.lobby.close('', true);
    await vi.advanceTimersByTimeAsync(3000);
    // Built after the host has gone, which must not leave the room waiting for ever.
    buildIsland(map, size);
    built();
    const again = new Browser(net, 'GONE', true, 'Ann', 'Ann again', 'key-Ann');
    run([again, guest], 12);
    await vi.advanceTimersByTimeAsync(0);
    expect(guest.members.length).toBe(2);
    Reflect.get(guest.lobby, 'on').raise = undefined;
    again.lobby.start(3);
    run([again, guest], 2);
    expect(guest.session).toBeInstanceOf(GuestSession);
  });
  it('and plays the next match without them: they go to the waiting room, not on with a match that is over', async () => {
    const { host, guest, map, size, built } = await halfway();
    let waits = 0;
    Reflect.get(guest.lobby, 'on').waiting = () => void waits++;
    const peer = Reflect.get(guest.lobby, 'hostPeer') as string;
    const members = guest.members.map((m) => ({ ...m }));
    Reflect.get(guest.lobby, 'fromHost').call(guest.lobby, peer, { t: 'lobby', members, playing: true, who: [['', 0], ['me', -1]], you: 1, away: [], term: 0 });
    expect(waits).toBe(1);
    expect(Reflect.get(guest.lobby, 'first')).toBeUndefined();
    buildIsland(map, size);
    built();
    await vi.advanceTimersByTimeAsync(0);
    expect(guest.starts).toBe(0);
    host.lobby.close();
  });
});
