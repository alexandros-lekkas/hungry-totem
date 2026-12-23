/** What the bored totem sounds like: it grumbles at the killer, and the ground growls for everybody. From `Player.bored` and `Player.under` alone. */
import { MOVED, OPENS } from '../sim/bored';
import type { Player } from '../sim/game';
import type { Mixer } from './mixer';

export class Bored {
  private was = 0;
  private wait = 0;
  private told = false;

  update(mix: Mixer, k: Player | undefined, mine: boolean, dt: number): void {
    if (!k) return;
    const [bored, t, was] = [k.bored ?? 0, k.under ?? 0, this.was];
    this.was = t;
    const spot = mine ? { bus: 'body' as const } : { at: { x: k.x, y: k.y + 0.5, z: k.z } };
    // Closer together and louder, the longer he stays.
    this.wait -= dt;
    if (mine && bored > 0.04 && t <= 0 && this.wait <= 0) {
      mix.play('gimmick-fedup', { bus: 'body', gain: 0.55 + 0.5 * bored, rate: 0.9 + 0.12 * bored });
      this.wait = 3.4 - 1.2 * bored;
    } else if (bored <= 0) this.wait = Math.min(this.wait, 0.1);
    if (t > 0 && was <= 0 && t < MOVED) {
      mix.play('gimmick-pulled', spot);
      // The others hear it wherever they are, from nowhere in particular: he is gone from where he was.
      if (!mine) mix.play('gimmick-rumble', { bus: 'body', gain: 0.45, rate: 0.82 });
      this.told = false;
    }
    if (t >= MOVED && was < MOVED) {
      mix.play('gimmick-rumble', { ...spot, gain: mine ? 0.6 : 1 });
      this.told = false;
    }
    if (t >= OPENS && !this.told) { this.told = true; mix.play('gimmick-out', spot); }
    if (t <= 0) this.told = true;
  }
}
