import { beforeAll, describe, expect, it } from 'vitest';
import { DUEL_FELL, DUEL_SIZE, DUEL_START, DUEL_TIME, HINTS, compare, duelOf, hunts, nextRound, placesFor, roughly, sinceHint, whyOf, winnerOf, type Duel, type Run } from '../src/sim/duel';
import { GONE, Game, IN_BOAT, ON_GROUND, TICK, idleInput, isPart } from '../src/sim/game';
import { mayHear } from '../src/net/wire';
import { BOAT, CAMP, DOCK, HELM, buildIsland, clearLine, dist, landHeight } from '../src/sim/island';
import { physicsReady } from '../src/sim/physics';
import { loadGame, saveGame } from '../src/sim/save';
import { joined } from '../src/sim/stranded';
import { RIDDLE, isOpening, placeOf } from '../src/story';
import { moveTo, people, run } from './play';

beforeAll(() => physicsReady);

const game = (d: Duel, map = 7, seed = 3) => new Game([0, 1].map((i) => ({ name: `P${i}`, bot: false, look: i, wants: i === hunts(d) ? 'killer' : 'survivor' } as const)), seed, map, undefined, DUEL_SIZE, undefined, false, d);
/** A round that has begun, with nothing falling about. */
function begun(d: Duel, ran = 0, seed = 3) {
  const g = game(d, 7, seed);
  g.physics.step = () => undefined;
  Object.assign(g.world, { phase: 'play', killerWait: 0, ran });
  const [k, p] = [g.killer!, g.world.players.find((q) => q.role !== 'killer')!];
  return { g, k, p, part: g.world.items.find(isPart)! };
}
const ran = (out: Run['out'], at: number, got: Run['got'], when = got ? at : 0): Run => ({ out, at, got, when });

