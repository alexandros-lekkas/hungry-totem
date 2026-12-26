/** The last lines of a match know who sailed, the traitor too: what the banner and the cards say, they say. */
import { beforeAll, describe, expect, it } from 'vitest';
import type { KillerLook } from '../src/sim/game';
import { physicsReady } from '../src/sim/physics';
import { run, started } from './play';

beforeAll(() => physicsReady);

// The killer, the traitor and three survivors.
const [K, T, A, B, C] = [0, 1, 2, 3, 4];
type Option = [kind: string, ok: unknown, line: string];

function match(sailed: number[], look: KillerLook = 'clown') {
  const game = started(5), { world } = game;
  world.killerLook = look;
  world.players.forEach((p, i) => Object.assign(p, { role: i === K ? 'killer' : i === T ? 'traitor' : 'survivor', status: sailed.includes(i) ? 'escaped' : i === K ? 'up' : 'ghost' }));
  const story = (game as any).story;
  // Every line it could choose here, not only the one that luck picks.
  story.vary = (lines: string[]) => lines.join(' | ');
  /** What may be said about somebody. */
  const about = (i: number): Record<string, string> => Object.fromEntries((story.fate(world.players[i]) as Option[]).filter(([, ok]) => ok).map(([kind, , line]) => [kind, line]));
  return { game, world, story, about };
}

describe('the killer', () => {
  const says = (sailed: number[], look: KillerLook) => match(sailed, look).about(K).killer;
  it('has a full house only when nobody sailed', () => {
    expect(says([], 'clown')).toMatch(/Nobody left early/);
    expect(says([], 'fisherman')).toMatch(/Every net full/);
  });
  it('misses the traitor who sailed alone', () => {
    expect(says([T], 'clown')).toBe('Three stayed for the whole show. | Three in the front row. Hands sorted.');
    expect(says([T], 'fisherman')).toMatch(/^Kept three of four\. It asked about the other\./);
    expect(says([T], 'hermit')).toMatch(/^Three missed the boat\./);
  });
  it('counts both when one survivor sailed too, and one alone as before', () => {
    expect(says([T, A], 'fisherman')).toMatch(/^Kept two of four\. It asked about the others\./);
    expect(says([A], 'fisherman')).toMatch(/^Kept two of three\. It asked about the other\./);
  });
  it('is left alone when all survivors sailed, with or without the traitor', () => {
    for (const sailed of [[A, B, C], [T, A, B, C]]) expect(says(sailed, 'clown')).toMatch(/They walked out/);
  });
});

describe('the totem', () => {
  const says = (sailed: number[], look: KillerLook = 'clown', fed = 1) => {
    const { story } = match(sailed, look);
    story.tales[A].fed = fed;
    return story.lastWord() as string;
  };
  it('has everybody there only when nobody sailed', () => {
    expect(says([], 'fisherman')).toMatch(/Everyone's here/);
    expect(says([], 'clown')).toMatch(/Nobody left early/);
    expect(says([], 'hermit')).toMatch(/All of you/);
  });
  it('knows that the traitor is gone', () => {
    for (const look of ['fisherman', 'clown', 'hermit', 'junkman'] as const) {
      expect(says([T], look)).toMatch(/^Three stayed\..*One got away\..*Only one checked out\./);
      expect(says([T], look, 0)).toMatch(/^Nobody fed me/);
    }
  });
  it('counts both', () => {
    expect(says([T, A])).toMatch(/^Two stayed\..*Some left\..*A few got out\./);
    expect(says([A])).toMatch(/^Two stayed\..*One got away\./);
  });
});

describe('everybody else', () => {
  it('got away alone only with nobody beside them', () => {
    expect(match([A]).about(A)).toHaveProperty('alone');
    expect(match([T, A]).about(A)).not.toHaveProperty('alone');
    expect(match([A, B]).about(A)).not.toHaveProperty('alone');
  });
  it('watched the traitor sail', () => {
    expect(match([T]).about(A)).toHaveProperty('watched');
    expect(match([]).about(A)).not.toHaveProperty('watched');
    const { story, about } = match([T]);
    story.tales[A].fitted.push('battery');
    expect(about(A)).toHaveProperty('used');
  });
  it('and the traitor alone in the boat had a boat, and nobody beside them', () => {
    const { story, about } = match([T]);
    story.tales[T].stole.push('battery');
    expect(Object.keys(about(T))).toEqual(expect.arrayContaining(['t1', 't8']));
    expect(about(T)).not.toHaveProperty('t3');
    expect(about(T)).not.toHaveProperty('t7');
    expect(match([]).about(T)).toHaveProperty('t7');
  });
});

it('says none of it before the match is over', () => {
  const { game, world } = match([]);
  // Only the traitor is off, in the rowing boat, and the others play on.
  for (const i of [A, B, C]) world.players[i].status = 'up';
  world.players[T].status = 'escaped';
  run(game, 2);
  expect(world.phase).toBe('play');
  expect(game.events.filter((e) => e.type === 'end')).toEqual([]);
});
