import { beforeAll, describe, expect, it } from 'vitest';
import { mayHear } from '../src/net/wire';
import { Game, IN_BOAT, TICK, idleInput, type GameEvent, type Player, type Seat } from '../src/sim/game';
import { physicsReady } from '../src/sim/physics';
import type { MatchNight } from '../src/sim/twists';
import { Deal } from '../src/sim/weight';
import { LOCKED, PLACES, nearestPlace, withLock } from '../src/sim/island';
import { CARD, FOR_HIM, TONIGHT, saysTonight } from '../src/story';

beforeAll(() => physicsReady);

const seats = (traitor = false): Seat[] => ['Ann', 'Bob', 'Cat', 'Dan', 'Eve'].map((name, look) => ({
  name, bot: false, look, wants: look === 0 ? 'killer' : look === 1 && traitor ? 'traitor' : 'survivor',
}));
type Tip = Extract<GameEvent, { type: 'tip' }>;

/** Runs a match in which nobody moves, and lets `meddle` change things on the way. */
function told(seed: number, seconds: number, meddle: (g: Game, second: number) => void = () => undefined, traitor = false): { game: Game; events: GameEvent[] } {
  const game = new Game(seats(traitor), seed, 1);
  const events: GameEvent[] = [];
  for (let n = 0; n < seconds / TICK && game.world.phase !== 'over'; n++) {
    // Nobody moves here, and once everything has come to rest nothing falls either. That is most of the work.
    if (n === 120) game.physics.step = () => undefined;
    if (n % 60 === 0) meddle(game, n / 60);
    // They read for twelve seconds.
    for (const p of game.world.players) game.drive(p, { ...idleInput(p.aim), here: n * TICK >= 12 });
    game.step();
    events.push(...game.events.splice(0));
  }
  return { game, events };
}

const hold = (g: Game, p: Player) => {
  g.world.killerWait = 99;
  if (g.totem.holder === p.id) return;
  g.totem.holder = p.id;
  p.carry = g.totem.id;
};
const tips = (events: GameEvent[], to: number) => events.filter((e): e is Tip => e.type === 'tip' && e.to === to && !e.by);

