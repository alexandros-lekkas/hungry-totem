/** The balloon: a second way out, for one or two. */
import { beforeAll, describe, expect, it } from 'vitest';
import { Game, IN_BOAT, ON_GROUND, calledOff, didWin, type Player } from '../src/sim/game';
import { thumbOffer } from '../src/thumb';
import { CARRIES, CUT, CUT_ALONE, CALL, DRIFT, HANGS, STAY, TEAM, basketAt, clearing, flew, flyFor, inSky, landed, radioSpot, seated, seatsFor, wakesUp } from '../src/sim/balloon';
import { BOAT, buildIsland, dist, isBlocked, landHeight, sizeFor } from '../src/sim/island';
import { physicsReady } from '../src/sim/physics';
import { STANDS } from '../src/sim/prizes';
import { HIMSELF, SUNK, UNSEEN, asSeen } from '../src/sim/gimmick';
import { mainOffer, wordOf } from '../src/sim/offer';
import { guessGame, loadGame, saveGame } from '../src/sim/save';
import { saysTonight } from '../src/story';
import { looseSolids } from '../src/sim/twists';
import { heard, moveTo, people, run, tap } from './play';

beforeAll(() => physicsReady);

function out(n = 5, seed = 1): Game {
  const game = new Game(people(n), seed, undefined, undefined, undefined, 'balloon');
  Object.assign(game.world, { phase: 'play', killerWait: 0 });
  run(game, 1.5);
  game.world.time = 25;
  game.world.out!.on = true;
  game.events = [];
  for (const p of game.world.players) moveTo(p, BOAT.x * 0.2 + p.id, BOAT.z * 0.2);
  return game;
}
/** Help has been called and is on the ground. */
function down(n = 5): Game {
  const game = out(n);
  const o = game.world.out!;
  const [a] = crew(game);
  at(game, a);
  o.call = 0.97;
  run(game, 3, hold(a));
  expect(o.comes).toBeGreaterThan(game.world.time + DRIFT - 4);
  o.comes = game.world.time + 0.05;
  run(game, 0.2);
  expect(landed(o, game.world.time)).toBe(true);
  return game;
}
/** At the radio. */
function at(game: Game, p: Player, way = 0): void {
  const { radio } = game.world.out!;
  moveTo(p, radio.x + Math.sin(way) * 1.3, radio.z + Math.cos(way) * 1.3);
  p.aim = p.yaw = way + Math.PI;
}
const crew = (game: Game) => game.world.players.filter((p) => p.role !== 'killer');
/** Beside the basket and looking at it. */
function beside(game: Game, p: Player, way = 0): void {
  const { at } = game.world.out!;
  moveTo(p, at.x + Math.sin(way) * 1.7, at.z + Math.cos(way) * 1.7);
  p.aim = p.yaw = way + Math.PI;
}
const hold = (...who: Player[]) => (id: number) => (who.some((p) => p.id === id) ? { use: true } : {});
function filled(game: Game): Player[] {
  const [a, b] = crew(game);
  beside(game, a);
  beside(game, b, 1.6);
  run(game, 0.1);
  return [a, b];
}
const climb = (game: Game, p: Player) => tap(game, p.id, { use: true, tapUse: true });

