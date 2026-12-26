/** Nobody can find out who the traitor is by looking at what their browser is sent. */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { hideSecrets, mayHear, packFrame, packInfo, readSnap, writeSnap, type Frame } from '../src/net/wire';
import { unpackFrame } from '../src/net/wire';
import { Fallen } from '../src/fallen';
import { LONG } from './play';
import { Bots } from '../src/sim/bots';
import { HostSession } from '../src/net/session';
import { Game, IN_BOAT, TICK, idleInput, type GameEvent, type Input, type Phase, type Seat } from '../src/sim/game';
import { HELM, makeRng } from '../src/sim/island';
import { physicsReady } from '../src/sim/physics';
import type { MatchNight } from '../src/sim/twists';
import { saysTonight } from '../src/story';
import { meadow, moveTo, people } from './play';

beforeAll(() => physicsReady);
beforeEach(() => void vi.useFakeTimers({ toFake: ['performance'] }));
afterEach(() => void (vi.useRealTimers(), vi.restoreAllMocks()));

const SEED = 1234567891;
const FRIENDS: Seat[] = Array.from({ length: 6 }, (_, i) => ({ name: `P${i}`, bot: false, look: i }));

/** What the host sends everybody in a whole evening: before, during and after. Seat 0 is the host. */
function evening(traitor: number, seconds: number, act: (game: Game, second: number) => void = () => undefined, press: (id: number, second: number) => Partial<Input> = () => ({}), twist?: MatchNight) {
  vi.spyOn(crypto, 'getRandomValues').mockImplementation((a) => a);
  const rng = makeRng(8);
  // P5 is the killer. The traitor has signed before anybody was sent anything.
  const friends = FRIENDS.map((s, i): Seat => ({ ...s, wants: i === 5 ? 'killer' : i === traitor ? 'traitor' : 'survivor' }));
  const sent = new Map<string, unknown[]>();
  const add = (peer: string, m: unknown) => sent.set(peer, [...(sent.get(peer) ?? []), m]);
  const seats = new Map([['a', 1], ['b', 2], ['c', 3], ['d', 5]]);
  const all = (m: unknown) => { for (const peer of seats.keys()) add(peer, m); };
  const host = new HostSession(friends, seats, 0, SEED, (peer, bytes) => add(peer, bytes), 7, all, rng, undefined, undefined, twist);
  all(host.about);
  const { game } = host;
  expect(game.world.players.map((p) => p.role).join()).toBe(FRIENDS.map((_, i) => (i === 5 ? 'killer' : i === traitor ? 'traitor' : 'survivor')).join());
  for (let t = 0; t < seconds / TICK; t++) {
    vi.advanceTimersByTime(TICK * 1000);
    if (t % 60 === 0) act(game, t / 60);
    // Everybody plays from here, so nobody's keys have to come over a line.
    for (const p of game.world.players) {
      p.bot = false;
      if (p.id) game.drive(p, { ...idleInput(p.aim), here: true, ...press(p.id, t * TICK) });
    }
    (host as unknown as { drive(): void }).drive = () => undefined;
    const before = sent.get('a')?.length;
    host.tick({ ...idleInput(), here: true });
    // As if every browser answered at once. Without that the first events are sent again and again, and whoever is silent becomes a computer player.
    if (twist && sent.get('a')?.length !== before) for (const r of (host as unknown as { remotes: Map<string, { unheard: unknown[]; quiet: number }> }).remotes.values()) Object.assign(r, { unheard: [], quiet: 0 });
  }
  return { host, game, sent };
}
/** The words and numbers in it, put together as a curious guest would. */
function read(list: unknown[], match: number): { frames: Frame[]; events: GameEvent[]; info: string } {
  const older = new Map<number, Frame>();
  const frames: Frame[] = [];
  const events: GameEvent[] = [];
  for (const m of list) {
    if (!(m instanceof Uint8Array)) continue;
    const s = readSnap(m, match, older)!;
    older.set(s.n, s.frame);
    frames.push(s.frame);
    events.push(...s.events.map((e) => e.e));
  }
  return { frames, events, info: list.filter((m) => !(m instanceof Uint8Array)).map((m) => JSON.stringify(m)).join() };
}

