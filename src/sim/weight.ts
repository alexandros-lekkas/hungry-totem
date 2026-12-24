/**
 * What the big choices cost (docs/hill-climb/weight.md): the totem's offer, the debt, the mark, the way back,
 * and who did what to whom. Pure logic, on the host. game.ts asks here at a few places.
 *
 * Nothing in here may reach another player before the end, apart from `mark`, which loyal people get as well.
 * Yes and no look the same from outside: the same heart, the same mark, the same sound.
 */
import { ABOARD, IN_BOAT, REACH, TICK, isPart, type Game, type Input, type Player } from './game';
import { BOAT, dist, isBlocked, landHeight, type Vec2 } from './island';
import { cos, sin } from './exact';
import { angleBetween, reach } from './move';
import { calledOff } from './game';

/** What the totem has with one player. Only that player is told. */
export const Deal = { none: 0, asked: 1, /** Asked while the boat leaves without them. */ left: 2, tell: 3, steal: 4, paid: 5 } as const;
/** Asked about one friend, the one who sold them or sailed without them last time: this and their seat. */
export const EVEN = 10;
export const isAsked = (deal: number): boolean => deal === Deal.asked || deal === Deal.left || deal >= EVEN;
/** Whom an offer is about, or -1: whoever is nearest. */
export const foeOf = (deal: number): number => (deal >= EVEN ? deal % 10 : -1);

/** Of all this one told on, the one the show tells of: rather one with a story behind it. */
export const saleOf = (acts: readonly Act[], by?: number): Act | undefined => {
  const sales = acts.filter((a) => a.what === 'told' && a.by === by);
  return sales.find((a) => a.why) ?? sales[0];
};

/** What somebody did to somebody in the last match. */
export interface Grudge { by: number; what: 'told' | 'left' }

/** Who did what to whom. Told to everybody once the match is over. */
export type What = 'stole' | 'told' | 'stopped' | 'confessed' | 'back' | 'gave' | 'left' | 'wrong' | 'taken' | 'cried';
export interface Act { what: What; by: number; to: number; at: number; /** Whoever it was done to had begun it, last time. */ why?: 'even' }

/** How long an offer stands, and how long F is deaf at first, so nobody signs by accident. */
export const OFFER_TIME = 10;
export const DEAF = 1.2;
/** So long the totem looks after whoever said yes: they never tire, and it leads the killer to somebody else. */
export const GRACE = 45;
/** Between the smells it leads him astray with. The first comes some seconds later, so that nobody can tell what it answers. */
const LURE = 14;
const DEBT = 1;
const FIRST = 60;
/** From here on being a little unlucky is enough. */
const LATE = 150;
const BETWEEN = 20;
const OFFERS = 3;
/** A deed may be put off this long before the mark flares. */
const PATIENCE = 75;
export const FLARE = 4;
/** For this long after a deed a fall gives them away. */
export const RED_HANDED = 25;
export const CONFESS_TIME = 2;
/** Honest marks lose a step in this many seconds. */
const FADE = 60;
const LONELY = 40;
const FAR = 60;

/** The friend somebody in debt could tell. */
export const listener = (players: Player[], p: Player): Player | undefined => (p.role !== 'traitor' || p.status !== 'up' || p.limp > 0 || p.hiding >= 0 || p.carry >= 0 ? undefined
  : players.filter((q) => q !== p && q.role !== 'killer' && q.status === 'up' && q.hiding < 0 && q.limp <= 0 && reach(p, q) < REACH
    && Math.abs(angleBetween(p.aim, Math.atan2(q.x - p.x, q.z - p.z))) < 0.6).sort((a, b) => dist(a, p) - dist(b, p))[0]);

/** Where a false cry for help would come from: some way off, where they look. Never close enough to point at them. */
export const cryAt = (p: Vec2 & { aim: number }): Vec2 | undefined => [34, 28, 22]
  .map((d) => ({ x: p.x + sin(p.aim) * d, z: p.z + cos(p.aim) * d })).find((q) => landHeight(q.x, q.z) > 0.25 && !isBlocked(q.x, q.z));

