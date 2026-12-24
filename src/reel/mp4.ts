/** Packs finished pictures and sound into an mp4: only the boxes a player needs, the list of contents first, so that a chat can show it before all of it has come. */

export interface Bit { data: Uint8Array; /** Seconds from the start of the film. */ at: number; key: boolean }
export interface Pictures { bits: Bit[]; /** Seconds. The last picture stays until then. */ long: number; width: number; height: number; /** `avcC`, as the encoder gave it. */ about: Uint8Array; colours?: VideoColorSpaceInit }
export interface Heard { bits: Bit[]; /** Samples in each bit. */ each: number; rate: number; codec: 'aac' | 'opus'; about?: Uint8Array; /** Samples of the film itself: the encoder fills up its last bit with silence. */ long: number }

type Part = Uint8Array | number[];
const join = (parts: Part[]): Uint8Array<ArrayBuffer> => {
  const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { all.set(p, at); at += p.length; }
  return all;
};
const u16 = (n: number): number[] => [(n >> 8) & 255, n & 255];
const u32 = (n: number): number[] => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const text = (s: string): number[] => [...s].map((c) => c.charCodeAt(0));
const box = (name: string, ...parts: Part[]): Uint8Array => {
  const inside = join(parts);
  return join([u32(inside.length + 8), text(name), inside]);
};
/** A box with a version and flags before everything else. */
const full = (name: string, version: number, flags: number, ...parts: Part[]) => box(name, u32(version * 0x1000000 + flags), ...parts);
const list = (numbers: number[]): Uint8Array => {
  const out = new Uint8Array(numbers.length * 4);
  const view = new DataView(out.buffer);
  numbers.forEach((n, i) => view.setInt32(i * 4, n | 0));
  return out;
};
/** Neighbours that are the same are said once. */
const runs = (numbers: number[]): number[] => {
  const out: number[] = [];
  for (const n of numbers) if (out.length && out[out.length - 1] === n) out[out.length - 2]++; else out.push(1, n);
  return out;
};
const STRAIGHT = [u32(0x10000), u32(0), u32(0), u32(0), u32(0x10000), u32(0), u32(0), u32(0), u32(0x40000000)].flat();

/** Which of the film's colours are which, or a player guesses and the night turns grey. */
const NAMED: Record<string, number> = { bt709: 1, bt470bg: 5, smpte170m: 6, 'iec61966-2-1': 13, rgb: 0 };
const colours = (c?: VideoColorSpaceInit): Part => c?.primaries && c.transfer && c.matrix
  ? box('colr', text('nclx'), u16(NAMED[c.primaries] ?? 2), u16(NAMED[c.transfer] ?? 2), u16(NAMED[c.matrix] ?? 2), [c.fullRange ? 128 : 0]) : [];

const RATES = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000];
/** How many samples come out of the encoder before the first real one. Opus says it itself. AAC does not: 1024 is the least any of them has. */
const early = (s: Heard): number => (s.codec === 'aac' ? 1024 : s.about && s.about.length >= 12 ? s.about[10] + s.about[11] * 256 : 312);

function voiceBox(s: Heard): Uint8Array {
  const plain = [...u32(0), ...u16(0), ...u16(1), ...u32(0), ...u32(0), ...u16(2), ...u16(16), ...u32(0), ...u32(s.rate * 65536)];
  if (s.codec === 'opus') return box('Opus', plain, box('dOps', [0, 2], u16(early(s)), u32(s.rate), u16(0), [0]));
  const kind = s.about?.length ? s.about : u16((2 << 11) | (RATES.indexOf(s.rate) << 7) | (2 << 3));
  const tag = (id: number, ...parts: Part[]) => { const inside = join(parts); return join([[id, inside.length], inside]); };
  return box('mp4a', plain, full('esds', 0, 0, tag(3, u16(0), [0], tag(4, [0x40, 0x15, 0, 0, 0], u32(160000), u32(128000), tag(5, kind)), tag(6, [2]))));
}

/** Everything in it counts time in thousandths, except the tracks, which have clocks of their own. */
const CLOCK = 1000;
const FINE = 90000;

