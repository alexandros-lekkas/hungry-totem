/** The film as a file (src/reel/clip.ts, mp4.ts): what is in its boxes. */
import { describe, expect, it } from 'vitest';
import { mp4, type Bit, type Heard, type Pictures } from '../src/reel/mp4';
import { Toll, sized } from '../src/reel/clip';

const FPS = 30;
const bits = (n: number, each: number, size: (i: number) => number, first: number): Bit[] => Array.from({ length: n }, (_, i) => ({ data: new Uint8Array(size(i)).fill(first + (i % 50)), at: i * each, key: i % 60 === 0 }));
const pictures = (n = 95): Pictures => ({ bits: bits(n, 1 / FPS, (i) => 40 + i, 1), long: n / FPS, width: 1280, height: 720, about: new Uint8Array([1, 77, 0, 40, 255, 225, 0, 0, 1, 0, 0]), colours: { primaries: 'bt709', transfer: 'bt709', matrix: 'bt709', fullRange: false } });
const heard = (seconds = 95 / FPS): Heard => ({ bits: bits(Math.ceil(seconds * 48000 / 1024) + 6, 1024 / 48000, (i) => 20 + (i % 7), 100), each: 1024, rate: 48000, codec: 'aac', about: new Uint8Array([0x11, 0x90]), long: Math.round(seconds * 48000) });

/** All boxes with their way down to them. */
const HOLDS: Record<string, number> = { moov: 0, trak: 0, edts: 0, mdia: 0, minf: 0, dinf: 0, stbl: 0 };
function boxes(file: Uint8Array, from = 0, to = file.length, way = ''): { way: string; at: number; end: number }[] {
  const view = new DataView(file.buffer, file.byteOffset);
  const out = [];
  for (let at = from; at < to;) {
    const long = view.getUint32(at);
    expect(long).toBeGreaterThanOrEqual(8);
    const name = String.fromCharCode(...file.subarray(at + 4, at + 8));
    out.push({ way: `${way}/${name}`, at: at + 8, end: at + long });
    if (name in HOLDS) out.push(...boxes(file, at + 8, at + long, `${way}/${name}`));
    at += long;
    expect(at).toBeLessThanOrEqual(to);
  }
  return out;
}
const bytes = async (film: Pictures, sound?: Heard) => new Uint8Array(await mp4(film, sound).arrayBuffer());

/** Reads the bits back the way a player does: chunks, how many in each, how long each is. */
function read(file: Uint8Array, track: number): Uint8Array[] {
  const view = new DataView(file.buffer);
  const all = boxes(file);
  const from = all.filter((b) => b.way === '/moov/trak')[track];
  const at = (name: string) => all.find((b) => b.way.endsWith(`/stbl/${name}`) && b.at > from.at && b.end <= from.end)!.at + 4;
  const [stsc, stsz, stco] = [at('stsc'), at('stsz'), at('stco')];
  const out: Uint8Array[] = [];
  const rows = Array.from({ length: view.getUint32(stsc) }, (_, i) => [view.getUint32(stsc + 4 + i * 12), view.getUint32(stsc + 8 + i * 12)]);
  for (let c = 1; c <= view.getUint32(stco); c++) {
    let where = view.getUint32(stco + c * 4);
    const many = rows.findLast((r) => r[0] <= c)![1];
    for (let i = 0; i < many; i++) {
      const size = view.getUint32(stsz + 8 + out.length * 4);
      out.push(file.subarray(where, where + size));
      where += size;
    }
  }
  expect(out.length).toBe(view.getUint32(stsz + 4));
  return out;
}

