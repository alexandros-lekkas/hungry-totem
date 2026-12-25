/** The totem's offer. First you catch somebody who said yes. Then it asks you. */
import { BOAT_REACH, IN_BOAT, ON_GROUND, TICK, isPart, type Game, type Player } from '../game';
import { BOAT, clearLine, dist, pierPoint, type Vec2 } from '../island';
import { open } from '../path';
import { angleTo, type Body } from '../botbody';
import type { Bots } from '../bots';
import { Deal as Deals, OFFER_TIME } from '../weight';
import { Crew, clear, crewCard } from './crew';
import type { Step } from './chapter';

export class Deal extends Crew {
  readonly id = 'deal';
  private readonly thief: Player;
  private seen = 0;
  private silent = 0;
  /** The part you took. It stays away. */
  private loot = -1;
  /** How many were told on when it was your turn. */
  private sold = 0;
  /** Where the stolen part is to go. */
  private sea = { x: 0, y: 0, z: 0 };

  constructor(game: Game, bots: Bots, pick: string | undefined, end: (done: boolean) => void) {
    super(game, bots, pick, end);
    this.thief = game.world.players[2];
    // Here one looks at the boat.
    this.me.yaw = this.me.aim = angleTo(this.me, BOAT);
    this.stand(this.friend, this.front(4, 1.2));
    this.stand(this.thief, { ...pierPoint(19, -0.6), y: 1.2 });
  }

  protected steps(): Step[] {
    const { me, friend, thief } = this;
    const w = this.game.world;
    const boat = { x: BOAT.x, y: 1.6, z: BOAT.z };
    return [
      {
        id: 'catch', say: `Traitor! Knock ${thief.name} down.`, help: `Close to ${thief.name}. Hit until ${thief.name} falls.`,
        begin: () => void (this.seen = this.now), done: () => thief.caught,
        sign: () => (thief.carry >= 0 ? this.above(thief, 'fist', 'Click', 1.6) : undefined),
      },
      {
        id: 'offer', say: `I made ${thief.name} an offer. Now you.`, help: 'Yes or no? Here it costs nothing.',
        begin: () => this.ask(),
        keep: () => {
          // No is an answer too. Here it only asks again.
          if (me.role === 'survivor' && me.deal === Deals.none && (this.silent += TICK) > 3) this.ask();
          if (me.deal === Deals.asked) me.dealTime = Math.max(OFFER_TIME * 0.6, me.dealTime - TICK);
        },
        done: () => me.role === 'traitor',
      },
      {
        // On the beach. At the boat the same key takes a part.
        id: 'tell', say: `Mine now. Tell him where ${friend.name} is.`, help: `Look at ${friend.name}. Then tell.`,
        begin: () => {
          me.trick = 0;
          me.deal = Deals.tell;
          this.sold = this.sales;
          // What the thief dropped is back in its place.
          for (const i of this.game.parts) if (i.holder === ON_GROUND) this.put(i, IN_BOAT);
        },
        keep: () => {
          if (this.told && this.hunt === 'away') Object.assign(friend, { hp: 3, safe: 0 }), this.after(friend);
          if (friend.hp < 3) this.go();
        },
        done: () => this.told && friend.hp < 3,
        sign: () => (this.told ? undefined : this.above(friend, 'whisper', 'KeyF', 20)),
      },
      {
        id: 'steal', say: 'Now take a part off the boat.', help: 'Stand at the boat. Then steal.',
        begin: () => { me.trick = 0; me.deal = Deals.steal; this.go(); },
        keep: () => this.mend(), done: () => this.carries(),
        sign: () => (this.carries() ? undefined : { at: boat, picture: 'snake', key: 'KeyF', reach: BOAT_REACH }),
      },
      {
        // Only what lies somewhere else is gone. Put back, it wants to be stolen again.
        id: 'lose', say: 'Throw it into the sea.', help: 'Throw it. Far.',
        begin: () => void (this.sea = { x: me.x + Math.sin(me.aim) * 6, y: 1.6, z: me.z + Math.cos(me.aim) * 6 }),
        keep: () => {
          if (w.items[this.loot].holder === IN_BOAT) me.trick = 0;
        },
        done: () => me.carry < 0 && w.items[this.loot].holder === ON_GROUND,
        sign: () => (this.carries() ? { at: this.sea, picture: 'toss', key: 'Click', reach: 99 } : { at: boat, picture: 'snake', key: 'KeyF', reach: BOAT_REACH }),
      },
    ];
  }

