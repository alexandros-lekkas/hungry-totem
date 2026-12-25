/**
 * What friends said in a moment: heard while it plays, and in its file only after it was heard here from its beginning to its
 * end. It all stays in the memory of this page. Whoever takes a yes back empties it (src/keep.ts).
 */
import { settings } from '../settings';

export interface Spoken {
  /** When it began, in seconds of the match. */
  from: number;
  /** For both ears, as loud and from where it was heard. */
  wave: AudioBuffer;
  who: number;
}
/** Where in a scene somebody is heard, from which second of what they said, and for how long. */
export interface Place { at: number; skip: number; long: number; said: Spoken }
export interface Scene { long: number; time(u: number): number }

/** The game under a voice. */
const UNDER = 0.45;
const SOFT = 0.03;
/** The screen stood still for so long, ms: nobody can say what was heard meanwhile. */
const STOOD = 600;

/** Slow motion stretches the picture, never a voice: each piece starts where its own instant is on the screen, and goes on at its own speed until the scene ends. */
export function places(scene: Scene, spoken: Spoken[]): Place[] {
  const all: Place[] = [];
  const { long } = scene;
  const [first, last] = [scene.time(0), scene.time(long)];
  for (const said of [...spoken].sort((a, b) => a.from - b.from)) {
    const { duration } = said.wave;
    if (said.from >= last || said.from + duration <= first) continue;
    const skip = Math.max(0, first - said.from);
    let u = 0;
    while (u < long && scene.time(u) < said.from) u += 0.01;
    // Nobody speaks over themselves, even where slow motion holds the next word back.
    const before = all.findLast((p) => p.said.who === said.who);
    const at = Math.max(u, before ? before.at + before.long : 0);
    // Shorter than that, and a slow screen might leap over it.
    if (long - at > 0.15) all.push({ at, skip, long: Math.min(duration - skip, long - at), said });
  }
  return all;
}

/** One voice on its way to `out`, `into` seconds after its start, at `when` of the clock. It comes and goes without a click. */
function say(ctx: BaseAudioContext, out: AudioNode, { skip, long, said }: Place, into: number, when: number, loud: number): { end(): void } {
  const src = new AudioBufferSourceNode(ctx, { buffer: said.wave });
  const gain = new GainNode(ctx, { gain: 0 });
  src.connect(gain).connect(out);
  const rest = long - into;
  const soft = Math.min(SOFT, rest / 3);
  gain.gain.setValueAtTime(0, when);
  gain.gain.linearRampToValueAtTime(loud, when + soft);
  gain.gain.setValueAtTime(loud, when + rest - soft);
  gain.gain.linearRampToValueAtTime(0, when + rest);
  src.onended = () => gain.disconnect();
  src.start(when, skip + into, rest);
  return { end: () => {
    gain.gain.cancelScheduledValues(ctx.currentTime);
    gain.gain.setTargetAtTime(0, ctx.currentTime, 0.015);
    src.stop(ctx.currentTime + 0.08);
  } };
}

/** The sound of the game with the voices over it, for the file. */
export function mixed(game: AudioBuffer, all: Place[]): Promise<AudioBuffer> {
  const ctx = new OfflineAudioContext(2, game.length, game.sampleRate);
  // Two at once, or one who screams, bend instead of breaking.
  const curve = Float32Array.from({ length: 2049 }, (_, i) => { const v = i / 1024 - 1, m = Math.abs(v) * 2; return Math.sign(v) * (m < 0.6 ? m : 0.6 + 0.3 * Math.tanh((m - 0.6) / 0.3)); });
  const bend = new WaveShaperNode(ctx, { curve });
  // The curve knows numbers up to 1, and two voices make more: half goes in, and it gives back the whole.
  const into = new GainNode(ctx, { gain: 0.5 });
  into.connect(bend).connect(ctx.destination);
  const under = new GainNode(ctx, { gain: 1 });
  const src = new AudioBufferSourceNode(ctx, { buffer: game });
  src.connect(under).connect(into);
  src.start();
  // Down at once, up again slowly, and only when nobody speaks any more.
  let quiet = -1;
  for (const { at, long } of [...all].sort((a, b) => a.at - b.at)) {
    if (at > quiet) {
      if (quiet >= 0) under.gain.setTargetAtTime(1, quiet, 0.3);
      under.gain.setTargetAtTime(UNDER, Math.max(0, at - 0.05), 0.04);
    }
    quiet = Math.max(quiet, at + long);
  }
  if (quiet >= 0) under.gain.setTargetAtTime(1, quiet, 0.3);
  for (const p of all) say(ctx, into, p, 0, p.at, 1);
  return ctx.startRendering();
}

/** The way to the speakers, while anything can be heard there (src/audio.ts). */
export interface Speakers { ctx: BaseAudioContext; out: AudioNode }

export class Talk<S extends Scene = Scene> {
  /** Turned off by whoever watches: not heard, and in no file. */
  off = false;
  private lists = new Map<S, Place[]>();
  private through = new Set<S>();
  private now?: S;
  /** The showing on the screen was heard so far, all of it. */
  private whole = false;
  private last = 0;
  private playing = new Map<Place, { end(): void }>();

  constructor(private ask: (from: number, to: number) => Spoken[], private speakers: () => Speakers | undefined, private under: (to: number) => void) {
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.pause(); });
  }

  /** Who says what in it. The same for the ears and for the file. */
  of(scene: S): Place[] {
    let list = this.lists.get(scene);
    if (!list) this.lists.set(scene, (list = places(scene, this.ask(scene.time(0), scene.time(scene.long)))));
    return list;
  }
  /** It was played here from its beginning to its end, and could be heard. */
  heard(scene: S): boolean {
    return this.through.has(scene);
  }

  begin(scene: S): void {
    this.pause();
    this.now = scene;
    this.whole = true;
    this.last = 0;
  }
  /** The screen shows `u` seconds into it. */
  at(scene: S, u: number): void {
    const list = this.of(scene);
    if (!list.length) return;
    const now = performance.now();
    if (this.last && now - this.last > STOOD) this.pause();
    this.last = now;
    const way = this.off || document.hidden || settings.voices === 0 ? undefined : this.speakers();
    if (!way) return this.pause();
    if (scene !== this.now) this.whole = false;
    let some = false;
    for (const p of list) {
      if (u < p.at || u >= p.at + p.long - 0.02) continue;
      some = true;
      if (!this.playing.has(p)) this.playing.set(p, say(way.ctx, way.out, p, u - p.at, way.ctx.currentTime, settings.voices));
    }
    this.under(some ? UNDER : 1);
  }
  /** Silence, in the middle of it: this time does not count. */
  pause(): void {
    this.whole = false;
    this.silent();
  }
  private silent(): void {
    for (const p of this.playing.values()) p.end();
    this.playing.clear();
    this.under(1);
  }
  /** It was on the screen to its end. */
  over(scene: S): void {
    if (this.whole && this.now === scene && this.of(scene).length) this.through.add(scene);
    this.silent();
  }
  /** Somebody took their yes back, or the match is forgotten: nothing of it stays, and nothing counts as heard. */
  forget(): void {
    this.pause();
    this.lists.clear();
    this.through.clear();
  }
}
