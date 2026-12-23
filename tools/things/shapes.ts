/** Everything tools/things.mjs can bake. */
import type { Thing } from './clay';
import * as goods from './goods';
import { cock, musket, powder } from './musket';
import { totem } from './totem';

/** The tools that shape them are not things themselves. */
const { coat, slab, torus, bar, ...plain } = goods;

export const THINGS: Record<string, () => Thing> = {
  totem: () => totem(),
  giant: () => totem(true),
  // The same old one for places where many stand together.
  idol: () => { const t = totem(true, 0.3); return { ...t, cell: 0.017, parts: t.parts.map((p) => ({ ...p, cell: p.bright ? 0.006 : undefined, loose: (p.loose ?? 1) * 1.1 })) }; },
  ...plain, musket, cock, powder,
};
