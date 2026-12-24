/** A match is bigger than one message may be (link.ts), so it goes in numbered parts: whole, or not at all. */
export interface Part {
  /** Which text it belongs to. */
  set: number;
  part: number;
  of: number;
  data: string;
}

/** So long that a part still goes through at once, in one frame. */
const LONG = 12000;
/** Several times the biggest match there is: with eight people it is about 45,000 characters. */
const MOST = 16;

let sets = 0;
/** Nothing when the text is too long to send. */
export function cut(text: string): Part[] | undefined {
  const of = Math.max(1, Math.ceil(text.length / LONG));
  if (of > MOST) return undefined;
  const set = ++sets;
  return Array.from({ length: of }, (_, part) => ({ set, part, of, data: text.slice(part * LONG, (part + 1) * LONG) }));
}

/** Holds the parts of one text, the newest, so nobody can be made to hold more than MOST parts. */
export class Parts {
  private set?: number;
  private list: (string | undefined)[] = [];

  /** The whole text, once the last part of it is here. */
  add({ set, part, of, data }: Partial<Part>): string | undefined {
    if (!Number.isSafeInteger(set) || !Number.isInteger(of) || of! < 1 || of! > MOST || !Number.isInteger(part) || part! < 0 || part! >= of!) return undefined;
    if (typeof data !== 'string' || data.length > LONG) return undefined;
    if (set !== this.set || of !== this.list.length) {
      this.set = set;
      this.list = Array(of!).fill(undefined);
    }
    this.list[part!] = data;
    if (this.list.includes(undefined)) return undefined;
    const text = this.list.join('');
    this.clear();
    return text;
  }

  clear(): void {
    this.set = undefined;
    this.list = [];
  }
}
