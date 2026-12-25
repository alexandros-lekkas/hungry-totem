/**
 * Emotes: which there are and when one may start, goes on or ends. The host decides; everybody else is told a small
 * number. Survivors and the traitor have exactly the same ones, and nothing here asks which of the two someone is.
 */
import { masked } from './gimmick';
import { Pose } from './move';
import type { Input, Player } from './game';

export const Emote = { none: 0, wave: 1, point: 2, come: 3, hush: 4, thumb: 5, shiver: 6, sit: 7, dance: 8, own: 9 } as const;
/** In the order of the keys. The ninth is the killer's own, and not for a borrowed face: no friend can do it. */
export const EMOTES = ['wave', 'point', 'come', 'hush', 'thumb', 'shiver', 'sit', 'dance', 'own'] as const;
export type EmoteName = (typeof EMOTES)[number];

/** Seconds each one lasts. Sitting and dancing go on until you do something else. */
export const EMOTE_TIME = [0, 2.4, 2.8, 2.5, 2.7, 2.2, 3.4, Infinity, Infinity, 4.2];
/** Seconds from the start of one to the start of the next. */
export const EMOTE_PAUSE = 1;
/** Between two of them everybody has to see a moment of nothing. */
const GAP = 0.3;
/** A key pressed a moment too early, still running or still in the last one, counts as soon as it can. */
const PATIENCE = 0.45;

/** Someone standing about with empty hands, or a ghost, whom nothing stops and nobody alive sees. */
const idle = (p: Player) => p.status === 'ghost' || p.status === 'up' && p.hiding < 0 && p.limp <= 0 && p.stun <= 0 && p.windup <= 0 && p.hold <= 0 && p.snared <= 0
  && p.heldBy < 0 && p.carry < 0 && p.grip < 0 && p.grounded && (p.pose === Pose.stand || p.pose === Pose.low) && Math.hypot(p.vx, p.vz) < 1;
/** The dead float along while they dance: whoever they dance for walks on. */
const busy = (p: Player, i: Input) => i.act || i.feed || (p.status !== 'ghost' && (Math.hypot(i.mx, i.mz) > 0.05 || i.jump || i.drop || i.grab || i.use || i.tapUse));

interface Memory { from: number; hp: number; want: number; wanted: number; ended: number }

export class Emotes {
  private people = new Map<number, Memory>();

  private of(p: Player): Memory {
    let m = this.people.get(p.id);
    if (!m) this.people.set(p.id, (m = { from: -9, hp: p.hp, want: 0, wanted: -9, ended: -9 }));
    return m;
  }

  private stop(p: Player, m: Memory, now: number): void {
    p.emote = Emote.none;
    p.tilt = 0;
    m.ended = now;
  }

  /** The totem has somebody dance (twists/chaos.ts), or lets go of them. */
  make(p: Player, on: boolean, now: number): void {
    if (on) {
      Object.assign(this.of(p), { from: now, hp: p.hp, want: 0 });
      Object.assign(p, { emote: Emote.dance, tilt: 0, vx: 0, vz: 0, hold: 0 });
    } else if (p.emote === Emote.dance) this.stop(p, this.of(p), now);
  }

  /** Every time a player's keys are used. `held`: they cannot help it. */
  press(p: Player, input: Input, now: number, held = false): void {
    if (held) return;
    if (!p.emote && !input.emote && !this.people.get(p.id)?.want) return;
    const m = this.of(p);
    const asked = Math.trunc(input.emote) || 0;
    if (asked > 0 && asked < (p.role === 'killer' && !masked(p) ? Emote.own + 1 : Emote.own)) {
      // The same again: stand up, or stop dancing.
      if (asked === p.emote && EMOTE_TIME[asked] === Infinity) {
        if (now - m.from > GAP) this.stop(p, m, now);
      } else if (asked !== p.emote) {
        m.want = asked;
        m.wanted = now;
      }
    }
    if (p.emote && (busy(p, input) || !idle(p))) this.stop(p, m, now);
    if (!m.want) return;
    if (now - m.wanted > (p.emote ? EMOTE_PAUSE : PATIENCE)) m.want = 0;
    else if (now - m.from >= EMOTE_PAUSE && !busy(p, input) && idle(p)) {
      if (p.emote) this.stop(p, m, now);
      if (now - m.ended < GAP) return;
      p.emote = m.want;
      m.want = 0;
      m.from = now;
      m.hp = p.hp;
    }
    if (p.emote === Emote.point) p.tilt = Math.max(-1.2, Math.min(1.2, input.pitch));
  }

  /** Every tick: time runs out, and whatever happens to someone ends it. */
  step(players: Player[], now: number): void {
    for (const p of players) {
      if (!p.emote) continue;
      const m = this.of(p);
      if (now - m.from > EMOTE_TIME[p.emote] || !idle(p) || p.hp < m.hp) this.stop(p, m, now);
      else m.hp = p.hp;
    }
  }
}
