/** Invite on the last page after a match. The page of paper is that of menus.test.ts. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import page from '../index.html?raw';

/** Answers to everything and does nothing. */
const { dumb, now } = vi.hoisted(() => {
  const dumb = (own: object = {}): any => new Proxy(Object.assign(() => undefined, own), {
    get: (t: any, k) => (k in t ? t[k] : k === 'then' || typeof k === 'symbol' ? undefined : (t[k] = dumb())),
    apply: () => undefined,
  });
  return { dumb, now: { taught: true, lessons: 0, open: undefined as undefined | ((card: object) => void), built: [] as (() => void)[], played: [] as unknown[], locked: false, rooms: [] as any[], wheel: false, board: false } };
});
const $ = (id: string) => document.getElementById(id) as any;

vi.mock('../src/hud', () => ({ $: (id: string) => document.getElementById(id), Hud: class { constructor() { return dumb(); } } }));
vi.mock('../src/audio', () => ({ Sound: class { constructor() { return dumb(); } } }));
vi.mock('../src/render/view', () => ({ View: class { constructor() { return dumb({ begin: async (world: unknown) => void now.played.push(world) }); } } }));
vi.mock('../src/render/stage', () => ({ Stage: class { constructor() { return dumb({ ready: new Promise<void>((done) => ((now as any).drawn = done)) }); } } }));
vi.mock('../src/render/portrait', () => ({ Portrait: class { constructor() { return dumb({ begin: async () => undefined }); } } }));
vi.mock('../src/render/person', () => ({ lookKey: () => '' }));
vi.mock('../src/render/motion', () => ({ heard: () => undefined }));
vi.mock('../src/render/quality', () => ({ PLAIN: false, ULTRA: false, SOFT: /none/, quality: { swap: false, unsure: false, turn() {}, skips: () => false } }));
vi.mock('../src/render/tools', () => ({ tools: {} }));
vi.mock('../src/render/warm', () => ({ breathe: async () => undefined, rest: async () => undefined, gently: () => undefined, within: (_: number, work: Promise<unknown>) => work, share: () => 1e9 }));
for (const [file, name] of [['render/hunter', 'Hunter'], ['render/interact', 'Interact'], ['render/weight', 'Bargain'], ['react', 'Reactions'], ['voice', 'Voice'], ['away', 'Away'], ['diary', 'Diary'], ['whole', 'Whole'], ['whatsnew', 'WhatsNew'], ['reel/door', 'Door']])
  vi.doMock(`../src/${file}`, () => ({ [name]: class { constructor() { return dumb({ on: false }); } } }));
