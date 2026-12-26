/** The real main.ts with a page of paper: what is on the screen after each press, and what still comes from the one before. */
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
// The list itself has its own test (games.test.ts). Here only: who is told, and what a tap does.
const list = vi.hoisted(() => ({ tap: undefined as any, up: false, why: '', shown: [] as any[] }));
vi.mock('../src/games', () => ({ NO_ANSWER: 15000, Games: class { constructor(join: unknown) { list.tap = join; } open(why = '') { list.up = true; list.why = why; } close() { list.up = false; } } }));
vi.mock('../src/net/open', () => ({ watchRooms: () => () => undefined, showRoom: (room: unknown) => void list.shown.push(room) }));
vi.mock('../src/kept', () => ({}));
vi.mock('../src/carry', () => ({ HOME: false }));
vi.mock('three-speedrun', async (real) => ({ ...(await real<object>()), startTicker: () => undefined }));
vi.mock('../src/padmenu', () => ({ padMenu: () => undefined }));
vi.mock('../src/phone', () => ({ codeIn: () => '', mindBack: () => undefined, watchPhone: () => undefined }));
vi.mock('../src/ui', () => ({ icon: () => '', shake: () => undefined, slots: () => dumb(), deeper: () => undefined, beside: () => undefined }));
vi.mock('../src/show/show', () => ({ ShowTime: class { constructor() { return dumb(); } } }));
vi.mock('../src/school', () => ({ fillSchool: (_: unknown, open: (card: object) => void) => void (now.open = open) }));
vi.mock('../src/tutorial', () => ({ Tutorial: class { static get seen() { return now.taught; } constructor() { return dumb(); } } }));
vi.mock('../src/screens', () => ({ LOOKS: 8, SEATS: 5, callOf: (m?: { name: string }) => (m?.name && m.name !== 'Tourist' ? m.name : 'the host'), fillWhom: (m?: { name: string }) => { document.getElementById('whom')!.textContent = m ? `Waiting for ${m.name === 'Tourist' ? 'the host' : m.name}` : ''; }, ...Object.fromEntries(['fillBots', 'fillKeys', 'fillRoom', 'fitName', 'hangNames', 'hangSigns', 'showResults', 'watchSelf'].map((n) => [n, () => undefined])) }));
vi.mock('../src/input', () => ({ Controls: class { constructor() { return dumb({ touch: true, lock: async () => void (now.locked = true), unlock: () => void (now.locked = false), get active() { return now.locked; } }); } } }));
vi.mock('../src/settings-board', () => ({ SettingsBoard: class { constructor() { return dumb({ open: () => void (now.board = true), close: (...how: unknown[]) => { now.board = false; (now as any).close?.(...how); } }); } } }));
vi.mock('../src/emotes', () => ({ Emoting: class { constructor() { return dumb({ close: () => void (now.wheel = false) }); } } }));
// The card comes at once and covers whatever is there, as in loading.ts.
vi.mock('../src/loading', () => ({ Loading: class { constructor() { return dumb({ begin: () => void (document.getElementById('card')!.hidden = false), read: async () => undefined }); } } }));
vi.mock('../src/net/session', () => ({ HostSession: class { game = { world: { phase: 'play', time: 0 } }; world = { players: [{ role: 'survivor', aim: 0 }], killerLook: 'clown' }; me = 0; mayCallOff = true; crowd = false; kegs() { return this; } nooses() {} soften() {} takeEvents() { return []; } frame() {} end() {} teach() { now.lessons++; return this; } } }));
vi.mock('../src/net/lobby', async (real) => ({ ...(await real<object>()), codeReady: Promise.resolve(), newCode: () => 'MAKER', Lobby: class { who = []; me = 0; constructor(readonly code: string, public hosting: boolean, _me: unknown, readonly on: any) { now.rooms.push(this); } close() {} choose() {} prepare() {} change() {} start() {} ahead() { return [1, 1]; } handOver() { return Promise.resolve(false); } } }));
// An island is there when the test says so.
vi.mock('../src/sim/island', async (real) => ({ ...(await real<object>()), prepareIsland: () => new Promise<void>((done) => now.built.push(done)) }));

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
const link = async (code: string) => { (globalThis as any).location.hash = `#${code}`; heard.hashchange.forEach((f) => f()); await soon(); };
/** Which of the things that cover the screen are up. */
const up = () => ['menu', 'lobby', 'card', 'pause', 'end'].filter((id) => !$(id).hidden);

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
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
    localStorage: box(), sessionStorage: box(), matchMedia: () => ({ matches: true, addEventListener() {} }), requestAnimationFrame: (f: () => void) => (f.name === 'draw' ? 0 : setTimeout(f, 0)),
    addEventListener: (what: string, f: () => void) => void (heard[what] ??= []).push(f), innerWidth: 800, innerHeight: 400, Worker: class { terminate() {} }, window: globalThis,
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

