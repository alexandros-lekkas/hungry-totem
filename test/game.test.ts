import { beforeAll, describe, expect, it } from 'vitest';
import { BITE, BLEED_TIME, BOAT_REACH, BREATH, CLOSER, GONE, Game, IN_BOAT, JAM, KILLER_WAIT, LOCK, ON_GROUND, PERSON, SAIL_TIME, STALE, TICK, didWin, idleInput, partsFor, sailTime, scaresFor, type Input, type KillerLook, type Player } from '../src/sim/game';
import {
  BOAT, CAMP, DECOR, DOCK, EDGE, HELM, HIDING_SPOTS, PIER_SIZE, PLACES, SOLIDS,
  buildIsland, clearLine, dist, floorAt, isBlocked, landHeight, pierPoint, shoreRadius, sizeFor,
} from '../src/sim/island';
import { Pose, movePlayer } from '../src/sim/move';
import { findPath } from '../src/sim/path';
import { physicsReady } from '../src/sim/physics';
import { LONG, meadow, moveTo, people, run, started } from './play';

const SIZE = sizeFor(5);
beforeAll(() => physicsReady);

/** As it lies there at the start. */
function partOf(game: Game, kind: string) {
  const part = game.parts.find((i) => i.kind === kind)!;
  return Object.assign(part, { kind, stuck: kind === 'fuel can' ? LOCK : kind === 'propeller' ? JAM : 0 });
}

describe('island', () => {
  it('is fair on any map: dry places, room between them, a pier out to a floating boat, and a way from the campfire to all of it', () => {
    const free = (x: number, z: number) => !isBlocked(x, z);
    const docks = new Set<number>();
    const sets = new Set<string>();
    for (let map = 0; map < (LONG ? 240 : 30); map++) {
      buildIsland(map, SIZE);
      docks.add(Math.floor((Math.atan2(DOCK.z, DOCK.x) / Math.PI + 1) * 2));
      sets.add(PLACES.map((p) => p.name).sort().join());
      for (const p of [...PLACES, HELM]) {
        let near = false;
        for (let r = 0; r < 7 && !near; r += 0.5) for (let a = 0; a < 6.3 && !near; a += 0.4) near = free(p.x + Math.cos(a) * r, p.z + Math.sin(a) * r);
        expect(near, `map ${map} ${'name' in p ? p.name : 'helm'}`).toBe(true);
      }
      expect(findPath(CAMP, HELM).length, `map ${map}`).toBeGreaterThan(0);
      for (const p of PLACES) {
        if (p.name !== 'Swamp') expect(landHeight(p.x, p.z), `map ${map} ${p.name}`).toBeGreaterThan(0.5);
        for (const q of PLACES) if (p !== q) expect(dist(p, q), `map ${map} ${p.name}, ${q.name}`).toBeGreaterThan(24);
      }
      for (let out = 0.1; out < PIER_SIZE.length; out += 0.5) {
        const p = pierPoint(out);
        expect(floorAt(p.x, p.z, 1.3, 0.3).y, `map ${map}`).toBeGreaterThan(0.9);
      }
      expect(landHeight(BOAT.x, BOAT.z), `map ${map}`).toBeLessThan(-0.5);
      expect(HIDING_SPOTS.length, `map ${map}`).toBeGreaterThan(40);
      expect(HIDING_SPOTS.every((h) => Math.abs(h.x) < EDGE && Math.abs(h.z) < EDGE)).toBe(true);
      expect(DECOR.length, `map ${map}`).toBeGreaterThan(900);
    }
    // The pier can be on any side, and the places are not always the same ones.
    expect(docks.size).toBe(4);
    expect(sets.size).toBeGreaterThan(5);
  });

  it('is different every time, and the same for everyone with the same number', () => {
    const look = (map: number) => (buildIsland(map, SIZE), JSON.stringify([PLACES, SOLIDS, DECOR]));
    const first = look(5);
    expect(look(6)).not.toBe(first);
    expect(look(5)).toBe(first);
  });

  it('blocks sight with trees', () => {
    buildIsland(1, SIZE);
    const tree = DECOR.find((o) => o.kind === 'tree')!;
    expect(clearLine({ x: tree.x - 1.4, z: tree.z }, { x: tree.x + 1.4, z: tree.z })).toBe(false);
  });
});

