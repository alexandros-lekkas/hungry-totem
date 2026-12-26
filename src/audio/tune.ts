/**
 * All the music, as notes on paper. No sound and no clock here: `band.ts` plays it, a test can print it.
 *
 * Everything comes from one six-note call that fits the words "hun-gry to-tem, feed me": two knocks, a jump up, a landing
 * half a step below where it began, and two steps down. That crooked landing (A flat) is the danger note. It is what the
 * rest is about: the stalker only knocks, the chase runs in circles round it, being saved or getting away puts it right (A),
 * and the traitor's win is the only time it sounds pleased with itself.
 * Each part on the boat adds a piece of it, and each killer has his own way of saying it: the Fisherman drags it, the Clown
 * skips through it, the Hermit only has the rhythm, the Junkman cannot get it started.
 *
 * Seven steps to a bar, 2 + 2 + 3, so it always limps. The game asks for one step at a time, so the music can turn on the next step.
 */
import type { Rng } from './dsp';

export interface FluteLine { step: number; slow?: number; notes: [at: number, note: number, long: number, strong?: number][] }
export type Layer = 'drum' | 'low' | 'wood' | 'flute' | 'choir' | 'other' | 'air' | 'heart';
export type Killer = 'fisherman' | 'clown' | 'hermit' | 'junkman';
export interface Note {
  play: string;
  /** Which note, for instruments that have several. */
  note?: number;
  /** Seconds after the start of the step. */
  wait: number;
  gain: number;
  layer: Layer;
  /** Damped after this many seconds. When it is fast, long tails are only mud, and work for a phone. */
  ring?: number;
}
export interface Step { seconds: number; notes: Note[]; /** Layers to end now, in the middle of whatever they were saying. */ cut?: Layer[]; /** The mist, 0 to 1, and how wrong it is. */ fog: number; bad: number }
export interface Mood {
  place: 'silent' | 'menu' | 'match' | 'boat';
  /** The killer: 0 far, 1 beside you. */
  near: number;
  /** Running for your life, 0 to 1. */
  hot: number;
  /** Seconds until the boat goes. */
  left: number;
  /** A friend is speaking. */
  talk: boolean;
  blood: boolean;
  /** Down or dead: the band thins out. */
  gone: boolean;
  /** You are the killer, and `near` is how close they are. */
  hunter: boolean;
  killer?: Killer;
  /** In a barrel, a bush, a locker. */
  hidden?: boolean;
  /** Nobody else within shouting distance. */
  alone?: boolean;
  /** By the fire, and he is not about. */
  camp?: boolean;
  /** How much of the boat is there, 0 to 1. */
  fitted?: number;
  /** How far the engine has been cranked, 0 to 1. */
  engine?: number;
}
export type Sting = 'caught' | 'saved' | 'betrayed' | 'fed' | 'fitted' | 'moon';
const RANK: Record<Sting, number> = { caught: 3, betrayed: 2, saved: 1, fitted: 1, moon: 1, fed: 0 };
export type Ending = 'escaped' | 'killed' | 'traitor' | 'hunter';

/** Seconds a step lasts when nothing is wrong, and when everything is. */
const CALM = 0.285;
const CREEP = 0.205;
const RUN = 0.158;

/** What each place needs to sound as loud as it should. */
const LOUD: Record<Mood['place'], number> = { silent: 1, menu: 1.3, match: 0.92, boat: 0.98 };

export type Tune = [at: number, note: number, long: number, strong?: number][];
/** Eight bars. The first is the call. The last leaves room for two taps on a log. */
export const TUNE: Tune = [
  [0, 57, 1, 0.8], [1, 57, 1, 0.9], [2, 62, 2, 1.1], [4, 56, 3], [7, 55, 2, 0.8], [9, 53, 2, 0.75],
  [14, 57, 1, 0.8], [15, 57, 1, 0.9], [16, 62, 2, 1.1], [18, 56, 3], [21, 53, 1, 0.8], [22, 52, 1, 0.75], [23, 50, 5, 0.95],
  [28, 57, 1, 0.8], [29, 57, 1, 0.9], [30, 62, 2, 1.1], [32, 63, 3, 1.1], [35, 62, 2, 0.95], [37, 58, 2, 0.85], [39, 56, 3, 0.95],
  [42, 55, 1, 0.85], [43, 53, 1, 0.8], [44, 52, 2, 0.85], [46, 49, 3, 0.95], [49, 50, 4, 1],
];
const TUNE_ROOTS = [38, 38, 38, 38, 39, 34, 33, 38];
/** The answer, for the flute. Its harmony makes the crooked note belong for a moment. */
const SONG_ROOTS = [38, 41, 34, 33, 38, 34, 33, 38];
/** Middle notes for each root: what the soft wood plays on the off steps. */
const INNER: Record<number, [number, number]> = { 38: [45, 50], 39: [46, 51], 34: [46, 50], 33: [45, 49], 41: [48, 53] };

/** The call on its own, low, for the choir of stones. */
const CALL: Tune = [[0, 45, 1, 0.85], [1, 45, 1, 0.95], [2, 50, 2, 1.1], [4, 44, 3, 1]];
/** What the choir sings with words, each in one breath. */
export const CHANTS: Record<string, FluteLine> = {
  call: { step: CALM, notes: [[0, 45, 0.9, 0.8], [1, 45, 1, 0.9], [2, 50, 2, 1.05], [4, 44, 5, 0.95]] },
  feed: { step: CALM, notes: [[0, 45, 0.9, 0.8], [1, 45, 1, 0.9], [2, 50, 2, 1.05], [4, 44, 2.8, 0.95], [7, 43, 2, 0.85], [9, 41, 5, 0.8]] },
  lost: { step: 0.46, slow: 0.07, notes: [[0, 45, 0.9, 0.7], [1.1, 45, 0.9, 0.75], [2, 50, 2, 0.9], [4, 44, 4.6, 0.85], [9, 43, 2, 0.7], [11, 41, 6, 0.65]] },
  home: { step: 0.19, notes: [[0, 45, 0.9, 0.8], [1, 45, 1, 0.9], [2, 50, 2, 1.05], [4, 45, 2.9, 1], [7, 43, 2, 0.9], [9, 42, 5, 0.95]] },
};

/** How each killer says it, over two bars, and the drums he walks and runs to. */
const THEIRS: Record<Killer, { play: string; ring: number; creep: string[]; run: string[]; stalk: Tune; chase: Tune }> = {
  // Heave, and heave. Two heavy feet, and the bag wheezes between them.
  fisherman: { play: 'squeeze', ring: 1.1, creep: ['D...D..', 'D...Dl.', 'D..lD..'], run: ['D.lsD.s', 'D.lmD.s', 'DllsD.m'], stalk: [[0, 45, 2, 0.9], [2, 50, 4, 1], [7, 44, 5, 1.1]], chase: [[0, 50, 3], [4, 56, 2, 1.1], [7, 50, 1, 0.8], [8, 51, 1, 0.9], [9, 50, 2], [11, 44, 3, 1.1]] },
  // A waltz that has lost a step, much too cheerful.
  clown: { play: 'organ', ring: 0.16, creep: ['d.sL.s.', 'd.ss.s.', 'D.s.is.'], run: ['DsiLsis', 'DisLiss', 'DsiDsis'], stalk: [[0, 69, 1], [1, 69, 1], [2, 74, 1, 1.1], [4, 68, 1, 1.1], [5, 68, 1, 0.5], [7, 62, 1, 0.8], [8, 68, 1, 0.5], [9, 68, 1, 0.5], [11, 61, 1, 0.8], [12, 67, 1, 0.5], [13, 67, 1, 0.5]], chase: [[0, 74, 1, 1.1], [1, 73, 1, 0.8], [2, 74, 1], [3, 73, 1, 0.8], [4, 68, 2, 1.1], [7, 69, 1], [8, 68, 1, 0.8], [9, 69, 1], [10, 68, 1, 0.8], [11, 62, 2, 1.1]] },
  // Knock, knock. You wait for the third one.
  hermit: { play: 'bone', ring: 0.4, creep: ['D......', 'D.....o', 'D..o...'], run: ['Do.oLoo', 'DooiLo.', 'D.ooLoi'], stalk: [[0, 57, 1, 1], [1, 57, 1, 1.1], [10, 56, 1, 1.25]], chase: [[0, 57, 1], [1, 57, 1], [2, 62, 1, 1.1], [4, 56, 1, 1.1], [5, 56, 1, 0.6], [6, 56, 1, 0.6], [7, 57, 1], [8, 57, 1], [9, 62, 1, 1.1], [10, 63, 1], [11, 56, 1, 1.1], [13, 56, 1, 0.6]] },
  // Boot, pail, boot, pail. It turns over, and over, and catches on the wrong note.
  junkman: { play: 'iron', ring: 0.45, creep: ['D..i...', 'D..iD..', 'D..iD.o'], run: ['D.iD.is', 'DsiD.io', 'D.iL.is'], stalk: [[0, 50, 1, 0.9], [1, 50, 1, 1], [2, 50, 1, 0.8], [4, 50, 1, 0.65], [7, 50, 1, 0.9], [8, 50, 1, 1], [9, 51, 1, 0.9], [10, 56, 2, 1.2]], chase: [[0, 50, 1, 1.1], [1, 50, 1, 0.7], [2, 57, 1], [3, 50, 1, 0.7], [4, 56, 2, 1.1], [6, 50, 1, 0.7], [7, 50, 1, 1.1], [8, 50, 1, 0.7], [9, 58, 1], [10, 57, 1, 0.9], [11, 56, 2, 1.15], [13, 50, 1, 0.7]] },
};

