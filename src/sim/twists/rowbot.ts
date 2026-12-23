/** What computer players make of the small boat: who is afraid enough pushes it out and sits in it; the killer sends it off empty. */
import type { Player } from '../game';
import { cos, sin } from '../exact';
import { dist, type Vec2 } from '../island';
import { angleBetween } from '../move';
import { angleTo, type Body } from '../botbody';
import type { Bots } from '../bots';
import { besides, climbing, lies, rowboatFor, spotOf, type Rowboat } from './rowboat';

export class RowFan {
  /** Whether they would leave the others, asked again whenever things get worse. */
  private keen?: boolean;
  private asked = '';
  private bored = 0;
  private since = 0;

  constructor(private bots: Bots, private p: Player, private body: Body, private greedy: number) {}

  private get boat(): Rowboat | undefined {
    const { twist, time } = this.bots.game.world;
    return twist?.name === 'rowboat' && lies(twist, time) ? twist : undefined;
  }

  wants(far = 130): boolean {
    const { p, bots, boat } = this;
    const { world } = bots.game;
    if (!boat || p.carry >= 0 || p.grip >= 0 || bots.now < this.bored || (p.role === 'killer' && boat.floats)) return false;
    const crew = world.players.filter((q) => q.role !== 'killer');
    const lost = crew.filter((q) => q.status !== 'up').length;
    const state = `${p.hp} ${lost}`;
    if (state !== this.asked) {
      this.asked = state;
      // One heart, or few friends left: then it looks better and better.
      const odds = p.role === 'killer' ? 0.45 : this.greedy * 0.35 + (p.hp === 1 ? 0.3 : 0) + (lost / crew.length) * 0.5;
      this.keen = bots.chance(odds);
    }
    return !!this.keen && dist(p, spotOf(boat, world.time)!) < far && (p.role === 'killer' || !bots.claimed('row0', p.id) || !bots.claimed('row1', p.id));
  }

  step(): boolean {
    const { p, bots, body, boat } = this;
    const { time } = bots.game.world;
    const o = body.orders;
    if (!boat || (p.role === 'killer' && boat.floats)) return false;
    this.since ||= bots.now;
    if (bots.now - this.since > 90) {
      this.since = 0;
      this.bored = bots.now + 60;
      return false;
    }
    const n = [0, 1].find((k) => !bots.claimed(`row${k}`, p.id));
    if (p.role !== 'killer') {
      if (n === undefined) return false;
      bots.claim(`row${n}`, p.id, 2);
    }
    const at = spotOf(boat, time)!;
    // Behind it, one on each side, where one stands on the sand and pushes.
    const [s, c] = [sin(boat.yaw), cos(boat.yaw)];
    const side = p.role === 'killer' ? 0 : n ? 0.6 : -0.6;
    const to: Vec2 = { x: at.x - s * 2.35 + c * side, z: at.z - c * 2.35 - s * side };
    o.look = angleTo(p, at);
    if (rowboatFor(boat, time, p) && Math.abs(angleBetween(p.aim, o.look)) < 1.2) o.use = !boat.floats || p.hold <= 0 || climbing(boat, time, p) > 0;
    o.to = to;
    o.stop = 0.35;
    o.run = dist(p, to) > 20 && p.stamina > 45;
    if (besides(boat, time, p) < 0.8) body.halt();
    return true;
  }

  over(): void {
    this.since = 0;
  }
}
