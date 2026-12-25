/** The relay in the page (src/net/ice.ts, `Line` in src/net/link.ts): it helps a line, and never holds one up. */
import { beforeEach, expect, it, vi } from 'vitest';

const made: Peer[] = [];
let polyfill: typeof RTCPeerConnection;
let errors: (e: { code: string }) => void;
let joins: (e: { peerId: string }) => void;
/** What the browser would do, as far as `Line` can tell. */
class Peer extends EventTarget {
  signalingState = 'stable';
  configs: RTCConfiguration[];
  calls: string[] = [];
  constructor(config: RTCConfiguration) { super(); this.configs = [config]; made.push(this); }
  setConfiguration(config: RTCConfiguration) { this.calls.push('config'); this.configs.push(config); }
  async setLocalDescription() { this.calls.push('look'); }
  async setRemoteDescription() {}
  async getStats() { return new Map(stats.map((s) => [s.id, s])); }
}
let stats: { id: string; [key: string]: unknown }[] = [];
vi.mock('trystero', () => ({
  getRelaySockets: () => ({}),
  joinRoom: (config: { rtcPolyfill: typeof RTCPeerConnection }) => {
    polyfill = config.rtcPolyfill;
    const action = () => ({ send: async () => undefined, onMessage() {} });
    return { makeAction: action, getPeers: () => ({ ben: { connection: made.at(-1) } }), onPeerJoin: (f: typeof joins) => { joins = f; }, onPeerLeave() {}, onError: (f: typeof errors) => { errors = f; }, leave: async () => undefined };
  },
}));
vi.mock('../src/net/clock', () => ({ setClock: async () => undefined }));

const STUN = [1, 2, 3, 4].map((n) => ({ urls: `stun:${n}` }));
const RELAY = { urls: ['turn:a', 'turn:b', 'turns:c'], username: 'u', credential: 'c' };
let answer: (iceServers: unknown) => void;
let fetches = 0;
/** A page that has just opened, with a room, and its first line. */
const pressed: ((e: { target: unknown }) => void)[] = [];
async function open(search = '', hash = '#ABCDE') {
  vi.stubGlobal('location', { search, hash, origin: 'https://x', pathname: '/', reload() {} });
  vi.stubGlobal('document', { addEventListener: (kind: string, f: (typeof pressed)[0]) => { if (kind === 'click') pressed.push(f); }, hidden: false });
  const { noted } = await import('../src/note');
  noted.length = 0;
  const { connect } = await import('../src/net/link');
  const link = connect('ABCDE', false, { joined() {}, host() {}, left() {}, told() {}, tossed() {}, failed() {} });
  return { link, noted, line: () => { new polyfill({ iceServers: STUN }); return made.at(-1)!; } };
}
beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout'] });
  made.length = pressed.length = fetches = 0;
  stats = [];
  vi.stubGlobal('RTCPeerConnection', Peer);
  vi.stubGlobal('fetch', (url: string) => { expect(url).toBe('/ice'); fetches++; return new Promise((done) => { answer = (iceServers) => done(Response.json({ iceServers })); }); });
  return () => void vi.useRealTimers();
});
const settle = () => vi.advanceTimersByTimeAsync(0);

