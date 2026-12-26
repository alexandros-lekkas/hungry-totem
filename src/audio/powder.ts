/** Powder kegs, heard (sim/powder.ts): a hiss that climbs until everybody knows it is time, the blast, and the same blast rolling over the hills. */
import type { GameEvent, Player, World } from '../sim/game';
import { dist } from '../sim/island';
import { BURN, burning } from '../sim/powder';
import { HISS, left, lit } from '../sim/cannon';
import { Pose } from '../sim/move';
import { theGun } from '../sim/shot';
import type { Mixer } from './mixer';

/** Sound takes its time over an island. */
const SPEED = 340;
const NEAR = 60;
const PIECE = 0.42;

export class KegSound {
  private due = new Map<number, number>();

  update(mix: Mixer, world: World, dt: number): void {
    const now = burning(world);
    for (const prop of this.due.keys()) if (!now.some((k) => k.prop === prop)) this.due.delete(prop);
    for (const k of now) {
      const left = (this.due.get(k.prop) ?? 0) - dt;
      this.due.set(k.prop, left);
      if (left > 0) continue;
      // Piece by piece, so that it stays with a keg that rolls or is carried, and rises whenever it began.
      const heat = 1 - Math.min(1, k.left / BURN);
      this.due.set(k.prop, PIECE / (1 + 0.5 * heat));
      mix.play('blast-hiss', { at: { x: k.x, y: k.y + 0.6, z: k.z }, rate: 0.85 + 0.65 * heat, gain: 0.55 + 0.45 * heat });
    }
  }

  private next = 0;
  private flying = new Set<number>();
  /** The fuse of the cannon hisses the same way, and whoever flies out of it screams. */
  cannon(mix: Mixer, world: World, dt: number): void {
    const g = theGun();
    if (!g) return;
    this.next -= dt;
    if (lit(world) && this.next <= 0) {
      const heat = 1 - left(world) / HISS;
      this.next = PIECE / (1 + 0.5 * heat);
      mix.play('blast-hiss', { at: { x: g.x, y: g.y + 1.6, z: g.z }, rate: 0.95 + 0.65 * heat, gain: 0.7 + 0.45 * heat });
    }
    for (const p of world.players) {
      if (p.pose !== Pose.fly) { this.flying.delete(p.id); continue; }
      if (this.flying.has(p.id)) continue;
      this.flying.add(p.id);
      mix.play('wail', { at: p, wait: 0.25, rate: 1.25 + (p.look % 8) * 0.04 });
    }
  }

  bang(mix: Mixer, me: Player, e: Extract<GameEvent, { type: 'blast' }>): void {
    const far = dist(me, e);
    const at = { x: e.x, y: e.y, z: e.z };
    const wait = far / SPEED;
    if (far < NEAR + 15) {
      mix.play('blast-bang', { at, wait });
      // Only the game steps back. Voices do not go through here.
      if (far < 35) mix.duck(0.25, 1.1);
    }
    if (far > NEAR * 0.6) mix.play('blast-far', { at, wait, gain: Math.min(1, far / NEAR) });
  }
}
