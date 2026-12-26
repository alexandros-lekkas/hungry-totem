/** Tells the band what the match feels like, and has each killer hum as he looks for you. */
import { RUNS } from '../sim/move';
import { posing } from '../sim/gimmick';
import { BLEED_TIME, type Player, type World } from '../sim/game';
import { CAMP, clamp, clearLine, dist } from '../sim/island';
import { Band, CALM_MOOD } from './band';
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

export class Score {
  readonly band: Band;
  private heart: Beat;
  /** A friend is speaking, so the tune waits. */
  talk = false;
  private ghost?: Playing;
  private songIn = 6;
  private farther = 0;
  private song?: Playing;
  private take = 0;
  private scareIn = 0;
  /** How much of the boat is there, 0 to 1. Set from outside. */
  fitted = 0;
  /** 0 to 1: how much of a chase this is. */
  hot = 0;
  /** Smoothed closeness of the killer, 0 to 1. */
  danger = 0;
  /** Long before that: he is on his way, 50 metres off and closer. Only the night knows it. */
  omen = 0;

  constructor(private mix: Mixer) {
    this.band = new Band(mix);
    this.heart = new Beat(mix);
  }

  begin(): void {
    this.stop();
    this.danger = this.omen = this.hot = this.scareIn = 0;
    this.songIn = 5;
  }

  stop(): void {
    this.ghost?.stop(0.8);
    this.song?.stop(0.4);
    this.ghost = this.song = undefined;
    this.band.mood = { ...CALM_MOOD };
  }

  /** The match stands still, and so does he. */
  rest(): void {
    this.song?.stop(0.4);
    this.song = undefined;
    this.band.mood = { ...this.band.mood, near: 0, hot: 0, talk: this.talk };
    this.band.update();
  }

  /** The match is over: the insects may start again. */
  settle(dt: number): void {
    this.danger *= Math.max(0, 1 - dt * 1.5);
    this.omen *= Math.max(0, 1 - dt * 1.5);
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
    const coming = hunted && alive ? clamp((50 - away) / 20, 0, 1) : 0;
    this.omen += (coming - this.omen) * Math.min(1, dt * (coming > this.omen ? 2 : 0.35));
    const boat = world.sailing > 0;

    const running = me.speed > RUNS && near > 0.45 && !boat;
    this.hot = me.status === 'up' ? clamp(this.hot + (running ? dt * 1.6 : -dt * 0.5), 0, 1) : 0;

    // On the ground your own heart is the clock: it slows as time runs out. The rest of the time the band keeps it.
    const ebb = me.status === 'down' ? 1 - clamp(me.bleed / BLEED_TIME, 0, 1) : -1;
    this.heart.run(ebb >= 0, 0.85 + 0.75 * ebb, (_, wait) => mix.play('heart', { bus: 'pulse', gain: 0.6, rate: 1 - 0.12 * ebb, wait }));
    // For the hunted, how close he is; for the hunter, how close they are.
    const hunter = killer === me;
    const prey = loose && hunter ? Math.min(...world.players.filter((p) => p !== me && p.role !== 'killer' && p.status === 'up' && p.hiding < 0).map((p) => dist(p, me))) : Infinity;
    this.band.mood = {
      place: boat ? 'boat' : 'match', near: hunter ? clamp(1 - prey / 24, 0, 1) : d, hot: this.hot, left: world.sailing,
      talk: this.talk, blood: world.bloodMoon, gone: !alive || me.status === 'down', hunter,
      killer: world.killerLook, hidden: me.hiding >= 0, camp: d === 0 && !world.bloodMoon && dist(me, CAMP) < 13,
      engine: world.engine, alone: !world.players.some((p) => p !== me && p.role !== 'killer' && p.status === 'up' && dist(p, me) < 28), fitted: this.fitted,
    };
    // The bars play on the side he is coming from.
    this.band.lean(this.hot > 0.25 && killer && away > 0.5 ? (-(killer.x - me.x) * Math.cos(me.aim) + (killer.z - me.z) * Math.sin(me.aim)) / away : 0);
    this.band.update();

    this.scareIn -= dt;
    if (killer && hunted && me.status === 'up' && me.hiding < 0 && away < 11) {
      const ahead = (Math.sin(me.aim) * (killer.x - me.x) + Math.cos(me.aim) * (killer.z - me.z)) / (away || 1);
      if (ahead > 0.6 && clearLine(me, killer)) {
        // Once for each time he turns up, not again and again while he is after you.
        if (this.scareIn <= 0) { mix.play('shriek', { bus: 'body' }); mix.duck(0.2, 0.9); }
        this.scareIn = 18;
      } else if (this.hot > 0.25) this.scareIn = Math.max(this.scareIn, 12);
    }

    // As a thing he is silent, and the rest of a tune would tell where he lies.
    const lies = world.killerLook === 'junkman' && !!killer && (killer.status !== 'up' || posing(killer));
    if (this.song && (lies || !loose || this.hot > 0.3 || near > 0.7 || (killer?.windup ?? 0) > 0)) { this.song.stop(0.25); this.song = undefined; }
    // The killer sings to itself while it looks for you, and stops when it has found you.
    this.songIn -= dt;
    // You hear him the first time while he is still far off, and not just as he jumps out at you.
    const singing = !!this.song && !this.song.over;
    if (!singing && this.farther > 44 && away <= 44) this.songIn = Math.min(this.songIn, 0.8);
    this.farther = away;
    if (loose && killer !== me && this.songIn <= 0 && !singing) {
      this.songIn = away < 45 ? 7 + Math.random() * 3 : 9 + Math.random() * 8;
      if (!lies && killer.status === 'up' && killer.limp <= 0 && near < 0.3 && this.hot < 0.2) {
        this.song = mix.play(`song-${world.killerLook}`, { at: killer, take: this.take++ % 2 });
        if (this.song && away < 50) mix.duck(0.6, 1.5);
      }
    }
    if (me.status === 'ghost' && world.phase === 'play') this.ghost ??= mix.play('ghostbox', { bus: 'music', fadeIn: 5, wait: 3 });
    else if (this.ghost) { this.ghost.stop(1); this.ghost = undefined; }
  }
}
