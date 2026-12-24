/** Where people give up: what stood on the screen (src/where.ts, public/playlog.js), what the diary adds to it, and how tools/giveups.mjs tells it. */
import { beforeAll, beforeEach, expect, it } from 'vitest';
// @ts-expect-error plain JavaScript
import { clean } from '../deploy/clean.js';
// @ts-expect-error plain JavaScript
import { giveUpsOf, screensOf } from '../tools/giveups.mjs';
// @ts-expect-error plain JavaScript
import { buildsOf, choose, matchesOf, storyOf, visitsOf } from '../tools/story.mjs';
import { Diary, USES } from '../src/diary';
import { inVain, noted, vain } from '../src/note';
import { Game } from '../src/sim/game';
import { physicsReady } from '../src/sim/physics';
import { whereIs, type Sight } from '../src/where';

type Line = Record<string, any> & { kind: string };
beforeAll(() => physicsReady);
beforeEach(() => { noted.length = 0; });

const MENU: Sight = { loading: false, reading: false, playing: false, finished: false, settings: false, news: false, pause: false, awaited: false, show: false, menu: 'home', invited: false };
it('knows which picture somebody has before them', () => {
  const at = (more: Partial<Sight>) => { const { what, people } = whereIs({ ...MENU, ...more }); return people === undefined ? what : `${what} ${people}`; };
  const room = { people: 1, found: true, started: false }, match = { playing: true, mine: { role: 'survivor', status: 'up' } };
  expect([at({}), at({ invited: true }), at({ menu: 'join' }), at({ menu: 'solo' }), at({ settings: true })]).toEqual(['home', 'invited', 'code', 'alone', 'settings']);
  expect([at({ menu: 'lobby' }), at({ menu: 'lobby', room: { ...room, people: 0, found: false } }), at({ menu: 'lobby', room }), at({ menu: 'lobby', room: { people: 3, found: true, started: true } })]).toEqual(['finding', 'finding', 'room 1', 'next one 3']);
  expect([at({ loading: true, playing: true }), at({ loading: true, reading: true, playing: true }), at({ ...match, lesson: 'lantern' }), at({ ...match, lesson: 'lantern', pause: true })]).toEqual(['loading', 'reading', 'lesson lantern', 'pause']);
  expect([at(match), at({ ...match, awaited: true }), at({ ...match, finished: true, show: true }), at({ ...match, finished: true })]).toEqual(['up', 'waiting', 'show', 'results']);
  // Somebody who sold a friend looks like everybody else here.
  expect(['killer', 'traitor', 'survivor'].map((role) => at({ ...match, mine: { role, status: 'down' } }))).toEqual(['hunting', 'down', 'down']);
});

