/** Dead, and still in it: throw things, frighten him, and come back. */
import type { Game, Player } from '../game';
import { dist } from '../island';
import { angleTo, type Body } from '../botbody';
import type { Bots } from '../bots';
import { Crew, crewCard } from './crew';
import type { Step } from './chapter';

export class Dead extends Crew {
  readonly id = 'dead';
  private crate = -1;

  constructor(game: Game, bots: Bots, pick: string | undefined, end: (done: boolean) => void) {
    super(game, bots, pick, end);
    this.slow = true;
    Object.assign(this.me, { status: 'ghost', hp: 0, trick: 0, lantern: false });
  }

  protected steps(): Step[] {
    const { me, friend, hunter } = this;
    this.crate = this.more('crate');
    // The real price: three frights near a friend.
    const boo = () => (me.trick > 0 || hunter.limp > 0 ? undefined : this.above(hunter, 'ghost', 'KeyF', 5));
    return [
      {
        id: 'hurl', say: 'Float to the crate. Throw it at him.', help: 'Beside the crate. Look at him.',
        begin: () => { this.come(9, 10); this.bring(this.crate, this.front(3.5, 1.6)); }, done: () => this.fell,
        sign: () => {
          const o = this.game.world.props[this.crate];
          return me.trick > 0 ? undefined : dist(o, me) > 3.5 ? { at: { x: o.x, y: o.y + 0.9, z: o.z }, picture: 'hurl' } : this.above(hunter, 'hurl', 'KeyF', 15);
        },
      },
      { id: 'boo', say: `Get close. Scare him near ${friend.name}.`, help: 'Right beside him. Boo.', begin: () => this.again(1), done: () => me.hp > 1, sign: boo },
      { id: 'rise', say: 'Once more, and you live.', help: `Beside him, near ${friend.name}. Boo.`, begin: () => this.again(2), done: () => me.status === 'up', sign: boo },
    ];
  }

  protected keep(): void {
    super.keep();
    const { me, friend } = this;
    if (friend.hp < 3 && friend.limp <= 0) friend.hp = 3;
    if (me.status !== 'ghost') return this.go();
    // Each step is one of the three. Whoever frightens him before it is asked for has not skipped any.
    if (this.step === 'hurl') {
      me.hp = Math.min(me.hp, 1);
      // A throw that misses costs no long wait here.
      me.trick = Math.min(me.trick, 2.5);
    }
    if (this.step === 'boo') me.hp = Math.min(me.hp, 2);
    const o = this.game.world.props[this.crate];
    // One to throw is always at hand, but not while it flies.
    if (me.trick <= 0 && (o.y < 0 || dist(o, me) > 9)) this.bring(this.crate, this.front(3.5, 1.6));
    if (dist(me, friend) > 35) this.stand(me, this.yard);
  }
  /** So many hearts are won. He goes for the friend, and you need not wait long before you can again. */
  private again(hearts: number): void {
    const { me } = this;
    me.hp = Math.max(me.hp, hearts);
    me.trick = Math.min(me.trick, 1.5);
    this.after(this.friend);
  }
  protected mayLie(p: Player): boolean {
    return p === this.me && !this.free;
  }
  protected act(p: Player, body: Body): void {
    if (this.me.status === 'up') return super.act(p, body);
    body.halt();
    body.orders.look = angleTo(p, this.hunter);
  }
}
export const dead = crewCard('dead', 'Dead, not out', Dead);
