/** Whoever refused the totem and was sold all the same reads both at the end (docs/hill-climb/weight.md). */
import { beforeAll, expect, it } from 'vitest';
import { TICK, type Game, type Player } from '../src/sim/game';
import { physicsReady } from '../src/sim/physics';
import { DEAF, isAsked, type What } from '../src/sim/weight';
import { meadow, moveTo, run, started, tap } from './play';

beforeAll(() => physicsReady);

/** P1 is asked and answers; later P3 does `what` to them. Their line at the end. */
function line(answer: 'yes' | 'no' | 'nothing', what: What | undefined, { status = 'ghost' as Player['status'], grudge = false } = {}): string {
  const game: Game = started(5);
  const m = meadow();
  const { world } = game;
  Object.assign(world, { killerWait: 999, time: 200 });
  world.players.forEach((p, i) => moveTo(p, m.x + (i ? i * 2.5 : 70 * (m.x > 0 ? -1 : 1)), m.z));
  world.players[0].stun = 999;
  const a = world.players[1];
  a.hp = 1;
  if (grudge) game.weight.grudges.set(1, { by: 3, what: 'told' });
  for (let t = 0; t < 3 / TICK && !isAsked(a.deal); t++) run(game, TICK);
  expect(isAsked(a.deal)).toBe(true);
  run(game, DEAF);
  if (answer !== 'nothing') tap(game, 1, answer === 'yes' ? { feed: true } : { tapUse: true });
  run(game, 0.2);
  if (what) game.weight.acts.push({ what, by: 3, to: 1, at: world.time });
  a.status = status;
  return (game as unknown as { story: { fate(p: Player): [string, unknown, string][] } }).story.fate(a).find(([, ok]) => ok)![2];
}

it('no, and sold: both in one line', () => {
  expect(line('no', 'told')).toBe('Said no to the totem. P3 said yes.');
  expect(line('no', 'told', { status: 'escaped' })).toBe('Said no to the totem. P3 said yes. Got home.');
  expect(line('no', 'left', { status: 'up' })).toBe('Wouldn\'t sell P3. P3 didn\'t wait.');
});

it('forgiven, and sold again', () => {
  expect(line('no', 'told', { grudge: true })).toBe('Forgave P3. P3 sold them.');
  expect(line('no', 'left', { grudge: true, status: 'up' })).toBe('Wouldn\'t sell P3. P3 didn\'t wait.');
});

it('silence is no answer, and nobody is noble without being sold', () => {
  expect(line('nothing', 'told')).toBe('P3 told him where to look.');
  expect(line('no', undefined)).not.toMatch(/Said no|Forgave|sell/);
  expect(line('yes', 'told')).not.toMatch(/Said no|Forgave/);
});