it('practice begins when its island is there', async () => {
  await practise();
  await built();
  expect([now.played.length, $('menu').hidden]).toEqual([1, true]);
});

it('nobody who is new is put into the first night, alone or with friends', async () => {
  now.taught = false;
  localStorage.removeItem('practised');
  await practise();
  await built();
  expect([now.played.length, now.lessons]).toEqual([1, 0]);
  await press('quit');
  await press('host'); await press('make');
  now.rooms[0].on.change?.();
  void $('start').onclick();
  await soon();
  await built();
  expect(now.lessons).toBe(0);
  // Only whoever asks, and it can always be asked for.
  await press('quit');
  expect($('learn').hidden).toBe(false);
  await press('learn');
  expect([$('school').hidden, now.lessons]).toEqual([false, 0]);
  now.open!({ map: 1, size: 1, seats: () => [] });
  await soon();
  await built();
  expect(now.lessons).toBe(1);
});

it('with a friend gone while the island of another duel is built, the last one is over for the room as well', async () => {
  await press('host'); await press('make');
  const room = now.rooms.at(-1);
  let finished = 0;
  const { HostSession } = await import('../src/net/session') as any;
  Object.assign(room, { duel: {}, mayDuel: true, arena: [1, 1], finish: () => void finished++, challenge: () => { throw new Error('nobody to play with'); } });
  room.on.start(new HostSession());
  await soon();
  await press('again');
  room.mayDuel = false;
  await built();
  expect([finished, up()]).toEqual([1, ['menu', 'lobby']]);
  // Somebody else runs the room by now: what they do is theirs.
  room.mayDuel = true;
  await press('again');
  Object.assign(room, { mayDuel: false, hosting: false });
  await built();
  expect(finished).toBe(1);
});

it('whoever hosts exactly one friend is offered a duel, on any address', async () => {
  await press('host'); await press('make');
  const room = now.rooms.at(-1);
  const offered = (...names: string[]) => {
    room.mayDuel = names.length === 2;
    room.on.members(names.map((name) => ({ name, look: 0 })), false);
    return !$('duel').hidden;
  };
  expect([offered('Ann'), offered('Ann', 'Ben'), offered('Ann', 'Ben', 'Cleo')]).toEqual([false, true, false]);
});

it('back while the island of a chapter is built: it does not open over the menu, and the next one does', async () => {
  const chapter = { map: 1, size: 1, seats: () => [] };
  await press('learn');
  now.open!(chapter);
  await soon();
  heard.keydown.forEach((f) => f({ key: 'Escape' }));
  await built();
  expect([$('home').hidden, now.locked, now.lessons, now.played.length]).toEqual([false, false, 0, 0]);
  now.built.length = 0;
  await press('learn');
  now.open!(chapter);
  await soon();
  await built();
  expect(now.lessons).toBe(1);
});

it('a friend\'s link while the island is built: the room is on the screen, not the loading picture', async () => {
  localStorage.setItem('keys ABCDE', JSON.stringify({ at: Date.now(), what: ['A'.repeat(16)] }));
  await practise();
  await link('ABCDE');
  await built();
  expect(now.rooms.map((r) => r.code)).toEqual(['ABCDE']);
  expect([up(), now.locked, now.played.length]).toEqual([['menu', 'lobby'], false, 0]);
});

it.each(['a chapter', 'Practice'])('a friend\'s link during %s: the room is on the screen', async (what) => {
  if (what === 'a chapter') {
    await press('learn');
    now.open!({ map: 1, size: 1, seats: () => [] });
    await soon();
  } else await practise();
  await built();
  expect([now.played.length, $('menu').hidden]).toEqual([1, true]);
  await link('ABCDE');
  expect(now.rooms.map((r) => r.code)).toEqual(['ABCDE']);
  expect([up(), now.locked]).toEqual([['menu', 'lobby'], false]);
});

it('whoever is asked first: a friend\'s link during Practice asks for one press, and then goes to that room', async () => {
  // Whoever has no name yet is asked in the same way.
  $('name').value = '';
  await practise();
  await built();
  await link('ABCDE');
  expect([now.rooms.length, up(), $('host').textContent]).toEqual([0, ['menu'], 'Join']);
  await press('host'); await press('make');
  expect(now.rooms.map((r) => r.code)).toEqual(['ABCDE']);
});

it('a match with friends is not left by the link to another room', async () => {
  await press('host'); await press('make');
  const { HostSession } = await import('../src/net/session') as any;
  now.rooms[0].on.start(new HostSession());
  await soon();
  await link('ABCDE');
  expect([now.rooms.map((r) => r.code), $('menu').hidden]).toEqual([['MAKER'], true]);
});

