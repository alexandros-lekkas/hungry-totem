/** Which prizes somebody has found tonight, for the big map, and the one line about a kind the first time you ever see one. All on this page: nobody is sent anything. */
import { did, knows } from './known';
import type { Player, World } from './sim/game';
import { clearLine, dist } from './sim/island';
import { FIXED, STANDS, stocked, type Prize, type PrizeKind } from './sim/prizes';

/** So near one knows what it is. */
const SEEN = 7;

/** Its name, and what it is good for: said once, ever. */
export const WORDS: Record<PrizeKind, string> = {
  flare: 'A flare. Everybody sees it. So does he.',
  monkey: 'A wind-up monkey. Set it down, and he comes.',
  walkie: 'Walkie-talkies. One for a friend. He hears them too.',
  umbrella: 'An umbrella. Open it and one blow bounces off.',
  rod: 'A fishing rod. It reels in friends, too.',
  suit: 'A barrel suit. Stand still, or hop downhill.',
  crackers: 'Firecrackers. Nobody hears your steps.',
  drink: 'An energy drink. Run now, hiccup later.',
  coin: 'A swap coin. Throw it and trade places.',
  hive: 'A bees\' nest. Throw it, then run.',
  cannon: 'A cannon. Climb in and fly.',
};

const sees = (q: Player, s: Prize): boolean => q.status === 'up' && dist(q, s) < SEEN && Math.abs(q.y - s.y) < 2.2 && clearLine({ x: q.x, z: q.z, y: q.y }, { x: s.x, z: s.z, y: s.y });

export class Found {
  private of: readonly Prize[] = [];
  private seen = new Set<Prize>();
  /** Taken from its stand by now. */
  private bare = new Set<Prize>();
  /** Not found tonight, but of a kind this player knows: such a place always has one. */
  private maybe = new Set<Prize>();

  /** Gives back a kind this player sees for the first time in their life. He finds his own, and is not told about the others'. */
  update(world: World, me: Player): PrizeKind | undefined {
    if (this.of !== STANDS) [this.of, this.seen, this.bare, this.maybe] = [STANDS, new Set(), new Set(), new Set()];
    let fresh: PrizeKind | undefined;
    if (world.phase === 'reveal') return fresh;
    const hunts = me.role === 'killer';
    for (const s of STANDS) {
      const there = stocked(world, s);
      // Not on this night at all, as in a duel.
      if (!there && !this.seen.has(s) && !world.items.some((i) => (i.kind as string) === s.kind)) continue;
      if (knows(`prize ${s.kind}`)) this.maybe.add(s);
      if (there) this.bare.delete(s); else this.bare.add(s);
      const mine = there && sees(me, s);
      if (!this.seen.has(s) && (mine || (!hunts && (!there || world.players.some((q) => q !== me && q.role !== 'killer' && sees(q, s)))))) this.seen.add(s);
      if (mine && !hunts && !knows(`prize ${s.kind}`)) fresh ??= s.kind;
    }
    return fresh;
  }

  told(kind: PrizeKind): void {
    did(`prize ${kind}`, true);
  }

  /** For the big map. `maybe`: known from other nights, not seen on this one. */
  signs(): { place: string; kind: PrizeKind; gone: boolean; maybe: boolean }[] {
    if (this.of !== STANDS) return [];
    return STANDS.filter((s) => this.seen.has(s) || this.maybe.has(s)).map((s) => ({ place: s.place, kind: s.kind, gone: this.seen.has(s) && this.bare.has(s) && !FIXED.includes(s.kind), maybe: !this.seen.has(s) }));
  }
}