export class Weight {
  readonly acts: Act[] = [];
  /** Everybody who may not be asked any more, and how often each was. */
  private done = new Set<number>();
  private asks = new Map<number, number>();
  private offers = 0;
  private next = FIRST;
  private glow: number[];
  private alone: number[];
  private held: number[];
  private flare: number[];
  /** What each has done for the totem since signing: 'steal' and 'tell'. */
  private deeds = new Map<number, string[]>();
  private lure = 0;
  /** Whom it leads him to first, or -1. */
  private foe = -1;
  private late = 0;
  private red = 0;
  private stopped = false;
  /** Who was sold or left behind in the last match, and by whom, if that one is here. The room knows (lobby.ts). */
  readonly grudges = new Map<number, Grudge>();
  /** Who is making the boat leave early, and since when somebody was ashore meanwhile. */
  private hurrying = new Map<number, number>();

  /** `owed`: who was sold or left behind in the last match. They are asked first. */
  constructor(private game: Game, private owed: number[]) {
    const none = () => game.world.players.map(() => 0);
    [this.glow, this.alone, this.held, this.flare] = [none(), none(), none(), none()];
    // Someone practising chose it. They have signed already.
    for (const p of game.world.players) if (p.role === 'traitor') this.sign(p);
  }

  private get players(): Player[] {
    return this.game.world.players;
  }
  private crew(p?: Player): Player[] {
    return this.players.filter((q) => q !== p && q.role === 'survivor' && q.status === 'up');
  }
  private act(what: What, by: Player, to = by): void {
    this.acts.push({ what, by: by.id, to: to.id, at: this.game.world.time });
  }

  step(dt: number): void {
    const w = this.game.world;
    for (const p of w.players) this.wear(p, dt);
    this.red = Math.max(0, this.red - dt);
    this.astray(dt);
    if (w.lesson) return;
    const asked = w.players.find((p) => isAsked(p.deal));
    if (asked) {
      // Somebody else got to them first. Then it is an offer like any other.
      if (asked.deal >= EVEN && !this.crew(asked).some((q) => q.id === foeOf(asked.deal))) asked.deal = Deal.asked;
      asked.dealTime = Math.max(0, asked.dealTime - dt);
      // Silence is no answer. It may ask once more.
      if (asked.status !== 'up' || asked.dealTime <= 0 || !this.crew(asked).length) this.close(asked, (this.asks.get(asked.id) ?? 0) > 1);
      return;
    }
    const debtor = w.players.find((p) => p.role === 'traitor');
    if (debtor) return this.press(debtor, dt);
    if (w.time < this.next || this.offers >= OFFERS) return;
    const prey = this.sorest();
    if (!prey) return;
    this.offers++;
    this.asks.set(prey.id, (this.asks.get(prey.id) ?? 0) + 1);
    const foe = this.wronged(prey);
    prey.deal = w.sailing > 0 && !this.stopped ? Deal.left : foe ? EVEN + foe.id : Deal.asked;
    prey.dealTime = OFFER_TIME;
  }

  // --- The offer ----------------------------------------------------------------------------

  /** Who did something to them last time, while there is something to be had from it. */
  private wronged(p: Player): Player | undefined {
    const by = this.grudges.get(p.id)?.by;
    return this.crew(p).find((q) => q.id === by);
  }

  /** How much it hurts to be this person right now. */
  private pain(p: Player): number {
    const w = this.game.world;
    const { killer } = this.game;
    // Being smelled less is worth most while he is about.
    const hunted = p.hp < 3 && w.killerWait <= 0 && !!killer && dist(killer, p) < 40;
    return (hunted ? 1 : 0) + (p.hp <= 1 ? 2 : p.hp === 2 ? 1 : 0) + (this.alone[p.id] > 20 ? 1 : 0) + (p.food === 0 && p.hp < 3 ? 1 : 0)
      + ((w.sailing > 0 || this.game.boatReady()) && dist(p, BOAT) > FAR ? 2 : 0);
  }