it('whoever leaves while the next island is built stays in the menu', async () => {
  await practise();
  await built();
  // Another one, as after the tutorial or with Play again.
  now.built.length = 0;
  await practise();
  await press('quit');
  await built();
  expect([up(), now.locked, now.played.length]).toEqual([['menu'], false, 1]);
});

it('practice does not forget the match with friends that can be gone back to', async () => {
  await press('host'); await press('make');
  const [room] = now.rooms;
  const { HostSession } = await import('../src/net/session') as any;
  room.on.start(new HostSession());
  await soon();
  await press('quit');
  const { lastRoom } = await import('../src/net/keep');
  expect(lastRoom()).toBe('MAKER');
  now.built.length = 0;
  await practise();
  await built();
  await press('quit');
  expect(lastRoom()).toBe('MAKER');
});

it('the settings do not lie over the match when the host starts it', async () => {
  now.board = false;
  await link('ABCDE');
  $('gear').onclick();
  expect(now.board).toBe(true);
  const { HostSession } = await import('../src/net/session') as any;
  now.rooms.at(-1).on.start(new HostSession());
  await soon();
  expect([$('menu').hidden, now.board]).toEqual([true, false]);
});

it('the wheel of emotes does not lie over the match when the host starts it', async () => {
  await link('ABCDE');
  now.wheel = true;
  const { HostSession } = await import('../src/net/session') as any;
  now.rooms.at(-1).on.start(new HostSession());
  await soon();
  expect([$('menu').hidden, now.wheel]).toEqual([true, false]);
});

it('the pause has no place to write a name, the room has', () => {
  const pause = page.slice(page.indexOf('id="pause"'), page.indexOf('id="resume"'));
  expect(pause).toContain('id="choices"');
  expect(pause).not.toContain('<input');
  expect(page).toContain('id="name"');
});

it('the host builds the next island while the room waits, as the friends do', async () => {
  await press('host'); await press('make');
  const [room] = now.rooms;
  const { HostSession } = await import('../src/net/session') as any;
  room.on.start(new HostSession());
  await soon();
  // Nothing is built ahead before the menu's own picture is there.
  (now as any).drawn();
  await soon();
  now.built.length = 0;
  // As in lobby.ts: it tells the next island before the menu is back.
  room.hosting = true;
  room.ahead = () => [4711, 5];
  room.finish = () => room.on.ahead(4711, 5);
  await press('again');
  expect([up(), now.built.length]).toEqual([['menu', 'lobby'], 1]);
});

it('End match is for whoever runs a room; alone, Leave does as much', async () => {
  await practise();
  await built();
  expect([now.played.length, $('calloff').hidden]).toEqual([1, true]);
  await press('quit');
  await press('host'); await press('make');
  const { HostSession } = await import('../src/net/session') as any;
  now.rooms.at(-1).on.start(new HostSession());
  await soon();
  expect([now.played.length, $('calloff').hidden]).toEqual([2, false]);
});

it('guests read who starts, in the room and after the match', async () => {
  await link('ABCDE');
  if (!now.rooms.length) await press('host'); await press('make');
  const room = now.rooms.at(-1);
  const said = (...names: string[]) => { room.on.members(names.map((name) => ({ name, look: 0 })), false); return [$('whom').textContent, $('hold2').textContent]; };
  expect(said('Hanna', 'Max')).toEqual(['Waiting for Hanna', 'You’re in when Hanna starts']);
  // Somebody else runs the room now, and one without a name.
  expect(said('Max')).toEqual(['Waiting for Max', 'You’re in when Max starts']);
  expect(said('Tourist', 'Max')).toEqual(['Waiting for the host', 'You’re in when the host starts']);
});

it('whoever is quicker than the camp behind the menu does not wait for sound', async () => {
  let made = false;
  const { Sound } = await import('../src/audio');
  void Sound.after!.then(() => (made = true));
  await practise();
  expect(made).toBe(false);
  await built();
  expect([now.played.length, made]).toEqual([1, true]);
});

it('Ultra chosen or given up in a match comes with a new page, once everybody has left it', async () => {
  const { quality } = await import('../src/render/quality') as any;
  const reload = (location as any).reload = vi.fn();
  await practise();
  await built();
  quality.swap = true;
  await soon();
  expect(reload).not.toHaveBeenCalled();
  await press('quit');
  expect(reload).toHaveBeenCalledTimes(1);
  // With friends, only after the match has been handed on.
  quality.swap = false;
  await press('host'); await press('make');
  const [room] = now.rooms;
  let taken = (_: boolean) => {};
  room.handOver = () => new Promise<boolean>((done) => (taken = done));
  const { HostSession } = await import('../src/net/session') as any;
  room.on.start(new HostSession());
  await soon();
  quality.swap = true;
  await press('quit');
  expect(reload).toHaveBeenCalledTimes(1);
  taken(true);
  await vi.advanceTimersByTimeAsync(500);
  expect(reload).toHaveBeenCalledTimes(2);
  quality.swap = false;
});