describe('moving', () => {
  it('speeds up, turns the body towards where you go, and stops', () => {
    const game = started();
    const a = game.world.players[1];
    const m = meadow();
    moveTo(a, m.x - 5, m.z);
    run(game, 0.8, (id) => (id === 1 ? { mx: 1, sprint: true } : {}));
    expect(a.speed).toBeGreaterThan(5.5);
    expect(Math.sin(a.yaw)).toBeGreaterThan(0.95);
    run(game, 0.5);
    expect(a.speed).toBeLessThan(0.1);
  });

  it('jumps, dives and gets back up', () => {
    const game = started();
    const a = game.world.players[1];
    const m = meadow();
    moveTo(a, m.x - 5, m.z);
    const from = a.y;
    // Holding the key jumps higher than tapping it.
    run(game, 0.25, (id) => ({ jump: id === 1 }));
    expect(a.y - from).toBeGreaterThan(0.8);
    run(game, TICK);
    run(game, TICK, (id) => ({ jump: id === 1, mx: id === 1 ? 1 : 0 }));
    expect(a.pose).toBe(Pose.dive);
    run(game, 2.5);
    expect(a.pose).toBe(Pose.stand);
    expect(a.grounded).toBe(true);
  });

  it('climbs onto a pier from the sea', () => {
    const game = started();
    const a = game.world.players[1];
    const start = pierPoint(16, -4);
    Object.assign(a, start, { y: -0.5, grounded: false });
    run(game, 1);
    expect(a.pose).toBe(Pose.swim);
    const to = pierPoint(16, 0);
    const d = dist(start, to);
    // Stops pressing once up, so as not to walk off the other side.
    run(game, 5, (id) => (id === 1 && a.y < 0.5 ? { mx: (to.x - start.x) / d, mz: (to.z - start.z) / d, jump: Math.floor(game.world.time * 3) % 2 === 0 } : {}));
    expect(a.y).toBeGreaterThan(1);
  });

  it('never lets anyone leave the island or fall through it, whatever they press', () => {
    const game = started(5, 3);
    let n = 7;
    const rand = () => (n = (n * 16807) % 2147483647) / 2147483647;
    const keys = game.world.players.map(() => ({}) as Partial<Input>);
    for (let i = 0; i < 60 * 60; i++) {
      if (i % 20 === 0) {
        keys.forEach((_, k) => (keys[k] = { mx: rand() * 2 - 1, mz: rand() * 2 - 1, sprint: rand() < 0.7, jump: rand() < 0.4, act: rand() < 0.1, grab: rand() < 0.4, yaw: rand() * 6 }));
      }
      run(game, TICK, (id) => keys[id]);
      for (const p of game.world.players) {
        expect(Number.isFinite(p.x + p.y + p.z + p.yaw)).toBe(true);
        if (p.limp <= 0 && p.heldBy < 0) expect(p.y).toBeGreaterThan(landHeight(p.x, p.z) - 0.6);
        expect(Math.hypot(p.x, p.z)).toBeLessThan(shoreRadius(Math.atan2(p.z, p.x)) + 45);
      }
    }
  });

  it('gives the same answer in every browser', () => {
    const game = started();
    const a = structuredClone(game.world.players[1]);
    const b = structuredClone(a);
    for (let i = 0; i < 600; i++) {
      const input = { ...idleInput(i / 90), mx: Math.sin(i / 50), mz: Math.cos(i / 50), sprint: true, jump: i % 70 < 5 };
      movePlayer(a, input, TICK, false, false);
      movePlayer(b, input, TICK, false, false);
    }
    expect(a).toEqual(b);
  });
});

describe('physics', () => {
  it('leaves everything resting on the ground, not under it', () => {
    const game = started();
    for (const o of [...game.world.props, ...game.world.items]) expect(o.y, JSON.stringify(o)).toBeGreaterThan(landHeight(o.x, o.z) - 0.5);
    const still = structuredClone(game.world.props);
    run(game, 2);
    const moving = game.world.props.filter((o, i) => Math.hypot(o.x - still[i].x, o.z - still[i].z) > 0.3);
    // A log on a slope may still be rolling.
    expect(moving.length).toBeLessThan(game.world.props.length * 0.1);
  });

  it('shoves a crate you walk into, and throws one you hold', () => {
    const game = started();
    const a = game.world.players[1];
    const n = game.world.props.findIndex((o) => o.kind === 'crate');
    const crate = game.world.props[n];
    const m = meadow();
    moveTo(a, m.x, m.z);
    a.yaw = a.aim = Math.PI / 2;
    game.physics.letGo(n, 0, 0, 0);
    (game.physics as unknown as { props: { setTranslation(v: object, w: boolean): void }[] }).props[n].setTranslation({ x: m.x + 1.2, y: a.y + 0.5, z: m.z }, true);
    run(game, 0.5);
    const before = crate.x;
    run(game, 0.8, (id) => (id === 1 ? { mx: 1, yaw: Math.PI / 2 } : {}));
    expect(crate.x - before).toBeGreaterThan(0.6);
    run(game, 0.6, (id) => (id === 1 ? { grab: true, yaw: Math.PI / 2 } : {}));
    expect(a.grip).toBe(n);
    expect(crate.y - a.y).toBeGreaterThan(0.7);
    const held = crate.x;
    run(game, 1.2, (id) => (id === 1 ? { yaw: Math.PI / 2 } : {}));
    expect(a.grip).toBe(-1);
    expect(crate.x - held).toBeGreaterThan(2);
  });
});

