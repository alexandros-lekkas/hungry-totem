/**
 * The pair of walkie-talkies. Hold R and your voice comes out of the other one, wherever that is: in a friend's pocket, or
 * still lying where nobody took it. It crackles at both ends, and he hears that too.
 * voice.ts asks `outlet` who hears whom. It looks at who carries what, and never at who anybody is.
 */
import type { Item, Player, World } from './game';
import { ON_GROUND, TICK } from './game';
import type { Vec2 } from './island';
import { uses, type Use } from './gadgets';

type Holder = Pick<Player, 'x' | 'y' | 'z' | 'status'> & Partial<Pick<Player, 'gadget' | 'using'>>;
export interface Set { players: readonly Holder[]; items?: readonly Pick<Item, 'id' | 'kind' | 'holder' | 'lost' | 'x' | 'y' | 'z'>[] }
/** The other one of the pair: who has it, or where it lies. */
export interface End extends Vec2 { y: number; who?: number }

const breathes = (p: Holder) => p.status === 'up' || p.status === 'down';
const has = (w: Set, p: Holder | undefined): boolean => !!p && breathes(p) && w.items?.[p.gadget ?? -1]?.kind === 'walkie';

/** Where the other end of this one is. */
export function farEnd(w: Set, me: number): End | undefined {
  const p = w.players[me];
  if (!has(w, p)) return undefined;
  const who = w.players.findIndex((q, i) => i !== me && has(w, q));
  if (who >= 0) {
    const { x, y, z } = w.players[who];
    return { x, y, z, who };
  }
  const lies = w.items!.find((i) => i.kind === 'walkie' && i.id !== p.gadget && i.holder === ON_GROUND && i.lost <= 0);
  return lies && { x: lies.x, y: lies.y, z: lies.z };
}
/** Where this voice comes out as well, while its owner holds the key down. */
export const outlet = (w: Set | undefined, speaker: number): End | undefined => (w?.players[speaker] && uses(w.players[speaker], 'walkie') ? farEnd(w, speaker) : undefined);

/** It crackles this often while the line is open. */
const CRACKLE = 1.3;

export const WALKIE: Use = {
  name: 'walkie-talkie', deed: 'Hold',
  /** In a bush, on the ground and in the arms of a friend one can still call. */
  held(game, p, _item, _input, down) {
    const w = game.world as World;
    const far = down && w.phase === 'play' && (p.status === 'up' || p.status === 'down') ? farEnd(w, p.id) : undefined;
    const was = p.using > 0;
    game.gadgets.turn(p, !!far);
    if (far && (!was || Math.floor(w.time / CRACKLE) !== Math.floor((w.time - TICK) / CRACKLE))) {
      game.sound('crackle', p);
      // Lying about it calls much louder than out of a pocket: it is as good as bait.
      game.sound(far.who === undefined ? 'squawk' : 'crackle', far);
    } else if (was && !far) game.sound('crackle', p);
  },
};
