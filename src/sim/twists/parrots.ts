/**
 * A few dead trees, and one flock of parrots that sits in one of them. It remembers the last thing it heard there and says it
 * again: a scream, a lock, the engine. Whoever runs past, or makes a noise under it, sends it up; everybody hears that, and in
 * the next tree it tells what it heard in the last one. So it warns, it gives away, and it lies about where.
 * Only sounds of the game, never a voice.
 */
import { runs } from '../move';
import { ON_GROUND, type Game, type Player, type SoundName } from '../game';
import { cos, sin } from '../exact';
import { BOAT, DECOR, ROADS, SIZE, clearLine, dist, isBlocked, landHeight, type Solid, type Vec2 } from '../island';
import { roomy } from '../arrive';

export type Echo = Extract<SoundName, 'down' | 'yell' | 'hit' | 'engine' | 'unlock' | 'honk' | 'snap' | 'clang' | 'pull' | 'boo' | 'punch'>;
export interface Parrots {
  name: 'parrots';
  trees: (Vec2 & { yaw: number })[];
  /** The tree they sit in or fly to, the one they came from, and when they left that. */
  on: number;
  from: number;
  since: number;
  /** What they said last, and when. */
  says?: Echo;
  said?: number;
}
/** What the host alone knows. Plain, for save.ts. */
export interface Memory { heard?: Echo; when: number; next: number; met: number; /** Who has had them in sight. */ known?: number[] }
export const noMemory = (): Memory => ({ when: 0, next: 0, met: 0 });

const TREES = 8;
/** With nobody about they look for company. */
const BORED = 30;
/** So long into the night they go round and show themselves to everybody, a few seconds each. */
const ROUND = 120;
const SHOWN = 4;
export const TRUNK = 0.34;
/** Where they sit. */
export const CROWN = 5.2;
const FLY = 11;
/** How far they hear, and how long they remember. */
const EARS = 45;
const KEEPS = 100;
/** Worth telling, the more the better. */
const WORTH: Record<Echo, number> = { down: 6, yell: 5, engine: 5, hit: 4, unlock: 4, honk: 3, snap: 3, boo: 3, clang: 2, pull: 2, punch: 1 };

const round = (n: number) => Math.round(n * 10) / 10;
/** Seconds the way from tree to tree takes. */
export const flight = (t: Parrots): number => (t.from === t.on ? 0 : 1 + dist(t.trees[t.from], t.trees[t.on]) / FLY);
export const perched = (t: Parrots, time: number): boolean => t.trees.length > 0 && time >= t.since + flight(t);
/** Whoever does this is too much for them. */
export const scares = (tree: Vec2, p: Player): boolean =>
  p.status === 'up' && p.hiding < 0 && p.limp <= 0 && dist(p, tree) < (runs(p) ? 13 : p.speed > 1.8 ? 3.2 : 0);

export const parrotSolids = (t: Parrots): Solid[] =>
  t.trees.map(({ x, z }, i) => ({ x, z, y0: landHeight(x, z) - 0.5, y1: landHeight(x, z) + 4, r: TRUNK, hx: 0, hz: 0, cos: 1, sin: 0, bounce: 0, id: -20 - i }));

/** How many events of each batch have been listened to. */
const listened = new WeakMap<object, number>();

export class Flock {
  constructor(private game: Game, private t: Parrots, private dice: () => number, private m: Memory) {}

  step(): void {
    const { t, game, m } = this;
    const { world } = game;
    const { time } = world;
    if (!t.trees.length) {
      this.plant();
      t.since = m.met = Math.round(time * 100) / 100;
      // Away from where anybody woke: the first flight is heard on the whole island, and must not give one of them away.
      t.on = t.from = t.trees.length - 1;
      if (!t.trees.length) return;
    }
    const tree = t.trees[t.on];
    const fright = this.listen(tree);
    if (!perched(t, time)) return;
    if (time > t.since + flight(t) + 3 && (fright || world.players.some((p) => scares(tree, p)))) return this.burst();
    const known = (m.known ??= []);
    for (const p of world.players) if (!known.includes(p.id) && dist(p, tree) < 26 && clearLine(p, tree)) known.push(p.id);
    if (time > Math.max(t.since + flight(t), m.met) + BORED) return this.burst(false);
    if (time < ROUND && time > t.since + flight(t) + SHOWN && this.strangers.length) return this.burst(t.on === t.trees.length - 1 && t.since < 20);
    if (world.players.some((p) => p.status === 'up' && dist(p, tree) < 22)) m.met = time;
    if (!m.heard || time < m.next) return;
    if (time - m.when > KEEPS) {
      m.heard = undefined;
      return;
    }
    // More talkative with somebody below.
    const near = world.players.some((p) => p.status === 'up' && dist(p, tree) < 16);
    m.next = time + (near ? 7 : 15) + this.dice() * 3;
    Object.assign(t, { says: m.heard, said: Math.round(time * 10) / 10 });
    this.game.events.push({ type: 'sound', name: 'mimic', x: tree.x, z: tree.z });
  }

