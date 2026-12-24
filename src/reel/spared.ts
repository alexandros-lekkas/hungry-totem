/** What fails after a match is left out, and nothing else with it. The log (public/playlog.js) still hears of it. */
export function failed(what: string, error: unknown): void {
  console.error(`left out: ${what}`, error instanceof Error ? (error.stack ?? error.message) : error);
}
export function spared<T>(what: string, make: () => T): T | undefined {
  try { return make(); } catch (error) { failed(what, error); return undefined; }
}
