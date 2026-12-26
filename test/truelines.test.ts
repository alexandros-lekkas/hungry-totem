/** What a player reads is true when they read it. Each of these lines was false once. */
import { beforeAll, describe, expect, it } from 'vitest';
import { factOf } from '../src/show/titles';
import { Game, IN_BOAT, TICK, type GameEvent, type Item, type Player } from '../src/sim/game';
import { readFor } from '../src/sim/school/chapter';
import { BOAT, HIDING_SPOTS, PLACES, nearestPlace } from '../src/sim/island';
import { physicsReady } from '../src/sim/physics';
import { Deal } from '../src/sim/weight';
import { CARD, RIDDLE, Story, cardFor, tooFew } from '../src/story';

beforeAll(() => physicsReady);

const [K, T, A, B, C] = [0, 1, 2, 3, 4];
type Tip = Extract<GameEvent, { type: 'tip' }>;
type Option = [kind: string, ok: unknown, line: string];

/** A match whose rules stand still: only the story runs, so a moment is made by hand. Of a pool every line comes back, not the one luck picks. */
function match(traitor = false) {
  const game = new Game(['Kim', 'Tom', 'Ann', 'Bob', 'Cat'].map((name, look) => ({ name, bot: false, look, wants: look === K ? 'killer' as const : 'survivor' as const })), 1, 1);
  const { world } = game;
  world.players.forEach((p, i) => Object.assign(p, { x: i * 60, z: 0, hiding: -1 }));
  if (traitor) world.players[T].role = 'traitor';
  Object.assign(world, { phase: 'play', killerWait: 0, time: 100, belly: 55 });
  const story = new Story(game, 1) as any;
  // Everything still open in the pool, in one line.
  story.fresh = (lines: readonly string[]) => lines.join(' | ');
  story.vary = (lines: readonly string[]) => lines.join(' | ');
  (game as any).story = story;
  story.began = story.woke = true;
  game.events = [];
  const step = (n = 1): GameEvent[] => {
    const all: GameEvent[] = [];
    for (let i = 0; i < n; i++) { world.time += TICK; story.step(TICK); all.push(...game.events.splice(0)); }
    return all;
  };
  /** Everything waiting to be said to somebody. */
  const next = (p: number): string => { const s = story.next.get(p); return s ? [s.lines].flat().join(' | ') : ''; };
  const about = (i: number): Record<string, string> => Object.fromEntries((story.fate(world.players[i]) as Option[]).filter(([, ok]) => ok).map(([kind, , line]) => [kind, line]));
  const end = (sailed: number[]) => world.players.forEach((p, i) => (p.status = sailed.includes(i) ? 'escaped' : i === K ? 'up' : 'ghost'));
  const act = (what: string, by: number, to: number, at = 50) => game.weight.acts.push({ what, by, to, at } as never);
  return { game, world, story, step, next, about, end, act, tale: (i: number) => story.tales[i] };
}
const tips = (events: GameEvent[], to: number) => events.filter((e): e is Tip => e.type === 'tip' && e.to === to).map((e) => e.text).join(' | ');

