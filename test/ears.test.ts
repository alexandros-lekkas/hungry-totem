import { expect, test } from 'vitest';
import { HEAD } from '../src/audio/ears';
import { placed } from '../src/voice';

/** How loud, in dB, and how late in thousandths of a second each ear hears a tone. */
const ear = (side: number, front: number, hz: number) => {
  let [re, im] = [0, 0];
  HEAD[0].forEach((w, i) => { const v = w + side * HEAD[1][i] + front * HEAD[2][i], a = (2 * Math.PI * hz * i) / 48000; re += v * Math.cos(a); im -= v * Math.sin(a); });
  return { db: 10 * Math.log10(re * re + im * im), late: (-Math.atan2(im, re) / (2 * Math.PI * hz)) * 1000 };
};
const mean = (side: number, front: number, tones: number[]) => tones.reduce((s, hz) => s + ear(side, front, hz).db, 0) / tones.length;
const [SPEECH, HIGH] = [[300, 500, 800, 1200, 2000, 3000], [3500, 4500, 6000, 7500]];

test('the near ear hears a voice louder and sooner', () => {
  expect(mean(1, 0, SPEECH) - mean(-1, 0, SPEECH)).toBeGreaterThan(9);
  const late = ear(-1, 0, 400).late - ear(1, 0, 400).late;
  expect(late).toBeGreaterThan(0.35);
  expect(late).toBeLessThan(0.7);
});
test('behind is duller than ahead, and both are in the middle', () => {
  expect(mean(0, 1, HIGH) - mean(0, 1, SPEECH) - (mean(0, -1, HIGH) - mean(0, -1, SPEECH))).toBeGreaterThan(2);
});
test('one loudspeaker for both ears loses nobody', () => {
  // Left and right added up are the row of all and the row of the front.
  for (const front of [1, 0, -1]) for (const hz of SPEECH) expect(ear(0, front, hz).db, `${front} ${hz}`).toBeGreaterThan(-9);
});
test('nobody grows louder or fainter by walking round you', () => {
  // From the lowest man's voice up. Close by, where side and front are less, too.
  for (const hz of [110, 160, 220, 350, 600, 1000]) for (let deg = 0; deg <= 180; deg += 15) for (const near of [0.5, 1]) {
    const side = Math.sin((deg * Math.PI) / 180) * near, front = 1 + (Math.cos((deg * Math.PI) / 180) - 1) * near;
    const both = 10 * Math.log10(10 ** (ear(side, front, hz).db / 10) + 10 ** (ear(-side, front, hz).db / 10));
    expect(both, `${hz} Hz at ${deg}`).toBeGreaterThan(-1.5);
    expect(both, `${hz} Hz at ${deg}`).toBeLessThan(4);
  }
});
test('ahead and behind come out of the sums of a voice', () => {
  const me = { x: 0, y: 0, z: 0, aim: 0, status: 'up' as const };
  const at = (z: number) => ({ x: 0, y: 0, z, status: 'up' as const });
  expect(placed(me, at(10)).ahead).toBeCloseTo(1);
  expect(placed(me, at(-10)).ahead).toBeCloseTo(-1);
  expect(placed(me, at(0)).ahead).toBe(1);
});
