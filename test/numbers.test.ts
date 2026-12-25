import { describe, expect, it, vi } from 'vitest';
import { pierPoint } from '../src/sim/island';
import { cleanShow } from '../src/sim/show';
import type { Candidate } from '../src/show/awards';
import { NUMBERS, chooseNumbers, hangNumbers, placesFor, shownNumbers } from '../src/show/numbers';

const n = (title: string, who: number, score: number, count: number): Candidate => ({ title, who, to: -1, n: count, score, film: { kind: 'lively', at: 10, from: 9, to: 12, who: [who] } as never });
const could = (title: string, who: number, score: number, _at: number) => n(title, who, score, 3);

describe('the numbers in the last picture', () => {
  it('gives everybody the strangest, not what their award has said, and rather nothing than something dull', () => {
    const found = [n('whisker', 0, 9, 5), n('porter', 0, 9, 180), n('medic', 0, 5, 1), n('hike', 1, 9, 900), n('gnome', 1, 5, 20), n('busy', 2, 6, 4), n('whisker', 2, 9, 30), n('gnome', 3, 5, 80), n('constructor', 4, 9, 10), n('whisker', 5, 7, 25)];
    expect(chooseNumbers(found, 6, [n('whisker', 0, 9, 5)]).map((l) => l?.[0])).toEqual(['medic', undefined, 'busy', 'gnome', undefined, 'whisker']);
  });
  it('says nothing twice in a match: whoever did it most has it, another says something else or nothing', () => {
    const found = [n('boxer', 0, 5.9, 1), n('boxer', 1, 5.9, 1), n('boxer', 2, 7.3, 2), n('snare', 1, 6, 1)];
    expect(chooseNumbers(found, 3, [])).toEqual([null, ['snare', 1], ['boxer', 2]]);
    expect(chooseNumbers([n('whisker', 0, 9, 25), n('whisker', 1, 9, 5)], 2, [])).toEqual([null, ['whisker', 5]]);
    // Where the score is full the longer time still counts.
    expect(chooseNumbers([n('bush', 0, 10, 130), n('bush', 1, 10, 190)], 2, [])).toEqual([null, ['bush', 190]]);
  });
  it('calls one a match alone at most, and only from five minutes on', () => {
    expect(chooseNumbers([n('alone', 0, 8, 310), n('alone', 1, 8, 420), n('alone', 2, 8, 200)], 3, [])).toEqual([null, ['alone', 420], null]);
    expect(chooseNumbers([n('alone', 0, 8, 299)], 1, [])).toEqual([null]);
  });
  it('shows three on the jetty at most, oneself first, and nobody whom the picture does not show', () => {
    const numbers: [string, number][] = [['medic', 1], ['whisker', 25], ['gravity', 3], ['boxer', 1], ['swim', 200], ['thief', 1], ['snare', 2], ['waved', 3]];
    const spot = (i: number) => (i < 2 ? 'boat' : 'jetty');
    expect(shownNumbers(numbers, 7, 2, spot)).toEqual([2, 7, 1, 5, 0]);
    expect(shownNumbers(numbers, 7, 0, spot)).toEqual([0, 7, 1, 5]);
    expect(shownNumbers(numbers, 7, 7, spot)).toEqual([7, 1, 5, 0]);
    expect(shownNumbers(numbers, 7, 2, (i) => (i === 5 || i === 2 ? undefined : spot(i)))).toEqual([7, 1, 3, 0]);
    // From a host whose page knows other titles.
    expect(shownNumbers([['news', 3], null], 1, 0, () => 'boat')).toEqual([]);
  });
  it('reaches the friends, and only what is a number', () => {
    const show = { start: 100, awards: [could('swim', 0, 5, 20)], numbers: [['alone', 300], null, ['swim', 'lots'], ['constructor', 3], ['thief', 2]] };
    expect(cleanShow(JSON.parse(JSON.stringify(show)), 5)!.numbers).toEqual([['alone', 300], null, null, null, ['thief', 2]]);
    expect(cleanShow({ ...show, numbers: 'many' }, 5)).not.toHaveProperty('numbers');
    // A page from before there were any.
    expect(cleanShow({ ...show, numbers: undefined }, 5)).not.toHaveProperty('numbers');
  });
  it('stands by its own body: right over the head on land, in one line over all of them in the boat', () => {
    const at = (x: number, head: number, tall: number, boat = false) => ({ x, head, feet: head + tall, boat });
    const phone = { left: 6, right: 384, top: 4, bottom: 740, most: 3 };
    const low = { left: 6, right: 838, top: 4, bottom: 308, most: 9 };
    const title = { x: 195, y: 35, w: 260, h: 50 };
    const size = { w: 78, h: 54 };
    const places = (bodies: ReturnType<typeof at>[], free: typeof phone, others: typeof bodies = []) => placesFor(bodies, bodies.map(() => size), free, title, [], others);
    const near = (bodies: ReturnType<typeof at>[], free: typeof phone) => places(bodies, free).forEach((box, i) => {
      expect(box).toBeTruthy();
      expect(Math.abs(box!.x - bodies[i].x)).toBeLessThan(32);
      if (bodies[i].boat) expect(box!.y + box!.h).toBeLessThan(Math.min(...bodies.filter((b) => b.boat).map((b) => b.head)));
      else expect(box!.y + box!.h).toBe(bodies[i].head - 3);
      expect(box!.y + box!.h).toBeLessThanOrEqual(free.bottom);
    });
    near([at(100, 460, 110, true), at(205, 440, 115, true), at(300, 430, 120, true), at(150, 330, 75), at(300, 250, 140)], phone);
    // A phone on its side: the boat sits low, and its numbers fit under the edge.
    near([at(240, 203, 82, true), at(330, 200, 85, true), at(425, 205, 80, true), at(560, 150, 50)], low);
    // Three in the boat on an upright phone, and never one below the other.
    const four = places([at(60, 450, 110, true), at(150, 450, 110, true), at(240, 450, 110, true), at(330, 450, 110, true)], phone);
    expect(four.map(Boolean)).toEqual([true, true, true, false]);
    expect(new Set(four.slice(0, 3).map((b) => b!.y)).size).toBe(1);
    // Too close for one line: the second goes over the first, and neither lies on a body.
    const close = places([at(300, 440, 115, true), at(352, 450, 110, true)], { ...phone, right: 800 });
    expect(close.map(Boolean)).toEqual([true, true]);
    expect(close[1]!.y + close[1]!.h).toBeLessThan(close[0]!.y);
    // Never nearer to a neighbour than to its own.
    const wide = placesFor([at(280, 440, 115, true), at(393, 440, 110, true)], [{ w: 146, h: 88 }, { w: 126, h: 88 }], { ...phone, right: 1274 }, undefined, [], [at(508, 440, 110, true)]);
    expect(Math.abs(wide[1]!.x - 393)).toBeLessThan(Math.abs(wide[1]!.x - 508));
    // Behind somebody: that one would get it.
    expect(places([at(225, 450, 100, true)], phone, [at(200, 440, 130, true)])).toEqual([undefined]);
    // Who has one keeps it while the boat rocks.
    const [front, behind] = [at(200, 440, 130, true), at(232, 450, 100, true)];
    expect(placesFor([behind], [size], phone, title, [], [front])).toEqual([undefined]);
    expect(placesFor([behind], [size], phone, title, [{ x: 0, y: -60 }], [front])[0]).toBeTruthy();
    // Two heads side by side: the other hangs over the first. A third gets nothing.
    const pair = places([at(200, 320, 85), at(215, 318, 86), at(207, 319, 86)], phone);
    expect(pair.map(Boolean)).toEqual([true, true, false]);
    expect(pair[1]!.y + pair[1]!.h).toBeLessThan(pair[0]!.y);
    // Outside the window, and with no room under the title.
    expect(places([at(395, 320, 85), at(195, 100, 40)], phone)).toEqual([undefined, undefined]);
  });
  it('hangs up two or more, or none', () => {
    vi.stubGlobal('innerWidth', 1280);
    vi.stubGlobal('innerHeight', 720);
    vi.stubGlobal('document', { querySelector: () => ({ getBoundingClientRect: () => ({ x: 540, y: 10, width: 200, height: 40, top: 640 }) }) });
    const seen = (...xs: number[]) => {
      const off = xs.map(() => true);
      const children = xs.map((_, i) => ({ dataset: { who: `${i}` }, offsetWidth: 78, offsetHeight: 54, style: {}, classList: { toggle: (_: string, on: boolean) => (off[i] = on) } }));
      hangNumbers({ children } as never)(xs.map((x) => ({ x, head: 320, feet: 420, boat: false })), 0.02);
      return off.map((o) => !o);
    };
    expect(seen(300, 700)).toEqual([true, true]);
    expect(seen(300, 700, 2000)).toEqual([true, true, false]);
    expect(seen(300)).toEqual([false]);
    // The other one is outside the window.
    expect(seen(300, 2000)).toEqual([false, false]);
    vi.unstubAllGlobals();
  });
  it('knows who is in the last picture: also a killer on his way there, but nobody who lies further back', async () => {
    vi.stubGlobal('addEventListener', () => undefined);
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    const { Finale } = await import('../src/render/finale');
    const finale = new Finale();
    const [near, far] = [pierPoint(21, 0), pierPoint(8, 0)];
    Object.assign(finale, { on: true, cast: [{ how: 'ride', path: [], p: far }, { how: 'walk', path: [near], p: far }, { how: 'stay', path: [], p: near }, { how: 'stay', path: [], p: far }] });
    expect([0, 1, 2, 3, 4].map((i) => finale.spot(i))).toEqual(['boat', 'jetty', 'jetty', undefined, undefined]);
    vi.unstubAllGlobals();
  });
  it('is short enough for a phone', () => {
    for (const [, , write, one, more] of Object.values(NUMBERS)) for (const k of [1, 7, 99, 340, 2300]) {
      // "left 6 min" is the longest.
      expect(write(Math.min(k, 340)).length).toBeLessThan(11);
      expect((k === 1 ? one : more ?? one).length).toBeLessThan(19);
    }
  });
});