export const FLUTES: Record<string, FluteLine> = {
  song: { step: CALM, notes: [[0, 65, 4, 0.9], [4, 64, 3, 0.85], [7, 62, 4, 0.85], [11, 57, 3, 0.7], [14, 58, 4, 0.85], [18, 56, 3, 0.85], [21, 57, 6, 0.8]] },
  back: { step: CALM, notes: [[0, 62, 4, 0.8], [4, 65, 3, 0.9], [7, 68, 4, 1], [11, 65, 3, 0.85], [14, 67, 2, 0.9], [16, 64, 2, 0.8], [18, 61, 3, 0.85], [21, 62, 6, 0.8]] },
  call: { step: CALM, notes: [[0, 57, 1, 0.8], [1.08, 57, 0.92, 0.9], [2, 62, 2, 1], [4, 56, 6, 0.85]] },
  sigh: { step: CALM, notes: [[0, 67, 2, 0.75], [2, 65, 5, 0.65]] },
  mist: { step: CALM * 1.1, notes: [[0, 65, 4, 0.7], [4, 64, 3, 0.65], [7, 62, 8, 0.7]] },
  ask: { step: CALM * 1.1, notes: [[0, 57, 3, 0.65], [3, 62, 2, 0.75], [5, 63, 8, 0.7]] },
  moan: { step: CALM * 1.1, slow: 0.03, notes: [[0, 62, 5, 0.75], [5, 56, 9, 0.7]] },
  hold: { step: 0.2, notes: [[0, 69, 6, 1]] },
  cry: { step: RUN, notes: [[0, 74, 1, 0.9], [1, 75, 1, 1], [2, 74, 1, 1], [3, 68, 5, 1.1]] },
  lost: { step: 0.46, slow: 0.05, notes: [[0, 57, 1, 0.7], [1.1, 57, 0.9, 0.75], [2, 62, 2, 0.85], [4, 56, 4, 0.8], [9, 55, 2, 0.65], [11, 53, 2, 0.6], [13, 52, 6, 0.6]] },
  free: { step: 0.19, notes: [[0, 69, 1, 0.9], [1.08, 69, 0.92, 0.95], [2, 74, 2, 1], [4, 69, 3, 0.95], [7, 67, 2, 0.85], [9, 66, 5, 0.85], [14, 69, 1, 0.9], [15.08, 69, 0.92, 0.95], [16, 74, 2, 1], [18, 78, 3, 1.05], [21, 76, 2, 0.95], [23, 73, 2, 0.9], [25, 74, 9, 0.95]] },
  sly: { step: 0.22, notes: [[0, 62, 1, 0.8], [1, 63, 1, 0.8], [2, 62, 1, 0.8], [3, 61, 1, 0.8], [4, 62, 5, 0.85]] },
};

/** One bar of drums: d deep, l low, m middle, s slap, o low log, i high log, x seeds. A capital is an accent, a dot is nothing. */
const HUSHED = ['d...m..', 'd...o..', 'D...m.i', 'd..om..', 'd...m.o'];
const CREEPING = ['D...l..', 'D...l.m', 'D..mL..', 'D.o.L..', 'D...l.i'];
const RUNNING = ['Ds.mLs.', 'DssmLsm', 'D.mmLms', 'DsmdLsm', 'D.smL.s'];
const FILLS = ['Dmmslls', 'DlmsLms', 'DiomioL'];
/** Seven notes round and round the call. A dot is a breath. */
const RIFFS: (number | 0)[][] = [
  [57, 57, 62, 0, 56, 0, 55], [57, 57, 62, 0, 56, 55, 53], [62, 0, 61, 62, 56, 0, 57], [57, 57, 62, 62, 56, 0, 0], [50, 53, 56, 57, 56, 53, 51],
];
const HITS: Record<string, [string, number]> = { d: ['skin-deep', 0.8], l: ['skin-low', 0.7], m: ['skin-mid', 0.42], s: ['slap', 0.3], o: ['log-low', 0.36], i: ['log-high', 0.32], x: ['seeds', 0.3] };

interface Cue { at: number; note: Note }

export class Tunesmith {
  private n = 0;
  private bar = 0;
  private place: Mood['place'] = 'silent';
  /** What the menu, or the walk, is in the middle of. */
  private part = '';
  private partBar = 0;
  private parts: string[] = [];
  private restBars = 2;
  private long = CALM;
  private pattern = '';
  private riff = RIFFS[0];
  private chaseBar = 0;
  private wasHot = false;
  private boat = { steps: 0, k: 0 };
  /** Things already promised, in seconds from now. */
  private cues: Cue[] = [];
  /** Seconds in which everything else keeps out of the way. */
  private aside = 0;
  /** The sting that is playing or about to. */
  private what?: Sting;
  private ending = 0;
  /** The escape has the whole band at once, so it is held back a little to match the other endings. */
  private proud = 1;
  private fog = 0;
  private seen = 0;
  private hid = false;
  /** Steps of held breath still to come, and whether he has to go away before the next one. */
  private breath = 0;
  private spent = false;
  /** On the boat: he is too close for a tune. */
  private pressed = false;
  /** Seconds since the moon rose, and what they and the engine come to, 0 to 1. */
  private moonlit = 0;
  private act = 0;
  /** When each calm part was last heard. It outlives the match, so four rounds do not begin alike. */
  private heard: Record<string, number> = {};
  private turn = 0;

  constructor(private rng: Rng) {}

  private chance(p: number): boolean { return this.rng() < p; }
  private pick<T>(list: readonly T[], but?: T): T {
    const v = list[Math.floor(this.rng() * list.length)];
    return v === but && list.length > 1 ? list[(list.indexOf(v) + 1) % list.length] : v;
  }

  /** One of the three that have been away longest. */
  private fresh(list: readonly string[]): string {
    const old = [...list].sort((a, b) => (this.heard[a] ?? 0) - (this.heard[b] ?? 0)).slice(0, 3);
    const part = this.pick(old);
    this.heard[part] = ++this.turn;
    return part;
  }

  /** Seconds of a sting still to come. */
  get owed(): number { return this.aside; }

