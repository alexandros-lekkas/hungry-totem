/** Fetches the files of people, hands and things. A worker unpacks them. */
import { lost } from '../net/newpage';
import { opened, type Packed, type Unpacked } from './shapes.worker';

let worker: Worker | undefined;
/** The worker did not load: the page does it. */
let alone = typeof Worker === 'undefined';
let count = 0;
const waiting = new Map<number, (made: Unpacked[Packed] | undefined) => void>();

async function open<K extends Packed>(kind: K, file: ArrayBuffer, key?: string): Promise<Unpacked[K]> {
  if (alone) return opened(kind, file, key);
  if (!worker) {
    worker = new Worker(new URL('./shapes.worker.ts', import.meta.url), { type: 'module', name: 'shapes' });
    worker.onmessage = ({ data: { id, made } }: MessageEvent<{ id: number; made?: Unpacked[Packed] }>) => {
      waiting.get(id)?.(made);
      waiting.delete(id);
    };
    worker.onerror = () => {
      alone = true;
      // They are fetched again, which costs nothing: the browser has them.
      for (const [id, done] of waiting) { waiting.delete(id); done(undefined); }
    };
  }
  const id = ++count;
  const made = await new Promise<Unpacked[Packed] | undefined>((done) => {
    waiting.set(id, done);
    worker!.postMessage({ id, kind, file, key }, [file]);
  });
  if (!made) throw new Error('not unpacked');
  return made as Unpacked[K];
}

/** Files the page asked for before this script was there (earlyFiles in vite.config.ts). */
const early = (globalThis as { early?: Record<string, Promise<Response | undefined> | undefined> }).early ?? {};
function soon(url: string): Promise<Response | undefined> | undefined {
  const file = early[url];
  delete early[url];
  return file;
}

/** `later`: nobody waits for it yet, so whatever else is on its way goes first. */
export async function shapes<K extends Packed>(kind: K, url: string, later = false, key?: string): Promise<Unpacked[K]> {
  for (let wait = 500; ; wait = Math.min(8000, wait * 2)) {
    try {
      const file = (await soon(url)) ?? await fetch(url, { priority: later ? 'low' : 'high' });
      if (!file.ok) {
        void lost();
        throw new Error(`${file.status}`);
      }
      return await open(kind, await file.arrayBuffer(), key);
    } catch {
      // A bad connection: try again rather than leaving somebody invisible.
      await new Promise((done) => setTimeout(done, wait));
    }
  }
}
