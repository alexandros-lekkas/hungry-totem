/** The dead have the gestures too: only the dead see them in the match, and everybody in the pictures at the end. */
import { beforeAll, expect, it } from 'vitest';
import { Track, moments } from '../src/reel/moments';
import type { Tape } from '../src/reel/tape';
import { candidates } from '../src/show/awards';
import { Emote } from '../src/sim/emotes';
import { TICK, idleInput, type Input, type World } from '../src/sim/game';
import { Manners } from '../src/sim/manners';
import { dist } from '../src/sim/island';
import { physicsReady } from '../src/sim/physics';
import { meadow, moveTo, run, started, tap } from './play';

beforeAll(() => physicsReady);

/** Ann is dead, he stands `far` metres from her, everybody else is far off. */
function haunt(far: number) {
  const game = started(4);
  const at = meadow();
  const [killer, ann, ...rest] = game.world.players;
  moveTo(ann, at.x, at.z);
  moveTo(killer, at.x, at.z + far);
  rest.forEach((p, i) => moveTo(p, at.x + 60 + i * 3, at.z));
  killer.stun = 1e5;
  Object.assign(ann, { status: 'ghost', hp: 0, trick: 0 });
  return { game, killer, ann, at };
}

it('a ghost dances on while it floats, and a shout ends it', () => {
  const { game, ann } = haunt(3);
  tap(game, ann.id, { emote: Emote.dance });
  const from = { x: ann.x, z: ann.z };
  run(game, 1, (id) => (id === ann.id ? { mx: 0.3 } : {}));
  expect(ann.emote).toBe(Emote.dance);
  expect(dist(ann, from)).toBeGreaterThan(1);
  moveTo(ann, from.x, from.z);
  tap(game, ann.id, { feed: true });
  expect([ann.emote, ann.trick > 0]).toEqual([0, true]);
});

it('whoever comes back does not get up dancing', () => {
  const { game, ann } = haunt(30);
  tap(game, ann.id, { emote: Emote.dance });
  expect(ann.emote).toBe(Emote.dance);
  (game as unknown as { raiseTheDead(): void }).raiseTheDead();
  expect([ann.status, ann.emote]).toEqual(['up', 0]);
});

it('a computer friend does not wave back at somebody nobody can see', () => {
  const answers = (status: 'up' | 'ghost') => {
    const { game, ann, at } = haunt(90);
    const bot = game.world.players[2];
    moveTo(bot, at.x, at.z + 6);
    Object.assign(ann, { status, hp: status === 'up' ? 3 : 0, aim: 0, yaw: 0 });
    const manners = new Manners(3);
    let waved = false;
    run(game, 4, (id) => {
      if (id === ann.id) return { yaw: 0, emote: game.world.time % 4 < 0.1 || !ann.emote ? Emote.wave : 0 };
      if (id !== bot.id) return {};
      waved ||= bot.emote === Emote.wave;
      return manners.add(game.world, bot, idleInput(bot.aim));
    });
    return waved;
  };
  expect(answers('up')).toBe(true);
  expect(answers('ghost')).toBe(false);
});

/** Alive for 8 s, then dead: `keys` says what the ghost presses, `t` ticks after it died. The award for gestures, and when she died. */
async function awarded(far: number, seconds: number, keys: (t: number) => Partial<Input>) {
  const { game, killer, ann } = haunt(far);
  const { world } = game;
  const shots: { time: number; world: World; events: [] }[] = [];
  const play = (secs: number, press: (t: number) => Partial<Input> = () => ({})) => {
    for (let t = 0; t < secs / TICK; t++) {
      for (const p of world.players) game.drive(p, { ...idleInput(p.aim), ...(p === ann ? press(t) : {}) });
      game.step();
      if (t % 3 === 0) shots.push({ time: world.time, world: structuredClone({ ...world, props: [] }), events: [] });
    }
  };
  Object.assign(ann, { status: 'up', hp: 3, safe: 99 });
  play(8);
  const died = world.time;
  Object.assign(ann, { status: 'ghost', hp: 0, trick: 0 });
  play(seconds, keys);
  world.phase = 'over';
  play(0.5);
  const t = await Track.from({ read: () => shots } as unknown as Tape);
  return { ann, killer, died, award: (await candidates(t, moments(t))).find((c) => c.title === 'dancer' && c.who === ann.id) };
}

it('at the end everybody sees who danced before him, dead', async () => {
  const { ann, killer, died, award } = await awarded(4, 6, (t) => (t < 3 ? { emote: Emote.dance } : {}));
  expect(award).toMatchObject({ who: ann.id, what: 'dance', film: { who: [ann.id, killer.id] } });
  expect(award!.film.at).toBeGreaterThan(died);
});

it('whoever waved often, dead and far from him, is shown waving, not in a moment before', async () => {
  const { died, award } = await awarded(60, 16, (t) => (t % Math.round(4 / TICK) < 3 ? { emote: Emote.wave } : {}));
  expect(award!.what).toBeUndefined();
  // The last of four waves begins 12 s after.
  expect(award!.film.at - died).toBeGreaterThan(11);
});
