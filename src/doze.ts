/**
 * The Junkman starts the night as a part, on his own screen only: while he waits to wake up he already lies there. To everybody else he stands where he
 * stands, and the host knows nothing of it. Awake, the page presses his own key for him if nobody can see him: then he really is the part.
 * If somebody can, or once he walks, he simply stands up.
 */
import { likeness, posing, watched } from './sim/gimmick';
import { isAsked } from './sim/deal';
import type { World } from './sim/game';
import type { Input } from './sim/move';
import { made } from './sim/twists/chaos';
import { unarmed, waking } from './sim/prowl';

/** So long the host has to answer the key. */
const ANSWER = 1.5;

export class Doze {
  /** What he lies there as. Nothing once he is up: it happens once a match. */
  private as: number | undefined;
  /** He has seen himself lie there. */
  private drawn = false;
  private over = false;
  private asked = -1;
  private map = -1;
  private time = 0;

  /** Each tick, with his keys on their way to the host. */
  step(w: World, me: number, input: Input): void {
    // Another match. A new host goes on with this one.
    if (w.map !== this.map || w.time < this.time - 5) Object.assign(this, { as: undefined, drawn: false, over: false, asked: -1, map: w.map });
    this.time = w.time;
    if (this.over || w.phase === 'reveal') return;
    const k = w.players[me];
    const walks = !!(input.mx || input.mz || input.jump || input.feed);
    if (w.phase !== 'play' || w.lesson || w.duel || w.killerLook !== 'junkman' || k?.role !== 'killer' || k.status !== 'up' || k.limp > 0 || k.under > 0 || k.snared > 0 || k.windup > 0 || made(w, k)
      // Whoever walks from the very first moment still sees himself get up.
      || (walks && (this.drawn || !waking(w))) || (input.act && w.killerWait <= 0) || posing(k)) return this.rise();
    if (this.asked >= 0) return w.time - this.asked > ANSWER ? this.rise() : undefined;
    if (waking(w)) this.as ??= likeness(w, k);
    else if (this.as === undefined || unarmed(w, k) || isAsked(k.deal) || watched(w, k)) this.rise();
    else {
      input.feed = true;
      this.asked = w.time;
    }
  }
  private rise(): void {
    this.over = true;
    this.as = undefined;
  }

  /** The match as his own screen shows it. */
  see(w: World, me: number): World {
    const { as } = this;
    if (as === undefined || w.phase !== 'play' || posing(w.players[me])) return w;
    this.drawn = true;
    return { ...w, players: w.players.map((p) => (p.id === me ? { ...p, guise: as } : p)) };
  }
}