it('a host who starts while Ultra has just been chosen in the settings does not cost anybody the match', async () => {
  const { quality } = await import('../src/render/quality') as any;
  const { SettingsBoard } = await vi.importActual('../src/settings-board') as any;
  const reload = (location as any).reload = vi.fn();
  // The real board's way of closing.
  const board = { box: { hidden: true }, ask() {} };
  const close = (...how: unknown[]) => SettingsBoard.prototype.close.apply(board, how);
  (now as any).close = close;
  await press('host'); await press('make');
  const [room] = now.rooms;
  const { HostSession } = await import('../src/net/session') as any;
  board.box.hidden = false;
  quality.swap = true;
  room.on.start(new HostSession());
  await soon();
  expect([board.box.hidden, now.played.length]).toEqual([true, 1]);
  expect(reload).not.toHaveBeenCalled();
  // Nor when it is closed by hand in the match. The menu loads the page again.
  board.box.hidden = false;
  close();
  expect(reload).not.toHaveBeenCalled();
  room.handOver = async () => true;
  await press('quit');
  await vi.advanceTimersByTimeAsync(500);
  expect(reload).toHaveBeenCalledTimes(1);
  // By hand in the menu it is loaded at once, but not while an island is being built for a match.
  board.box.hidden = false;
  close();
  expect(reload).toHaveBeenCalledTimes(2);
  now.built.length = 0;
  await practise();
  board.box.hidden = false;
  close();
  expect(reload).toHaveBeenCalledTimes(2);
  (now as any).close = undefined;
  quality.swap = false;
});

it('Play shows the games that are open, and a tap on one goes straight in', async () => {
  await press('host');
  expect([$('games').hidden, $('home').hidden, list.up, now.rooms.length]).toEqual([false, true, true, 0]);
  list.tap('ABCDE', 'Mia');
  await soon();
  expect([$('games').hidden, $('lobby').hidden, list.up, now.rooms.length, now.rooms[0].code, now.rooms[0].hosting]).toEqual([true, false, false, 1, 'ABCDE', false]);
  expect([$('wait').textContent, $('leave').textContent, $('retry').hidden]).toEqual(['Joining Mia', 'Back', true]);
});

it('nobody answers: after 15 seconds it says so and can be tried again, and Back leads to the games', async () => {
  await press('host');
  list.tap('ABCDE', 'Mia');
  await soon();
  await vi.advanceTimersByTimeAsync(14000);
  expect($('retry').hidden).toBe(true);
  await vi.advanceTimersByTimeAsync(1500);
  expect([$('retry').hidden, $('wait').textContent]).toEqual([false, 'No answer. Try another game.']);
  void $('retry').onclick();
  await vi.advanceTimersByTimeAsync(700);
  await soon();
  expect([now.rooms.length, now.rooms[1].code, $('retry').hidden, $('wait').textContent]).toEqual([2, 'ABCDE', true, 'Joining Mia']);
  await press('leave');
  expect([$('games').hidden, list.up]).toEqual([false, true]);
});

it('a game that is closed to them leads back to the others, with the reason', async () => {
  await press('host');
  list.tap('ABCDE', 'Mia');
  await soon();
  now.rooms[0].on.closed('It is full.');
  await soon();
  expect([$('games').hidden, list.why]).toEqual([false, 'It is full.']);
});

it('one\'s own game is in the list until its switch is turned, and the next one stays out as well', async () => {
  list.shown = [];
  await press('host');
  await press('make');
  expect(list.shown.at(-1)).toMatchObject({ code: 'MAKER', host: 'Ann', people: 1, most: 8, playing: false });
  await press('listed');
  expect([list.shown.at(-1), $('listed').ariaChecked]).toEqual([undefined, 'false']);
  await press('leave');
  list.shown = [];
  await press('host');
  await press('make');
  expect(list.shown.filter(Boolean)).toEqual([]);
});

it('whoever leaves takes the game out of the list', async () => {
  await press('host');
  await press('make');
  await press('leave');
  expect(list.shown.at(-1)).toBeUndefined();
});

it('a room that was only by code stays so when a guest has to run it', async () => {
  list.shown = [];
  await link('ABCDE');
  now.rooms[0].hosting = true;
  now.rooms[0].on.moved(true);
  now.rooms[0].on.members([{ name: 'Ann', look: 0 }], false);
  await press('listed');
  await press('listed');
  expect(list.shown.filter((r) => r?.code === 'ABCDE').length).toBe(1);
});