  private sorest(): Player | undefined {
    const w = this.game.world;
    const { killer } = this.game;
    const need = w.time > LATE ? 1 : 2;
    let best: Player | undefined;
    let most = 0;
    for (const p of this.crew()) {
      if (this.done.has(p.id) || (this.asks.get(p.id) ?? 0) > 1 || p.hiding >= 0 || p.limp > 0 || p.heldBy >= 0 || p.hold > 0) continue;
      if (killer && dist(killer, p) < 16) continue;
      const pain = this.pain(p);
      // That still hurts, too.
      if (pain < (this.wronged(p) ? 1 : need) || this.crew(p).length < 2) continue;
      // Rather a person than the computer, and rather somebody who was let down last time.
      const score = pain + (p.bot ? 0 : 2) + (this.owed.includes(p.id) ? 3 : 0) + this.game.roll();
      if (score > most) [best, most] = [p, score];
    }
    return best;
  }

  /** True while F is the answer to an offer and nothing else. E says no, and still does what E does. */
  answer(p: Player, input: Input): boolean {
    if (!isAsked(p.deal)) return false;
    if (p.dealTime > OFFER_TIME - DEAF) return true;
    if (input.feed) {
      const left = p.deal === Deal.left;
      this.foe = foeOf(p.deal);
      this.close(p, true);
      this.gift(p);
      p.role = 'traitor';
      p.grace = GRACE;
      // The same key tells on a friend: not by pressing it twice.
      p.trick = Math.max(p.trick, 2);
      this.lure = 4 + this.game.roll() * 5;
      this.sign(p);
      if (left) this.stop(p);
    } else if (input.tapUse) {
      this.close(p, true);
      this.gift(p);
    }
    return true;
  }

  private close(p: Player, forGood: boolean): void {
    p.deal = Deal.none;
    p.dealTime = 0;
    if (forGood) this.done.add(p.id);
    this.next = this.game.world.time + BETWEEN;
  }

  /** Everybody sees that somebody was asked, and nobody what they said. */
  private gift(p: Player): void {
    p.hp = Math.min(3, p.hp + 1);
    this.glow[p.id] = Math.max(this.glow[p.id], 1);
    this.game.sound('whisper', p);
  }

  /** The killer gets the scent of a friend instead. To him it is a smell like any other. */
  private astray(dt: number): void {
    // It ends with whoever made the deal: the dead send him after nobody.
    const p = this.players.find((q) => q.grace > 0 && (q.status === 'up' || q.status === 'down'));
    const { killer } = this.game;
    if (!p || !killer) return;
    this.lure -= dt;
    if (this.lure > 0 || this.game.world.killerWait > 0) return;
    this.lure = LURE * (0.8 + this.game.roll() * 0.4);
    const foe = this.players[this.foe];
    const prey = foe?.role === 'survivor' && foe.status === 'up' ? foe : this.game.nearestPrey(killer, true);
    if (prey) this.game.smell(prey);
  }

  private stop(p: Player): void {
    const w = this.game.world;
    if (w.sailing <= 0 || this.stopped) return;
    this.stopped = true;
    w.sailing = w.engine = 0;
    this.game.sound('cough', BOAT);
    this.game.ping(BOAT, 'boat');
    this.act('stopped', p);
    this.deed(p, 'steal');
  }

  // --- The debt -----------------------------------------------------------------------------

  private sign(p: Player): void {
    this.deeds.set(p.id, []);
    this.done.add(p.id);
    this.late = 0;
    this.name(p);
  }

