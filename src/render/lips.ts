/** What the totem's mouth does while it speaks. The sound writes it, the picture reads it, and neither knows the other. */

/** How often a second `open` says how far the mouth is open. */
export const LIPS_RATE = 50;
interface Said { open: Float32Array; since: () => number; over: () => boolean }
let said: Said | undefined;

/** `since` is how many seconds of the line have been heard, below 0 before it begins. */
export function mouthing(open: Float32Array, since: () => number, over: () => boolean): void {
  said = { open, since, over };
}
/** 0 shut to 1 wide open. Nothing when it is not speaking aloud. */
export function lips(): number | undefined {
  if (!said) return undefined;
  const at = said.since() * LIPS_RATE;
  if (said.over() || at >= said.open.length) {
    said = undefined;
    return undefined;
  }
  if (at < 0) return 0;
  const i = Math.floor(at);
  const a = said.open[i], b = said.open[Math.min(i + 1, said.open.length - 1)];
  return a + (b - a) * (at - i);
}
