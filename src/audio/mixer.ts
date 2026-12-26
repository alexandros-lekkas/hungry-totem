/**
 * Plays finished sounds at places in the world. A sound here is one buffer going through a filter, a
 * volume and a pan, which even a slow phone can do thirty times over.
 *
 *   world -> muffle -> \
 *   body  ----------->  sum -> limiter -> safety curve -> volume -> speakers
 *   music ----------> /
 */
import { clearLine, landHeight } from '../sim/island';
import { BANK } from './bank';
import { RATE, clamp01, db, type Wave } from './dsp';
import { Seat, ears, type Ears } from './ears';

export interface Spot {
  x: number;
  z: number;
  y?: number;
}
/** `pulse` is the heart: in the body, but it holds its beat when something loud needs the room. */
export type Bus = 'world' | 'body' | 'pulse' | 'music' | 'ui';

export interface Playing {
  name: string;
  /** Turns it up or down over about `seconds`. */
  fade(to: number, seconds: number): void;
  stop(seconds?: number): void;
  readonly over: boolean;
  move(at: Spot): void;
}

interface Voice extends Playing {
  over: boolean;
  bus: Bus;
  src: AudioBufferSourceNode;
  gain: GainNode;
  loop: boolean;
  /** Its own volume before distance. */
  own: number;
  /** The same when it began. */
  full: number;
  at?: Spot;
  near: number;
  far: number;
  tune?: BiquadFilterNode;
  dull: number;
  pan?: StereoPannerNode;
  /** Mouths are heard with both ears, like the friends in the call. */
  mouth?: boolean;
  seat?: Seat;
  send?: GainNode;
  /** Loudness here and now, to decide who gives way. */
  heard: number;
  wall: number;
  /** When it is let go early. */
  held?: number;
  wallAt: number;
  /** How slowly its volume is changing, and until when. */
  slow: number;
  slowUntil: number;
  ends: number;
}

export interface Options {
  at?: Spot;
  gain?: number;
  rate?: number;
  bus?: Bus;
  /** Seconds from now. */
  wait?: number;
  loop?: boolean;
  /** Start somewhere inside, for loops. */
  from?: number;
  fadeIn?: number;
  near?: number;
  far?: number;
  /** Which take. Otherwise any but the last one used. */
  take?: number;
  /** Left or right, -1 to 1, for something that has no place in the world. */
  pan?: number;
  /** Let go after this many seconds, however long the take is. */
  hold?: number;
  /** Nothing much above this many hertz, wherever it is. */
  dull?: number;
}

const MOST = 30;
const MOST_LIGHT = 18;
const MOUTH = /^(say-|wail$|yell$)/;
/** What the killer himself makes. Blows are heard where they land. */
const HIS = /^(boot-|shoe-|bone-|song-|idle-|wind-|miss-|scrap-|swing$|growl-)/;
/** A filter that moves is worked out anew for every single sample, unless told that 375 times a second will do. That was a fifth of all the work. */
const filter = (ctx: BaseAudioContext, o: BiquadFilterOptions): BiquadFilterNode => {
  const f = new BiquadFilterNode(ctx, o);
  for (const p of [f.frequency, f.Q]) try { p.automationRate = 'k-rate'; } catch { /* It only costs more. */ }
  return f;
};
/** Quieter than this at the ear is not worth a voice. */
const FLOOR = -62;

