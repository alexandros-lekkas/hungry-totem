import { describe, expect, it } from 'vitest';
import { RATE, seeded } from '../src/audio/dsp';
import { INSTRUMENTS } from '../src/audio/instruments';
import { voicing } from '../src/audio/pitch';
import { Tunesmith, type Ending, type Mood, type Note, type Sting } from '../src/audio/tune';

const calm: Mood = { place: 'match', near: 0, hot: 0, left: 0, talk: false, blood: false, gone: false, hunter: false };
function play(seconds: number, mood: (t: number) => Partial<Mood>, begin?: (s: Tunesmith) => void, seed = 1) {
  const smith = new Tunesmith(seeded(seed));
  const notes: (Note & { t: number })[] = [];
  const steps: { t: number; seconds: number }[] = [];
  let t = 0;
  smith.next({ ...calm, place: 'silent' });
  // Coming into a match clears whatever was promised before it.
  if (begin) smith.next({ ...calm, ...mood(0) });
  begin?.(smith);
  while (t < seconds) {
    const s = smith.next({ ...calm, ...mood(t) });
    steps.push({ t, seconds: s.seconds });
    for (const n of s.notes) notes.push({ ...n, t: t + n.wait });
    t += s.seconds;
  }
  return { notes, steps };
}
const loud = (notes: { gain: number }[]) => notes.reduce((a, n) => a + n.gain ** 2, 0);