it('a line made before the answer waits for it, and looks for ways with the relay', async () => {
  const { line } = await open(), one = line();
  void (one as unknown as RTCPeerConnection).setLocalDescription();
  await vi.advanceTimersByTimeAsync(400);
  expect(one.calls).toEqual([]);
  answer([RELAY]);
  await settle();
  expect(one.calls).toEqual(['config', 'look']);
  expect(one.configs.at(-1)!.iceServers).toEqual([STUN[0], RELAY]);
  const next = line();
  void (next as unknown as RTCPeerConnection).setLocalDescription();
  expect([next.configs[0].iceServers, next.calls]).toEqual([[STUN[0], RELAY], ['look']]);
  expect(fetches).toBe(1);
});
it('waits a second and a half at most, once, and then goes on as without a relay', async () => {
  const { line } = await open(), one = line();
  void (one as unknown as RTCPeerConnection).setLocalDescription();
  await vi.advanceTimersByTimeAsync(1499);
  expect(one.calls).toEqual([]);
  await vi.advanceTimersByTimeAsync(2);
  expect([one.calls, one.configs]).toEqual([['look'], [{ iceServers: STUN }]]);
  const two = line();
  void (two as unknown as RTCPeerConnection).setLocalDescription();
  expect(two.calls).toEqual(['look']);
});
it('an empty answer changes nothing, and is asked for again only after a minute', async () => {
  const { line } = await open();
  answer([]);
  await settle();
  const go = () => { const l = line(); void (l as unknown as RTCPeerConnection).setLocalDescription(); return l; };
  expect([go().calls, go().configs, fetches]).toEqual([['look'], [{ iceServers: STUN }], 1]);
  await vi.advanceTimersByTimeAsync(60001);
  go();
  expect(fetches).toBe(2);
});
it('is asked for again after two hours, and the old one does until then', async () => {
  const { line } = await open();
  answer([RELAY]);
  await vi.advanceTimersByTimeAsync(2 * 36e5 + 1);
  const one = line();
  void (one as unknown as RTCPeerConnection).setLocalDescription();
  expect([one.calls, one.configs[0].iceServers, fetches]).toEqual([['look'], [STUN[0], RELAY], 2]);
});
it('whoever only looks at the page uses up nothing: asked with a room in the address, on the way to one, or by the first line', async () => {
  vi.stubGlobal('location', { search: '', hash: '' });
  vi.stubGlobal('document', { addEventListener: (kind: string, f: (typeof pressed)[0]) => { if (kind === 'click') pressed.push(f); }, hidden: false });
  await import('../src/net/ice');
  const press = (id: string) => pressed[0]({ target: { closest: (css: string) => css.split(', ').includes(`#${id}`) || null } });
  press('practice');
  expect(fetches).toBe(0);
  press('host');
  press('make');
  expect(fetches).toBe(1);
  vi.resetModules();
  const { line } = await open('', '');
  expect(fetches).toBe(1);
  void (line() as unknown as RTCPeerConnection).setLocalDescription();
  expect(fetches).toBe(2);
});
it('only a test can shut the direct way', async () => {
  expect((await open('?test&relay')).line().configs[0].iceTransportPolicy).toBe('relay');
  vi.resetModules();
  expect((await open('?relay')).line().configs[0].iceTransportPolicy).toBeUndefined();
});
it('the log hears direct, relay or failed, and no address', async () => {
  const { line, noted } = await open();
  answer([RELAY]);
  await settle();
  await vi.advanceTimersByTimeAsync(100);
  const lines = () => noted.filter(([kind]) => kind === 'line').map(([, more]) => more);
  const pair = (from: string, to: string) => [{ id: 'l', type: 'local-candidate', candidateType: from, address: '192.0.2.1' }, { id: 'r', type: 'remote-candidate', candidateType: to, address: '192.0.2.2' }, { id: 'p', type: 'candidate-pair', nominated: true, state: 'succeeded', localCandidateId: 'l', remoteCandidateId: 'r' }];
  for (const [from, to] of [['host', 'srflx'], ['srflx', 'relay']]) {
    const one = line();
    void (one as unknown as RTCPeerConnection).setRemoteDescription({ type: 'offer', sdp: '' });
    await vi.advanceTimersByTimeAsync(700);
    stats = pair(from, to);
    joins({ peerId: 'ben' });
    await vi.advanceTimersByTimeAsync(3000);
  }
  errors({ code: 'peer-connect-failed' });
  errors({ code: 'peer-connect-failed' });
  expect(lines()).toEqual([{ way: 'direct', ms: 700, had: true }, { way: 'relay', ms: 700, had: true }, { way: 'failed', had: true }]);
});
