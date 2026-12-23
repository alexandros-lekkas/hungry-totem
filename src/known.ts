/** What this player can do already. A key is shown at the thing itself until it has been used twice, then never again. */
const STORE = 'signs';
const TWICE = 2;
let times: Record<string, number> = {};
try {
  times = JSON.parse(localStorage.getItem(STORE) ?? '{}') as Record<string, number>;
} catch { /* Then they show again. */ }

export const knows = (what: string): boolean => (times[what] ?? 0) >= TWICE;

export function did(what: string): void {
  if (knows(what)) return;
  times[what] = (times[what] ?? 0) + 1;
  try {
    localStorage.setItem(STORE, JSON.stringify(times));
  } catch { /* A full or closed store only means it shows again. */ }
}
