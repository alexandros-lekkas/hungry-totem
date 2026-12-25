/** The story of a match for the log: written by src/diary.ts, let in by deploy/clean.js, told by tools/story.mjs. */
import { beforeAll, beforeEach, expect, it } from 'vitest';
// @ts-expect-error plain JavaScript
import { clean } from '../deploy/clean.js';
// @ts-expect-error plain JavaScript
import { lineOf, mapOf, matchesOf, storyOf, sumsOf, visitsOf } from '../tools/story.mjs';
import { Diary } from '../src/diary';
import { noted } from '../src/note';
import { Bots } from '../src/sim/bots';
import { Game, TICK, type World } from '../src/sim/game';
import { physicsReady } from '../src/sim/physics';

type Line = Record<string, any> & { kind: string };
beforeAll(() => physicsReady);
beforeEach(() => { noted.length = 0; });

/** What arrives in the store. */
class Page {
  lines: Line[] = [];
  bytes = 0;
  constructor(readonly id: string) {}
  take(): void {
    if (!noted.length) return;
    const lines = noted.splice(0).map(([kind, more], i) => ({ t: this.lines.length + i, kind, ...more }));
    const kept = clean(lines);
    expect(kept.map((l: Line) => l.kind), 'a kind that deploy/clean.js does not know').toEqual(lines.map((l) => l.kind));
    // Everything a line says is let in as it is.
    expect(JSON.parse(JSON.stringify(kept))).toEqual(lines.map((l) => JSON.parse(JSON.stringify(l))));
    this.bytes += JSON.stringify(kept).length;
    this.lines.push(...kept);
  }
  get row() {
    return { n: 1, at: '2026-12-23T19:20:00.000Z', id: this.id, test: 0, body: JSON.stringify({ n: 0, lines: this.lines }) };
  }
}
/** What a guest is told of somebody else. */
const told = (world: World, me: number): World => ({ ...world, players: world.players.map((p) => (p.id === me ? p : { ...p, role: p.role === 'traitor' ? 'survivor' : p.role, trick: undefined as unknown as number, deal: undefined as unknown as number })), items: world.items.map((i) => ({ ...i, thrower: undefined as unknown as number })) });

it('tells a whole match from two pages, small enough and without a name', () => {
  const game = new Game(['Anna', 'Bert', 'Cleo', 'Dirk', 'Edda'].map((name, look) => ({ name, bot: true, look, wants: look === 3 ? 'killer' as const : 'survivor' as const })), 9);
  const bots = new Bots(game, 9), { world } = game;
  for (const i of [0, 1]) world.players[i].bot = false;
  const host = new Diary(), guest = new Diary(), [a, b] = [new Page('hosthost'), new Page('guestguest')];
  host.begin(world, 0, { match: 77, people: 2, host: true });
  a.take();
  guest.begin(told(world, 1), 1, { match: 77, people: 2, host: false });
  b.take();
  // Two minutes are enough to see a part found, freed and fitted.
  const most = 125;
  while (world.phase !== 'over') {
    if (world.time > most) world.phase = 'over';
    for (const p of world.players) game.drive(p, bots.think(p));
    game.step();
    for (const e of game.events.splice(0)) if (e.type === 'ping') bots.hear(e);
    host.look(world, 0, true);
    a.take();
    if (world.time < 40) {
      guest.look(told(world, 1), 1, false);
      if (world.time + TICK >= 40) guest.leave('closed');
      b.take();
    }
  }
  game.physics.free();
  expect(world.phase).toBe('over');
  expect(a.bytes).toBeLessThan(60_000);

  const visits = visitsOf([a.row, b.row]), matches = matchesOf(visits), [match] = matches;
  expect(matches).toHaveLength(1);
  const story = storyOf(match), map = mapOf(match);
  expect(story).toMatch(/person 2.* LEAVES by closing the page/);
  expect(story).toMatch(/picks up the (fuel can|battery|propeller)/);
  expect(story).toMatch(/fits the/);
  expect(story).toMatch(/the end: /);
  expect(story + map + JSON.stringify([a.lines, b.lines])).not.toMatch(/Anna|Bert|Cleo|Dirk|Edda/);
  // The guest's own lines are about the guest alone.
  expect(b.lines.filter((l) => l.kind === 'ev').every((l) => l.who === 1 || l.who === -1)).toBe(true);
  expect(b.lines.some((l) => l.kind === 'whole')).toBe(false);
  expect(match.seats.map((s: Line) => s.role)).toEqual(world.players.map((p) => p.role));
});

it('keeps a hidden role to itself until the match is over, on the host too', () => {
  const game = new Game([0, 1, 2, 3, 4].map((look) => ({ name: 'x', bot: true, look, wants: (['survivor', 'traitor', 'killer'] as const)[look] ?? 'survivor' })), 4);
  const { world } = game, diary = new Diary(), page = new Page('hosthost');
  diary.begin(world, 0, { match: 1, people: 1, host: true });
  world.phase = 'play';
  const part = world.items.find((i) => i.kind === 'battery')!;
  const step = () => { world.time += 0.2; diary.look(world, 0, true); page.take(); };
  part.holder = -2;
  step();
  // Seat 1 robs the boat and whispers.
  part.holder = 1;
  Object.assign(world.players[1], { carry: part.id, trick: 45, deal: 2 });
  step();
  expect(page.lines.find((l) => l.what === 'robbed')?.who).toBe(-1);
  expect(page.lines.some((l) => l.who === 1 && ['trick', 'asked', 'signed', 'robbed'].includes(l.what))).toBe(false);
  expect(JSON.stringify(page.lines)).not.toMatch(/traitor/);
  diary.leave('menu');
  page.take();
  expect(page.lines.find((l) => l.kind === 'whole')?.roles).toEqual([0, 1, 2, 0, 0]);
  const before = page.lines.length;
  step();
  diary.leave('closed');
  page.take();
  expect(page.lines).toHaveLength(before);
  game.physics.free();
});

it('is not led astray by what a stranger sends', () => {
  const bad = '<script>"\x1b[2J';
  const lines = [{ t: 0, kind: 'match', id: 'abc', players: 99, half: 'x', me: 0, places: `${bad}:1:2|a:b`, killer: bad, land: bad }, { kind: 'ev', what: bad, who: 1e9, x: null, m: 'x', item: bad }, { kind: 'at', p: ['a', {}, 1e9] }, { kind: 'whole', roles: 'x' }, { kind: 'sum' }, null, 7];
  const row = (body: unknown) => ({ n: 1, at: 'never', id: 'x', body: typeof body === 'string' ? body : JSON.stringify(body) });
  const visits = visitsOf([row({ n: 0, lines }), row('{'), row(null), row({ lines: 'x' })]);
  const [match] = matchesOf(visits);
  const text = [storyOf(match), lineOf(match), sumsOf([match], visits)].join('');
  expect(text).not.toMatch(/\x1b/);
  expect(mapOf(match)).not.toMatch(/<script|\x1b|NaN/);
});
