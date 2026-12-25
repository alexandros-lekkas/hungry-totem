/**
 * On the night of everything (twists/chaos.ts) far more lies about: something at every place, muskets and powder all over the island.
 * They have their own luck, taken from the island, as the musket has: what else is where does not change, and other nights are as ever.
 */
import { spotFor, unsteady } from './arrive';
import type { ItemKind, World } from './game';
import { CAMP, DOCK, PLACES, dist, makeRng, type Vec2 } from './island';

/** At every place but the boat and his camp. */
const EACH = ['coconut', 'fish', 'bandage'] as const;
/** Besides the one musket and the two horns of every night. */
export const GUNS = 3;
export const POWDER = 6;

export function bounty(w: World, add: (kind: ItemKind, at: Vec2 & { y: number }) => void): void {
  const rng = makeRng((w.map ^ 0x626f756e) >>> 0);
  const places = PLACES.filter((p) => p !== DOCK && p !== CAMP);
  // Not on the beach either: it would roll into the water.
  const lie = (kind: ItemKind, p: Vec2 & { flat: number }): boolean => {
    for (let i = 0; i < 10; i++) {
      const at = spotFor(p, Math.max(6, p.flat * 0.6), rng);
      if (!at || at.y < 0.8 || unsteady(at, w.props) || w.items.some((o) => dist(o, at) < 1.2)) continue;
      add(kind, at);
      return true;
    }
    return false;
  };
  for (const p of places) for (const kind of EACH) lie(kind, p);
  // Each where there is least of its kind so far.
  const spread = (kind: 'musket' | 'powder', n: number) => {
    const full = new Set<Vec2>();
    for (let i = 0; i < n; i++) {
      const far = (p: Vec2) => Math.min(...w.items.filter((o) => o.kind === kind).map((o) => dist(o, p)));
      const next = places.filter((p) => !full.has(p)).sort((a, b) => far(b) - far(a) || a.x - b.x || a.z - b.z)[0];
      if (!next) return;
      full.add(next);
      if (!lie(kind, next)) i--;
    }
  };
  spread('musket', GUNS);
  spread('powder', POWDER);
}
