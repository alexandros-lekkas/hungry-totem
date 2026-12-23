/** The faces that pop up (src/react.ts): at the right moment, seldom, and without telling anybody a secret. */
import { beforeAll, describe, expect, it } from 'vitest';
import { A_MINUTE, MOMENTS, Reactions, type Moment } from '../src/react';
import { IN_BOAT, ON_GROUND, isPart, type Game, type Player, type World } from '../src/sim/game';
import { asSeen } from '../src/sim/gimmick';
import { BOAT } from '../src/sim/island';
import { physicsReady } from '../src/sim/physics';
import { Deal } from '../src/sim/weight';
import { meadow, started } from './play';

beforeAll(() => physicsReady);

/** Seat 0 is the killer. Everybody else stands together, he is far away. */
function scene(): { game: Game; world: World; killer: Player; me: Player; friend: Player } {
  const game = started(5);
  const { world } = game;
  const at = meadow();
  world.players.forEach((p, i) => Object.assign(p, { x: at.x + i * 0.8, z: at.z, vx: 0, vz: 0, status: 'up', hp: 3, hiding: -1, limp: 0, stun: 0, carry: -1, deal: 0 }));
  const [killer, me, friend] = world.players;
  Object.assign(killer, { x: at.x + 60, y: me.y });
  return { game, world, killer, me, friend };
}
/** Lets time pass, and gives every new face. */
function watch(r: Reactions, world: World, me: number, from: number, to: number, change: (t: number) => void = () => undefined): { what: Moment; who: number; at: number }[] {
  const list: { what: Moment; who: number; at: number }[] = [];
  for (let f = Math.round(from * 30); f < to * 30; f++) {
    change(f / 30);
    const now = r.update(asSeen(world, me).signs, me, f / 30, 1 / 30);
    if (now && now !== list.at(-1)) list.push(now);
  }
  return list;
}
/** What happens to `me`, and what comes up. */
function one(change: (s: ReturnType<typeof scene>, t: number) => void, seat = 1, secs = 3): string[] {
  const s = scene();
  const r = new Reactions();
  return watch(r, s.world, seat, 0, secs, (t) => change(s, t)).map((m) => `${m.what} ${m.who}`);
}

describe('a face comes up', () => {
  it('for each of the big moments', () => {
    expect(one(({ me }, t) => { if (t > 1) me.hp = 2; })).toEqual(['hurt 1']);
    expect(one(({ killer, me }, t) => { if (t > 1) Object.assign(killer, { x: me.x - 4, z: me.z }); })).toEqual(['terror 1']);
    expect(one(({ friend }, t) => { if (t > 1) friend.status = 'down'; })).toEqual(['felled 2']);
    expect(one(({ friend }, t) => { friend.status = t > 1 ? 'up' : 'down'; })).toEqual(['saved 2']);
    expect(one(({ friend }, t) => { friend.status = t > 1 ? 'ghost' : 'down'; })).toEqual(['lost 2']);
    expect(one(({ me }, t) => { me.status = t > 1 ? 'up' : 'down'; })).toEqual(['saved 1']);
    expect(one(({ me }, t) => { if (t > 1) me.deal = Deal.asked; })).toEqual(['tempted 1']);
    expect(one(({ world }, t) => { const i = world.items.find(isPart)!; i.holder = t > 1 ? IN_BOAT : 2; })).toEqual(['joy 2']);
    expect(one(({ world }, t) => { const i = world.items.find(isPart)!; i.holder = t > 1 ? 3 : IN_BOAT; })).toEqual(['betrayed 1']);
    expect(one(({ world, me }, t) => { Object.assign(me, { x: BOAT.x + 60, z: BOAT.z }); world.sailing = Math.max(0.1, 7 - t); })).toEqual(['left 1']);
  });

  it('when his blow misses, and not when it hits', () => {
    const swing = (hits: boolean) => one(({ killer, me }, t) => {
      Object.assign(killer, { x: me.x - 2.5, z: me.z, aim: Math.PI / 2, stun: 1, swings: t > 1 ? 1 : 0 });
      if (hits && t > 1.1) me.hp = 2;
    });
    expect(swing(false)).toEqual(['phew 1']);
    expect(swing(true)).toEqual(['hurt 1']);
  });

  it('for the most important of several, and that one breaks in', () => {
    expect(one(({ world, me, friend }, t) => { if (t > 1) { me.hp = 2; friend.status = 'down'; world.items.find(isPart)!.holder = IN_BOAT; } else world.items.find(isPart)!.holder = 3; })).toEqual(['hurt 1']);
    expect(one(({ world, friend }, t) => { world.items.find(isPart)!.holder = t > 1 ? IN_BOAT : 3; if (t > 1.4) friend.status = 'down'; })).toEqual(['joy 3', 'felled 2']);
  });

  it('only a few times a minute, whatever goes on', () => {
    const { world, me, friend, killer } = scene();
    const all = watch(new Reactions(), world, me.id, 0, 300, (t) => {
      me.hp = 3 - (Math.floor(t / 2) % 3);
      friend.status = Math.floor(t / 3) % 2 ? 'down' : 'up';
      world.players[3].status = Math.floor(t / 5) % 2 ? 'down' : 'up';
      killer.x = me.x + (Math.floor(t / 10) % 2 ? 4 : 60);
      killer.swings = Math.floor(t);
      world.items.find(isPart)!.holder = Math.floor(t / 4) % 2 ? IN_BOAT : 3;
    });
    expect(all.length).toBeGreaterThan(8);
    for (const m of all) expect(all.filter((o) => o.at >= m.at && o.at < m.at + 60).length).toBeLessThanOrEqual(A_MINUTE);
  });

  it('for about a second, and never while there is no room', () => {
    for (const m of Object.values(MOMENTS)) expect(m.lasts).toBeLessThan(2.5);
    const { world, me } = scene();
    const r = new Reactions();
    r.update(world, me.id, 0, 0.03);
    me.hp = 2;
    expect(r.update(world, me.id, 0.03, 0.03, true)).toBeUndefined();
    expect(r.update(world, me.id, 0.06, 0.03)).toBeUndefined();
  });
});

