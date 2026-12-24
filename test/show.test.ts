/** The show after a match: what is on when, how it is moved on, and who gets an award. */
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { hide } from '../src/render/thrift';
import { AWARD, LAST, OUTCOME, REVEAL, beatAt, beats, shortened, skip, type Show } from '../src/sim/show';
import { pickAwards, remember, type Candidate, type Night } from '../src/show/awards';
import { TITLES, factOf } from '../src/show/titles';

const film = (at: number) => ({ kind: 'part', at, from: at - 2, to: at + 2, who: [0] });
const could = (title: string, who: number, score: number, at: number): Candidate => ({ title, who, to: -1, n: 3, score, film: film(at) });
const people = (n: number, humans = n) => Array.from({ length: n }, (_, i) => ({ name: `P${i}`, bot: i >= humans }));
const blank = (): Night => ({ titles: [], people: [] });

describe('the clock of the show', () => {
  const show: Show = { start: 100, reveal: { by: 1, to: 2, what: 'told', film: film(50) }, awards: [could('cardio', 0, 5, 10), could('swim', 1, 5, 20), could('gnome', 2, 5, 30)] };
  it('plays one thing after the other, in about 20 seconds with the picture before it', () => {
    expect(beatAt(show, 97).beat.kind).toBe('outcome');
    expect(beatAt(show, 100.1).beat.kind).toBe('reveal');
    expect(beatAt(show, 100 + REVEAL + 0.1).beat).toEqual({ kind: 'award', i: 0 });
    expect(beatAt(show, 100 + REVEAL + 2 * AWARD + 0.1).beat).toEqual({ kind: 'award', i: 2 });
    expect(beatAt(show, 200).beat.kind).toBe('done');
    expect(beats(show).at(-1)!.from + OUTCOME - LAST, 'without what the big last card stays longer').toBeLessThan(20.5);
  });
  it('has one card less when it would take more than 22 seconds, but keeps the first and the last', () => {
    expect(shortened(show, 100 - OUTCOME - 1).awards.length).toBe(3);
    expect(shortened(show, 100 - OUTCOME - 3).awards.map((a) => a.who)).toEqual([0, 2]);
  });
  it('goes straight to the next thing when asked, and stops at the end', () => {
    let [s, t] = [show, 96];
    const kinds = [];
    for (let i = 0; i < 6; i++) { s = skip(s, t); kinds.push(beatAt(s, t + 0.01).beat.kind); t += 0.5; }
    expect(kinds).toEqual(['reveal', 'award', 'award', 'award', 'done', 'done']);
  });
});