vi.mock('../src/net/open', () => ({ watchRooms: () => () => undefined, showRoom: () => undefined }));
vi.mock('../src/kept', () => ({}));
vi.mock('../src/carry', () => ({ HOME: false }));
vi.mock('three-speedrun', async (real) => ({ ...(await real<object>()), startTicker: () => undefined }));
vi.mock('../src/padmenu', () => ({ padMenu: () => undefined }));
vi.mock('../src/phone', () => ({ codeIn: () => '', mindBack: () => undefined, watchPhone: () => undefined }));
vi.mock('../src/ui', () => ({ icon: () => '', shake: () => undefined, slots: () => dumb(), deeper: () => undefined, beside: () => undefined }));
vi.mock('../src/show/show', () => ({ ShowTime: class { constructor() { return dumb(); } } }));
vi.mock('../src/school', () => ({ fillSchool: (_: unknown, open: (card: object) => void) => void (now.open = open) }));
vi.mock('../src/tutorial', () => ({ Tutorial: class { static get seen() { return now.taught; } constructor() { return dumb({ takeEvents: () => [], watch: undefined }); } } }));
vi.mock('../src/screens', () => ({ LOOKS: 8, SEATS: 5, callOf: (m?: { name: string }) => (m?.name && m.name !== 'Tourist' ? m.name : 'the host'), fillWhom: (m?: { name: string }) => { document.getElementById('whom')!.textContent = m ? `Waiting for ${m.name === 'Tourist' ? 'the host' : m.name}` : ''; }, ...Object.fromEntries(['fillBots', 'fillKeys', 'fillRoom', 'fitName', 'hangNames', 'hangSigns', 'showResults', 'watchSelf'].map((n) => [n, () => undefined])) }));
vi.mock('../src/input', () => ({ Controls: class { constructor() { return (now as any).controls = dumb({ armed: false, lay(this: any) { this.armed = false; }, read: () => ({}), touch: true, lock: async () => void (now.locked = true), unlock: () => void (now.locked = false), get active() { return now.locked; } }); } } }));
vi.mock('../src/settings-board', () => ({ SettingsBoard: class { constructor() { return dumb({ open: () => void (now.board = true), close: (...how: unknown[]) => { now.board = false; (now as any).close?.(...how); } }); } } }));
vi.mock('../src/emotes', () => ({ Emoting: class { constructor() { return dumb({ close: () => void (now.wheel = false) }); } } }));
// The card comes at once and covers whatever is there, as in loading.ts.
vi.mock('../src/loading', () => ({ Loading: class { constructor() { return dumb({ begin: () => void (document.getElementById('card')!.hidden = false), read: async () => undefined }); } } }));
vi.mock('../src/net/session', () => ({ GuestSession: class {}, HostSession: class { game = { world: { phase: 'play', time: 0 } }; world = { players: [{ role: 'survivor', aim: 0 }], killerLook: 'clown' }; me = 0; mayCallOff = true; crowd = false; kegs() { return this; } nooses() {} soften() {} takeEvents() { return []; } frame() {} end() {} teach() { now.lessons++; return this; } } }));
vi.mock('../src/net/lobby', async (real) => ({ ...(await real<object>()), codeReady: Promise.resolve(), newCode: () => 'MAKER', Lobby: class { who = []; me = 0; constructor(readonly code: string, public hosting: boolean, _me: unknown, readonly on: any) { now.rooms.push(this); } close() {} choose() {} prepare() {} change() {} start() {} ahead() { return [1, 1]; } handOver() { return Promise.resolve(false); } } }));
// An island is there when the test says so.
// The real one as it stands at that moment: buildIsland() replaces its lists.
vi.mock('../src/sim/island', async (real) => { const island = await real<any>(); const seen = { prepareIsland: () => new Promise<void>((done) => now.built.push(done)) }; for (const k of Object.keys(island)) if (k !== 'prepareIsland') Object.defineProperty(seen, k, { enumerable: true, get: () => island[k] }); return seen; });

const box = () => { const kept = new Map<string, string>(); return { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) }; };
/** The page gets its turns and 60 pretend milliseconds, however busy the machine is. */
const soon = async () => {
  for (let i = 0; i < 12; i++) {
    await vi.dynamicImportSettled();
    await new Promise((done) => (globalThis as any).setImmediate(done));
    await vi.advanceTimersByTimeAsync(5);
  }
};
afterEach(() => void vi.useRealTimers());
const press = async (id: string) => { $(id).onclick(); await soon(); };
let heard: Record<string, ((e?: unknown) => void)[]>;
let roles: any[];
/** Which of the things that cover the screen are up. */
const up = () => ['menu', 'lobby', 'card', 'pause', 'end'].filter((id) => !$(id).hidden);

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  vi.resetModules();
  Object.assign(now, { taught: true, lessons: 0, open: undefined, built: [], played: [], locked: false, rooms: [] });
  heard = {};
  const all = new Map<string, any>();
  const thing = (id = '') => dumb({
    id, hidden: new RegExp(`id="${id}"[^>]* hidden`).test(page), value: '', textContent: '', innerHTML: '', dataset: {}, children: [], style: dumb(),
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, addEventListener() {}, querySelectorAll: () => [], querySelector: () => dumb(), matches: () => false,
  });
  roles = ['survivor', 'killer'].map((role) => Object.assign(thing(), { dataset: { role } }));
  const doc = { body: thing(), getElementById: (id: string) => all.get(id) ?? all.set(id, thing(id)).get(id), querySelector: () => null, querySelectorAll: (q: string) => (q === '[data-role]' ? roles : []), addEventListener() {}, createElement: () => thing(), hasFocus: () => true };
  const stubs = {
    document: doc, location: { search: '', hash: '', origin: 'http://x', pathname: '/' }, history: { state: null, replaceState() {} },
    localStorage: box(), sessionStorage: box(), matchMedia: () => ({ matches: true, addEventListener() {} }), requestAnimationFrame: (f: () => void) => (f.name === 'draw' ? (((now as any).draw = f), 0) : setTimeout(f, 0)),
    addEventListener: (what: string, f: () => void) => void (heard[what] ??= []).push(f),
    removeEventListener: (what: string, f: () => void) => { heard[what] = (heard[what] ?? []).filter((listener) => listener !== f); },
    innerWidth: 800, innerHeight: 400, Worker: class { terminate() {} }, window: globalThis,
    // The page of the test before would go on ticking, and write over this one.
    setInterval: () => 0,
  };
  for (const [name, value] of Object.entries(stubs)) vi.stubGlobal(name, value);
  localStorage.setItem('name', 'Ann');
  localStorage.setItem('practised', '3');
  await import('../src/main');
  await soon();
});