describe('the balloon', () => {
  it('has the totem say once, to the crew alone, that there is a choice', () => {
    const game = out();
    const told: { to: number; text: string }[] = [];
    game.world.players.forEach((p) => (p.bot = false));
    for (let i = 0; i < 20 * 60; i++) {
      run(game, 1 / 60);
      told.push(...game.events.filter((e) => e.type === 'tip'));
      game.events = [];
    }
    const lines = told.filter((t) => t.text === 'Use the radio to call a balloon for one.');
    expect(lines.map((t) => t.to).sort()).toEqual(crew(game).map((p) => p.id));
    // The screen lets it through, though it points at no place.
    expect(saysTonight(lines[0].text)).toBe(true);
  });
  it('shows whoever flies no more of the killer than the living see', () => {
    const game = out();
    const [a, b] = crew(game);
    const k = game.world.players.find((p) => p.role === 'killer')!;
    Object.assign(a, { status: 'escaped', seat: 1 });
    for (const guise of [3, SUNK, UNSEEN]) {
      k.guise = guise;
      const [up, down] = [a, b].map((p) => asSeen(game.world, p.id));
      const him = (w: typeof game.world) => { const { role, status, guise: worn, look } = w.players[k.id]; return { role, status, worn, look }; };
      for (const sense of ['eyes', 'ears', 'signs'] as const) expect(him(up[sense])).toEqual(him(down[sense]));
      expect(up.signs).not.toBe(game.world);
    }
    // Whoever left by boat has no part in it any more.
    a.seat = 0;
    expect(asSeen(game.world, a.id).eyes).toBe(game.world);
  });
  it('stands in the sky of whoever wakes, unless they wake beside a prize and look at that', () => {
    let seen = 0, all = 0;
    for (const map of [3, 7, 12]) {
      const game = new Game(people(5), map, undefined, undefined, undefined, 'balloon');
      const o = game.world.out!;
      for (const p of crew(game)) {
        const off = Math.atan2(o.radio.x - p.x, o.radio.z - p.z) - p.aim;
        if (!STANDS.some((s) => dist(s, p) < 3.6)) {
          all++;
          if (Math.cos(off) > 0.8 && inSky(o, p)) seen++;
        }
        expect(wakesUp(o, p)).toBeLessThanOrEqual(0.3);
      }
    }
    // One in each of the three matches at most.
    expect(all).toBeGreaterThan(8);
    expect(seen / all).toBeGreaterThan(0.75);
  });
  it('is only there when asked for', () => {
    expect(new Game(people(5), 1).world.out).toBeUndefined();
    // Three or four have the boat alone.
    expect(new Game(people(4), 1, undefined, undefined, undefined, 'balloon').world.out).toBeUndefined();
    expect([5, 6, 7, 8].map(seatsFor)).toEqual([1, 1, 2, 2]);
  });

  it('stands in the open, far from the boat, on every island', () => {
    for (const map of [2, 21, 77, 4242]) {
      buildIsland(map, sizeFor(5));
      const [a, b] = [clearing(), clearing()];
      expect(a).toEqual(b);
      expect(dist(a.at, BOAT)).toBeGreaterThan(90);
      // On the ground, not on somebody's porch.
      expect(Math.abs(a.at.y - landHeight(a.at.x, a.at.z))).toBeLessThan(0.35);
      const { radio } = radioSpot(a.at);
      expect(radioSpot(a.at).radio).toEqual(radio);
      expect(isBlocked(radio.x, radio.z)).toBe(false);
      expect(dist(radio, BOAT)).toBeGreaterThan(55);
      expect(dist(radio, a.at)).toBeGreaterThan(30);
    }
  });

  it('begins at a radio, quicker with two, and everybody hears it', () => {
    const [one, two] = [out(), out()];
    const [a] = crew(one);
    at(one, a);
    run(one, 8, hold(a));
    const [c, d] = crew(two);
    at(two, c);
    at(two, d, 1.6);
    run(two, 8, hold(c, d));
    expect(one.world.out!.call).toBeCloseTo(8 / CALL, 1);
    expect(two.world.out!.call).toBeCloseTo((8 * TEAM) / CALL, 1);
    expect(heard(one, 'radio')).toBeGreaterThan(3);
    // Where it will land is nobody's to know yet.
    expect(one.world.out!.at).toEqual(one.world.out!.radio);
  });

  it.each([5, 8])('sleeps until only one part is missing, with %i people', (n) => {
    const game = out(n);
    const o = game.world.out!;
    const [a] = crew(game);
    const { parts } = game;
    o.on = false;
    for (const i of parts.slice(2)) i.holder = IN_BOAT;
    at(game, a);
    run(game, 1, hold(a));
    expect([o.on, o.call]).toEqual([false, 0]);
    expect(mainOffer(game.world, a)?.ticks).toEqual([parts.length - 2, parts.length - 1]);
    expect(mainOffer(game.world, a)?.text).toBe('Fit 1 more part');
    a.carry = parts[0].id;
    parts[0].holder = a.id;
    expect(mainOffer(game.world, a)).toMatchObject({ does: 'radio', uses: parts[0].kind, drop: false, seats: seatsFor(n), ticks: [parts.length - 2, parts.length - 1] });
    expect(thumbOffer(game.world, a)).toBeUndefined();
    expect(flyFor(game.world, a)).toBeUndefined();
    a.carry = -1;
    parts[0].holder = ON_GROUND;
    // The sign shows the first words: they must be all of them.
    expect(wordOf(mainOffer(game.world, a)!)).toBe(mainOffer(game.world, a)!.text);
    // A thumb is not invited to press what does nothing.
    expect(thumbOffer(game.world, a)).toBeUndefined();
    parts[1].holder = IN_BOAT;
    run(game, 1, hold(a));
    expect(o.on).toBe(true);
    a.carry = parts[0].id;
    expect(mainOffer(game.world, a)).toMatchObject({ text: 'Free your hands', drop: true, seats: seatsFor(n) });
    expect(thumbOffer(game.world, a)).toBeUndefined();
    a.carry = -1;
    expect(thumbOffer(game.world, a)?.does).toBe('radio');
    expect(o.call).toBeGreaterThan(0);
  });

  it('needs no words at the start, and the totem lets them look first', () => {
    const game = new Game(people(5), 1, undefined, undefined, undefined, 'balloon');
    game.world.players.forEach((p) => (p.bot = false));
    Object.assign(game.world, { phase: 'play', killerWait: 99, time: 4 });
    run(game, 9);
    const mine = crew(game).filter((p) => p.role === 'survivor').map((p) => p.id);
    expect(game.events.filter((e) => e.type === 'news' || (e.type === 'tip' && mine.includes(e.to)))).toEqual([]);
  });

  it('leaves the others all the time they want, and ends only when nobody plays any more', () => {
    const game = down();
    const [a] = filled(game);
    run(game, 0.1);
    climb(game, a);
    run(game, 0.1);
    run(game, CUT + 0.3, hold(a));
    // Long after, somebody still runs about.
    game.world.time += STAY * 2;
    game.untouched = 5;
    run(game, 1);
    expect(game.world.phase).toBe('play');
    game.untouched = STAY - 0.5;
    run(game, 0.3);
    expect(game.world.phase).toBe('play');
    run(game, 0.5);
    expect(game.world.phase).toBe('over');
    // The totem took them: his match, and nobody called it off.
    expect([calledOff(game.world), didWin(a, game.world.players), didWin(game.killer!, game.world.players)]).toEqual([false, true, true]);
  });

  it('is smashed by the killer and mended by the others', () => {
    const game = out();
    const [a] = crew(game);
    const killer = game.world.players.find((p) => p.role === 'killer')!;
    at(game, a);
    run(game, 8, hold(a));
    const said = game.world.out!.call;
    moveTo(a, 0, 0);
    at(game, killer, 3.1);
    run(game, 0.3, (id) => (id === killer.id ? { act: true } : {}));
    run(game, 1.5);
    expect(game.world.out!.broken).toBe(1);
    expect(game.world.out!.call).toBeLessThan(said * 0.6);
    moveTo(killer, 40, 0);
    at(game, a);
    expect(flyFor(game.world, a)).toBe('mend');
    run(game, 13, hold(a));
    expect(game.world.out!.broken).toBe(0);
  });

  it('comes over the island and straight down', () => {
    const game = down();
    const o = game.world.out!;
    expect(heard(game, 'answer')).toBe(1);
    expect(o.at).not.toEqual(o.radio);
    let last = basketAt(o, o.comes - DRIFT);
    // It has hung over the radio until now.
    expect(dist(last, o.radio)).toBeLessThan(0.1);
    expect(last.y).toBeCloseTo(o.radio.y + HANGS, 1);
    for (let t = DRIFT; t >= 0; t -= 0.5) {
      const b = basketAt(o, o.comes - t);
      expect(Math.hypot(b.x - last.x, b.y - last.y, b.z - last.z)).toBeLessThan(7);
      expect(b.y).toBeGreaterThanOrEqual(o.at.y - 1e-6);
      last = b;
    }
    expect(dist(last, o.at)).toBeLessThan(0.1);
  });

  it('takes two of eight and no third, and the match goes on for the others', () => {
    const game = down(8);
    const [a, b] = filled(game);
    const c = crew(game)[2];
    expect(game.world.out!.full).toBe(true);
    run(game, 0.1);
    climb(game, a);
    climb(game, b);
    beside(game, c, 3.1);
    run(game, 0.1);
    climb(game, c);
    expect(seated(game.world).map((p) => p.id).sort()).toEqual([a.id, b.id].sort());
    expect(mainOffer(game.world, a)?.behind).toBeUndefined();
    run(game, 0.1);
    run(game, CUT + 0.3, hold(a));
    expect(game.world.out!.left).toBeGreaterThan(0);
    expect([a, b].every(flew)).toBe(true);
    expect(flew(c)).toBe(false);
    run(game, 1);
    expect(game.world.phase).toBe('play');
    expect(didWin(a, game.world.players)).toBe(true);
    run(game, 12);
    expect(basketAt(game.world.out!, game.world.time).y).toBeGreaterThan(5);
    expect(Math.hypot(a.x - basketAt(game.world.out!, game.world.time).x)).toBeLessThan(2);
  });

  it('takes one of five, who is saved and has not won it for the others', () => {
    const game = down();
    const [a, b] = filled(game);
    run(game, 0.1);
    climb(game, a);
    climb(game, b);
    expect(seated(game.world)).toEqual([a]);
    run(game, 0.1);
    run(game, CUT + 0.3, hold(a));
    expect(flew(a)).toBe(true);
    const { players } = game.world;
    const [killer, others] = [players.find((p) => p.role === 'killer')!, players.filter((p) => p.role === 'survivor' && p !== a)];
    expect([didWin(a, players), didWin(killer, players)]).toEqual([true, true]);
    // He gets all the others while the engine has never run: his match, and not one that was called off.
    for (const q of others) q.status = 'ghost';
    run(game, 0.1);
    expect([game.world.phase, calledOff(game.world), didWin(killer, players)]).toEqual(['over', false, true]);
    // Over with somebody standing: called off, whoever is in the air.
    others[0].status = 'up';
    expect(calledOff(game.world)).toBe(true);
    // One more by boat, and it was half of them.
    others[0].status = 'escaped';
    expect(didWin(killer, players)).toBe(false);
  });

  it('leaves slower with an empty place, and shows whose it could be', () => {
    const game = down(8);
    const [a, b] = filled(game);
    run(game, 0.1);
    climb(game, a);
    run(game, 0.1);
    expect(mainOffer(game.world, a)?.behind).toHaveLength(1);
    run(game, CUT + 1, hold(a));
    expect(game.world.out!.left).toBe(0);
    run(game, CUT_ALONE - CUT, hold(a));
    expect(game.world.out!.left).toBeGreaterThan(0);
    expect(game.weight.acts.some((x) => x.what === 'left' && x.by === a.id && x.to === b.id)).toBe(true);
  });

  it('counts whose face the Clown wears among those it leaves behind, so that nothing gives him away', () => {
    const game = down(8);
    const [a, b] = filled(game);
    const c = crew(game)[2];
    climb(game, a);
    run(game, 0.1);
    const { at } = game.world.out!;
    const him = game.killer!;
    const signs = (near: Player | undefined, far: Player[]) => {
      for (const p of game.world.players) if (p !== a && p !== b) moveTo(p, at.x + 60, at.z);
      for (const p of far) moveTo(p, at.x + 60, at.z);
      if (near) moveTo(near, at.x + 4, at.z);
      return mainOffer(game.world, a)?.behind;
    };
    him.guise = HIMSELF;
    const alone = signs(undefined, [c]);
    const real = signs(c, []);
    expect(real).toHaveLength(2);
    him.guise = c.look % 8;
    // The Clown in their face beside the basket, the real one far away: the same picture as with the real one.
    expect(signs(him, [c])).toEqual(real);
    // And when he stands elsewhere it says nothing of him.
    expect(signs(undefined, [c])).toEqual(alone);
  });

  it('is torn by his knife, and can be filled again', () => {
    const game = down();
    const [a, b] = filled(game);
    const killer = game.world.players.find((p) => p.role === 'killer')!;
    moveTo(a, 0, 0);
    moveTo(b, 1, 0);
    beside(game, killer, 3.1);
    game.events = [];
    run(game, 0.3, (id) => (id === killer.id ? { act: true } : {}));
    run(game, 1.5);
    expect(heard(game, 'rip')).toBe(1);
    expect(game.world.out!.air).toBeLessThan(CARRIES);
    expect(game.world.out!.full).toBe(false);
    const { air } = game.world.out!;
    beside(game, a);
    run(game, 4, hold(a));
    expect(game.world.out!.air).toBeGreaterThan(air);
  });

  it('waits full for whoever comes later', () => {
    const game = down();
    // It used to be slack after 67 s.
    run(game, 75);
    expect(game.world.out!.full).toBe(true);
  });

  it('is no place to hide: he pulls you out', () => {
    const game = down();
    const [a] = filled(game);
    run(game, 0.1);
    climb(game, a);
    expect(a.seat).toBeGreaterThan(0);
    game.flight.spill(a, 0);
    expect(a.seat).toBe(0);
    expect(looseSolids(game.world).some((o) => Math.hypot(o.x - a.x, o.z - a.z) < Math.max(o.r, o.hx) * 0.9 && a.y < o.y1 - 0.1)).toBe(false);
  });

  it('goes on coming with a new host, to the same place', () => {
    const game = out();
    const [a] = crew(game);
    at(game, a);
    game.world.out!.call = 0.97;
    const back = guessGame(structuredClone(game.world));
    run(game, 3, hold(a));
    run(back, 3, hold(back.world.players[a.id]));
    expect(back.world.out!.at).toEqual(game.world.out!.at);
  });

  it('comes through a save, a new host and the wire', () => {
    const game = out();
    const [a] = crew(game);
    at(game, a);
    game.world.out!.call = 0.5;
    run(game, 1, hold(a));
    const was = game.world.out!.call;
    expect(was).toBeGreaterThan(0.3);
    for (const back of [loadGame(JSON.parse(JSON.stringify(saveGame(game)))), guessGame(structuredClone(game.world))]) {
      run(back, 1, hold(back.world.players[a.id]));
      expect(back.world.out!.call).toBeGreaterThanOrEqual(was);
    }
  });

  it('lets whoever has flown throw a light down, now and then, and nobody else', () => {
    const game = down(8);
    const [a, b] = filled(game);
    run(game, 0.1);
    climb(game, a);
    run(game, 0.1);
    run(game, CUT_ALONE + 0.5, hold(a));
    expect(a.status).toBe('escaped');
    const later = (seconds: number) => {
      game.world.time += seconds;
      run(game, 0.1);
    };
    const press = (p: typeof a, pitch: number) => run(game, 1 / 60, (id) => (id === p.id ? { tapUse: true, pitch } : {}));
    press(a, 0.6);
    expect(game.world.out!.flare).toBeUndefined();
    later(20);
    press(b, 0.6);
    expect(game.world.out!.flare).toBeUndefined();
    game.events = [];
    press(a, 0.6);
    const first = game.world.out!.flare!;
    expect(heard(game, 'flare')).toBe(1);
    expect(Math.hypot(first.x - a.x, first.z - a.z)).toBeLessThan(130);
    later(5);
    press(a, 0.8);
    expect(game.world.out!.flare).toEqual(first);
    later(16);
    // At the sky: nothing falls.
    press(a, -0.4);
    expect(game.world.out!.flare).toEqual(first);
    press(a, 0.8);
    expect(game.world.out!.flare!.from).toBeGreaterThan(first.from);
    // They had two.
    const { from } = game.world.out!.flare!;
    later(25);
    press(a, 0.8);
    expect(game.world.out!.flare!.from).toBe(from);
  });
});