describe('match', () => {
  it('lets the killer wake slowly at the start, and holds it when it has to wait longer', () => {
    const far = (wait: number, seconds: number) => {
      const game = new Game(people(3), 4);
      const killer = game.killer!;
      // The opening. Whoever starts half inside a bush is eased out of it.
      while (game.world.phase !== 'play') run(game, TICK);
      game.world.killerWait = wait;
      const from = { x: killer.x, z: killer.z };
      let most = 0;
      run(game, seconds, (id) => {
        if (id === 0) most = Math.max(most, killer.speed);
        return { mx: 1 };
      });
      return { went: dist(from, killer), most };
    };
    expect(far(KILLER_WAIT + 9, 5).went).toBeLessThan(0.1);
    const [waking, awake] = [far(KILLER_WAIT, 2), far(0, 2)];
    expect(waking.most).toBeGreaterThan(0.5);
    expect(waking.most).toBeLessThan(awake.most * 0.7);
  });

  it('is won by fitting every part and starting the boat, and a carried friend gets away too', () => {
    const game = started();
    const [, a, b] = game.world.players;
    for (const part of game.parts) {
      part.stuck = 0;
      Object.assign(a, { x: part.x, z: part.z, y: part.y, vx: 0, vz: 0 });
      run(game, TICK, (id) => ({ tapUse: id === 1 }));
      expect(a.carry).toBe(part.id);
      moveTo(a, HELM.x, HELM.z);
      a.y = PIER_SIZE.top;
      run(game, TICK, (id) => ({ tapUse: id === 1 }));
      expect(part.holder).toBe(IN_BOAT);
    }
    b.status = 'down';
    b.hp = 0;
    b.bleed = 60;
    Object.assign(b, { x: a.x + 0.8, z: a.z, y: a.y });
    a.aim = Math.PI / 2;
    run(game, 0.2, (id) => ({ grab: id === 1 }));
    expect(a.grip).toBe(PERSON + 2);
    run(game, 13 + SAIL_TIME, (id) => ({ use: id === 1, grab: id === 1 }));
    expect(game.world.phase).toBe('over');
    expect(a.status).toBe('escaped');
    expect(b.status).toBe('escaped');
  });

  it('knocks out after three hits, and a friend can help', () => {
    const game = started();
    const [killer, a, b] = game.world.players;
    const m = meadow();
    for (let i = 0; i < 3; i++) {
      moveTo(killer, m.x, m.z);
      moveTo(a, m.x + 1.5, m.z);
      killer.aim = Math.PI / 2;
      run(game, TICK, (id) => ({ act: id === 0 }));
      run(game, 0.5);
      expect(a.limp).toBeGreaterThan(0);
      run(game, 3);
    }
    expect(a.status).toBe('down');
    moveTo(b, a.x + 1, a.z);
    b.y = a.y;
    run(game, 4, (id) => ({ use: id === 2 }));
    expect(a.status).toBe('up');
    // Two hearts, because he stands right there.
    expect(a.hp).toBe(2);
    a.status = 'down';
    a.bleed = BLEED_TIME;
    run(game, BLEED_TIME + 1);
    expect(a.status).toBe('ghost');
  });

  it('floors the killer with a thrown coconut, or with enough punches', () => {
    const game = started();
    const [killer, a] = game.world.players;
    const nut = game.world.items.find((i) => i.kind === 'coconut')!;
    Object.assign(a, { x: nut.x, z: nut.z, y: nut.y });
    run(game, TICK, (id) => ({ tapUse: id === 1 }));
    expect(a.food).toBe(1);
    const m = meadow();
    moveTo(a, m.x, m.z - 3);
    moveTo(killer, m.x, m.z + 1);
    a.aim = 0;
    run(game, TICK, (id) => ({ feed: id === 1 }));
    run(game, 0.6);
    expect(killer.limp).toBeGreaterThan(0.3);
    run(game, 10);
    expect(killer.limp).toBe(0);
    let down = false;
    for (let i = 0; i < 6 && !down; i++) {
      moveTo(killer, m.x, m.z + 1.2);
      moveTo(a, m.x, m.z);
      a.aim = 0;
      run(game, TICK, (id) => ({ act: id === 1 }));
      run(game, 0.4);
      down = killer.limp > 0;
    }
    expect(down).toBe(true);
  });

  it('makes the totem more honest when fed, and gives tips only to its holder', () => {
    const game = started();
    const [, a] = game.world.players;
    const { totem } = game;
    Object.assign(a, { x: totem.x, z: totem.z, y: totem.y });
    run(game, TICK, (id) => ({ tapUse: id === 1 }));
    expect(a.carry).toBe(totem.id);
    a.food = 1;
    const before = game.lieChance;
    run(game, TICK, (id) => ({ feed: id === 1 }));
    expect(game.lieChance).toBeLessThan(before);
    run(game, 12);
    // It chats to anybody. What it knows (a sign beside the words) is for whoever holds it.
    const tips = game.events.filter((e) => e.type === 'tip' && e.about !== undefined);
    expect(tips.length).toBeGreaterThan(0);
    expect(tips.every((t) => t.type === 'tip' && t.to === 1)).toBe(true);
  });

  it('returns things thrown into the sea', () => {
    const game = started();
    const { totem } = game;
    const sea = pierPoint(28, 8);
    game.physics.placeItem(totem.id, sea.x, 2, sea.z);
    run(game, 10);
    expect(totem.holder).toBe(ON_GROUND);
    expect(landHeight(totem.x, totem.z)).toBeGreaterThan(0);
  });
});

