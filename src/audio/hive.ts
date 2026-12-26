/** Bees, heard: a hum at whoever has the nest, a crack, and then all of them, higher the nearer they are. */
import { swarming } from '../sim/hive';
import type { Player, World } from '../sim/game';
import type { Recipe } from './bank';
import { blank, filter, hiss, level, looped, mix, pluck, saw, shape, strike } from './dsp';
import type { Mixer } from './mixer';
import { CRATE, higher, jitter, puff } from './stuff';

export const HIVES: Record<string, Recipe> = {
  'hive-buzz': { lufs: -24, takes: 1, loop: true, near: 3, far: 26, make: (rng) => {
    const x = blank(3.3);
    for (let n = 0; n < 7; n++) {
      const [f, s, d] = [178 + n * 13 + rng() * 9, 0.7 + rng() * 1.6, rng() * 6];
      const v = saw((t) => f * (1 + 0.05 * Math.sin(t * s * 6.28 + d) + 0.02 * Math.sin(t * 31 + d)), 3.3, rng());
      mix(x, shape(filter(v, 'band', (t) => 700 + 380 * Math.sin(t * s * 5 + d), 0.8), (t) => 0.55 + 0.45 * Math.sin(t * s * 6.28 + d * 2)), 0, 0.4);
    }
    return looped(level(x), 0.3);
  } },
  'hive-break': { lufs: -18, takes: 1, near: 6, far: 45, make: (rng) => {
    const x = blank(0.6);
    mix(x, strike(jitter(rng, higher(CRATE, 1.9, 0.6)), 0.25, 0.0005), 0, 0.9);
    mix(x, level(puff(rng, 500, 5200, 0.002, 0.16)), 0, 0.7);
    for (let n = 0; n < 6; n++) mix(x, level(shape(filter(hiss(0.05, rng), 'band', 1400 + 900 * rng(), 1), pluck(0.001, 0.045))), 0.05 + 0.05 * n + 0.03 * rng(), 0.35);
    return x;
  } },
};

type Hum = { stop(fade: number): void };
export class HiveSound {
  private hums = new Map<string, { hum: Hum; at: { x: number; y: number; z: number } }>();

  update(mix: Mixer, world: World, me: Player, _dt: number): void {
    for (const i of world.items) {
      if (i.kind !== 'hive') continue;
      const p = world.players.find((q) => q.gadget === i.id && q.status === 'up');
      this.hum(mix, `home${i.id}`, !!p || (i.holder === -1 && i.stuck <= 0), p ?? i, 0.35, 0.85);
      this.hum(mix, `out${i.id}`, swarming(i), i, 1, Math.hypot(i.x - me.x, i.z - me.z) < 1.6 ? 1.25 : 1.05);
    }
  }

  private hum(mix: Mixer, key: string, on: boolean, { x, y, z }: { x: number; y: number; z: number }, gain: number, rate: number): void {
    const had = this.hums.get(key);
    if (had) Object.assign(had.at, { x, y, z });
    if (on === !!had) return;
    if (!on) { had!.hum.stop(0.25); this.hums.delete(key); return; }
    const at = { x, y, z };
    const hum = mix.play('hive-buzz', { at, gain, rate, loop: true, fadeIn: 0.15 });
    if (hum) this.hums.set(key, { hum, at });
  }
}