  /** The next step. */
  next(mood: Mood): Step {
    const out: Step = { seconds: CALM, notes: [], fog: 0, bad: 0 };
    if (mood.place !== this.place) this.enter(mood, out);
    const busy = this.aside > 0;
    if (this.ending > 0) this.long = CALM;
    else if (this.place === 'menu') this.menu(out);
    else if (this.place === 'match') this.match(mood, out, busy);
    else if (this.place === 'boat') this.sail(mood, out, busy);
    out.seconds = this.long;
    if (busy || this.ending > 0) out.fog *= 0.5;
    if (this.long < 0.24) for (const m of out.notes) if (!m.ring && !['flute', 'choir', 'heart'].includes(m.layer) && m.play !== 'shell') m.ring = Math.max(0.35, this.long * 3.5);

    // Stings and endings are written in seconds, and drop into whichever step they fall in.
    const rest: Cue[] = [];
    for (const c of this.cues) {
      if (c.at < this.long) out.notes.push({ ...c.note, wait: c.at });
      else rest.push({ at: c.at - this.long, note: c.note });
    }
    this.cues = rest;
    this.aside = Math.max(0, this.aside - this.long);
    this.ending = Math.max(0, this.ending - this.long);
    if (++this.n === 7) { this.n = 0; this.bar++; this.partBar++; }
    // Nobody in this band plays exactly on the beat, or exactly as loud twice. The logs are the laziest.
    for (const m of out.notes) {
      m.wait = Math.max(0, m.wait + this.rng() * 0.012 + (m.play.startsWith('log') ? 0.014 : 0));
      m.gain *= 0.9 + 0.2 * this.rng();
    }
    const size = this.ending > 0 ? 1.25 * this.proud : this.aside > 0 ? 1.25 : LOUD[this.place];
    for (const m of out.notes) if (m.layer !== 'heart') m.gain *= size;
    out.notes = out.notes.filter((m) => m.gain > 0.012);
    return out;
  }

  private enter(mood: Mood, out: Step): void {
    const from = this.place;
    this.place = mood.place;
    this.n = this.partBar = this.bar = 0;
    this.part = '';
    this.parts = [];
    this.restBars = 5;
    this.wasHot = false;
    out.cut = ['flute'];
    this.breath = 0;
    this.spent = this.pressed = false;
    this.moonlit = this.act = 0;
    if (mood.place === 'boat') {
      const bars = Math.max(2, Math.round(mood.left / 1.5));
      this.boat = { steps: bars * 7, k: 0 };
      this.aside = 0;
    }
    if (mood.place === 'menu' || mood.place === 'silent') this.long = CALM;
    if (mood.place === 'match' && from !== 'boat') { this.cues = []; this.aside = this.ending = 0; this.seen = 0; }
    // What was promised is off, but not the ending, which begins in the same breath as the silence.
    if (mood.place === 'silent' && this.ending <= 0) this.cues = [];
  }

  // --- Small helpers: each adds something to this step ---

  private put(out: Step, layer: Layer, play: string, gain: number, note?: number, wait = 0): void {
    out.notes.push({ play, note, gain, layer, wait });
  }
  private drums(out: Step, bar: string, gain: number): void {
    const c = bar[this.n];
    const hit = HITS[c?.toLowerCase()];
    if (hit) this.put(out, 'drum', hit[0], hit[1] * gain * (c === c.toUpperCase() ? 1.25 : 1));
  }
  /** Plays whatever a tune has on this step. Long notes may be rolled, as on a real marimba. */
  private sing(out: Step, tune: Tune, at: number, gain: number, up = 0, roll = 0): void {
    for (const [when, note, long, strong = 1] of tune) {
      if (when === at) {
        this.put(out, 'wood', 'wood', gain * strong, note + up);
        // An octave of soft piano on top. A phone or a laptop plays little below it, and this is what one hums.
        this.put(out, 'wood', 'tine', gain * strong * (up < 0 ? 0.36 : 0.5), note + up + 12);
      }
      else if (roll && long >= 3 && at > when && at < when + long) for (const w of [0, 0.5]) this.put(out, 'wood', 'wood', gain * strong * roll * (0.5 - 0.08 * (at - when)), note + up, w * this.long);
    }
  }
  /** The same for any other instrument that has single notes. */
  private say(out: Step, layer: Layer, play: string, tune: Tune, at: number, gain: number, up = 0, ring?: number): void {
    for (const [when, note, long, strong = 1] of tune) if (when === at) out.notes.push({ play, note: note + up, gain: gain * strong, layer, wait: 0, ring: ring ? ring * (ring < 0.3 ? 1 : long / 2) : undefined });
  }
  private pluck(out: Step, root: number, gain: number, fifth = true): void {
    if (this.n === 0) this.put(out, 'low', 'bass', gain, root);
    if (this.n === 4 && fifth) this.put(out, 'low', 'bass', gain * 0.62, root === 38 && this.chance(0.3) ? 32 : root < 36 ? root + 12 : root - 5);
  }
  private inner(out: Step, root: number, gain: number): void {
    const pair = INNER[root] ?? INNER[38];
    if (this.n === 2 || this.n === 5) this.put(out, 'wood', 'wood', gain, pair[this.n === 2 ? 0 : 1]);
    if (this.n === 6 && this.chance(0.35)) this.put(out, 'wood', 'wood', gain * 0.7, pair[0]);
  }
  /** The two taps that end a sentence. Wink. */
  private taps(out: Step): void {
    if (this.n === 5) this.put(out, 'drum', 'log-high', 0.34);
    if (this.n === 6) this.put(out, 'drum', 'log-low', 0.42);
  }

  // --- The menu: about two and a half minutes before it starts over, and then it is not quite the same ---

