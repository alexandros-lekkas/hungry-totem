/** Four ways to stop him: coconut, fists, musket, keg. */
import { GONE, type Player } from '../game';
import { dist } from '../island';
import { angleTo, type Body } from '../botbody';
import { Crew, crewCard } from './crew';
import type { Step } from './chapter';

export class Stop extends Crew {
  readonly id = 'stop';
  private keg = -1;
  private empty = 0;

  protected steps(): Step[] {
    const w = this.game.world;
    this.keg = this.more('powderkeg');
    w.kegs = [{ prop: this.keg, lit: 0, end: 0, gone: 1 }];
    this.game.physics.drop(this.keg);
    w.props[this.keg].y = -90;
    const { hunter, me } = this;
    return [
      {
        id: 'coconut', say: 'Coconut. His head.', help: 'Look at him. Then throw.',
        begin: () => this.come(8), keep: () => this.feed(), done: () => this.fell,
        sign: () => (me.food > 0 ? hunter.limp > 0 ? undefined : this.above(hunter, 'toss', 'KeyF', 13, { badge: 'coconut' }) : this.nut()),
      },
      {
        id: 'fists', say: 'Now your fists. Five, quickly.', help: 'Close to him. Do not stop hitting.',
        begin: () => this.come(1.2), done: () => this.fell,
        sign: () => (hunter.limp > 0 ? undefined : this.above(hunter, 'fist', 'Click', 2.2)),
      },
      {
        id: 'gun', say: 'Musket. Aim at his chest.', help: 'Put the dot on his chest. Fire.', finger: 'Drag Fire to aim. Let go to shoot.',
        begin: () => this.come(9), keep: () => this.load(), done: () => this.fell && hunter.stun > 2,
        sign: () => {
          const gun = this.lying('musket');
          return gun ? this.on(gun, 'take', 'musket') : hunter.stun > 1 ? undefined : this.above(hunter, 'ball', 'Click', 22);
        },
      },
      {
        id: 'keg', say: 'Powder. Light it. Run!', help: 'Hold it until it hisses. Then run.',
        begin: () => {
          if (me.carry >= 0) this.put(w.items[me.carry], GONE);
          me.carry = -1;
          this.come(8, 14);
        },
        keep: () => this.powder(), done: () => this.fell && w.kegs![0].gone > 0,
        sign: () => {
          const k = w.kegs![0];
          const o = w.props[this.keg];
          return k.gone ? undefined : k.lit ? { at: this.front(9, 0), picture: 'run' } : this.on(o, 'spark', undefined, { hold: true, reach: 1.7 });
        },
      },
    ];
  }

  protected keep(): void {
    super.keep();
    if (this.me.limp <= 0) this.me.hp = 3;
    if (!this.free) return;
    // He keeps coming, and everything is there to try on him.
    this.feed();
    this.load();
    this.powder();
  }

  /** The friend looks on from the side, never between the two of you. */
  protected act(p: Player, body: Body): void {
    if (dist(p, this.me) > 14) return super.act(p, body);
    body.halt();
    body.orders.look = angleTo(p, this.hunt === 'away' ? this.me : this.hunter);
  }

  /** One ball is one try: nobody runs out of them here, and nobody has to stand still for it. */
  private load(): void {
    const gun = this.game.world.items.find((i) => i.kind === 'musket')!;
    if (gun.holder === GONE || gun.lost > 0 || (gun.holder < 0 && dist(gun, this.me) > 16)) this.place(gun, this.front(4, 1.6));
    if (gun.loaded) this.empty = this.now;
    else if (this.now - this.empty > 1.5) gun.loaded = true;
  }

  /** Between the two of you, so that running from it is running from him. */
  private powder(): void {
    const w = this.game.world;
    const k = w.kegs![0];
    const o = w.props[k.prop];
    if (k.gone ? w.time - k.gone < 3 || this.me.limp > 0 : k.lit || (o.y > -1 && dist(o, this.me) < 25)) return;
    Object.assign(k, { lit: 0, end: 0, gone: 0 });
    this.bring(k.prop, this.front(5, 1.4));
  }
}
export const stop = crewCard('stop', 'Stop him', Stop);
