/** Whoever came with the new page while friends still play on the old one gets in once the host is back, however long that takes and whatever got lost. */
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import type { Connect } from '../src/net/link';
import { Lobby, type LobbyEvents } from '../src/net/lobby';
import { BUILD } from '../src/net/newpage';
import type { Session } from '../src/net/session';
import { TICK, idleInput } from '../src/sim/game';
import { physicsReady } from '../src/sim/physics';
import { FakeNet, tickAlone } from './fakenet';
import { sameLuck } from './play';
import { sealed } from './sealing';

vi.mock('../src/net/heir', async (heir) => (await import('./sealing')).watched(heir));
beforeAll(() => physicsReady);
beforeEach(() => void (sameLuck(), vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout', 'Date'] })));
afterEach(() => void vi.useRealTimers());

/** A page of one version. All tests share one build, so what it says of itself is changed on the way. */
class Page {
  lobby?: Lobby;
  session?: Session;
  pack?: string;
  names: string[] = [];
  reason = '';
  owns: boolean;
  waits = 0;
  other?: string;
  private count = 0;
  /** Asked for each message on its way in: true, and it is lost. */
  lose: (message: any) => boolean = () => false;
  loseProof = () => false;
  constructor(readonly net: FakeNet, readonly name: string, hosting: boolean, public build: string) {
    this.owns = hosting;
    this.open();
  }
  private line: Connect = (code, hosting, on) => {
    const link = this.net.join(`${this.name}${++this.count}`)(code, hosting, {
      ...on,
      host: (peer) => { if (!this.loseProof()) on.host(peer); },
      told: (peer, m: any) => { if (!this.lose(m)) on.told(peer, m?.t === 'hello' ? { ...m, build: m.build === this.build ? BUILD : 'another' } : m); },
    });
    return { ...link, tell: (peer, m: any) => link.tell(peer, m.t === 'hello' || (m.t === 'old' && m.build) ? { ...m, build: this.build } : m) };
  };
  open(): void {
    this.session = undefined;
    const on: LobbyEvents = {
      members: (list, playing) => { this.names = list.map((m) => m.name); if (!playing && !this.lobby?.hosting) this.session = undefined; },
      start: (s) => { this.session = s; }, closed: (why) => { this.reason = why; this.session = undefined; },
      keep: (pack) => { this.pack = pack; }, moved: (mine) => { this.owns = mine; }, waiting: () => { this.waits++; }, other: (playing, _, build) => { if (playing) this.other = build; },
    };
    this.lobby = new Lobby('ABCDE', this.owns, { name: this.name, look: 1 }, on, this.line, `key-${this.name}`, this.owns ? this.pack : undefined);
  }
  away(): void { this.lobby?.close('', true); this.lobby = this.session = undefined; }
  tick(): void {
    if (this.session && (this.lobby?.hosting || !this.lobby?.awaited)) { tickAlone(this.session, idleInput()); this.session.frame(1); }
  }
}
async function flow(all: Page[], seconds: number, until?: () => unknown): Promise<number> {
  for (let t = 0; t < seconds; t += 0.25) {
    if (until?.()) return t;
    for (let i = 0; i < 0.25; i += TICK) { for (const p of all) p.tick(); vi.advanceTimersByTime(TICK * 1000); }
    await sealed();
  }
  return seconds;
}
/** After so many seconds Cat is in the room with Ann, or -1. */
const comesIn = async (all: Page[], cat: Page, most: number) => { const s = await flow(all, most, () => cat.names.includes('Cat')); return s < most ? s : -1; };
/** Two in a match on the old page, a third with the new one. The match ends, and both go for the new page. */
async function evening() {
  const net = new FakeNet({ delay: 40, jitter: 30 });
  const ann = new Page(net, 'Ann', true, 'old'), ben = new Page(net, 'Ben', false, 'old');
  await flow([ann, ben], 1);
  ann.lobby!.start(5);
  await flow([ann, ben], 1);
  const cat = new Page(net, 'Cat', false, 'new'), all = [ann, ben, cat];
  await flow(all, 4);
  const w = ann.session as any;
  w.game.world.phase = 'over';
  await flow(all, 2);
  ann.lobby!.finish();
  ben.lobby!.finish();
  await flow(all, 0.5);
  return { net, ann, ben, cat, all };
}
const renew = (p: Page) => { p.build = 'new'; p.open(); };

it('the host needs a minute for the new page: the friend waits, and is in at once', async () => {
  const { ann, ben, cat, all } = await evening();
  ann.away();
  await flow(all, 2);
  ben.away();
  await flow(all, 20);
  renew(ben);
  await flow(all, 40);
  expect([cat.reason, cat.names]).toEqual(['', []]);
  // The words on the screen say so, and not that a match is on.
  expect(cat.waits).toBeGreaterThan(0);
  renew(ann);
  const took = await comesIn(all, cat, 12);
  expect(took).toBeGreaterThanOrEqual(0);
  expect(took).toBeLessThan(5);
});
it('a host who never comes back is not waited for all evening', async () => {
  const { ann, ben, cat, all } = await evening();
  ann.away();
  ben.away();
  for (let i = 0; i < 190 && !cat.reason; i++) await flow(all, 1);
  expect(cat.reason).toMatch(/host left/);
});
it.each(['hello', 'lobby', 'proof'])('one lost word (%s) costs ten seconds at most', async (what) => {
  const { ann, ben, cat, all } = await evening();
  ann.away();
  ben.away();
  await flow(all, 5);
  let left = 1;
  const once = (is: boolean) => is && left-- > 0;
  renew(ben);
  renew(ann);
  if (what === 'hello') ann.lose = (m) => once(m.t === 'hello' && m.member.name === 'Cat');
  if (what === 'lobby') cat.lose = (m) => once(m.t === 'lobby');
  if (what === 'proof') cat.loseProof = () => once(true);
  const took = await comesIn(all, cat, 20);
  expect(left).toBeLessThan(1);
  expect(took).toBeGreaterThanOrEqual(0);
  expect(took).toBeLessThan(10);
});
it('whoever hosted for a moment and gave the room back is not the only one asked', async () => {
  const { net, ann, ben, cat, all } = await evening();
  ann.away();
  ben.away();
  await flow(all, 5);
  // Ann's page is back, and does not hear the question. Then somebody proves to host who says nothing any more.
  let left = 1;
  renew(ann);
  ann.lose = (m) => m.t === 'hello' && left-- > 0;
  await flow(all, 0.4);
  const deaf = { joined() {}, host() {}, left() {}, told() {}, tossed() {}, failed() {} };
  const link = net.join('Ben9')('ABCDE', true, deaf);
  const took = await comesIn(all, cat, 20);
  expect(left).toBeLessThan(1);
  expect(took).toBeGreaterThanOrEqual(0);
  expect(took).toBeLessThan(10);
  link.close();
});

it('a release while the maker is away identifies the page needed to get their own seat back', async () => {
  const net = new FakeNet({ delay: 20 });
  const maker = new Page(net, 'Maker', true, 'old');
  const friends = ['One', 'Two', 'Three'].map((name) => new Page(net, name, false, 'old'));
  const all = [maker, ...friends];
  await flow(all, 1);
  maker.lobby!.start(5);
  await flow(all, 1);
  const seat = maker.session!.me;
  const leaving = maker.lobby!.handOver();
  await flow(friends, 2);
  expect(await leaving).toBe(true);
  const heir = friends.find((p) => p.owns)!;
  for (const p of friends) if (p !== heir) {
    await p.lobby!.handOver();
    p.away();
  }
  vi.advanceTimersByTime(28000);
  renew(maker);
  await flow([heir, maker], 1);
  expect(maker.session).toBeUndefined();
  expect(maker.other).toBe('old');
  maker.away();
  maker.build = maker.other!;
  maker.open();
  await flow([heir, maker], 1);
  expect(maker.session?.me).toBe(seat);
});
