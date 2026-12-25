/** Which moments are worth seeing again: close shaves, accidents and panic. Helping and leaving only when there is nothing else. */
import { describe, expect, it } from 'vitest';
import { STEP, Track, choose, moments, type Kind, type Moment } from '../src/reel/moments';
import type { Shot } from '../src/reel/tape';
import type { GameEvent, Player, World } from '../src/sim/game';

type Look = { players: Player[]; events: GameEvent[]; world: World };
/** Twenty seconds in which nothing happens but what `act` does, ten looks a second. The killer comes first. */
function seen(act: (l: Look, k: number) => void, people = 4): Moment[] {
  const track = new Track();
  const players = Array.from({ length: people }, (_, id) => ({ id, name: `P${id}`, bot: false, role: id ? 'survivor' : 'killer', x: id * 30, y: 1, z: 0, vy: 0, status: 'up', hp: 3, limp: 0, hiding: -1, carry: -1, heldBy: -1, pose: 0, snared: 0, caught: false, food: 0, swings: 0, emote: 0, speed: 0, aim: 0 }) as unknown as Player);
  const world = { phase: 'play', players, items: [], props: [], sailing: 0, bloodMoon: false } as unknown as World;
  for (let k = 0; k < 200; k++) {
    const events: GameEvent[] = [];
    act({ players, events, world }, k);
    if (k > 190) world.phase = 'over';
    track.see({ time: k * STEP, world: structuredClone(world), events } as Shot);
  }
  return moments(track.end());
}
const of = (list: Moment[], kind: Kind) => list.filter((m) => m.kind === kind);

describe('moments worth seeing again', () => {
  /** He strikes at 10 s, and she stands 3 m before him. */
  const blow = (then: (l: Look, k: number) => void) => seen((l, k) => {
    const [he, she] = l.players;
    Object.assign(she, { x: 0, z: 3 });
    he.swings = k >= 100 ? 1 : 0;
    then(l, k);
  });
  it('sees a blow that goes past somebody, at the instant it does', () => {
    const [m, ...more] = of(blow(() => undefined), 'dodge');
    expect(more).toEqual([]);
    expect(m.who).toEqual([1, 0]);
    expect(m.at).toBeCloseTo(10, 0);
  });
  it('is no dodge when it hit, when he looked elsewhere, or when nobody was near', () => {
    expect(of(blow(({ players }, k) => { players[1].hp = k >= 101 ? 2 : 3; }), 'dodge')).toEqual([]);
    expect(of(blow(({ players }) => { players[0].aim = Math.PI; }), 'dodge')).toEqual([]);
    expect(of(blow(({ players }) => { players[1].z = 6; }), 'dodge')).toEqual([]);
  });
  it('sees the hook fly past an ear', () => {
    const past = (z: number) => of(seen(({ players, events }, k) => {
      Object.assign(players[1], { x: 1, z });
      if (k === 100) events.push({ type: 'hook', x: 0, y: 1, z: 0, tx: 0, ty: 1, tz: 14, hit: -1 });
    }), 'dodge').map((m) => m.who);
    expect(past(8)).toEqual([[1, 0]]);
    // So far off that he would not be in the picture.
    expect(past(13.5)).toEqual([]);
  });
  it('sees two friends run into each other, but not when he did it', () => {
    const both = (near: number) => seen(({ players: [he, a, b] }, k) => {
      he.x = 60 + near;
      Object.assign(a, { x: 60, limp: k >= 100 && k < 108 ? 0.8 : 0 });
      Object.assign(b, { x: 61, limp: k >= 100 && k < 105 ? 0.4 : 0 });
    });
    expect(of(both(40), 'bump')).toHaveLength(1);
    expect(of(both(3), 'bump')).toEqual([]);
  });
  it('sees whom a keg throws, where it stood, although it is told late', () => {
    const list = seen(({ players: [, a], world }, k) => {
      Object.assign(world, { props: [{ x: 32, y: k < 100 ? 1 : -90, z: 0 }], kegs: [{ prop: 0, lit: 8, end: 10, gone: k >= 107 ? 10 : 0 }] });
      a.limp = k >= 102 && k < 115 ? 1 : 0;
    });
    const [m] = of(list, 'blast');
    expect(m.who).toEqual([1]);
    expect(m.at).toBeCloseTo(10, 1);
  });
  it('sees everybody run from him, and three at least', () => {
    const run = (n: number) => seen(({ players }, k) => {
      players[0].z = k * 0.6;
      players.slice(1, 1 + n).forEach((p, i) => Object.assign(p, { x: i * 2, z: 5 + k * 0.6, speed: 6 }));
    });
    expect(of(run(3), 'panic').length).toBeGreaterThan(0);
    expect(of(run(2), 'panic')).toEqual([]);
  });
  it('hears the totem scream in somebody\'s arms while he is near', () => {
    const near = (z: number) => seen(({ players, events }, k) => {
      Object.assign(players[1], { x: 0, z });
      if (k === 100) events.push({ type: 'sound', name: 'yell', x: 0, z });
    });
    expect(of(near(9), 'scream').map((m) => m.who)).toEqual([[1, 0]]);
    expect(of(near(40), 'scream')).toEqual([]);
  });
});

describe('the choice', () => {
  const m = (kind: Kind, at: number, score: number, who = [at % 3 + 1, 0]): Moment => ({ kind, at, from: at - 1, to: at + 1, who, score });
  const mild: Kind[] = ['rescue', 'risen', 'part', 'carried', 'away'];
  it('leaves out helping and leaving when there are two better ones, however good they are', () => {
    const film = choose([m('rescue', 10, 9.5), m('dodge', 20, 6.5), m('oops', 30, 7), m('away', 40, 6.5), m('risen', 50, 5)], 4);
    expect(film.map((o) => o.kind).sort()).toEqual(['dodge', 'oops']);
  });
  it('takes one of them rather than no film, and never two', () => {
    expect(choose([m('rescue', 10, 9.5), m('dodge', 20, 6.5), m('risen', 50, 5)], 4)).toHaveLength(2);
    expect(choose([m('rescue', 10, 9.5), m('risen', 50, 5), m('away', 60, 4)], 4).filter((o) => mild.includes(o.kind))).toHaveLength(1);
  });
  it('prefers what the last films of the evening did not show', () => {
    const all = [m('dodge', 10, 7.5), m('oops', 20, 7), m('fall', 30, 6.8)];
    expect(choose(all, 2).map((o) => o.kind)).toContain('dodge');
    expect(choose(all, 2, -1, ['dodge']).map((o) => o.kind)).not.toContain('dodge');
  });
});
