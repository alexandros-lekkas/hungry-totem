/**
 * What goes into the log: public/playlog.js takes these lines and sends them. Nothing waits for it, and when it is blocked nothing here
 * changes for anybody. Never a name, a room code or anything typed. What may be in a line is listed in deploy/clean.js.
 */
export interface Noted extends Array<[kind: string, more: Record<string, unknown>, at: number]> {
  /** Called when the page is being left, just before the last lines go out. */
  leaving?: () => void;
}
/** Nobody takes them: then so many are enough. */
const MOST = 500;
export const noted: Noted = typeof window === 'undefined' ? [] : ((window as unknown as { noted?: Noted }).noted ??= []);
export function note(kind: string, more: Record<string, unknown> = {}): void {
  if (noted.length < MOST) noted.push([kind, more, performance.now()]);
}
/** Keys that did nothing, since the match began. */
export const forNothing = { E: 0, F: 0, G: 0 };
/** The same by what they were pressed at and what was missing, in the words of src/sim/offer.ts: "E fuel can, lock". */
export const inVain = new Map<string, number>();
export const vain = (what: string) => void inVain.set(what, (inVain.get(what) ?? 0) + 1);
