/** Who may hear what: every line the totem has, on every night, with every killer, whoever holds it. A new list of lines has to be entered here. */
import { describe, expect, it } from 'vitest';
import { PLACES, withLock } from '../src/sim/island';
import { nightOf } from '../src/deck';
import { Game, IN_BOAT, type GameEvent, type KillerLook, type Role } from '../src/sim/game';
import { Deal } from '../src/sim/weight';
import { FOR_HIM, Story, TONIGHT, saysTonight } from '../src/story';
import source from '../src/story.ts?raw';

type Tip = Extract<GameEvent, { type: 'tip' }>;

// k: the killer, t: whoever took the deal, s: everybody else. Lists that are no lines of the totem are at the end.
const MAY: Record<string, string> = {
  OPENING: 'st', TONIGHT: 'kst', FOR_HIM: 'k', DEAL: 't', OFFER: 's', GRUDGE: 's', SIGNED: 't', STOPPED: 't', REFUSED: 's', WANT_TELL: 't', WANT_STEAL: 't', PAID: 't', CRY: 't', CONFESSED: 's',
  WAKE: 'k', PICKUP: 'kst', CARRIED: 'st', CALL: 'st', CALL_FOOD: 'st', FED: 'st', FED_FISH: 'st', FED_COCONUT: 'st', FED_HURT: 'st', FED_ALONE: 'st', FED_OFTEN: 'st', FED_KILLER: 'k',
  TURNING: 'st', TURNING_KILLER: 'k', YELL: 'st', YELL_FRIEND: 'st', YELL_KILLER: 'k', TALK: 'st', ABOUT_KILLER: 'st', KILLER_TALK: 'k', PLACE_TALK: 'st', MOON_TALK: 'st',
  KEPT_WORD: 'st', BROKE_WORD: 'st', FRIEND_NEAR: 'st', RECALL: 'st', WHISPER: 'st', FIXER: 's', FIXER_FIRST: 's', FIXER_MORE: 's', TRAITOR_FIX: 't', REFIT: 's', FIXER_RISEN: 's',
  READY: 'st', READY_KILLER: 'k', BONKED: 'st', LAST: 'st', TWO_LEFT: 'st', SAILING_WITH: 'st', SEATED: 'st', TEN: 'st', READY_TRAITOR: 't', FAREWELL_GHOST: 'st', TEMPT_KNOWN: 't', TALLY: 'k',
  PART_HINT: 'st', KILLER_HINT: 'st', BEHIND: 'st', ALL_CLEAR: 'st', DEAL_HINT: 's', CLEARED: 's', POCKET: 'st', PREY: 'k', CLANG: 'st', PULL: 'st', RIDDLE: 'st', HALF: 'st', FREE: 'st', FREE_AGAIN: 'st', KNOWN: 'st',
  DOWN_HEARD: 'st', DOWN_SELF: 's', UP_SELF: 's', UP_FRIEND: 'st', COUNT: 'kst', FRESH: 'kst', GHOST_SELF: 's', GHOST_LATER: 'st', HAUNT_HOW: 'st', BOOED: 'st', BOOED_KILLER: 'k', RISEN_BOO: 'st',
  FITTED: 'st', FITTED_KILLER: 'k', TAKEN: 'st', TAKEN_KILLER: 'k', ENGINE: 'st', ENGINE_KILLER: 'k', ENGINE_HERMIT: 'k', SAILING: 'st', ABOARD: 'st', MOON: 'st', MOON_BY: 'st', NEARLY: 's', AFTER: 'st',
  MOON_FULL: 'st', MOON_KILLER: 'k', REVEAL: 'k', REVEAL_BY: 'k', CAUGHT: 'k', BIT: 'st', BITTEN: 'k', COUGHED: 'st', HONKED: 'st', HONKER: 'k', SNARED: 'st', SNARER: 'k', RISEN: 'st',
  LIFTED: 'st', TOSSED: 'st', SECONDS: 'kst', CAUGHT_OUT: 't', CAUGHT_HEARD: 'st', TEMPT: 't', TEMPT_OWED: 't', TEMPT_PARTS: 't', TEMPT_ALONE: 't', TEMPT_WATCHED: 't', STOLE: 't', SOLD_DOWN: 't', DEAL_DOWN: 't', DEAL_SAVED: 't', DEAL_GHOST: 't',
  CARD: '', DIARY: '', LAST_TOUR: '', SCRATCHED: '', NUMBERS: '',
};
/** Said in the middle of the code, not from a list. */
const LOOSE: [RegExp, string][] = [[/^One of them is on your side\. Badly\.$/, 'k'], [/^Him\. /, 'st'], [/^(Fuel can|Battery|Propeller)\. /, 'st']];