describe('the duel', () => {
  it('has a score both sides can work out', () => {
    expect(compare(ran('escaped', 170, 4), ran('caught', 179, 3))).toBeLessThan(0);
    expect(compare(ran('escaped', 90, 4), ran('escaped', 80, 4))).toBeGreaterThan(0);
    // Each step is worth more than the one before, whenever and however it ended.
    for (const got of [1, 2, 3] as const) expect(compare(ran('time', DUEL_TIME, (got - 1) as Run['got']), ran('caught', 50, got))).toBeGreaterThan(0);
    // As far as each other: who was there sooner, not who lasted longer.
    expect(compare(ran('caught', 60, 2, 40), ran('time', DUEL_TIME, 2, 55))).toBeLessThan(0);
    // Neither found it: nobody wins by hiding.
    expect(compare(ran('caught', 30, 0), ran('time', DUEL_TIME, 0))).toBe(0);
    const why = (a: Run, b: Run) => whyOf([a, b]);
    expect(why(ran('escaped', 90, 4), ran('time', 90, 1))).toBe('away');
    expect(why(ran('escaped', 90, 4), ran('escaped', 80, 4))).toBe('faster');
    expect(why(ran('time', DUEL_TIME, 0), ran('caught', 50, 1))).toBe('further');
    expect(why(ran('caught', 60, 1), ran('caught', 50, 1))).toBe('faster');
    expect(why(ran('time', DUEL_TIME, 0), ran('caught', 20, 0))).toBe('even');
    expect(whyOf([ran('caught', 60, 1)])).toBeUndefined();
    const first = duelOf(0);
    const second = nextRound(first, ran('escaped', 90, 4))!;
    expect([hunts(first), hunts(second), nextRound(second, ran('time', 90, 1))]).toEqual([0, 1, undefined]);
    // Seat 0 hunted first, so the first run is seat 1's.
    expect(winnerOf({ hunter: 0, runs: [ran('escaped', 90, 4), ran('time', 90, 1)] })).toBe(1);
    expect(winnerOf({ hunter: 0, runs: [ran('time', 180, 0), ran('time', 180, 0)] })).toBe(-1);
  });

  it('counts the steps: found, in their hands, in the boat, away, and when each was done', () => {
    const { g, k, p, part } = begun(duelOf(0), 20);
    moveTo(k, CAMP.x + 5, CAMP.z);
    const now = () => { g.step(); const { got, when } = (g as unknown as { round: { got: number; when: number } }).round; return [got, Math.round(when)]; };
    const spot = [...Array(24)].map((_, i) => ({ x: part.x + Math.sin(i * 0.26) * 6, z: part.z + Math.cos(i * 0.26) * 6 })).find((s) => landHeight(s.x, s.z) > 0.3 && clearLine(s, part))!;
    const at = (to: number, turn = 0) => { moveTo(p, spot.x, spot.z); p.aim = p.yaw = Math.atan2(part.x - p.x, part.z - p.z) + turn; g.world.ran = to; g.drive(p, idleInput(p.aim)); };
    // Close by, but with their back to it.
    at(20, Math.PI);
    expect(now()).toEqual([0, 0]);
    at(30);
    expect(now()).toEqual([1, 30]);
    at(40);
    expect(now()).toEqual([1, 30]);
    [part.holder, p.carry] = [p.id, part.id];
    at(50);
    expect(now()).toEqual([2, 50]);
    [part.holder, p.carry] = [IN_BOAT, -1];
    at(60);
    expect(now()).toEqual([3, 60]);
    // Whoever loses it again came that far all the same.
    part.holder = ON_GROUND;
    at(70);
    expect(now()).toEqual([3, 60]);
  });

  it('begins with a riddle for whoever runs, and he never hears of it', () => {
    for (const d of [duelOf(0), { round: 1, hunter: 0, runs: [ran('caught', 30, 0)] }] as Duel[]) {
      const g = game(d);
      const said: { to: number; text: string; place?: string }[] = [];
      for (let i = 0; i < 20 / TICK && g.world.phase !== 'over'; i++) {
        for (const p of g.world.players) g.drive(p, { ...idleInput(p.aim), here: true });
        g.step();
        for (const e of g.events.splice(0)) for (const q of g.world.players) if (e.type === 'tip' && mayHear(e, q, g.world)) said.push({ ...e, to: q.id });
      }
      const part = g.world.items.find(isPart)!, words = RIDDLE[placeOf(part).name];
      const runner = 1 - hunts(d);
      const clue = said.filter((e) => e.text.includes(words));
      expect(clue).toHaveLength(1);
      expect([clue[0], said.find((e) => e.to === runner), clue[0].place, isOpening(clue[0].text)]).toEqual([clue[0], clue[0], undefined, true]);
      expect(clue[0].to).toBe(runner);
      for (const e of said) if (e.to !== runner) expect(e.text).not.toMatch(new RegExp(placeOf(part).name, 'i'));
    }
  });

  it('puts one part in two places, and both begin as far from it', () => {
    for (const map of [7, 21, 33]) {
      buildIsland(map, DUEL_SIZE);
      expect(dist(placesFor(map, 0), placesFor(map, 1))).toBeGreaterThan(20);
      for (const round of [0, 1] as const) {
        const g = game({ ...duelOf(0), round }, map);
        const parts = g.world.items.filter(isPart);
        const p = g.world.players.find((q) => q.role !== 'killer')!;
        expect(parts.length).toBe(1);
        expect(dist(parts[0], DOCK)).toBeGreaterThan(50);
        expect(Math.abs(dist(p, parts[0]) - DUEL_START)).toBeLessThan(32);
        expect(dist(p, CAMP)).toBeGreaterThan(30);
        expect(g.world.items.some((i) => i.kind === 'musket')).toBe(false);
        expect([g.totem.holder, g.world.killerLook]).toEqual([GONE, 'fisherman']);
      }
    }
  });

  it('never begins in the sea, also where the part lies by the beach', () => {
    for (const [map, round] of [[47514, 0], [71271, 1], [166299, 1], [768143, 1]] as const) {
      const g = game({ ...duelOf(0), round }, map);
      const p = g.world.players.find((q) => q.role !== 'killer')!;
      expect(landHeight(p.x, p.z)).toBeGreaterThan(0.3);
      expect(joined(p.x, p.z)).toBe(true);
      expect(dist(p, g.world.items.find(isPart)!)).toBeGreaterThan(38);
    }
  });

  it('ends with the boat, and never with a moon', () => {
    const { g, k, p, part } = begun(duelOf(0));
    moveTo(k, CAMP.x + 5, CAMP.z);
    part.holder = p.id;
    p.carry = part.id;
    g.step();
    part.holder = IN_BOAT;
    p.carry = -1;
    moveTo(p, HELM.x, HELM.z, 2);
    for (let i = 0; i < 28 / TICK && !g.run; i++) {
      g.drive(p, { ...idleInput(p.aim), use: true });
      g.step();
    }
    expect(g.run).toMatchObject({ out: 'escaped', got: 4 });
    expect(g.run!.at).toBeLessThan(26);
    expect([g.world.phase, g.world.bloodMoon]).toEqual(['over', false]);
  });

  it('ends with the last heart, and with the clock', () => {
    const a = begun(duelOf(0), 60);
    a.p.hp = 1;
    a.g.wound(a.p);
    a.g.step();
    expect(a.g.run).toMatchObject({ out: 'caught', at: 60.02, got: 0 });
    const b = begun(duelOf(0), DUEL_TIME - 0.1);
    run(b.g, 0.2);
    expect(b.g.run).toEqual(ran('time', DUEL_TIME, 0));
  });

  it('has a result also when the boat leaves empty', () => {
    for (const d of [duelOf(0), { round: 1, hunter: 0, runs: [ran('time', DUEL_TIME, 3)] }] as Duel[]) {
      const { g, k, p, part } = begun(d, 60);
      part.holder = IN_BOAT;
      moveTo(k, CAMP.x + 5, CAMP.z);
      moveTo(p, BOAT.x + 60, BOAT.z);
      Object.assign(g.world, { engine: 1, sailing: TICK });
      (g as unknown as { overdue: number }).overdue = 59.9;
      run(g, 0.3);
      expect(g.world.phase).toBe('over');
      expect(g.run).toMatchObject({ out: 'time', got: 3 });
      expect(g.run!.at).toBeLessThan(61);
    }
  });

  it('waits at the end only for somebody on the boat, and a moment for one who fell off', () => {
    const last = (where: 'on' | 'off' | 'fell') => {
      const { g, k, p, part } = begun(duelOf(0), DUEL_TIME - 0.5);
      part.holder = IN_BOAT;
      moveTo(k, CAMP.x + 5, CAMP.z);
      Object.assign(g.world, { engine: 1, sailing: 2 });
      const put = (on: boolean) => (on ? moveTo(p, HELM.x, HELM.z, 2) : moveTo(p, BOAT.x + 60, BOAT.z));
      put(where !== 'off');
      while (!g.run && g.world.ran! < DUEL_TIME + 20) {
        if (where === 'fell' && g.world.ran! > DUEL_TIME + 0.5) put(false);
        g.step();
      }
      return { ...g.run, ran: g.world.ran! - DUEL_TIME };
    };
    const [on, off, fell] = [last('on'), last('off'), last('fell')];
    expect([on.out, off.out, fell.out]).toEqual(['escaped', 'time', 'time']);
    expect(off.ran).toBeLessThan(0.1);
    expect(Math.abs(fell.ran - DUEL_FELL - 0.5)).toBeLessThan(0.1);
  });

  it('plays the second round to its end, unless the first got away sooner', () => {
    const after = (first: Run) => {
      const { g, p, part } = begun({ round: 1, hunter: 0, runs: [first] }, 69.9);
      [part.holder, p.carry] = [p.id, part.id];
      run(g, 0.3);
      return g.run;
    };
    expect(after(ran('escaped', 70, 4))).toMatchObject({ out: 'time' });
    // They have lasted longer and come further: it goes on, for there is still the boat.
    expect(after(ran('caught', 70, 1))).toBeUndefined();
    expect(after(ran('caught', 20, 0))).toBeUndefined();
  });

  it('is even when neither gets anywhere in three minutes', () => {
    // Every step of both rounds: the clock adds up to a hair more than three minutes.
    const play = (d: Duel) => {
      const { g, k } = begun(d);
      while (!g.run && g.world.ran! < DUEL_TIME + 9) {
        // Under the ground, so that he finds nobody.
        k.under = 9;
        g.step();
      }
      return g.run!;
    };
    const one = play(duelOf(0));
    const second = nextRound(duelOf(0), one)!;
    const runs = [one, play(second)];
    expect(runs).toEqual([ran('time', DUEL_TIME, 0), ran('time', DUEL_TIME, 0)]);
    expect([winnerOf({ hunter: 0, runs }), whyOf(runs)]).toEqual([-1, 'even']);
    // Whoever came further than somebody who stood to the end wins with the clock as well, and with an honest time.
    const { g, p, part } = begun(second, DUEL_TIME - 0.2);
    [part.holder, p.carry] = [p.id, part.id];
    run(g, 0.4);
    expect(g.run).toMatchObject({ out: 'time', at: DUEL_TIME, got: 2 });
  });

  it('minds him waiting by the part, but never tells him where it lies', () => {
    const { g, k, p, part } = begun(duelOf(0), 20);
    moveTo(p, HELM.x, HELM.z, 2);
    const spot = [...Array(48)].map((_, i) => ({ x: part.x + Math.sin(i * 0.41) * (7 + (i % 3) * 3), z: part.z + Math.cos(i * 0.41) * (7 + (i % 3) * 3) }))
      .find((s) => landHeight(s.x, s.z) > 0.3 && clearLine(s, part))!;
    const to = Math.atan2(part.x - spot.x, part.z - spot.z);
    const stand = (yaw: number, seconds: number) => {
      for (let i = 0; i < seconds / TICK && k.under <= 0; i++) {
        moveTo(k, spot.x, spot.z);
        g.drive(k, idleInput(yaw));
        g.drive(p, idleInput(p.aim));
        g.step();
      }
    };
    // His back to it: he does not know, so nothing happens.
    stand(to + Math.PI, 25);
    expect([k.bored, k.under]).toEqual([0, 0]);
    stand(to, 25);
    expect(k.under).toBeGreaterThan(0);
  });

  it('lets him look by the part where the hints point, and listen there for a few seconds each time, but not wait', () => {
    /** Seconds until he is taken away. After `quiet` seconds nobody tells him anything any more. */
    const taken = (off: number, walks: boolean | 'listens', quiet = Infinity, by = 14) => {
      const { g, k, p, part } = begun(duelOf(0), 31);
      moveTo(p, HELM.x, HELM.z, 2);
      g.vigil.found = { x: part.x, z: part.z };
      const spot = [...Array(24)].map((_, i) => ({ x: part.x + Math.sin(i * 0.41) * by, z: part.z + Math.cos(i * 0.41) * by })).find((s) => landHeight(s.x, s.z) > 0.3)!;
      let t = 0;
      for (let i = 0; t < 80 && k.under <= 0; i++, t = i * TICK) {
        // Only what he is told here, no hint of the round's own.
        g.world.ran = 31;
        if (i % 840 === 0 && t < quiet) g.reveal({ x: part.x + off, z: part.z });
        moveTo(k, spot.x, spot.z);
        // For six seconds and a half after each hint he stands and listens.
        const goes = walks === 'listens' ? i % 840 >= 390 : walks;
        if (goes) k.vz = 3;
        g.drive(k, { ...idleInput(0), mz: goes ? 1 : 0 });
        g.drive(p, idleInput(p.aim));
        g.step();
      }
      return t;
    };
    expect(taken(0, true)).toBeGreaterThanOrEqual(80);
    expect(taken(0, 'listens')).toBeGreaterThanOrEqual(80);
    // Right beside it he waits.
    expect(taken(0, false, Infinity, 9)).toBeLessThan(25);
    expect(taken(0, true, 1)).toBeLessThan(60);
    expect(taken(0, false)).toBeLessThan(45);
    expect(taken(60, true)).toBeLessThan(35);
  });

  it('also minds him by the boat once somebody has touched the engine', () => {
    const { g, k, p, part } = begun(duelOf(0), 20);
    part.holder = IN_BOAT;
    g.world.engine = 0.05;
    moveTo(p, CAMP.x + 5, CAMP.z);
    for (let i = 0; i < 65 / TICK && k.under <= 0; i++) {
      moveTo(k, BOAT.x, BOAT.z);
      g.drive(k, idleInput(k.aim));
      g.drive(p, idleInput(p.aim));
      g.step();
    }
    expect(k.under).toBeGreaterThan(0);
  });

  it('is saved and brought back like any other match, and no other match is the worse for it', () => {
    const again = (g: Game) => loadGame(JSON.parse(JSON.stringify(saveGame(g))));
    const usual = new Game(people(3), 5);
    usual.world.phase = 'play';
    usual.world.killerWait = 0;
    run(usual, 0.5);
    expect(JSON.stringify(again(usual).world)).toBe(JSON.stringify(usual.world));

    const duel: Duel = { round: 1, hunter: 0, runs: [ran('caught', 170, 2)] };
    const { g, k, p, part } = begun(duel, 60);
    // He has found the part, and they have had it in their hands: both have to be known afterwards.
    [part.holder, p.carry] = [p.id, part.id];
    g.step();
    [part.holder, p.carry] = [ON_GROUND, -1];
    moveTo(k, part.x + 1.5, part.z);
    k.aim = Math.atan2(part.x - k.x, part.z - k.z);
    g.vigil.found = { x: part.x, z: part.z };
    const back = again(g);
    expect(JSON.stringify(back.world)).toBe(JSON.stringify(g.world));
    expect([back.world.duel, back.world.ran, back.vigil.found]).toEqual([duel, g.world.ran, { x: part.x, z: part.z }]);
    back.world.players[p.id].hp = 1;
    back.wound(back.world.players[p.id]);
    back.step();
    expect(back.run).toMatchObject({ out: 'caught', got: 2 });
    // And one that is over stays as it ended.
    expect(again(back).run).toEqual(back.run);
  });

  it('shows him where they are from the first hint on, and not before', () => {
    const { g, k, p } = begun(duelOf(0), HINTS[0][0] - 3);
    moveTo(k, BOAT.x + 90, BOAT.z);
    const pings = () => g.events.splice(0).filter((e) => e.type === 'ping' && e.why === 'reveal');
    run(g, 2.9);
    expect([pings().length, sinceHint(g.world.ran!)]).toEqual([0, -1]);
    run(g, 0.3);
    const [hint] = pings();
    expect(dist(hint as { x: number; z: number }, p)).toBeLessThan(HINTS[0][1] + 0.5);
    expect(sinceHint(g.world.ran!)).toBeGreaterThanOrEqual(0);
  });

  it('is honest about how rough a hint is: they are inside the ring, not always on its edge, and it gets smaller', () => {
    const { g, p } = begun(duelOf(0));
    const far: number[] = [];
    for (let i = 0; i < 40; i++) for (const [at, off] of HINTS) {
      g.world.ran = at - TICK / 2;
      g.events.length = 0;
      g.step();
      const hint = g.events.find((e) => e.type === 'ping' && e.why === 'reveal') as { x: number; z: number };
      far.push(dist(hint, p) / off);
      expect(roughly(g.world.ran!)).toBe(off);
    }
    expect(Math.max(...far)).toBeLessThan(1.1);
    expect(far.filter((d) => d < 0.5).length).toBeGreaterThan(60);
    expect(HINTS.map(([at]) => roughly(at - 0.3))).toEqual(HINTS.map(([, off]) => off));
  });

  it('shows both the same hint, and a cough only to him', () => {
    const { g, k, p } = begun(duelOf(0), 60);
    const e = (why: 'reveal' | 'cough') => ({ type: 'ping', x: 0, z: 0, why } as const);
    expect([k, p].map((q) => [mayHear(e('reveal'), q, g.world), mayHear(e('cough'), q, g.world)])).toEqual([[true, true], [true, false]]);
    // In any other match it is his alone.
    expect(mayHear(e('reveal'), p, { ...g.world, duel: undefined })).toBe(false);
  });

  it('tells him nothing but that in a whole round: the help of a long match stays out', () => {
    // Before he has met anybody it would come after ten seconds, after that once he has been alone for a while, and sooner with the part in the boat.
    for (const met of [false, true]) {
      const { g, k, p, part } = begun(duelOf(0));
      if (met) {
        moveTo(k, p.x + 5, p.z);
        g.step();
        [part.holder, part.x, part.z] = [IN_BOAT, BOAT.x, BOAT.z];
      }
      moveTo(k, BOAT.x + 90, BOAT.z);
      expect(dist(k, p)).toBeGreaterThan(18);
      g.events.splice(0);
      const told: number[] = [];
      while (!g.run && g.world.ran! < DUEL_TIME + 1) {
        // Or the whole boat would leave by itself before the round is over.
        g.world.engine = 0;
        run(g, TICK);
        for (const e of g.events.splice(0)) if (e.type === 'ping' && e.why === 'reveal') told.push(Math.round(g.world.ran!));
      }
      expect(told).toEqual(HINTS.map(([at]) => at));
    }
  });

  it('never sends them the wrong way: what the totem says of the part is true', () => {
    let said = 0;
    for (let seed = 1; seed <= 24; seed++) {
      const { g, k, p, part } = begun(duelOf(0), 0, seed);
      // Far from him and from the part, about when it speaks up by itself.
      moveTo(k, BOAT.x + 90, BOAT.z);
      run(g, 3);
      g.world.time = 60;
      for (let i = 0; i < 4 / TICK; i++) {
        run(g, TICK);
        for (const e of g.events.splice(0)) {
          if (e.type !== 'tip' || e.to !== p.id || e.about !== part.kind) continue;
          said++;
          const riddles = Object.entries(RIDDLE).filter(([, words]) => e.text.includes(words)).map(([place]) => place);
          expect(riddles).toEqual([placeOf(part).name]);
        }
      }
    }
    // Or there would be nothing to see here.
    expect(said).toBeGreaterThan(12);
  });
});