describe('the mp4', () => {
  it('has the list of contents before the pictures, and every bit where the list says', async () => {
    const [film, sound] = [pictures(), heard()];
    const file = await bytes(film, sound);
    const top = boxes(file).filter((b) => b.way.lastIndexOf('/') === 0).map((b) => b.way);
    expect(top).toEqual(['/ftyp', '/moov', '/mdat']);
    expect(read(file, 0)).toEqual(film.bits.map((b) => b.data));
    const back = read(file, 1);
    expect(back).toEqual(sound.bits.slice(0, back.length).map((b) => b.data));
    // As long as the pictures, with the encoder's start, and not a bit more.
    expect(back.length).toBe(Math.ceil((sound.long + 1024) / 1024));
  });

  it('takes a sound whose first bit lies before the beginning', async () => {
    const [film, sound] = [pictures(), heard()];
    for (const b of sound.bits) b.at -= 1024 / 48000;
    expect(read(await bytes(film, sound), 1)[0]).toEqual(sound.bits[0].data);
  });

  it('says so when an encoder handed pictures over in another order', async () => {
    const film = pictures(6);
    [0, 3, 1, 2, 5, 4].forEach((n, i) => (film.bits[i].at = n / FPS));
    const file = await bytes(film);
    const at = boxes(file).find((b) => b.way.endsWith('/ctts'))!.at;
    const view = new DataView(file.buffer);
    const shifts = Array.from({ length: view.getUint32(at + 4) }, (_, i) => Array<number>(view.getUint32(at + 8 + i * 8)).fill(view.getInt32(at + 12 + i * 8) / 3000)).flat();
    expect(shifts.map((s, i) => s + i)).toEqual([0, 3, 1, 2, 5, 4]);
    expect(boxes(await bytes(pictures(6))).some((b) => b.way.endsWith('/ctts'))).toBe(false);
  });

  it('shows each picture when it came, and the last one to the end', async () => {
    const film = pictures(4);
    [0, 0.03, 0.09, 0.12].forEach((t, i) => (film.bits[i].at = t));
    film.long = 1;
    const file = await bytes(film);
    const at = boxes(file).find((b) => b.way.endsWith('/stts'))!.at;
    const view = new DataView(file.buffer);
    const steps = Array.from({ length: view.getUint32(at + 4) }, (_, i) => Array<number>(view.getUint32(at + 8 + i * 8)).fill(view.getUint32(at + 12 + i * 8) / 90000)).flat();
    expect(steps.length).toBe(4);
    [0.03, 0.06, 0.03, 0.88].forEach((s, i) => expect(steps[i]).toBeCloseTo(s, 4));
  });
});

describe('the shape of the film', () => {
  it('is that of the screen, even, and no larger than a phone writes', () => {
    expect(sized(1170, 2292)).toEqual([720, 1410]);
    expect(sized(390, 660)).toEqual([390, 660]);
    expect(sized(3440, 1440)).toEqual([1584, 664]);
    for (const [w, h] of [[1367, 641], [811, 1755], [2560, 1329]]) for (const n of sized(w, h)) expect(n % 2).toBe(0);
  });
});

describe('what the screen pays for it', () => {
  const run = (toll: Toll, making: boolean, gap: number, from: number, n = 40) => { for (let i = 1; i <= n; i++) toll.note(making, from + i * gap); };
  it('is high when the film slows a fast screen, and not when the screen is slow by itself', () => {
    const fast = new Toll();
    run(fast, true, 17, 0);
    expect(fast.high).toBe(false);
    const felt = new Toll();
    run(felt, true, 33, 0);
    expect(felt.high).toBe(true);
    run(felt, false, 17, 5000);
    expect(felt.high).toBe(true);
    // A phone that saves power shows 30 a second with or without it.
    const slow = new Toll();
    run(slow, true, 33, 0);
    run(slow, false, 33, 5000);
    expect(slow.high).toBe(false);
  });
  it('sees a few very long waits as soon as many short ones', () => {
    const toll = new Toll();
    run(toll, true, 300, 0, 7);
    expect(toll.high).toBe(true);
  });
  it('forgives one long wait and the way to another scene', () => {
    const toll = new Toll();
    run(toll, true, 17, 0);
    toll.note(true, 9000);
    expect(toll.high).toBe(false);
    toll.note(true, 9400);
    expect(toll.high).toBe(false);
    toll.fresh();
    toll.note(true, 9900);
    expect(toll.high).toBe(false);
    run(toll, true, 40, 9900);
    expect(toll.high).toBe(true);
  });
});