describe('the bargain', () => {
  const asked = (hp: number, beside: boolean) => {
    const { world, story, next } = match();
    const p = world.players[A];
    if (beside) Object.assign(world.players[B], { x: p.x + 1, z: p.z });
    Object.assign(p, { hp, deal: Deal.asked, dealTime: 10 });
    story.bargain(p, { ...story.before[A], deal: Deal.none });
    return next(A);
  };
  it('does not say you are alone when a friend stands beside you', () => {
    expect(asked(3, true)).not.toMatch(/alone|Nobody came|together/i);
    expect(asked(3, true)).toMatch(/stay|seat|boat/);
  });

  it('gives the number where a room has one, on the card and at the end', () => {
    expect(cardFor('survivor', 6)).toMatch(/Three of you/);
    expect(cardFor('hermit', 6)).toMatch(/three escape/);
    expect(cardFor('traitor', 6)).toMatch(/three escape/);
    expect(cardFor('traitor', 5)).toMatch(/half escape/);
    for (const who of ['survivor', 'traitor', 'clown'] as const) for (const room of [0, 3, 5, 7, 8]) expect(cardFor(who, room)).toBe(CARD[who]);
    const end = (away: number, room: number) => tooFew({ players: Array.from({ length: room }, (_, id) => ({ id, role: id ? 'survivor' : 'killer', status: id && id <= away ? 'escaped' : 'ghost', seat: 0 })) as Player[] });
    expect([end(0, 6), end(2, 6), end(3, 6), end(1, 5)]).toEqual(['', 'Three had to escape.', '', '']);
    // The title says three got away: two of the crew and the traitor.
    const sold = ['killer', 'traitor', 'survivor', 'survivor', 'survivor', 'survivor'].map((role, id) => ({ id, role, status: id && id < 4 ? 'escaped' : 'ghost', seat: 0 })) as Player[];
    expect(tooFew({ players: sold })).toBe('Three had to escape, not counting the traitor.');
  });

  it('says the traitor stays when half of them leave, as the rules do', () => {
    const { game, world, story, next } = match(true);
    const [t, ...rest] = [T, A, B].map((i) => world.players[i]);
    // Two of the crew, one of them leaves: the totem takes the traitor all the same.
    world.players[C].role = 'traitor';
    (game.weight as any).deeds.set(T, ['tell']);
    [t, rest[0]].forEach((p) => (p.status = 'escaped'));
    world.players[C].role = 'killer';
    game.weight.settle();
    expect(t.status).toBe('ghost');
    Object.assign(t, { status: 'up', deal: Deal.paid });
    story.bargain(t, { ...story.before[T], role: 'traitor', deal: Deal.tell });
    expect(next(T)).toMatch(/half of them leave/);
    expect(next(T)).not.toMatch(/most of them/);
    // With six the number is told instead.
    const many = world.players.length;
    while (world.players.length < 6) world.players.push({ ...world.players[A], id: world.players.length });
    story.next.delete(T);
    story.bargain(t, { ...story.before[T], role: 'traitor', deal: Deal.tell });
    expect(next(T)).toMatch(/\{n\} of them leave/);
    expect((story.next.get(T) as { words: { n: number } }).words.n).toBe(3);
    world.players.length = many;
    story.next.delete(T);
    story.bargain(t, { ...story.before[T], role: 'traitor', deal: Deal.tell });
    // Told on a friend: nobody is down yet, and no hands were needed.
    expect(next(T)).not.toMatch(/One down|Nice hands/);
  });

  it('calls only a part of the boat a part', () => {
    const { world, story, next } = match(true);
    const p = world.players[T];
    for (const deal of [Deal.tell, Deal.paid]) {
      p.deal = deal;
      story.next.clear();
      story.bargain(p, { ...story.before[T], role: 'survivor', deal: Deal.asked });
      expect(next(T)).not.toMatch(/\bpart\b/);
    }
  });

  it('never says somebody refused who was never asked, nor that all are honest once one has confessed', () => {
    const { game, world, story } = match();
    const holder = world.players[A];
    world.belly = 100;
    world.killerWait = 99;
    for (const i of game.parts) i.holder = IN_BOAT;
    const hints = () => { let all = ''; for (let n = 0; n < 60; n++) { story.lastHint = ''; story.seen.clear(); story.hint(world, holder); all += tips(game.events.splice(0), A); } return all; };
    const before = hints();
    expect(before).toMatch(/no deal with me/);
    expect(before).not.toMatch(/said no|everyone a deal|I did ask|quite hurt/);
    game.weight.acts.push({ what: 'confessed', by: B, to: C, at: 90 });
    expect(hints()).not.toMatch(/honest|deal|trust/);
  });
});

describe('what everybody reads', () => {
  it('does not say a traitor was caught at the boat: it can be anywhere', () => {
    const { world, step } = match(true);
    world.players[T].caught = true;
    const news = step().filter((e) => e.type === 'news').map((e) => (e as { text: string }).text);
    expect(news).toEqual(['A traitor was caught']);
  });
});