  private menu(out: Step): void {
    const length: Record<string, number> = { open: 4, tune: 8, answer: 8, song: 8, deep: 8, both: 8, rest: 3, still: 4 };
    if (this.n === 0 && (!this.part || this.partBar >= length[this.part])) {
      if (!this.parts.length) {
        this.parts = this.seen++ ? ['rest', this.pick(['deep', 'tune']), 'rest', 'song', this.pick(['answer', 'both']), 'still', 'song', this.pick(['deep', 'answer']), 'rest', 'both', 'still']
          : ['open', 'tune', 'rest', 'answer', 'song', 'still', 'deep', 'rest', 'song', 'both', 'still'];
      }
      this.part = this.parts.shift()!;
      this.partBar = 0;
      this.pattern = this.pick(HUSHED);
    }
    this.long = CALM;
    if (this.n === 0 && this.chance(0.5)) this.pattern = this.pick(HUSHED, this.pattern);
    const bar = this.partBar;
    const at = bar * 7 + this.n;
    const { part } = this;
    // The mist holds the pieces together: the less there is of anything else, the more of it.
    out.fog = part === 'deep' ? 0.6 : part === 'still' ? 2 : part === 'rest' ? 2.3 : part === 'open' ? 1.6 : 1;
    if (part === 'open') {
      // A soft piano says it, and out of the dark the stones say it back.
      if (bar === 0 && this.n === 0) this.put(out, 'drum', 'skin-deep', 0.5);
      if (bar < 2) { this.say(out, 'wood', 'tine', TUNE, at, 0.4); this.say(out, 'wood', 'tine', TUNE, at, 0.5, 12); }
      if (at === 14) this.put(out, 'choir', 'choir-call', 0.6);
      if (bar > 1) this.drums(out, 'd...m..', 0.3 + 0.1 * bar);
      if (bar === 3) this.taps(out);
      return;
    }
    if (part === 'still') {
      if (at === 9) this.put(out, 'flute', this.pick(['flute-ask', 'flute-moan', 'flute-mist']), 0.5);
      if (at === 0 && this.seen > 1) this.say(out, 'wood', 'tine', [[0, 57, 1]], 0, 0.3);
      if (bar === 0 && this.n === 0) this.put(out, 'drum', 'skin-deep', 0.45);
      if (bar === 3) this.taps(out);
      return;
    }
    if (part === 'rest') {
      this.drums(out, bar === 1 ? 'd..o...' : 'd...m..', 0.5);
      // Two notes of it stay in the air.
      this.say(out, 'wood', 'tine', [[4, 74, 3], [9, 69, 5]], at, 0.26);
      if (bar === 2) this.taps(out);
      return;
    }
    if (part === 'song') {
      const root = SONG_ROOTS[bar];
      if (at === 0) this.put(out, 'flute', 'flute-song', 0.72);
      if (at === 28) this.put(out, 'flute', 'flute-back', 0.72);
      this.pluck(out, root, 0.5, bar % 2 === 1);
      this.inner(out, root, 0.3);
      if (bar % 2 === 0) this.drums(out, 'd......', 0.55);
      if (bar === 7) this.taps(out);
      return;
    }
    // Tune, answer, deep, both.
    const root = TUNE_ROOTS[bar];
    this.sing(out, TUNE, at, part === 'deep' ? 0.85 : 0.74, part === 'deep' ? -12 : 0, part === 'tune' && this.seen < 2 ? 0 : 0.42);
    if (part === 'both') this.say(out, 'wood', 'tine', TUNE, at, 0.24, 24);
    // The piano an octave up, so a small speaker has the tune as well.
    else this.say(out, 'wood', 'tine', TUNE, at, part === 'deep' ? 0.22 : bar < 4 && part === 'tune' ? 0.24 : 0.36, 12);
    // The stones join in on the words, and on nothing else.
    if ((part === 'both' || part === 'deep') && (at === 0 || at === 28)) this.put(out, 'choir', at ? 'choir-call' : 'choir-feed', part === 'deep' ? 0.5 : 0.42);
    this.pluck(out, root, part === 'deep' ? 0.34 : 0.52, part !== 'tune' || bar > 3);
    if (part !== 'deep') this.inner(out, root, part === 'tune' && bar < 4 ? 0.1 : 0.22);
    if (part !== 'tune' || bar > 1) this.drums(out, bar % 4 === 3 ? 'd...m.l' : this.pattern, part === 'deep' ? 0.85 : 0.6);
    if (part === 'answer' && (at === 9 || at === 23)) this.put(out, 'flute', 'flute-sigh', 0.36);
    if (part === 'deep' && at === 7) this.put(out, 'flute', 'flute-sigh', 0.34);
    if (part !== 'deep' && this.n % 2 === 0 && bar > 3) this.put(out, 'drum', 'seeds', part === 'both' ? 0.15 : 0.08);
    if (part === 'deep' && bar === 3 && this.n === 4) this.put(out, 'drum', 'scrape', 0.2);
    if (bar === 7) this.taps(out);
  }

  // --- The match: mostly nothing, until somebody is behind you ---

  private match(mood: Mood, out: Step, busy: boolean): void {
    const { near, hot, talk, blood, gone } = mood;
    this.moonlit = blood ? this.moonlit + this.long : 0;
    // Most of it in the first minute; whoever cranks the engine brings the rest.
    this.act = blood ? Math.min(1, 0.75 * (1 - Math.exp(-this.moonlit / 40)) + 0.5 * (mood.engine ?? 0)) : 0;
    const goal = hot > 0.25 ? RUN + (1 - near) * 0.014 : near > 0.12 ? CALM - (CALM - CREEP) * Math.min(1, near * 1.15) : CALM * (blood ? 1.08 - 0.2 * this.act : 1);
    // It may leap into a run, but it takes a while to calm down.
    this.long += (goal - this.long) * (goal < this.long ? (hot > 0.25 ? 0.6 : 0.2) : 0.09);
    out.bad = blood ? 1 : Math.min(1, near * 1.6);
    this.fog += ((near > 0.12 ? 0.25 + 0.4 * near : this.part === 'air' ? 0.6 : 0) - this.fog) * 0.06;
    out.fog = Math.max(blood ? 0.9 : 0, this.fog) * (hot > 0.4 ? 0.4 : 1);

    if (!!mood.hidden !== this.hid) {
      this.hid = !!mood.hidden;
      // The lid closes, and the band with it.
      if (this.hid) { out.cut = ['flute', 'choir', 'wood', 'low', 'drum', 'other']; this.part = ''; this.n = this.bar = 0; }
    }
    const chased = hot > 0.25 && !this.hid;
    if (chased !== this.wasHot) {
      this.wasHot = chased;
      this.chaseBar = 0;
      if (chased) {
        // It starts on the spot, wherever the bar was.
        this.n = 0;
        out.cut = ['flute', 'choir', 'other'];
        this.pattern = this.pick(mood.killer ? THEIRS[mood.killer].run : RUNNING);
        this.riff = this.pick(RIFFS);
      }
    }
    if (near > 0 && !gone && !mood.hunter && (this.n === 0 || this.n === 4)) this.put(out, 'heart', 'heart', (0.35 + 0.65 * near) * (1 - 0.4 * hot) * (this.n ? 0.8 : 1));
    // He has come close and has not seen you yet, or so you hope. The band stops dead, and there are only his boots and your heart.
    if (near < 0.3) this.spent = false;
    else if (near > 0.55 && !this.spent && !mood.hunter && !this.hid && !gone && !busy) {
      this.spent = true;
      // Not every time, and never equally long, or it would be a signal and not a fright.
      if (!chased && this.chance(0.8)) { this.breath = 11 + Math.floor(this.rng() * 9); out.cut = ['flute', 'choir', 'wood', 'low', 'drum', 'other']; }
    }
    if (chased || this.hid || gone) this.breath = 0;
    if (this.breath > 0) { this.breath--; this.part = ''; this.fog *= 0.8; out.fog *= 0.3; if (!this.breath) this.bar = 0; return; }
    if (busy || gone) return;
    if (mood.hunter) { if (near > 0.05) this.prowl(out, near, mood.killer); else this.roam(out, mood); return; }
    if (this.hid) this.hide(out, near);
    else if (chased) this.chase(out, near, hot, mood.killer);
    else if (near > 0.12) this.stalk(out, near, talk, mood.killer);
    else this.roam(out, mood);
  }

  /** You hold your breath, and so does the band. Two notes on a thumb piano, and the third does not come. */
  private hide(out: Step, near: number): void {
    const { n, bar } = this;
    // He is right outside: nothing at all but your heart.
    if (near > 0.62 || bar < 1) return;
    const away = near < 0.15;
    if (bar % 2) this.say(out, 'wood', 'tine', away ? [[0, 57, 1], [1, 57, 1], [2, 62, 2], [4, 57, 3]] : [[0, 57, 1], [1, 57, 1]], n, away ? 0.2 : 0.15, 12);
    if (!away && bar % 4 === 2 && n === 0) this.put(out, 'choir', 'stone', 0.13, 44);
  }

