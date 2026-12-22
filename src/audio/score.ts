/** Music that follows the match: a heart, two low notes that hurry, shivering strings, and each killer's own tune. */
import { BLEED_TIME, type Player, type World } from '../sim/game';
import { clamp, clearLine, dist } from '../sim/island';
import type { Mixer, Playing } from './mixer';

/** Keeps a beat on the sound clock, which never drifts or stutters. */
export class Beat {
  private last = 0;
  private n = 0;
  constructor(private mix: { readonly now: number }) {}
  /** Calls `hit` a little ahead of each beat with how long to wait. */
  run(on: boolean, gap: number, hit: (n: number, wait: number) => void): void {
    const now = this.mix.now;
    if (!on) { this.last = 0; this.n = 0; return; }
    // Counted from the last beat, so when it gets faster nobody sits out the rest of a slow one.
    let next = this.last + gap;
    if (next < now - 0.1) next = now + 0.03;
    if (next > now + 0.2) return;
    hit(this.n++, Math.max(0, next - now));
    this.last = next;
  }
}

/** Notes over the chase, as places in the four takes of `chase-high`. */
const RUN = [[0, 3, 0, 2, 1, 2, 0, 3, 0, 1, 2, 1, 0, 3, 2, 3], [1, 0, 1, 0, 2, 1, 2, 1, 1, 2, 3, 2, 1, 0, 3, 0]];

export class Score {
  private heart: Beat;
  private toes: Beat;
  private chase: Beat;
  private shiver?: Playing;
  private ghost?: Playing;
  private songIn = 6;
  private song?: Playing;
  private take = 0;
  private toeIn = 50;
  private scareIn = 0;
  /** 0 to 1: how much of a chase this is. */
  hot = 0;
  private stray: Playing[] = [];
  /** Smoothed closeness of the killer, 0 to 1. */
  danger = 0;

  constructor(private mix: Mixer) {
    this.heart = new Beat(mix);
    this.toes = new Beat(mix);
    this.chase = new Beat(mix);
  }

  begin(): void {
    this.stop();
    this.danger = this.hot = this.scareIn = 0;
    this.songIn = 5;
    this.toeIn = 45 + Math.random() * 60;
  }

  stop(): void {
    this.shiver?.stop(0.4);
    this.ghost?.stop(0.8);
    this.song?.stop(0.4);
    this.shiver = this.ghost = this.song = undefined;
    this.hush();
  }

  /** Takes back notes that were set out ahead of time. */
  private hush(): void {
    for (const v of this.stray.splice(0)) v.stop(0.1);
  }

  /** The match is over: the insects may start again. */
  settle(dt: number): void {
    this.danger *= Math.max(0, 1 - dt * 1.5);
  }

