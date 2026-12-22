/** Everybody in a room gets a turn as the killer. The host keeps this, and tells nobody. */
export class Turns {
  /** Who has had a turn since everybody last had one. */
  private had: string[] = [];
  private last = '';

  constructor(saved?: string | null) {
    try {
      const list: unknown = JSON.parse(saved ?? '[]');
      if (Array.isArray(list)) this.had = list.filter((k) => typeof k === 'string');
      this.last = this.had.at(-1) ?? '';
    } catch {
      // Nothing worth keeping.
    }
  }

  /** Of the people here, those who have to wait. Never all of them. */
  waiting(here: string[]): string[] {
    if (here.every((k) => this.had.includes(k))) this.had = [];
    return here.filter((k) => this.had.includes(k) || (k === this.last && here.length > 1));
  }

  took(key: string): void {
    this.had = [...this.had.filter((k) => k !== key), key];
    this.last = key;
  }

  get saved(): string {
    return JSON.stringify(this.had);
  }
}
