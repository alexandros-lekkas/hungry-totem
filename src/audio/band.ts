/** Plays what `tune.ts` writes, a fifth of a second ahead, on the sound clock. */
import type { Mixer } from './mixer';
import { voicing } from './pitch';
import { Tunesmith, type Ending, type Layer, type Mood, type Sting } from './tune';

/** Where each part of the band sits, and how far back in the hall. */
export const LAYERS: Record<Layer, { gain: number; pan: number; echo: number }> = {
  drum: { gain: 0.66, pan: 0.06, echo: 0.16 },
  low: { gain: 0.56, pan: -0.05, echo: 0.1 },
  wood: { gain: 0.8, pan: -0.2, echo: 0.3 },
  flute: { gain: 0.55, pan: 0.26, echo: 0.6 },
  choir: { gain: 0.62, pan: -0.1, echo: 0.65 },
  other: { gain: 0.6, pan: 0.16, echo: 0.4 },
  air: { gain: 0.12, pan: 0, echo: 0.2 },
  heart: { gain: 0.5, pan: 0, echo: 0 },
};
/** All the music, so that the menu is about -21 LUFS. */
export const MASTER = 1.45;
/** The last thing the menu needs, in the order they are made. */
const READY = 'flute-moan';
/** Quieter parts are left out on a phone when this many notes are already sounding. */
const MOST_LIGHT = 16;

interface Strip { into: GainNode; top?: BiquadFilterNode; pan: StereoPannerNode; echo?: GainNode }
export const CALM_MOOD: Mood = { place: 'silent', near: 0, hot: 0, left: 0, talk: false, blood: false, gone: false, hunter: false };

export class Band {
  mood: Mood = { ...CALM_MOOD };
  private smith = new Tunesmith(Math.random);
  private strips = {} as Record<Layer, Strip>;
  private master: GainNode;
  /** What of it comes back from far away. */
  private send: GainNode;
  /** Drums and bass, which share the bottom with his boots. */
  private floor: GainNode;
  private next = -1;
  private fogs?: { src: AudioBufferSourceNode; gain: GainNode }[];
  private fogSince = 0;
  private sounding: number[] = [];
  /** When an ending will be over, on the sound clock. */
  private until = -1;

  constructor(private mix: Mixer) {
    const { ctx } = mix;
    this.master = new GainNode(ctx, { gain: MASTER });
    this.master.connect(mix.bus.music);
    this.floor = new GainNode(ctx);
    this.floor.connect(this.master);
    // The band plays in the same night as everything else. A hall of its own cost half as much as all other sound together.
    this.send = new GainNode(ctx, { gain: MASTER });
    this.send.connect(mix.far);
    for (const [layer, { gain, pan, echo }] of Object.entries(LAYERS) as [Layer, (typeof LAYERS)[Layer]][]) {
      const into = new GainNode(ctx, { gain });
      const side = new StereoPannerNode(ctx, { pan });
      side.connect(layer === 'heart' ? mix.bus.pulse : layer === 'drum' || layer === 'low' ? this.floor : this.master);
      // Mallets and breath stand out in front of the drums, also on a laptop.
      const top = layer === 'wood' || layer === 'flute' ? new BiquadFilterNode(ctx, { type: 'highshelf', frequency: 2300, gain: 5 }) : undefined;
      if (top) into.connect(top).connect(side);
      else into.connect(side);
      const far = echo ? new GainNode(ctx, { gain: echo }) : undefined;
      if (far) { into.connect(far); far.connect(this.send); }
      this.strips[layer] = { into, top, pan: side, echo: far };
    }
  }

  /** Everything at once, for when a results page is talking over it. */
  loud(to: number, seconds: number): void {
    this.master.gain.setTargetAtTime(MASTER * to, this.mix.now, seconds / 3);
    this.send.gain.setTargetAtTime(MASTER * to, this.mix.now, seconds / 3);
  }
  /** Which side the chase comes from, -1 to 1. */
  lean(side: number): void {
    this.strips.wood.pan.pan.setTargetAtTime(LAYERS.wood.pan * (1 - Math.abs(side)) + 0.5 * side, this.mix.now, 0.15);
    this.strips.other.pan.pan.setTargetAtTime(LAYERS.other.pan * (1 - Math.abs(side)) + 0.75 * side, this.mix.now, 0.15);
  }

  /** His foot comes down near you: the bottom of the band makes room for it. */
  yield(): void {
    const { now } = this.mix;
    this.floor.gain.cancelScheduledValues(now);
    this.floor.gain.setTargetAtTime(0.62, now, 0.006);
    this.floor.gain.setTargetAtTime(1, now + 0.11, 0.06);
  }
  /** Seconds until what is being told in notes is over. */
  get telling(): number { return this.busy ? 0 : this.smith.owed; }