  update(dt: number, world: World, me: Player): void {
    const { mix } = this;
    const killer = world.players.find((p) => p.role === 'killer');
    const loose = !!killer && world.phase === 'play' && world.killerWait <= 0;
    const alive = me.status === 'up' || me.status === 'down';
    const away = killer ? dist(killer, me) : 99;
    const hunted = loose && alive && killer !== me;
    const near = hunted ? clamp(1 - away / 24, 0, 1) * (killer.limp > 0 ? 0.5 : 1) : 0;
    // Quick to rise, slow to settle.
    this.danger += (near - this.danger) * Math.min(1, dt * (near > this.danger ? 5 : 0.9));
    const d = this.danger < 0.02 ? 0 : this.danger;
    const boat = world.sailing > 0;

    const running = me.speed > 5 && near > 0.45 && !boat;
    this.hot = me.status === 'up' ? clamp(this.hot + (running ? dt * 1.6 : -dt * 0.5), 0, 1) : 0;

    // On the ground your own heart is the clock: it slows as time runs out.
    const ebb = me.status === 'down' ? 1 - clamp(me.bleed / BLEED_TIME, 0, 1) : -1;
    if (ebb >= 0) this.heart.run(true, 0.85 + 0.75 * ebb, (_, wait) => mix.play('heart', { bus: 'pulse', gain: 0.6, rate: 1 - 0.12 * ebb, wait }));
    else this.heart.run(d > 0, 1.02 - 0.58 * d, (_, wait) => mix.play('heart', { bus: 'pulse', gain: (0.35 + 0.65 * d) * (1 - 0.4 * this.hot), rate: 0.95 + 0.12 * d, wait }));
    // The two notes: for the hunted, how close he is; for the hunter, how close they are.
    const prey = loose && killer === me ? Math.min(...world.players.filter((p) => p !== me && p.role !== 'killer' && p.status === 'up' && p.hiding < 0).map((p) => dist(p, me))) : Infinity;
    const lust = clamp(1 - prey / 16, 0, 1);
    const toes = lust > 0.05 ? 0.12 + 0.35 * lust : d > 0.22 ? this.hot > 0.5 ? 0 : clamp((d - 0.15) * 1.3, 0.2, 1) * (1 - this.hot) : 0;
    this.toes.run(toes > 0 && !boat, lust > 0.05 ? 0.9 - 0.35 * lust : 0.92 - 0.62 * clamp((d - 0.2) / 0.75, 0, 1), (n, wait) => {
      // Two notes and a rest while he is only near. The rests go when he is here.
      if (Math.max(d, lust) < 0.6 && n % 4 > 1) return;
      mix.play(n % 2 ? 'toe-high' : 'toe-low', { bus: 'music', gain: toes, wait });
    });
    // The nearer he is, the louder it runs, and the bars play on the side he is coming from.
    const push = this.hot * (0.18 + 0.32 * near);
    const side = killer && away > 0.5 ? (-(killer.x - me.x) * Math.cos(me.aim) + (killer.z - me.z) * Math.sin(me.aim)) / away : 0;
    this.chase.run(this.hot > 0.25, 0.178 - 0.022 * near, (n, wait) => {
      // A breath every fourth bar, and nothing on top of the drum for the bar after it.
      if (n % 32 > 29) return;
      if (n % 2 === 0 && (n % 32 < 16 || n % 32 > 23)) mix.play('chase-low', { bus: 'music', gain: push * (n % 8 ? 0.6 : 0.95), take: n % 8 === 6 ? 1 : 0, rate: n % 16 > 11 ? 1.06 : 1, wait });
      if (n > 31 && n % 32 < 8) return;
      const note = RUN[(n >> 5) & 1][n % 16];
      mix.play('chase-high', { bus: 'music', pan: 0.7 * side, gain: push * (n % 4 ? 0.6 : 1), take: note, wait });
      // It has gone on for a while now: the same tune an octave up, between the beats.
      if (n > 47 && n % 4 === 2 && away < 6) mix.play('chase-high', { bus: 'music', pan: -0.7 * side, gain: push * 0.5, rate: 2, take: note, wait });
    });
    const tremble = clamp((d - 0.55) / 0.4, 0, 1);
    if (tremble > 0 && !this.shiver) this.shiver = mix.play('shiver', { bus: 'music', gain: 0 });
    this.shiver?.fade(Math.round(tremble * (1 - 0.35 * this.hot) * 20) / 20, 0.5);
    if (d < 0.3 && this.shiver) { this.shiver.stop(1); this.shiver = undefined; }

    // Now and then the two notes come for no reason at all.
    this.toeIn -= dt;
    if (this.toeIn <= 0) {
      this.toeIn = 60 + Math.random() * 120;
      if (d === 0 && alive && loose && !boat) for (let i = 0; i < 6; i++) this.stray.push(...[mix.play(i % 2 ? 'toe-high' : 'toe-low', { bus: 'music', gain: 0.6, wait: i * 0.62 + Math.floor(i / 2) * 0.7 })].filter((v) => v !== undefined));
    }
    if (d > 0 && this.stray.length) this.hush();

    this.scareIn -= dt;
    if (killer && hunted && me.status === 'up' && me.hiding < 0 && away < 11 && this.scareIn <= 0) {
      const ahead = (Math.sin(me.aim) * (killer.x - me.x) + Math.cos(me.aim) * (killer.z - me.z)) / (away || 1);
      if (ahead > 0.6 && clearLine(me, killer)) { this.scareIn = 25; mix.play('shriek', { bus: 'body' }); mix.duck(0.2, 0.9); }
    }

    if (this.song && (this.hot > 0.3 || near > 0.7 || (killer?.windup ?? 0) > 0)) { this.song.stop(0.25); this.song = undefined; }
    // The killer sings to itself while it looks for you, and stops when it has found you.
    this.songIn -= dt;
    if (loose && killer !== me && this.songIn <= 0) {
      this.songIn = away < 45 ? 7 + Math.random() * 3 : 9 + Math.random() * 8;
      if (killer.status === 'up' && killer.limp <= 0 && near < 0.65 && this.hot < 0.2) this.song = mix.play(`song-${world.killerLook}`, { at: killer, take: this.take++ % 2 });
      if (this.song && away < 50) mix.duck(0.6, 1.5);
    }
    if (me.status === 'ghost' && world.phase === 'play') this.ghost ??= mix.play('ghostbox', { bus: 'music', fadeIn: 5, wait: 3 });
    else if (this.ghost) { this.ghost.stop(1); this.ghost = undefined; }
  }
}