  /** A few notes, then twenty to fifty seconds of the island on its own. */
  private roam(out: Step, { talk, blood, alone, camp, fitted = 0 }: Mood): void {
    if (blood) this.rise(out, talk);
    if (this.n !== 0 && !this.part) return;
    if (this.n === 0 && !this.part) {
      if (--this.restBars > 0 || talk) return;
      // With friends about it is wood and tines. Alone, it is breath and stone.
      this.part = camp ? 'camp' : this.fresh(blood ? ['stones', 'air', 'low', 'toll', 'drip'] : alone ? ['air', 'stones', 'low', 'knock', 'drip', 'sway', 'far'] : ['hum', 'tines', 'air', 'taps', 'knock', 'stones', 'answer', 'sway']);
      this.partBar = 0;
    }
    const bar = this.partBar;
    const at = bar * 7 + this.n;
    const { part } = this;
    const loud = blood ? 1.15 : 1;
    if (part === 'air') {
      if (at === 3) this.put(out, 'flute', blood ? 'flute-moan' : this.pick(['flute-mist', 'flute-ask', 'flute-moan', 'flute-call']), 0.27 * loud);
      if (at === 0) this.put(out, 'drum', 'skin-deep', 0.22);
    }
    if (part === 'knock') {
      if (at === 0 || at === 1) this.put(out, 'wood', 'wood', 0.24, 57);
      if (at === 2 && this.chance(0.5)) this.put(out, 'wood', 'wood', 0.26, 62);
      if (at === 11) this.put(out, 'wood', 'wood', 0.24 * loud, 56);
    }
    if (part === 'hum') {
      // The tune down in the low wood, as far as anybody knows it: every part on the boat adds a bar.
      if (bar < 1 + Math.round(3 * fitted)) this.sing(out, TUNE, at, 0.24 * loud, -12);
      if (at === 0 || at === 7) this.put(out, 'low', 'bass', 0.16, 38);
    }
    if (part === 'tines' && bar < 2) this.say(out, 'wood', 'tine', TUNE, (this.restBars & 1 ? 0 : 14) + at, 0.2, 12);
    if (part === 'stones') {
      if (at === 0) this.put(out, 'choir', 'choir-call', 0.26 * loud);
      if (at === 0) this.put(out, 'drum', 'skin-deep', 0.2);
      if (at === 18) this.put(out, 'drum', 'log-low', 0.2);
    }
    if (part === 'camp') {
      // By the fire it is almost a lullaby.
      if (bar < 2) { this.say(out, 'wood', 'tine', TUNE, at, 0.26); this.say(out, 'wood', 'tine', TUNE, at, 0.26, 12); this.inner(out, 38, 0.12); }
      if (at === 0 || at === 7) this.put(out, 'low', 'bass', 0.24, 38);
      if (at === 14) this.put(out, 'choir', 'choir-call', 0.24);
      if (bar === 3) this.taps(out);
    }
    // The second half of the tune, which the first half only asked for.
    if (part === 'answer' && bar < 2) this.sing(out, TUNE, 28 + at, 0.22, -12);
    // Water off a leaf.
    if (part === 'drip') this.say(out, 'wood', 'tine', [[0, 74, 2], [4, 69, 2], [11, 68, 3], [18, 62, 4]], at, 0.2 * loud);
    // A boat at its rope.
    if (part === 'sway') {
      this.say(out, 'low', 'bass', [[0, 38, 4], [4, 45, 3, 0.7], [14, 34, 4], [18, 45, 3, 0.7]], at, 0.24);
      if (bar % 2 === 0) this.inner(out, bar ? 34 : 38, 0.1);
    }
    // Somebody far off knocks the call on a log, and somebody else has heard it.
    if (part === 'far') {
      if (at === 0 || at === 1 || at === 4) this.put(out, 'drum', 'log-high', 0.24);
      if (at === 15 || at === 16 || at === 19) this.put(out, 'drum', 'log-low', 0.18);
    }
    if (part === 'toll') this.say(out, 'low', 'shell', [[0, 44, 7], [14, 38, 7, 0.8]], at, 0.2);
    if (part === 'taps') {
      if (bar === 0) this.drums(out, 'o......', 0.5);
      if (bar === 1) this.taps(out);
      if (at === 21) this.put(out, 'drum', 'skin-low', 0.2);
    }
    if (part === 'low') {
      if (at === 0) this.put(out, 'low', 'bass', 0.3, 38);
      if (at === 4) this.put(out, 'low', 'bass', 0.24, blood ? 39 : 32);
      if (at === 14) this.put(out, 'low', 'bass', 0.26, 38);
    }
    if (bar >= 3 && this.n === 6) { this.part = ''; this.restBars = (blood ? 4 : part === 'camp' ? 5 : 9) + Math.floor(this.rng() * (blood || part === 'camp' ? 8 : 16)); }
  }

  /** Under the moon something walks towards you that is not him. Every bar in four, then every other, then all but one, and the call never gets to its last note: that is for the boat. */
  private rise(out: Step, talk: boolean): void {
    const { n, bar, act } = this;
    if (act < 0.3 ? bar % 4 : act < 0.5 ? bar % 2 : bar % 4 === 3) return;
    const loud = (0.16 + 0.5 * act) * (talk ? 0.5 : 1);
    if (n === 0 || n === 4) this.put(out, 'drum', n ? 'skin-low' : 'skin-deep', loud * (n ? 0.7 : 1));
    if (act > 0.35 && (n === 0 || n === 4)) this.put(out, 'low', 'bass', loud * 0.85, n ? 39 : 38);
    if (talk) return;
    if (act > 0.45 && n === 6) this.put(out, 'drum', 'skin-mid', loud * 0.5);
    if (act > 0.7 && n % 2 === 1) this.put(out, 'drum', 'seeds', loud * 0.35);
    if (act > 0.55 && bar % 4 === 2 && !this.part && n < Math.min(3, 1 + Math.floor((act - 0.55) * 8))) this.sing(out, TUNE, n, loud * 0.6, -12);
  }

  /** It only knocks. The rest of the call is held back until there is nowhere left to go. */
  private stalk(out: Step, near: number, talk: boolean, killer?: Killer): void {
    const { n, bar } = this;
    const his = killer && THEIRS[killer];
    this.part = '';
    this.restBars = Math.max(this.restBars, 4);
    if (n === 0 && this.chance(0.6)) this.pattern = this.pick(his ? his.creep : CREEPING, this.pattern);
    // Two bars of him in every four. You know who it is before you see him.
    const speaks = his && !talk && near > 0.18 && bar % 4 > 1;
    if (speaks) this.say(out, 'other', his.play, his.stalk, (bar % 2) * 7 + n, 0.34 + 0.4 * near, 0, his.ring);
    const every = near < 0.35 ? 2 : 1;
    // Under his feet, which are what you listen for.
    const loud = 0.25 + 0.41 * near;
    // The two danger notes, on the two feet of the limp.
    if (bar % every === 0) {
      if (n === 0) this.put(out, 'low', 'bass', 0.95 * loud, 38);
      if (n === 4) this.put(out, 'low', 'bass', 0.9 * loud, 44);
    }
    if (near > 0.38) this.drums(out, this.pattern, 0.75 * loud);
    if (near > 0.5 && !talk && !speaks && bar % 2 === 1 && (n === 5 || n === 6)) this.put(out, 'wood', 'wood', 0.52 * near, 57);
    if (near > 0.5 && !talk && bar % 4 === 0 && n === 2 && bar > 0) { this.put(out, 'wood', 'wood', 0.5 * near, 62); }
    if (near > 0.72 && n % 2 === 1) this.put(out, 'drum', 'log-high', 0.12 + 0.14 * this.rng());
    if (near > 0.72 && bar % 4 === 2 && n === 0) this.put(out, 'wood', 'wood', 0.5, 44);
    if (near > 0.82 && !talk && bar % 4 === 3 && n === 0) this.put(out, 'flute', 'flute-hold', 0.26, 68);
  }

  /** What the killer hears: he is the one who gets to finish the sentence. */
  private prowl(out: Step, near: number, killer?: Killer): void {
    const { n, bar } = this;
    this.part = '';
    // Under the night until they are close: he hunts by ear, and this goes on for minutes.
    const loud = 0.2 + 0.33 * near;
    if (n === 0) this.put(out, 'low', 'bass', 0.7 * loud, bar % 2 ? 44 : 38);
    if (n === 0 || n === 4) this.put(out, 'drum', n ? 'skin-low' : 'skin-deep', 0.7 * loud);
    if (near > 0.35 && bar % 2 === 0) this.sing(out, TUNE, (bar % 8 === 6 ? 7 : 0) + n, 0.75 * loud, -12);
    if (killer && bar % 4 > 1) this.say(out, 'other', THEIRS[killer].play, THEIRS[killer].stalk, (bar % 2) * 7 + n, 0.7 * loud, 0, THEIRS[killer].ring);
    if (near > 0.7 && n % 2 === 1) this.put(out, 'drum', 'log-high', 0.12 + 0.12 * this.rng());
  }

