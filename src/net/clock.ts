/**
 * The right time. Relays refuse a message stamped a minute late, and hand nobody what is older than a minute by their own
 * clock, so without this a friend whose clock is off finds no one. The page's own server knows the time and says it with
 * every answer. The library asks for it through `rightTime` (vite.config.ts).
 */
/** As large a mistake as relays forgive, with room to spare. */
const MUCH = 20_000;
/** What to add to this device's clock. */
let off = 0;
let jumped = () => {};
/** Moves only when the clock is set, or the device has slept. */
const drift = () => Date.now() - performance.now();
let was = drift();

(globalThis as { rightTime?: () => number }).rightTime = () => {
  if (Math.abs(drift() - was) > MUCH) {
    was = drift();
    jumped();
  }
  return Date.now() + off;
};

/** Asks for the time. `wrong` is called when this device was told to be far off, so what was said before was in vain. */
export async function setClock(wrong: () => void): Promise<void> {
  jumped = () => void setClock(wrong);
  was = drift();
  for (let wait = 1000; wait < 10_000; wait *= 2) {
    try {
      const asked = performance.now();
      const answer = await fetch('/playlog.js', { method: 'HEAD', cache: 'no-store' });
      const took = performance.now() - asked;
      const told = Date.parse(answer.headers.get('date') ?? '');
      if (Number.isNaN(told)) return;
      // Slower than this says too little. The header has whole seconds.
      if (took < 8000) {
        const right = told + 500 + took / 2 - Date.now();
        const next = Math.abs(right) < 5000 ? 0 : right;
        const far = Math.abs(next - off) > MUCH;
        off = next;
        if (far) wrong();
        return;
      }
    } catch {
      // No way to the server just now.
    }
    await new Promise((done) => setTimeout(done, wait));
  }
}