describe('who gets an award', () => {
  const all = [0, 1, 2, 3, 4].flatMap((who) => ['cardio', 'swim', 'gnome', 'bush', 'gravity', 'porter', 'tourist'].map((t, i) => could(t, who, 5 + ((who * 3 + i * 2) % 5), who * 100 + i * 10 + 5)));
  it('gives each to somebody else, and never two of the same', () => {
    const list = pickAwards(all, people(5), blank(), 3);
    expect(new Set(list.map((a) => a.who)).size).toBe(3);
    expect(new Set(list.map((a) => a.title)).size).toBe(3);
  });
  it('shows everybody within a few rounds, and no title twice running', () => {
    for (const [n, within] of [[3, 1], [5, 2], [8, 3]]) {
      const list = [...all, ...[5, 6, 7].flatMap((who) => ['picnic', 'cardio', 'dizzy', 'airy', 'busy', 'hike'].map((t, i) => could(t, who, 1 + i, who * 100 + i * 10)))].filter((c) => c.who < n);
      const night = blank();
      const past: { who: number; title: string }[][] = [];
      for (let round = 0; round < 6; round++) {
        const now = pickAwards(list, people(n), night, 3);
        night.titles.push(...now.map((a) => a.title));
        remember(night, now.map((a) => `P${a.who}`));
        expect(now.filter((a) => past.at(-1)?.some((b) => b.title === a.title))).toEqual([]);
        past.push(now);
        if (past.length >= within) expect(new Set(past.slice(-within).flat().map((a) => a.who)).size).toBe(n);
      }
    }
  });
  it('does not show the scene of the reveal again', () => {
    const first = pickAwards(all, people(5), blank(), 3)[0].film;
    const again = pickAwards(all, people(5), blank(), 3, [], first);
    expect(again.length).toBe(3);
    expect(again.every((a) => a.film.to <= first.from || a.film.from >= first.to)).toBe(true);
  });
  it('leaves nobody out because their only scene was somebody else\'s too', () => {
    const same = [could('cardio', 0, 9, 100), could('swim', 1, 8, 100), could('gnome', 2, 7, 101)];
    expect(new Set(pickAwards(same, people(3), blank(), 3).map((a) => a.who)).size).toBe(3);
  });
  it('has the killer first, every time, even with nothing new to say', () => {
    const list = [...all.filter((c) => c.who !== 3), could('hike', 3, 0.1, 500)];
    const night = blank();
    for (let round = 0; round < 4; round++) {
      const now = pickAwards(list, people(5), night, 3, [3], film(500), 3);
      expect(now[0].who).toBe(3);
      expect(now.length).toBe(3);
      night.titles.push(...now.map((a) => a.title));
      remember(night, now.map((a) => `P${a.who}`));
    }
  });
  it('gives snacks and a late arrival only to somebody with nothing else', () => {
    const two = (who: number) => [could('picnic', who, 10, who * 50), could('late', who, 9, who * 50 + 10)];
    const list = [...two(0), could('swim', 0, 1, 200), ...two(1)];
    const now = pickAwards(list, people(2), blank(), 2);
    expect(now.find((a) => a.who === 0)!.title).toBe('swim');
    expect(now.find((a) => a.who === 1)!.title).toMatch(/picnic|late/);
  });
  it('would rather have people than computers', () => {
    expect(pickAwards(all, people(5, 1), blank(), 3).some((a) => a.who === 0)).toBe(true);
  });
});

it('has words for every award, and at least thirty of them', () => {
  expect(Object.keys(TITLES).length).toBeGreaterThanOrEqual(30);
  for (const title of Object.keys(TITLES)) for (const n of [1, 2, 130]) {
    const fact = factOf({ title, who: 0, to: 1, n, what: 'battery', film: film(5) }, () => 'Todd');
    expect(fact.length).toBeGreaterThan(3);
    expect(fact.length).toBeLessThan(48);
    expect(TITLES[title].title.length).toBeLessThan(24);
    expect(fact).not.toMatch(/undefined|NaN/);
  }
});

it('never counts more people than there were: the same friend can be caught again', () => {
  const fact = (title: string, n: number) => factOf({ title, who: 0, to: -1, n, film: film(5) }, () => '');
  expect(fact('angler', 12)).toBe('Hooked somebody 12 times');
  expect(fact('busy', 8)).toBe('Put somebody on the ground 8 times');
});

it('shows whoever sits in the boat, even if the mist hid them in a clip', async () => {
  vi.stubGlobal('addEventListener', () => undefined);
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  const { Finale } = await import('../src/render/finale');
  const finale = new Finale();
  const person = { root: new THREE.Group(), moved: () => undefined, update: () => undefined };
  const body = new THREE.Mesh();
  person.root.add(body);
  hide(person.root, true);
  expect(body.layers.isEnabled(0)).toBe(false);
  Object.assign(finale, { on: true, cast: [{ how: 'ride', p: { id: 0 }, mood: { scared: 0 }, seat: { x: 0, z: 0, turn: 0 } }] });
  expect(finale.play(0, person as never, 0.016, 1)).toBe(true);
  expect(body.layers.isEnabled(0)).toBe(true);
  vi.unstubAllGlobals();
});

it('leaves whoever sailed in the last match out of the boat', async () => {
  vi.stubGlobal('addEventListener', () => undefined);
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  const { Finale } = await import('../src/render/finale');
  const finale = new Finale();
  Object.assign(finale, { begin: () => undefined, cast: [] });
  const [gone, here] = [new THREE.Group(), new THREE.Group()];
  finale.deck.add(gone, here);
  const world = { phase: 'over', engine: 1, players: [{ status: 'up' }] };
  finale.step(world as never, 0, new THREE.PerspectiveCamera(), [{ root: here }] as never, new THREE.Group(), 0.016);
  expect(finale.deck.children).toEqual([here]);
  vi.unstubAllGlobals();
});
