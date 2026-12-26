/**
 * The way of ENTER, through the real step of the page (`run` in main.ts): the pages are up, ENTER is pressed, the host hears of it, and the
 * match begins. Once the page's clock stood while its pages were open, and nobody was ever ready.
 */
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { Lobby, type LobbyEvents } from '../src/net/lobby';
import type { HostSession, Session } from '../src/net/session';
import { Doze } from '../src/doze';
import { Pace } from '../src/pace';
import { Game, REVEAL_TIME, idleInput, type World } from '../src/sim/game';
import { setMovable } from '../src/sim/island';
import { physicsReady } from '../src/sim/physics';
import { propSolids } from '../src/sim/props';
import main from '../src/main.ts?raw';
import { FakeNet } from './fakenet';
import { run, sameLuck } from './play';
import { sealed } from './sealing';

vi.mock('../src/net/heir', async (heir) => (await import('./sealing')).watched(heir));
const opened = vi.hoisted(() => [] as (() => void)[]);
const roles = vi.hoisted(() => [] as string[]);
vi.mock('../src/start/pages', () => ({ pages: { open: (w: World, me: number, go: () => void) => { roles.push(w.players[me].role); opened.push(go); }, sent() {}, close() {}, time() {} } }));
vi.mock('../src/screens', () => ({ facePicture: () => ({}) }));
const box = (): unknown => Object.assign({ hidden: false, className: '', style: {}, classList: { contains: () => false }, parentElement: undefined as unknown }, { setAttribute() {}, remove() {}, append(...all: { parentElement?: unknown }[]) { for (const one of all) one.parentElement = this; }, replaceChildren() {} });
vi.stubGlobal('document', { createElement: box, getElementById: box, querySelector: () => null, hidden: false });
vi.stubGlobal('sessionStorage', undefined);
const { Ready } = await import('../src/start/ready');