export class Mixer {
  readonly bus: Record<Bus, GainNode>;
  /** What people chose themselves. The buses stay free for ducking. */
  private chosen: { sounds: GainNode; music: GainNode };
  private muffle: BiquadFilterNode;
  private thin: BiquadFilterNode;
  private volume: GainNode;
  /** Down while a friend speaks: steps and blows as well, or nobody would hear a word in a chase. */
  private below: GainNode;
  /** Everything as it is heard, before the volume. */
  private whole: AudioNode;
  /** The layers of the night, apart from everything that happens in it. */
  private air: GainNode;
  /** Under a roof the night comes in through the door: all of it duller, not only quieter. */
  private door: BiquadFilterNode;
  /** The way into the echo for the band. It steps back with the band. */
  readonly far: GainNode;
  /** All that the killer does comes from one place, so one pair of delays lets it reach the far ear a hair later. That is how ears know a side. */
  private his: GainNode;
  private ears: DelayNode[] = [];
  private mouths?: Ears;
  /** How loud the steady things are when nothing is ducking them. */
  private rest = 1;
  private rooms: { night: GainNode; room: GainNode };
  private wet: Record<'night' | 'room', GainNode>;
  private buffers = new Map<string, AudioBuffer[]>();
  /** The last takes of each sound, newest first. */
  private lastTakes = new Map<string, number[]>();
  private voices: Voice[] = [];
  ear = { x: 0, y: 0, z: 0, yaw: 0 };
  indoors = 0;
  /** For the tests: how many voices were ever playing at once, and how many had to give way. */
  readonly tally = { most: 0, stolen: 0, played: 0 };

  /** `hand`: a clock that somebody moves by hand. All is written down for its time, and worked out in one go when the film is over. */
  constructor(readonly ctx: BaseAudioContext, readonly light: boolean, readonly hand?: { now: number }) {
    const gain = (v = 1) => { const g = ctx.createGain(); g.gain.value = v; return g; };
    this.bus = { world: gain(), body: gain(), pulse: gain(), music: gain(), ui: gain() };
    this.muffle = filter(ctx, { type: 'lowpass', frequency: 15000, Q: 0.5 });
    this.thin = filter(ctx, { type: 'highpass', frequency: 20, Q: 0.5 });
    const sum = gain();
    this.air = gain();
    this.door = filter(ctx, { type: 'lowpass', frequency: 15000, Q: 0.4 });
    this.air.connect(this.door).connect(this.bus.world);
    this.chosen = { sounds: gain(), music: gain() };
    const { sounds, music } = this.chosen;
    sounds.connect(sum);
    music.connect(sum);
    this.bus.world.connect(this.muffle).connect(this.thin).connect(sounds);
    this.bus.body.connect(sounds);
    this.bus.pulse.connect(sounds);
    // Below this a small speaker only shakes.
    this.bus.music.connect(filter(ctx, { type: 'highpass', frequency: 45, Q: 0.6 })).connect(music);
    this.bus.ui.connect(sounds);
    // The browser's compressor turns itself up to make good what it takes away. `trim` undoes that.
    const limit = new DynamicsCompressorNode(ctx, { threshold: -14, knee: 8, ratio: 14, attack: 0.002, release: 0.16 });
    const trim = gain(db(-3));
    const safety = new WaveShaperNode(ctx, { curve: ceiling(), oversample: light ? 'none' : '2x' });
    this.volume = gain(0);
    this.whole = safety;
    this.below = gain();
    // Behind the limiter: before it, a blow that is held down anyway would hardly have become quieter.
    sum.connect(limit).connect(trim).connect(this.below).connect(safety).connect(this.volume).connect(ctx.destination);
    this.his = new GainNode(ctx, { channelCount: 2, channelCountMode: 'explicit' });
    if (light) this.his.connect(this.bus.world);
    else {
      const split = ctx.createChannelSplitter(2);
      const join = ctx.createChannelMerger(2);
      this.his.connect(split);
      this.ears = [0, 1].map((side) => {
        const late = new DelayNode(ctx, { maxDelayTime: 0.01, delayTime: 0 });
        split.connect(late, side).connect(join, 0, side);
        return late;
      });
      join.connect(this.bus.world);
    }
    this.rooms = { night: gain(), room: gain() };
    this.wet = { night: gain(1), room: gain(0) };
    this.far = gain();
    this.far.connect(this.rooms.night);
    this.wet.night.connect(this.muffle);
    this.wet.room.connect(this.muffle);
  }

  /** A second way out, for a film of the best moments (src/reel). */
  tap(): { stream: MediaStream; end(): void } {
    const out = (this.ctx as AudioContext).createMediaStreamDestination();
    this.whole.connect(out);
    return { stream: out.stream, end: () => this.whole.disconnect(out) };
  }

