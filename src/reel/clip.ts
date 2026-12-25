/**
 * One of the best moments as a file, made while it is watched: nothing is played or drawn twice for it. Its sound is worked
 * out beforehand, on a clock of its own. Its pictures are taken from the screen as they come, each with its exact time.
 */
import type { Sound } from '../audio';
import { mp4, type Bit, type Heard } from './mp4';

const RATE = 48000;
/** Seconds that our card stands at the end of it. */
export const CARD = 1.6;
/** After so many seconds nothing moves on the card any more. */
const STILL = 0.8;
/** No more pictures than this, however fast the screen is. */
const EACH = 1 / 30;

/** Pixels of a film that is written without a chip. */
const SOFT = 6e5;

export type Size = [number, number];
/** The shape of the screen, so nothing is cut off and nothing has bars. */
export function sized(w: number, h: number, short = 720): Size {
  const k = Math.min(1, short / Math.min(w, h), (short * 2.2) / Math.max(w, h));
  const even = (n: number) => Math.max(2, Math.round((n * k) / 2) * 2);
  return [even(w), even(h)];
}

const video = (codec: string, [width, height]: Size): VideoEncoderConfig => ({ codec, width, height, framerate: 30, bitrate: 6e6, avc: { format: 'avc' }, latencyMode: 'quality' });
const voice = (codec: string): AudioEncoderConfig => ({ codec, sampleRate: RATE, numberOfChannels: 2, bitrate: 128e3 });

const first = async <T,>(list: T[], ok: (c: T) => Promise<{ supported?: boolean }>): Promise<T | undefined> => {
  for (const c of list) if ((await ok(c).catch(() => undefined))?.supported) return c;
  return undefined;
};
/** How this browser writes sound, best first: iPhones and chats may stay silent with Opus, so it is only for browsers without AAC. One that fails in spite of its yes is taken out. */
let speaks: string[] | undefined;
async function writesSound(): Promise<AudioEncoderConfig | undefined> {
  if (typeof AudioEncoder !== 'function' || typeof OfflineAudioContext !== 'function') return undefined;
  return first((speaks ??= ['mp4a.40.2', 'opus']).map(voice), (c) => AudioEncoder.isConfigSupported(c));
}
/** How this browser writes pictures of this size, if it does. Main first: every phone plays it. An iPhone before iOS 26 writes no sound, and its film is silent. */
export async function way(size: Size): Promise<VideoEncoderConfig | undefined> {
  if (typeof VideoEncoder !== 'function' || typeof VideoFrame !== 'function') return undefined;
  const ask = (s: Size, more: Partial<VideoEncoderConfig>) => first(['avc1.4d0028', 'avc1.640028', 'avc1.42e028', 'avc1.42e01f'].map((c) => ({ ...video(c, s), ...more })), (c) => VideoEncoder.isConfigSupported(c));
  // Without a chip for it the processor has to write them, next to the game: then no more than the screen of a phone has.
  return (await ask(size, { hardwareAcceleration: 'prefer-hardware' })) ?? ask(sized(...size, Math.min(...size) * Math.min(1, Math.sqrt(SOFT / (size[0] * size[1])))), { bitrate: 4e6 });
}

const bytes = (d: AllowSharedBufferSource): Uint8Array => (ArrayBuffer.isView(d) ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength) : new Uint8Array(d as ArrayBuffer)).slice();
const bit = (chunk: EncodedVideoChunk | EncodedAudioChunk): Bit => {
  const data = new Uint8Array(chunk.byteLength);
  chunk.copyTo(data);
  return { data, at: chunk.timestamp / 1e6, key: chunk.type === 'key' };
};
/** An encoder that says nothing for so long is broken, ms. */
const SILENT = 1000;
/** Waits for the last of it as long as something comes: Firefox hands most of it over at the very end. */
async function drained(what: Promise<void>, bits: Bit[]): Promise<void> {
  let done = false;
  let from = performance.now();
  const all = what.finally(() => { done = true; });
  all.catch(() => undefined);
  for (let n = bits.length; !done; ) {
    await Promise.race([all, new Promise((d) => setTimeout(d, 50))]);
    if (bits.length > n) [from, n] = [performance.now(), bits.length];
    else if (!done && performance.now() - from > SILENT * 5) throw new Error('the encoder says nothing');
  }
}
/** Until an encoder has caught up a little. Not every browser says when. */
const less = (e: EventTarget) => new Promise<void>((done) => { e.addEventListener('dequeue', () => done(), { once: true }); setTimeout(done, 15); });

