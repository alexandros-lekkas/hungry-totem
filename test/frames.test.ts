/** The three frames under the plates of the post office: what is wanted while the lamp burns, what is found for good, and what was wrong falls out again. */
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { Game, TICK, idleInput, type World } from '../src/sim/game';
import { LOCKS, withLock, withMasks } from '../src/sim/island';
import { physicsReady } from '../src/sim/physics';
import { fromHouse } from '../src/sim/vaulthouse';
import { type Vault } from '../src/sim/vaults';
import { people } from './play';

beforeAll(() => physicsReady);
afterAll(() => vi.unstubAllGlobals());

const GREEN = '#74e68c', RED = '#d8352a';
async function begin() {
  const { Slides } = await import('../src/render/slides');
  const pen: any = new Proxy({}, { get: (_, k) => (k === 'canvas' ? { width: 1, height: 1 } : () => pen), set: () => true });
  vi.stubGlobal('document', { createElement: () => ({ width: 1, height: 1, getContext: () => pen }) });
  const s = new Slides(), v = { answer: [4, 1, 3], got: 0, push: [0, -9], lit: 0, dead: 0, open: false, broken: false, helps: false, drums: [], off: [] } as unknown as Vault;
  let now = 10;
  const go = (seconds: number) => { for (const end = now + seconds; now < end; now += 1 / 60) s.update(v, { time: now } as World, 1 / 60, now, -1); };
  const { photos } = (s as unknown as { frames: { photos: { seen: boolean; shown: string }[] } }).frames;
  /** How many draws they cost, and nothing from afar. */
  const draws = (far = false) => { const f = (s as unknown as { frames: { root: { visible: boolean; children: { visible: boolean }[] }; update: (v: Vault, now: number, light: number, far: boolean) => void } }).frames; if (far) f.update(v, now, 1, true); return f.root.visible ? f.root.children.filter((m) => m.visible).length : 0; };
  return { v, go, now: () => now, see: () => photos.map((p) => (p.seen ? p.shown : '-')), draws };
}

it('shows what is wanted only while the lamp burns, and says nothing about it', async () => {
  const { v, go, now, see } = await begin();
  go(1);
  expect(see()).toEqual(['-', '-', '-']);
  v.lit = now() + 5;
  go(2);
  // From left to right as on the slide in the back room, without an edge, and so without a sign.
  expect(see()).toEqual(['1', '3', '4']);
  go(5);
  expect(see()).toEqual(['-', '-', '-']);
});

it('keeps what is found where it was wanted, also in the dark, and lets a wrong one fall out', async () => {
  const { v, go, now, see } = await begin();
  v.lit = now() + 20;
  go(1);
  // As the rules do it: what is found stands in front.
  Object.assign(v, { answer: [3, 1, 4], got: 1, push: [3, now()] });
  go(1);
  expect(see()).toEqual(['1', `3${GREEN}`, '4']);
  Object.assign(v, { push: [5, now()], dead: now() + 4.8 });
  go(0.6);
  expect(see()).toEqual([`5${RED}`, `3${GREEN}`, '4']);
  go(1.2);
  // Gone, however long the plates stay sunk.
  expect(see()).toEqual(['1', `3${GREEN}`, '4']);
  v.lit = 0;
  go(2);
  expect(see()).toEqual(['-', `3${GREEN}`, '-']);
  Object.assign(v, { got: 3, open: true, since: now() });
  go(1);
  expect(see()).toEqual([`1${GREEN}`, `3${GREEN}`, `4${GREEN}`]);
});

it('costs one draw, two with some found, one more while a photo moves, and none in the dark or from afar', async () => {
  const { v, go, now, draws } = await begin();
  go(1);
  expect(draws()).toBe(0);
  v.lit = now() + 20;
  go(1);
  expect(draws()).toBe(1);
  Object.assign(v, { answer: [3, 1, 4], got: 1, push: [3, now()] });
  go(0.2);
  expect(draws()).toBe(2);
  go(1);
  expect(draws()).toBe(2);
  Object.assign(v, { push: [5, now()], dead: now() + 4.8 });
  go(0.6);
  expect(draws()).toBe(3);
  Object.assign(v, { got: 3, open: true, push: [4, now() - 9] });
  go(1);
  expect(draws()).toBe(1);
  expect(draws(true)).toBe(0);
});

it('asks for other photos from island to island', () => {
  const asked = Array.from({ length: 24 }, (_, map) => {
    const game = new Game(people(3), 5, withLock(map, 'slides'));
    const { answer } = game.world.vaults![0];
    game.physics.free();
    expect(new Set(answer).size).toBe(3);
    return [...answer].sort().join('');
  });
  // There are 20 ways to choose three of six.
  expect(new Set(asked).size).toBeGreaterThan(10);
  for (const place of '012345') expect(asked.filter((a) => a.includes(place)).length).toBeGreaterThan(3);
});

it('hangs in the house with the photos only: behind the masks everything is as it was', async () => {
  for (const [map, long, frames] of [[withMasks(7), 5, false], [withLock(7, 'slides'), 8, true]] as const) {
    const game = new Game(people(3).map((s) => ({ ...s, bot: false })), 5, map), { world } = game, [p] = world.players.filter((q) => q.role !== 'killer');
    Object.assign(world, { phase: 'play', killerWait: 9999, time: 25 });
    Object.assign(p, fromHouse(LOCKS[0], 1, 1), { y: LOCKS[0].y });
    let most = 0;
    for (let t = 0; t < 0.5; t += TICK) {
      for (const q of world.players) game.drive(q, { ...idleInput(q.aim), here: true });
      game.step();
      most = Math.max(most, world.vaults![0].lit! - world.time);
    }
    expect(most).toBeCloseTo(long, 1);
    const { Slides } = await import('../src/render/slides');
    expect(!!(new Slides() as unknown as { frames?: object }).frames).toBe(frames);
    game.physics.free();
  }
});
