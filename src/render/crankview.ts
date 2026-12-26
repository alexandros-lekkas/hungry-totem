/** Where the camera stands while somebody turns the crank in the post office: across the room, so that they see the picture and themselves. */
import { DIVIDE, PICTURE, fromHouse, toHouse, type Lock } from '../sim/vaulthouse';
import { projectorAt } from '../sim/vaults';
import type { Regard } from './camera';

export function crankView(l: Lock, p: { x: number; z: number; hold?: number }): Regard {
  // On the side of the picture where nobody stands, or their back would be before it. Whoever turns it is drawn up to half a metre nearer (toil.ts).
  const off = toHouse(l.lamp, p).z - PICTURE.z;
  const aside = Math.max(p.hold! > 0 ? 0.36 : 0.2, 0.95 - Math.abs(off)) * (off < 0 ? 1 : -1);
  // A little to their side, so an upright phone has room for both.
  return { ...fromHouse(l.lamp, PICTURE.x, PICTURE.z - 0.15 * Math.sign(aside)), y: l.y + PICTURE.y, turn: l.lamp.turn + Math.PI / 2, from: { ...fromHouse(l.lamp, DIVIDE.x - 0.4, PICTURE.z + aside), y: l.y + 2.05 }, hand: projectorAt(l) };
}
