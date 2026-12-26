/** The card before a match: only Enter, Space or the button say Ready, not the second tap of the menu, and nobody's card says what others are. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Fake = { id: string; innerHTML: string; dataset: Record<string, string>; classList: Set<string> & { remove(s: string): void; contains(s: string): boolean }; append(e: Fake): void; remove(): void; querySelector(s: string): Fake; querySelectorAll(): Fake[]; onclick?: () => void };
const parts = new Map<string, Fake>();
const element = (id = ''): Fake => {
  const names = new Set<string>();
  return {
    id, innerHTML: '', dataset: {}, classList: Object.assign(names, { contains: (s: string) => names.has(s), remove: (s: string) => void names.delete(s) }),
    append: () => {}, remove: () => {}, querySelectorAll: () => [],
    querySelector: (s) => { const key = s.slice(1); if (!parts.has(key)) parts.set(key, element(key)); return parts.get(key)!; },
  };
};
let keys: ((e: unknown) => void)[] = [];
let made: Fake;
let nights = 2;
const doc = Object.assign(element(), { addEventListener() {}, body: element(), createElement: () => (made = element()) });
vi.stubGlobal('document', doc);
vi.stubGlobal('addEventListener', (type: string, f: (e: unknown) => void) => { if (type === 'keydown') keys.push(f); });
vi.mock('../src/hud-ways', () => ({ ways: () => [1, 2].slice(0, nights).map((way) => ({ way, name: `Way ${way}`, words: 'Go.', sign: `sign ${way}`, needs: 'parts' })) }));

const { Pages } = await import('../src/start/pages');
const { FILMED, SHOWS, STILLS, filmOf } = await import('../src/start/shows');
const world = (role: string, killerLook = 'clown') => ({ map: 7, killerLook, players: [{ role }] }) as never;
const card = () => doc.querySelector('#card');
const key = (code: string, repeat = false) => {
  const e = { type: 'keydown', code, repeat, eaten: false, preventDefault() {}, stopImmediatePropagation() { this.eaten = true; } };
  keys.forEach((f) => f(e));
  return e.eaten;
};

describe('the card before a match', () => {
  let pages: InstanceType<typeof Pages>;
  let ready: number, now: number;
  beforeEach(() => { keys = []; parts.clear(); ready = 0; now = 5000; vi.spyOn(performance, 'now').mockImplementation(() => now); pages = new Pages(); });
  const open = (role = 'survivor', look?: string) => pages.open(world(role, look), 0, () => void ready++);

  it('offers immediate play alone, a ready vote with friends, and Enter only with a keyboard', () => {
    const start = (bot: boolean) => {
      const match = { map: 7, players: [{ role: 'survivor' }, { bot }] };
      pages.open(match as never, 0, () => void ready++);
      return made.innerHTML;
    };
    expect(start(true)).toContain('Play now');
    expect(made.innerHTML).toContain('<kbd class="key small">Enter</kbd>');
    pages.close();
    doc.body.classList.add('fingers');
    expect(start(false)).toContain('Ready');
    expect(made.innerHTML).not.toContain('<kbd class="key small">Enter</kbd>');
    doc.body.classList.remove('fingers');
    now += 700;
    parts.get('next')!.onclick!();
    expect(ready).toBe(1);
  });

  it('waits for Enter, once, and eats the key', () => {
    open();
    // The second of two taps on Play.
    now += 300;
    expect([key('Enter'), ready]).toEqual([true, 0]);
    now += 400;
    for (const other of ['KeyW', 'KeyE', 'Escape', 'Tab']) expect(key(other), other).toBe(false);
    key('Enter', true);
    expect(ready).toBe(0);
    key('Space');
    key('Enter');
    parts.get('next')!.onclick!();
    expect(ready).toBe(1);
  });

  it('is asked again when the island stands and stays, and leaves nothing behind', () => {
    open();
    now += 1000;
    open();
    parts.get('next')!.onclick!();
    expect([ready, card().classList.contains('paged')]).toEqual([1, true]);
    pages.close();
    pages.close();
    expect([pages.up, card().classList.contains('paged'), key('Enter')]).toEqual([false, false, false]);
  });

  it('names no killer to anybody else, and shows a film with a word for each deed', () => {
    const list = (role: string, look?: string) => { open(role, look); const html = made.innerHTML; pages.close(); return html; };
    for (const role of ['survivor', 'traitor']) {
      expect(list(role)).not.toMatch(/clown|fisherman|hermit|junkman|takers/i);
      expect(list(role, 'hermit')).toBe(list(role, 'fisherman'));
    }
    expect(list('survivor')).toContain('sign 2');
    for (const [who, shows] of Object.entries(SHOWS)) {
      expect(shows.length, who).toBeLessThanOrEqual(3);
      const html = ['survivor', 'traitor'].includes(who) ? list(who) : list('killer', who);
      for (const { clip, word } of shows) {
        for (const part of [`/clips/${clip}.webp`, word]) expect(html).toContain(part);
        expect(html.includes(`data-clip="${clip}"`), clip).toBe(FILMED.includes(clip));
        // Safari plays no film from our server's address.
        expect(html).not.toMatch(/<video[^>]*src=|\.mp4/);
      }
    }
  });

  it('fetches a film once and plays it from memory, and one that failed leaves its still and is asked for again', async () => {
    let good = false;
    const asked = vi.fn(async () => ({ ok: good, blob: async () => new Blob(['film']) }));
    vi.stubGlobal('fetch', asked);
    const film = { dataset: { clip: 'survivor-hide' }, src: '', play: vi.fn(async () => {}), classList: { add() {} } };
    const make = doc.createElement;
    doc.createElement = () => Object.assign(make(), { querySelectorAll: (s: string) => (s === 'video' ? [film] : []) }) as never;
    const settle = () => new Promise((done) => setTimeout(done, 5));
    open();
    await settle();
    expect([film.src, film.play.mock.calls.length]).toEqual(['', 0]);
    pages.close();
    good = true;
    open();
    await settle();
    expect(film.src).toMatch(/^blob:/);
    expect(film.play).toHaveBeenCalledTimes(1);
    expect(await filmOf('survivor-hide')).toBe(film.src);
    expect(asked).toHaveBeenCalledTimes(2);
    // The card gives the memory back.
    const back = vi.spyOn(URL, 'revokeObjectURL');
    pages.close();
    await settle();
    expect(back.mock.calls).toEqual([[film.src]]);
    // Gone before the film came.
    film.src = '';
    open();
    pages.close();
    await settle();
    expect(film.src).toBe('');
    doc.createElement = make;
    vi.stubGlobal('fetch', undefined);
  });

  it('says of the balloon that the radio calls it, to survivor and traitor alike, and nothing on a night without one', () => {
    const html = (role: string, n: number) => { nights = n; open(role); const { innerHTML } = made; pages.close(); nights = 2; return innerHTML; };
    const signs = (role: string) => /<u class="ways">.*?<\/u>/.exec(html(role, 2))?.[0];
    expect(signs('survivor')).toMatch(/<span><em>sign 1<\/em><\/span><span><em>.+<\/em><svg.+<em>sign 2/);
    expect(signs('traitor')).toBe(signs('survivor'));
    expect(html('survivor', 2)).toContain('<small>Go.</small>');
    expect(html('traitor', 2)).toContain('<small>Two ways out</small>');
    expect(html('killer', 2)).toBe(html('killer', 1));
    for (const role of ['survivor', 'traitor', 'killer']) expect(html(role, 1)).not.toMatch(/<small>|class="ways"/);
  });

  it('fetches ahead only what is there', async () => {
    const node = 'node:fs';
    const { existsSync } = await import(/* @vite-ignore */ node);
    for (const [innerWidth, innerHeight] of [[390, 844], [1280, 720]]) {
      const asked: string[] = [];
      vi.stubGlobal('matchMedia', () => ({ matches: false }));
      vi.stubGlobal('innerWidth', innerWidth);
      vi.stubGlobal('innerHeight', innerHeight);
      vi.stubGlobal('Image', class { set src(name: string) { asked.push(name); } decode = async () => {}; });
      vi.stubGlobal('fetch', async (name: string) => { asked.push(name); return { ok: false }; });
      const { Loading } = await import('../src/loading');
      for (const friend of ['survivor', 'traitor']) Loading.prototype.ahead.call(Object.assign(Object.create(Loading.prototype), { kept: [], friend }), 2);
      await new Promise((done) => setTimeout(done, 5));
      expect(asked).toEqual(expect.arrayContaining([...STILLS, '/art/go-2.webp', '/clips/survivor-hide.mp4', '/art/mist.webp']));
      for (const name of asked) expect(existsSync(`public${name}`), name).toBe(true);
    }
  });

  it('has every film and still, small ones', async () => {
    const node = 'node:fs';
    const { readdirSync, statSync } = await import(/* @vite-ignore */ node);
    for (const still of STILLS) expect(statSync(`public${still}`).size, still).toBeLessThan(40e3);
    expect(readdirSync('public/clips').filter((f: string) => f.endsWith('.mp4')).sort()).toEqual(FILMED.map((f) => `${f}.mp4`).sort());
    for (const film of FILMED) expect(statSync(`public/clips/${film}.mp4`).size, film).toBeLessThan(155e3);
  });
});