  /** Running. More of the band joins the closer it is behind you, and it leaves out something different every four bars. */
  private chase(out: Step, near: number, hot: number, killer?: Killer): void {
    const { n } = this;
    const his = killer && THEIRS[killer];
    const run = his ? his.run : RUNNING;
    if (n === 0) {
      this.chaseBar++;
      if (this.chaseBar % 4 === 1 && this.chaseBar > 1) { this.riff = this.pick(RIFFS, this.riff); this.pattern = this.pick(run, this.pattern); }
    }
    // A chase that begins under a short tune has no first beat of its own.
    const b = Math.max(0, this.chaseBar - 1);
    const block = Math.floor(b / 4) % 6;
    // Loud enough to push, and never so loud that a blow has nowhere left to go.
    const loud = 0.62 * (0.28 + 0.72 * Math.min(1, Math.max(0, (near - 0.25) / 0.65))) * Math.min(1, hot * 1.5);
    const close = Math.min(1, Math.max(0, (near - 0.3) / 0.6));
    // One bar in sixteen everything stops but the heart. That is when you look back.
    if (b % 16 === 15) { if (n === 0) this.put(out, 'drum', 'skin-deep', 0.9); if (n > 4) this.put(out, 'drum', 'skin-mid', 0.4); return; }
    // Three bars that push and one that holds its breath: there you hear his feet, and how far behind they are.
    if (b % 4 === 3) {
      if (n === 0) {
        out.cut = ['wood', 'other'];
        this.put(out, 'drum', 'skin-deep', 0.5 * loud);
        this.put(out, 'low', 'bass', 0.34 * loud, b % 8 === 7 ? 32 : 38);
      }
      if (n > 3 && b % 8 === 7) this.put(out, 'drum', n === 6 ? 'slap' : 'skin-low', (0.2 + 0.14 * (n - 3)) * loud);
      return;
    }
    this.drums(out, close < 0.25 ? CREEPING[block % 5] : this.pattern, loud * (b % 4 ? 0.95 : 1.15));
    // One bar in eight is skins and heart alone.
    if (b % 8 === 5) return;
    // An arm's length behind you something sharp joins in, and nowhere else.
    if (close > 0.8 && n % 2 === 0) this.put(out, 'drum', 'scrape', 0.5 * (close - 0.8) / 0.2 * (n === 4 ? 1 : 0.7));
    const up = block === 2 ? 1 : block === 5 ? 3 : 0;
    if (block !== 4) {
      const low = [38, 0, 38, 0, 44, 0, b % 2 ? 37 : 38][n];
      if (low) this.put(out, 'low', 'bass', loud * 0.7, low + up);
    } else if (n === 0) this.put(out, 'low', 'bass', loud * 0.7, 38);
    // The call and he take turns.
    if (his && block % 2 === 1 && near > 0.3) this.say(out, 'other', his.play, his.chase, (b % 2) * 7 + n, loud * (0.7 + 0.35 * close), up > 2 ? 0 : up, Math.min(his.ring, 0.5));
    else if (near > 0.4 && block !== 3) {
      const note = this.riff[n];
      if (note) { this.put(out, 'wood', 'wood', loud * (0.5 + 0.25 * close), note + up); this.put(out, 'wood', 'tine', loud * 0.2, note + up + 12); }
    }
    if (close > 0.45) this.put(out, 'drum', 'seeds', (n % 2 ? 0.12 : 0.2) * close);
    if (close > 0.6 && n === 0 && b % 4 === 2) this.put(out, 'low', 'shell', 0.42 * close, 38 + up);
    if (close > 0.6 && n === 4 && b % 4 === 2) this.put(out, 'low', 'shell', 0.4 * close, 44 + up);
    if (close > 0.75 && n === 0 && b % 8 === 6) this.put(out, 'flute', 'flute-cry', 0.34);
  }

  // --- The boat: every bar is a little shorter than the last, and the last beat is when it goes ---

  private sail(mood: Mood, out: Step, busy: boolean): void {
    const { boat } = this;
    const weight = (k: number) => 1 - (0.42 * k) / boat.steps;
    if (boat.k >= boat.steps) {
      // The boat is holding for someone. So does the band.
      this.long = CREEP;
      this.drums(out, 'DmmmLmm', 0.8);
      return;
    }
    // Always aim at the clock on the boat, however far off the plan was. If it leaves much sooner, skip whole bars.
    const fit = () => { let sum = 0; for (let k = boat.k; k < boat.steps; k++) sum += weight(k); return (mood.left * weight(boat.k)) / sum; };
    while (fit() < 0.125 && boat.k + 7 < boat.steps) boat.k += 7;
    this.long = Math.min(0.36, Math.max(0.11, fit()));
    const k = boat.k++;
    const n = (this.n = k % 7);
    const bar = Math.floor(k / 7);
    const bars = boat.steps / 7;
    const u = k / boat.steps;
    const toGo = bars - bar;
    out.fog = 0.3 * (1 - u);
    out.bad = 0.3;
    if (busy) { this.drums(out, 'D...L..', 0.6); return; }
    const loud = 0.5 + 0.68 * u;
    // On the ground or dead, the party is somewhere else: only its drums reach you.
    if (mood.gone) { if (!this.pressed) { this.pressed = true; out.cut = ['flute', 'choir', 'wood', 'low', 'other']; } this.drums(out, 'd...l..', 0.5 * loud); return; }
    if (toGo <= 2) {
      // Two bars that lean on the door: A, waiting to fall home to D.
      const c = k % 2 ? 'm' : 'l';
      this.put(out, 'drum', HITS[c][0], (0.5 + 0.4 * u) * (n === 0 ? 1.3 : 1));
      if (n === 0 || n === 4) this.put(out, 'drum', 'skin-deep', 0.9);
      this.put(out, 'low', 'bass', 0.5, 45);
      this.put(out, 'wood', 'wood', 0.5, [57, 57, 61, 64, 61, 64, 67][n] + (toGo === 1 ? 0 : -12));
      if (n === 0) this.put(out, 'low', 'shell', 0.5, toGo === 2 ? 45 : 49);
      return;
    }
    // With him behind you there is no tune to hope by: drums, the two danger notes, your heart, and his own voice.
    const near = mood.hunter ? 0 : mood.near;
    const was = this.pressed;
    this.pressed = near > (was ? 0.2 : 0.32);
    if (this.pressed) {
      if (!was) out.cut = ['flute', 'choir', 'wood', 'low'];
      const his = mood.killer && THEIRS[mood.killer];
      out.bad = Math.max(0.3, near);
      if (!was || (bar % 4 === 0 && n === 0)) this.pattern = this.pick(his ? his.run : RUNNING, this.pattern);
      if (n === 0 || n === 4) { this.put(out, 'heart', 'heart', (0.35 + 0.65 * near) * (n ? 0.8 : 1)); this.put(out, 'low', 'bass', loud * 0.6, n ? 44 : 38); }
      // One bar in four holds its breath, and there you hear how far behind he is.
      if (bar % 4 === 3) return;
      this.drums(out, this.pattern, loud * 0.62);
      if (his && !mood.talk && bar % 4 < 2) this.say(out, 'other', his.play, his.chase, (bar % 4) * 7 + n, loud * (0.4 + 0.3 * near), 0, Math.min(his.ring, 0.5));
      return;
    }
    const quiet = bar === Math.floor(bars * 0.5) || bar === Math.floor(bars * 0.5) + 1;
    if (bar % 4 === 0 && n === 0) this.pattern = this.pick(u < 0.25 ? CREEPING : RUNNING, this.pattern);
    if (quiet) {
      this.drums(out, 'd...o.i', 0.8);
      if (n === 0 && bar === Math.floor(bars * 0.5)) this.put(out, 'flute', 'flute-hold', 0.5, 69);
      return;
    }
    this.drums(out, bar % 8 === 7 ? this.pick(FILLS) : this.pattern, loud * 0.9);
    const second = u > 0.5;
    const line = (bar + 4) % 8;
    // Up a third for the second half, because hope is a kind of panic.
    const up = second && toGo > 6 ? 3 : 0;
    if (bar >= 2) {
      const root = TUNE_ROOTS[line] + up;
      if (n === 0 || n === 2) this.put(out, 'low', 'bass', loud * (n ? 0.4 : 0.66), root);
      if (n === 4) this.put(out, 'low', 'bass', loud * 0.56, root < 38 ? root + 12 : root + (second ? 7 : 6));
    }
    if (bar >= 4) this.sing(out, TUNE, line * 7 + n, loud * 0.62, up, second ? 0.5 : 0);
    if (second && bar % 2 === 0) this.sing(out, TUNE, line * 7 + n, 0.22, up + 12);
    // And now everybody knows the words.
    if (second && toGo > 3 && line % 2 === 0 && line < 5) this.say(out, 'choir', 'stone', CALL, n, 0.5, up, 1.2);
    if (u > 0.3) this.put(out, 'drum', 'seeds', n % 2 ? 0.1 : 0.18);
    if (second && n === 0 && bar % 4 === 0) this.put(out, 'low', 'shell', 0.4, 38 + up);
    if (second && n === 4 && bar % 8 === 3) this.put(out, 'flute', 'flute-hold', 0.4, 69 + up);
  }