describe('the band', () => {
  it('brings in the high melody without a sharp attack', () => {
    for (const [key, voice] of Object.entries(INSTRUMENTS)) if (key.startsWith('tine-')) {
      const wave = voice.make(seeded(3), 0);
      const peak = (seconds: number) => Math.max(...wave.subarray(0, seconds * RATE).map(Math.abs));
      expect(peak(0.006), key).toBeLessThan(peak(0.1) * 0.2);
    }
  });

  it('only asks for notes that exist, at a playable speed', () => {
    const all = [
      play(400, () => ({ place: 'menu' })), play(400, (t) => ({ blood: t > 200 })), play(120, (t) => ({ near: t / 120 })), play(120, () => ({ near: 0.9, hunter: true })),
      play(120, (t) => ({ near: t / 120, hot: 1 })), play(45, (t) => ({ place: 'boat', left: 45 - t })),
      ...(['fisherman', 'clown', 'hermit', 'junkman'] as const).flatMap((killer) => [play(60, (t) => ({ killer, near: t / 60 })), play(60, (t) => ({ killer, near: t / 60, hot: 1 })), play(30, () => ({ killer, near: 0.6, hidden: true }))]),
      play(200, () => ({ camp: true })), play(200, () => ({ alone: true, fitted: 0.7 })), ...[0.3, 0.7, 1].map((share) => play(8, () => ({}), (s) => s.sting('fitted', 0, share))), play(8, () => ({}), (s) => s.sting('moon')),
      ...(['caught', 'saved', 'betrayed', 'fed'] as Sting[]).map((w) => play(8, () => ({}), (s) => s.sting(w))),
      ...(['escaped', 'killed', 'traitor', 'hunter'] as Ending[]).map((w) => play(14, () => ({ place: 'silent' }), (s) => s.end(w))),
    ].flatMap((p) => p.notes);
    for (const n of all) {
      const { name, rate } = voicing(n.play, n.note);
      if (name !== 'heart') expect(INSTRUMENTS, name).toHaveProperty([name]);
      expect(rate).toBeGreaterThan(0.7);
      expect(rate).toBeLessThan(1.45);
      expect(n.gain).toBeLessThan(2);
    }
  });
  it('plays the ending, whatever was playing before it', () => {
    for (const place of ['match', 'boat', 'silent'] as const) for (const how of ['escaped', 'killed', 'traitor', 'hunter'] as Ending[]) {
      const smith = new Tunesmith(seeded(2));
      for (let i = 0; i < 20; i++) smith.next({ ...calm, place, left: 30 });
      smith.end(how);
      const notes = Array.from({ length: 30 }, () => smith.next({ ...calm, place: 'silent' }).notes).flat();
      expect(notes.length, `${how} after ${place}`).toBeGreaterThan(15);
    }
  });
  it('ends exactly when the boat goes, however long that is and even if it stutters', () => {
    for (const long of [45, 69, 20]) {
      const { steps } = play(long + 3, (t) => ({ place: 'boat', left: Math.max(0, long - t - (t > 10 && t < 11 ? 0.3 : 0)) }));
      const runs = steps.filter((s) => s.t < long - 0.05);
      const last = runs[runs.length - 1];
      expect(Math.abs(last.t + last.seconds - long)).toBeLessThan(0.05);
      expect(last.seconds).toBeLessThan(runs[3].seconds * 0.75);
    }
  });
  it('still ends on time when the boat decides to leave early', () => {
    const { steps } = play(30, (t) => ({ place: 'boat', left: Math.max(0, t < 15 ? 45 - t : 21.3 - t) }));
    const last = steps.filter((s) => s.t < 21.25).at(-1)!;
    expect(Math.abs(last.t + last.seconds - 21.3)).toBeLessThan(0.08);
  });
  it('leaves the island mostly quiet, and waits while a friend speaks', () => {
    const { notes } = play(600, () => ({}));
    const busy = new Set(notes.map((n) => Math.floor(n.t)));
    expect(busy.size).toBeLessThan(600 * 0.25);
    expect(busy.size).toBeGreaterThan(20);
    expect(play(600, () => ({ talk: true })).notes.length).toBe(0);
  });
  it('grows as he gets closer', () => {
    const at = (near: number, hot: number) => loud(play(40, () => ({ near, hot })).notes.filter((n) => n.layer !== 'heart'));
    expect(at(0.5, 0)).toBeGreaterThan(at(0.2, 0) * 1.5);
    expect(at(0.9, 0)).toBeGreaterThan(at(0.5, 0) * 1.5);
    expect(at(0.6, 1)).toBeGreaterThan(at(0.3, 1) * 1.5);
    expect(at(0.95, 1)).toBeGreaterThan(at(0.6, 1) * 1.5);
  });
  it('lets a chase breathe: one bar in four is nearly empty', () => {
    const { notes } = play(60, () => ({ near: 0.9, hot: 1 }));
    const parts = Array.from({ length: 200 }, (_, i) => loud(notes.filter((n) => n.t >= 3 + i * 0.25 && n.t < 3.8 + i * 0.25))).sort((a, b) => a - b);
    expect(parts[100] / parts[20]).toBeGreaterThan(3);
  });
  it('hears the last part out before the moon it wakes, whichever is told first', () => {
    for (const order of [['fitted', 'moon'], ['moon', 'fitted']] as Sting[][]) {
      const { notes } = play(14, () => ({}), (s) => order.forEach((w) => s.sting(w, w === 'moon' ? 2.3 : 0.8, 1)));
      const at = (what: string) => notes.find((n) => n.play === what)!.t;
      expect(at('choir-home')).toBeLessThan(1.5);
      expect(at('choir-feed')).toBeGreaterThan(at('choir-home') + 2);
      expect(at('choir-feed')).toBeLessThan(6);
    }
  });
  it('does not let a snack talk over a blow', () => {
    const count = (stings: Sting[]) => play(6, () => ({}), (s) => stings.forEach((w) => s.sting(w))).notes.length;
    expect(count(['caught', 'fed'])).toBe(count(['caught']));
  });
  it('gives each killer a sound of his own', () => {
    const own = (['fisherman', 'clown', 'hermit', 'junkman'] as const).map((killer) => new Set(play(60, () => ({ killer, near: 0.7 })).notes.map((n) => n.play)));
    ['squeeze', 'organ', 'bone', 'iron'].forEach((mine, i) => own.forEach((set, k) => expect(set.has(mine), `${mine} ${k}`).toBe(i === k)));
  });
  it('says a little more of the tune with every part that goes in', () => {
    const long = [1 / 3, 2 / 3, 1].map((share) => new Set(play(6, () => ({}), (s) => s.sting('fitted', 0, share)).notes.filter((n) => n.play === 'wood').map((n) => Math.round(n.t * 8))).size);
    expect(long[1]).toBeGreaterThan(long[0]);
    expect(long[2]).toBeGreaterThan(long[1]);
  });
  it('sinks to nearly nothing while you hide', () => {
    const at = (hidden: boolean) => loud(play(40, () => ({ near: 0.7, hidden })).notes.filter((n) => n.layer !== 'heart'));
    expect(at(true)).toBeLessThan(at(false) * 0.5);
  });
  it('does not play the menu the same way twice', () => {
    const { notes } = play(400, () => ({ place: 'menu' }));
    const bar = (from: number) => notes.filter((n) => n.t >= from && n.t < from + 60).map((n) => `${n.play}${n.note ?? ''}`).join();
    expect(bar(0)).not.toBe(bar(133));
  });
});

