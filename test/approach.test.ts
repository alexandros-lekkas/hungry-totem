import { expect, it, vi } from 'vitest';
import { Mixer } from '../src/audio/mixer';
import { Score } from '../src/audio/score';
import { SUNK, UNSEEN, asSeen } from '../src/sim/gimmick';
import { started } from './play';

it('keeps the middle of a distant warning behind you, still duller and quieter than ahead', () => {
  const mix: Mixer = Object.assign(Object.create(Mixer.prototype), { hand: { now: 1 }, ear: { x: 0, y: 0, z: 0, yaw: 0 }, indoors: 0 });
  const hear = (z: number, wall = 0) => mix['place']({
    name: 'song-hermit', at: { x: 0, z }, near: 14, far: 75, dull: 15000, wall, wallAt: 1,
  } as Parameters<Mixer['place']>[0]);
  for (const [d, wall] of [[24, 0], [44, 0], [12, 1]]) {
    const front = hear(d, wall), back = hear(-d, wall);
    expect(back.tune).toBeGreaterThan(450);
    expect(back.tune).toBeLessThan(front.tune);
    expect(back.gain).toBeLessThan(front.gain);
  }
  expect(hear(-5).tune).toBeLessThanOrEqual(1500);
});

it.each([SUNK, UNSEEN])('ends a song and releases the chase pan when he disappears (%i)', (guise) => {
  const { world, killer } = started(3, 3);
  const me = world.players.find((p) => p !== killer)!;
  Object.assign(world, { phase: 'play', killerWait: 0, killerLook: guise === SUNK ? 'fisherman' : 'hermit' });
  Object.assign(me, { status: 'up', aim: 0 });
  Object.assign(killer!, { x: me.x - 30, z: me.z, status: 'up', limp: 0, windup: 0, guise: -1 });
  const stop = vi.fn(), lean = vi.fn();
  const mix = { play: () => ({ stop }), duck: vi.fn() };
  const score: Score = Object.assign(Object.create(Score.prototype), {
    mix, band: { lean, update: vi.fn() }, heart: { run: vi.fn() }, songIn: 0, take: 0, danger: 0, omen: 0, hot: 0,
  });
  const tick = () => score.update(0.05, asSeen(world, me.id).ears, me);
  tick();
  expect(stop).not.toHaveBeenCalled();
  killer!.guise = guise;
  tick();
  expect(stop).toHaveBeenCalledOnce();
  killer!.guise = -1;
  score.hot = 1;
  tick();
  expect(lean).toHaveBeenLastCalledWith(1);
  killer!.guise = guise;
  tick();
  expect(lean).toHaveBeenLastCalledWith(0);
});