  // --- Moments ---

  private cue(at: number, layer: Layer, play: string, gain: number, note?: number): void {
    this.cues.push({ at, note: { play, note, gain, layer, wait: 0 } });
  }
  private line(from: number, beat: number, play: string, layer: Layer, gain: number, notes: Tune): void {
    for (const [at, note, , strong = 1] of notes) this.cue(from + at * beat, layer, play, gain * strong, note);
  }
  /** A pace near `want` seconds that fits the steps already going, so a sting lands on the beat and stays on it. */
  private pace(want: number): number {
    return [0.5, 1, 1.5, 2].map((k) => k * this.long).reduce((a, b) => (Math.abs(b - want) < Math.abs(a - want) ? b : a));
  }

  /** Something happened. It starts on the next step, and the rest of the band keeps out of the way until it is over. */
  sting(what: Sting, wait = 0, share = 0): Layer[] {
    const before = this.aside > 0 && this.what ? { cues: this.cues, aside: this.aside, what: this.what } : undefined;
    // Two in one breath: what matters more goes on, and the last part is heard out before the moon it wakes.
    if (before && RANK[before.what] > RANK[what]) return [];
    this.what = what;
    this.cues = [];
    if (what === 'caught') {
      const b = this.pace(0.15);
      this.cue(0, 'drum', 'skin-deep', 1.2); this.cue(0, 'low', 'shell', 0.75, 38); this.cue(0, 'low', 'bass', 0.8, 32);
      this.line(b * 2, b, 'wood', 'wood', 0.8, [[0, 57, 1, 0.8], [1, 57, 1, 0.9], [2, 62, 2, 1.05], [4, 56, 3, 1.1], [7, 50, 1, 0.7], [8, 44, 3, 1]]);
      this.cue(b * 10, 'drum', 'skin-deep', 0.8); this.cue(b * 10, 'low', 'bass', 0.7, 26);
      this.aside = b * 17;
    } else if (what === 'saved') {
      const b = this.pace(0.15);
      // The crooked note, put right.
      this.line(0, b, 'wood', 'wood', 0.72, [[0, 56, 2, 0.9], [2, 57, 1, 1], [3, 62, 1, 0.9], [4, 66, 1, 0.95], [5, 69, 3, 1.05]]);
      this.line(0, b, 'wood', 'wood', 0.4, [[5, 50, 3], [5, 57, 3]]);
      this.cue(b * 2, 'low', 'bass', 0.7, 38); this.cue(b * 5, 'low', 'bass', 0.6, 38); this.cue(b * 5, 'drum', 'skin-low', 0.4);
      this.cue(b * 5, 'flute', 'flute-hold', 0.4, 69);
      this.aside = b * 12;
    } else if (what === 'betrayed') {
      const b = this.pace(0.2);
      this.line(0, b, 'wood', 'wood', 0.72, [[0, 57, 1, 0.8], [1, 57, 1, 0.9], [2, 62, 2, 1]]);
      this.line(0, b, 'bass', 'low', 0.6, [[0, 38, 2], [2, 38, 2]]);
      // A moment to work out who, and then the answer.
      this.cue(b * 6, 'wood', 'wood', 0.9, 56); this.cue(b * 6, 'wood', 'wood', 0.6, 50); this.cue(b * 6, 'low', 'shell', 0.6, 44); this.cue(b * 6, 'drum', 'skin-deep', 0.9);
      this.cue(b * 9, 'drum', 'scrape', 0.34);
      this.cue(b * 11, 'drum', 'log-high', 0.34); this.cue(b * 12, 'drum', 'log-low', 0.42);
      this.aside = b * 15;
    } else if (what === 'fitted') {
      // One piece more of the call for every part, and the last one puts it right.
      const b = 0.19;
      const all: Tune = share >= 1 ? [[0, 57, 1, 0.85], [1, 57, 1, 0.95], [2, 62, 2, 1.1], [4, 57, 3, 1.05], [7, 55, 2, 0.9], [9, 54, 4, 1]] : [[0, 57, 1, 0.85], [1, 57, 1, 0.95], [2, 62, 2, 1.1], [4, 56, 3, 1]];
      const tune = share >= 1 ? all : all.slice(0, share > 0.6 ? 4 : share > 0.3 ? 3 : 2);
      this.line(0, b, 'tine', 'wood', 0.42, tune.map(([a, n, l, s]) => [a, n + 12, l, s])); this.line(0, b, 'wood', 'wood', 0.55, tune);
      this.cue(0, 'low', 'bass', 0.55, 38);
      const end = tune[tune.length - 1][0] * b;
      if (share >= 1) { this.cue(0, 'choir', 'choir-home', 0.6); this.cue(4 * b, 'low', 'bass', 0.6, 33); this.cue(end, 'low', 'bass', 0.7, 38); this.cue(end, 'drum', 'skin-deep', 0.7); this.cue(end, 'low', 'shell', 0.4, 50); }
      this.cue(end + 3 * b, 'drum', 'log-high', 0.34); this.cue(end + 4 * b, 'drum', 'log-low', 0.42);
      this.aside = end + 8 * b;
    } else if (what === 'moon') {
      this.cue(0, 'choir', 'choir-feed', 1); this.cue(0, 'drum', 'skin-deep', 0.9); this.cue(0, 'low', 'bass', 0.7, 26);
      this.cue(4 * CALM, 'low', 'shell', 0.6, 44); this.cue(4 * CALM, 'drum', 'skin-deep', 1);
      this.aside = 14 * CALM;
    } else {
      // Two gulps and a satisfied belly.
      const b = this.pace(0.15);
      this.cue(0, 'drum', 'skin-mid', 0.7); this.cue(b, 'drum', 'skin-low', 0.8);
      this.line(b * 2, b, 'wood', 'wood', 0.75, [[0, 50, 1, 0.8], [1, 44, 2, 0.9], [3, 45, 1, 0.9], [4, 50, 3, 1.05]]);
      this.cue(b * 6, 'low', 'bass', 0.6, 38); this.cue(b * 9, 'drum', 'log-low', 0.34);
      this.aside = b * 10;
    }
    // Fifteen decibels over the night made people reach for the volume.
    for (const c of this.cues) c.note.gain *= 0.68;
    // A held breath first, if something loud is in the way, in whole steps.
    const late = Math.ceil(wait / this.long) * this.long;
    for (const c of this.cues) c.at += late;
    this.aside += late;
    if (before && [before.what, what].sort().join() === 'fitted,moon') {
      const now = { cues: this.cues, aside: this.aside, late };
      const [first, second, held] = what === 'moon' ? [before, now, late] : [now, before, Math.min(...before.cues.map((c) => c.at), before.aside)];
      for (const c of second.cues) c.at += first.aside - held;
      this.cues = [...first.cues, ...second.cues];
      this.aside = first.aside + second.aside - held;
      if (what === 'moon') return [];
    }
    return ['flute', 'wood', 'choir', 'other'];
  }