const visit = (id: string, lines: Line[]) => ({ n: 1, at: '2026-12-25T19:20:00.000Z', id, test: 0, body: JSON.stringify({ n: 0, lines: clean(lines) }) });
const screen = (t: number, what: string, people?: number): Line => ({ t, kind: 'screen', what, people });
it('counts the seconds somebody could see it, and not those in a hidden tab', () => {
  const [v] = visitsOf([visit('aaaaaa', [screen(1, 'opening'), screen(3, 'home'), { t: 10, kind: 'tab', hidden: true }, screen(60, 'room', 1), screen(65, 'room', 2), { t: 70, kind: 'tab', hidden: false }, { t: 90, kind: 'press', what: 'start' }])]);
  expect(screensOf(v).map((s: Line) => [s.what, s.people, s.s])).toEqual([['opening', 0, 2], ['home', 0, 7], ['room', 2, 20]]);
});
it('says where pages were closed, which step was left and who sat alone in a room', () => {
  const rows = [
    visit('aaaaaa', [screen(1, 'home'), screen(9, 'loading'), screen(19, 'lesson walk'), screen(25, 'lesson lantern'), screen(40, 'pause'), screen(43, 'lesson lantern'), { t: 75, kind: 'tab', hidden: true }]),
    visit('bbbbbb', [screen(1, 'home'), screen(4, 'room', 1), { t: 60, kind: 'press', what: 'set-music' }, screen(124, 'home'), { t: 130, kind: 'tab', hidden: true }]),
    visit('cccccc', [screen(1, 'home'), screen(4, 'room', 1), screen(34, 'room', 2), screen(50, 'loading'), screen(60, 'up'), screen(300, 'results'), screen(320, 'room', 2), { t: 330, kind: 'tab', hidden: true }]),
    // A guest opened no room, and an old visit has no screens.
    visit('dddddd', [screen(1, 'invited'), screen(4, 'finding'), { t: 8, kind: 'join', ms: 3000, relays: 3 }, screen(8, 'room', 2), { t: 9, kind: 'tab', hidden: true }]),
    visit('eeeeee', [{ t: 1, kind: 'press', what: 'host' }]),
    visit('ffffff', [screen(1, 'invited'), screen(4, 'finding'), { t: 30, kind: 'join', ms: 26000, relays: 8, failed: true, why: 'blocked' }, screen(30, 'home'), { t: 31, kind: 'tab', hidden: true }]),
  ];
  const visits = visitsOf(rows), text = giveUpsOf(visits, matchesOf(visits));
  expect(text).toMatch(/^5 visits .* 1 others left out/);
  expect(text).toMatch(/1 {2}tutorial, lantern, 32 s/);
  expect(text).toMatch(/lantern +1 came, 47 s in the middle, 1 left there/);
  expect(text).toMatch(/walk +1 came, 6 s in the middle, 0 left there/);
  expect(text).toMatch(/friends came: 1 of 2 \(50%\), after 30 s alone/);
  expect(text).toMatch(/nobody came: 1, they waited 120 s; then first screen 1/);
  expect(text).toMatch(/Settings touched: music 1/);
  expect(text).toMatch(/into a friend's room: 1 of 2 \(50%\), after 3 s/);
  expect(text).toMatch(/could not get in: their networks do not let them connect 1/);
});

it('says when a key was first used, how long somebody lay there, and that they did not sign', () => {
  const game = new Game([0, 1, 2, 3, 4].map((look) => ({ name: 'Anna', bot: look > 1, look, wants: look === 4 ? 'killer' as const : 'survivor' as const })), 4);
  const { world } = game, diary = new Diary(), me = world.players[1];
  const step = (s: number) => { world.time += s; diary.look(world, 1, false); };
  diary.begin(world, 1, { match: 1, people: 2, host: false });
  diary.uses({ jump: true });
  world.phase = 'play';
  step(10);
  diary.uses({ sprint: true });
  step(20);
  diary.uses({ sprint: true, feed: true });
  diary.uses({ map: true });
  // Straight to the west: only one of the two is not nothing.
  diary.uses({ mx: 0, mz: -1 });
  for (const what of ['E fuel can, lock', 'E boat, battery', 'E fuel can, lock']) vain(what);
  me.deal = 1;
  step(0.2);
  me.deal = 0;
  step(0.2);
  me.status = world.players[0].status = 'down';
  step(0.2);
  step(40);
  // The keys of somebody on the ground say nothing.
  diary.uses({ emote: 3 });
  diary.leave('closed');
  game.physics.free();
  const lines = noted.splice(0).map(([kind, more], i) => ({ t: i, kind, ...more })) as Line[], kept = clean(lines) as Line[];
  expect(kept).toEqual(lines.map((l) => JSON.parse(JSON.stringify(l))));
  const start = Math.round(world.time - 70.6);
  expect(kept.findLast((l) => l.kind === 'sum')!.first).toEqual(USES.map((k) => (k === 'move' ? start + 30 : k === 'sprint' ? start + 10 : k === 'feed' || k === 'map' ? start + 30 : -1)));
  expect(kept.findLast((l) => l.kind === 'sum')!.vain).toBe('E fuel can, lock:2|E boat, battery:1');
  expect(kept.find((l) => l.kind === 'leave')).toMatchObject({ state: 'down', s: 40, n: 0 });
  // Whose hidden role it is stays where it was.
  expect(kept.filter((l) => l.kind === 'ev' && l.who !== 1)).toEqual([]);
  expect(JSON.stringify(kept)).not.toMatch(/Anna|traitor|whole/);
  const visits = visitsOf([visit('guestguest', kept)]), [match] = matchesOf(visits), story = storyOf(match);
  expect(story).toMatch(/does not sign/);
  expect(giveUpsOf(visits, [match])).toMatch(/^0 visits/);
  expect(giveUpsOf(visitsOf([visit('guestguest', [screen(0, 'up'), ...kept])]), [match])).toMatch(/E fuel can, lock +2 times, 1 players/);
  // The next match counts anew.
  diary.begin({ ...world, phase: 'play' }, 1, { match: 2, people: 2, host: false });
  expect(inVain.size).toBe(0);
  expect(story).toMatch(/lying on the ground for 40 s, no friend on their feet/);
});

it('says who fired the musket, who lit a keg, and that the keg hurt somebody', () => {
  const game = new Game([0, 1, 2, 3, 4].map((look) => ({ name: 'x', bot: look > 0, look, wants: look === 4 ? 'killer' as const : 'survivor' as const })), 4);
  const { world } = game, diary = new Diary(), [me, friend] = world.players;
  const step = () => { world.time += 0.2; diary.look(world, 0, true); };
  const prop = world.props.findIndex((p) => p.y > 0), keg = world.props[prop], gun = Object.assign(world.items[0], { kind: 'musket', holder: 0, loaded: true });
  world.kegs = [{ prop, lit: 0, end: 0, gone: 0 }];
  world.phase = 'play';
  diary.begin(world, 0, { match: 1, people: 1, host: true });
  step();
  gun.loaded = false;
  step();
  Object.assign(me, { x: keg.x + 1, z: keg.z });
  world.kegs[0].lit = world.time;
  step();
  world.kegs[0].gone = world.time;
  const [x, z] = [Math.round(keg.x), Math.round(keg.z)];
  // Its place is under the ground by now.
  keg.x = keg.z = 500;
  me.hp--;
  step();
  friend.hp--;
  friend.x = -500;
  step();
  game.physics.free();
  const told = noted.filter(([kind]) => kind === 'ev').map(([, l]) => [l.what, l.who, l.item, l.x, l.z]);
  expect(told.find((l) => l[0] === 'fires')?.slice(0, 2)).toEqual(['fires', 0]);
  expect(told.find((l) => l[0] === 'lights')).toEqual(['lights', 0, undefined, x, z]);
  expect(told.find((l) => l[0] === 'blast')).toEqual(['blast', -1, undefined, x, z]);
  expect(told.filter((l) => l[0] === 'hurt').map((l) => l.slice(0, 3))).toEqual([['hurt', 0, 'blast'], ['hurt', 1, undefined]]);
});

it('says what those who left the tutorial never touched, where people stopped before they came back, and who went together', () => {
  const never = [-1, -1, -1, -1, -1, -1, -1, -1, -1, -1], match = { t: 5, kind: 'match', id: 'abc', players: 5, people: 2 };
  const visits = visitsOf([
    visit('aaaaaa', [{ t: 0, kind: 'back', visits: 1, last: 'lesson boat' }, screen(1, 'lesson walk'), { t: 9, kind: 'leave', state: 'playing', lesson: true }, { t: 9, kind: 'sum', who: 0, first: never, vain: 'E nothing:4' }]),
    visit('bbbbbb', [screen(1, 'up'), { ...match, me: 0, host: true }, { t: 100, kind: 'leave', m: 95, state: 'down', n: 0 }]),
    visit('cccccc', [screen(1, 'up'), { ...match, me: 1 }, { t: 110, kind: 'leave', m: 105, state: 'dead', n: 0 }]),
  ]);
  const text = giveUpsOf(visits, matchesOf(visits));
  expect(text).toMatch(/of 1 who left in it, never touched: run 1, .*walk 1/);
  expect(text).toMatch(/and pressed in vain: E nothing \(1\)/);
  expect(text).toMatch(/Came back.*\(1\)\n +1 {2}tutorial, boat/);
  expect(text).toMatch(/Matches with friends that somebody left: 1, others followed within a minute: 1; first to go was down 1/);
});

it('takes only one version of the game, or only phones', () => {
  const on = (id: string, build: string, touch: number, browser: string) => visit(id, [{ kind: 'device', touch, browser }, { kind: 'loaded', build }]);
  const visits = visitsOf([on('aaaaaa', 'Ab1.js', 5, 'Mozilla/5.0 (iPhone) Mobile'), on('bbbbbb', 'Ab1.js', 10, 'Mozilla/5.0 (Windows NT 10.0)'), on('cccccc', 'Xy2.js', 0, 'Mozilla/5.0 (Macintosh)'), visit('dddddd', [screen(1, 'home')])]);
  const ids = (how: object) => choose(visits, how).map((v: { id: string }) => v.id[0]).join('');
  // A laptop with a touch screen is a computer, and so is whoever never said.
  expect([ids({}), ids({ build: 'Ab' }), ids({ phones: true }), ids({ computers: true }), ids({ build: 'Ab1', computers: true })]).toEqual(['abcd', 'ab', 'a', 'bcd', 'b']);
  expect(buildsOf(visits)).toHaveLength(2);
  expect(buildsOf(visits).join()).toMatch(/Ab1 +2 visits/);
});

it('knows that a friend came when the match began at once', () => {
  const quick = (people: number) => { const visits = visitsOf([visit('aaaaaa', [screen(1, 'home'), screen(4, 'room', 1), screen(9, 'loading'), { t: 20, kind: 'match', id: 'abc', me: 0, players: 5, people }])]); return giveUpsOf(visits, matchesOf(visits)); };
  expect(quick(2)).toMatch(/friends came: 1 of 1/);
  expect(quick(1)).toMatch(/nobody came: 1, they waited 5 s; then loading 1/);
});

it('is not led astray by what a stranger sends', () => {
  const bad = '<b>"\x1b[2J';
  const lines = [screen(1, bad), screen(-5, 'lesson __proto__'), { kind: 'screen', what: 7, t: 'x' }, { kind: 'screen' }, { kind: 'press', what: 9 }, { kind: 'match', id: 'abc', players: 99, me: 0 }, { kind: 'sum', who: 0, up: 1e9, first: ['x', null, 1e300] },
    { kind: 'ev', what: 'tries', way: bad, who: 0, item: bad }, { kind: 'leave', state: 'constructor', m: 'x' }, { kind: 'speed', phase: 'play', sound: 'x' }, { kind: 'join', ms: 'x' }];
  // Straight from the wire, without the list of what is let in.
  const visits = visitsOf([{ n: 1, at: 'never', id: 'x', body: JSON.stringify({ n: 0, lines }) }]);
  const text = giveUpsOf(visits, matchesOf(visits));
  expect(text).not.toMatch(/\x1b|NaN|undefined/);
  expect(giveUpsOf([], [])).toMatch(/^0 visits/);
});