  private get strangers(): Player[] {
    return this.game.world.players.filter((p) => p.status === 'up' && !this.m.known?.includes(p.id));
  }

  private burst(alarm = true): void {
    const { t, m, dice } = this;
    const { world } = this.game;
    const { time } = world;
    const here = t.trees[t.on];
    // Only a fright is loud, so that it always means somebody. And the very first, which says what kind of night it is.
    if (alarm) this.game.events.push({ type: 'sound', name: 'burst', x: here.x, z: here.z });
    const others = t.trees.map((_, i) => i).filter((i) => i !== t.on);
    if (!others.length) return;
    t.from = t.on;
    // To where people are, and not after the one who sent them up. Now and then anywhere.
    const [stranger] = time < ROUND ? this.strangers : [];
    // Once each: some stand where no tree is near.
    if (stranger) m.known!.push(stranger.id);
    const crowd = stranger ? [stranger] : world.players.filter((p) => p.status === 'up' && dist(p, here) > 25);
    const lonely = (i: number) => Math.min(...crowd.map((p) => Math.abs(dist(p, t.trees[i]) - 14)), 200);
    t.on = time > ROUND && dice() < 0.2 ? others[Math.floor(dice() * others.length)] : others.reduce((a, b) => (lonely(b) < lonely(a) ? b : a));
    t.since = Math.round(time * 100) / 100;
    // The first thing they do over there.
    m.next = t.since + flight(t) + 1.2;
  }

  /** Remembers what is worth it. True when it was right under them. */
  private listen(tree: Vec2): boolean {
    const { game: { world, events }, m, t } = this;
    const sitting = perched(t, world.time);
    let fright = false;
    const n = listened.get(events) ?? 0;
    for (let i = Math.min(n, events.length); i < events.length; i++) {
      const e = events[i];
      const worth = e.type === 'sound' ? WORTH[e.name as Echo] : undefined;
      if (e.type !== 'sound' || !sitting) continue;
      const d = dist(e, tree);
      if (d < 7 && (worth || e.name === 'bounce' || e.name === 'thud')) fright = true;
      if (!worth || d > EARS || (m.heard && world.time - m.when < 25 && worth < WORTH[m.heard])) continue;
      m.heard = e.name as Echo;
      m.when = world.time;
      // Not at once: it would only be an echo.
      m.next = Math.max(m.next, world.time + 5);
    }
    listened.set(events, events.length);
    return fright;
  }

  /** Dead trees in the open, far from each other, where people come by. */
  private plant(): void {
    const { t, game } = this;
    const goals = game.world.items.filter((i) => i.holder === ON_GROUND);
    const spots: { x: number; z: number; score: number }[] = [];
    const stands = (s: Vec2) => {
      const y = landHeight(s.x, s.z);
      return !(y < 0.8 || dist(s, BOAT) < 30 || isBlocked(s.x, s.z) || DECOR.some((o) => dist(o, s) < 2.2 * Math.max(1, o.scale)) || game.world.players.some((p) => dist(p, s) < 4) || goals.some((o) => dist(o, s) < 3) || !roomy({ ...s, y }, 0.35));
    };
    for (let i = 0; i < 260; i++) {
      const a = this.dice() * Math.PI * 2;
      const r = Math.sqrt(this.dice()) * SIZE;
      const s = { x: round(cos(a) * r), z: round(sin(a) * r) };
      if (!stands(s)) continue;
      const road = ROADS.flat().reduce((n, o) => Math.min(n, dist(o, s)), 99);
      spots.push({ ...s, score: goals.filter((o) => dist(o, s) < 26).length + (road > 3.5 && road < 12 ? 3 : 0) });
    }
    // One before each of them, where they look as the night begins. Then the liveliest spot, and again and again the best one far from those there are. No ties by luck: the first wins.
    for (const p of game.world.players) {
      if (p.role === 'killer' || t.trees.length >= TREES - 2) continue;
      for (let i = 0; i < 60; i++) {
        const [a, r] = [p.yaw + (this.dice() - 0.5) * (0.8 + i * 0.05), 9 + this.dice() * 11];
        const s = { x: round(p.x + sin(a) * r), z: round(p.z + cos(a) * r) };
        if (t.trees.some((o) => dist(o, s) < 22) || !stands(s) || !clearLine(p, s)) continue;
        t.trees.push({ ...s, yaw: Math.round(this.dice() * 628) / 100 });
        break;
      }
    }
    for (const apart of [45, 35]) {
      while (t.trees.length < TREES) {
        const free = spots.filter((s) => t.trees.every((o) => dist(o, s) > apart));
        if (!free.length) break;
        const { x, z } = free.reduce((best, s) => (s.score > best.score ? s : best));
        t.trees.push({ x, z, yaw: Math.round(this.dice() * 628) / 100 });
      }
    }
  }
}
