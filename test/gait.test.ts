import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeRng } from '../src/sim/exact';
import { Gait, choose } from '../src/audio/gait';

const db = (x: number) => 20 * Math.log10(x);
const mean = (list: number[]) => db(Math.sqrt(list.reduce((n, x) => n + x * x, 0) / list.length));
/** Somebody walks for so many seconds, four and a half steps a second. */
function walk(seconds: number, run: number, mine = true, ground = 'grass', gait = new Gait(), from = 0) {
  const steps = [];
  for (let t = from; t < from + seconds; t += 0.22) steps.push({ t, ...gait.step(t, ground, run, mine, false) });
  return steps;
}

describe('feet', () => {
  // The same dice every time.
  beforeEach(() => { vi.spyOn(Math, 'random').mockImplementation(makeRng(5)); });
  afterEach(() => { vi.restoreAllMocks(); });

  it('lets one foot carry and the other nearly vanish', () => {
    const steps = walk(120, 0.25).filter((s) => s.t > 10);
    const [strong, light] = [true, false].map((x) => mean(steps.filter((s) => s.strong === x).map((s) => s.gain)));
    expect(strong - light).toBeGreaterThan(5);
    expect(new Set(steps.map((s) => s.gain.toFixed(3))).size).toBeGreaterThan(steps.length * 0.3);
  });

  it('sinks while nothing changes and comes back at a start, a new ground, a run and a landing', () => {
    const level = (list: { gain: number }[]) => mean(list.map((s) => s.gain));
    const gait = new Gait();
    const first = level(walk(2.5, 0.25, true, 'grass', gait));
    const long = level(walk(40, 0.25, true, 'grass', gait, 2.7).slice(-60));
    expect(first - long).toBeGreaterThan(4);
    expect(level(walk(2.5, 0.25, true, 'planks', gait, 43)) - long).toBeGreaterThan(3);
    walk(12, 0.25, true, 'planks', gait, 45.6);
    gait.wake(57.7);
    expect(level(walk(2.5, 0.25, true, 'planks', gait, 57.8)) - long).toBeGreaterThan(3);
    walk(12, 0.25, true, 'planks', gait, 60.4);
    expect(level(walk(2.5, 0.25, true, 'planks', gait, 75)) - long).toBeGreaterThan(3);
  });

  it('is louder and brighter at a run than at a walk', () => {
    const [slow, fast] = [walk(60, 0.25), walk(60, 1)];
    expect(mean(fast.map((s) => s.gain)) - mean(slow.map((s) => s.gain))).toBeGreaterThan(4);
    expect(Math.min(...fast.map((s) => s.dull))).toBeGreaterThan(1500);
  });

  it('rings a lantern now and then, never in time with the feet', () => {
    const gait = new Gait();
    const at: number[] = [];
    for (let t = 0; t < 300; t += 0.22) if (gait.loose('lantern', t, true)) at.push(t);
    const gaps = at.slice(1).map((t, i) => t - at[i]);
    expect(at[0]).toBeGreaterThan(4);
    expect(Math.min(...gaps)).toBeGreaterThan(4.5);
    expect(Math.max(...gaps) - Math.min(...gaps)).toBeGreaterThan(2);
  });

  it('hears less of each hop when somebody hops along', () => {
    const gait = new Gait();
    const hops = [0, 1, 2, 3, 4, 5, 20].map((t) => gait.hop(t));
    expect(hops[0]).toBe(1);
    expect(hops[5]).toBeLessThan(0.5);
    expect(hops[6]).toBe(1);
  });

  it('lets only the nearest two friends be heard, or three by the killer, without flicker', () => {
    for (const [hunts, most] of [[false, 2], [true, 3]] as const) {
      const friends = [6, 5, 7, 5.5, 30].map((away) => Object.assign(new Gait(), { away }));
      let turns = 0;
      for (let t = 0; t < 20; t += 0.1) {
        const was = friends.map((g) => g.heard);
        friends.forEach((g, i) => { g.last = t; g.away = [6, 5, 7, 5.5, 30][i] + 0.6 * Math.sin(t * 3 + i * 2); });
        choose(friends, t, hunts);
        expect(friends.filter((g) => g.heard).length).toBe(most);
        if (t > 0.2) turns += friends.filter((g, i) => g.heard !== was[i]).length;
      }
      expect(turns).toBeLessThan(6);
      expect(friends[4].heard).toBe(false);
    }
  });
});
