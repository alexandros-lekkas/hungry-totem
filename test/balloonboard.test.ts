/** The balloon needs five players. With fewer it is neither drawn nor offered, and never named. */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Deck, card, inDeck, nightOf, type Night } from '../src/deck';
import { cleanRules, nightIn, nightsToChoose, type Rules } from '../src/rules';
import { lockOf } from '../src/sim/island';
import { physicsReady } from '../src/sim/physics';
import board from '../src/nightwords.ts?raw';
import { Browser, FakeNet, run } from './fakenet';
import { sameLuck } from './play';

const { on } = card('balloon');
beforeAll(() => physicsReady);
beforeEach(() => void (sameLuck(), (card('balloon').on = true), vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout', 'Date'] })));
afterEach(() => void ((card('balloon').on = on), vi.useRealTimers()));

let rooms = 0;
function room(guests: number, rules: Rules = {}) {
  const net = new FakeNet();
  const code = `AIR${String.fromCharCode(65 + rooms++)}Q`;
  const all = ['Host', ...Array.from({ length: guests }, (_, i) => `G${i + 1}`)].map((name, i) => new Browser(net, code, !i, name));
  run(all, 1);
  const [{ lobby }] = all;
  lobby.prepare(5);
  lobby.choose(rules);
  run(all, 0.5);
  return { all, lobby };
}
/** Plays the next one and says what it was. */
function next(all: Browser[]): Night {
  const [{ lobby }] = all;
  const ahead = lobby.ahead(5);
  lobby.start(5);
  run(all, 0.5);
  const { world } = all[0].host;
  expect([world.map, world.size]).toEqual(ahead);
  expect(!!world.out).toBe(nightOf(world) === 'balloon');
  lobby.finish();
  run(all, 0.5);
  return nightOf(world);
}
const waits = (lobby: Browser['lobby'], night: Night) => Object.assign((lobby as unknown as { deck: Deck }).deck, { coming: night });

it('has a card of its own on the board, with a picture that is there', () => {
  expect(board).toMatch(/^  balloon: \['<i class="sheeted house balloon"><\/i>', 'Balloon', /m);
});

describe('too few players', () => {
  it.each([2, 3, 4])('%i: not on the board, not in the deck', (n) => {
    expect(nightsToChoose(n)).not.toContain('balloon');
    expect(inDeck(n)).not.toContain('balloon');
    expect(nightIn({ night: 'balloon' }, n)).toBeUndefined();
    expect(nightIn({ night: 'boar' }, n)).toBe('boar');
  });
  it.each([5, 8])('%i are enough', (n) => {
    expect(nightsToChoose(n)).toContain('balloon');
    expect(inDeck(n)).toContain('balloon');
    expect(nightIn({ night: 'balloon' }, n)).toBe('balloon');
  });
  it('keeps the choice, for when friends come', () => expect(cleanRules({ bots: 0, night: 'balloon' })).toEqual({ bots: 0, night: 'balloon' }));
  it('what was drawn for five gives way when one leaves, and comes later', () => {
    let seats = 5;
    const deck = new Deck('{"had":["plain"],"last":"plain","coming":"balloon","dry":0}', () => inDeck(seats));
    expect(deck.next).toBe('balloon');
    seats = 4;
    const other = deck.next;
    expect(other).not.toBe('balloon');
    const had = Array.from({ length: 40 }, () => { const n = deck.next; deck.took(n); return n; });
    expect(had).not.toContain('balloon');
    // All the others go on as before: none twice running, a riddle at least every third night.
    had.forEach((n, i) => i && expect(n).not.toBe(had[i - 1]));
    for (let i = 2; i < had.length; i++) expect(had.slice(i - 2, i + 1).some((n) => card(n).house)).toBe(true);
    seats = 5;
    expect(Array.from({ length: 30 }, () => { const n = deck.next; deck.took(n); return n; })).toContain('balloon');
  });
});

describe('in a room', () => {
  it('asked for by three, another night comes; with five it is there', () => {
    const { all, lobby } = room(1, { bots: 1, night: 'balloon' });
    expect(next(all)).not.toBe('balloon');
    lobby.choose({ bots: 3, night: 'balloon' });
    run(all, 0.5);
    expect(next(all)).toBe('balloon');
  });
  it('one of five goes while the balloon waits: a night with a riddle has its house', () => {
    const { all, lobby } = room(1, { bots: 3 });
    let riddles = 0;
    for (let i = 0; i < 6; i++) {
      waits(lobby, 'balloon');
      lobby.choose({ bots: 3 });
      run(all, 0.5);
      expect(lockOf(lobby.ahead(5)[0])).toBeUndefined();
      // The same as a friend who leaves: one player fewer, and everybody is told.
      Object.assign(lobby, { rules: { bots: 2 } });
      (lobby as unknown as { announce(): void }).announce();
      run(all, 0.5);
      const night = next(all);
      expect(night).not.toBe('balloon');
      if (card(night).house) riddles++;
    }
    expect(riddles).toBeGreaterThan(0);
  });
});
