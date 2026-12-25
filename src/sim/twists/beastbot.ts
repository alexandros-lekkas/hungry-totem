/** How computer players behave around the sleeping beast: most go on tiptoe, some forget, and all jump out of its way. */
import type { Player } from '../game';
import { cos, sin } from '../exact';
import { dist } from '../island';
import type { Body } from '../botbody';
import type { Bots } from '../bots';
import { twistOf } from '.';
import { asleep, beastAt, inTheWay } from './beast';

export class BeastFan {
  private careful?: boolean;

  constructor(private bots: Bots, private p: Player, private body: Body) {}

  /** There is nothing to fetch here. */
  wants(): boolean {
    return false;
  }
  step(): boolean {
    return false;
  }
  over(): void { /* nothing */ }

  /** After it has made up its mind: how it goes there. */
  mind(): void {
    const { p, bots, body } = this;
    const { time } = bots.game.world;
    const twist = twistOf(bots.game.world, 'beast');
    const at = twist && beastAt(twist, time);
    if (!twist || !at || dist(p, at) > 28) return;
    const o = body.orders;
    if (inTheWay(twist, time, p)) {
      // Aside, to the nearer side.
      const [s, c] = [sin(twist.yaw), cos(twist.yaw)];
      const side = (p.x - at.x) * c - (p.z - at.z) * s >= 0 ? 1 : -1;
      if (bots.chance(0.3)) return;
      o.to = { x: p.x + c * side * 4, z: p.z - s * side * 4 };
      o.stop = 0.4;
      o.run = true;
      return;
    }
    this.careful ??= bots.chance(p.role === 'killer' ? 0.5 : 0.75);
    if ((asleep(twist) ? dist(p, at) < 11 && this.careful : dist(p, at) < 20) && !o.panic) o.run = false;
  }
}
