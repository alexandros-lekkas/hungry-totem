/** Two matches ran for a while, and one has ended: whoever reads its results talks with those who read them too, and those who still play hear nothing of it. Once it is over for all, all talk with all. */
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import type { HostSession } from '../src/net/session';
import { physicsReady } from '../src/sim/physics';
import { Voice, hears, sends } from '../src/voice';
import { sameLuck } from './play';
import { flow, match, type Tab } from './slowline';

vi.mock('../src/net/heir', async (heir) => (await import('./sealing')).watched(heir));
beforeAll(() => physicsReady);
beforeEach(() => void (sameLuck(), vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout', 'Date'] })));
let open: Tab[] = [];
afterEach(() => { for (const b of open.splice(0)) b.lobby.close('', true); vi.useRealTimers(); });

const says = { on: true, muted: false };
/** The rules of voice.ts, each by what that page knows. */
function mouth(b: Tab) {
  const friends = new Map(b.lobby.who.filter((w) => w.name !== b.name).map((w) => [w.name, { id: w.peer, name: w.name, seat: -1, known: false, says }]));
  const voice = Object.assign(Object.create(Voice.prototype), { friends, silencedNames: new Set(), gathered: -Infinity, parts: { around: () => ({ lobby: b.lobby, session: b.session, playing: true }) } });
  voice.meet(b.lobby, b.session);
  return voice as { friends: typeof friends; seat: number; ground?: Parameters<typeof hears>[2]; seatOf(f: unknown): number };
}
/** Who gets a voice, though everybody stands close together. First letters: AB is A heard by B. */
function talk(all: Tab[]): string {
  for (const b of all) for (const p of b.session?.world.players ?? []) if (p.status === 'up') Object.assign(p, { x: p.id * 0.5, z: 0, y: 0 });
  return all.flatMap((from) => all.filter((to) => to !== from && (() => {
    const [a, b] = [mouth(from), mouth(to)], [f, g] = [a.friends.get(to.name), b.friends.get(from.name)];
    return !!f && !!g && sends({ ...says, mic: true, seat: a.seat }, { says, known: f.known, seat: a.seatOf(f) }, a.ground) && hears(b.seat, b.seatOf(g), b.ground) !== 'no';
  })()).map((to) => from.name[0] + to.name[0])).sort().join(' ');
}
const everybody = (all: Tab[]) => all.flatMap((a) => all.filter((b) => b !== a).map((b) => a.name[0] + b.name[0])).sort().join(' ');
const PARTED = 'BC BD CB CD DB DC EH HE';

/** Host and E have read how it ended. B, C and D play on, and all are in one room again. */
async function parted() {
  const m = await match(4);
  open = m.all;
  expect(talk(m.all)).toBe(everybody(m.all));
  for (const b of m.g.slice(0, 3)) m.net.lose('Host', b.name, 20);
  await flow(m.all, 18);
  (m.host.session as HostSession).game.world.phase = 'over';
  await flow(m.all, 9);
  return { ...m, next: m.all.find((b) => b.runs)! };
}

it('two at the results talk with each other, three play on, and nothing goes from one to the other', async () => {
  const { all, next } = await parted();
  expect(talk(all)).toBe(PARTED);
  // Also long after.
  await flow(all, 5);
  expect(talk(all)).toBe(PARTED);
  // Over for all: within a second everybody hears everybody.
  (next.session as HostSession).game.world.phase = 'over';
  await flow(all, 1);
  expect(talk(all)).toBe(everybody(all));
});

it('in the next match as always', async () => {
  const { all, next } = await parted();
  next.lobby.start(5);
  await flow(all, 2);
  expect(talk(all)).toBe(everybody(all));
});

it('and nobody stays mute when not another word comes of that match', async () => {
  const { net, all, host } = await parted();
  const { readers } = host.lobby;
  expect(readers?.size).toBe(2);
  // Everything from the others is lost, and no line breaks.
  for (const b of ['B', 'C', 'D']) net.stall.set(b, performance.now() + 1e6);
  vi.advanceTimersByTime(61000);
  expect(host.lobby.readers).toBeUndefined();
  net.stall.clear();
  void all;
});