  /** Something happened: it is heard on the next step, and stays on the beat. */
  sting(what: Sting, wait = 0, share = 0): void {
    if (!this.busy) for (const layer of this.smith.sting(what, wait, share)) this.cut(layer, this.at);
  }
  end(how: Ending): void {
    // At once, not on the next beat.
    this.next = Math.min(this.at, this.mix.now + 0.03);
    for (const layer of ['flute', 'wood', 'low', 'choir', 'other'] as const) this.cut(layer, this.at);
    this.until = this.at + this.smith.end(how);
    this.update();
  }
  /** An ending is being played. */
  get busy(): boolean { return this.mix.now < this.until; }
  private get at(): number { return Math.max(this.next, this.mix.now); }

  /** With the engine going, in the menu and at the end the whole band plays at once. Next to a quiet night that was ten decibels too much. */
  private get held(): number { return this.busy ? 0.8 : this.mood.place === 'boat' ? 0.7 : this.mood.place === 'menu' ? 0.8 : 1; }

  /** Call it often. It keeps a little ahead of the clock, and further ahead in the menu, where it is called less. */
  update(): void {
    const { mix, mood } = this;
    const { now } = mix;
    if (!mix.has(READY)) return;
    if (mood.place === 'silent' && !this.busy) this.next = -1;
    else {
      // After a hitch, or a while in another tab, go on from here instead of catching up.
      if (this.next < now) this.next = now + 0.02;
      const ahead = mood.place === 'menu' || this.busy ? 0.3 : 0.2;
      while (this.next < now + ahead) this.step();
      return;
    }
    this.mist(0, 0, now);
  }

  private step(): void {
    const { mix, next } = this;
    const step = this.smith.next({ ...this.mood, left: Math.max(0, this.mood.left - (next - mix.now)) });
    step.cut?.forEach((layer) => this.cut(layer, next));
    this.sounding = this.sounding.filter((t) => t > next);
    for (const m of step.notes) {
      if (mix.light && this.sounding.length >= MOST_LIGHT && m.gain < 0.3) continue;
      const { name, rate } = voicing(m.play, m.note);
      const buffer = mix.sample(name);
      if (!buffer) continue;
      const src = new AudioBufferSourceNode(mix.ctx, { buffer, playbackRate: rate });
      const gain = new GainNode(mix.ctx, { gain: m.gain * this.held });
      src.connect(gain).connect(this.strips[m.layer].into);
      src.onended = () => { src.disconnect(); gain.disconnect(); };
      const at = next + m.wait;
      src.start(at);
      let long = buffer.duration / rate;
      if (m.ring && m.ring + 0.25 < long) {
        long = m.ring + 0.25;
        gain.gain.setTargetAtTime(0, at + m.ring, 0.05);
        src.stop(at + long);
      }
      this.sounding.push(at + long);
    }
    this.mist(step.fog, step.bad, next);
    this.next += step.seconds;
  }

  /** Lets go of everything a layer is playing, while its next note starts clean. */
  private cut(layer: Layer, at: number): void {
    const { ctx } = this.mix;
    const strip = this.strips[layer];
    const old = strip.into;
    const fresh = new GainNode(ctx, { gain: LAYERS[layer].gain });
    fresh.connect(strip.top ?? strip.pan);
    if (strip.echo) fresh.connect(strip.echo);
    strip.into = fresh;
    old.gain.setTargetAtTime(0, at, 0.09);
    if (!this.mix.hand) setTimeout(() => old.disconnect(), 2500);
  }

  /** Two loops that never stop while there is any mist, turned up and down. */
  private mist(fog: number, bad: number, at: number): void {
    const { mix } = this;
    if (fog < 0.01 && !this.fogs) return;
    if (!this.fogs) {
      const [good, wrong] = [mix.sample('fog'), mix.sample('fog-bad')];
      if (!good || !wrong) return;
      this.fogs = [good, wrong].map((buffer) => {
        const src = new AudioBufferSourceNode(mix.ctx, { buffer, loop: true });
        const gain = new GainNode(mix.ctx, { gain: 0 });
        src.connect(gain).connect(this.strips.air.into);
        src.start(at, Math.random() * buffer.duration);
        return { src, gain };
      });
      this.fogSince = at;
    }
    if (fog >= 0.01) this.fogSince = at;
    this.fogs[0].gain.gain.setTargetAtTime(fog * (1 - bad), at, 0.9);
    this.fogs[1].gain.gain.setTargetAtTime(fog * bad, at, 0.9);
    if (at - this.fogSince > 6) {
      for (const { src, gain } of this.fogs) { src.stop(at); src.onended = () => gain.disconnect(); }
      this.fogs = undefined;
    }
  }
}
