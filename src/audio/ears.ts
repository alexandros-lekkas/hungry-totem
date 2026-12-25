/**
 * Two ears for everything that has a place: the far ear hears it up to half a thousandth of a second later and
 * duller, and what is behind you is duller in both. All sounds share three short echoes, so one more costs three volumes.
 */

/** What the left ear makes of a sound from everywhere, from the side and from the front, in ten-thousandths at 48000 a second. Made by tools/ears.py from the sums for a round head; the right ear is its mirror. */
export const HEAD = [
  '15 53 12 54 13 60 11 63 16 84 39 118 62 156 89 228 141 315 198 398 287 606 340 1255 3755 -683 201 -155 98 -107 -2 -147 -28 -141 -29 -124 -33 -97 -16 -66 -3 -54 -3 -48 3 -38 4 -33 4 -25 4 -19 3 -12 3 -7 2 -4 1 -1 1 0 0 0',
  '29 73 25 74 25 82 25 86 30 104 49 135 78 194 114 272 172 375 249 487 326 682 374 1344 3775 -898 98 -281 -18 -253 -107 -282 -142 -273 -136 -233 -115 -187 -95 -146 -65 -117 -52 -102 -40 -87 -36 -75 -29 -59 -22 -44 -16 -31 -11 -20 -6 -11 -3 -4 -1 -1 0 0',
  '-17 -10 -15 -10 -15 -9 -11 -8 -11 3 0 25 -16 -5 -37 -21 -50 -69 -89 -136 -103 -52 -83 263 561 -234 -81 -117 4 19 31 15 57 35 50 19 8 8 19 10 9 5 3 -3 1 5 8 3 4 2 5 3 4 3 4 3 3 2 2 1 1 0 0 0',
].map((row) => row.split(' ').map((n) => +n / 10000));

export interface Ears { all: AudioNode; side: AudioNode; front: AudioNode }

export function ears(ctx: BaseAudioContext, out: AudioNode): Ears {
  const [all, side, front] = HEAD.map((row, k) => {
    const buffer = new AudioBuffer({ length: row.length, numberOfChannels: 2, sampleRate: 48000 });
    for (const ear of [0, 1]) buffer.copyToChannel(Float32Array.from(row, (n) => (ear && k === 1 ? -n : n)), ear);
    // The browser wants the echo at the speed of the speakers.
    const node = new ConvolverNode(ctx, { disableNormalization: true, channelCount: 1, channelCountMode: 'explicit' });
    node.buffer = ctx.sampleRate === 48000 ? buffer : atRate(buffer, ctx.sampleRate);
    node.connect(out);
    return node;
  });
  return { all, side, front };
}

/** The same echo for speakers that run at another speed. */
export function atRate(from: AudioBuffer, rate: number): AudioBuffer {
  const step = 48000 / rate, length = Math.ceil(from.length / step), to = new AudioBuffer({ length, numberOfChannels: 2, sampleRate: rate });
  // Where the speakers are slower, only what they can play.
  const low = Math.min(1, 1 / step);
  for (const ear of [0, 1]) {
    const a = from.getChannelData(ear), b = to.getChannelData(ear);
    for (let i = 0; i < length; i++) for (let j = 0; j < a.length; j++) {
      const x = (i * step - j) * low, w = (i * step - j) / 16;
      if (Math.abs(w) < 1) b[i] += a[j] * (x ? Math.sin(Math.PI * x) / (Math.PI * x) : 1) * Math.cos((Math.PI * w) / 2) ** 2 * low * step;
    }
  }
  return to;
}

/** One sound's way in. `side` is 1 at the left, -1 at the right, `front` 1 ahead and -1 behind. */
export class Seat {
  private readonly of: GainNode[];
  readonly into: GainNode;
  constructor(ctx: BaseAudioContext, to: Ears) {
    this.into = new GainNode(ctx);
    this.of = [to.side, to.front].map((node, i) => { const g = new GainNode(ctx, { gain: i }); this.into.connect(g).connect(node); return g; });
    this.into.connect(to.all);
  }
  to(side: number, front: number, at: number, seconds: number): void {
    [side, front].forEach((v, i) => this.of[i].gain.setTargetAtTime(v, at, seconds));
  }
  end(): void {
    for (const n of [this.into, ...this.of]) n.disconnect();
  }
}