  /** Beside the game, as loud as the game may be: friends' voices in the film of the best moments. */
  get beside(): AudioNode {
    return this.volume;
  }

  get now(): number {
    return this.hand?.now ?? this.ctx.currentTime;
  }

  /** Overall volume. Never jumps, because a jump is a click. */
  loud(to: number, seconds = 0.08): void {
    this.volume.gain.setTargetAtTime(to, this.now, seconds / 3);
  }

  /** From 0 to 1, as a slider feels: half of it sounds about half as loud. */
  levels(sounds: number, music: number): void {
    this.chosen.sounds.gain.setTargetAtTime(sounds ** 1.7, this.now, 0.03);
    this.chosen.music.gain.setTargetAtTime(music ** 1.7, this.now, 0.03);
  }

  /** The whole world heard from inside a barrel, or from the floor, or from beyond the grave. */
  colour(low: number, high: number, seconds = 0.35, ring = 0.5): void {
    if (this.tint === low + high * 1e5) return;
    this.tint = low + high * 1e5;
    // A tin box and a barrel ring at the edge of what they let through.
    this.muffle.Q.setTargetAtTime(ring, this.now, seconds / 3);
    this.muffle.frequency.setTargetAtTime(low, this.now, seconds / 3);
    this.thin.frequency.setTargetAtTime(high, this.now, seconds / 3);
  }

  /** Everything steady steps back for a moment, so one loud thing can be loud without being louder. */
  duck(to: number, hold: number, wait = 0): void {
    this.ducks.push({ to, from: this.now + wait, until: this.now + wait + hold });
    this.settle(0.015);
  }

  /** The deepest of the ducks counts, and each ends when it is due: a blow does not hold the night down for a whole speech. */
  private settle(fast: number): void {
    const { now } = this;
    this.ducks = this.ducks.filter((d) => d.until > now);
    const level = (t: number) => Math.min(1, ...this.ducks.filter((d) => d.from <= t && t < d.until).map((d) => d.to));
    const turns = this.ducks.flatMap((d) => [d.from, d.until]).filter((t) => t > now).sort((a, b) => a - b);
    for (const g of [this.bus.music.gain, this.far.gain, this.bus.pulse.gain, this.air.gain]) {
      g.cancelScheduledValues(now);
      let was = level(now);
      g.setTargetAtTime(was * this.rest, now, fast);
      for (const t of turns) { const to = level(t); if (to !== was) g.setTargetAtTime(to * this.rest, t, to < was ? 0.05 : 0.3); was = to; }
    }
  }

  /** Turns down short sounds that are already playing. */
  hush(which: RegExp, to: number): void {
    // One that has already been let go stays on its way out.
    for (const v of this.voices) if (!v.loop && !v.over && !(v.held && this.now > v.held - 0.06) && which.test(v.name)) { v.own = Math.min(v.own, v.full * to); v.gain.gain.setTargetAtTime(v.own * this.place(v).gain, this.now, 0.01); }
  }
  private tint = 0;
  private ducks: { to: number; from: number; until: number }[] = [];

  /** All of the game under a voice. Down at once, up again slowly, so it does not pump between two words. */
  beneath(to: number): void {
    this.below.gain.setTargetAtTime(to, this.now, to < this.under ? 0.05 : 1);
    this.under = to;
  }
  private under = 1;

  /** Everything steady steps back for as long as a friend is speaking. */
  lean(to: number): void {
    this.rest = to;
    this.settle(to < 1 ? 0.05 : 1);
  }

  /** Whether the clock is going. Nothing may be started on a stopped one, or it would all come out at once later. */
  get live(): boolean {
    return this.ctx.state === 'running' || this.ctx instanceof OfflineAudioContext;
  }