const practise = async () => { void roles[0].onclick(); await soon(); expect(now.built.length).toBe(1); };
/** A match waits for the physics engine too, and compiling it takes as long as a busy machine likes. */
const built = async () => { now.built.forEach((f) => f()); await (await import('../src/sim/physics')).physicsReady; await soon(); await soon(); };

/** A match that is over at the next picture. */
const over = async () => {
  const { HostSession } = await import('../src/net/session') as any;
  const { Game } = await import('../src/sim/game');
  const game = new Game([{ name: 'Ann', look: 0, bot: false }, { name: 'Ben', look: 1, bot: true }] as any, 5);
  game.world.phase = 'over';
  return Object.assign(new HostSession(), { game, world: game.world, me: 0, tick() {} });
};
const picture = async () => { (now as any).draw(performance.now() + 50); await soon(); };
/** The links that were copied. */
const copies = () => {
  const sent: string[] = [];
  vi.stubGlobal('navigator', { clipboard: { writeText: async (url: string) => void sent.push(url) } });
  return sent;
};
const people = (n: number) => Array.from({ length: n }, (_, i) => ({ name: `P${i}`, look: i }));

it('after a match with friends it sends the link of their room, and nobody leaves the page', async () => {
  const sent = copies();
  await press('host'); await press('make');
  const room = now.rooms.at(-1);
  room.on.start(await over());
  await soon();
  await picture();
  expect($('end').hidden).toBe(false);
  expect($('more').hidden).toBe(false);
  await press('more');
  expect([sent, $('end').hidden, now.rooms.length]).toEqual([['http://x/#MAKER'], false, 1]);
});

it('only while there is room for one more', async () => {
  await press('host'); await press('make');
  const room = now.rooms.at(-1);
  room.on.start(await over());
  await soon();
  await picture();
  const seen = (n: number) => { room.who = people(n); room.on.members(room.who, false); return !$('more').hidden; };
  expect([seen(7), seen(8), seen(7)]).toEqual([true, false, true]);
  // The host sent somebody away: nobody new gets in.
  room.shut = true;
  expect(seen(3)).toBe(false);
});

it('after Practice it copies a link and opens the room of that link', async () => {
  const sent = copies();
  const { HostSession } = await import('../src/net/session') as any;
  const done = await over();
  // Practice makes its own session: it gets the match that is over.
  Object.assign(HostSession.prototype, { tick() {}, frame() { Object.assign(this, { game: done.game, world: done.world, tick() {} }); } });
  await practise();
  await built();
  await picture();
  await picture();
  expect([$('end').hidden, now.rooms.length, $('more').hidden]).toEqual([false, 0, false]);
  await press('more');
  expect([sent, now.rooms.map((r) => r.code), up()]).toEqual([['http://x/#MAKER'], ['MAKER'], ['menu', 'lobby']]);
});

it('the musket of the last match is out of the hands when it ends, is left, and while the next one loads', async () => {
  const { controls } = now as any;
  /** A match that goes on, with the musket in hand. */
  const begin = async () => {
    // The test before this one has changed what every session does at a picture.
    const match = Object.assign(await over(), { frame() {} });
    match.world.phase = 'play';
    match.world.players[0].role = 'survivor';
    match.world.players[0].carry = match.world.items.findIndex((i: any) => i.kind === 'musket');
    now.rooms.at(-1).on.start(match);
    return match;
  };
  await press('host'); await press('make');
  const first = await begin();
  await soon();
  await picture();
  expect(controls.armed).toBe(true);
  first.world.phase = 'over';
  await picture();
  expect([$('end').hidden, controls.armed]).toEqual([false, false]);
  // The results are drawn on and on, and the match behind them still has it.
  await picture();
  expect(controls.armed).toBe(false);
  // Whatever came before: from the start of the next one until its first picture there is none.
  controls.armed = true;
  await begin();
  expect(controls.armed).toBe(false);
  await soon();
  await picture();
  expect(controls.armed).toBe(true);
  await press('leave');
  expect([$('menu').hidden, controls.armed]).toEqual([false, false]);
  // While an island is built for Practice there is no match at all.
  controls.armed = true;
  void roles[0].onclick();
  expect(controls.armed).toBe(false);
});