describe('a guest', () => {
  it('is sent the very same moments whoever the traitor is, from the first message on', () => {
    // The opening, some play, and the red moon.
    const act = (g: Game, s: number) => { if (s === 12) g.world.hunger = 99.9; };
    const [one, other] = [1, 4].map((traitor) => evening(traitor, 20, act));
    // Only the totem's choice of words may differ: which joke comes next is secret luck.
    const seen = (e: typeof one, peer: string) => {
      const { frames, events, info } = read(e.sent.get(peer)!, e.host.match);
      return [...frames, ...events.map((v) => ({ ...v, text: '' })), info].map((v) => JSON.stringify(v));
    };
    const same = (peer: string) => {
      const [a, b] = [seen(one, peer), seen(other, peer)];
      return a.length === b.length && a.every((v, i) => v === b[i]);
    };
    expect(seen(one, 'b').length).toBeGreaterThan(400);
    for (const peer of ['b', 'c', 'd']) expect(same(peer), peer).toBe(true);
    // The traitor does learn it.
    expect(same('a')).toBe(false);
  });

  it.each([false, true])('is sent the same bytes whoever hears the boar line later (radio %s)', (radio) => {
    // Long enough for the bargain (from second 7), the line after it (17) and the killer's (25).
    const nights = [1, 4].map((traitor) => evening(traitor, 28, undefined, undefined, { twist: 'beast', radio }));
    const events = (n: number, peer: string) => read(nights[n].sent.get(peer)!, nights[n].host.match).events;
    const lines = (n: number, peer: string) => events(n, peer).filter((e) => e.type === 'tip' && saysTonight(e.text));
    for (const peer of ['a', 'b', 'c', 'd']) expect(lines(0, peer), peer).toHaveLength(1);
    // Every line that reaches a browser is for whoever sits there: nobody sees what others read, nor when.
    for (const [peer, seat] of [['a', 1], ['b', 2], ['c', 3], ['d', 5]] as const) {
      for (const e of events(0, peer)) if (e.type === 'tip') expect(e.to, peer).toBe(seat);
    }
    // Message by message, their sizes too, until the totem's own luck chooses other jokes: only the traitor's own differ.
    const bytes = (n: number, peer: string) => nights[n].sent.get(peer)!.map((m) => (m instanceof Uint8Array ? m.join() : JSON.stringify(m)));
    const differs = (peer: string) => { const [a, b] = [bytes(0, peer), bytes(1, peer)]; return a.length !== b.length ? 0 : a.findIndex((v, i) => v !== b[i]); };
    for (const peer of ['b', 'c', 'd']) expect(differs(peer), peer).toBe(-1);
    expect(differs('a')).toBeGreaterThanOrEqual(0);
  });

  it('learns nothing from a shot, whoever fires it and whoever it hits', () => {
    // P1 shoots P2, once as the traitor and once with the traitor somewhere else.
    const act = (g: Game, s: number) => {
      if (s !== 8) return;
      const [, by, hit] = g.world.players;
      const gun = g.world.items.find((i) => i.kind === 'musket')!;
      g.physics.takeItem(gun.id);
      Object.assign(gun, { holder: by.id, loaded: true });
      by.carry = gun.id;
      const at = meadow();
      moveTo(by, at.x, at.z);
      by.aim = by.yaw = 0;
      // Close by: a meadow may slope, and a level shot goes over the head of whoever stands lower.
      moveTo(hit, at.x, at.z + 1.5);
    };
    const [one, other] = [1, 4].map((traitor) => evening(traitor, 12, act, (id, s) => (id === 1 && s >= 8 ? { yaw: 0, first: true, act: s > 8.1 && s < 8.13 } : {})));
    for (const peer of ['b', 'c', 'd']) {
      const [a, b] = [one, other].map((e) => read(e.sent.get(peer)!, e.host.match));
      // Until they are confirmed, the same ones are sent again.
      const once = (type: string) => [...new Set(a.events.filter((e) => e.type === type).map((e) => JSON.stringify(e)))].map((e) => JSON.parse(e));
      expect(once('shot')).toMatchObject([{ by: 1, hit: 2 }]);
      expect(once('ping').filter((e) => e.why === 'shot')).toHaveLength(1);
      expect(JSON.stringify(a.frames)).toBe(JSON.stringify(b.frames));
      expect(a.events.map((e) => ({ ...e, text: '' }))).toEqual(b.events.map((e) => ({ ...e, text: '' })));
    }
  });

  it('is told of the whisper only as the killer, and never by name', () => {
    const { host, sent } = evening(1, 12, (g) => {
      // Somebody close by to lie about.
      const [friend, traitor] = g.world.players;
      traitor.food = 0;
      moveTo(friend, traitor.x + 1, traitor.z);
    }, (id, s) => ({ feed: id === 1 && s > 8 && s < 8.02 }));
    const whispers = (peer: string) => read(sent.get(peer)!, host.match).events.filter((e) => e.type === 'ping' && e.why === 'reveal');
    expect(whispers('d')).not.toHaveLength(0);
    for (const peer of ['a', 'b', 'c']) expect(whispers(peer)).toHaveLength(0);
    for (const e of whispers('d')) expect(Object.keys(e).sort()).toEqual(['type', 'why', 'x', 'z']);
  });

  it('never gets the seed, in any phase', () => {
    const { host, game, sent } = evening(1, 12, (g, s) => {
      if (s === 10) g.world.players.forEach((p) => p.role !== 'killer' && (p.status = 'ghost'));
    });
    expect(game.world.phase).toBe('over');
    for (const [peer, list] of sent) {
      const { frames, events, info } = read(list, host.match);
      expect(info + JSON.stringify(events), peer).not.toContain(String(SEED));
      expect(frames.flat(2)).not.toContain(SEED);
      expect(info).not.toMatch(/seed|traitor/i);
    }
  });
});

