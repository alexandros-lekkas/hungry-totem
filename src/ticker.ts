/** Milliseconds between two looks while pictures come. */
const IDLE = 40;

/**
 * A steady clock that keeps running when the tab is hidden, so a host can switch tabs. `onTick` says whether it was needed.
 * While pictures come it hardly is, and then it only looks in now and then: each call costs a weak machine time for pictures.
 */
export function startTicker(everyMs: number, onTick: () => boolean): () => void {
  const code = `let t; const pace = (ms) => { clearInterval(t); t = setInterval(() => postMessage(0), ms); }; onmessage = (e) => pace(e.data); pace(${everyMs})`;
  const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
  const worker = new Worker(url);
  let idle = false, needed = 0, since = performance.now();
  const pace = (slow: boolean) => {
    if (slow !== idle) worker.postMessage(slow ? IDLE : everyMs);
    idle = slow;
    needed = 0;
    since = performance.now();
  };
  const hidden = () => { if (document.hidden) pace(false); };
  worker.onmessage = () => {
    if (onTick()) needed++;
    // One late picture is no reason to hurry, a machine that draws too few is.
    if (idle && needed > 2) pace(false);
    else if (performance.now() - since >= 1000) pace(needed <= (idle ? 2 : 100 / everyMs));
  };
  document.addEventListener('visibilitychange', hidden);
  return () => {
    document.removeEventListener('visibilitychange', hidden);
    worker.terminate();
    URL.revokeObjectURL(url);
  };
}
