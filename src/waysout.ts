/** The ways off this island tonight, the same for everybody. Each has one sign, on the map, in the corner and over the thing itself. */
import { basketAt } from './sim/balloon';
import type { World } from './sim/game';
import { PIER, landHeight, type Vec2 } from './sim/island';
import { twistOf } from './sim/twists';
import { spotOf } from './sim/twists/rowboat';

export interface WayOut { id: 'boat' | 'air' | 'row'; sign: string; at: Vec2; /** Where its sign hangs. */ y: number }

export function waysOut(world: Pick<World, 'out' | 'twist' | 'time'>): WayOut[] {
  const list: WayOut[] = [{ id: 'boat', sign: 'boat', at: PIER, y: 4.5 }];
  const { out } = world;
  if (out && !out.left) {
    const b = basketAt(out, world.time);
    // On its rope it hangs over the radio: that is where to go.
    list.push(out.comes ? { id: 'air', sign: 'balloon', at: b, y: b.y + 3 } : { id: 'air', sign: 'radio', at: out.radio, y: out.radio.y + 5 });
  }
  const row = twistOf(world as World, 'rowboat');
  if (row?.at && !row.left) {
    const at = spotOf(row, world.time)!;
    list.push({ id: 'row', sign: 'rowboat', at, y: Math.max(0, landHeight(at.x, at.z)) + 3 });
  }
  return list;
}

/** Closer than this one sees the thing itself. */
export const PLAIN = 14;
