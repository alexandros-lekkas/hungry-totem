/** The Junkman squats down and lies there as a part they still need (src/sim/gimmick.ts, docs in the plan beside the patch). */
import { beforeAll, describe, expect, it } from 'vitest';
import { packFrame, packInfo, unpackFrame } from '../src/net/wire';
import { AGAIN, Claws, HEAVES, HIMSELF, POSED, STIFF, STIFF_PACE, STOPS, STRETCH, THINGS, asSeen, decoyOf, inLeap, isOneTooMany, lightOf, onRedMap, posing, watched } from '../src/sim/gimmick';
import { Bots } from '../src/sim/bots';
import { Game, IN_BOAT, ON_GROUND, TICK, idleInput, isPart, type Item } from '../src/sim/game';
import { TIED } from '../src/sim/knots';
import { landHeight } from '../src/sim/island';
import { mainOffer, refusal, seeming } from '../src/sim/offer';
import { physicsReady } from '../src/sim/physics';
import { loadGame, saveGame } from '../src/sim/save';
import { heard, meadow, moveTo, run, started, tap } from './play';

beforeAll(() => physicsReady);

/** He lies in a meadow, P1 two steps from him and looking at him, the others far off. */
function lying(before: (g: Game) => void = () => undefined, n = 4) {
  const g = started(n);
  g.world.killerLook = 'junkman';
  const [k, a, ...rest] = g.world.players;
  const at = meadow();
  moveTo(k, at.x, at.z);
  moveTo(a, at.x + 1.6, at.z);
  rest.forEach((q, i) => moveTo(q, at.x + 50 + i * 3, at.z));
  before(g);
  g.events = [];
  tap(g, 0, { feed: true });
  return { g, w: g.world, k, a };
}
const WEST = -Math.PI / 2;
const looks = (g: Game, seconds: number, keys: (id: number) => object = () => ({})) => run(g, seconds, (id) => ({ ...(id === 1 && { yaw: WEST }), ...keys(id) }));

