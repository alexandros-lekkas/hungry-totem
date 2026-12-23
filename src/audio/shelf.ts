/**
 * Keeps the finished sounds in this browser, so that the next visit does not have to make them again: that is ten seconds of
 * work on a good machine. Whatever goes wrong here (a private window, no room left), they are simply made anew.
 */
import type { Wave } from './dsp';

export interface Kept { name: string; take: number; rate: number; /** The loudest sample; the rest is 16 bit. */ top: number; data: Int16Array<ArrayBuffer> }

const done = <T>(r: IDBRequest<T>): Promise<T> => new Promise((yes, no) => { r.onsuccess = () => yes(r.result); r.onerror = () => no(r.error); });
const closed = (t: IDBTransaction): Promise<void> => new Promise((yes, no) => { t.oncomplete = () => yes(); t.onerror = t.onabort = () => no(t.error); });
/** A browser that does not answer must not cost anybody the sound. */
const soon = <T>(what: Promise<T>, ms: number): Promise<T | undefined> => Promise.race([what.catch(() => undefined), new Promise<undefined>((yes) => setTimeout(() => yes(undefined), ms))]);

export function pack(name: string, take: number, rate: number, wave: Wave): Kept {
  let top = 1e-9;
  for (const v of wave) top = Math.max(top, Math.abs(v));
  const data = new Int16Array(wave.length);
  for (let i = 0; i < wave.length; i++) data[i] = Math.round((wave[i] / top) * 32767);
  return { name, take, rate, top, data };
}
export function unpack({ top, data }: Kept): Wave {
  const wave = new Float32Array(data.length);
  for (let i = 0; i < data.length; i++) wave[i] = (data[i] / 32767) * top;
  return wave;
}

export class Shelf {
  private constructor(private db: IDBDatabase, private version: string) {}

  /** `version` names the code that made the sounds. Other code, other sounds. */
  static open(version: string): Promise<Shelf | undefined> {
    return soon((async () => {
      const ask = indexedDB.open('totem-sounds', 1);
      ask.onupgradeneeded = () => { ask.result.createObjectStore('sounds'); ask.result.createObjectStore('about'); };
      const db = await done(ask);
      // Another tab may want to throw it all away.
      db.onversionchange = () => db.close();
      return new Shelf(db, version);
    })(), 1500);
  }

  /** How many are there, all of them made by this very code. */
  async full(): Promise<number> {
    const about = await soon(done(this.db.transaction('about').objectStore('about').get('made')), 1500) as { version: string; count: number } | undefined;
    return about?.version === this.version ? about.count : 0;
  }
  /** A new version in another tab may clear the shelf at any moment, so each look asks again whose it is. */
  private look(what: IDBKeyRange, mark: string): Promise<Kept[] | undefined> {
    return soon((async () => {
      const t = this.db.transaction(['sounds', 'about']);
      const [about, list] = await Promise.all([done(t.objectStore('about').get(mark)), done(t.objectStore('sounds').getAll(what))]);
      return about?.version === this.version ? list as Kept[] : undefined;
    })(), 6000);
  }
  read(from: number, to: number): Promise<Kept[] | undefined> {
    return this.look(IDBKeyRange.bound(from, to - 1), 'made');
  }
  /** What only some nights need, by the name of that need. */
  rare(what: string): Promise<Kept[] | undefined> {
    return this.look(IDBKeyRange.bound(`${what} `, `${what} ~`), what);
  }
  keep(what: string, list: Kept[]): Promise<boolean> {
    return this.change((t) => {
      list.forEach((k) => t.objectStore('sounds').put(k, `${what} ${k.name} ${k.take}`));
      t.objectStore('about').put({ version: this.version, count: list.length }, what);
    });
  }

  /** Whether it was done, and in good time. */
  private async change(what: (t: IDBTransaction) => void): Promise<boolean> {
    return !!(await soon((async () => {
      const t = this.db.transaction(['sounds', 'about'], 'readwrite');
      what(t);
      await closed(t);
      return true;
    })(), 4000));
  }
  empty(): Promise<boolean> {
    return this.change((t) => { t.objectStore('about').clear(); t.objectStore('sounds').clear(); });
  }
  write(from: number, list: Kept[]): Promise<boolean> {
    return this.change((t) => list.forEach((k, i) => t.objectStore('sounds').put(k, from + i)));
  }
  /** Last of all: only now do they count. */
  finish(count: number): Promise<boolean> {
    return this.change((t) => t.objectStore('about').put({ version: this.version, count }, 'made'));
  }
}
