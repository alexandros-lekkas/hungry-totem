/** All sound is made on the spot with Web Audio, so there are no files to load. */
import type { SoundName } from './sim/game';
import { dist, type Vec2 } from './sim/island';

export class Sound {
  private ctx?: AudioContext;
  private out!: GainNode;
  private noise!: AudioBuffer;
  private beatIn = 0;
  private stepIn = 0;
  muted = false;

  /** Browsers only allow sound after a click. */
  wake(): void {
    if (this.ctx) {
      void this.ctx.resume();
      return;
    }
    const ctx = (this.ctx = new AudioContext());
    this.out = ctx.createGain();
    this.out.gain.value = 0.55;
    const limit = ctx.createDynamicsCompressor();
    this.out.connect(limit).connect(ctx.destination);
    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    this.sea();
  }

  mute(on: boolean): void {
    this.muted = on;
    if (this.ctx) this.out.gain.value = on ? 0 : 0.55;
  }

  private sea(): void {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const low = ctx.createBiquadFilter();
    low.type = 'lowpass';
    low.frequency.value = 420;
    const gain = ctx.createGain();
    gain.gain.value = 0.05;
    const swell = ctx.createOscillator();
    swell.frequency.value = 0.11;
    const depth = ctx.createGain();
    depth.gain.value = 0.035;
    swell.connect(depth).connect(gain.gain);
    src.connect(low).connect(gain).connect(this.out);
    src.start();
    swell.start();
  }

  private tone(type: OscillatorType, from: number, to: number, length: number, volume: number, pan = 0, delay = 0): void {
    const ctx = this.ctx;
    if (!ctx || volume < 0.004) return;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + length);
    this.shape(osc, t, length, volume, pan);
  }

  private hiss(freq: number, q: number, length: number, volume: number, pan = 0, delay = 0): void {
    const ctx = this.ctx;
    if (!ctx || volume < 0.004) return;
    const t = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = freq;
    band.Q.value = q;
    src.connect(band);
    this.shape(src, t, length, volume, pan, band);
  }

  private shape(src: AudioScheduledSourceNode, t: number, length: number, volume: number, pan: number, tail: AudioNode = src): void {
    const ctx = this.ctx!;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(volume, t + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0008, t + length);
    const panner = ctx.createStereoPanner();
    panner.pan.value = pan;
    tail.connect(gain).connect(panner).connect(this.out);
    src.start(t);
    src.stop(t + length + 0.05);
  }

  play(name: SoundName | 'tip' | 'win' | 'lose' | 'step', at?: Vec2, ear?: Vec2 & { yaw: number }): void {
    let v = 1;
    let pan = 0;
    if (at && ear) {
      const d = dist(at, ear);
      const range = name === 'yell' || name === 'engine' || name === 'moon' ? 45 : 14;
      v = 1 / (1 + (d / range) ** 2 * 3);
      if (d > 0.5) pan = Math.max(-0.8, Math.min(0.8, (-(at.x - ear.x) * Math.cos(ear.yaw) + (at.z - ear.z) * Math.sin(ear.yaw)) / d));
    }
    switch (name) {
      case 'hit': this.hiss(260, 0.8, 0.2, 0.9 * v, pan); this.tone('sine', 190, 45, 0.25, 0.8 * v, pan); this.tone('triangle', 900, 260, 0.13, 0.22 * v, pan); break;
      case 'swing': this.hiss(700, 1.4, 0.32, 0.4 * v, pan); break;
      case 'throw': this.hiss(1500, 1.5, 0.18, 0.25 * v, pan); break;
      case 'thud': this.tone('sine', 130, 50, 0.16, 0.45 * v, pan); this.hiss(320, 1, 0.09, 0.2 * v, pan); break;
      case 'eat': for (let i = 0; i < 4; i++) this.hiss(900 + (i % 2) * 500, 2.5, 0.09, 0.5 * v, pan, i * 0.13); this.tone('sawtooth', 95, 55, 0.4, 0.22 * v, pan, 0.6); break;
      case 'yell': for (const [f, d] of [[210, 0], [262, 0.05], [157, 0.1]]) this.tone('sawtooth', f * 1.7, f, 1.1, 0.27 * v, pan, d); this.hiss(1100, 0.7, 0.9, 0.3 * v, pan); break;
      case 'tip': for (let i = 0; i < 6; i++) this.tone('square', 130 + ((i * 53) % 90), 105, 0.085, 0.07, 0, i * 0.095); break;
      case 'pickup': this.tone('triangle', 420, 660, 0.12, 0.25 * v, pan); break;
      case 'install': for (let i = 0; i < 3; i++) this.tone('square', 640 - i * 60, 420, 0.06, 0.16 * v, pan, i * 0.12); this.tone('triangle', 520, 1040, 0.35, 0.28 * v, pan, 0.4); break;
      case 'engine': for (let i = 0; i < 4; i++) this.tone('sawtooth', 62 + i * 7, 46, 0.12, 0.35 * v, pan, i * 0.11); break;
      case 'down': this.tone('triangle', 520, 90, 0.9, 0.35 * v, pan); break;
      case 'revive': [392, 523, 659].forEach((f, i) => this.tone('triangle', f, f, 0.22, 0.26 * v, pan, i * 0.1)); break;
      case 'hide': this.hiss(2400, 0.8, 0.28, 0.28 * v, pan); break;
      case 'splash': this.hiss(800, 0.5, 0.55, 0.5 * v, pan); break;
      case 'jump': this.tone('sine', 240, 420, 0.12, 0.12 * v, pan); break;
      case 'moon': for (const f of [55, 58.3, 82.4, 110]) this.tone('sawtooth', f, f * 0.97, 4, 0.2); break;
      case 'win': [392, 494, 587, 784, 988].forEach((f, i) => this.tone('triangle', f, f, 0.5, 0.24, 0, i * 0.13)); break;
      case 'lose': [330, 311, 294, 220].forEach((f, i) => this.tone('triangle', f, f * 0.98, 0.55, 0.24, 0, i * 0.24)); break;
      case 'step': this.hiss(420 + Math.random() * 160, 1.2, 0.07, 0.13 * v, pan); break;
    }
  }

  /** Footsteps, and a heartbeat that speeds up as the killer gets close. */
  tick(dt: number, speed: number, danger: number): void {
    this.stepIn -= dt * speed;
    if (this.stepIn <= 0 && speed > 1) {
      this.stepIn = 1.75;
      this.play('step');
    }
    this.beatIn -= dt;
    if (danger <= 0 || this.beatIn > 0) return;
    this.beatIn = 1.05 - danger * 0.62;
    this.tone('sine', 66, 40, 0.15, 0.25 + danger * 0.55);
    this.tone('sine', 58, 36, 0.17, 0.18 + danger * 0.42, 0, 0.17);
  }
}