const lists = source.split(/^(?=(?:export )?const [A-Z_]+\b)/m).slice(1).map((block) => {
  const name = /const ([A-Z_]+)/.exec(block)![1];
  // To the end of the statement: what follows it is somebody else's.
  const body = block.slice(0, (/;$/m.exec(block)?.index ?? block.length));
  const values = name === 'FOR_HIM' ? Object.values(FOR_HIM) : [...body.matchAll(/'((?:\\.|[^'\\])*)'/g)].map((m) => m[1].replace(/\\'/g, '\''));
  return { name, lines: values.filter((l) => l.includes(' ') || /[.!?]$/.test(l)) };
}).filter((l) => l.lines.length);
const pattern = (line: string) => new RegExp(`^${line.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{\w+\}/g, '.+')}$`, 'i');
const known = lists.flatMap(({ name, lines }) => lines.map((l) => ({ name, line: l, is: pattern(l) })));
const from = (text: string) => known.filter((k) => k.is.test(text));
const initial = (role: Role) => role[0];
const fits = (text: string, role: Role) => {
  const found = from(text);
  // A line of his own that takes the place of another.
  if (role === 'killer' && found.some((k) => FOR_HIM[k.line])) return false;
  return found.some((k) => MAY[k.name]?.includes(initial(role))) || LOOSE.some(([is, who]) => is.test(text) && who.includes(initial(role)));
};

const NIGHTS = [['plain', 1, undefined], ['boar', 1, 'beast'], ['crate', 1, 'drop'], ['parrots', 1, 'parrots'], ['drums', withLock(1), undefined], ['slides', withLock(1, 'slides'), undefined], ['mill', withLock(1, 'plates'), undefined], ['bells', withLock(1, 'bells'), undefined], ['heads', withLock(1, 'heads'), undefined]] as const;
const LOOKS: KillerLook[] = ['fisherman', 'clown', 'hermit'];

/** A whole evening for the story alone: nobody plays, things just happen to people. `holder` has the totem all the time. */
function evening(night: (typeof NIGHTS)[number], look: KillerLook, holder: number, seed: number, traitor = 1, seconds = 620): { role: Role; text: string }[] {
  const [, map, twist] = night;
  const game = new Game(['Ann', 'Bob', 'Cat', 'Dan', 'Eve'].map((name, i) => ({ name, bot: false, look: i, wants: i === 0 ? 'killer' : i === traitor ? 'traitor' : 'survivor' })), seed, map, undefined, undefined, twist);
  const { world } = game;
  expect(nightOf(world)).toBe(night[0]);
  Object.assign(world, { phase: 'play', killerLook: look, killerWait: 3, time: 0, belly: 95 });
  const story = new Story(game, seed);
  // It is made for a match that is still to come.
  Object.assign(story as unknown as { began: boolean; woke: boolean }, { began: false, woke: false });
  const [killer, seller, cat, dan, eve] = [0, traitor, ...[1, 2, 3, 4].filter((i) => i !== traitor)].map((i) => world.players[i]);
  const parts = game.parts;
  const said: { role: Role; text: string }[] = [];
  const at = (t: number, on: number, f: () => void) => { if (Math.abs(t - on) < 0.01) f(); };
  const fall = (p: typeof cat) => { p.status = 'down'; };
  for (let t = 0; t < seconds; t++) {
    world.time++;
    world.killerWait = Math.max(0, world.killerWait - 1);
    game.totem.holder = holder;
    world.players.forEach((p, i) => { p.carry = i === holder ? game.totem.id : -1; });
    // From full to starving, and fed again.
    world.belly = Math.max(3, world.belly - 0.9);
    if (t % 70 === 65) {
      const p = world.players[holder];
      p.food = 1;
      (story as unknown as { before: { food: number }[] }).before[holder].food = 1;
      p.food = 0;
      world.belly = 95;
    }
    if (world.belly < 18 && t % 9 === 0) game.events.push({ type: 'ping', x: 0, z: 0, why: 'yell' });
    if (t % 90 === 30) game.events.push({ type: 'ping', x: 0, z: 0, why: 'reveal' });
    for (const [n, p] of [cat, dan, eve].entries()) {
      at(t % 200, 40 + n * 30, () => fall(p));
      at(t % 200, 50 + n * 30, () => { p.status = t > 200 && n < 2 ? 'ghost' : 'up'; });
      at(t % 200, 120 + n * 10, () => { p.status = 'up'; });
    }
    at(t, 90, () => { seller.deal = Deal.steal; parts[0].holder = cat.id; });
    at(t, 92, () => { parts[0].holder = IN_BOAT; });
    at(t, 130, () => { parts[0].holder = seller.id; });
    at(t, 150, () => { seller.deal = Deal.paid; parts[0].holder = IN_BOAT; });
    at(t, 170, () => fall(seller));
    at(t, 180, () => { seller.status = 'up'; });
    at(t, 240, () => { world.bloodMoon = true; });
    at(t, 300, () => { Object.assign(dan, { hp: 1, deal: Deal.asked, dealTime: 9 }); });
    at(t, 305, () => { Object.assign(dan, { hp: 2, deal: Deal.none, mark: 1 }); });
    at(t, 330, () => { world.engine = 0.5; });
    at(t, 400, () => { for (const [i, p] of parts.entries()) p.holder = i ? eve.id : IN_BOAT; });
    at(t, 405, () => { for (const p of parts) p.holder = IN_BOAT; });
    at(t, 440, () => { seller.caught = true; });
    at(t, 560, () => { world.sailing = 30; });
    if (world.sailing > 0) world.sailing = Math.max(0.5, world.sailing - 1);
    // It bites him for whoever holds it, so never while he does.
    for (const name of [...(holder ? ['bite'] as const : []), 'clang' as const, 'pull' as const, 'honk' as const]) at(t, 480 + name.length * 5, () => game.events.push({ type: 'sound', name, x: cat.x, z: cat.z } as GameEvent));
    if (t % 100 === 99) killer.limp = 1; else killer.limp = 0;
    story.step(1);
    for (const e of game.events.splice(0)) if (e.type === 'tip' && !(e as Tip).by) said.push({ role: world.players[e.to].role, text: e.text });
  }
  game.physics.free();
  return said;
}

