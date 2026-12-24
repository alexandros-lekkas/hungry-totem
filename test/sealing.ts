/**
 * Sealing and opening a match takes real time, whatever the pretend clock says, and how much depends on the machine.
 * `vi.mock` with `watched` keeps an eye on it, and `sealed()` waits until all of it is done, however long that takes.
 */
type Heir = typeof import('../src/net/heir');
const busy = new Set<Promise<unknown>>();
const real = setTimeout;

function watch<A extends unknown[], R>(work: (...a: A) => Promise<R>) {
  return (...a: A): Promise<R> => {
    const job = work(...a);
    busy.add(job);
    const done = () => void busy.delete(job);
    job.then(done, done);
    return job;
  };
}

export async function watched(original: () => Promise<unknown>): Promise<Heir> {
  const all = await original() as Heir;
  return { ...all, seal: watch(all.seal), unseal: watch(all.unseal), squeeze: watch(all.squeeze), unsqueeze: watch(all.unsqueeze) };
}

export async function sealed(): Promise<void> {
  do {
    await Promise.allSettled(busy);
    // Whoever waited for it goes on first, and may begin the next.
    await new Promise<void>((done) => void real(done));
  } while (busy.size);
}
