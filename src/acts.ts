/**
 * The pictures on the signs in the world: one solid family, all on one sheet, public/art/acts.webp. tools/signthings.mjs makes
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
] as const;
export const WIDE = 8;
/** The same thing under the name the game has for it. */
const ALSO: Record<string, (typeof ACTS)[number]> = { 'fuel can': 'fuel', ear: 'noise', hurl: 'toss', ball: 'musket', mask: 'steal', whisper: 'tell' };
const known = ALSO as Record<string, string | undefined>;

/** Where it is on the sheet, or -1. */
export const actAt = (name: string): number => (ACTS as readonly string[]).indexOf(Object.hasOwn(ALSO, name) ? known[name]! : name);

/** A picture from the sheet as markup, or nothing when it has none (faces). */
export function act(name: string): string | undefined {
  const n = actAt(name);
  const high = Math.ceil(ACTS.length / WIDE);
  return n < 0 ? undefined : `<i class="act" style="background-position:${((n % WIDE) / (WIDE - 1)) * 100}% ${(Math.floor(n / WIDE) / (high - 1)) * 100}%"></i>`;
}

/** The two pictures of a sign: the thing, and the deed beside it. */
export function pictured({ does, uses, dark }: { does: string; uses?: string; dark?: boolean }): [big: string, small: string] {
  if (uses && (does === 'take' || does === 'throw')) return [uses, does];
  if (does === 'throw') return ['toss', ''];
  if (does === 'boat' && uses === 'run') return ['engine', ''];
  if (dark && does.startsWith('face-')) return [does, 'tell'];
  return [does, uses ?? ''];
}