export function mp4(film: Pictures, sound?: Heard): Blob {
  const long = Math.round(film.long * CLOCK);
  // Each picture comes when it came, not to a beat. Some encoders look ahead and hand them over in another order than they are shown.
  const shown = film.bits.map((b) => Math.round(b.at * FINE));
  const given = [...shown].sort((a, b) => a - b);
  const late = shown.map((t, i) => t - given[i]);
  const steps = given.map((t, i) => (given[i + 1] ?? Math.round(film.long * FINE)) - t);

  /** `from` is where in the file its pieces lie: all pictures first, then all sound. */
  const track = (id: number, bits: Bit[], clock: number, steps: number[], from: number, begins: number, media: Part[], what: Uint8Array, more: Part[], size: Part) => {
    const sizes = bits.map((b) => b.data.length);
    // One chunk for each half second.
    const chunks: number[] = [];
    const counts: number[] = [];
    let at = from;
    // No number, because the first bit of a sound may lie before the beginning.
    let owed = NaN;
    bits.forEach((b, i) => {
      const half = Math.floor(b.at * 2);
      if (half !== owed) { chunks.push(at); counts.push(0); owed = half; }
      counts[counts.length - 1]++;
      at += sizes[i];
    });
    const stsc = counts.flatMap((n, i) => (i && counts[i - 1] === n ? [] : [i + 1, n, 1]));
    return box('trak',
      full('tkhd', 0, 3, u32(0), u32(0), u32(id), u32(0), u32(long), u32(0), u32(0), u16(0), u16(0), u16(id === 1 ? 0 : 256), u16(0), STRAIGHT, size),
      box('edts', full('elst', 0, 0, u32(1), u32(long), u32(begins), u32(0x10000))),
      box('mdia',
        full('mdhd', 0, 0, u32(0), u32(0), u32(clock), u32(steps.reduce((a, b) => a + b, 0)), u16(0x55c4), u16(0)),
        full('hdlr', 0, 0, u32(0), text(id === 1 ? 'vide' : 'soun'), u32(0), u32(0), u32(0), [0]),
        box('minf', ...media, box('dinf', full('dref', 0, 0, u32(1), full('url ', 0, 1))),
          box('stbl',
            full('stsd', 0, 0, u32(1), what),
            full('stts', 0, 0, u32(runs(steps).length / 2), list(runs(steps))),
            ...more,
            full('stsc', 0, 0, u32(stsc.length / 3), list(stsc)),
            full('stsz', 0, 0, u32(0), u32(sizes.length), list(sizes)),
            full('stco', 0, 0, u32(chunks.length), list(chunks))))));
  };

  const { width: w, height: h } = film;
  const keys = film.bits.flatMap((b, i) => (b.key ? [i + 1] : []));
  const more: Part[] = [full('stss', 0, 0, u32(keys.length), list(keys))];
  if (late.some((n) => n)) { const r = runs(late); more.push(full('ctts', 1, 0, u32(r.length / 2), list(r))); }
  const picture = box('avc1', u32(0), u16(0), u16(1), u32(0), u32(0), u32(0), u32(0), u16(w), u16(h), u32(0x480000), u32(0x480000), u32(0), u16(1), new Uint8Array(32), u16(24), u16(0xffff), box('avcC', film.about), colours(film.colours));

  // Only what is needed for the film: nothing behind its end.
  const heard = sound && { ...sound, bits: sound.bits.slice(0, Math.ceil((sound.long + early(sound)) / sound.each)) };
  const sum = (bits: Bit[]) => bits.reduce((n, b) => n + b.data.length, 0);
  const moov = (from: number) => box('moov',
    full('mvhd', 0, 0, u32(0), u32(0), u32(CLOCK), u32(long), u32(0x10000), u16(0x100), u16(0), u32(0), u32(0), STRAIGHT, new Uint8Array(24), u32(3)),
    track(1, film.bits, FINE, steps, from, 0, [full('vmhd', 0, 1, u16(0), u16(0), u16(0), u16(0))], picture, more, [...u32(w * 65536), ...u32(h * 65536)]),
    ...(heard ? [track(2, heard.bits, heard.rate, heard.bits.map(() => heard.each), from + sum(film.bits), early(heard), [full('smhd', 0, 0, u16(0), u16(0))], voiceBox(heard), [], [...u32(0), ...u32(0)])] : []));
  const brand = box('ftyp', text('isom'), u32(512), text('isomiso2avc1mp41'));
  const from = brand.length + moov(0).length + 8;
  const bits = [...film.bits, ...(heard?.bits ?? [])];
  return new Blob([join([brand, moov(from), u32(sum(bits) + 8), text('mdat')]), ...bits.map((b) => b.data as Uint8Array<ArrayBuffer>)], { type: 'video/mp4' });
}
