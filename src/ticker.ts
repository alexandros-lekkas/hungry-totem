/** A steady clock that keeps running when the tab is hidden, so a host can switch tabs. */
export function startTicker(everyMs: number, onTick: () => void): () => void {
  const code = `setInterval(() => postMessage(0), ${everyMs})`;
  const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
  const worker = new Worker(url);
  worker.onmessage = onTick;
  return () => {
    worker.terminate();
    URL.revokeObjectURL(url);
  };
}