  space(indoors: number, open: number): void {
    this.indoors = indoors;
    this.door.frequency.setTargetAtTime(15000 * (1400 / 15000) ** indoors, this.now, 0.3);
    const night = (1 - indoors) * open;
    this.wet.night.gain.setTargetAtTime(night, this.now, 0.3);
    // An echo works as hard when nobody hears it. Under a roof that of the night gets nothing to do, once it has died away.
    if (night > 0.012) this.farAt = this.now;
    this.wire('night', night > 0.012 || this.now - this.farAt < 1.5);
    this.wet.room.gain.setTargetAtTime(3.3 * indoors, this.now, 0.3);
  }

  /** When the night's echo was last loud enough to hear. */
  private farAt = 0;
  private echoes: Partial<Record<'night' | 'room', { node: ConvolverNode; on: boolean }>> = {};
  private wire(which: 'night' | 'room', on: boolean): void {
    const e = this.echoes[which];
    // What is unplugged now would have been unplugged from the start.
    if (!e || e.on === on || this.hand) return;
    e.on = on;
    on ? this.rooms[which].connect(e.node) : this.rooms[which].disconnect(e.node);
  }

  add(name: string, take: number, wave: Wave, rate = RATE): void {
    const buffer = new AudioBuffer({ length: wave.length, sampleRate: rate, numberOfChannels: 1 });
    buffer.copyToChannel(wave as Float32Array<ArrayBuffer>, 0);
    let list = this.buffers.get(name);
    if (!list) this.buffers.set(name, (list = []));
    list[take] = buffer;
    if (name !== 'air-night' && name !== 'air-room') return;
    // Taking an echo in is the longest stop of the first click. Each has a moment of its own.
    const [which, takes] = [name === 'air-night' ? 'night' : 'room', list] as const;
    if (this.ctx instanceof OfflineAudioContext) this.echo(which, takes);
    else if (takes[0] && takes[1]) setTimeout(() => this.echo(which, takes), which === 'night' ? 60 : 300);
  }

  /** For a film: the same sounds on another clock. What is still being made comes to both. */
  borrow(from: Mixer): void {
    this.buffers = from.buffers;
    for (const which of ['night', 'room'] as const) this.echo(which, this.buffers.get(`air-${which}`) ?? []);
  }

  /** Echo is ready once its left and right takes both are. */
  private echo(which: 'night' | 'room', takes: AudioBuffer[]): void {
    if (!takes[0] || !takes[1]) return;
    // The convolver wants its impulse at the speed the speakers run at.
    const ratio = takes[0].sampleRate / this.ctx.sampleRate;
    const length = Math.floor((this.light && which === 'night' ? 0.55 : 1) * takes[0].length / ratio);
    const both = new AudioBuffer({ length, sampleRate: this.ctx.sampleRate, numberOfChannels: 2 });
    for (const side of [0, 1]) {
      const from = takes[side].getChannelData(0);
      const to = both.getChannelData(side);
      for (let i = 0; i < length; i++) {
        const p = i * ratio;
        const n = Math.floor(p);
        to[i] = (from[n] + ((from[n + 1] ?? 0) - from[n]) * (p - n)) * Math.min(1, (length - i) / 2000);
      }
    }
    // One echo, however often its halves arrive.
    this.rooms[which].disconnect();
    const node = new ConvolverNode(this.ctx, { buffer: both });
    this.rooms[which].connect(node).connect(this.wet[which]);
    this.echoes[which] = { node, on: true };
  }

  /** One take of a sound, for whoever plays it themselves: the band. */
  sample(name: string): AudioBuffer | undefined {
    const takes = this.buffers.get(name)?.filter(Boolean);
    return takes?.[Math.floor(Math.random() * takes.length)];
  }

  has(name: string): boolean {
    return !!this.buffers.get(name)?.length;
  }

  play(name: string, o: Options = {}): Playing | undefined {
    const takes = this.buffers.get(name)?.filter(Boolean);
    if (!takes?.length) return undefined;
    let k = o.take ?? Math.floor(Math.random() * takes.length);
    // Of five takes, none that was among the last two.
    const last = (this.lastTakes.get(name) ?? []).slice(0, Math.floor(takes.length / 2));
    if (o.take === undefined) while (last.includes(k)) k = (k + 1) % takes.length;
    this.lastTakes.set(name, [k, ...last]);
    const r = BANK[name];
    return this.start(name, takes[k % takes.length], r.lufs, { loop: r.loop, near: r.near, far: r.far, ...o });
  }