describe('at any moment', () => {
  it.each<Phase>(['reveal', 'play'])('of "%s", what anybody else is sent does not depend on the traitor', (phase) => {
    const { world } = new Game(people(6), 3, 7);
    world.phase = phase;
    for (const status of ['up', 'down', 'ghost'] as const) {
      for (let viewer = 0; viewer < 6; viewer++) {
        const seen = new Set([-1, 1, 2, 3, 4, 5].filter((t) => t !== viewer).map((traitor) => {
          world.players.forEach((p) => p.id && Object.assign(p, { role: p.id === traitor ? 'traitor' : 'survivor', status }));
          const frame = packFrame(world, viewer);
          return JSON.stringify([frame, packInfo(world), [...writeSnap({ match: 1, n: 1, base: 0, tick: 1, ack: 0, events: [] }, frame, undefined)]]);
        }));
        expect(seen.size, `viewer ${viewer}, ${status}`).toBe(1);
      }
    }
  });

  it('the map remembers a dropped part only for who was near when it fell', () => {
    const drop = (traitor: number) => {
      const game = new Game(people(6), 3, 7);
      const { world } = game;
      world.phase = 'play';
      world.players.forEach((p) => p.id && (p.role = p.id === 5 ? 'killer' : p.id === traitor ? 'traitor' : 'survivor'));
      const part = game.parts[0];
      // P1 lets it fall. P2 and the killer stand near, P3 and P4 are far away.
      world.players.forEach((p, i) => Object.assign(p, { x: [90, 1, 10, 40, 90, 5][i], z: 0 }));
      // P4 comes back into the match only when it lies there already.
      const maps = world.players.map(() => new Fallen());
      const sent = (from: number) => maps.forEach((map, i) => {
        if (i === 4 && from === 0) return;
        const seen = unpackFrame(packFrame(world, i), packInfo(world));
        map.update(seen, seen.players[i], from);
      });
      Object.assign(part, { holder: 1, x: 0, z: 0 });
      sent(0);
      part.holder = -1;
      sent(1);
      // Going there later does not show that it was seen to fall.
      world.players[3].x = world.players[4].x = 3;
      sent(2);
      return maps.map((map) => [...map.fell.keys()].includes(part.id));
    };
    for (const traitor of [2, 3]) expect(drop(traitor)).toEqual([false, true, true, false, false, false]);
  });

  it('a thief shows only the part in their hands', () => {
    const steal = (role: 'traitor' | 'survivor') => {
      const game = new Game(people(5), 3, 7);
      Object.assign(game.world, { phase: 'play', killerWait: 99 });
      const p = game.world.players[1];
      p.role = role;
      moveTo(p, HELM.x, HELM.z, 1.5);
      const part = game.parts[0];
      part.holder = IN_BOAT;
      game.physics.takeItem(part.id);
      game.drive(p, { ...idleInput(), feed: true });
      // The survivor gets it by hand, to compare.
      if (role === 'survivor') {
        (p.carry = part.id), (part.holder = p.id);
        // Theirs is from the totem: loyal people get the same mark.
        (game.weight as unknown as { glow: number[] }).glow[1] = 2;
      }
      game.step();
      return JSON.stringify(packFrame(game.world, 2));
    };
    expect(steal('traitor')).toBe(steal('survivor'));
  });

  it('nobody wears a mark that only a traitor can get', () => {
    // Both deeds done leaves 3. Loyal people come to 2 at most, by carrying the totem.
    const mark = (role: 'traitor' | 'survivor', as: number) => {
      const game = new Game(people(5), 3, 7);
      Object.assign(game.world, { phase: 'play' });
      Object.assign(game.world.players[1], { role, mark: as });
      const guest = unpackFrame(packFrame(game.world, 2), packInfo(game.world)).players[1].mark;
      const host = new HostSession(game, new Map(), 2, 0, () => undefined);
      host.frame(1);
      const own = host.world.players[1].mark;
      host.end();
      return [guest, own];
    };
    expect(mark('traitor', 3)).toEqual(mark('survivor', 2));
    // The flare is meant to be seen by all.
    expect(mark('traitor', 4)).toEqual([4, 4]);
  });

  it('the host\'s own screen keeps the numbers nobody may see', () => {
    const { world } = new Game(people(4), 3, 7);
    const shown = [[19, 30], [40, 60]].map((pair) => pair.map((belly) => {
      const w = Object.assign(structuredClone(world), { belly, hunger: belly });
      hideSecrets(w);
      return JSON.stringify([w.belly, w.hunger]);
    }));
    for (const [a, b] of shown) expect(a).toBe(b);
  });
});

