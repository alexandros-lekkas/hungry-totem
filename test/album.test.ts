import { describe, expect, it } from 'vitest';
import { Album, GAP, HANG } from '../src/album';
import { Kept } from '../src/kept';

const HOUR = 3600e3;
const pic = (n: string | number) => `data:image/jpeg;base64,${n}`;
function book(room = Infinity) {
  const m = new Map<string, string>();
  const clock = { t: 1e12 };
  const store = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { if (v.length > room) throw new Error('full'); m.set(k, v); } };
  return { m, clock, album: new Album(() => store, () => clock.t) };
}

describe('the evenings with friends', () => {
  it('hang on another day, not on the same evening', () => {
    const { album, clock } = book();
    album.add(['Todd'], pic(1));
    expect(album.with(['Todd'])).toEqual([]);
    clock.t += GAP - 1;
    expect(album.with(['Todd'])).toEqual([]);
    clock.t += 1;
    expect(album.with(['Todd'])).toEqual([pic(1)]);
  });
  it('are one picture each: the last with most friends in it', () => {
    const { album, clock } = book();
    album.add(['Todd'], pic(1));
    clock.t += HOUR;
    album.add(['Todd', 'Bob'], pic(2));
    clock.t += HOUR;
    album.add(['Bob', 'Todd'], pic(3));
    clock.t += HOUR;
    album.add(['Bob'], pic(4));
    clock.t += 7 * HOUR;
    expect(album.with(['Todd'])).toEqual([pic(3)]);
  });
  it('that were only called off have a picture too, until there is a real ending', () => {
    const { album, clock } = book();
    album.add(['Todd', 'Bob'], pic(1), true);
    album.add(['Todd'], pic(2));
    album.add(['Todd', 'Bob'], pic(3), true);
    clock.t += GAP;
    expect(album.with(['Todd'])).toEqual([pic(2)]);
    album.add(['Todd'], pic(4), true);
    clock.t += GAP;
    expect(album.with(['Todd'])).toEqual([pic(4), pic(2)]);
  });
  it('stay one evening however long it goes on', () => {
    const { album, clock } = book();
    for (let i = 0; i < 9; i++) { album.add(['Todd'], pic(i)); clock.t += HOUR; }
    clock.t += GAP;
    expect(album.with(['Todd'])).toEqual([pic(8)]);
  });
  it('show only when somebody who was there is here, whatever the letters', () => {
    const { album, clock } = book();
    album.add(['Todd'], pic(1));
    clock.t += 24 * HOUR;
    expect(album.with(['Bob'])).toEqual([]);
    expect(album.with([])).toEqual([]);
    expect(album.with(['Bob', ' TODD '])).toEqual([pic(1)]);
  });
  it('are not for matches alone, nor for people without a name', () => {
    const { album, clock } = book();
    album.add([], pic(1));
    album.add(['Tourist', ' '], pic(2));
    clock.t += 24 * HOUR;
    expect(album.with(['Tourist', ''])).toEqual([]);
  });
  it('hang the newest first, and no more than can be seen', () => {
    const { album, clock } = book();
    for (let i = 0; i < 7; i++) { album.add(['Todd'], pic(i)); clock.t += 24 * HOUR; }
    expect(album.with(['Todd'])).toEqual([6, 5, 4].map(pic));
    expect(album.with(['Todd']).length).toBe(HANG);
  });
  it('keep the newest when the storage is full, also after the page was loaded again', () => {
    const m = new Map<string, string>();
    const clock = { t: 1e12 };
    let room = 170;
    const disk = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { if (v.length > room) throw new Error('full'); m.set(k, v); }, removeItem: (k: string) => { m.delete(k); } } as unknown as Storage;
    // Every page has its own Kept, as in the game: it never throws, and what it could not save is gone with the page.
    const page = () => { const kept = new Kept(() => disk); return new Album(() => kept, () => clock.t); };
    let album = page();
    for (let i = 0; i < 4; i++) { album.add(['Todd'], pic(i)); clock.t += 24 * HOUR; }
    expect(page().with(['Todd'])).toEqual([3, 2].map(pic));
    // Not even one fits: the page has it until it closes, and the ones from before are not lost.
    room = 10;
    album = page();
    album.add(['Todd'], pic(4));
    clock.t += 24 * HOUR;
    expect(album.with(['Todd'])).toEqual([4, 3, 2].map(pic));
    expect(page().with(['Todd'])).toEqual([3, 2].map(pic));
  });
  it('with a full disk are fewer, and with a broken note none', () => {
    const { album, clock, m } = book(170);
    for (let i = 0; i < 4; i++) { album.add(['Todd'], pic(i)); clock.t += 24 * HOUR; }
    expect(album.with(['Todd'])).toEqual([3, 2].map(pic));
    for (const junk of ['', 'null', '{"a', '[null,3,{"at":1}]', '[{"at":1,"friends":["todd"],"picture":"https://a.b/c.jpg"}]', '[{"at":1,"friends":[3],"picture":"data:image/jpeg,"}]']) {
      m.set('evenings', junk);
      expect(album.with(['Todd'])).toEqual([]);
    }
    const none = new Album(() => { throw new Error('blocked'); });
    expect(() => none.add(['Todd'], pic(1))).not.toThrow();
    expect(none.with(['Todd'])).toEqual([]);
  });
});
