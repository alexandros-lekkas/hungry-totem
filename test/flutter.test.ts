import { expect, it } from 'vitest';
import { Flutter, type Lantern, type Moth } from '../src/render/flutter';

const lamp = (more: Partial<Lantern> = {}): Lantern => ({ id: 0, at: { x: 0, y: 1, z: 0.45 }, lit: true, runs: false, shaken: false, body: { x: 0, y: 0, z: 0, tall: 1.75 }, ...more });
/** Films somebody with a lantern; `where` says where they are. */
function film(fps: number, seconds: number, where: (t: number) => Partial<Lantern> & { x?: number }, hush: (t: number) => number = () => 0) {
  const f = new Flutter();
  const shots: { t: number; at: { x: number; y: number; z: number }; moths: Moth[] }[] = [];
  for (let n = 1; n <= seconds * fps; n++) {
    const t = n / fps;
    const { x = 0, ...more } = where(t);
    const l = lamp({ at: { x, y: 1, z: 0.45 }, body: { x, y: 0, z: 0, tall: 1.75 }, ...more });
    shots.push({ t, at: { ...l.at }, moths: f.step(l, 3, 1 / fps, 100 + t, hush(t)).map((m) => ({ ...m })) });
  }
  return shots;
}
const off = (m: Moth, a: { x: number; y: number; z: number }) => Math.hypot(m.x - a.x, m.y - a.y, m.z - a.z);
/** Runs, stops, and the killer comes and goes. */
const busy = (t: number) => ({ x: t < 3 ? 0 : t < 5 ? (t - 3) * 6.4 : 12.8, runs: t > 3 && t < 5 });
const scare = (t: number) => Math.min(1, Math.max(0, t < 8 ? (t - 7) * 1.4 : (12 - t) * 0.35));

it('circles the flame, near it and outside the body', () => {
  for (const s of film(60, 20, () => ({})).slice(120)) for (const m of s.moths) {
    expect(off(m, s.at)).toBeLessThan(0.6);
    expect(off(m, s.at)).toBeGreaterThan(0.06);
    expect(Math.hypot(m.x, m.z)).toBeGreaterThan(0.24);
  }
});

it('never jumps: not when you run, nor when the killer comes and goes', () => {
  for (const fps of [30, 60, 144]) {
    const shots = film(fps, 15, busy, scare);
    for (let i = 1; i < shots.length; i++) shots[i].moths.forEach((m, k) => {
      const was = shots[i - 1].moths[k];
      if (was.shown > 0 && m.shown > 0) expect(Math.hypot(m.x - was.x, m.y - was.y, m.z - was.z) * fps).toBeLessThan(12);
    });
  }
});

it('comes along when you run, a little late, and gathers again', () => {
  const shots = film(60, 9, busy);
  const at = (t: number) => shots[Math.round(t * 60) - 1];
  const late = shots.filter((s) => s.t > 4 && s.t < 5).flatMap((s) => s.moths.map((m) => s.at.x - m.x));
  expect(late.reduce((a, b) => a + b) / late.length).toBeGreaterThan(0.2);
  for (const m of at(4.8).moths) expect(off(m, at(4.8).at)).toBeLessThan(1.8);
  for (const m of at(8).moths) expect(off(m, at(8).at)).toBeLessThan(0.6);
});

it('sits down on the glass while he is near', () => {
  for (const s of film(60, 6, () => ({}), () => 1).slice(-60)) for (const m of s.moths) {
    expect(off(m, s.at)).toBeLessThan(0.16);
    expect(m.beat).toBeLessThan(0.3);
  }
});

it('leaves softly when the light goes out, and comes back', () => {
  const shots = film(60, 6, (t) => ({ lit: t < 2 || t > 4 }));
  for (let i = 1; i < shots.length; i++) shots[i].moths.forEach((m, k) => expect(Math.abs(m.shown - shots[i - 1].moths[k].shown)).toBeLessThan(0.06));
  expect(shots[60 * 3].moths.every((m) => m.shown === 0)).toBe(true);
  expect(shots.at(-1)!.moths.every((m) => m.shown === 1)).toBe(true);
});

it('flies alike at 30 and at 144 pictures a second', () => {
  const [a, b] = [film(30, 6, busy).at(-1)!, film(144, 6, busy).at(-1)!];
  a.moths.forEach((m, k) => expect(off(m, b.moths[k])).toBeLessThan(0.12));
});