  /** The last page. Returns how long it lasts. */
  end(how: Ending): number {
    this.cues = [];
    this.aside = 0;
    const seconds = { escaped: 13, killed: 13, traitor: 11, hunter: 11 }[how];
    if (how === 'escaped') {
      // The same call, and this time it lands where it should.
      const b = 0.19;
      this.cue(0, 'drum', 'skin-deep', 1.1); this.cue(0, 'low', 'shell', 0.7, 38); this.cue(0, 'low', 'bass', 0.9, 38); this.cue(0, 'wood', 'wood', 0.8, 62); this.cue(0, 'wood', 'wood', 0.6, 66);
      const go = b * 7;
      const tune: Tune = [[0, 57, 1, 0.8], [1, 57, 1, 0.9], [2, 62, 2, 1.1], [4, 57, 3], [7, 55, 2, 0.85], [9, 54, 2, 0.85], [14, 57, 1, 0.8], [15, 57, 1, 0.9], [16, 62, 2, 1.1], [18, 66, 3, 1.1], [21, 64, 2, 0.95], [23, 61, 2, 0.9], [25, 62, 6, 1.1]];
      this.line(go, b, 'wood', 'wood', 0.72, tune);
      this.line(go, b, 'tine', 'wood', 0.42, tune.map(([a, n, l, s]) => [a, n + 12, l, s]));
      this.cue(go, 'flute', 'flute-free', 0.5);
      // The stones sing along, and for once they mean it kindly.
      this.cue(go, 'choir', 'choir-home', 0.62); this.line(go + 14 * b, b, 'stone', 'choir', 0.4, [[0, 45, 1], [1, 45, 1], [2, 50, 2], [4, 54, 3], [11, 50, 6, 1.1]]);
      this.line(go, b, 'bass', 'low', 0.7, [[0, 38, 2], [4, 45, 2, 0.7], [7, 43, 2], [11, 38, 2, 0.8], [14, 38, 2], [18, 35, 2], [21, 33, 2], [23, 33, 2, 0.8], [25, 38, 5, 1.1]]);
      for (let i = 0; i < 25; i++) { const c = 'D.m.L.mD.m.LsmD.m.L.mDmLs'[i]; const h = HITS[c.toLowerCase()]; if (h) this.cue(go + i * b, 'drum', h[0], h[1] * 0.85); this.cue(go + i * b, 'drum', 'seeds', i % 2 ? 0.2 : 0.34); }
      // It has got light: the second time round there is an octave on top.
      this.line(go + 14 * b, b, 'tine', 'wood', 0.3, tune.filter(([at]) => at >= 14).map(([at, n, l, s]) => [at - 14, n + 24, l, s]));
      const home = go + 25 * b;
      this.cue(home, 'drum', 'skin-deep', 1); this.cue(home, 'low', 'shell', 0.5, 50); this.cue(home, 'wood', 'wood', 0.5, 54); this.cue(home, 'wood', 'wood', 0.5, 57);
      // It has not forgotten you.
      this.line(home + b * 14, b * 1.3, 'wood', 'wood', 0.42, [[0, 57, 1, 0.8], [1, 57, 1, 0.9], [2, 62, 2]]);
      this.cue(home + b * 14 + b * 1.3 * 6, 'wood', 'wood', 0.5, 56);
      this.cue(home + b * 14 + b * 1.3 * 9, 'drum', 'log-high', 0.32); this.cue(home + b * 14 + b * 1.3 * 10, 'drum', 'log-low', 0.4);
    }
    if (how === 'killed') {
      const b = 0.46;
      this.cue(0, 'drum', 'skin-deep', 1.15); this.cue(0, 'low', 'shell', 0.6, 38); this.cue(0, 'low', 'bass', 0.8, 26);
      this.cue(b * 2, 'flute', 'flute-lost', 0.5); this.cue(b * 2, 'choir', 'choir-lost', 0.6);
      // A heart that limps slower and slower, and stops before the tune is done.
      let t = b * 2;
      for (let i = 0; i < 7; i++) { this.cue(t, 'drum', 'skin-deep', 0.62 - i * 0.05); this.cue(t + 0.3 + i * 0.02, 'drum', 'skin-low', 0.36 - i * 0.035); t += 1 + i * 0.16; }
      this.line(b * 2, b, 'bass', 'low', 0.42, [[0, 38, 4], [4, 32, 4], [9, 31, 4], [13, 33, 5]]);
      this.line(b * 2, b, 'wood', 'wood', 0.3, [[6, 44, 2], [7, 50, 2], [15, 49, 3]]);
    }
    if (how === 'traitor') {
      const b = 0.22;
      const on = (from: number, s: string) => { for (let i = 0; i < s.length; i++) { const h = HITS[s[i]]; if (h) this.cue(from + i * b, 'drum', h[0], h[1] * 0.8); } };
      this.line(0, b, 'bass', 'low', 0.72, [[0, 38, 1], [2, 41, 1, 0.8], [4, 44, 1], [7, 43, 1], [9, 41, 1, 0.8], [11, 39, 1], [14, 38, 1], [16, 41, 1, 0.8], [18, 44, 1], [21, 45, 1], [23, 33, 1], [25, 38, 3, 1.1]]);
      on(0, 'd..o.i.d..o.i.d..o.i.d.o.i.');
      this.line(b * 7, b, 'wood', 'wood', 0.66, [[0, 57, 1, 0.7], [1, 57, 1, 0.8], [2, 62, 1], [4, 56, 1, 1.1], [7, 55, 1, 0.8], [8, 56, 1, 0.8], [9, 55, 1, 0.8], [10, 53, 1, 0.75], [11, 50, 1], [14, 57, 1, 0.7], [15, 57, 1, 0.8], [16, 61, 1], [18, 62, 2, 1.1]]);
      this.cue(b * 18, 'flute', 'flute-sly', 0.42);
      this.cue(b * 25, 'drum', 'skin-low', 0.6);
      // A bow, a scrape of the foot, and the crooked note, on purpose.
      this.cue(b * 30, 'drum', 'scrape', 0.32);
      this.line(b * 33, b, 'wood', 'wood', 0.62, [[0, 50, 3], [0, 53, 3, 0.8], [0, 56, 3, 1.1]]); this.cue(b * 33, 'low', 'bass', 0.6, 32);
      this.cue(b * 38, 'drum', 'log-high', 0.34); this.cue(b * 39, 'drum', 'log-low', 0.42);
    }
    if (how === 'hunter') {
      const b = 0.27;
      this.line(0, b, 'shell', 'low', 0.7, [[0, 38, 3], [4, 44, 3], [14, 38, 3], [18, 39, 2], [21, 44, 2, 0.8], [25, 38, 3, 1.1]]);
      this.line(0, b, 'wood', 'wood', 0.8, [[7, 45, 1, 0.8], [8, 45, 1, 0.9], [9, 50, 2, 1.1], [11, 44, 3], [21, 45, 1, 0.8], [22, 45, 1, 0.9], [23, 50, 2], [25, 38, 3, 1.1]]);
      this.line(7 * b, b, 'stone', 'choir', 0.5, CALL); this.line(21 * b, b, 'stone', 'choir', 0.5, CALL);
      for (const at of [0, 4, 7, 11, 14, 18, 21, 23, 25]) this.cue(at * b, 'drum', at % 7 ? 'skin-low' : 'skin-deep', 0.95);
      for (const at of [6, 13, 20, 24]) this.cue(at * b, 'drum', 'slap', 0.36);
      this.cue(25 * b, 'drum', 'skin-deep', 1.1);
      this.cue(31 * b, 'drum', 'log-high', 0.34); this.cue(32 * b, 'drum', 'log-low', 0.42);
    }
    this.ending = seconds;
    this.proud = how === 'escaped' ? 0.79 : 1;
    return seconds;
  }
}