  /** One ear's half of a layer that has no place in the world. It starts silent. */
  side(name: string, pan: number, from: number, take = 0): Playing | undefined {
    const v = this.play(name, { bus: 'world', gain: 0, loop: true, from, take }) as Voice | undefined;
    if (!v) return undefined;
    v.pan = new StereoPannerNode(this.ctx, { pan });
    v.gain.disconnect();
    v.gain.connect(v.pan).connect(this.air);
    return v;
  }

  /** Plays a buffer that is not in the bank, such as a line of speech. */
  start(name: string, buffer: AudioBuffer, lufs: number, o: Options): Playing | undefined {
    const { ctx } = this;
    if (!this.live) return undefined;
    // Nothing that happens twice is ever quite as loud. Notes and layers are left alone.
    const own = (o.gain ?? 1) * (o.loop || o.bus === 'music' || o.bus === 'ui' ? 1 : 0.9 + 0.2 * Math.random());
    const near = o.near ?? 4;
    const far = o.far ?? 40;
    const v = { name, own, full: own, near, far, at: o.at, bus: o.bus ?? (o.at ? 'world' : 'body'), dull: o.dull ?? 15000, loop: !!o.loop, over: false, wall: 0, wallAt: -1, slow: 0.04, slowUntil: 0 } as Voice;
    v.mouth = !!v.at && v.bus === 'world' && !v.loop && !this.light && MOUTH.test(name);
    const here = this.place(v);
    v.heard = lufs + 20 * Math.log10(own * here.gain + 1e-6);
    // Loops may start silent and be turned up later.
    if (!v.loop && v.heard < FLOOR) return undefined;
    if (!this.room(v)) return undefined;

    const at = this.now + (o.wait ?? 0);
    const rate = o.rate ?? 1;
    v.src = new AudioBufferSourceNode(ctx, { buffer, loop: v.loop, playbackRate: rate });
    v.gain = new GainNode(ctx, { gain: 0 });
    // Volume may only move at the start for loops: a struck sound must keep its edge.
    const fadeIn = o.fadeIn ?? (v.loop ? 0.1 : 0);
    if (fadeIn) {
      v.gain.gain.setTargetAtTime(own * here.gain, at, fadeIn / 3);
      v.slow = fadeIn / 3;
      v.slowUntil = at + fadeIn;
    }
    else v.gain.gain.value = own * here.gain;
    if (v.at) {
      v.tune = filter(ctx, { type: 'lowpass', frequency: here.tune, Q: 0.4 });
      v.src.connect(v.tune).connect(v.gain);
      if (v.mouth) {
        v.seat = new Seat(ctx, (this.mouths ??= ears(ctx, this.bus.world)));
        v.seat.to(-here.pan / 0.8, here.ahead, 0, 0);
        v.gain.connect(v.seat.into);
      } else v.gain.connect((v.pan = new StereoPannerNode(ctx, { pan: here.pan }))).connect(v.loop && v.bus === 'world' && name !== 'running' ? this.air : v.bus === 'world' && HIS.test(name) ? this.his : this.bus[v.bus]);
      if (HIS.test(name) && !this.voices.some((w) => !w.over && w.at && HIS.test(w.name))) this.turn(here.pan, 0.001);
      if (!v.loop) {
        v.send = new GainNode(ctx, { gain: here.send });
        v.gain.connect(v.send);
        v.send.connect(this.rooms.night);
        // The echo of a room costs as much as all the rest, so outdoors it gets nothing to do.
        if (this.indoors > 0.03) v.send.connect(this.rooms.room);
      }
    } else if (o.pan !== undefined) {
      v.pan = new StereoPannerNode(ctx, { pan: o.pan });
      v.src.connect(v.gain).connect(v.pan).connect(this.bus[v.bus]);
    } else if (o.dull) {
      v.tune = filter(ctx, { type: 'lowpass', frequency: o.dull, Q: 0.4 });
      v.src.connect(v.tune).connect(v.gain).connect(this.bus[v.bus]);
    } else v.src.connect(v.gain).connect(this.bus[v.bus]);
    v.ends = v.loop ? Infinity : at + buffer.duration / rate + 0.1;
    const { gain, src } = v;
    v.stop = (seconds = 0.05) => {
      if (v.over) return;
      v.over = true;
      const t = this.now;
      gain.gain.cancelScheduledValues(t);
      gain.gain.setTargetAtTime(0, t, seconds / 5);
      src.stop(t + seconds * 1.4);
    };
    v.fade = (to, seconds) => {
      if (Math.abs(to - v.own) < 0.002) return;
      v.own = to;
      v.slow = seconds / 3;
      v.slowUntil = this.now + seconds;
      if (!v.over) gain.gain.setTargetAtTime(to * this.place(v).gain, this.now, seconds / 3);
    };
    v.move = (spot) => { v.at = spot; };
    src.onended = () => {
      v.over = true;
      for (const n of [src, v.tune, gain, v.pan, v.send]) n?.disconnect();
      v.seat?.end();
    };
    src.start(at, (o.from ?? 0) % buffer.duration);
    if (o.hold && o.hold < buffer.duration / rate) { v.gain.gain.setTargetAtTime(0, at + o.hold, 0.03); v.src.stop(at + o.hold + 0.2); v.ends = at + o.hold + 0.3; v.held = at + o.hold; }
    this.voices.push(v);
    this.tally.played++;
    this.tally.most = Math.max(this.tally.most, this.voices.filter((w) => !w.loop).length);
    return v;
  }