/** The sound of a moment: ready for a file, and as it is, if somebody's voice is still to go into it. */
export interface Tune { heard: Heard; plain?: AudioBuffer }
/** Writes it down for a file. */
export async function tuned(sound: AudioBuffer): Promise<Heard | undefined> {
  const sides = [0, 1].map((n) => sound.getChannelData(n));
  for (let how; (how = await writesSound()); ) {
    try { return await written(sides, how, sound.length); } catch { speaks = speaks!.filter((c) => c !== how!.codec); }
  }
  return undefined;
}

/**
 * The sound of a scene `long` seconds long. `walk` goes through it once more without a picture: it calls `tick` for each step,
 * with a sound of the game that writes everything down for its time.
 */
export async function listen(game: Sound, long: number, walk: (sound: Sound, tick: (at: number) => Promise<void>) => Promise<void>): Promise<Tune | undefined> {
  if (!(await writesSound())) return undefined;
  const all = Math.round((long + CARD) * RATE);
  const tape = new OfflineAudioContext(2, all, RATE);
  const hand = { now: 0 };
  const sound = game.copy(tape, hand);
  await walk(sound, async (at) => {
    // A long line of the totem is worked out before the clock goes on. Not for ever.
    if (sound.saying) await Promise.race([sound.saying, new Promise((done) => setTimeout(done, 1500))]);
    sound.saying = undefined;
    hand.now = at;
  });
  const plain = await tape.startRendering();
  const sides = [0, 1].map((n) => plain.getChannelData(n));
  // It fades with the card.
  const fade = RATE * 0.5;
  for (const side of sides) for (let i = 0; i < fade; i++) side[all - 1 - i] *= i / fade;
  const heard = await tuned(plain);
  return heard && { heard, plain };
}

async function written([left, right]: Float32Array[], how: AudioEncoderConfig, long: number): Promise<Heard> {
  const bits: Bit[] = [];
  let about: Uint8Array | undefined;
  let wrong: Error | undefined;
  let each = how.codec === 'opus' ? 960 : 1024;
  const encoder = new AudioEncoder({
    output: (chunk, meta) => {
      const d = meta?.decoderConfig?.description;
      if (d) about ??= bytes(d);
      if (!bits.length && chunk.duration) each = Math.round((chunk.duration * RATE) / 1e6);
      bits.push(bit(chunk));
    },
    error: (e) => { wrong = e; },
  });
  encoder.configure(how);
  const step = RATE / 10;
  // A little more than there is: what the encoder still holds back belongs to the end.
  for (let at = 0; at < long + step && !wrong; at += step) {
    const data = new Float32Array(step * 2);
    data.set(left.subarray(at, at + step));
    data.set(right.subarray(at, at + step), step);
    const piece = new AudioData({ format: 'f32-planar', sampleRate: RATE, numberOfFrames: step, numberOfChannels: 2, timestamp: Math.round((at * 1e6) / RATE), data });
    encoder.encode(piece);
    piece.close();
    for (let from = performance.now(), n = bits.length; encoder.encodeQueueSize > 10 && !wrong;) {
      await less(encoder);
      if (bits.length > n) [from, n] = [performance.now(), bits.length];
      else if (performance.now() - from > SILENT) wrong = new Error('the encoder of the sound says nothing');
    }
  }
  if (!wrong) await drained(encoder.flush(), bits).catch((e) => { wrong = e; });
  if (encoder.state !== 'closed') encoder.close();
  if (wrong) throw wrong;
  return { bits, each, rate: RATE, codec: how.codec === 'opus' ? 'opus' : 'aac', about, long };
}

/** A screen slower than this is looked at: is it the film that is being made? ms from picture to picture. */
const SLOW = 24;

/** Whether making a film slows the screen: the usual time from picture to picture with and without it. */
export class Toll {
  private last = 0;
  private usual = { with: 0, without: 0 };
  private count = { with: 0, without: 0 };
  private spent = { with: 0, without: 0 };