  /** What it wants: a part back off the boat if there is one, or a friend told to the killer. Either will do. */
  private name(p: Player): void {
    const did = this.deeds.get(p.id) ?? [];
    const w = this.game.world;
    const there = w.items.some((i) => isPart(i) && i.holder === IN_BOAT) && w.sailing <= 0;
    p.deal = did.length >= DEBT ? Deal.paid : did.includes('steal') || (!there && !did.includes('tell')) ? Deal.tell : Deal.steal;
  }

  private press(p: Player, dt: number): void {
    if (p.status !== 'up' || p.caught || p.deal === Deal.paid) return;
    this.name(p);
    const w = this.game.world;
    const could = p.trick <= 0 && (p.deal === Deal.tell ? this.crew(p).some((q) => dist(q, p) < FAR) : w.sailing <= 0 && w.items.some((i) => isPart(i) && i.holder === IN_BOAT));
    if (could) this.late += dt;
    if (this.late < PATIENCE) return;
    this.late = 0;
    this.flare[p.id] = 6;
  }

  /** Taken from the boat, or told where a friend is. */
  deed(p: Player, what: 'steal' | 'tell', about?: Player): void {
    const did = this.deeds.get(p.id) ?? [];
    this.deeds.set(p.id, did);
    if (what === 'tell') {
      this.act('told', p, about);
      if (about && this.grudges.get(p.id)?.by === about.id) this.acts.at(-1)!.why = 'even';
    }
    else if (!this.stopped || about) this.act('stole', p);
    if (!did.includes(what)) did.push(what);
    this.late = 0;
    this.red = RED_HANDED;
    this.name(p);
  }

  /** Whether a fall now gives this person away. */
  ripe(p: Player): boolean {
    return this.red > 0 || this.paid(p);
  }

  /** Nobody near to tell on: a friend seems to scream somewhere else. It pays nothing and leaves nothing on the hands. */
  cry(p: Player): boolean {
    const at = cryAt(p);
    if (!at) return false;
    this.game.sound('down', at);
    this.game.ping(at, 'reveal');
    this.act('cried', p);
    return true;
  }

  caught(p: Player): void {
    p.grace = 0;
  }

  /** Somebody floored a friend whose mark they had seen, and was wrong. */
  wrong(by: Player, p: Player): void {
    if (by.role === 'survivor' && p.role === 'survivor' && p.mark > 0) this.act('wrong', by, p);
  }

  /** For a match guessed from what one guest saw (save.ts): whoever has paid still has. */
  recall(): void {
    for (const p of this.players) if (p.deal === Deal.paid) this.deeds.set(p.id, ['tell']);
  }

  paid(p: Player): boolean {
    return (this.deeds.get(p.id)?.length ?? 0) >= DEBT;
  }

  // --- The mark -----------------------------------------------------------------------------

  private wear(p: Player, dt: number): void {
    const { id } = p;
    p.grace = Math.max(0, p.grace - dt);
    if (p.grace > 0) Object.assign(p, { stamina: 100, tired: false });
    this.flare[id] = Math.max(0, this.flare[id] - dt);
    if (p.role === 'killer') return;
    this.alone[id] = this.players.some((q) => q !== p && q.role !== 'killer' && q.status === 'up' && dist(p, q) < LONELY) ? 0 : this.alone[id] + dt;
    const holds = this.game.totem.holder === id;
    this.held[id] = holds ? this.held[id] + dt : 0;
    const did = p.role === 'traitor' ? this.deeds.get(id)?.length ?? 0 : 0;
    // What a deed leaves stays. The rest wears off, for everybody alike.
    this.glow[id] = Math.max(did ? 1 + did : 0, this.held[id] > 45 ? 2 : this.held[id] > 20 ? 1 : 0, this.glow[id] - dt / FADE);
    p.mark = p.status === 'ghost' ? 0 : this.flare[id] > 0 ? FLARE : Math.max(0, Math.ceil(this.glow[id] - 1e-6));
  }

  fed(p: Player): void {
    if (p.role !== 'killer') this.glow[p.id] = Math.max(this.glow[p.id], 1);
  }