describe('the Junkman', () => {
  it('lies there as a part that is not in the boat, and nobody alive is shown him', () => {
    const { g, w, k } = lying((game) => game.parts.forEach((i, n) => { if (n) i.holder = IN_BOAT; }));
    expect(posing(k)).toBe(true);
    const missing = g.parts.find((i) => i.holder !== IN_BOAT)!;
    expect(THINGS[k.guise! - POSED]).toBe(missing.kind);
    const { eyes, ears, signs } = asSeen(w, 1);
    expect(eyes.players[0].status).toBe('escaped');
    expect(eyes.items.length).toBe(w.items.length + 1);
    // Loose, whatever holds the real one.
    expect(eyes.items.at(-1)).toMatchObject({ id: w.items.length, kind: missing.kind, x: k.x, z: k.z, stuck: 0 });
    for (const s of [ears, signs]) expect(s.players[0].x).toBeGreaterThan(1000);
    // One light too many, that no marks lead to.
    expect(eyes.nests.length).toBe(w.nests.length + 1);
    expect(eyes.nests.at(-1)).toMatchObject({ item: w.items.length, kind: missing.kind, bare: true });
    // He himself and the dead see the thing too, and who it is.
    w.players[2].status = 'ghost';
    for (const id of [0, 2]) {
      const own = asSeen(w, id).eyes;
      expect([own.items.length, own.players[0].status]).toEqual([w.items.length + 1, 'up']);
    }
    g.physics.free();
  });

  it('is a bandage once the boat is whole', () => {
    const { g, w } = lying((game) => game.parts.forEach((i) => (i.holder = IN_BOAT)));
    expect(decoyOf(w)!.kind).toBe('bandage');
    g.physics.free();
  });

  it('is a part nobody has found, however the real one lies, and never one in the boat, in somebody\'s arms or beside him', () => {
    const only = (kind: string, change: (i: Item, g: Game) => void) => {
      const { g, w, k } = lying((game) => { for (const i of game.parts) if (i.kind !== kind) i.holder = IN_BOAT; else change(i, game); });
      const is = THINGS[k.guise! - POSED];
      // Never with chains, logs or pointers himself.
      expect(decoyOf(w)).toMatchObject({ kind: is, stuck: 0 });
      g.physics.free();
      return is;
    };
    for (const kind of ['fuel can', 'battery', 'propeller']) {
      for (const stuck of [0, 2, TIED + 5]) expect(only(kind, (i) => (i.stuck = stuck))).toBe(kind);
      expect(only(kind, (i) => (i.holder = IN_BOAT))).toBe('bandage');
      expect(only(kind, (i) => (i.holder = 2))).toBe('bandage');
      expect(only(kind, (i, g) => Object.assign(i, { x: g.world.players[0].x + 12, z: g.world.players[0].z }))).toBe('bandage');
    }
  });

  it('is no longer what they have found, until they have found them all: then the one furthest off', () => {
    const { g, w, k, a } = lying();
    const { x, z } = k, was = { x: a.x, z: a.z };
    const ways = [...g.parts].sort((i, j) => Math.hypot(j.x - x, j.z - z) - Math.hypot(i.x - x, i.z - z));
    // Three kinds, all far enough from here.
    expect([new Set(ways.map((i) => i.kind)).size, Math.hypot(ways[2].x - x, ways[2].z - z) > 30]).toEqual([3, true]);
    const again = (game: Game): string => {
      const [he, she] = game.world.players;
      moveTo(she, was.x, was.z);
      moveTo(he, x, z);
      Object.assign(he, { guise: HIMSELF, trick: 0, cooldown: 0 });
      run(game, 0.5);
      tap(game, 0, { feed: true });
      return THINGS[he.guise! - POSED] ?? 'himself';
    };
    const finds = (part: Item, game = g) => { moveTo(game.world.players[1], part.x + 1, part.z, part.y + 0.5); run(game, 0.3); };
    expect(again(g)).toBe(ways[0].kind);
    finds(ways[0]);
    expect(again(g)).toBe(ways[1].kind);
    // Whoever takes over the match knows it too.
    const next = loadGame(saveGame(g));
    expect(again(next)).toBe(ways[1].kind);
    next.physics.free();
    finds(ways[1]);
    expect(again(g)).toBe(ways[2].kind);
    finds(ways[2]);
    expect(again(g)).toBe(ways[0].kind);
    // In no message: what he is shown is the sign and no more.
    expect(JSON.stringify(w)).not.toContain('known');
    g.physics.free();
  });

  it('is nothing the totem ever speaks of: its help is about the parts of the match', () => {
    const { g, w, k } = lying((game) => { for (const i of game.parts) i.stuck = 0; });
    type Inside = { story: { mercy: (part: Item) => void }; sinceHit: number; sinceProgress: number; tickStalls: (dt: number) => void };
    const inside = g as unknown as Inside;
    const { story } = inside, mercy = story.mercy.bind(story), helped: Item[] = [];
    story.mercy = (part) => { helped.push(part); mercy(part); };
    // Only the clock of the help runs, so he lies there all the time.
    for (let t = 0; t < 300; t += TICK) {
      w.time += TICK;
      inside.sinceHit += TICK;
      inside.sinceProgress += TICK;
      inside.tickStalls(TICK);
    }
    expect(posing(k)).toBe(true);
    expect(helped.length).toBeGreaterThan(0);
    for (const i of helped) expect(w.items[i.id]).toBe(i);
    g.physics.free();
  });

  it('is offered like any part, and whoever takes it loses two hearts and lies at his feet', () => {
    const { g, w, k, a } = lying();
    looks(g, 1);
    const kind = decoyOf(w)!.kind;
    expect(mainOffer(w, a)).toMatchObject({ key: 'E', on: { kind: 'item', id: w.items.length }, text: `Take ${kind}` });
    // And on their screen, whose signs must not know where he is.
    const { signs } = asSeen(w, 1);
    expect(mainOffer(signs, signs.players[1])).toEqual(mainOffer(w, a));
    expect([signs.items.length, signs.players[0].x > 1000]).toEqual([w.items.length, true]);
    g.events = [];
    tap(g, 1, { tapUse: true, yaw: WEST });
    expect([a.hp, k.guise, a.carry]).toEqual([1, HIMSELF, -1]);
    expect(a.limp).toBeGreaterThan(1.9);
    expect(heard(g, 'snap')).toBe(1);
    looks(g, 1.5, (id) => (id === 0 ? { act: true, yaw: Math.PI / 2 } : {}));
    // Not two for one mistake.
    expect(a.hp).toBe(1);
    g.physics.free();
  });

  it('says no like a part to whoever has their hands full, and is there for the faint edge from afar', () => {
    const { g, w, a } = lying((game) => { game.world.items.find((i) => i.kind === 'coconut')!.holder = 1; });
    a.carry = w.items.find((i) => i.kind === 'coconut')!.id;
    looks(g, 1);
    const { signs } = asSeen(w, 1);
    const mine = signs.players[1];
    expect(mainOffer(signs, mine)?.on).not.toEqual({ kind: 'item', id: w.items.length });
    expect(refusal(signs, mine, 'E')).toMatchObject({ on: { kind: 'item', id: w.items.length }, lacks: 'coconut', full: true });
    expect(seeming(signs, mine)[w.items.length]).toEqual(decoyOf(w));
    // To himself he is no thing.
    expect(seeming(w, w.players[0]).length).toBe(w.items.length);
    g.physics.free();
  });

  it('lies on the ground, and one walks through him as through a part', () => {
    const { g, w, k, a } = lying();
    const from = { x: k.x, z: k.z };
    expect(Math.abs(decoyOf(w)!.y - 0.09 - landHeight(k.x, k.z))).toBeLessThan(0.1);
    // He is not shoved, and nobody goes round him.
    const side = a.z;
    run(g, 0.7, (id) => (id === 1 ? { mx: -1, yaw: WEST } : {}));
    expect(a.x).toBeLessThan(k.x - 0.8);
    expect(a.z).toBeCloseTo(side, 2);
    expect([k.x, k.z]).toEqual([from.x, from.z]);
    g.physics.free();
  });

  it('has a pin under the red moon like every part, for as long as he has a light', () => {
    const { g, w } = lying();
    const { kind } = decoyOf(w)!;
    const lie = w.items.filter((i) => isPart(i) && i.holder === ON_GROUND && i.lost <= 0).length;
    const pins = () => onRedMap(asSeen(w, 1).signs);
    expect([pins().length, pins().at(-1)]).toEqual([lie + 1, decoyOf(w)]);
    // Not to himself, and the real one is still there.
    expect(onRedMap(asSeen(w, 0).signs).length).toBe(lie);
    expect(pins().filter((i) => i.kind === kind).length).toBe(2);
    for (const i of w.items) if (i.kind === kind) i.holder = 2;
    expect(pins().some((i) => i.kind === kind)).toBe(false);
    g.physics.free();
  });

  it('has no light any more once the real part is in somebody\'s arms or in the boat, but may go on lying there', () => {
    const { g, w, k } = lying();
    const { kind } = decoyOf(w)!;
    const real = w.items.filter((i) => i.kind === kind);
    /** For how much of a while his light stands over him, in every pair of eyes. */
    const share = () => {
      let lit = 0, all = 0;
      for (let t = 0; t < HEAVES * 3; t += TICK) {
        looks(g, TICK);
        all++;
        const seen = [0, 1].map((id) => asSeen(w, id).eyes.nests.some((n) => n.bare));
        expect(seen[0]).toBe(seen[1]);
        if (seen[0]) lit++;
        expect(posing(k)).toBe(true);
        expect(asSeen(w, 1).eyes.items.at(-1)).toMatchObject({ id: w.items.length, kind });
      }
      return lit / all;
    };
    expect(share()).toBeGreaterThan(0.9);
    // What happens to the other kinds is nothing to him.
    for (const i of g.parts) if (i.kind !== kind) i.holder = IN_BOAT;
    expect(share()).toBeGreaterThan(0.9);
    for (const holder of [2, IN_BOAT]) {
      for (const i of real) i.holder = holder;
      expect(share()).toBe(0);
    }
    // Dropped again there may be one lying somewhere, as far as anybody can tell.
    real[0].holder = ON_GROUND;
    expect(share()).toBeGreaterThan(0.9);
    // Every browser works it out from what it is sent anyway.
    const there = unpackFrame(packFrame(w, 1), JSON.parse(JSON.stringify(packInfo(w))));
    expect(isOneTooMany(there)).toBe(false);
    for (const i of there.items) if (i.kind === kind) i.holder = IN_BOAT;
    expect(isOneTooMany(there)).toBe(true);
    g.physics.free();
  });

  it('gives himself away to whoever looks from close by, in the same way every time, for eyes and ears', () => {
    const { g, w, k } = lying();
    const highs: number[] = [];
    let high = false;
    for (let t = 0; t < HEAVES * 3; t += TICK) {
      looks(g, TICK);
      const up = decoyOf(w)!.y - k.y > 0.05;
      if (up && !high) highs.push(w.time);
      high = up;
    }
    expect(highs.length).toBe(6);
    expect(heard(g, 'rattle')).toBe(6);
    expect(highs[1] - highs[0]).toBeCloseTo(HEAVES / 2, 1);
    g.physics.free();
  });

  it('is floored by one punch', () => {
    const { g, k } = lying();
    looks(g, 1);
    tap(g, 1, { act: true, yaw: WEST });
    looks(g, 0.1);
    expect(k.limp).toBeGreaterThan(1.5);
    expect(k.guise).toBe(HIMSELF);
    g.physics.free();
  });

  it('gets up when he moves, is stiff for a moment, and has to wait', () => {
    const { g, k, a } = lying();
    moveTo(a, a.x + 30, a.z);
    run(g, 1);
    run(g, 0.5, (id) => (id === 0 ? { mz: 1 } : {}));
    expect(k.guise).toBe(HIMSELF);
    // Nothing came of it: no stiff legs, and soon he may try again.
    expect(k.load).toBeGreaterThan(0.99);
    tap(g, 0, { feed: true });
    expect(k.guise).toBe(HIMSELF);
    run(g, AGAIN);
    tap(g, 0, { feed: true });
    expect(posing(k)).toBe(true);
    g.physics.free();
  });

  it('has a light that fails with every third breath, and no real one does', () => {
    const { g, w } = lying();
    let dark = 0, breaths = 0, was = false;
    for (let t = 0; t < HEAVES * 6; t += TICK) {
      looks(g, TICK);
      const on = !!lightOf(w);
      if (!on && !was) dark++;
      if (!on) breaths = Math.max(breaths, decoyOf(w)!.y);
      was = !on;
    }
    expect(dark).toBe(2);
    expect(breaths).toBeGreaterThan(w.players[0].y + 0.05);
    g.physics.free();
  });

  it('is soon on his legs after a catch, and pays three times as long for a leap at nobody', () => {
    const { g, w, k } = lying();
    looks(g, 1);
    tap(g, 1, { tapUse: true, yaw: WEST });
    run(g, STRETCH + 0.5);
    expect(k.load).toBeGreaterThan(0.99);
    run(g, 14);
    moveTo(w.players[1], k.x + 40, k.z);
    tap(g, 0, { feed: true });
    run(g, 1);
    tap(g, 0, { act: true });
    run(g, STRETCH + 2);
    expect(k.load).toBeCloseTo(STIFF_PACE, 2);
    run(g, STIFF - STRETCH - 1.5);
    expect(k.load).toBeGreaterThan(0.99);
    g.physics.free();
  });

  it('strikes out of it, and between his rattle and the blow there is time to step back', () => {
    const { g, k, a } = lying();
    looks(g, 1);
    let up = 0, hit = 0;
    for (let t = TICK; t < 1.2; t += TICK) {
      looks(g, TICK, (id) => (id === 0 ? { act: t < 0.02, yaw: Math.PI / 2 } : {}));
      if (!posing(k)) up ||= t;
      if (a.hp < 3) hit ||= t;
    }
    expect(up).toBeGreaterThan(0);
    expect(hit - up).toBeGreaterThan(0.45);
    expect(hit - up).toBeLessThan(0.6);
    g.physics.free();
  });

  it('leaps at whoever stands four steps off for one heart, and misses who walks back when he rattles', () => {
    for (const [far, back, hp] of [[1.2, 0, 2], [2.5, 0, 2], [4.4, 0, 2], [4.4, 1, 3], [7.5, 0, 3]] as const) {
      const { g, w, k, a } = lying((game) => moveTo(game.world.players[1], game.world.players[0].x + far, game.world.players[0].z));
      looks(g, 1, () => ({}));
      run(g, 0.1, (id) => ({ yaw: id ? WEST : Math.PI / 2 }));
      expect(!!inLeap(w, k)).toBe(far < 5);
      const from = k.x;
      // Whoever steps back needs a quarter of a second to see it.
      for (let t = TICK; t < 1; t += TICK) looks(g, TICK, (id) => (id === 0 ? { act: t < 0.02, yaw: Math.PI / 2 } : { mx: t > 0.25 ? back : 0, sprint: true }));
      expect([far, back, a.hp]).toEqual([far, back, hp]);
      if (far > 4) expect(k.x - from).toBeGreaterThan(1.5);
      g.physics.free();
    }
  });

  it('downs nobody who was only scratched, and an ordinary blow of his costs what everybody else\'s does', () => {
    for (const [hp, status] of [[3, 'up'], [2, 'up'], [1, 'down']] as const) {
      const { g, a } = lying();
      a.hp = hp;
      looks(g, 1);
      tap(g, 1, { tapUse: true, yaw: WEST });
      expect(a.status).toBe(status);
      g.physics.free();
    }
    const { g, k, a } = lying();
    run(g, 1);
    tap(g, 0, { feed: true });
    run(g, 5);
    moveTo(a, k.x + 1.8, k.z);
    tap(g, 0, { act: true, yaw: Math.PI / 2 });
    run(g, 0.5, (id) => ({ yaw: id ? WEST : Math.PI / 2 }));
    expect(a.hp).toBe(2);
    g.physics.free();
  });

  it('travels in the numbers there already are, and no guest is told more than of the Clown', () => {
    const { g, w } = lying();
    const info = JSON.parse(JSON.stringify(packInfo(w)));
    const there = unpackFrame(packFrame(w, 1), info);
    expect(there.killerLook).toBe('junkman');
    expect(decoyOf(there)).toMatchObject({ kind: decoyOf(w)!.kind, id: w.items.length });
    expect(asSeen({ ...there, hunger: 0 }, 1).eyes.players[0].status).toBe('escaped');
    // Whoever is the traitor, everybody else is sent the same.
    const said = JSON.stringify(packFrame(w, 3));
    w.players[2].role = 'traitor';
    expect(JSON.stringify(packFrame(w, 3))).toBe(said);
    g.physics.free();
  });

  it('still lies there, and is still stiff, after the match has changed hands', () => {
    const { g } = lying();
    const twin = loadGame(JSON.parse(JSON.stringify(saveGame(g))));
    expect(posing(twin.world.players[0])).toBe(true);
    run(twin, 1);
    // A leap at nobody.
    run(twin, 1.2, (id) => (id === 0 ? { act: true, yaw: Math.PI } : {}));
    const again = loadGame(JSON.parse(JSON.stringify(saveGame(twin))));
    run(again, 0.2);
    expect(again.world.players[0].load).toBeCloseTo(STIFF_PACE, 2);
    for (const x of [g, twin, again]) x.physics.free();
  });

  it('fools some computer survivors, and some kick him first', () => {
    const came = { hurt: 0, kicked: 0 };
    for (let seed = 1; seed <= 14; seed++) {
      const { g, k, a } = lying((game) => moveTo(game.world.players[1], game.world.players[0].x + 7, game.world.players[0].z));
      const bots = new Bots(g, seed);
      // Whoever watched him lie down is not fooled: they turn round only then.
      a.aim = a.yaw = -WEST;
      for (let t = 0; t < 14 && posing(k); t += TICK) {
        if (Math.abs(t - 0.2) < TICK / 2) a.aim = a.yaw = WEST;
        for (const p of g.world.players) g.drive(p, p === a ? bots.think(p) : { ...idleInput(p.aim), here: true });
        g.step();
      }
      if (a.hp < 3) came.hurt++;
      else if (k.limp > 0) came.kicked++;
      g.physics.free();
    }
    expect(came.hurt).toBeGreaterThan(0);
    expect(came.kicked).toBeGreaterThan(0);
  });

  it('played by the computer gets up when his light is out and nobody is near, and survivors with their wits about them are not fooled', () => {
    const waits = [false, true].map((taken) => {
      const { g, w, k } = lying((game) => { for (const q of game.world.players.slice(1)) moveTo(q, q.x + 50, q.z); });
      const bots = new Bots(g, 1);
      // He means to wait for twelve seconds.
      bots.think(k);
      (bots.mind(0) as unknown as { be: (mood: string, seconds: number) => void }).be('listen', 12);
      if (taken) for (const i of g.parts) if (i.kind === decoyOf(w)!.kind) i.holder = 2;
      let t = 0;
      for (; t < 11 && posing(k); t += TICK) {
        for (const p of w.players) g.drive(p, p === k ? bots.think(p) : { ...idleInput(p.aim), here: true });
        g.step();
      }
      g.physics.free();
      return t;
    });
    expect(waits[0]).toBeGreaterThan(10);
    expect(waits[1]).toBeLessThan(1);
    // How many put a hand on him, of the same people on the same evenings.
    const taken = [false, true].map((gone) => {
      let hands = 0;
      for (let seed = 1; seed <= 14; seed++) {
        const { g, w, k, a } = lying((game) => moveTo(game.world.players[1], game.world.players[0].x + 7, game.world.players[0].z));
        if (gone) for (const i of g.parts) if (i.kind === decoyOf(w)!.kind) i.holder = IN_BOAT;
        const bots = new Bots(g, seed);
        a.aim = a.yaw = -WEST;
        for (let t = 0; t < 14 && posing(k); t += TICK) {
          if (Math.abs(t - 0.2) < TICK / 2) a.aim = a.yaw = WEST;
          for (const p of w.players) g.drive(p, p === a ? bots.think(p) : { ...idleInput(p.aim), here: true });
          g.step();
        }
        if (a.hp < 3) hands++;
        g.physics.free();
      }
      return hands;
    });
    expect(taken[1]).toBeLessThan(taken[0]);
  });

  it('played by the computer lies still until somebody stands beside him, then strikes', () => {
    const g = started(3);
    g.world.killerLook = 'junkman';
    const [k, a, b] = g.world.players;
    const at = meadow();
    moveTo(k, at.x, at.z);
    moveTo(a, at.x + 1.8, at.z);
    moveTo(b, at.x + 60, at.z);
    const bots = new Bots(g, 1);
    const drive = (seconds: number, on: () => boolean) => {
      for (let t = 0; t < seconds && on(); t += TICK) {
        for (const p of g.world.players) g.drive(p, p === k ? bots.think(p) : { ...idleInput(WEST), here: true });
        g.step();
      }
    };
    a.x += 40;
    drive(0.3, () => true);
    const him = bots.mind(k.id) as unknown as { settle(chance: number): boolean };
    expect(him.settle(1)).toBe(true);
    drive(3, () => true);
    expect(posing(k)).toBe(true);
    moveTo(a, k.x + 1.8, k.z);
    drive(4, () => a.hp === 3);
    expect(a.hp).toBe(2);
    g.physics.free();
  });

  it('sees on his button whether somebody would see him fold up, and nothing of whoever is hidden or creeps up in the dark', () => {
    const g = started(4);
    g.world.killerLook = 'junkman';
    const [k, a, ...rest] = g.world.players;
    const at = meadow();
    const eye = (off: number, change: object, yaw = WEST) => {
      moveTo(k, at.x, at.z);
      moveTo(a, at.x + off, at.z);
      rest.forEach((q, i) => moveTo(q, at.x + 60 + i * 3, at.z));
      Object.assign(a, { hiding: -1, lantern: true, aim: yaw, status: 'up' }, change);
      return watched(g.world, k);
    };
    expect(eye(6, {})).toBe(true);
    expect(eye(6, {}, -WEST)).toBe(false);
    expect(eye(6, { hiding: 0 })).toBe(false);
    expect(eye(6, { lantern: false })).toBe(true);
    expect(eye(12, { lantern: false })).toBe(false);
    expect(eye(30, {})).toBe(false);
    g.physics.free();
  });

  describe('his claws light up on his own screen', () => {
    /** P1 stands `from` metres east of him and does as `keys` says: when the claws were lit, and how far off P1 was. */
    const lit = (from: number, seconds: number, keys: (t: number, d: number) => object, before: (g: Game) => void = () => undefined) => {
      const { g, w, k, a } = lying((game) => { moveTo(game.world.players[1], game.world.players[0].x + from, game.world.players[0].z); before(game); });
      const claws = new Claws();
      const when: { t: number; d: number }[] = [];
      for (let t = 0; t < seconds; t += TICK) {
        run(g, TICK, (id) => (id === 1 ? keys(t, a.x - k.x) : { yaw: Math.PI / 2 }));
        if (claws.out(w, k)) when.push({ t, d: a.x - k.x });
      }
      const { hp } = a;
      g.physics.free();
      return { when, hp };
    };
    const walk = { mx: -1, yaw: WEST };
    it('not while somebody walks up to him, stops, looks and puts a hand on him', () => {
      let there = Infinity;
      const { when, hp } = lit(7, 4, (t, d) => { if (d < 1.5) there = Math.min(there, t); return d > 1.5 && there === Infinity ? walk : { yaw: WEST, tapUse: t - there > 1 }; });
      expect(hp).toBe(1);
      expect(when).toEqual([]);
    });
    it('when they stop short of him, but only after a good look', () => {
      let stood = Infinity;
      const { when } = lit(7, 6, (t, d) => { if (d <= 3.2) stood = Math.min(stood, t); return stood === Infinity ? walk : { yaw: WEST }; });
      expect(when.length).toBeGreaterThan(60);
      expect(when[0].t - stood).toBeGreaterThan(STOPS - 0.05);
      expect(when[0].t - stood).toBeLessThan(STOPS + 0.4);
    });
    it('and no sooner when they stop, look and then come on', () => {
      let stood = Infinity;
      const { when } = lit(7, 4, (t, d) => { if (d <= 3.2) stood = Math.min(stood, t); return (stood === Infinity || t > stood + 1.1) && d > 1.5 ? walk : { yaw: WEST }; });
      expect(when).toEqual([]);
    });
    it('at once when they turn round', () => {
      let back = Infinity;
      const { when } = lit(7, 4, (t, d) => { if (d < 2.6) back = Math.min(back, t); return back < Infinity ? { mx: 1, yaw: -WEST } : walk; });
      expect(when.length).toBeGreaterThan(5);
      expect(when[0].t - back).toBeLessThan(0.3);
    });
    it('at once when they only look away', () => {
      let stood = Infinity;
      const { when } = lit(7, 4, (t, d) => { if (d <= 3.2) stood = Math.min(stood, t); return stood === Infinity ? walk : { yaw: t > stood + 0.5 ? 0 : WEST }; });
      expect(when[0].t - stood).toBeGreaterThan(0.5);
      expect(when[0].t - stood).toBeLessThan(0.8);
    });
    it('at once when they walk past', () => {
      const { when } = lit(2.6, 1.5, () => ({ mz: 1, yaw: 0 }));
      expect(when.length).toBeGreaterThan(5);
      expect(when[0].t).toBeLessThan(0.35);
    });
    it('not for a step aside with an eye on him', () => {
      expect(lit(2.6, 1.3, (t) => ({ mz: t < 0.35 ? 1 : 0, yaw: WEST })).when).toEqual([]);
    });
    it('when they bend over him and do nothing', () => {
      let there = Infinity;
      const { when } = lit(5, 6, (t, d) => { if (d < 1.5) there = Math.min(there, t); return there === Infinity ? walk : { yaw: WEST }; });
      expect(when.length).toBeGreaterThan(60);
      expect(when[0].t - there).toBeGreaterThan(1.4);
      expect(when[0].t - there).toBeLessThan(2.4);
    });
    it('never for somebody hidden, who would be betrayed by it', () => {
      expect(lit(2.5, 2, () => ({ yaw: WEST }), (g) => { g.world.players[1].hiding = 0; }).when).toEqual([]);
    });
  });

  it('breathes twice as often while somebody close by looks at him, so nobody who stops for a look is leapt at without a sign', () => {
    const calm = (from: number, more: object = {}, yaw = WEST) => {
      const { g, w, a } = lying((game) => moveTo(game.world.players[1], game.world.players[0].x + from, game.world.players[0].z));
      Object.assign(a, more);
      let still = 0;
      let longest = 0;
      const low = decoyOf(w)!.y;
      for (let t = 0; t < HEAVES * 2; t += TICK) {
        run(g, TICK, () => ({ yaw }));
        still = Math.abs(decoyOf(w)!.y - low) < 0.004 && Math.abs(decoyOf(w)!.q[2]) < 0.004 ? still + TICK : 0;
        longest = Math.max(longest, still);
      }
      g.physics.free();
      return longest;
    };
    expect(calm(5)).toBeLessThan(STOPS);
    expect(calm(12)).toBeGreaterThan(3);
    expect(calm(5, {}, -WEST)).toBeGreaterThan(3);
    expect(calm(5, { hiding: 0 })).toBeGreaterThan(3);
  });

  it('as a computer goes by the same rule: a hand for whoever walks up to him, the hammer for whoever stops short', () => {
    /** P1 comes from six metres off and stops at `stop`: whether their hand came, and how long after they stopped he burst out. */
    const meets = (stop: number, luck: number) => {
      const { g, w, k, a } = lying((game) => moveTo(game.world.players[1], game.world.players[0].x + 6, game.world.players[0].z));
      k.bot = true;
      const bots = new Bots(g, luck);
      let stood = Infinity, out = Infinity, hand = false;
      for (let t = 0; t < 6 && out === Infinity; t += TICK) {
        const d = a.x - k.x;
        if (d <= stop) stood = Math.min(stood, t);
        for (const p of w.players) g.drive(p, p === k ? bots.think(p) : { ...idleInput(p === a ? WEST : 0), mx: p === a && d > stop ? -1 : 0, tapUse: p === a && t - stood > 0.5 });
        g.step();
        hand ||= g.events.some((e) => e.type === 'sound' && e.name === 'snap');
        for (const e of g.events.splice(0)) bots.hear(e);
        if (!posing(k)) out = t;
      }
      g.physics.free();
      return { hand, after: out - stood };
    };
    for (const luck of [1, 2, 3, 4]) {
      expect(meets(1.5, luck).hand).toBe(true);
      const short = meets(3.2, luck);
      expect(short.hand).toBe(false);
      // As long as it takes the claws to light up, and he is as slow as a hand on a key.
      expect(short.after).toBeGreaterThan(STOPS + 0.1);
      expect(short.after).toBeLessThan(STOPS + 1);
    }
  });
});