describe('tricks', () => {
  /** A match on open ground: the killer looks along +z at whoever stands `gap` away. */
  function facing(look: KillerLook, gap: number, n = 3) {
    const game = started(n);
    game.world.killerLook = look;
    const m = meadow();
    const [killer, a, b] = game.world.players;
    // The rest wait elsewhere.
    for (const p of game.world.players.slice(2)) moveTo(p, HELM.x, HELM.z);
    moveTo(killer, m.x, m.z - 5);
    moveTo(a, m.x, m.z - 5 + gap);
    killer.aim = killer.yaw = 0;
    a.aim = a.yaw = Math.PI;
    return { game, m, killer, a, b };
  }
  const press = (who: number, keys: Partial<Input>) => (id: number) => (id === who ? keys : {});
  const heard = (game: Game, name: string) => game.events.filter((e) => e.type === 'sound' && e.name === name).length;

  it('hook: pulls the person it hits close, without hurting them', () => {
    const { game, killer, a } = facing('fisherman', 9);
    run(game, TICK, press(0, { feed: true }));
    expect(killer.windup).toBeGreaterThan(0.3);
    run(game, 0.45);
    expect(a.limp).toBe(0);
    run(game, 1.6);
    expect(dist(a, killer)).toBeLessThan(5.5);
    expect(a.hp).toBe(3);
    const hook = game.events.find((e) => e.type === 'hook');
    expect(hook?.type === 'hook' && hook.hit).toBe(1);
  });

  it('hook: stepping aside is enough, and it needs time to be ready again', () => {
    const { game, killer, a, m } = facing('fisherman', 9);
    run(game, TICK, press(0, { feed: true }));
    run(game, 0.3);
    moveTo(a, m.x + 2, a.z);
    run(game, 1);
    expect(dist(a, killer)).toBeGreaterThan(8);
    game.events = [];
    run(game, TICK, press(0, { feed: true }));
    run(game, 1);
    expect(game.events.some((e) => e.type === 'hook')).toBe(false);
  });

  it('snare: holds whoever steps in it, and pulling or a friend gets them out sooner', () => {
    const { game, a, b, killer } = facing('hermit', 9);
    run(game, TICK, press(0, { feed: true }));
    run(game, 1.5);
    const snare = game.world.items.find((i) => i.kind === 'snare' && i.holder === ON_GROUND)!;
    expect(dist(snare, killer)).toBeLessThan(3);
    const step = () => {
      Object.assign(snare, { holder: ON_GROUND });
      moveTo(a, snare.x, snare.z);
      a.snared = 0;
      run(game, 0.05);
      expect(a.snared).toBeGreaterThan(2.5);
    };
    const out = (keys: (t: number) => Partial<Input>) => {
      const from = game.world.time;
      while (a.snared > 0) run(game, TICK, (id) => (id === 1 ? { mx: 1, ...keys(game.world.time - from) } : {}));
      return game.world.time - from;
    };
    step();
    const at = { x: a.x, z: a.z };
    const waiting = out(() => ({}));
    expect(dist(a, at)).toBeLessThan(0.4);
    step();
    expect(out((t) => ({ jump: Math.floor(t * 12) % 2 === 0 }))).toBeLessThan(waiting * 0.6);
    step();
    moveTo(b, a.x + 1, a.z);
    run(game, TICK, press(2, { tapUse: true }));
    expect(a.snared).toBe(0);
  });

  it('joke: looks like food, and is not', () => {
    const { game, a, killer } = facing('clown', 9);
    run(game, TICK, press(0, { feed: true }));
    run(game, 4);
    expect(heard(game, 'squeak')).toBeGreaterThan(0);
    const joke = game.world.items.find((i) => i.fake && i.holder === ON_GROUND)!;
    moveTo(killer, killer.x, killer.z - 8);
    moveTo(a, joke.x, joke.z + 0.5);
    run(game, TICK, press(1, { tapUse: true }));
    expect(heard(game, 'honk')).toBe(1);
    expect(a.food).toBe(0);
    expect(a.limp).toBeGreaterThan(1);
  });

  it('a fed totem bites the killer for whoever holds it, once', () => {
    const { game, a, killer } = facing('clown', 1.6);
    game.totem.holder = 1;
    a.carry = game.totem.id;
    game.world.belly = BITE + 10;
    run(game, TICK, press(0, { act: true }));
    run(game, 0.5);
    expect(a.hp).toBe(3);
    expect(killer.limp).toBeGreaterThan(1);
    expect(game.world.belly).toBeLessThan(BITE);
  });

  it('a part rattles when you run with it, not when you walk', () => {
    const { game, a } = facing('clown', 9);
    const part = game.parts[0];
    part.holder = 1;
    a.carry = part.id;
    run(game, 1.2, press(1, { mx: 1 }));
    expect(heard(game, 'rattle')).toBe(0);
    run(game, 1.2, press(1, { mx: -1, sprint: true }));
    expect(heard(game, 'rattle')).toBeGreaterThan(0);
  });

  it('a snare broken while it sinks does not wash up, set, somewhere else', () => {
    const { game, a } = facing('hermit', 9);
    const snare = game.world.items.find((i) => i.kind === 'snare')!;
    let x = 0;
    while (landHeight(x, 0) > -2.2) x += 0.5;
    Object.assign(a, { x, z: 0, y: -1.05, aim: 0, grounded: true });
    snare.holder = ON_GROUND;
    game.physics.placeItem(snare.id, x, -0.6, 0.6);
    run(game, 0.1);
    expect(snare.lost).toBeGreaterThan(0);
    run(game, TICK, press(1, { act: true, yaw: 0 }));
    expect(snare.holder).toBe(GONE);
    run(game, 7);
    expect(snare.holder).toBe(GONE);
  });

  it('nobody can hide in silence for ever', () => {
    const { game, a } = facing('clown', 9);
    a.hiding = 0;
    run(game, BREATH - 1);
    expect(heard(game, 'cough')).toBe(0);
    run(game, 2);
    expect(heard(game, 'cough')).toBe(1);
  });

  it('a breather in a bush is free, a long stay ends in loud fits that lead him to the place', () => {
    const { game, a } = facing('clown', 9);
    // Nobody else about, and the totem not helping him either.
    game.killer!.limp = 99;
    (game as unknown as { tickStalls: () => void }).tickStalls = () => undefined;
    const sit = (seconds: number, hiding = 0) => {
      const got = { coughs: 0, fits: 0, marks: [] as number[] };
      a.hiding = hiding;
      for (let t = 0; t < seconds / TICK; t++) {
        a.hp = 3;
        run(game, TICK);
        for (const e of game.events.splice(0)) {
          if (e.type === 'sound' && e.name === 'cough') got.coughs++;
          if (e.type === 'sound' && e.name === 'fit') got.fits++;
          if (e.type === 'ping' && e.why === 'cough') got.marks.push(Math.round(dist(e, a)));
        }
      }
      return got;
    };
    const short = sit(25);
    expect(short.coughs).toBeGreaterThan(0);
    expect([short.fits, short.marks]).toEqual([0, []]);
    sit(25, -1);
    expect(sit(STALE - 5)).toMatchObject({ fits: 0, marks: [] });
    // Out for a moment does not start it over.
    sit(1, -1);
    const long = sit(92);
    expect(long.marks.slice(0, 5)).toEqual([...CLOSER, 0]);
    expect(long.fits).toBe(long.marks.length);
    // Away for as long as it takes to breathe freely, it begins from the start.
    sit(STALE + 10, -1);
    expect(sit(STALE + 6).marks).toEqual([CLOSER[0]]);
  });

  it('the blood moon brings back the dead, once, away from the killer', () => {
    const { game, a, killer } = facing('clown', 9);
    a.status = 'ghost';
    a.hp = 0;
    game.world.hunger = 99.99;
    run(game, 0.2);
    expect(game.world.bloodMoon).toBe(true);
    expect(a.status).toBe('up');
    expect(a.hp).toBe(2);
    expect(dist(a, killer)).toBeGreaterThan(25);
    a.status = 'ghost';
    run(game, 2);
    expect(a.status).toBe('ghost');
  });

  it('under the blood moon a blow takes two hearts in a big room, one in a small one', () => {
    for (const [n, left] of [[5, 2], [7, 1]]) {
      const { game, a } = facing('clown', 1.6, n);
      game.world.bloodMoon = true;
      run(game, TICK, press(0, { act: true }));
      run(game, 0.5);
      expect(a.hp, `${n} players`).toBe(left);
    }
    // It never kills outright: from two hearts he puts you down, like from one.
    const { game, a } = facing('clown', 1.6, 8);
    Object.assign(game.world, { bloodMoon: true });
    a.hp = 2;
    run(game, TICK, press(0, { act: true }));
    run(game, 0.5);
    expect(a.status).toBe('down');
  });

  it('a ghost can make the killer flinch', () => {
    const { game, a, killer } = facing('clown', 3);
    a.status = 'ghost';
    run(game, TICK, press(0, { act: true }));
    run(game, TICK, press(1, { act: true }));
    expect(killer.stun).toBeGreaterThan(0.3);
    expect(killer.windup).toBe(0);
    expect(game.events.some((e) => e.type === 'ping' && e.why === 'boo')).toBe(true);
  });

  it('someone on the ground can use a bandage', () => {
    const { game, a } = facing('clown', 9);
    const bandage = game.world.items.find((i) => i.kind === 'bandage')!;
    Object.assign(a, { status: 'down', hp: 0, bleed: 20 });
    game.physics.placeItem(bandage.id, a.x + 0.8, a.y + 0.2, a.z);
    run(game, 0.5);
    run(game, TICK, press(1, { tapUse: true }));
    expect(a.status).toBe('up');
    expect(a.hp).toBe(1);
  });

  it('a traitor steals into their own hands, and a friend who knocks them over finds out', () => {
    const { game, a, b } = facing('clown', 9, 4);
    a.role = 'traitor';
    const part = game.parts[0];
    part.holder = IN_BOAT;
    game.physics.takeItem(part.id);
    moveTo(a, HELM.x, HELM.z, PIER_SIZE.top);
    run(game, TICK, press(1, { feed: true }));
    expect(a.carry).toBe(part.id);
    const m = meadow();
    moveTo(a, m.x, m.z + 1);
    for (let i = 0; i < 5 && !a.caught; i++) {
      moveTo(b, m.x, m.z);
      moveTo(a, m.x, m.z + 1);
      b.aim = 0;
      run(game, TICK, press(2, { act: true }));
      run(game, 0.4);
    }
    expect(a.caught).toBe(true);
    expect(part.holder).toBe(ON_GROUND);
    game.world.phase = 'over';
    for (const p of game.world.players) if (p.role === 'survivor') p.status = 'escaped';
    expect(didWin(a, game.world.players)).toBe(false);
  });

  it('the boat never leaves empty', () => {
    const { game, a } = facing('clown', 9);
    for (const part of game.parts) part.holder = IN_BOAT;
    for (const p of game.world.players) if (p !== a) moveTo(p, a.x + 3, a.z);
    game.world.sailing = 0.5;
    run(game, 3);
    expect(game.world.phase).toBe('play');
    moveTo(a, HELM.x, HELM.z);
    a.y = PIER_SIZE.top;
    run(game, 0.1);
    expect(a.status).toBe('escaped');
  });

  it('the boat leaves early once everybody is on it, and does not wait all night for someone who is not coming', () => {
    const one = facing('clown', 9).game;
    one.world.sailing = 40;
    for (const p of one.world.players) if (p.role !== 'killer') Object.assign(p, { x: HELM.x, z: HELM.z, y: PIER_SIZE.top });
    run(one, 4);
    expect(one.world.phase).toBe('over');
    const { game } = facing('clown', 9);
    game.world.sailing = 0.5;
    for (const p of game.world.players) moveTo(p, p.id * 3, 0);
    run(game, 30);
    expect(game.world.phase).toBe('play');
    run(game, 32);
    expect(game.world.phase).toBe('over');
  });

  it('the blood moon comes sooner with every part, and at the latest when the boat is whole', () => {
    const { game } = facing('clown', 9);
    const { world, parts } = game;
    world.hunger = 80;
    run(game, 0.2);
    expect(world.bloodMoon).toBe(false);
    for (const part of parts.slice(0, 2)) part.holder = IN_BOAT;
    run(game, 0.2);
    expect(world.bloodMoon).toBe(true);
    const next = facing('clown', 9).game;
    next.world.hunger = 0;
    for (const part of next.parts) part.holder = IN_BOAT;
    run(next, 0.2);
    expect(next.world.bloodMoon).toBe(true);
  });

  it('the boat has a floor to stand on, you get out of it again, and its engine does not start from the water', () => {
    const { game, a } = facing('clown', 9);
    const { world } = game;
    for (const part of game.parts) part.holder = IN_BOAT;
    moveTo(a, BOAT.x, BOAT.z, 1.5);
    run(game, 1);
    expect(a.pose).toBe(Pose.stand);
    expect(a.y).toBeCloseTo(0.1, 1);
    run(game, 1, press(1, { use: true }));
    expect(world.engine).toBeGreaterThan(0);
    // Back up to the pier.
    const [dx, dz] = [HELM.x - BOAT.x, HELM.z - BOAT.z].map((v) => v / dist(HELM, BOAT));
    run(game, 2.5, press(1, { mx: dx, mz: dz, jump: true }));
    expect(a.y).toBeGreaterThan(1);
    // Behind the boat, in the water, as near as the helm.
    const wet = pierPoint(PIER_SIZE.length - 4 + 4.1, 3.6);
    moveTo(a, wet.x, wet.z, -0.9);
    run(game, 1);
    expect(a.pose).toBe(Pose.swim);
    expect(dist(a, BOAT)).toBeLessThan(BOAT_REACH);
    world.engine = 0;
    run(game, 1, press(1, { use: true }));
    expect(world.engine).toBe(0);
  });

  it('whoever swims against the pier or the boat gets out by swimming on, and nobody gets inside the hull', () => {
    const berth = PIER_SIZE.length - 4;
    // From, and the way to swim: across the pier, over a rail, at its end, and at the boat from three sides.
    const ways: [number, number, number, number][] = [
      [14, -5, 14, 0], [9, -5, 9, 0], [20, -5, 20, 0], [14, 5, 14, 0], [8, 5, 8, 0], [28, 0, 20, 0], [27, 1.5, 20, 1.5],
      [berth, 8, berth, 3.6], [berth - 0.7, 8, berth - 0.7, 3.6], [berth + 1.5, 8, berth, 2], [berth - 2, 8, berth, 2], [berth + 8, 3.6, berth, 3.6], [berth - 7, 4.5, berth, 3.6], [berth - 7, 2.6, berth, 2.6],
    ];
    const { game, a } = facing('clown', 9);
    const killer = game.world.players.find((p) => p.role === 'killer')!;
    // The killer also as slow as he is when a match begins.
    for (const [p, wait] of [[a, 0], [killer, 0], [killer, KILLER_WAIT]] as const) for (const [out, side, toOut, toSide] of ways) {
      const [from, to] = [pierPoint(out, side), pierPoint(toOut, toSide)];
      const [dx, dz] = [to.x - from.x, to.z - from.z].map((v) => v / dist(from, to));
      moveTo(p, from.x, from.z, -1);
      p.stun = 0;
      p.yaw = p.aim = Math.atan2(dx, dz);
      let dry = false;
      for (let t = 0; t < 120 && !dry; t++) {
        game.world.killerWait = wait;
        run(game, 0.1, press(p.id, { mx: dx, mz: dz }));
        // On something for a while, not hanging at the rim.
        dry = p.grounded && p.pose === Pose.stand && p.y > 0.05 && Math.abs(p.vy) < 0.1;
        // The planks of the hull, a little narrower than drawn.
        const { x, z } = { x: p.x - BOAT.x, z: p.z - BOAT.z };
        const yaw = Math.atan2(BOAT.x - pierPoint(0, 3.6).x, BOAT.z - pierPoint(0, 3.6).z);
        const [along, across] = [x * Math.sin(yaw) + z * Math.cos(yaw), x * Math.cos(yaw) - z * Math.sin(yaw)];
        if (p.pose === Pose.swim) expect(Math.abs(along) < 2.4 && Math.abs(across) < 1.3, `${p.role} swims in the hull from ${out}, ${side}`).toBe(false);
      }
      expect(dry, `${p.role} gets out of the water from ${out}, ${side}: ${p.pose} at ${p.y.toFixed(2)}`).toBe(true);
    }
  });

  it('whoever holds the helm can leave early, unless a friend pulls them off', () => {
    const { game, a, b } = facing('clown', 9, 4);
    const { world } = game;
    for (const part of game.parts) part.holder = IN_BOAT;
    for (const p of [a, b]) {
      moveTo(p, HELM.x, HELM.z);
      p.y = PIER_SIZE.top;
    }
    world.engine = 0.999;
    // Somebody is late.
    moveTo(world.players[3], CAMP.x, CAMP.z);
    // Still holding E from starting it: nothing happens until they let go.
    run(game, 3, press(1, { use: true }));
    expect(world.sailing).toBeGreaterThan(sailTime(4) - 3.5);
    run(game, 0.1);
    run(game, 2, press(1, { use: true }));
    const hurried = world.sailing;
    // Slower than with everybody aboard.
    expect(hurried).toBeLessThan(sailTime(4) - 7);
    a.stun = 0.12;
    run(game, 0.9, press(1, { use: true }));
    expect(world.sailing).toBeGreaterThan(hurried - 1.5);
    run(game, 22, press(1, { use: true }));
    expect(a.status).toBe('escaped');
  });

  it('time at the helm does not count for helping a friend up, and a tap there still picks things up', () => {
    const { game, a, b } = facing('clown', 9, 4);
    const { world } = game;
    for (const part of game.parts) part.holder = IN_BOAT;
    world.sailing = 60;
    for (const p of [a, b]) Object.assign(p, { x: HELM.x, z: HELM.z, y: PIER_SIZE.top });
    moveTo(world.players[3], CAMP.x, CAMP.z);
    a.hp = 2;
    const bandage = world.items.find((i) => i.kind === 'bandage')!;
    // Thrown there a moment ago.
    Object.assign(bandage, { x: a.x, y: a.y + 0.2, z: a.z, hot: 0 });
    game.physics.placeItem(bandage.id, a.x, a.y + 0.2, a.z);
    run(game, 0.2);
    run(game, TICK, press(1, { use: true, tapUse: true }));
    expect(a.hp).toBe(3);
    run(game, 3, press(1, { use: true }));
    expect(world.sailing).toBeLessThan(52);
    Object.assign(b, { status: 'down', hp: 0, bleed: 40 });
    run(game, 2, press(1, { use: true }));
    expect(b.status).toBe('down');
    run(game, 2, press(1, { use: true }));
    expect(b.status).toBe('up');
  });

  it('a ghost who guards a friend often enough comes back', () => {
    const { game, a, b, killer } = facing('clown', 3);
    Object.assign(a, { status: 'ghost', hp: 0 });
    const scare = () => {
      moveTo(a, killer.x + 1, killer.z);
      a.trick = 0;
      run(game, TICK, press(1, { act: true }));
    };
    moveTo(b, killer.x + 40, killer.z);
    scare();
    expect(a.hp).toBe(0);
    for (let i = 1; i <= scaresFor(3); i++) {
      expect(a.status).toBe('ghost');
      moveTo(b, killer.x + 6, killer.z);
      scare();
    }
    expect(a.status).toBe('up');
    expect(a.hp).toBe(1);
    expect(dist(a, killer)).toBeGreaterThan(25);
  });

  describe('a ghost throws what lies about', () => {
    /** The ghost stands behind a crate, 9 m from whoever is in the way. */
    const thrown = (at: 'killer' | 'friend', set: (game: Game, ghost: Player, hit: Player) => void = () => {}) => {
      const { game, a, b, killer } = facing('clown', 9, 4);
      const hit = at === 'killer' ? killer : b;
      const other = at === 'killer' ? b : killer;
      Object.assign(a, { status: 'ghost', hp: 0, trick: 0 });
      const { x, z } = killer;
      moveTo(other, x + (at === 'killer' ? 6 : 30), z);
      moveTo(hit, x, z);
      a.yaw = a.aim = Math.atan2(hit.x - a.x, hit.z - a.z) + Math.asin(1.2 / dist(a, hit));
      const o = game.world.props.findIndex((q) => q.kind === 'crate');
      const to = { x: a.x + Math.sin(a.aim) * 1.5, z: a.z + Math.cos(a.aim) * 1.5 };
      (game.physics as unknown as { props: { setTranslation(v: object, w: boolean): void }[] }).props[o].setTranslation({ ...to, y: a.y + 0.5 }, true);
      Object.assign(game.world.props[o], { ...to, y: a.y + 0.5 });
      set(game, a, hit);
      let limp = 0;
      let most = 0;
      run(game, TICK, (id) => ({ yaw: game.world.players[id].aim, feed: id === a.id }));
      for (let i = 0; i < 110; i++) {
        run(game, TICK, (id) => ({ yaw: game.world.players[id].aim }));
        limp = Math.max(limp, hit.limp);
        most = Math.max(most, hit.stun);
      }
      return { game, a, hit, limp, most };
    };

    it('floors the killer for a moment, and guarding a friend counts', () => {
      const { a, limp } = thrown('killer');
      expect(limp).toBeGreaterThan(0.5);
      expect(limp).toBeLessThan(1);
      expect(a.hp).toBe(1);
      expect(a.trick).toBeLessThan(5);
    });

    it('makes a friend stumble, who keeps the part, and then rests long', () => {
      const { game, a, hit, limp, most } = thrown('friend', (g, _a, b) => {
        g.parts[0].holder = b.id;
        b.carry = g.parts[0].id;
        g.physics.takeItem(b.carry);
      });
      expect(most).toBeGreaterThan(0.1);
      expect([limp, hit.carry, a.hp]).toEqual([0, game.parts[0].id, 0]);
      expect(a.trick).toBeGreaterThan(10);
    });

    it('does not give away the traitor, nor a killer with a borrowed face', () => {
      const plain = thrown('friend');
      const thief = thrown('friend', (game, _a, hit) => {
        hit.role = 'traitor';
        (game as unknown as { weight: { ripe(p: Player): boolean } }).weight.ripe = () => true;
      });
      const guest = thrown('killer', (_g, _a, hit) => Object.assign(hit, { guise: 1, trick: 10 }));
      expect(thief.hit.caught).toBe(false);
      for (const { a, limp, most } of [thief, guest]) {
        expect([limp, most, a.hp]).toEqual([plain.limp, plain.most, 0]);
        expect(a.trick).toBeGreaterThan(10);
      }
    });

    it('does nothing to a killer who has only just got up', () => {
      const { a, limp, most } = thrown('killer', (game, _a, hit) => (game as unknown as { steady: Map<number, number> }).steady.set(hit.id, 4));
      expect([limp, most, a.hp]).toEqual([0, 0, 0]);
    });
  });

  it('whoever feeds the totem gets a heart back', () => {
    const { game, a } = facing('clown', 9);
    Object.assign(a, { hp: 1, food: 1, carry: game.totem.id });
    game.totem.holder = a.id;
    game.physics.takeItem(game.totem.id);
    run(game, TICK, (id) => ({ feed: id === a.id }));
    expect(a.hp).toBe(2);
  });

  it('time spent pulling does not count for helping a friend up', () => {
    const { game, a, b } = facing('clown', 9);
    const jam = partOf(game, 'propeller');
    const here = () => game.physics.placeItem(jam.id, a.x + 0.8, a.y + 0.2, a.z);
    here();
    run(game, 3, (id) => ({ use: id === a.id }));
    expect(jam.stuck).toBeLessThan(JAM - 2);
    Object.assign(b, { status: 'down', hp: 0, bleed: 40 });
    moveTo(b, a.x - 0.8, a.z);
    run(game, 2, (id) => ({ use: id === a.id }));
    expect(b.status).toBe('down');
    run(game, 2, (id) => ({ use: id === a.id }));
    expect(b.status).toBe('up');
  });

  it('bigger groups need more parts', () => {
    for (const n of [4, 5, 7, 8]) expect(new Game(people(n), 2).parts.length).toBe(partsFor(n));
  });
});