type Run = (now: number) => void;
let build: (page: Record<string, unknown>) => Run;
beforeAll(async () => {
  await physicsReady;
  const from = main.indexOf('function run(now: number): void {');
  // By name only: its types would bring in all of Node's.
  const { transformWithOxc } = await import('vite' as string);
  const { code } = await transformWithOxc(main.slice(from, main.indexOf('\n}\n', from) + 2), 'run.ts');
  // Everything it reaches for that is not named here is nothing at all.
  build = (page) => new Function('page', `with (page) { let clock = performance.now(), still = 0; ${code}; return run; }`)(new Proxy(page, { has: (_, key) => typeof key === 'string' && !(key in globalThis && !(key in page)) && !['clock', 'still', 'run'].includes(key) })) as Run;
});
beforeEach(() => void (sameLuck(), opened.splice(0), vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout', 'Date'] })));
afterEach(() => void vi.useRealTimers());

/** A browser with its room, its pages and the real step of main.ts. */
class Page {
  session?: Session;
  ready = new Ready();
  lobby: Lobby;
  step: Run;
  go = () => {};
  pack?: string;
  constructor(net: FakeNet, name: string, hosting: boolean, pack?: string) {
    const on: LobbyEvents = {
      members() {}, closed() {}, waiting() {}, keep: (p) => { this.pack = p; },
      start: (s) => {
        this.session = s;
        if (this.ready.begin(s as HostSession, false)) this.go = opened.at(-1)!;
      },
    };
    this.lobby = new Lobby('ABCDE', hosting, { name, look: 1 }, on, net.join(name), `key-${name}`, pack);
    const me = this;
    const nothing = { hold: (keys: unknown) => keys, read: () => idleInput(), uses() {}, press() {} };
    this.step = build({
      get session() { return me.session; }, get lobby() { return me.lobby; }, ready: this.ready, pace: new Pace(), idleInput,
      playing: true, finished: false, loading: false, studio: {}, ending: undefined, $: box, offerEnd() {}, observe() {},
      opening: nothing, controls: { ...nothing, yaw: 0 }, diary: { ...nothing }, interact: nothing, doze: new Doze(),
    });
  }
  tick(): void {
    if (!this.session) return;
    if (this.lobby.hosting) setMovable(propSolids((this.session as HostSession).game.world.props));
    this.step(performance.now());
    this.session.frame(1);
    this.ready.update(this.session.world, this.session.me);
  }
}
/** The same, with time to seal and open. */
const flow = async (all: Page[], seconds: number) => { for (let t = 0; t < seconds; t += 0.25) { pass(all, 0.25); await sealed(); } };
const pass = (all: Page[], seconds: number) => { for (let t = 0; t < seconds; t += 1 / 60) { vi.advanceTimersByTime(1000 / 60); for (const p of all) p.tick(); } };

it('ENTER on the pages reaches the host, and the match begins on both screens', () => {
  const net = new FakeNet({ delay: 20, jitter: 10 });
  const host = new Page(net, 'Host', true), guest = new Page(net, 'Guest', false), all = [host, guest];
  pass(all, 1);
  host.lobby.start(4);
  pass(all, 6);
  const { world } = (host.session as HostSession).game;
  const here = () => world.players.filter((p) => !p.bot).map((p) => p.here);
  expect([host.ready.open, guest.ready.open, ...here()]).toEqual([true, true, false, false]);
  guest.go();
  pass(all, 0.5);
  expect(world.players.find((p) => p.name === 'Guest')!.here).toBe(true);
  expect([world.phase, guest.session!.world.phase]).toEqual(['reveal', 'reveal']);
  host.go();
  pass(all, 0.5);
  expect([world.phase, guest.session!.world.phase]).toEqual(['play', 'play']);
  expect([host.ready.open, guest.ready.open]).toEqual([false, false]);
});

it('begins by itself after 25 seconds, for a killer and a survivor at the same moment, and not in a page nobody sees', () => {
  const net = new FakeNet({ delay: 20, jitter: 10 });
  const host = new Page(net, 'Host', true), guest = new Page(net, 'Guest', false), all = [host, guest];
  pass(all, 1);
  host.lobby.start(4);
  pass(all, 22);
  const { world } = (host.session as HostSession).game;
  expect([world.phase, host.ready.pressed, guest.ready.pressed]).toEqual(['reveal', false, false]);
  pass(all, 5);
  expect([world.phase, guest.session!.world.phase]).toEqual(['play', 'play']);
  const [mine, his] = [new Ready(), new Ready()];
  const lone = (role: 'killer' | 'survivor') => new Game([{ name: 'P', bot: false, look: 1, wants: role }, { name: 'B', bot: true, look: 2 }], 3).world;
  const worlds = [lone('killer'), lone('survivor')];
  [mine, his].forEach((r, i) => r.begin({ match: 8 + i, me: 0, world: worlds[i] }, false));
  const look = (seconds: number) => { for (let t = 0; t < seconds; t += 0.1) { vi.advanceTimersByTime(100); [mine, his].forEach((r, i) => r.update(worlds[i], 0)); } return [mine.pressed, his.pressed]; };
  (document as { hidden: boolean }).hidden = true;
  expect(look(40)).toEqual([false, false]);
  (document as { hidden: boolean }).hidden = false;
  expect(look(24)).toEqual([false, false]);
  expect(look(1.3)).toEqual([true, true]);
});

it('a host who opens the page anew while others read waits for them to find back, 20 seconds long', async () => {
  const net = new FakeNet({ delay: 20, jitter: 10 });
  const host = new Page(net, 'Host', true), guest = new Page(net, 'Guest', false);
  await flow([host, guest], 1);
  host.lobby.start(4);
  await flow([host, guest], 6);
  const { pack } = host;
  host.lobby.close('', true);
  // The friend's line is slow: nothing comes from there.
  guest.lobby.close('', true);
  const again = new Page(net, 'Host', true, pack);
  // First it looks whether somebody else runs the match by now.
  for (let i = 0; i < 20 && !again.session; i++) await flow([again], 0.5);
  const { world } = (again.session as HostSession).game;
  // Whoever has read it once does not read it again.
  again.ready.close();
  await flow([again], 15);
  expect(world.phase).toBe('reveal');
  await flow([again], 10);
  expect(world.phase).toBe('play');
});

it('a friend who opens the page anew while others read is back at once, and ready', async () => {
  const net = new FakeNet({ delay: 20, jitter: 10 });
  const host = new Page(net, 'Host', true), guest = new Page(net, 'Guest', false);
  await flow([host, guest], 1);
  host.lobby.start(4);
  await flow([host, guest], 6);
  guest.lobby.close('', true);
  const again = new Page(net, 'Guest', false);
  let t = 0;
  for (; t < 30 && !again.session; t += 0.25) await flow([host, again], 0.25);
  expect(t).toBeLessThan(8);
  again.ready.close();
  await flow([host, again], 1);
  const { world } = (host.session as HostSession).game;
  expect(world.phase).toBe('reveal');
  expect(world.players.find((p) => p.name === 'Guest')).toMatchObject({ bot: false, here: true });
  host.go();
  await flow([host, again], 0.5);
  expect(world.phase).toBe('play');
});

it('whoever takes over and is somebody else then reads the right page, and nobody waits twice', () => {
  const game = () => new Game([0, 1, 2].map((look) => ({ name: `P${look}`, bot: false, look, wants: look ? 'survivor' as const : 'killer' as const })), 3);
  const before = game().world, after = game();
  before.players[1].role = 'traitor';
  const ready = new Ready();
  let turned = 0;
  ready.turned = () => void turned++;
  roles.splice(0);
  expect(ready.begin({ match: 7, me: 1, world: before }, false)).toBe(true);
  for (let t = 0; t < 60; t += 0.1) { vi.advanceTimersByTime(100); ready.update(before, 1); }
  expect([roles, turned]).toEqual([['traitor'], 0]);
  ready.hand({ match: 7, game: after });
  ready.update(after.world, 1);
  ready.update(after.world, 1);
  expect([roles, turned, ready.open]).toEqual([['traitor', 'survivor'], 1, true]);
  // 60 of the 75 seconds are gone.
  const nobody = () => ({ here: false });
  run(after, 14, nobody);
  expect(after.world.phase).toBe('reveal');
  run(after, 1.5 + REVEAL_TIME, nobody);
  expect(after.world.phase).toBe('play');
});
