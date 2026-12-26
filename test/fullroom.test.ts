/** A full room: whoever is only away for a moment keeps their place, and somebody new hears that it is full. */
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { Lobby, type LobbyEvents } from '../src/net/lobby';
import { HostSession, type Session } from '../src/net/session';
import { idleInput } from '../src/sim/game';
import { physicsReady } from '../src/sim/physics';
import { FakeNet } from './fakenet';
import { sameLuck } from './play';
import { sealed } from './sealing';

vi.mock('../src/net/heir', async (heir) => (await import('./sealing')).watched(heir));

beforeAll(() => physicsReady);
beforeEach(() => void (sameLuck(), vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout', 'Date'] })));
afterEach(() => void vi.useRealTimers());

const FULL = /full/;
const open: Page[] = [];
let count = 0;
/** One page of a browser. The match only just moves: this is about who is in. */
class Page {
  session?: Session;
  reason = '';
  members = 0;
  pack?: string;
  lobby: Lobby;
  readonly id: string;
  constructor(readonly net: FakeNet, readonly name: string, hosting = false, pack?: string) {
    const on: LobbyEvents = {
      members: (list) => { this.members = list.length; },
      start: (s) => { this.session = s; },
      closed: (why) => { this.reason = why; },
      keep: (p) => { this.pack = p; },
    };
    this.lobby = new Lobby('ABCDE', hosting, { name, look: 1 }, on, net.join((this.id = `${name}${++count}`)), `key-${name}`, pack);
    open.push(this);
  }
  get seat() { return this.session?.me; }
  closed = false;
  close(): void { this.closed = true; this.lobby.close('', true); }
  /** The Leave button, as in main.ts: a match that is on can be gone back to. */
  async leave(): Promise<void> {
    this.closed = true;
    const { lobby } = this;
    if (!(await lobby.handOver())) lobby.close('', !!this.session);
  }
}
afterEach(() => { for (const p of open.splice(0)) p.close(); });
function wait(seconds: number): void {
  for (let t = 0; t < seconds; t += 0.25) {
    // A guest is in the match with the first picture of it.
    if (t < 2) for (const p of open) if (p.session instanceof HostSession && !p.closed) for (let i = 0; i < 4; i++) p.session.tick(idleInput());
    vi.advanceTimersByTime(250);
  }
}

const NAMES = ['B', 'C', 'D', 'E', 'F', 'G', 'H'];
function eight(net = new FakeNet()) {
  const host = new Page(net, 'A', true);
  const guests = NAMES.map((n) => new Page(net, n));
  wait(11);
  expect(host.members).toBe(8);
  return { net, host, guests };
}

it('in a match: the ninth hears "full", and whoever reloads on a slow phone gets their own body back', () => {
  const { net, host, guests } = eight();
  host.lobby.start(8);
  wait(1);
  const { seat } = guests[1];
  expect(seat).toBeGreaterThan(0);
  guests[1].close();
  wait(1);
  const ninth = new Page(net, 'I');
  wait(1);
  expect(ninth.reason).toMatch(FULL);
  wait(40);
  const again = new Page(net, 'C');
  wait(1);
  expect([again.reason, again.seat, host.members]).toEqual(['', seat, 8]);
});

it('and so it is while everybody waits for a match', () => {
  const { net, host, guests } = eight();
  guests[1].close();
  guests[4].close();
  wait(1);
  const others = ['I', 'J'].map((n) => new Page(net, n));
  wait(1);
  for (const o of others) expect(o.reason).toMatch(FULL);
  const back = ['C', 'F'].map((n) => new Page(net, n));
  wait(1);
  expect([...back.map((b) => b.reason), host.members]).toEqual(['', '', 8]);
});

it('a place is free again after a minute', () => {
  const { net, host, guests } = eight();
  guests[1].close();
  wait(62);
  const ninth = new Page(net, 'I');
  wait(1);
  expect([ninth.reason, host.members]).toEqual(['', 8]);
  const late = new Page(net, 'C');
  wait(1);
  expect(late.reason).toMatch(FULL);
});

it('whoever presses Leave in a match frees the place at once, for a friend', async () => {
  const { net, host, guests } = eight();
  host.lobby.start(8);
  wait(1);
  await guests[1].leave();
  wait(1);
  const friend = new Page(net, 'I');
  wait(1);
  expect([friend.reason, host.members]).toEqual(['', 8]);
  const back = new Page(net, 'C');
  wait(1);
  expect(back.reason).toMatch(FULL);
});

it('and in the waiting room', async () => {
  const { net, host, guests } = eight();
  await guests[1].leave();
  wait(1);
  const friend = new Page(net, 'I');
  wait(1);
  expect([friend.reason, host.members]).toEqual(['', 8]);
});

it('whoever left a match gets their own body back while there is room', async () => {
  const { net, host, guests } = eight();
  host.lobby.start(8);
  wait(1);
  const { seat } = guests[1];
  await guests[1].leave();
  wait(1);
  const back = new Page(net, 'C');
  wait(1);
  expect([back.reason, back.seat]).toEqual(['', seat]);
});

it('a page that dies without a word keeps its place', () => {
  const { net, host, guests } = eight();
  host.lobby.start(8);
  wait(1);
  net.kill('ABCDE', guests[1].id);
  wait(6);
  expect(host.members).toBe(7);
  const ninth = new Page(net, 'I');
  wait(1);
  expect(ninth.reason).toMatch(FULL);
});

const nobody = { joined() {}, left() {}, told() {}, tossed() {}, failed() {}, host() {} };
it('nobody can give away the place of somebody else', () => {
  const { net, host, guests } = eight();
  const liar = net.join('liar')('ABCDE', false, nobody);
  wait(1);
  const lies = () => { for (const more of [{}, { key: 'key-C' }, { peer: guests[1].id, who: 2 }]) liar.tell(host.id, { t: 'bye', ...more } as never); };
  lies();
  wait(1);
  expect(host.members).toBe(8);
  guests[1].close();
  wait(1);
  lies();
  // A guest with the key of somebody else gives away only their own.
  guests[2].lobby['link'].tell(host.id, { t: 'bye', key: 'key-C' } as never);
  wait(1);
  expect(host.members).toBe(6);
  const [first, second] = ['I', 'J'].map((n) => new Page(net, n));
  wait(1);
  expect(first.reason).toBe('');
  expect(second.reason).toMatch(FULL);
  const back = new Page(net, 'C');
  wait(1);
  expect([back.reason, host.members]).toEqual(['', 8]);
});

it('a late word of the old page does not take the place from the new one', () => {
  const { net, host, guests } = eight();
  const again = new Page(net, 'C');
  wait(1);
  guests[1].lobby['link'].tell(host.id, { t: 'bye' });
  wait(1);
  expect([again.reason, host.members]).toEqual(['', 8]);
});

it('a host who presses Leave frees the place too', async () => {
  const { net, host, guests } = eight();
  host.lobby.start(8);
  wait(3);
  void host.leave();
  // Packing the match takes real time.
  for (let i = 0; i < 100 && !guests.some((g) => g.lobby.hosting && g.members > 6); i++) {
    await sealed();
    vi.advanceTimersByTime(50);
  }
  const heir = guests.find((g) => g.lobby.hosting)!;
  wait(2);
  expect(heir.members).toBe(7);
  const friend = new Page(net, 'I');
  wait(1);
  expect([friend.reason, heir.members]).toEqual(['', 8]);
});

it('whoever only looks in holds no place, under however many names', () => {
  const net = new FakeNet();
  const host = new Page(net, 'A', true);
  for (let i = 0; i < 9; i++) {
    const visit = new Page(net, `spy${i}`);
    wait(1);
    visit.close();
    wait(1);
  }
  const friends = NAMES.map((n) => new Page(net, n));
  wait(1);
  expect([friends.map((f) => f.reason).join(''), host.members]).toEqual(['', 8]);
});

it('a room with places left lets everybody in at once', () => {
  const net = new FakeNet();
  const host = new Page(net, 'A', true);
  const guests = NAMES.slice(0, 5).map((n) => new Page(net, n));
  wait(11);
  guests[1].close();
  wait(1);
  const other = new Page(net, 'I');
  wait(1);
  expect([other.reason, host.members]).toEqual(['', 6]);
});

it('a host who reloads keeps the places of all seven', async () => {
  const { net, host, guests } = eight();
  host.lobby.start(8);
  wait(3);
  const { pack } = host;
  net.deaf = true;
  host.close();
  const again = new Page(net, 'A', true, pack);
  await Promise.resolve();
  net.deaf = false;
  const ninth = new Page(net, 'I');
  wait(1);
  expect(ninth.reason).toMatch(FULL);
  for (const g of guests) g.close();
  const back = NAMES.map((n) => new Page(net, n));
  wait(1);
  expect([...back.map((b) => b.reason), again.members]).toEqual([...NAMES.map(() => ''), 8]);
});

it('a friend who takes the room over keeps a place for the one who hosted it', async () => {
  const { net, host, guests } = eight();
  host.lobby.start(8);
  wait(3);
  const { pack } = host;
  net.deaf = true;
  for (const p of [host, ...guests]) p.close();
  const heir = new Page(net, 'B', true, pack);
  await Promise.resolve();
  net.deaf = false;
  const others = NAMES.slice(1).map((n) => new Page(net, n));
  wait(1);
  expect(heir.members).toBe(7);
  const ninth = new Page(net, 'I');
  wait(1);
  expect(ninth.reason).toMatch(FULL);
  const back = new Page(net, 'A');
  wait(1);
  expect([...others, back].map((p) => p.reason).join('')).toBe('');
  expect(heir.members).toBe(8);
});

it('whoever was sent away keeps no place', () => {
  const { host, guests } = eight();
  host.lobby.start(8);
  wait(1);
  host.lobby.remove(2);
  wait(1);
  expect(guests[1].reason).toMatch(FULL);
  expect(JSON.parse(host.lobby.pack()!).held).toEqual(['key-A']);
});

it.each([false, true])('a friend waiting for the next match keeps their room place through a host reload (shut %s)', async (shut) => {
  const net = new FakeNet();
  const host = new Page(net, 'A', true);
  const playing = NAMES.slice(0, 6).map((n) => new Page(net, n));
  wait(1);
  host.lobby.start(7);
  wait(1);
  const waiting = new Page(net, 'H');
  wait(11);
  expect([host.members, waiting.seat]).toEqual([8, undefined]);
  host.lobby.shut = shut;
  const pack = host.lobby.pack();
  for (const p of [host, ...playing, waiting]) p.close();
  const again = new Page(net, 'A', true, pack);
  await Promise.resolve();
  const back = playing.map((p) => new Page(net, p.name));
  wait(1);
  // Only the players need to be back for the match to continue.
  expect(again.lobby.awaited).toBe('');
  const ninth = new Page(net, 'I');
  wait(1);
  expect(ninth.reason).toMatch(FULL);
  const last = new Page(net, waiting.name);
  wait(1);
  expect([last.reason, last.seat, again.members]).toEqual(['', undefined, 8]);
  expect(back.every((p) => p.seat !== undefined)).toBe(true);
});

it('a host leaving a waiting room hands it to a friend even when the last word is delayed', async () => {
  const net = new FakeNet({ delay: 75, jitter: 100 });
  const host = new Page(net, 'A', true);
  const friend = new Page(net, 'B');
  wait(2);
  expect(host.members).toBe(2);
  host.lobby['turns'].took('key-B');
  const left = host.leave();
  // The old host waits a moment so that its last word gets through.
  await vi.advanceTimersByTimeAsync(2000);
  await left;
  wait(2);
  expect([friend.reason, friend.lobby.hosting]).toEqual(['', true]);
  // Whoever was the killer before still waits for another turn.
  expect(friend.lobby['turns'].saved).toBe('["key-B"]');
  const next = new Page(net, 'C');
  wait(2);
  expect([next.reason, next.members, friend.members]).toEqual(['', 2, 2]);
});

it('a delayed Leave frees a place in a full room', async () => {
  const { net, guests } = eight(new FakeNet({ delay: 75, jitter: 100 }));
  await guests[1].leave();
  wait(2);
  const friend = new Page(net, 'I');
  wait(2);
  expect([friend.reason, friend.members]).toEqual(['', 8]);
});