describe('the band and the killer', () => {
  const band = <N extends Note>(notes: N[]) => notes.filter((n) => n.layer !== 'heart');
  const boat = (more: Partial<Mood>, seed = 1) => play(50, (t) => ({ place: 'boat', left: Math.max(0, 50 - t), killer: 'clown', ...more }), undefined, seed);
  it('holds its breath once when he comes close, and most times but not always', () => {
    let held = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const { notes } = play(20, (t) => ({ near: t < 6 ? 0.4 : 0.65, killer: 'fisherman' }), undefined, seed);
      const at = [6.3, ...band(notes).map((n) => n.t).filter((t) => t > 6.3), 20];
      const gaps = at.slice(1).map((t, i) => t - at[i]).filter((g) => g > 1.9);
      expect(gaps.length, `${seed}`).toBeLessThan(2);
      held += gaps.length;
      for (const g of gaps) expect(g).toBeLessThan(6);
      expect(notes.some((n) => n.layer === 'heart' && n.t > 6.5 && n.t < 9)).toBe(true);
    }
    expect(held).toBeGreaterThan(24);
    expect(held).toBeLessThan(40);
  });
  it('never holds back a chase', () => {
    for (let seed = 1; seed <= 20; seed++) expect(band(play(9, (t) => ({ near: t < 5 ? 0.4 : 0.7, hot: t < 6 ? 0 : 1, killer: 'hermit' }), undefined, seed).notes.filter((n) => n.t > 6 && n.t < 7.2)).length).toBeGreaterThan(3);
  });
  it('drops the tune on the boat while he is close, and plays no more than before', () => {
    const [free, close, down] = [boat({}), boat({ near: 0.7 }), boat({ gone: true })];
    const sings = (p: { notes: Note[] }) => p.notes.filter((n) => n.play === 'tine').length;
    expect(sings(free)).toBeGreaterThan(40);
    expect(sings(close)).toBeLessThan(5);
    expect(close.notes.some((n) => n.play === 'organ')).toBe(true);
    expect(close.notes.length).toBeLessThan(free.notes.length);
    expect(loud(down.notes)).toBeLessThan(loud(free.notes) * 0.15);
    for (const p of [close, down]) { const last = p.steps.filter((s) => s.t < 49.95).at(-1)!; expect(Math.abs(last.t + last.seconds - 50)).toBeLessThan(0.05); }
  });
  it('gives the killer the boat as it was', () => {
    expect(boat({ hunter: true, near: 0.8 }).notes.length).toBe(boat({ hunter: true }).notes.length);
  });
});

describe('the last act and the calm', () => {
  const dark = (more: (t: number) => Partial<Mood> = () => ({}), seed = 1) => play(120, (t) => ({ blood: true, ...more(t) }), undefined, seed).notes;
  const part = (notes: (Note & { t: number })[], from: number, to: number) => loud(notes.filter((n) => n.t >= from && n.t < to)) / (to - from);
  it('builds from the moon to the boat', () => {
    let [a, b, c, cranked] = [0, 0, 0, 0];
    for (let seed = 1; seed <= 12; seed++) {
      const notes = dark(undefined, seed);
      a += part(notes, 0, 25); b += part(notes, 30, 60); c += part(notes, 80, 120);
      cranked += part(dark((t) => ({ engine: t > 80 ? 1 : 0 }), seed), 85, 120);
    }
    expect(b).toBeGreaterThan(a * 1.5);
    expect(c).toBeGreaterThan(b * 1.3);
    expect(cranked).toBeGreaterThan(c * 1.2);
    const boat = loud(play(60, (t) => ({ place: 'boat', left: 60 - t })).notes) / 60;
    expect(cranked / 12).toBeLessThan(boat);
  });
  it('makes way for friends who talk under the moon', () => {
    expect(loud(dark(() => ({ talk: true })))).toBeLessThan(loud(dark()) * 0.4);
  });
  it('does not play the same calm piece again until others have had a turn', () => {
    for (const alone of [true, false]) {
      const smith = new Tunesmith(seeded(3));
      const parts: string[] = [];
      let was = '';
      for (let round = 0; round < 4; round++) {
        smith.next({ ...calm, place: 'silent' });
        for (let i = 0; i < 2400; i++) { smith.next({ ...calm, alone }); const now = (smith as unknown as { part: string }).part; if (now && now !== was) parts.push(now); was = now; }
      }
      expect(parts.length).toBeGreaterThan(20);
      parts.forEach((p, i) => expect(parts.slice(Math.max(0, i - 3), i)).not.toContain(p));
      expect(parts.filter((p) => p === 'stones').length / parts.length).toBeLessThan(0.2);
    }
  });
});
