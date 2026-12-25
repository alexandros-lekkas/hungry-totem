/** What computer players make of the crate and the cake: go and see, open it, and then give it to the totem or eat it. */
import { ON_GROUND, type Item, type Player } from '../game';
import { dist, type Vec2 } from '../island';
import { angleBetween, reach } from '../move';
import { angleTo, type Body } from '../botbody';
import type { Bots } from '../bots';
import { twistOf } from '.';

export class CakeFan {
  /** Whether it wants to go at all. Made up once, when the thing is on its way down. */
  private keen?: boolean;
  /** Enough of it until then. */
  private bored = 0;
  private since = 0;

  constructor(private bots: Bots, private p: Player, private body: Body, private greedy: number) {}

  private get cake(): Item | undefined {
    return this.bots.game.world.items.find((i) => i.kind === 'cake');
  }

  /** Where the fun is: the crate, or the cake on the ground, or in my hands. */
  private goal(): { at: Vec2 & { y: number }; what: 'open' | 'take' | 'bring' } | undefined {
    const { p, bots, cake } = this;
    const { world, totem } = bots.game;
    const t = twistOf(world, 'drop');
    if (!t?.at || !cake) return undefined;
    if (cake.holder === p.id) {
      const holder = world.players[totem.holder];
      return totem.lost > 0 ? undefined : { at: holder ?? totem, what: 'bring' };
    }
    if (p.carry >= 0 || p.grip >= 0) return undefined;
    if (t.open < 1) return { at: t.at, what: 'open' };
    return cake.holder === ON_GROUND && cake.lost <= 0 ? { at: cake, what: 'take' } : undefined;
  }

  /** Is it worth going now? */
  wants(far = 125): boolean {
    const { p, bots } = this;
    const goal = this.goal();
    if (!goal || bots.now < this.bored) return false;
    if (goal.what === 'bring') return true;
    const d = dist(p, goal.at);
    this.keen ??= bots.chance((p.role === 'killer' ? 0.55 : 0.4 + this.greedy * 0.4 + (3 - p.hp) * 0.2));
    if (d > (this.keen ? far : 30)) return false;
    // Two are enough.
    return p.role === 'killer' || [0, 1].some((n) => !bots.claimed(`cake${n}`, p.id));
  }

  /** Returns false when it is over. */
  step(): boolean {
    const { p, bots, body } = this;
    const o = body.orders;
    const goal = this.goal();
    if (!goal) return false;
    if (!this.since) this.since = bots.now;
    if (bots.now - this.since > 75) {
      this.since = 0;
      this.bored = bots.now + 60;
      if (goal.what === 'bring') o.press.push('drop');
      return false;
    }
    if (p.role !== 'killer') {
      const mine = [0, 1].find((n) => !bots.claimed(`cake${n}`, p.id));
      if (mine === undefined && goal.what !== 'bring') return false;
      if (mine !== undefined) bots.claim(`cake${mine}`, p.id, 2);
      // Nobody is looking, or nobody else matters.
      if (goal.what === 'bring' && p.hp < 3 && (this.greedy > 0.8 || (p.hp === 1 && dist(p, goal.at) > 50))) {
        o.press.push('feed');
        return false;
      }
    }
    o.to = goal.at;
    o.stop = 1.55;
    o.run = dist(p, goal.at) > 20 && p.stamina > 45;
    if (reach(p, goal.at) > 1.85) return true;
    body.halt();
    o.look = angleTo(p, goal.at);
    if (Math.abs(angleBetween(p.aim, o.look)) > 0.6) return true;
    if (goal.what === 'open') o.use = true;
    else o.press.push('tapUse');
    return true;
  }

  over(): void {
    this.since = 0;
  }
}