describe('parts', () => {
  const press = (who: number, keys: Partial<Input>) => (id: number) => (id === who ? keys : {});
  const heard = (game: Game, name: string) => game.events.filter((e) => e.type === 'sound' && e.name === name).length;
  const beside = (game: Game, kind: string) => {
    const part = partOf(game, kind);
    const [killer, a, b] = game.world.players;
    moveTo(killer, HELM.x, HELM.z);
    Object.assign(a, { x: part.x, z: part.z - 0.9, y: part.y, vx: 0, vz: 0, aim: 0 });
    return { part, a, b };
  };

  it('the fuel can is chained: blows break the chain, and they are loud', () => {
    const game = started();
    const { part, a } = beside(game, 'fuel can');
    run(game, TICK, press(1, { tapUse: true }));
    expect(a.carry).toBe(-1);
    for (let i = 0; i < LOCK; i++) {
      Object.assign(a, { x: part.x, z: part.z - 0.9, y: part.y });
      run(game, TICK, press(1, { act: true }));
      run(game, 0.4);
    }
    expect(part.stuck).toBe(0);
    expect(heard(game, 'clang')).toBe(LOCK - 1);
    expect(heard(game, 'unlock')).toBe(1);
    run(game, TICK, press(1, { tapUse: true }));
    expect(a.carry).toBe(part.id);
  });

  it('the propeller is jammed: two pull it loose more than twice as fast', () => {
    const time = (hands: number) => {
      const game = started();
      const { part, a, b } = beside(game, 'propeller');
      if (hands > 1) Object.assign(b, { x: part.x, z: part.z + 0.9, y: part.y, vx: 0, vz: 0 });
      const from = game.world.time;
      while (part.stuck > 0 && game.world.time - from < 20) run(game, TICK, (id) => ({ use: id === 1 || (id === 2 && hands > 1) }));
      run(game, TICK);
      expect(a.carry === part.id || b.carry === part.id).toBe(true);
      return game.world.time - from;
    };
    const alone = time(1);
    expect(alone).toBeGreaterThan(JAM - 0.5);
    expect(time(2)).toBeLessThan(alone / 2);
  });

  it('the battery is heavy for one and light for two', () => {
    const speed = (friend: boolean) => {
      const game = started();
      const { part, a, b } = beside(game, 'battery');
      const m = meadow();
      moveTo(a, m.x - 5, m.z);
      moveTo(b, friend ? m.x - 5 : HELM.x, friend ? m.z + 1.5 : HELM.z);
      part.holder = 1;
      a.carry = part.id;
      run(game, 1, (id) => (id === 1 || (id === 2 && friend) ? { mx: 1 } : {}));
      return a.speed;
    };
    expect(speed(false)).toBeLessThan(speed(true) * 0.7);
  });
});

