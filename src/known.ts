/** What this player can do already. A key is shown at the thing itself until it has been used twice, then never again. */
const STORE = 'signs';
const TWICE = 2;
let times: Record<string, number> = {};
try {
  const kept: unknown = JSON.parse(localStorage.getItem(STORE) ?? '{}');
  // Whatever was saved, by us or not.
  if (kept && typeof kept === 'object') times = Object.fromEntries(Object.entries(kept).filter(([, n]) => Number.isFinite(n)));
} catch { /* Then they show again. */ }

export const knows = (what: string): boolean => Object.hasOwn(times, what) && times[what] >= TWICE;

/** `enough`: once will do. */
export function did(what: string, enough = false): void {
  if (knows(what)) return;
  times[what] = enough ? TWICE : (times[what] ?? 0) + 1;
  try {
    localStorage.setItem(STORE, JSON.stringify(times));
  } catch { /* A full or closed store only means it shows again. */ }
}
