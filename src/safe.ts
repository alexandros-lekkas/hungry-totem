/** Words from somewhere else: another browser, the address, a store. Everything that puts them on the page or takes them in uses this. */

/** For words inside markup, also inside an attribute. Where there is no markup, `textContent` needs nothing. */
export const safe = (text: unknown): string => String(text ?? '').replace(/[&<>"'`]/g, (c) => `&#${c.charCodeAt(0)};`);

/** Marks nobody sees make two names look the same, and some turn the text around. An emoji may keep the one that colours it. */
const UNSEEN = /(\p{Extended_Pictographic}\uFE0F)|[\p{C}\p{Default_Ignorable_Code_Point}\u2800<>&]/gu;

/** A name or a short line somebody typed: letters one can see, on one line, no longer than `most`. */
export const plain = (v: unknown, most: number): string => (typeof v === 'string' ? v.slice(0, 200) : '')
  .normalize('NFKC').replace(UNSEEN, '$1').replace(/\p{M}{3,}/gu, '').replace(/\s+/g, ' ').trim().slice(0, most)
  // Cut in the middle of an emoji, half of it is left.
  .replace(/\p{Cs}/gu, '').trim();

/** Which of so many, whatever comes. */
export const nth = (v: unknown, of: number): number => {
  const n = Math.trunc(Number(v)) || 0;
  return Number.isFinite(n) ? ((n % of) + of) % of : 0;
};

/** Older clients add multiples of eight for a badge. Keep only the character. */
export const cleanLook = (value: unknown): number => nth(value, 8);