  note(making: boolean, now: number): void {
    // One long stop is not yet a slow screen.
    const gap = Math.min(150, now - this.last);
    const first = !this.last || now - this.last > 1000;
    this.last = now;
    if (first) return;
    const k = making ? 'with' : 'without';
    this.spent[k] += gap;
    this.usual[k] += (gap - this.usual[k]) / Math.min(++this.count[k], 25);
  }
  /** Without a measure of the screen alone, it is taken for a fast one. */
  get high(): boolean {
    const { usual } = this;
    return this.sure('with') && usual.with > SLOW && usual.with > 1.25 * (this.sure('without') ? usual.without : 17);
  }
  /** Twenty pictures, or fewer that took long. */
  private sure(k: 'with' | 'without'): boolean {
    return this.count[k] >= 20 || (this.count[k] >= 5 && this.spent[k] > 500);
  }
  /** The screen has been seen without it too, so `high` is no guess. */
  get known(): boolean {
    return this.sure('without');
  }
  /** Another scene: the way there does not count. */
  fresh(): void {
    this.last = 0;
  }
}

/** Finished pictures. They become a file with a sound. */
export type Cut = (heard?: Heard) => File;

/** Takes the pictures of one moment. */
export class Clip {
  readonly canvas = document.createElement('canvas');
  readonly pen = this.canvas.getContext('2d')!;
  private bits: Bit[] = [];
  private about?: VideoDecoderConfig;
  private encoder: VideoEncoder;
  private last = -1;
  /** Pictures so far. */
  taken = 0;
  /** An encoder that broke. The film on the screen knows nothing of it. */
  wrong?: Error;
  /** Somebody waits for it. */
  hurry = false;

  constructor(how: VideoEncoderConfig) {
    [this.canvas.width, this.canvas.height] = [how.width, how.height];
    this.encoder = new VideoEncoder({
      output: (chunk, meta) => { this.about ??= meta?.decoderConfig; this.bits.push(bit(chunk)); },
      error: (e) => { this.wrong = e; },
    });
    this.encoder.configure(how);
  }

  /** Whether the picture `at` seconds into it is wanted. Not when the encoder is behind: the screen never waits for it. */
  wants(at: number): boolean {
    // Half a picture of a fast screen early is on time.
    return !this.wrong && (this.last < 0 || at - this.last > EACH - 0.005) && this.encoder.encodeQueueSize < (this.hurry ? 8 : 3);
  }
  /** What the canvas shows now. */
  take(at: number): void {
    const frame = new VideoFrame(this.canvas, { timestamp: this.last < 0 ? 0 : Math.round(at * 1e6) });
    try { this.encoder.encode(frame, { keyFrame: this.last < 0 }); } catch (e) { this.wrong = e as Error; } finally { frame.close(); }
    this.last = at;
    this.taken++;
  }
  async room(): Promise<void> {
    for (let from = performance.now(), n = this.bits.length; this.encoder.encodeQueueSize > 5 && !this.wrong;) {
      await less(this.encoder);
      if (this.bits.length > n) [from, n] = [performance.now(), this.bits.length];
      else if (performance.now() - from > SILENT) this.wrong = new Error('the encoder says nothing');
    }
  }

  /** The scene is over: our card, and it is a file, with whichever sound. `rest` lets the page draw in between. */
  async end(long: number, card: (pen: CanvasRenderingContext2D, s: number) => void, rest: () => Promise<void>): Promise<Cut> {
    try {
      if (this.wrong) throw this.wrong;
      const { width, height } = this.canvas;
      const last = Object.assign(document.createElement('canvas'), { width, height });
      last.getContext('2d')!.drawImage(this.canvas, 0, 0);
      // A moment that ended a little early on the screen ends here with its last picture.
      const from = Math.max(long, this.last + EACH);
      for (let s = 0; ; s += this.hurry ? EACH * 2 : EACH) {
        if (!this.hurry) await rest();
        await this.room();
        if (this.wrong) throw this.wrong;
        this.pen.drawImage(last, 0, 0);
        card(this.pen, Math.min(s, CARD) / CARD);
        this.take(from + s);
        if (s >= STILL) break;
      }
      await drained(this.encoder.flush(), this.bits);
      if (this.wrong) throw this.wrong;
      if (!this.about?.description) throw new Error('nothing came out of the encoder');
      const film = { bits: this.bits, long: from + CARD, width, height, about: bytes(this.about.description), colours: this.about.colorSpace };
      last.width = 0;
      return (heard) => new File([mp4(film, heard)], 'hungry-totem.mp4', { type: 'video/mp4' });
    } finally { this.drop(); }
  }

  drop(): void {
    if (this.encoder.state !== 'closed') this.encoder.close();
    this.bits = [];
    this.canvas.width = 0;
  }
}
