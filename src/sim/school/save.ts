/** Four ways to save somebody, yourself included. */
import { ON_GROUND, REACH, type Player } from '../game';
import { dist } from '../island';
import { angleTo, type Body } from '../botbody';
import { Crew, crewCard } from './crew';
import type { Step } from './chapter';

export class Save extends Crew {
  readonly id = 'save';
  /** What this step sets up has happened. */
  private sprung = false;

  protected steps(): Step[] {
    const { me, friend, game } = this;
    const fresh = () => void (this.sprung = false);
    return [
      {
        id: 'treat', say: `${friend.name} is hurt. Throw a coconut.`, help: `Look at ${friend.name}. Then throw.`,
        begin: () => void (friend.hp = 1), keep: () => this.feed(), done: () => friend.hp > 1,
        sign: () => (me.food > 0 ? this.above(friend, 'toss', 'KeyF', 10, { badge: 'heart' }) : this.nut()),
      },
      {
        id: 'trap', say: `A trap! Get ${friend.name} out.`, help: `Stand beside ${friend.name}.`,
        begin: fresh,
        keep: () => {
          if (!this.sprung) {
            this.sprung = true;
            friend.hp = 3;
            friend.snared = 3;
            game.events.push({ type: 'sound', name: 'snap', x: friend.x, z: friend.z });
          }
          // Alone it is over in three seconds. Here they wait for you.
          if (friend.snared > 0) friend.snared = 3;
        },
        done: () => this.sprung && friend.snared <= 0,
        sign: () => this.above(friend, 'take', 'KeyE', REACH, { badge: 'snare' }),
      },
      {
        id: 'lift', say: `When ${friend.name} falls, hold to help them up.`, help: `${friend.name} is down. Stay close and hold it.`,
        begin: () => { fresh(); this.wound(friend); },
        keep: () => this.struck(friend), done: () => this.sprung && friend.status === 'up',
        sign: () => (friend.status === 'down' ? this.above(friend, 'heart', 'KeyE', REACH, { hold: true }) : undefined),
      },
      {
        id: 'crawl', say: 'Crawl to the bandage.', help: 'You can crawl. The bandage.',
        begin: () => { fresh(); this.wound(me); },
        keep: () => {
          this.struck(me);
          if (me.status !== 'down' || me.limp > 0) return;
          const bandage = this.lying('bandage') ?? game.world.items.find((i) => i.kind === 'bandage')!;
          if (bandage.holder !== ON_GROUND || dist(bandage, me) > 9) this.place(bandage, this.front(3, 0));
        },
        done: () => this.sprung && me.status === 'up',
        sign: () => {
          const i = me.status === 'down' ? this.lying('bandage') : undefined;
          return i && this.on(i, 'heart', 'bandage');
        },
      },
      {
        id: 'feed', say: 'Feed me. I lie more when hungry.', help: 'Give me a coconut for a heart.',
        begin: () => void (me.hp = Math.min(me.hp, 2)),
        keep: () => {
          this.feed();
          const { totem } = game;
          if (totem.holder !== me.id && (totem.holder !== ON_GROUND || totem.lost > 0 || dist(totem, me) > 14)) this.place(totem, this.front(5, 0.8));
        },
        done: () => me.hp >= 3,
        sign: () => (me.food > 0 ? this.on(game.totem, 'totem', 'coconut') : this.nut()),
      },
    ];
  }

  protected keep(): void {
    super.keep();
    // Tired of being well? Another coconut is always there.
    if (this.free) this.feed();
  }
  protected mayLie(p: Player): boolean {
    return p === this.me ? this.step === 'crawl' : this.step === 'lift';
  }
  /** One heart left, and he is on his way. */
  private wound(p: Player): void {
    Object.assign(p, { hp: 1, safe: 0, food: 0 });
    this.after(p);
  }
  private struck(p: Player): void {
    if (p.status !== 'down' || this.sprung) return;
    this.sprung = true;
    this.go();
  }
  protected act(p: Player, body: Body): void {
    // Whoever waits for help stands still.
    if (!['treat', 'trap', 'lift'].includes(this.step)) return super.act(p, body);
    body.halt();
    body.orders.look = angleTo(p, this.me);
  }
}
export const save = crewCard('save', 'Save each other', Save);