  /** Makes room by ending the quietest sound, if it is quieter than the new one. */
  private room(v: Voice): boolean {
    if (v.loop || v.bus === 'music') return true;
    const live = this.voices.filter((w) => !w.over && !w.loop && w.bus !== 'music');
    if (live.length < (this.light ? MOST_LIGHT : MOST)) return true;
    const least = live.reduce((a, b) => (b.heard < a.heard ? b : a));
    if (least.heard >= v.heard) return false;
    least.stop(0.02);
    this.tally.stolen++;
    return true;
  }

  /** Lets the killer be heard first by the ear he is nearer to, by up to 0.6 thousandths of a second. */
  private turn(pan: number, seconds: number): void {
    this.ears.forEach((late, side) => late.delayTime.setTargetAtTime(Math.max(0, side ? -pan : pan) * 0.00073, this.now, seconds));
  }

  /** What distance, direction and walls do to a sound. */
  private place(v: Voice): { gain: number; pan: number; ahead: number; tune: number; send: number } {
    if (!v.at) return { gain: 1, pan: 0, ahead: 1, tune: 15000, send: 0 };
    const { ear } = this;
    const dx = v.at.x - ear.x;
    const dz = v.at.z - ear.z;
    const d = Math.hypot(dx, dz, ((v.at.y ?? ear.y) - ear.y) * 1.5);
    const edge = clamp01((v.far - d) / (v.far * 0.35));
    let gain = (v.near / Math.max(v.near, d)) ** 1.15 * edge * edge * (3 - 2 * edge);
    // The high end goes first, as it does through night air.
    let tune = 15000 / (1 + (d / 9) ** 1.9);
    if (d > 2.5 && gain > 0.003) {
      if (this.now - v.wallAt > 0.25 || v.wallAt < 0) {
        const first = v.wallAt < 0;
        v.wallAt = this.now;
        const from = { x: ear.x, z: ear.z, y: Math.max(ear.y, landHeight(ear.x, ear.z)) };
        let blocked = clearLine(from, v.at) ? 0 : 1;
        // Half behind a post or the corner of a hut he is only half as dull.
        if (blocked && d < 30 && HIS.test(v.name)) for (const s of [-1.1, 1.1]) if (clearLine(from, { ...v.at, x: v.at.x + (s * dz) / d, z: v.at.z - (s * dx) / d })) blocked -= 0.3;
        v.wall = first ? blocked : v.wall + (blocked - v.wall) * 0.6;
      }
      gain *= 1 - 0.5 * v.wall;
      tune = Math.min(tune, 15000 * (1 - v.wall) + 850 * v.wall);
    }
    const flat = Math.hypot(dx, dz) || 1;
    // Right beside you a sound is on both sides at once.
    const side = (-dx * Math.cos(ear.yaw) + dz * Math.sin(ear.yaw)) / flat;
    const ahead = (dx * Math.sin(ear.yaw) + dz * Math.cos(ear.yaw)) / flat;
    // Sixteen decibels between the ears at most: a head never leaves one ear with nothing, and on headphones that would feel broken.
    // What never stops is given less of it: a fire at your elbow would press on one ear for minutes.
    const pan = side * (v.loop ? 0.55 * clamp01(flat / 6) : 0.8 * clamp01(flat / 2));
    // Behind you it is duller and a little quieter, as ears make it.
    if (ahead < 0) {
      const back = -ahead * clamp01(flat / 3);
      // Air and walls have already taken the top off his song and boots. Leave some middle for small speakers.
      const middle = HIS.test(v.name) ? Math.min(1100, tune * 0.75) : 0;
      tune = Math.max(middle, Math.min(tune * (1 - 0.78 * back), 15000 * 0.1 ** back));
      gain *= 1 - 0.4 * back;
    }
    // What the totem says is in a bubble before everybody's eyes, so walls and a turned head may not swallow it.
    if (v.name === 'speech') { gain = Math.max(gain, 0.4); tune = Math.max(tune, 2600); }
    return { gain, pan, ahead: 1 + (ahead - 1) * clamp01(flat / 2), tune: Math.max(200, Math.min(tune, v.dull)), send: 0.12 + 1.15 * clamp01(d / 40) + 0.2 * v.wall + 0.3 * this.indoors };
  }

