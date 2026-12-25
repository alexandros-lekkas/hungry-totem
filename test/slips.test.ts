/** A borrowed face does not stay a friend's: it begins to grin. */
import { expect, it } from 'vitest';
import { FACE_SLIPS, FACE_TIME, slipped } from '../src/sim/gimmick';
import { Feeling, GRIN, REST } from '../src/render/faces';
import { started } from './play';
import { physicsReady } from '../src/sim/physics';

it('is perfect at first, slips a little more every moment, and is unmistakable before he has to give it up', () => {
  expect(slipped(0)).toBe(0);
  expect(slipped(FACE_SLIPS)).toBe(0);
  for (let t = FACE_SLIPS; t < FACE_TIME; t += 0.25) expect(slipped(t + 0.25)).toBeGreaterThanOrEqual(slipped(t));
  expect(slipped(FACE_TIME - 2)).toBe(1);
});

it('shows in the face whatever he does, and never in a friend', async () => {
  await physicsReady;
  const g = started(3);
  const p = g.world.players[1];
  const calm = { scared: 0, act: undefined } as never;
  const [friend, false1] = [new Feeling(false), new Feeling(false)];
  false1.slip = 1;
  for (let i = 0; i < 120; i++) { friend.update(p, calm, 1 / 60, i / 60); false1.update({ ...p, emote: i > 60 ? 1 : 0 }, calm, 1 / 60, i / 60); }
  expect(friend.now).toEqual(REST);
  expect(false1.now.mouth).toBeCloseTo(GRIN.mouth, 1);
  expect(false1.now.teeth).toBeCloseTo(1, 1);
  g.physics.free();
});
