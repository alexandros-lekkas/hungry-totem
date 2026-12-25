/** What friends tell each other afterwards has a card: the crate in his face, the ghost who would not stop, right above him, the long way down. */
import { beforeAll, describe, expect, it } from 'vitest';
import { Track, moments } from '../src/reel/moments';
import type { Tape } from '../src/reel/tape';
import { candidates } from '../src/show/awards';
import { factOf } from '../src/show/titles';
import { TICK, idleInput, type Input, type World } from '../src/sim/game';
import { landHeight } from '../src/sim/island';
import { physicsReady } from '../src/sim/physics';
import { meadow, moveTo, started } from './play';

beforeAll(() => physicsReady);

const [K, A, B, C] = [0, 1, 2, 3];

/** A match that is filmed. Everybody stands about, far from each other. */
function filmed() {
  const game = started(4);
  const { world } = game;
  const at = meadow();
  world.players.forEach((p, i) => moveTo(p, at.x + (i ? 60 + i * 9 : 0), at.z));
  const shots: { time: number; world: World; events: [] }[] = [];
  const run = (seconds: number, press: (id: number) => Partial<Input> = () => ({}), each?: () => void) => {
    for (let t = 0; t < seconds / TICK; t++) {
      for (const p of world.players) game.drive(p, { ...idleInput(p.aim), ...press(p.id) });
      game.step();
      each?.();
      if (t % 3 === 0) shots.push({ time: world.time, world: structuredClone(world), events: [] });
    }
  };
  const cards = async () => {
    run(3);
    world.phase = 'over';
    run(0.5);
    const track = await Track.from({ read: () => shots } as unknown as Tape);
    const all = moments(track);
    const found = await candidates(track, all);
    const says = found.filter((c) => ['courier', 'haunt', 'above', 'plunge'].includes(c.title)).map((c) => `${c.who} ${factOf(c, () => '')}`);
    return { track, all, found, says };
  };
  return { game, world, at, run, cards };
}

describe('a thrown crate', () => {
  /** Ann throws it at him from four metres, or past him. */
  async function thrown(kind: 'crate' | 'keg', beside = 0) {
    const f = filmed();
    const { game, world, at } = f;
    const { players, props } = world;
    moveTo(players[K], at.x + beside, at.z);
    moveTo(players[A], at.x, at.z - 4);
    players[A].aim = players[A].yaw = 0;
    const n = props.findIndex((o) => o.kind === kind);
    const o = { x: at.x, y: landHeight(at.x, at.z - 2.9) + 0.5, z: at.z - 2.9 };
    const bodies = game.physics.where();
    bodies[n] = [1, o.x, o.y, o.z, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0];
    game.physics.put(props.map((p, i) => (i === n ? { ...p, ...o } : { ...p })), world.items, bodies);
    Object.assign(props[n], o);
    f.run(3, (id) => (id === A ? { grab: true } : {}));
    expect(players[A].grip).toBe(n);
    let t = 0;
    f.run(2, (id) => (id === A ? { act: t < 3, grab: t < 1, pitch: 0.1 } : {}), () => t++);
    return f.cards();
  }
  it('is told with the name of the thing, and the film knows who threw it', async () => {
    const { says, all } = await thrown('crate');
    expect(says).toEqual([`${A} Hit the killer with a crate`]);
    expect(all.find((m) => m.kind === 'floored')?.who).toEqual([K, A]);
    expect((await thrown('keg')).says).toEqual([`${A} Hit the killer with a barrel`]);
  });
  it('that goes past him is not', async () => expect((await thrown('crate', 1.9)).says).toEqual([]));
});

describe('a ghost', () => {
  async function haunting(friend: boolean) {
    const f = filmed();
    const { world, at } = f;
    f.run(3);
    Object.assign(world.players[A], { status: 'ghost', hp: 0 });
    moveTo(world.players[A], at.x + 2, at.z);
    if (friend) moveTo(world.players[B], at.x, at.z + 9);
    // The film has to see it dead before it does anything.
    f.run(1);
    f.run(32, (id) => (id === A && world.players[A].status === 'ghost' ? { act: true } : {}));
    return { ...(await f.cards()), status: world.players[A].status };
  }
  it('has each scare counted, the one that brought it back too', async () => {
    const { says, status } = await haunting(true);
    expect(status).toBe('up');
    expect(says).toEqual([`${A} Dead. Still annoyed the killer 3 times`]);
  });
  it('that helped nobody has no card', async () => expect((await haunting(false)).says).toEqual([]));
});

describe('right above him', () => {
  async function standing(up: number, beside: number, seconds: number) {
    const f = filmed();
    const { world, at } = f;
    f.run(3);
    const [he, a] = [world.players[K], world.players[A]];
    // Held up by hand, as no floor lies over the meadow.
    f.run(seconds, undefined, () => Object.assign(a, { x: he.x + beside, z: he.z, y: he.y + up, vy: 0 }));
    moveTo(a, at.x + 60, at.z);
    return (await f.cards()).says;
  }
  it('counts from four seconds on', async () => {
    expect(await standing(3, 1, 9)).toEqual([`${A} 9 seconds right above the killer`]);
    expect(await standing(3, 1, 2)).toEqual([]);
  });
  it('is not beside him, nor on a step', async () => {
    expect(await standing(3, 5, 9)).toEqual([]);
    expect(await standing(1, 1, 9)).toEqual([]);
  });
});

describe('a long fall', () => {
  async function from(height: number, later = 0) {
    const f = filmed();
    f.run(3 + later);
    const p = f.world.players[C];
    Object.assign(p, { y: p.y + height, grounded: false });
    f.run(5);
    return (await f.cards()).says;
  }
  it('is told in metres, a small one is not', async () => {
    // Whenever the film looks, just before the landing or just after.
    for (const later of [0, 0.02, 0.05, 0.08]) {
      const says = await from(12, later);
      expect(says).toHaveLength(1);
      expect(says[0]).toMatch(new RegExp(`^${C} 1[123] metres, all at once$`));
    }
    expect(await from(2)).toEqual([]);
  });
});