  // --- The way back -------------------------------------------------------------------------

  /** Told to their face. */
  confess(p: Player, to: Player): void {
    p.role = 'survivor';
    p.caught = false;
    p.deal = Deal.none;
    p.grace = p.trick = 0;
    this.deeds.delete(p.id);
    this.flare[p.id] = 8;
    this.red = 0;
    this.next = this.game.world.time + BETWEEN;
    this.act('confessed', p, to);
    this.game.sound('whisper', p);
    this.game.smell(p);
    this.game.wound(p);
  }

  // --- Loyal choices ------------------------------------------------------------------------

  /** The hearts a helped friend gets. Going back when it is dangerous is worth more. */
  back(by: Player, friend: Player): number {
    const w = this.game.world;
    const { killer } = this.game;
    this.act('back', by, friend);
    for (const p of [by, friend]) Object.assign(p, { stamina: 100, tired: false });
    return w.sailing > 0 || (killer && dist(killer, friend) < 20) ? 2 : 1;
  }

  /** A coconut thrown to a friend with free hands is caught, and heals. True when it was. */
  catches(by: Player | undefined, p: Player): boolean {
    if (!by || by.role === 'killer' || p.role === 'killer' || p.caught || p.carry >= 0 || p.grip >= 0) return false;
    if (p.hp >= 3 && p.food >= 3) return false;
    if (p.hp < 3) {
      p.hp++;
      this.act('gave', by, p);
    } else p.food++;
    return true;
  }

  private ashore(p: Player): Player[] {
    return this.players.filter((q) => q !== p && q.role !== 'killer' && (q.status === 'up' || q.status === 'down') && dist(q, BOAT) >= ABOARD);
  }

  /** How much faster the boat leaves for whoever holds the helm: slower while a friend is ashore. */
  hurry(p: Player, alone: number, crowded: number): number {
    if (!this.ashore(p).length) return alone;
    this.hurrying.set(p.id, (this.hurrying.get(p.id) ?? 0) + TICK);
    return crowded;
  }

  // --- The end ------------------------------------------------------------------------------

  /** Everybody aboard has escaped. Now the totem takes what it is owed. */
  settle(): void {
    const crew = this.players.filter((q) => q.role === 'survivor');
    const lost = crew.filter((q) => q.status === 'escaped').length * 2 < crew.length;
    for (const p of this.players) {
      if (p.role === 'traitor') {
        p.paid = this.paid(p);
        if (p.status === 'escaped' && !(p.paid && lost)) {
          p.status = 'ghost';
          this.act('taken', p);
        }
      }
      p.deal = Deal.none;
    }
    const [by] = [...this.hurrying].filter(([id, s]) => s > 0.5 && this.players[id].status === 'escaped').sort((a, b) => b[1] - a[1])[0] ?? [];
    if (by !== undefined) for (const q of this.ashore(this.players[by])) if (q.role === 'survivor') this.act('left', this.players[by], q);
  }

  /** Who was let down, for the next match. The host keeps it and tells nobody. */
  get letDown(): number[] {
    return [...new Set(this.acts.filter((a) => a.what === 'left' || a.what === 'told').map((a) => a.to))];
  }
  /** And by whom, as far as the end of the match has told everybody: the one sale the show tells of (awards.ts), and who sailed without whom. */
  get wrongs(): (Grudge & { to: number })[] {
    const w = this.game.world;
    // Broken off, or called off: nobody was shown anything.
    if (w.phase !== 'over' || calledOff(w)) return [];
    const seller = this.players.find((p) => p.role === 'traitor');
    const sale = saleOf(this.acts, seller?.id);
    const all = [...(sale ? [sale] : []), ...this.acts.filter((a) => a.what === 'left')];
    return all.filter((a, i) => all.findIndex((o) => o.to === a.to) === i).map(({ to, by, what }) => ({ to, by, what: what as Grudge['what'] }));
  }
}

