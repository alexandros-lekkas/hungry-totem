/**
 * The voices a clip may have in it. They live here, in the memory of this page, and nowhere else: not stored, not sent, not logged.
 *
 * Only what this player heard, each speaker by themselves, and only of those who said yes. The last minute, and a few marked
 * pieces. Whoever takes the yes back, or leaves, takes everything of theirs along. Nothing can be heard before the match is over.
 */

/** So many seconds back, whatever happens. */
export const ROLL = 60;
/** What a mark holds on to, before and after it, and how many there may be. */
export const BEFORE = 12;
export const AFTER = 3;
export const MARKS = 4;
/** Around the words of somebody who said no nothing is given out: they may sit in a friend's microphone. */
const SHY = 0.5;
/** A pause this long, and the next words are a piece of their own. */
const PAUSE = 0.3;
/** As the voice chat does on its way to the speakers. */
const LIFT = 2;

export interface Spoken {
  /** When it began, in seconds of the match. */
  from: number;
  /** For both ears, as loud and from where it was heard. */
  wave: AudioBuffer;
  /** Their seat. */
  who: number;
}
/** The same without a browser. */
export interface Words { from: number; who: number; left: Float32Array<ArrayBuffer>; right: Float32Array<ArrayBuffer> }
interface Bit { peer: string; who: number; at: number; pan: number; wave: Int16Array }

export class Keep {
  /** Of the kept sound. Half of what the browser runs at. */
  rate = 24000;
  /** The match is over and everything is known. */
  open = false;
  private bits: Bit[] = [];
  /** Where each voice goes on, so that its pieces join without a click. */
  private ends = new Map<string, number>();
  private shy: { from: number; to: number }[] = [];
  private marks: { at: number; score: number }[] = [];
  private told = new Set<() => void>();

  /**
   * Called whenever something was taken back. Whoever holds any of it, in a film, a file or a wave, throws all of it away and
   * asks again: what others said meanwhile is gone too.
   */
  follow(f: () => void): () => void {
    this.told.add(f);
    return () => void this.told.delete(f);
  }

  /** The clock of the match, a few times a second. */
  tick(now: number): void {
    const wanted = (from: number, to: number) => to > now - ROLL || this.marks.some((m) => to > m.at - BEFORE && from < m.at + AFTER);
    const old = (b: Bit) => !wanted(b.at, b.at + this.long(b));
    // Marked pieces stand in front, and what lies behind them grows old all the same.
    if (this.bits.some(old)) this.bits = this.bits.filter((b) => !old(b));
    this.shy = this.shy.filter((s) => wanted(s.from, s.to));
  }
  private long(b: Bit): number { return b.wave.length / this.rate; }

  /** Something worth telling happened. */
  mark(at: number, score = 1): void {
    this.marks.push({ at, score });
    if (this.marks.length > MARKS) this.marks.splice(this.marks.indexOf(this.marks.reduce((a, b) => (b.score < a.score ? b : a))), 1);
  }

  /** A piece of a voice as it was heard, a few hundredths of a second long. */
  put(peer: string, who: number, at: number, pan: number, wave: Int16Array): void {
    const end = this.ends.get(peer) ?? -Infinity;
    // The clock of the match goes in small steps. The voice does not.
    if (Math.abs(at - end) < 0.12) at = end;
    // The match stood still, or went back a little: nobody could say where this belongs.
    else if (at < end) return;
    this.ends.set(peer, at + wave.length / this.rate);
    this.bits.push({ peer, who, at, pan, wave });
  }

  /** Somebody who said no is talking. */
  hush(at: number): void {
    const last = this.shy.at(-1);
    if (last && at >= last.from && at - last.to < 2 * SHY) last.to = Math.max(last.to, at);
    else this.shy.push({ from: at, to: at });
  }

  /** Everything of one voice goes, also what is left under a name they had before in the same `seat`. It may also sit in the microphones of friends who heard it, so what they said meanwhile is not given out either. */
  drop(peer: string, seat?: number): void {
    const mine = (b: Bit) => b.peer === peer || b.who === seat;
    this.ends.delete(peer);
    const some = this.bits.some(mine);
    for (const b of this.bits) if (mine(b)) { this.hush(b.at); this.hush(b.at + this.long(b)); }
    this.bits = this.bits.filter((b) => !mine(b));
    if (some) this.tell();
  }
  /** Everything of everybody goes. */
  clear(): void {
    const some = this.bits.length > 0;
    this.bits = [];
    this.shy = [];
    this.marks = [];
    this.ends.clear();
    this.open = false;
    if (some) this.tell();
  }
  tell(): void { for (const f of [...this.told]) f(); }

  /** Numbers kept, for tests and for measuring. */
  get size(): number { return this.bits.reduce((n, b) => n + b.wave.length, 0); }

  /** What was said between two moments, one piece for each time somebody spoke. Nothing before the end. */
  words(from: number, to: number): Words[] {
    if (!this.open) return [];
    const out: Words[] = [];
    const open = new Map<string, { bits: Bit[]; end: number }>();
    const close = (run: { bits: Bit[] }) => out.push(this.join(run.bits));
    for (const b of this.bits) {
      const end = b.at + this.long(b);
      if (b.at < from || end > to || this.shy.some((s) => b.at < s.to + SHY && end > s.from - SHY)) continue;
      const run = open.get(b.peer);
      if (run && b.at - run.end < PAUSE) { run.bits.push(b); run.end = end; continue; }
      if (run) close(run);
      open.set(b.peer, { bits: [b], end });
    }
    for (const run of open.values()) close(run);
    return out.sort((a, b) => a.from - b.from);
  }
  private join(bits: Bit[]): Words {
    const [first] = bits, last = bits.at(-1)!;
    const long = Math.round((last.at - first.at) * this.rate) + last.wave.length;
    const [left, right] = [new Float32Array(long), new Float32Array(long)];
    let { pan } = first;
    for (const b of bits) {
      const at = Math.round((b.at - first.at) * this.rate), n = b.wave.length;
      // From where it came at the piece before to where it comes from now, so that somebody can walk past.
      const side = (p: number) => ((Math.max(-1, Math.min(1, p)) + 1) * Math.PI) / 4;
      const [from, to] = [side(pan), side(b.pan)];
      pan = b.pan;
      for (let i = 0; i < n; i++) {
        const loud = (b.wave[i] / 32767) * LIFT, a = Math.abs(loud), x = from + ((to - from) * i) / n;
        // Too loud bends instead of breaking.
        const v = a < 0.6 ? loud : Math.sign(loud) * (0.6 + 0.4 * Math.tanh((a - 0.6) / 0.4));
        left[at + i] = v * Math.cos(x);
        right[at + i] = v * Math.sin(x);
      }
    }
    const soft = Math.min(Math.round(this.rate * 0.008), long >> 1);
    for (const w of [left, right]) for (let i = 0; i < soft; i++) { w[i] *= i / soft; w[long - 1 - i] *= i / soft; }
    return { from: first.at, who: first.who, left, right };
  }

  /** The same for whoever makes the film. */
  spoken(from: number, to: number): Spoken[] {
    return this.words(from, to).map(({ left, right, ...rest }) => {
      const wave = new AudioBuffer({ length: left.length, numberOfChannels: 2, sampleRate: this.rate });
      wave.copyToChannel(left, 0);
      wave.copyToChannel(right, 1);
      return { ...rest, wave };
    });
  }
}
