/**
 * The evenings with friends: this browser keeps the last picture of each, and hangs them by the camp fire when somebody who was there is in
 * the room again on another day (render/photos.ts). Nothing is sent and no rule knows of it.
 */
export interface Evening {
  /** When its last match ended. */
  at: number;
  /** Who else was there: people, not computer players. */
  friends: string[];
  /** Called off: a picture with everybody alive, for an evening that has no other. */
  off?: boolean;
  /** A small JPEG, as a data address. */
  picture: string;
}

const STORE = 'evenings';
/** Longer than this without a match: another evening. */
export const GAP = 6 * 3600e3;
const KEEP = 5;
/** More would be too small to see who is in them. */
export const HANG = 3;
/** One picture is about 40 000 letters. Something far larger is not ours. */
const LARGE = 200_000;
/** What everybody is called who has not written a name. */
const NOBODY = 'tourist';
const plain = (names: string[]) => [...new Set(names.map((n) => n.trim().toLowerCase().slice(0, 40)).filter((n) => n && n !== NOBODY))];
const shared = (a: string[], b: string[]) => a.some((n) => b.includes(n));

/** kept.ts stands in for the browser's own and never throws: it says whether something was really saved. */
type Shelf = Pick<Storage, 'getItem' | 'setItem'> & { save?(key: string, value: string): boolean };

export class Album {
  constructor(private store: () => Shelf, private now = Date.now) {}

  private save(list: Evening[]): boolean {
    try {
      const store = this.store(), what = JSON.stringify(list);
      return store.save ? store.save(STORE, what) : (store.setItem(STORE, what), true);
    } catch { return false; }
  }

  private get list(): Evening[] {
    try {
      const list: unknown = JSON.parse(this.store().getItem(STORE) ?? '[]');
      if (!Array.isArray(list)) return [];
      return list.filter((e): e is Evening => Number.isFinite(e?.at) && Array.isArray(e.friends) && e.friends.every((n: unknown) => typeof n === 'string')
        && typeof e.picture === 'string' && e.picture.startsWith('data:image/jpeg') && e.picture.length < LARGE).slice(-KEEP);
    } catch { return []; }
  }

  /** A match with these friends is over, and this is how it ended. Of one evening stays the picture with most of them in it, and of those the last. */
  add(names: string[], picture: string, off = false): void {
    const friends = plain(names);
    if (!friends.length || !picture.startsWith('data:image/jpeg') || picture.length >= LARGE) return;
    const { list } = this;
    const at = this.now();
    const tonight = list.findIndex((e) => Math.abs(at - e.at) < GAP && shared(e.friends, friends));
    const old = list[tonight];
    if (old) list.splice(tonight, 1);
    const better = old && (!!old.off === off ? old.friends.length > friends.length : off);
    list.push(better ? { ...old, at } : { at, friends, picture, ...(off && { off }) });
    // Too little room: rather fewer evenings than none.
    for (let from = -KEEP; from < 0; from++) if (this.save(list.slice(from))) return;
    // No room for a single one: this page at least still has them all.
    this.save(list.slice(-KEEP));
  }

  /** Pictures of evenings before this one that somebody here was part of, the newest first. */
  with(names: string[]): string[] {
    const here = plain(names);
    return this.list.filter((e) => Math.abs(this.now() - e.at) >= GAP && shared(e.friends, here)).sort((a, b) => b.at - a.at).slice(0, HANG).map((e) => e.picture);
  }
}

export const album = new Album(() => localStorage);
