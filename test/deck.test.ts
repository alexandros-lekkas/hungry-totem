/** What is special about each match of an evening (src/deck.ts). */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { CARDS, Deck, NIGHTS, askedNight, card, nightOf, type Night } from '../src/deck';
import { LOCKED, LOCKS } from '../src/sim/island';
import { physicsReady } from '../src/sim/physics';
import { Browser, FakeNet, run } from './fakenet';
import { sameLuck } from './play';

beforeAll(() => physicsReady);
beforeEach(() => void (sameLuck(), vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout', 'Date'] })));
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); for (const n of ['drums', 'slides'] as const) (CARDS[n] as { on: boolean }).on = was[n]; });
const was = { drums: CARDS.drums.on, slides: CARDS.slides.on };

const ALL: Night[] = ['plain', 'boar', 'crate', 'parrots', 'drums', 'slides', 'balloon'];
const evening = (deck: Deck, n: number, fresh = false) => Array.from({ length: n }, () => { const night = deck.tonight(fresh); deck.took(night); return night; });

describe('the deck', () => {
  it('begins plain, shows everything before one comes again, and never the same twice running', () => {
    for (let evenings = 0; evenings < 30; evenings++) {
      const had = evening(new Deck(null, false, () => ALL), 28);
      expect(had[0]).toBe('plain');
      for (let i = 0; i < 28; i += 7) expect(new Set(had.slice(i, i + 7)).size).toBe(7);
      had.slice(1).forEach((n, i) => expect(n).not.toBe(had[i]));
    }
  });

  it('comes in another order each evening', () => {
    expect(new Set(Array.from({ length: 12 }, () => evening(new Deck(null, false, () => ALL), 4).join())).size).toBeGreaterThan(6);
  });

  it('gives somebody who knows the game alone something at once', () => {
    for (let i = 0; i < 10; i++) expect(new Deck(null, true).tonight(false)).not.toBe('plain');
  });

  it('stays plain for a first match, and keeps what was drawn for the next', () => {
    const deck = new Deck(null, true);
    const { next } = deck;
    expect(evening(deck, 2, true)).toEqual(['plain', 'plain']);
    expect(deck.next).toBe(next);
  });

  it('goes on after a reload where it was', () => {
    let deck = new Deck(null, false, () => ALL);
    const had: Night[] = [];
    for (let i = 0; i < 14; i++) {
      had.push(...evening(deck, 1));
      const { next } = deck;
      deck = new Deck(deck.saved, false, () => ALL);
      expect(deck.next).toBe(next);
    }
    for (const i of [0, 7]) expect(new Set(had.slice(i, i + 7)).size).toBe(7);
  });

  it('is not upset by nonsense, and leaves out what was switched off', () => {
    for (const bad of ['', '{', '[]', '7', 'null', '{"had":7}', '{"had":["x",3],"last":{},"coming":"boo"}']) expect(NIGHTS).toContain(new Deck(bad).next);
    expect(new Deck('{"had":["plain"],"last":"plain","coming":"slides"}', false, () => ['plain', 'boar']).next).toBe('boar');
    expect(evening(new Deck(null, false, () => ['plain']), 3)).toEqual(['plain', 'plain', 'plain']);
    for (let i = 0; i < 20; i++) for (const n of evening(new Deck(), 8)) expect(card(n).on).toBe(true);
  });

  it('can be asked for one', () => {
    expect(['?night=parrots', '?twist=beast', '?twist=rowboat', '?escape', '?escape=slides', '?night=x', '?twist=', '', '?test'].map((s) => askedNight(s)))
      .toEqual(['parrots', 'boar', 'rowboat', 'drums', 'slides', undefined, undefined, undefined, undefined]);
    vi.stubGlobal('location', { search: '?night=crate' });
    expect(evening(new Deck(), 2, true)).toEqual(['crate', 'crate']);
  });
});

function room(names: string[], code = 'NIGHTS') {
  const net = new FakeNet();
  const all = names.map((name, i) => new Browser(net, code, !i, name));
  run(all, 1);
  return { net, all, host: all[0] };
}
const play = (all: Browser[]): Night => {
  const [host] = all;
  host.lobby.start(5);
  run(all, 0.5);
  const night = nightOf(host.host.game.world);
  for (const b of all) expect(nightOf(b.session!.world)).toBe(night);
  host.lobby.finish();
  run(all, 0.2);
  return night;
};

describe('a room', () => {
  it('has a plain match first and then every kind there is, the same for everybody', () => {
    const { all } = room(['Host', 'Guest']);
    const on = NIGHTS.filter((n) => card(n).on);
    const had = Array.from({ length: on.length }, () => play(all));
    expect(had[0]).toBe('plain');
    expect([...had].sort()).toEqual([...on].sort());
    expect(play(all)).not.toBe(had.at(-1));
  });

  it('puts the locked house on the island that is built while people wait, and leaves it out for somebody new', () => {
    (CARDS.drums as { on: boolean }).on = true;
    vi.stubGlobal('sessionStorage', { getItem: () => '{"had":["plain"],"last":"plain","coming":"drums"}', setItem: () => undefined });
    const { all, host } = room(['Host', 'Guest']);
    const [map] = host.lobby.ahead(5);
    expect(map).toBeGreaterThanOrEqual(LOCKED);
    const guest = (all[1].lobby as unknown as { self: { fresh?: number } }).self;
    guest.fresh = 1;
    const fresh = [...(host.lobby as unknown as { guests: Map<string, { member: { fresh?: number } }> }).guests.values()][0].member;
    fresh.fresh = 1;
    expect(host.lobby.ahead(5)[0]).toBe(map % LOCKED);
    expect(play(all)).toBe('plain');
    // Now they know the game, and what was drawn has waited.
    expect(fresh.fresh).toBeFalsy();
    // And say so themselves, to whoever hosts next.
    expect(guest.fresh).toBeFalsy();
    const [next] = host.lobby.ahead(5);
    expect(next).toBeGreaterThanOrEqual(LOCKED);
    expect(play(all)).toBe('drums');
    expect(LOCKS.length).toBe(1);
  });
});