describe('no face tells a secret', () => {
  /** A bit of everything, second by second. */
  const story = ({ world, killer, me, friend }: ReturnType<typeof scene>, t: number) => {
    const [part] = world.items.filter(isPart);
    part.holder = t < 5 ? ON_GROUND : t < 15 ? 3 : t < 60 ? IN_BOAT : 4;
    friend.status = t > 25 && t < 40 ? 'down' : 'up';
    killer.x = me.x - (t > 80 && t < 84 ? 5 : 60);
    me.hp = t > 100 ? 2 : 3;
    world.players[4].status = t > 115 ? (t > 125 ? 'ghost' : 'down') : 'up';
    world.sailing = t > 140 ? Math.max(0.1, 160 - t) : 0;
  };
  const told = (seat: number, change: (w: World, t: number) => void): string[] => {
    const s = scene();
    return watch(new Reactions(), s.world, seat, 0, 170, (t) => { story(s, t); change(s.world, t); }).map((m) => `${m.at.toFixed(2)} ${m.what} ${m.who}`);
  };

  it('whoever the traitor is, everybody else sees the same', () => {
    const plain = told(1, () => undefined);
    expect(new Set(plain.map((l) => l.split(' ')[1])).size).toBeGreaterThan(4);
    for (const traitor of [2, 3, 4]) expect(told(1, (w) => (w.players[traitor].role = 'traitor'))).toEqual(plain);
    const his = told(0, () => undefined);
    expect(his.length).toBeGreaterThan(1);
    for (const traitor of [1, 2, 3, 4]) expect(told(0, (w) => (w.players[traitor].role = 'traitor'))).toEqual(his);
  });

  it('nothing is read of others that only they, or only the host, may know', () => {
    const secret = new Set(['deal', 'dealTime', 'grace', 'stamina', 'tired', 'rest', 'bleed', 'trick', 'caught', 'paid', 'mark', 'bored', 'food', 'bot']);
    const hidden = new Set(['belly', 'hunger']);
    for (const seat of [0, 1]) {
      const s = scene();
      const r = new Reactions();
      const players = s.world.players.map((p) => (p.id === seat ? p : new Proxy(p, { get: (o, k) => { if (secret.has(k as string)) throw new Error(`read ${String(k)} of ${p.id}`); return Reflect.get(o, k); } })));
      const items = s.world.items.map((i) => new Proxy(i, { get: (o, k) => { if (k === 'fake' || k === 'thrower') throw new Error(`read ${String(k)}`); return Reflect.get(o, k); } }));
      const world = new Proxy(s.world, { get: (o, k) => { if (hidden.has(k as string)) throw new Error(`read ${String(k)}`); return k === 'players' ? players : k === 'items' ? items : Reflect.get(o, k); } });
      for (let t = 0; t < 170; t += 1 / 30) { story(s, t); r.update(world, seat, t, 1 / 30); }
    }
  });

  it('a killer in a borrowed face, under water or among leaves frightens nobody', () => {
    for (const guise of [2, 98, 99]) {
      expect(one(({ killer, me }, t) => { killer.guise = guise; if (t > 1) Object.assign(killer, { x: me.x - 3, z: me.z, aim: Math.PI / 2, swings: t > 2 ? 1 : 0 }); }, 1, 4)).toEqual([]);
    }
  });

  it('the bargain of somebody else shows nowhere', () => {
    expect(one(({ friend }, t) => { if (t > 1) friend.deal = Deal.asked; })).toEqual([]);
    expect(one(({ friend }, t) => { if (t > 1) Object.assign(friend, { role: 'traitor', deal: Deal.steal, mark: 2, caught: t > 2 }); })).toEqual([]);
  });
});
