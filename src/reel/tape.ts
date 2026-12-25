/**
 * Keeps a whole match in memory, small enough for a phone, so that its best moments can be played again.
 *
 * It is given exactly what this browser was told, in the frames of `net/wire.ts`: what was secret during the match is not in it.
 * Who the traitor was comes with the last frames, once the match is over.
 */
import { readSnap, unpackFrame, writeSnap, type Frame, type Info } from '../net/wire';
import { TICK, type GameEvent, type World } from '../sim/game';
import { Track } from './track';

/** What to keep of all that happens: what can be seen or heard again. Nothing said to one player alone. */
const KEPT = new Set<GameEvent['type']>(['sound', 'hook']);
/** Every so many frames stands one that needs no other. */
const RUN = 100;
/** After the end only the boat sails on. */
const AFTER = 4.5;
/** Beyond this many bytes every second frame is left out, and beyond the second number the oldest go. */
const PLENTY = 2.2e6;
const MOST = 2.9e6;
const NOBODY: Info = { world: {}, players: [], items: [], props: [] };

interface Run {
  bytes: Uint8Array;
  /** Where each frame ends in `bytes`, and its time in the match, in seconds. */
  ends: number[];
  times: number[];
  /** From here on a later run knows better: the match went back a little when somebody else took it over. */
  until: number;
  info: Info;
}

export interface Shot {
  time: number;
  world: World;
  events: GameEvent[];
}

export class Tape {
  readonly runs: Run[] = [];
  private old?: Frame;
  private count = 0;
  private last = -1;
  private base = 0;
  private words = '';
  private wordsAt = -9;
  private night = '';
  private info: Info = NOBODY;
  private events: GameEvent[] = [];
  private overAt = 0;
  private odd = false;
  /** Whose eyes it was seen through. */
  me = 0;
  map = -1;
  /** The same laid out, for whoever writes the show. Reading it from the tape takes a slow machine longer than anybody waits. */
  private track?: Track = new Track();

  /** How much memory it takes. */
  get size(): number {
    return this.runs.reduce((n, r) => n + r.bytes.length + r.ends.length * 16 + 200, 0);
  }

  get over(): boolean {
    return this.overAt > 0;
  }

  /** The last seconds are on it too: what is seen of a match when it is over. */
  get whole(): boolean {
    return this.over && this.last >= this.overAt + AFTER - 0.2;
  }

  clear(): void {
    this.runs.length = 0;
    this.old = undefined;
    this.count = this.overAt = this.base = this.total = 0;
    this.last = -1;
    this.words = '';
    this.wordsAt = -9;
    this.events = [];
    this.map = -1;
    this.track = new Track();
  }

  /** The whole match laid out, once. */
  laid(): Track | undefined {
    const track = this.track?.end();
    this.track = undefined;
    track?.lost(this.runs[0]?.times[0] ?? 0);
    return track;
  }

  hear(e: GameEvent): void {
    if (KEPT.has(e.type)) this.events.push(e);
  }

  /** One frame, 20 times a second. `tick` counts sixtieths of a second. */
  take(frame: Frame, info: Info, tick: number, me: number): void {
    // Rounded to a hundredth in the frame. The tick is exact, as long as the match does not stand still.
    const { time: rough, phase, lesson, map } = { ...info.world, ...unpackFrame([frame[0], [], [], []], NOBODY) } as World;
    if (lesson) return;
    if (map !== this.map || me !== this.me || (this.over && phase !== 'over') || rough < this.last - 10) this.clear();
    this.map = map;
    this.me = me;
    let time = this.base + tick * TICK;
    if (Math.abs(time - rough) > 0.02) {
      this.base = rough - tick * TICK;
      time = rough;
    }
    if (phase === 'over') this.overAt ||= time;
    if (this.over && time > this.overAt + AFTER) return;
    if (Math.abs(time - this.last) < 0.005) return;
    // Somebody else runs the match, from a moment ago.
    if (time < this.last) {
      for (const r of this.runs) r.until = Math.min(r.until, time);
      this.old = undefined;
      this.track?.back(time);
    }
    this.last = time;
    this.odd = !this.odd;
    // Too long a match: ten frames a second will do. A frame in which something happened is never left out.
    if (this.odd && !this.events.length && this.total > PLENTY) return;

    // Names and the like hardly ever change, and looking takes longer than the rest. A boar that starts to run cannot wait.
    const night = JSON.stringify([(info.world as Partial<World>).twist, (info.world as Partial<World>).out]) ?? '';
    if (night !== this.night || time > this.wordsAt + 1 || time < this.wordsAt || (this.over && this.overAt === time)) {
      this.wordsAt = time;
      this.night = night;
      const words = JSON.stringify(info);
      if (words !== this.words) {
        this.words = words;
        this.info = JSON.parse(words);
        this.old = undefined;
      }
    }
    let run = this.runs.at(-1);
    if (!run || !this.old || run.ends.length >= RUN) {
      if (run) this.close(run);
      this.old = undefined;
      run = { bytes: new Uint8Array(24000), ends: [], times: [], until: Infinity, info: this.info };
      this.runs.push(run);
      if (this.total > MOST) this.total -= this.runs.shift()!.bytes.length;
    }
    const n = ++this.count;
    const bytes = writeSnap({ match: 1, n, base: n - 1, tick: 0, ack: 0, events: this.events.map((e, i) => ({ n: i + 1, tick: 0, e })) }, frame, this.old);
    // Nobody looks at what lies about.
    const about = { ...this.info, props: [] };
    let world: World | undefined;
    this.track?.see({ time, get world() { return (world ??= { ...unpackFrame(frame, about), hunger: 0 } as World); }, events: this.events });
    this.events = [];
    this.old = frame;
    const from = run.ends.at(-1) ?? 0;
    if (from + bytes.length > run.bytes.length) {
      const more = new Uint8Array((from + bytes.length) * 2);
      more.set(run.bytes);
      run.bytes = more;
    }
    run.bytes.set(bytes, from);
    run.ends.push(from + bytes.length);
    run.times.push(time);
  }
  private total = 0;

  private close(run: Run): void {
    run.bytes = run.bytes.slice(0, run.ends.at(-1) ?? 0);
    this.total += run.bytes.length;
  }

  /** The frames between two times, oldest first, one by one so that whoever asks can take a breath in between. */
  *read(from = -1, to = Infinity): Generator<Shot, void> {
    for (const run of this.runs) {
      const { times, ends, bytes, until, info } = run;
      if (!times.length || times[0] > to || times.at(-1)! < from || times[0] >= until) continue;
      let older = new Map<number, Frame>();
      for (let i = 0; i < times.length; i++) {
        const time = times[i];
        if (time >= until || time > to) break;
        const snap = readSnap(bytes.subarray(i ? ends[i - 1] : 0, ends[i]), 1, older);
        // Cannot happen, and if it does the rest of this run is a gap.
        if (!snap) break;
        older = new Map([[snap.n, snap.frame]]);
        if (time < from) continue;
        // Unpacking is most of the work, so only for those that are looked at.
        let world: World | undefined;
        yield { time, get world() { return (world ??= { ...unpackFrame(snap.frame, info), hunger: 0 } as World); }, events: snap.events.map((e) => e.e) };
      }
    }
  }
}
