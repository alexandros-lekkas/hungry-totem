import { describe, expect, it } from 'vitest';
import { Leveller, Mouth, Pause, aside, loudness } from '../src/voice';

/** A microphone that hears syllables, four a second, this loud on average, with `noise` always there. */
const mic = (rms: number, noise = 0) => {
  let t = 0;
  return { at: (now: number) => { t = now; }, getFloatTimeDomainData(w: Float32Array) { const v = Math.hypot(noise, rms * 1.41 * Math.abs(Math.sin((t / 250) * Math.PI))); for (let i = 0; i < w.length; i++) w[i] = i % 2 ? v : -v; } };
};
const speak = (rms: number, noise = 0, seconds = 8) => {
  const mouth = new Mouth();
  const m = mic(rms, noise);
  let talked = 0;
  for (let now = 1000; now < 1000 + seconds * 1000; now += 16) { m.at(now); mouth.listen(m as unknown as AnalyserNode, now); if (now > seconds * 500 && mouth.talking) talked++; }
  return { mouth, gain: mouth.leveller.gain, share: talked / ((1000 + seconds * 500) / 16) };
};

describe('how loud friends are', () => {
  it('brings a quiet microphone up and a loud one down, within limits', () => {
    const dB = (mic: number) => mic + 20 * Math.log10(speak(10 ** (mic / 20)).gain);
    expect(Math.abs(dB(-20) - dB(-34))).toBeLessThan(4); // Fourteen before.
    expect(speak(10 ** (-50 / 20), 0).gain).toBeLessThanOrEqual(4);
    expect(speak(0.9).gain).toBeGreaterThanOrEqual(0.5);
  });

  it('does not shout the first word, and forgets nothing in a silence', () => {
    const l = new Leveller();
    l.hear(0.001, 0.016);
    expect(l.gain).toBeLessThan(1.05);
    const { mouth, gain } = speak(0.02);
    for (let now = 9000; now < 60000; now += 16) mouth.listen(undefined, now);
    expect(mouth.leveller.gain).toBe(gain);
  });

  it('knows a fan from a friend', () => {
    expect(speak(0, 0.02, 20).mouth.talking).toBe(false);
    expect(speak(0.06, 0.006).share).toBeGreaterThan(0.9);
  });

  it('keeps the game back between two sentences and not for good', () => {
    const p = new Pause();
    const near = aside(loudness(3), true);
    expect(p.next(near, 0)).toBe(near);
    expect(p.next(aside(0, true), 600)).toBe(near);
    expect(p.next(near, 700)).toBe(near);
    expect(p.next(aside(0, true), 1500)).toBe(near);
    expect(p.next(aside(0, true), 1700)).toBe(aside(0, true));
  });
});
