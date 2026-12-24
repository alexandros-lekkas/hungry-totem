/** What the cards at the end say, and about whom. */
import { beforeAll, expect, it } from 'vitest';
import { Track, moments } from '../src/reel/moments';
import type { Tape } from '../src/reel/tape';
import { candidates, pickAwards, type Candidate } from '../src/show/awards';
import { TICK, type GameEvent, type World } from '../src/sim/game';
import { physicsReady } from '../src/sim/physics';
import { meadow, moveTo, started } from './play';

beforeAll(() => physicsReady);

const could = (title: string, who: number, score: number, n: number): Candidate => ({ title, who, to: -1, n, score, film: { kind: 'part', at: 20 + who * 10, from: 18 + who * 10, to: 22 + who * 10, who: [who] } });
const people = Array.from({ length: 5 }, (_, i) => ({ name: `P${i}`, bot: false }));
const blank = () => ({ titles: [], people: [] });

it('gives a card to whoever did it most, and rather tells what not everybody did', () => {
  const ran = [0, 1, 2, 3].map((who) => could('cardio', who, 6 + who, 800 + who * 300));
  const own = [could('snare', 0, 3, 1), could('swim', 1, 3, 20), could('medic', 2, 3, 1)];
  const cards = pickAwards([...ran, ...own], people, blank(), 3, [], undefined, 4);
  expect(cards.map((c) => c.title).sort()).toEqual(['medic', 'snare', 'swim']);
  // And not to somebody whom another outdid.
  const two = pickAwards([could('gravity', 0, 5, 4), could('gravity', 1, 8, 7)], people, blank(), 1, [], undefined, 4);
  expect(two.map((c) => c.who)).toEqual([1]);
});

it('does not leave anybody out because others did more', () => {
  const list = [could('gravity', 0, 5, 4), could('gravity', 1, 8, 7), could('medic', 1, 9, 3)];
  expect(new Set(pickAwards(list, people, blank(), 2, [], undefined, 4).map((c) => c.who))).toEqual(new Set([0, 1]));
});

it('does not count a hook that caught somebody as a miss', async () => {
  const airy = async (hooks: number) => {
    const { world } = started(5);
    const at = meadow();
    world.players.forEach((p, i) => moveTo(p, at.x + i * 2, at.z));
    const killer = world.players.find((p) => p.role === 'killer')!;
    const prey = world.players.find((p) => p !== killer)!;
    const shots: { time: number; world: World; events: GameEvent[] }[] = [];
    for (let i = 0; i < 400; i++) {
      world.time += TICK * 3;
      const events: GameEvent[] = [];
      if (i > 60 && i % 60 === 0 && i <= 360) {
        killer.swings++;
        if (i / 60 - 1 <= hooks) events.push({ type: 'hook', x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: 0, hit: prey.id });
      }
      if (i > 380) world.phase = 'over';
      shots.push({ time: world.time, world: structuredClone({ ...world, props: [] }), events });
    }
    const track = await Track.from({ read: () => shots } as unknown as Tape);
    return (await candidates(track, moments(track))).find((c) => c.title === 'airy')?.n;
  };
  // Five swings in all.
  expect(await airy(0)).toBe(5);
  expect(await airy(2)).toBe(3);
  expect(await airy(5)).toBeUndefined();
});