/** Betrayal is chosen in the middle of a match now (weight.ts), so it is looked for in whole matches, not at the start. */
describe('who sold whom', () => {
  /** Not in every match does somebody sell the others, and which ones changes with the bots. */
  let matches = 0, betrayed = 0;
  it.each(LONG ? [1, 2, 3, 4, 5, 6, 7, 8] : [3, 5])('is in nothing a guest is sent before the end (match %i)', (seed) => {
    const seats: Seat[] = Array.from({ length: 5 }, (_, i) => ({ name: `P${i}`, bot: true, look: i, owed: i === 2 }));
    const game = new Game(seats, seed);
    const bots = new Bots(game, seed);
    const { world } = game;
    const secret = { role: 'survivor', deal: 0, dealTime: 0, grace: 0, trick: 0, paid: false } as const;
    let sold = 0;
    let last: GameEvent[] = [];
    for (let t = 0; world.phase !== 'over' && t < 1200 / TICK; t++) {
      for (const p of world.players) game.drive(p, bots.think(p));
      game.step();
      last = game.events.splice(0);
      for (const e of last) if (e.type === 'ping') bots.hear(e);
      if (world.phase !== 'play') continue;
      for (const e of last) {
        for (const viewer of world.players) {
          if (!mayHear(e, viewer, world)) continue;
          expect(e.type).not.toBe('end');
          if (e.type === 'tip') expect(e.to).toBe(viewer.id);
          if (e.type === 'ping' && e.why === 'reveal') expect(viewer.role).toBe('killer');
          if (e.type === 'news' && !world.players.some((p) => p.caught)) expect(e.text).not.toMatch(/traitor|sold|sell|deal/i);
        }
      }
      if (t % 30) continue;
      const traitor = world.players.find((p) => p.role === 'traitor');
      if (traitor) sold++;
      expect(JSON.stringify(packInfo(world))).not.toMatch(/traitor|owed|acts|deal/);
      // The same moment with nobody in debt to anybody: whoever looks on is sent the very same numbers.
      for (const viewer of world.players) {
        const clean = { ...world, players: world.players.map((p) => (p === viewer || p.role === 'killer' ? p : { ...p, ...secret })) };
        expect(JSON.stringify(packFrame(world, viewer.id))).toBe(JSON.stringify(packFrame(clean, viewer.id)));
      }
    }
    expect(world.phase).toBe('over');
    matches++;
    if (sold) betrayed++;
    expect(last.filter((e) => e.type === 'end')).toMatchObject([{ acts: game.weight.acts }]);
    game.physics.free();
  });
  it('was looked for in matches with a traitor', () => expect(betrayed).toBeGreaterThanOrEqual(matches / 2));
});
