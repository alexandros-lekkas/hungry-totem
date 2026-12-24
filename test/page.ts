/** A page made up of nothing: enough for what draws over the picture to write on, and to read back. */
import { vi } from 'vitest';

export class Box {
  hidden = false;
  style = { setProperty() {} };
  dataset: Record<string, string> = {};
  className = '';
  textContent = '';
  /** Too small for the map to be drawn. */
  clientWidth = 0;
  onclick?: () => void;
  private html?: string;
  private inside: Box[] = [];
  private on = new Set<string>();
  classList = {
    add: (...names: string[]) => names.forEach((n) => this.on.add(n)),
    remove: (...names: string[]) => names.forEach((n) => this.on.delete(n)),
    contains: (name: string) => this.on.has(name),
    toggle: (name: string, want = !this.on.has(name)) => void (want ? this.on.add(name) : this.on.delete(name)),
  };
  get innerHTML(): string { return this.html ?? ''; }
  set innerHTML(html: string) { this.html = html; }
  child(n: number): Box { return (this.inside[n] ??= new Box()); }
  get children(): Box[] { return [0, 1, 2, 3].map((n) => this.child(n)); }
  /** What was emptied has nothing in it. */
  get firstElementChild(): Box | null { return this.html === '' ? null : this.child(0); }
  get lastElementChild(): Box { return this.child(3); }
  get previousElementSibling(): Box { return this.child(4); }
  querySelectorAll(): Box[] { return []; }
  append(): void {}
  addEventListener(): void {}
  getContext(): unknown {
    const any: unknown = new Proxy(() => any, { get: (_, key) => (key === Symbol.toPrimitive ? () => 0 : any), set: () => true });
    return any;
  }
}

/** Gives back the box with this id. Call it before the first import of what draws. */
export function madeUpPage(): (id: string) => Box {
  const all = new Map<string, Box>();
  const get = (id: string) => all.get(id) ?? all.set(id, new Box()).get(id)!;
  const kept = new Map<string, string>();
  vi.stubGlobal('document', { getElementById: get, createElement: () => new Box(), querySelector: () => null, body: new Box(), addEventListener() {} });
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {} }));
  vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) });
  vi.stubGlobal('Image', class {});
  vi.stubGlobal('ImageData', class {});
  vi.stubGlobal('addEventListener', () => {});
  vi.stubGlobal('devicePixelRatio', 1);
  vi.stubGlobal('innerWidth', 1280);
  vi.stubGlobal('innerHeight', 720);
  return get;
}