describe('the first words of another night', () => {
  const first = (map: number, twist?: MatchNight, seed = 1) => {
    const game = new Game(seats(true), seed, map, undefined, undefined, twist);
    const events: GameEvent[] = [];
    for (let n = 0; n < 32 / TICK; n++) {
      if (n === 120) game.physics.step = () => undefined;
      for (const p of game.world.players) game.drive(p, { ...idleInput(p.aim), here: true });
      game.step();
      events.push(...game.events.splice(0));
    }
    return game.world.players.map((p) => ({ role: p.role, said: tips(events, p.id).map((t) => t.text) }));
  };

  it.each([['boar', 1, 'beast'], ['crate', 1, 'drop'], ['parrots', 1, 'parrots'], ['drums', LOCKED + 1, undefined], ['mill', withLock(1, 'plates'), undefined], ['bells', withLock(1, 'bells'), undefined], ['heads', withLock(1, 'heads'), undefined]] as const)('name what is there: %s', (night, map, twist) => {
    const all = first(map, twist);
    const line = all.find((p) => p.role === 'survivor')!.said[0];
    expect(TONIGHT[night]).toContain(line);
    for (const { role, said } of all) {
      // Whoever has a bargain hears of that first, and he once he is awake: the same thing, but no part is his.
      if (role === 'survivor') expect(said[0]).toBe(line);
      else expect(said.indexOf(role === 'killer' ? FOR_HIM[line] ?? line : line), role).toBeGreaterThan(0);
      expect(said.filter(saysTonight)).toHaveLength(1);
    }
  });

  it('keeps the private bargain before the boar announcement when there is also a radio', () => {
    const all = first(1, { twist: 'beast', radio: true });
    const traitor = all.find((p) => p.role === 'traitor')!;
    const line = all.find((p) => p.role === 'survivor')!.said.find(saysTonight);
    expect(TONIGHT.boar).toContain(line);
    expect(traitor.said.indexOf(line!)).toBeGreaterThan(0);
  });

  it('are the old ones on a plain night', () => {
    expect(first(1).flatMap((p) => p.said).filter(saysTonight)).toEqual([]);
  });

  it('fit on a phone and tell no role and no place', () => {
    for (const line of [...Object.values(TONIGHT).flat(), ...Object.values(FOR_HIM).filter(saysTonight)]) {
      expect(line.length, line).toBeLessThan(76);
      expect(line).not.toMatch(/traitor|killer|fisherman|clown|hermit|\{/i);
      for (const p of PLACES) expect(line).not.toContain(p.name);
    }
  });
});

describe('story', () => {
  it('says that everybody heard it at the first loud fit of coughing, every time, and not before', () => {
    for (const seed of [3, 11, 27]) {
      const { game, events } = told(seed, 130, (g, second) => {
        g.world.killerWait = 0;
        const p = g.world.players[2];
        Object.assign(p, { hp: 3, status: 'up' });
        if (second >= 40) p.hiding = 0;
      });
      const at = events.findIndex((e) => e.type === 'sound' && e.name === 'fit');
      const quiet = events.slice(0, at).filter((e) => e.type === 'sound' && e.name === 'cough').length;
      const fits = events.filter((e) => e.type === 'sound' && e.name === 'fit').length;
      expect([quiet > 0, fits > 1], `match ${seed}`).toEqual([true, true]);
      // Where it came from is for the killer alone.
      const mark = events.find((e) => e.type === 'ping' && e.why === 'cough')!;
      expect(game.world.players.slice(0, 3).map((p) => mayHear(mark, p, game.world)), `match ${seed}`).toEqual([true, false, false]);
      const lines = tips(events, 2);
      expect(lines.filter((l) => /heard that/.test(l.text)), `match ${seed}`).toHaveLength(1);
      // The first thing said to them after it.
      expect(tips(events.slice(at), 2)[0].text, `match ${seed}`).toMatch(/heard that/);
    }
  });

  it('tells the same story again for the same match', () => {
    const run = () => told(5, 60, (g) => hold(g, g.world.players[2])).events;
    expect(run()).toEqual(run());
  });

  it('never tells one person the same thing twice, however long they listen', () => {
    for (const belly of [90, 5]) {
      const { events } = told(3, 240, (g) => { hold(g, g.world.players[2]); g.world.belly = belly; });
      const heard = tips(events, 2).map((e) => e.text);
      expect(heard.length).toBeGreaterThan(8);
      expect(new Set(heard).size).toBe(heard.length);
    }
  });

  it('lies more when it is hungry', () => {
    const honest = (belly: number) => {
      let [right, all] = [0, 0];
      for (let seed = 1; seed < 5; seed++) {
        const { game, events } = told(seed, 130, (g) => { hold(g, g.world.players[2]); g.world.belly = belly; });
        for (const e of tips(events, 2)) {
          const part = game.world.items.find((i) => i.kind === e.about);
          if (!part || !e.place) continue;
          all++;
          if (e.place === nearestPlace(part).name) right++;
        }
      }
      return right / all;
    };
    expect(honest(95)).toBeGreaterThan(honest(3) + 0.2);
  });

  it('gives half a hint to whoever walks alone with nothing going on, and to nobody else', () => {
    const { game, events } = told(6, 150, (g) => {
      g.world.killerWait = 99;
      // Never stuck for long, so the totem does not take pity on everybody at once: that help is about a part too.
      Object.assign(g, { sinceProgress: 0, sinceFind: 0 });
      // One is with a friend, one carries a part, one is alone.
      const [, a, b, c, d] = g.world.players;
      Object.assign(b, { x: a.x + 2, y: a.y, z: a.z });
      c.carry = g.parts[0].id;
      g.parts[0].holder = c.id;
      d.food = 0;
    });
    const half = (id: number) => tips(events, id).filter((e) => game.parts.some((i) => i.kind === e.about));
    expect(half(4).length).toBeGreaterThan(0);
    expect(half(4).length).toBeLessThan(4);
    // A riddle, never the name of the place.
    for (const e of half(4)) expect(e.place).toBeUndefined();
    for (const id of [0, 1, 2, 3]) expect(half(id)).toEqual([]);
  });

  it('makes its offer to the traitor alone, and shows the end only when it is over', () => {
    const { game, events } = told(4, 100, (g, s) => { if (s === 90) g.world.players.forEach((p) => p.role !== 'killer' && (p.status = 'escaped')); }, true);
    const end = events.filter((e) => e.type === 'end');
    expect(end).toHaveLength(1);
    expect(game.world.phase).toBe('over');
    const [killer, traitor, friend] = game.world.players;
    const playing = { ...game.world, phase: 'play' as const };
    for (const p of [killer, traitor, friend]) expect(mayHear(end[0], p, playing)).toBe(false);
    for (const e of tips(events, traitor.id)) expect(mayHear(e, friend, playing)).toBe(false);
    // Nothing everyone reads may name the traitor before they are caught.
    expect(events.some((e) => e.type === 'news' && /traitor/i.test(e.text))).toBe(false);
  });

  it('does not sound finished while something is owed, nor ask for more when nothing is', () => {
    const heard = (sailing: boolean) => {
      const { game, events } = told(4, sailing ? 28 : 150, (g, s) => {
        const p = g.world.players[1];
        g.world.killerWait = 999;
        if (sailing && s === 13) {
          g.parts.forEach((i) => Object.assign(i, { holder: IN_BOAT, stuck: 0 }));
          g.world.sailing = 60;
        }
        if (s !== 20) return;
        Object.assign(p, { deal: sailing ? Deal.left : Deal.asked, dealTime: 5 });
        g.weight.answer(p, { ...idleInput(p.aim), feed: true });
      });
      expect(game.world.players[1]).toMatchObject({ role: 'traitor', deal: sailing ? Deal.paid : Deal.tell });
      return tips(events, 1).filter((e) => e.about === 'deal' || !sailing).map((e) => e.text);
    };
    const owed = heard(false);
    expect(owed.some((t) => /my word|owe me/i.test(t)), owed.join(' | ')).toBe(true);
    expect(owed.some((t) => /gave you mine|No hurry|Dave was late/.test(t)), owed.join(' | ')).toBe(true);
    for (const t of owed) expect(t).not.toMatch(/Still yours|doing very well|^Done|^Lovely/);
    const even = heard(true);
    expect(even.some((t) => /coughed|what you owed|even/.test(t)), even.join(' | ')).toBe(true);
    for (const t of even) expect(t).not.toMatch(/owe me|waiting/);
  });

  it('is brief', () => {
    for (const line of Object.values(CARD)) expect(line.length, line).toBeLessThan(66);
    for (let seed = 1; seed < 7; seed++) {
      const { events } = told(seed, 40, (g, s) => {
        if (s === 30) g.world.players.forEach((p, i) => p.role !== 'killer' && (p.status = i % 2 ? 'escaped' : 'ghost'));
      }, seed % 2 === 0);
      for (const e of events) {
        if (e.type === 'tip') expect(e.text.length, e.text).toBeLessThan(76);
        if (e.type === 'end') for (const line of e.lines) expect(line.length, line).toBeLessThan(62);
      }
    }
  });
});

describe('a line without its names', () => {
  it('is the same however often it is asked for, and follows a new name', () => {
    const game = new Game(seats(), 5, 1);
    const shape = (line: string) => (game as unknown as { story: { shape(l: string): string } }).story.shape(line);
    const line = 'Ann saw Bob with 2 cans. Three left.';
    const first = shape(line);
    expect(first).not.toMatch(/Ann|Bob|2|Three/);
    expect(shape(line)).toBe(first);
    game.world.players[0].name = 'Zoe';
    expect(shape(line)).toContain('Ann');
    expect(shape('Zoe saw Bob with 2 cans. Three left.')).toBe(first);
  });
});
