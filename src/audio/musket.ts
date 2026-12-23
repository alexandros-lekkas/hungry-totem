/** The musket, heard: the fuse, the bang near by, the same bang rolling over the hills, and the ramrod. Each follows what is seen, so the shooter hears it at once. */
import type { Player, World } from '../sim/game';
import { dist } from '../sim/island';
import { gunOf } from '../sim/musket';
import type { Mixer } from './mixer';

/** Sound takes its time over an island. */
const SPEED = 340;
/** From here on only the boom comes over the hill. */
const NEAR = 60;

export class GunSound {
  private was: { fuse: number; ram: number }[] = [];
  private hiss = new Map<number, { stop(fade: number): void }>();

  update(mix: Mixer, world: World, me: Player): void {
    world.players.forEach((p, i) => {
      const was = this.was[i] ?? { fuse: p.fuse, ram: p.ram };
      this.was[i] = { fuse: p.fuse, ram: p.ram };
      const at = { x: p.x, y: p.y + 1.2, z: p.z };
      const spot = p === me ? { bus: 'body' as const } : { at };
      if (p.fuse > 0 && was.fuse <= 0 && gunOf(world, p)) {
        const hiss = mix.play('musket-hiss', { ...spot, rate: 1.7 });
        if (hiss) this.hiss.set(i, hiss);
      }
      if (p.fuse <= 0 && was.fuse > 0) {
        this.hiss.get(i)?.stop(0.03);
        this.hiss.delete(i);
        if (p.fuse < 0) this.bang(mix, me, p, at);
      }
      // The rod goes down about once a second for as long as they stand still.
      if (p.ram > 0.3 && Math.floor((p.ram - 0.3) / 1.5) !== Math.floor((was.ram - 0.3) / 1.5) && p.ram < 4) mix.play('musket-ram', spot);
    });
  }

  private bang(mix: Mixer, me: Player, p: Player, at: { x: number; y: number; z: number }): void {
    const far = dist(me, p);
    const wait = far / SPEED;
    if (far < NEAR + 15) {
      mix.play('musket-bang', { ...(p === me ? { bus: 'body' as const } : { at }), wait });
      if (far < 30) mix.duck(p === me ? 0.25 : 0.35, 0.9);
    }
    // From the other end of the island too: everybody knows, and knows where.
    if (far > NEAR * 0.6) mix.play('musket-far', { at, wait, gain: Math.min(1, far / NEAR) });
  }
}
