/** What is packed comes out again, and what is damaged stays out. */
import { beforeAll, describe, expect, it } from 'vitest';
import { packFrame, packInfo, packInput, readKeys, readSnap, unpackFrame, unpackInput, writeKeys, writeSnap, type Frame, type Numbered } from '../src/net/wire';
import { Game, idleInput, type GameEvent, type Input } from '../src/sim/game';
import { makeRng } from '../src/sim/island';
import { physicsReady } from '../src/sim/physics';
import { people } from './play';

beforeAll(() => physicsReady);

const EVENTS: { [K in GameEvent['type']]: Extract<GameEvent, { type: K }> } = {
  tip: { type: 'tip', to: 1, text: 'Zoë, look 🐟 "there"', mood: 2 } as Extract<GameEvent, { type: 'tip' }>,
  ping: { type: 'ping', x: -12.25, z: 40.5, why: 'yell' },
  sound: { type: 'sound', name: 'thud', x: 1.5, z: -2 },
  news: { type: 'news', text: 'line\nbreak' } as Extract<GameEvent, { type: 'news' }>,
  blast: { type: 'blast', x: 1, y: 2, z: 3 },
  shot: { type: 'shot', by: 1, x: 1, y: 2, z: 3, tx: 4.25, ty: 5, tz: 6, hit: -1 },
  hook: { type: 'hook', x: 1, y: 2, z: 3, tx: 4.25, ty: 5, tz: 6, hit: -1 },
  end: { type: 'end', lines: ['a', 'b'], last: 'c' } as Extract<GameEvent, { type: 'end' }>,
};
const head = { match: 77, n: 5, base: 0, tick: 900, ack: 41 };

describe('a snapshot', () => {
  it('comes out as it went in, with every kind of event', () => {
    const { world } = new Game(people(8), 2);
    const frame = packFrame(world, 1);
    const events: Numbered[] = Object.values(EVENTS).map((e, i) => ({ n: 100 + i, tick: 900 - i, e }));
    expect(readSnap(writeSnap({ ...head, events }, frame, undefined), 77, new Map())).toEqual({ ...head, events, frame });
  });

  it('carries every field, also with strange numbers in it', () => {
    const { world } = new Game(people(3), 2);
    const rng = makeRng(5);
    const small = (v: unknown): unknown => (typeof v === 'number' ? Math.round((rng() - 0.5) * 60) + 0 : typeof v === 'boolean' ? rng() < 0.5 : v);
    for (let round = 0; round < 30; round++) {
      const me = world.players[1] as unknown as Record<string, unknown>;
      for (const key of Object.keys(me)) if (!['id', 'look', 'load'].includes(key)) me[key] = small(me[key]);
      const frame = packFrame(world, 1);
      const got = readSnap(writeSnap({ ...head, events: [] }, frame, undefined), 77, new Map())!;
      const back = unpackFrame(got.frame, packInfo(world)).players[1] as unknown as Record<string, unknown>;
      for (const key of Object.keys(me)) if (key !== 'q') expect(back[key], key).toEqual(me[key]);
    }
    Object.assign(world.players[1], { x: NaN, y: Infinity, z: -Infinity, vx: undefined });
    const odd = readSnap(writeSnap({ ...head, events: [] }, packFrame(world, 1), undefined), 77, new Map())!;
    expect(odd.frame.flat().every(Number.isSafeInteger)).toBe(true);
    // And they do no harm to what is built on them.
    const strange = packFrame(world, 1);
    Object.assign(world.players[1], { x: 5, y: 6, z: 7, vx: 8 });
    const next = readSnap(writeSnap({ ...head, n: 6, base: 5, events: [] }, packFrame(world, 1), strange), 77, new Map([[5, odd.frame]]))!;
    expect(unpackFrame(next.frame, packInfo(world)).players[1]).toMatchObject({ x: 5, y: 6, z: 7, vx: 8 });
  });

  it('is refused when it is cut off anywhere, of another kind or another match', () => {
    const frame: Frame = [[1, -2, 300], [4000000, 5], [], [6]];
    const whole = writeSnap({ ...head, events: [] }, frame, undefined);
    expect(readSnap(whole, 77, new Map())!.frame).toEqual(frame);
    for (let n = 0; n < whole.length; n++) expect(readSnap(whole.slice(0, n), 77, new Map()), `${n} bytes`).toBeUndefined();
    expect(readSnap(whole, 78, new Map())).toBeUndefined();
    expect(readSnap(writeKeys({ match: 77, got: 1, heard: 1, inputs: [] }), 77, new Map())).toBeUndefined();
    // A few bytes that promise a mountain.
    expect(readSnap(writeSnap({ ...head, events: [] }, [Array(20001).fill(0), [], [], []], undefined), 77, new Map())).toBeUndefined();
    // Built on one that never came.
    expect(readSnap(writeSnap({ ...head, base: 4, events: [] }, frame, frame), 77, new Map())).toBeUndefined();
  });

  it('is refused or readable when bytes are flipped, and never throws or grows without end', () => {
    const { world } = new Game(people(4), 2);
    const events: Numbered[] = [{ n: 1, tick: 899, e: EVENTS.news }];
    const good = writeSnap({ ...head, events }, packFrame(world, 1), undefined);
    const info = packInfo(world);
    const rng = makeRng(3);
    let refused = 0;
    for (let i = 0; i < 4000; i++) {
      const bad = good.slice();
      for (let k = 0; k < 3; k++) bad[Math.floor(rng() * bad.length)] = Math.floor(rng() * 256);
      const got = readSnap(bad, 77, new Map());
      if (!got) { refused++; continue; }
      expect(got.frame.flat().length).toBeLessThan(80001);
      const back = unpackFrame(got.frame, info);
      expect(back.players.length).toBeLessThanOrEqual(world.players.length);
      expect(back.items.length).toBeLessThanOrEqual(world.items.length);
    }
    expect(refused).toBeGreaterThan(500);
  });
});

