/**
 * The way of ENTER, through the real step of the page (`run` in main.ts): the pages are up, ENTER is pressed, the host hears of it, and the
 * match begins. Once the page's clock stood while its pages were open, and nobody was ever ready.
 */
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { Lobby, type LobbyEvents } from '../src/net/lobby';
import type { HostSession, Session } from '../src/net/session';
import { Pace } from '../src/pace';
import { idleInput } from '../src/sim/game';
import { setMovable } from '../src/sim/island';
import { physicsReady } from '../src/sim/physics';
import { propSolids } from '../src/sim/props';
import main from '../src/main.ts?raw';
import { FakeNet } from './fakenet';
import { sameLuck } from './play';

const opened = vi.hoisted(() => [] as (() => void)[]);
vi.mock('../src/start/pages', () => ({ pages: { open: (_w: unknown, _me: number, go: () => void) => void opened.push(go), sent() {}, close() {} } }));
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
  constructor(net: FakeNet, name: string, hosting: boolean) {
    const on: LobbyEvents = {
      members() {}, closed() {}, waiting() {}, keep() {},
      start: (s) => {
        this.session = s;
        if (this.ready.begin(s as HostSession, false)) this.go = opened.at(-1)!;
      },
    };
    this.lobby = new Lobby('ABCDE', hosting, { name, look: 1 }, on, net.join(name), `key-${name}`);
    const me = this;
    const nothing = { hold: (keys: unknown) => keys, read: () => idleInput(), uses() {}, press() {} };
    this.step = build({
      get session() { return me.session; }, get lobby() { return me.lobby; }, ready: this.ready, pace: new Pace(), idleInput,
      playing: true, finished: false, loading: false, studio: {}, ending: undefined, $: box, offerEnd() {}, observe() {},
      opening: nothing, controls: { ...nothing, yaw: 0 }, diary: { ...nothing }, interact: nothing,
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
