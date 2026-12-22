/** Everything tools/things.mjs can bake. */
import type { Thing } from './clay';
import * as goods from './goods';
import { totem } from './totem';

export const THINGS: Record<string, () => Thing> = {
  totem: () => totem(),
  giant: () => totem(true),
  // The same old one for places where many stand together.
  idol: () => { const t = totem(true); return { ...t, cell: 0.021, parts: t.parts.map((p) => ({ ...p, cell: p.bright ? 0.012 : undefined, loose: (p.loose ?? 1) * 1.3 })) }; },
  ...goods,
};
