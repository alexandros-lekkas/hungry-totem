/**
 * The pictures on the signs in the world: one solid family, all on one sheet, public/art/acts-3.webp. tools/signthings.mjs makes
 * it in this order. The large picture is always the thing, the small one beside it what you do with it.
 */
export const ACTS = [
  'take', 'fist', 'jump', 'next', 'run', 'throw', 'toss',
  'close', 'search', 'door', 'hide', 'lantern', 'lock', 'wait',
  'people', 'push', 'turn', 'wind', 'pull', 'spark', 'cake',
  'rowboat', 'boat', 'engine', 'ghost', 'steal', 'swipe', 'noise',
  'tell', 'plus', 'musket', 'powder', 'fuel', 'battery', 'propeller',
  'coconut', 'bandage', 'totem', 'snare', 'hook', 'heart', 'fish',
  'eye', 'gift', 'drop', 'tick',
  'smash', 'held', 'alone', 'leave', 'hands', 'sea', 'plants', 'unseen',
] as const;
export const WIDE = 8;
/** The signs of the host's board, on a sheet of their own that only the room loads: public/art/house-2.webp. The three islands share one foot line and one scale. */
export const HOUSE = ['dice', 'feather', 'bang', 'bot', 'moon', 'boar', 'crate', 'drums', 'slide', 'small', 'normal', 'large', 'mill', 'bell', 'head'] as const;
export type HouseSign = (typeof HOUSE)[number];
export const ACROSS = 4;
/** The same thing under the name the game has for it. */
const ALSO: Record<string, (typeof ACTS)[number]> = { 'fuel can': 'fuel', ear: 'noise', hurl: 'toss', ball: 'musket', mask: 'steal', whisper: 'tell', bush: 'hide', down: 'drop' };
const known = ALSO as Record<string, string | undefined>;

/** Where it is on the sheet, or -1. */
export const actAt = (name: string): number => (ACTS as readonly string[]).indexOf(Object.hasOwn(ALSO, name) ? known[name]! : name);

/** A picture from the sheet as markup, or nothing when it has none (faces). */
export function act(name: string): string | undefined {
  const n = actAt(name);
  const high = Math.ceil(ACTS.length / WIDE);
  return n < 0 ? undefined : `<i class="sheeted" style="background-position:${((n % WIDE) / (WIDE - 1)) * 100}% ${(Math.floor(n / WIDE) / (high - 1)) * 100}%"></i>`;
}

/** A picture for the host's board. */
export function houseSign(name: HouseSign): string {
  const n = HOUSE.indexOf(name);
  return `<i class="sheeted house" style="background-position:${((n % ACROSS) / (ACROSS - 1)) * 100}% ${(Math.floor(n / ACROSS) / (Math.ceil(HOUSE.length / ACROSS) - 1)) * 100}%"></i>`;
}

/** The two pictures of a sign: the thing, and the deed beside it. */
export function pictured({ does, uses, dark, on }: { does: string; uses?: string; dark?: boolean; on?: { kind: string } }): [big: string, small: string] {
  // A friend in the snare, not the snare itself.
  if (does === 'take' && uses === 'snare' && on?.kind === 'person') return ['heart', 'snare'];
  if (does === 'fist' && uses === 'noise') return ['smash', 'noise'];
  if (does === 'boat' && uses === 'next') return ['boat', 'leave'];
  if (does === 'jump') return ['held', 'jump'];
  if (does === 'people' && uses === 'close') return ['alone', 'close'];
  if (uses && (does === 'take' || does === 'throw')) return [uses, does];
  if (does === 'throw') return ['toss', ''];
  if (does === 'boat' && uses === 'run') return ['engine', ''];
  if (dark && does.startsWith('face-')) return [does, 'tell'];
  return [does, uses ?? ''];
}