describe('what the totem says', () => {
  it('has an audience for every list, and no list twice', () => {
    expect(lists.length).toBeGreaterThan(90);
    expect(lists.map((l) => l.name).filter((n) => !(n in MAY))).toEqual([]);
    expect(Object.keys(MAY).filter((n) => !lists.some((l) => l.name === n) && MAY[n])).toEqual([]);
  });

  it('never calls anything or anybody his, where he reads what was written for his guests', () => {
    const his = lists.filter((l) => MAY[l.name].includes('k')).flatMap((l) => l.lines).filter((l) => !FOR_HIM[l]);
    expect(his.length).toBeGreaterThan(150);
    // Words only his guests can be meant by.
    for (const line of his) expect(line).not.toMatch(/your (parts|friends?|tour|guide)\b|bring a friend|one of you\b|calling him|he can (hear|see)|traitor/i);
  });

  it.each(NIGHTS.flatMap((night) => LOOKS.map((look) => [night[0], look, night] as const)))('on the %s night of the %s is meant for whoever hears it', (_, look, night) => {
    const wrong = new Set<string>();
    const heard = { killer: 0, traitor: 0, survivor: 0 };
    for (const holder of [0, 1, 2]) {
      for (const { role, text } of evening(night, look, holder, holder + 1)) {
        heard[role]++;
        if (!fits(text, role)) wrong.add(`${role} hears ${from(text).map((k) => k.name).join()}: ${text}`);
      }
    }
    expect([...wrong]).toEqual([]);
    for (const role of ['killer', 'traitor', 'survivor'] as const) expect(heard[role], role).toBeGreaterThan(20);
  });

  it('tells him of a locked house in his own words, whoever took the deal', () => {
    for (const night of NIGHTS.slice(4)) {
      for (let seed = 1; seed < 5; seed++) {
        const nights = [1, 4].map((traitor) => evening(night, 'clown', 2, seed, traitor, 40).filter((l) => saysTonight(l.text)));
        const [his, guests] = [nights[0].filter((l) => l.role === 'killer'), nights[0].filter((l) => l.role !== 'killer')];
        expect(his).toHaveLength(1);
        expect(guests).toHaveLength(4);
        for (const { text } of guests) expect(TONIGHT[night[0] as 'drums']).toContain(text);
        expect(his[0].text).toBe(FOR_HIM[guests[0].text]);
        // Nobody can tell from their own line who has a bargain.
        for (const role of ['killer', 'survivor'] as const) expect(new Set(nights[0].filter((l) => l.role === role).map((l) => l.text))).toEqual(new Set(nights[1].filter((l) => l.role === role).map((l) => l.text)));
      }
    }
  });

  it('names no place in it, and fits on a phone', () => {
    for (const line of Object.values(FOR_HIM)) {
      expect(line.length, line).toBeLessThan(76);
      for (const p of PLACES) expect(line).not.toContain(p.name);
    }
  });
});
