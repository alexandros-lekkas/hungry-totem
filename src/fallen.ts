/** What somebody standing here would remember about the parts: that one has been found already, and where it fell if that was close by. */
import { ON_GROUND, isPart, type Player, type World } from './sim/game';
import { dist } from './sim/island';

/** Who is this near when a part falls sees where. */
export const NEAR = 25;

export class Fallen {
  private had: number[] = [];
  /** Parts that were in somebody's hands once. */
  readonly handled = new Set<number>();
  /** Parts I saw fall, and when. */
  readonly fell = new Map<number, number>();

  begin(): void {
    this.had = [];
    this.handled.clear();
    this.fell.clear();
  }

  update(world: Pick<World, 'items'>, p: Player, time: number): void {
    for (const i of world.items) {
      if (!isPart(i)) continue;
      const was = this.had[i.id];
      this.had[i.id] = i.holder;
      if (i.holder !== ON_GROUND) this.handled.add(i.id);
      if (i.holder !== ON_GROUND || i.lost > 0) this.fell.delete(i.id);
      else if (was !== undefined && was !== ON_GROUND && p.role !== 'killer' && dist(i, p) < NEAR) this.fell.set(i.id, time);
    }
  }
}
