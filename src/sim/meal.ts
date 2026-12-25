/**
 * Feeding him to the totem. Whoever carries it reaches him while he lies on the floor: it leaps from their arms, swallows him,
 * and both come up again at the other end of the island (`Player.under`, bored.ts). The totem goes with him, so nobody does it twice
 * without fetching it from where he is, and he has smelt who did it. Pure logic.
 */
import { ON_GROUND, type Game, type Player, type World } from './game';
import { lookOut, spotFor } from './arrive';
import { MOVED, STANDS, gripped } from './bored';
import { cos, sin } from './exact';
import { masked } from './gimmick';
import { BOAT, PLACES, clearLine, dist, isBlocked, landHeight, type Vec2 } from './island';
import { canTouch, reach } from './move';

/** A lying man is long: his feet count too. */
const REACHES = 2.9;
/** It takes its time over him: his clock (`under`) runs so much slower until he is gone, or nobody sees where he went. */
export const CHEWS = 0.7;
/** So far from him it stands up. */
const AWAY = 1.25;

/** Whom the totem in this person's arms would swallow now. Never a killer with a borrowed face: that would tell on him. */
export function mealFor(w: World, p: Player): Player | undefined {
  if (p.role === 'killer' || p.status !== 'up' || p.hiding >= 0 || p.limp > 0 || w.items[p.carry]?.kind !== 'totem' || w.lesson || w.duel || w.phase !== 'play') return undefined;
  const k = lying(w);
  return k && reach(p, k) < REACHES && Math.abs(k.y - p.y) < 1.6 && canTouch(p, k) ? k : undefined;
}

/** From this near, in somebody's arms, it gapes at him and holds him down for so much longer, however he struggles. */
export const SMELLS = 7;
const PULL = 1.3;
export function pull(w: World, k: Player): number {
  const p = w.players[w.items.find((i) => i.kind === 'totem')!.holder];
  return p && p.role !== 'killer' && p.status === 'up' && k.role === 'killer' && !masked(k) && !w.lesson && dist(p, k) < SMELLS ? PULL : 0;
}

/** He lies there, and it is plain to see that it is him. */
export const lying = (w: World): Player | undefined => w.players.find((q) => q.role === 'killer' && q.status === 'up' && q.limp > 0 && !masked(q) && !gripped(q));

/** It is the totem that takes him, not the ground: it stands beside him, and nobody can lift it. */
export function swallowing(w: World): Player | undefined {
  const k = w.players.find((q) => q.role === 'killer');
  const t = w.items.find((i) => i.kind === 'totem');
  return k && t && k.under > 0 && k.under < MOVED && t.holder === ON_GROUND && t.hot > 0 && dist(k, t) < 2.2 ? k : undefined;
}

/** So far he has to come back, about twenty seconds. */
const AFAR = 100;

/** Where it spits him out: far from the boat and from everybody, and no two times the same. */
export function spitOut(w: World, k: Player, rng: () => number): { x: number; y: number; z: number; yaw: number } | undefined {
  const others = w.players.filter((p) => p !== k && (p.status === 'up' || p.status === 'down'));
  const lonely = (q: Vec2) => Math.min(dist(q, BOAT), dist(q, k), ...others.map((p) => dist(p, q) * 1.5));
  const off = (q: Vec2) => Math.abs(dist(q, k) - AFAR) + 3 * Math.max(0, 60 - lonely(q));
  const far = [...PLACES].map((q) => ({ q, d: off(q) })).sort((a, b) => a.d - b.d).slice(0, 3);
  const first = Math.floor(rng() * far.length);
  for (let i = 0; i < far.length; i++) {
    const s = spotFor(far[(first + i) % far.length].q, 6, rng);
    if (s) return { ...s, yaw: lookOut(s, BOAT) };
  }
  return undefined;
}

export class Meal {
  /** Who fed him, while it lasts, and whether both are over there already. */
  private by = -1;
  private there = false;

  constructor(private game: Game) {}

  /** E. True when it has him. */
  take(p: Player): boolean {
    const { game } = this;
    const w = game.world;
    const k = mealFor(w, p);
    if (!k) return false;
    const { totem } = game;
    // Aslant behind him: whoever feeds it looks into its mouth and past him. Where a wall is, beside him, and else where he lies.
    const from = Math.atan2(k.x - p.x, k.z - p.z);
    const at = [0.4, -0.4, 0, 1.5, -1.5].map((a) => ({ x: k.x + sin(from + a) * AWAY, z: k.z + cos(from + a) * AWAY }))
      .find((q) => !isBlocked(q.x, q.z) && clearLine(k, q) && Math.abs(landHeight(q.x, q.z) - landHeight(k.x, k.z)) < 0.6) ?? k;
    if (!game.swallow(k)) return false;
    p.carry = -1;
    p.cooldown = Math.max(p.cooldown, 0.4);
    game.setDown(totem, { x: at.x, y: Math.max(k.y, landHeight(at.x, at.z)), z: at.z }, MOVED / CHEWS + 0.3);
    game.sound('feast', totem);
    this.by = p.id;
    this.there = false;
    return true;
  }

  /** How fast his clock runs. */
  get pace(): number { return this.by >= 0 && !this.there ? CHEWS : 1; }

  /** Every tick: it comes up with him, and he has a name in his nose. */
  step(): void {
    if (this.by < 0) return;
    const { game } = this;
    const k = game.killer;
    const by = game.world.players[this.by];
    if (!k || k.under <= 0) return void (this.by = -1);
    if (!this.there && k.under >= MOVED) {
      this.there = true;
      const at = [0.6, -0.6, 1.4, -1.4, 2.4, -2.4].map((a) => ({ x: k.x + sin(k.yaw + a) * 1.7, z: k.z + cos(k.yaw + a) * 1.7 }))
        .find((q) => !isBlocked(q.x, q.z) && Math.abs(landHeight(q.x, q.z) - landHeight(k.x, k.z)) < 0.8) ?? k;
      game.setDown(game.totem, { ...at, y: Math.max(k.y, landHeight(at.x, at.z)) }, STANDS - MOVED);
    }
    if (k.under >= STANDS) {
      if (by.status === 'up') game.smell(by, 4);
      this.by = -1;
    }
  }
}
