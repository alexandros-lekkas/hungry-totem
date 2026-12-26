/** How long a fallen friend has left: friends see it wherever they play, the killer never does. */
import { afterEach, beforeAll, expect, it } from 'vitest';
import { GuestSession, HostSession } from '../src/net/session';
import { isLeft } from '../src/net/shapes';
import { packCommon, packFrame, packInfo, readSnap, unpackFrame, writeSnap } from '../src/net/wire';
import { BLEED_TIME, Game } from '../src/sim/game';
import { physicsReady } from '../src/sim/physics';
import { people } from './play';

beforeAll(() => physicsReady);
/** The last one of each match: they share it, and it ends once. */
const open = new Map<Game, HostSession>();
afterEach(() => { open.forEach((h) => h.end()); open.clear(); });

/** 0 lies there. 1 is loyal, 2 sold the others, 3 is a ghost, 4 is the killer. */
function night(bleed: number) {
  const game = new Game(people(5), 3, 7);
  const { world } = game;
  world.phase = 'play';
  (['survivor', 'survivor', 'traitor', 'survivor', 'killer'] as const).forEach((role, i) => (world.players[i].role = role));
  world.players[3].status = 'ghost';
  Object.assign(world.players[0], { status: 'down', hp: 0, bleed });
  const guest = (id: number) => unpackFrame(packFrame(world, id), packInfo(world)).players[0].bleed;
  const host = (id: number) => {
    const session = new HostSession(game, new Map(), id, 0, () => undefined);
    open.set(game, session);
    session.frame(1);
    return session.world.players[0].bleed;
  };
  return { world, guest, host };
}

it('a guest sees what the host sees, to the second', () => {
  for (const bleed of [BLEED_TIME, 28.98, 12.3, 0.04, 0]) {
    const { guest, host } = night(bleed);
    for (const id of [1, 2, 3]) expect([guest(id), host(id)], `${bleed} for ${id}`).toEqual([Math.ceil(bleed), Math.ceil(bleed)]);
  }
});

it('whoever lies there keeps their own finer time', () => {
  const { guest, host } = night(12.34);
  expect([guest(0), host(0)]).toEqual([12.3, 12.34]);
});

it('the killer is told nothing, as a guest or as the host', () => {
  const [early, late] = [night(38), night(3)];
  expect([early.guest(4), early.host(4), late.guest(4), late.host(4)]).toEqual([0, 0, 0, 0]);
  expect(packFrame(early.world, 4)).toEqual(packFrame(late.world, 4));
  // What is the same for all is no place for it either.
  expect(packCommon(early.world)).toEqual(packCommon(late.world));
});

it('an odd time from a host counts for nothing', () => {
  for (const odd of [-5, BLEED_TIME + 1, 1e9, NaN, Infinity, '7', undefined, null]) expect(isLeft(odd), String(odd)).toBe(false);
  const { world } = night(20);
  const frame = packFrame(world, 1);
  const other = packFrame(Object.assign(structuredClone(world), { players: world.players.map((p, i) => (i ? p : { ...p, bleed: 21 })) }), 1);
  const at = frame[1].flatMap((v, i) => (v === other[1][i] ? [] : [i]));
  expect(at).toHaveLength(1);
  for (const odd of [-50, 410, 2e9]) {
    const bad = [frame[0], frame[1].slice(), frame[2], frame[3]];
    bad[1][at[0]] = odd;
    const head = { match: 1, tick: 3, ack: 0, events: [] };
    const told = JSON.parse(JSON.stringify(packInfo(world)));
    const first = (as: typeof frame) => writeSnap({ ...head, n: 1, base: 0 }, as, undefined);
    expect(GuestSession.look(first(bad), 1, told, 1)!.world.players[0].bleed, `${odd} at first`).toBe(0);
    const guest = GuestSession.begin(first(frame), 1, told, 1, () => undefined, () => 0)!;
    const newest = () => (guest as unknown as { newest: { players: { bleed: number }[] } }).newest.players[0].bleed;
    expect(newest()).toBe(20);
    guest.receive(writeSnap({ ...head, tick: 6, n: 2, base: 0 }, bad, undefined));
    expect(newest(), `${odd} later`).toBe(0);
  }
});

it('costs a few bytes once a second, and nothing in between', () => {
  const { world } = night(20);
  const size = (bleed: number) => {
    const before = packFrame(world, 1);
    const after = packFrame({ ...world, players: world.players.map((p, i) => (i ? p : { ...p, bleed })) }, 1);
    const snap = { match: 1, n: 2, base: 1, tick: 3, ack: 0, events: [] };
    const message = writeSnap(snap, after, before);
    expect(readSnap(message, 1, new Map([[1, before]]))!.frame).toEqual(after);
    return message.length;
  };
  const still = size(20);
  expect(size(19.5)).toBe(still);
  expect(size(19) - still).toBeLessThanOrEqual(3);
});