  /** Follows moving sounds and moving ears. Call it about twenty times a second. */
  update(): void {
    if (!this.live) return;
    const { now } = this;
    // Nothing sounds yet, so nothing says that it is over.
    if (this.hand) for (const v of this.voices) v.over ||= v.ends <= now;
    this.voices = this.voices.filter((v) => !v.over && v.ends > now);
    for (const v of this.voices) {
      if (!v.at) continue;
      const p = this.place(v);
      if (!v.held || now < v.held - 0.06) v.gain.gain.setTargetAtTime(v.own * p.gain, now, now < v.slowUntil ? v.slow : 0.04);
      v.pan?.pan.setTargetAtTime(p.pan, now, 0.04);
      v.seat?.to(-p.pan / 0.8, p.ahead, now, 0.04);
      if (this.ears.length && HIS.test(v.name)) this.turn(p.pan, 0.05);
      v.tune!.frequency.setTargetAtTime(p.tune, now, 0.05);
      v.send?.gain.setTargetAtTime(p.send, now, 0.05);
      v.heard = BANK[v.name] ? BANK[v.name].lufs + 20 * Math.log10(v.own * p.gain + 1e-6) : v.heard;
    }
  }

  get count(): number {
    return this.voices.length;
  }

  /** Ends everything that belongs to a match. */
  clear(seconds = 0.4): void {
    for (const v of this.voices) if (v.bus !== 'ui' && v.bus !== 'music') v.stop(seconds);
  }
}

/** Leaves everything below about -4 dB alone and bends the rest so it can never pass -1 dB. */
function ceiling(): Float32Array<ArrayBuffer> {
  const n = 4097;
  const curve = new Float32Array(n);
  const [knee, top] = [0.62, 0.89];
  for (let i = 0; i < n; i++) {
    const v = (i / (n - 1)) * 2 - 1;
    const m = Math.abs(v);
    curve[i] = m <= knee ? v : Math.sign(v) * (knee + (top - knee) * Math.tanh((m - knee) / (top - knee)));
  }
  return curve;
}
