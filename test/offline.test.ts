/** A host who sends the link from another app, or has a slow line, must find the room still there. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const net = vi.hoisted(() => ({ sockets: {} as Record<string, { readyState: number; close(): void }>, error: (_: { code: string }) => {}, joins: 0, leaves: 0, Line: undefined as unknown as new () => object }));
vi.mock('trystero', () => ({
  getRelaySockets: () => net.sockets,
  joinRoom: (config: { rtcPolyfill: new () => object }) => {
    net.Line = config.rtcPolyfill;
    net.joins++;
    const none = () => undefined;
    return { makeAction: () => ({ send: async () => undefined, onMessage: none }), getPeers: () => ({}), onPeerJoin: none, onPeerLeave: none, onError: (f: typeof net.error) => (net.error = f), leave: async () => { net.leaves++; } };
  },
}));
import { connect } from '../src/net/link';
import { Lobby, type LobbyEvents } from '../src/net/lobby';

const relays = (state: number) => { net.sockets = { a: { readyState: state, close() {} }, b: { readyState: 3, close() {} } }; };
let room: Lobby | undefined;
beforeEach(() => {
  Object.assign(net, { joins: 0, leaves: 0 });
  vi.stubGlobal('RTCPeerConnection', class {});
  vi.stubGlobal('WebSocket', { OPEN: 1 });
  vi.stubGlobal('fetch', async () => new Response(null));
  vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout', 'Date'] });
});
afterEach(() => {
  room?.close();
  room = undefined;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
function open(hosting: boolean) {
  const said: unknown[] = [];
  const on: LobbyEvents = { members() {}, start() {}, closed: (why) => said.push(why), cut: (off) => said.push(off) };
  room = new Lobby('ABCDE', hosting, { name: 'A', look: 0 }, on, connect);
  return said;
}

it('a host keeps the room however long no relay answers, and says so until one does', async () => {
  relays(0);
  const said = open(true);
  await vi.advanceTimersByTimeAsync(300_000);
  expect(said).toEqual([true]);
  // The line was not thrown away meanwhile: that would cut off relays which are just about to answer.
  expect([net.joins, net.leaves]).toEqual([1, 0]);
  relays(1);
  await vi.advanceTimersByTimeAsync(1500);
  expect(said).toEqual([true, false]);
});
it('also when every relay refuses at once', async () => {
  relays(3);
  const said = open(true);
  for (let i = 0; i < 4; i++) { net.error({ code: 'relay-failed' }); await vi.advanceTimersByTimeAsync(100); }
  relays(1);
  await vi.advanceTimersByTimeAsync(10_000);
  expect(said).toEqual([true, false]);
});
it('says nothing when the relays answer in time', async () => {
  relays(1);
  const said = open(true);
  await vi.advanceTimersByTimeAsync(60_000);
  expect(said).toEqual([]);
});
it('a guest without a line hears of it at once, and the page gives up after half a minute', async () => {
  relays(3);
  const said = open(false);
  await vi.advanceTimersByTimeAsync(29_000);
  expect(said).toEqual([true]);
  await vi.advanceTimersByTimeAsync(2000);
  expect(said).toEqual([true, 'Could not get online. Check your connection.']);
});
it.each([5, 9, 20])('a guest whose relays open after %i s keeps that line, and has the full time to find the friend', async (seconds) => {
  relays(0);
  const said = open(false);
  await vi.advanceTimersByTimeAsync(seconds * 1000);
  expect([net.joins, net.leaves]).toEqual([1, 0]);
  relays(1);
  await vi.advanceTimersByTimeAsync(7000);
  // Whoever is there needs a few seconds to answer. Beginning anew now would lose that answer.
  expect([net.joins, net.leaves]).toEqual([1, 0]);
  expect(said).toEqual(seconds > 7 ? [true, false] : []);
  await vi.advanceTimersByTimeAsync(3000);
  expect(net.joins).toBe(2);
  await vi.advanceTimersByTimeAsync(seconds > 7 ? 18_000 : 14_000);
  expect(said.filter((s) => typeof s === 'string')).toEqual([]);
});
it('a line that is up, but where nobody has said yet who they are, is not thrown away', async () => {
  relays(1);
  open(false);
  await vi.advanceTimersByTimeAsync(7800);
  // The friend's page is busy: it has answered, and its first word is still on the way.
  Object.assign(new net.Line(), { connectionState: 'connected', remoteDescription: {} });
  await vi.advanceTimersByTimeAsync(6000);
  expect([net.joins, net.leaves]).toEqual([1, 0]);
  // But not for ever.
  await vi.advanceTimersByTimeAsync(14_000);
  expect(net.joins).toBe(2);
});
