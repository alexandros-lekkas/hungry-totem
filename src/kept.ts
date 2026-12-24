/**
 * What the game remembers: a name, a setting, a place in a room. Browsers may refuse, with cookies blocked, in a private
 * window or with a full disk, and then even looking throws. From here on it never does: what cannot be saved lasts
 * until the page closes. Import this before everything else.
 */
export class Kept {
  private own = new Map<string, string>();
  constructor(private store: () => Storage) {}
  getItem(key: string): string | null {
    const own = this.own.get(key);
    if (own !== undefined) return own;
    try {
      return this.store().getItem(key);
    } catch {
      return null;
    }
  }
  setItem(key: string, value: string): void {
    this.save(key, value);
  }
  /** False when only this page remembers it. */
  save(key: string, value: string): boolean {
    this.own.set(key, String(value));
    try {
      this.store().setItem(key, value);
      return this.own.delete(key);
    } catch {
      return false;
    }
  }
  /** Of everything that is really saved. */
  names(): string[] {
    try {
      return Object.keys(this.store());
    } catch {
      return [];
    }
  }
  removeItem(key: string): void {
    this.own.delete(key);
    try {
      this.store().removeItem(key);
    } catch { /* It was never saved. */ }
  }
}

if (typeof window !== 'undefined') {
  for (const name of ['localStorage', 'sessionStorage'] as const) {
    let real: Storage | undefined;
    try {
      real = window[name];
    } catch { /* Blocked. */ }
    const kept = new Kept(() => {
      if (!real) throw new Error('blocked');
      return real;
    });
    try {
      Object.defineProperty(window, name, { configurable: true, value: kept });
    } catch { /* A browser that will not have it keeps its own. */ }
  }
}