describe('keys', () => {
  const NAMES = Object.entries(idleInput()).filter(([, v]) => typeof v === 'boolean').map(([k]) => k as keyof Input);

  it('come out as they went in, each button by itself', () => {
    const inputs = NAMES.map((name, i) => packInput(50 + i, { ...idleInput(i / 3 - 2), mx: 0.6, mz: -0.8, pitch: -0.25, [name]: true }));
    const back = readKeys(writeKeys({ match: 9, got: 3, heard: 2, inputs }))!;
    expect(back).toEqual({ match: 9, got: 3, heard: 2, inputs });
    back.inputs.forEach((keys, i) => {
      const input = unpackInput(keys);
      expect(NAMES.filter((name) => input[name])).toEqual([NAMES[i]]);
      expect([input.mx, input.mz, input.pitch]).toEqual([0.6, -0.8, -0.25]);
      expect(input.yaw).toBeCloseTo(i / 3 - 2, 3);
    });
  });

  it('are refused when cut off anywhere, or with anything after them', () => {
    const whole = writeKeys({ match: 9, got: 300, heard: 2, inputs: [packInput(5, { ...idleInput(1), mx: 1 }), packInput(6, idleInput(2))] });
    for (let n = 0; n < whole.length; n++) expect(readKeys(whole.slice(0, n)), `${n} bytes`).toBeUndefined();
    expect(readKeys(Uint8Array.from([...whole, 0]))).toBeUndefined();
  });

  it('that are damaged never move anyone further than a step', () => {
    const good = writeKeys({ match: 9, got: 3, heard: 2, inputs: Array.from({ length: 10 }, (_, i) => packInput(i + 1, { ...idleInput(i), mx: 1, sprint: true })) });
    const rng = makeRng(6);
    let read = 0;
    for (let i = 0; i < 4000; i++) {
      const bad = good.slice();
      for (let k = 0; k < 2; k++) bad[Math.floor(rng() * bad.length)] = Math.floor(rng() * 256);
      for (const keys of readKeys(bad)?.inputs ?? []) {
        read++;
        const input = unpackInput(keys);
        expect(Math.hypot(input.mx, input.mz)).toBeLessThan(1.001);
        expect(Math.abs(input.pitch)).toBeLessThanOrEqual(1.5);
        expect(Number.isFinite(input.yaw)).toBe(true);
      }
    }
    expect(read).toBeGreaterThan(1000);
  });
});
