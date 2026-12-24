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
it('a guest without a line still hears of it', async () => {
  relays(3);
  const said = open(false);
  await vi.advanceTimersByTimeAsync(20_000);
  expect(said).toEqual(['Could not get online. Check your connection.']);
});