  private carries(): boolean {
    const { carry } = this.me;
    return carry >= 0 && isPart(this.game.world.items[carry]);
  }
  private get sales(): number {
    return this.game.weight.acts.filter((a) => a.what === 'told').length;
  }
  private get told(): boolean {
    return this.sales > this.sold;
  }

  protected keep(): void {
    super.keep();
    const { me } = this;
    if (this.free) {
      this.go();
      this.mend();
    }
    if ((this.step === 'steal' || this.step === 'lose') && this.carries()) this.loot = me.carry;
    // To confess is for the match. Whoever does it here is still in the lesson.
    if (me.role === 'survivor' && ['tell', 'steal', 'lose'].includes(this.step)) Object.assign(me, { role: 'traitor', deal: this.step === 'tell' ? Deals.tell : Deals.steal });
    if (me.food > 0) me.food = 0;
    if (me.trick > 3 && this.free) me.trick = 3;
  }
  private ask(): void {
    this.silent = 0;
    Object.assign(this.me, { deal: Deals.asked, dealTime: OFFER_TIME });
  }
  /** What nobody holds goes back into the boat. */
  private mend(): void {
    for (const i of this.game.parts) if (i.id !== this.loot && i.holder === ON_GROUND && (i.lost > 0 || (i.hot <= 0 && dist(i, this.me) > 4))) this.put(i, IN_BOAT);
  }

  protected act(p: Player, body: Body): void {
    const { me } = this;
    const o = body.orders;
    if (p !== this.thief) {
      super.act(p, body);
      // So close that one could confess to them, that sign would be larger than the one the lesson is about.
      const far = dist(p, me);
      if ((this.step === 'offer' || this.step === 'tell') && far < 6) {
        const away = this.apart(p);
        if (away) Object.assign(o, { to: away, stop: 0.6, run: far < 4 });
      }
      return;
    }
    if (this.step !== 'catch' || p.caught) {
      Object.assign(o, { to: clear(-46, 10), stop: 2, run: true });
      if (body.arrived() && dist(p, me) > 12) p.status = 'ghost';
      return;
    }
    if (p.carry < 0) {
      for (const i of this.game.parts) if (i.holder === ON_GROUND && (i.lost > 0 || i.hot <= 0)) this.put(i, IN_BOAT);
      Object.assign(o, { to: pierPoint(21, -0.4), stop: 0.6, run: true });
      // Seen while it happens, or it has not happened.
      if (body.arrived() && dist(me, BOAT) < 38 && this.now - this.seen > 1.5) {
        p.trick = 0;
        o.press.push('feed');
      }
      return;
    }
    // Far enough. Now they gloat.
    Object.assign(o, { to: clear(-4, 0), stop: 1.2, run: true });
    if (!body.arrived()) return;
    o.look = angleTo(p, me);
    if (Math.floor(this.now) !== Math.floor(this.now - TICK)) o.press.push('jump');
  }
  /** Open ground some way from you, on the side they are on. */
  private apart(p: Player): Vec2 | undefined {
    const { me } = this;
    const from = angleTo(me, p);
    for (const turn of [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.3, -2.3]) {
      const at = { x: me.x + Math.sin(from + turn) * 8, z: me.z + Math.cos(from + turn) * 8 };
      if (open(at) && clearLine(p, at)) return at;
    }
    return undefined;
  }
  protected mayLie(p: Player): boolean {
    return p === this.thief && p.status === 'ghost';
  }
}
export const deal = crewCard('deal', 'The offer', Deal, true);
