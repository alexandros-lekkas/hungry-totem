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

const ALL: Night[] = ['plain', 'boar', 'crate', 'drums', 'slides'];
const evening = (deck: Deck, n: number, fresh = false) => Array.from({ length: n }, () => { const night = deck.tonight(fresh); deck.took(night); return night; });

describe('the deck', () => {
  it('begins with something else than the plain game, shows everything before one comes again, and never the same twice running', () => {
    for (let evenings = 0; evenings < 30; evenings++) {
      const had = evening(new Deck(null, () => ALL), 28);
      expect(had[0]).not.toBe('plain');
      // The plain one counts as seen, so the first round is one shorter.
      expect(new Set(had.slice(0, 4)).size).toBe(4);
      for (let i = 4; i < 24; i += 5) expect(new Set(had.slice(i, i + 5)).size).toBe(5);
      had.slice(1).forEach((n, i) => expect(n).not.toBe(had[i]));
    }
  });

  it('comes in another order each evening', () => {
    expect(new Set(Array.from({ length: 12 }, () => evening(new Deck(null, () => ALL), 4).join())).size).toBeGreaterThan(4);
  });

  it('has a riddle in any three nights running, however often the page is loaded again. Only somebody new comes before that', () => {
    for (let evenings = 0; evenings < 300; evenings++) {
      let deck = new Deck();
      const had: Night[] = [];
      for (let i = 0; i < 15; i++) {
        const fresh = evenings % 3 > 0 && (i + evenings) % ((evenings % 7) + 3) < 2;
        had.push(...evening(deck, 1, fresh));
        if (fresh) expect(had[i]).toBe('plain');
        else if (i > 1) expect(had.slice(i - 2, i + 1).some((n) => card(n).house), had.join()).toBe(true);
        if (evenings % 2) deck = new Deck(deck.saved);
      }
    }
  });

  it('still gives something where there is no riddle to be had', () => {
    expect(new Set(evening(new Deck(null, () => ['plain', 'boar', 'crate']), 9)).size).toBe(3);
  });

  it('stays plain for a first match, and keeps what was drawn for the next', () => {
    const deck = new Deck();
    const { next } = deck;
    expect(evening(deck, 1, true)).toEqual(['plain']);
    expect(deck.next).toBe(next);
    // After two of them it is time for a riddle.
    expect(evening(deck, 1, true)).toEqual(['plain']);
    expect(card(deck.next).house).toBeDefined();
  });

  it('goes on after a reload where it was', () => {
    let deck = new Deck(null, () => ALL);
    const had: Night[] = [];
    for (let i = 0; i < 14; i++) {
      had.push(...evening(deck, 1));
      const { next } = deck;
      deck = new Deck(deck.saved, () => ALL);
      expect(deck.next).toBe(next);
    }
    expect(new Set(had.slice(0, 4)).size).toBe(4);
    for (const i of [4, 9]) expect(new Set(had.slice(i, i + 5)).size).toBe(5);
  });

  it('is not upset by nonsense, and leaves out what was switched off', () => {
    for (const bad of ['', '{', '[]', '7', 'null', '{"had":7}', '{"had":["x",3],"last":{},"coming":"boo"}']) expect(NIGHTS).toContain(new Deck(bad).next);
    expect(new Deck('{"had":["plain"],"last":"plain","coming":"slides"}', () => ['plain', 'boar']).next).toBe('boar');
    expect(evening(new Deck(null, () => ['plain']), 3)).toEqual(['plain', 'plain', 'plain']);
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
  it('begins with a plain match when somebody is new, host or guest, and with something else when nobody is', () => {
    for (const who of [0, 1, -1]) for (const code of ['NIGHTA', 'NIGHTB', 'NIGHTC']) {
      const { all, host } = room(['Host', 'Guest'], code + who);
      const inside = host.lobby as unknown as { self: { fresh?: number }; guests: Map<string, { member: { fresh?: number } }> };
      if (who === 0) inside.self.fresh = 1;
      if (who === 1) [...inside.guests.values()][0].member.fresh = 1;
      expect(play(all) === 'plain', `${who}`).toBe(who >= 0);
    }
  });

  it('has every kind there is, the same for everybody', () => {
    const { all } = room(['Host', 'Guest']);
    const on = NIGHTS.filter((n) => card(n).on);
    const had = Array.from({ length: on.length - 1 }, () => play(all));
    expect([...had, 'plain'].sort()).toEqual([...on].sort());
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
