/** Firecrackers, heard: the fuse in a hand, and bangs that are the musket's own, so that from afar nobody can tell. Each follows what is seen. */
import { BANGS, bangs, banging } from '../sim/crackers';
import { numberOf, running } from '../sim/gadgets';
import type { Player, World } from '../sim/game';
import { dist } from '../sim/island';
import type { Mixer } from './mixer';

const SPEED = 340;
const NEAR = 60;

export class CrackerSound {
  private hiss = new Map<string, { stop(fade: number): void }>();
  private left = new Map<number, number>();
  private count = 0;

  update(mix: Mixer, world: World, me: Player, dt: number): void {
    const lit = numberOf('crackers');
    for (const p of world.players) this.fuse(mix, `hand${p.id}`, p.using === lit, p === me ? undefined : { x: p.x, y: p.y + 1.1, z: p.z });
    for (const i of world.items) {
      if (i.kind !== 'crackers') continue;
      const on = running(i);
      this.fuse(mix, `item${i.id}`, on && !banging(i), i);
      if (!on) { this.left.delete(i.id); continue; }
      const was = this.left.get(i.id) ?? i.stuck + dt;
      let left = was - dt;
      if (Math.abs(left - i.stuck) > 0.2) left = i.stuck;
      this.left.set(i.id, left);
      if (left > BANGS) continue;
      const n = Math.min(2, bangs(Math.min(was, BANGS + 1e-6), left));
      for (let k = 0; k < n; k++) this.bang(mix, me, { x: i.x, y: i.y, z: i.z }, was > BANGS - 0.05 && k === 0);
    }
  }

  private fuse(mix: Mixer, key: string, on: boolean, at?: { x: number; y: number; z: number }): void {
    if (on === this.hiss.has(key)) return;
    if (on) {
      const hiss = mix.play('musket-hiss', { ...(at ? { at } : { bus: 'body' as const }), rate: 1.5, loop: true });
      if (hiss) this.hiss.set(key, hiss);
      return;
    }
    this.hiss.get(key)!.stop(0.04);
    this.hiss.delete(key);
  }

  /** The first one is the whole musket. After it they are shorter, and never two alike. */
  private bang(mix: Mixer, me: Player, at: { x: number; y: number; z: number }, first: boolean): void {
    const far = dist(me, at);
    const wait = far / SPEED;
    this.count = first ? 0 : this.count + 1;
    const loud = first ? 1 : 0.42 + 0.33 * Math.random();
    if (far < NEAR + 15) {
      mix.play('musket-bang', { at, wait, gain: loud, rate: first ? 1 : 0.95 + 0.4 * Math.random(), ...(!first && { hold: 0.22 }) });
      if (first && far < 30) mix.duck(0.45, 0.8);
    }
    // Over the hill only some of them are told apart.
    if (far > NEAR * 0.6 && (first || this.count % 4 === 0)) mix.play('musket-far', { at, wait, gain: Math.min(1, far / NEAR) * (first ? 1 : 0.6), rate: 0.95 + 0.1 * Math.random() });
  }
}