describe('where a part lies', () => {
  const visit = (lie: boolean, moved: boolean) => {
    const { game, world, story, next } = match();
    const [here, away] = PLACES;
    const part = game.parts[0];
    // It was told to be here. Meanwhile somebody may have carried it.
    const at = lie === moved ? here : away;
    Object.assign(part, { holder: -1, x: at.x, z: at.z });
    expect(nearestPlace(part).name).toBe(at.name);
    const p = world.players[A];
    Object.assign(p, { x: here.x, z: here.z });
    story.seen.add(here.name);
    story.sent = { to: A, place: here.name, item: part.id, lie };
    story.enter(p);
    return next(A);
  };
  it('is praised only while it is still there', () => {
    expect(visit(false, false)).toMatch(/here/);
    expect(visit(false, true)).toBe('');
  });
  it('is no lie any more once somebody has brought it there', () => {
    expect(visit(true, false)).toMatch(/lie/);
    expect(visit(true, true)).toBe('');
  });
  it('is never up in a tower or up the stairs: parts lie on the ground', () => {
    for (const line of Object.values(RIDDLE)) expect(line).not.toMatch(/^Up /);
  });
});

describe('what you did', () => {
  it('speaks of your lantern only while it burns', () => {
    const near = (lantern: boolean) => {
      const { game, world, story } = match();
      const p = world.players[A];
      world.belly = 100;
      p.lantern = lantern;
      Object.assign(world.players[K], { x: p.x + 6, z: p.z });
      story.rng = () => 0.99;
      story.hint(world, p);
      return tips(game.events, A);
    };
    expect(near(true)).toMatch(/lantern/);
    expect(near(false)).not.toMatch(/lantern/);
    expect(near(false)).toMatch(/Stop breathing/);
  });

  const falls = (change: Partial<Item>) => {
    const { game, world, step, next } = match();
    const k = world.players[K];
    const i = world.items.find((o) => o.kind === 'coconut' && !o.fake)!;
    Object.assign(i, { holder: -1, thrower: A, x: k.x, z: k.z, hot: 1, ...change });
    step();
    i.hot = 0;
    k.limp = 1.5;
    step();
    void game;
    return next(A);
  };
  it('praises a coconut that hit him, and not one that lay there when he fell, nor a fish', () => {
    expect(falls({})).toMatch(/hit him/);
    expect(falls({ hot: 0 })).toBe('');
    expect(falls({ kind: 'fish' })).toBe('');
  });

  it('knows what you feed it after you have thrown something', () => {
    const { world, story, step } = match();
    const p = world.players[A];
    story.pockets[A] = ['fish', 'coconut'];
    story.before[A].food = p.food = 2;
    p.food = 1;
    step();
    expect(story.pockets[A]).toEqual(['coconut']);
  });

  it('remembers nothing that is not so', () => {
    expect(HIDING_SPOTS.some((h) => /cupboard|hole/.test(h.kind))).toBe(false);
    const { world, story, tale } = match();
    tale(B).fed = 2;
    Object.assign(tale(A), { hidden: 40, carried: 90 });
    story.mood = 2;
    let all = '';
    for (let n = 0; n < 40; n++) { story.seen.clear(); all += story.recall(world, world.players[A]) ?? ''; }
    expect(all).toMatch(/hid/);
    expect(all).not.toMatch(/cupboard|that hole/);
    expect(all).toMatch(/haven't fed me/);
    expect(all).not.toMatch(/Nobody has fed me/);
  });

  it('does not count a traitor whom friends struck down as his', () => {
    const down = (far: number) => {
      const { world, step, next } = match(true);
      Object.assign(world.players[T], { status: 'down', x: world.players[K].x + far, z: world.players[K].z });
      step();
      return next(K);
    };
    expect(down(2)).not.toBe('');
    expect(down(60)).toBe('');
  });

  it('names what the trap of the clown looked like', () => {
    const { game, world, step, next } = match();
    const kinds = new Set(world.items.filter((i) => i.fake).map((i) => i.kind));
    expect([...kinds]).toEqual(['coconut']);
    const { x, z } = world.players[A];
    game.events.push({ type: 'sound', name: 'honk', x, z });
    step();
    expect(next(A)).toMatch(/not a coconut/);
    expect(next(A)).not.toMatch(/bandage/);
  });

  it('does not say the dead are only lying down', () => {
    const { world, story, next } = match();
    for (const i of [T, B, C]) world.players[i].status = 'ghost';
    story.whisper(world);
    expect(next(A)).toMatch(/Just you now/);
    expect(next(A)).not.toMatch(/lying down/);
  });
});

describe('how it ended', () => {
  it('sees who was found after being told on, and who was not', () => {
    const { world, end, act, about, tale } = match(true);
    end([]);
    act('told', T, A);
    expect(about(T)).not.toHaveProperty('told');
    tale(A).downAt = { time: 70, left: 50, place: 'Swamp', hiding: false, totem: false, part: '' };
    expect(about(T).told).toBe('Told him where Ann was. He found Ann.');
    world.players[A].status = 'escaped';
    expect(about(A).soldby).toBe('Sold by Tom. Got home anyway.');
    expect(about(T).t5).not.toMatch(/with the rest/);
  });

  it('carries home only whoever still lay there', () => {
    const { story, end, about, tale } = match();
    end([A, B]);
    tale(A).lift = B;
    expect(about(A)).not.toHaveProperty('lift');
    story.before[A].status = 'down';
    tale(A).downAt = { time: 60, left: 50, place: 'Swamp', hiding: false, totem: false, part: '' };
    expect(about(A)).toHaveProperty('lift');
    expect(about(A)).not.toHaveProperty('late');
  });

  it('counts a part that was stolen and fitted again once', () => {
    const { end, about, tale } = match();
    end([A]);
    tale(A).fitted = ['battery', 'battery'];
    expect(about(A)).not.toHaveProperty('fixer');
    tale(A).fitted = ['battery', 'battery', 'propeller'];
    expect(about(A).fixer).toMatch(/Fitted the battery and the propeller/);
    expect(about(A).fixer).not.toMatch(/two of them|most of the boat/);
  });

  it('knows whether the boat was whole, and whether it is still there', () => {
    const { game, end, about, tale } = match();
    end([]);
    tale(A).fitted = ['battery'];
    expect(about(A).fixer).toMatch(/never came/);
    expect(about(A).fixer).not.toMatch(/still looks lovely/);
    for (const i of game.parts) i.holder = IN_BOAT;
    expect(about(A).fixer).not.toMatch(/never came/);
    end([B]);
    expect(about(A)).not.toHaveProperty('fixer');
    expect(about(A).used).toMatch(/without you/);
  });

  it('calls nobody eaten who is alive, and nobody first who may not have been', () => {
    const { world, story, end, about, tale } = match();
    end([B]);
    tale(A).fed = 3;
    tale(A).ghostAt = 80;
    tale(C).ghostAt = 95;
    expect(about(A).fed).toMatch(/It ate you/);
    expect(about(A)).toHaveProperty('first');
    // Cat died first, came back and died again.
    story.rose.add(C);
    expect(about(A)).not.toHaveProperty('first');
    Object.assign(world.players[A], { status: 'up', x: BOAT.x + 90 });
    expect(about(A)).not.toHaveProperty('fed');
  });

  it('speaks to you, who alone can read it', () => {
    const { world, end, about, tale, act } = match(true);
    end([B]);
    Object.assign(tale(A), { saved: [T], savedBy: [C], fitted: ['battery'], fed: 2 });
    act('gave', A, C);
    const left = Object.values(about(A)).join(' | ');
    world.players[A].status = 'escaped';
    const home = Object.values(about(A)).join(' | ');
    for (const all of [left, home]) expect(all as string).not.toMatch(/for them|without them|ate them|their own|sold them|last coconut/);
  });
});

it('the cards name a thing as it was', () => {
  const says = (title: string, what?: string) => factOf({ title, who: 0, to: -1, n: 4, film: {} as never, ...(what && { what }) }, () => 'Ann');
  // Five metres is further than his arm.
  expect(says('neighbour')).not.toMatch(/reach/);
  // "Left alone" also means that everybody else had gone.
  expect(says('solo')).not.toBe('Left alone');
  expect(says('luggage')).toMatch(/carried/);
  expect(says('dancer')).not.toMatch(/danced/);
});

it('the last line of the tutorial can be read while it stands', () => {
  const files = import.meta.glob<string>('../src/sim/school/first.ts', { query: '?raw', import: 'default', eager: true });
  const line = /id: 'end', say: '([^']*)'/.exec(files['../src/sim/school/first.ts'])![1];
  const stands = readFor(line);
  // Thirteen letters a second is quick for somebody whose language it is not.
  expect(line.length / stands).toBeLessThan(13);
});
