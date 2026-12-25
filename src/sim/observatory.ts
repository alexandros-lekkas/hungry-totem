/**
 * The observatory: a round house under a dome. On its table lies the whole island, made of light, for as long as somebody turns the crank,
 * and on it walks the killer. Everybody who hides from him sees him on their own map meanwhile. The price: it whirs, a light stands over
 * the dome, and he can read as well as anybody where that comes from.
 *
 * `world.sky` is everything there is to know, sent as text whenever it changes.
 */
import { EDGE, TABLES, dist, type Vec2 } from './island';
import { ring, type Kind } from './landmarks';
import { CREAM, PLANK, STEEL, STONE, Site, WOOD, doorAt, windowAt } from './site';
import { HIMSELF } from './gimmick';
import type { Game, Player, World } from './game';
import { angleBetween } from './move';

/** The light burns until `lit`. It gets too hot after a while, and until `dead` nothing helps. */
export interface Sky { lit: number; dead: number }
/** Where the table stands. The crank is on its +z side. */
export interface Table extends Vec2 { y: number; turn: number }
export const TABLE = { r: 1.35, h: 0.95 };
/** How far from its middle the island lies on the table, for every metre outside, if it is to fill a round of this radius. Another island, another size. */
export const small = (radius: number): number => radius / (EDGE - 22);
/** How long it burns on after the last turn, how long it burns at most, and how long it takes to cool. */
export const AFTER = 6;
export const HOT = 24;
export const COOL = 20;

const [APOTHEM, HIGH, FLOOR] = [5.7, 3.7, 0.15];
const SIDE = 2 * APOTHEM * 0.41421356;
const PALE = '#c9c2ae';

export const OBSERVATORY: Kind = {
  name: 'Observatory', flat: 15,
  build(p, rng, front) {
    const s = new Site('Observatory', p.x, p.z, front);
    // Eight walls. Doors on two sides that face each other, windows people climb through on two more.
    for (let i = 0; i < 8; i++) s.in(0, 0, (i * Math.PI) / 4, () => {
      s.wall(0, APOTHEM, SIDE + 0.12, HIGH, PALE, false, i % 4 === 0 ? [doorAt(0, 2.5, 3)] : i % 4 === 2 ? [windowAt(0, 1.7, 1.1, 2.4)] : [], 0, 0.34);
      s.trim(0, HIGH - 0.24, APOTHEM, SIDE + 0.3, 0.26, 0.5, STEEL);
      if (i < 4) s.block(0, -0.35, 0, SIDE, 0.35 + FLOOR, APOTHEM * 2, STONE);
      // What holds the dome. Nobody sees it from below.
      if (i < 4) s.solid(0, HIGH, 0, SIDE, 1.4, APOTHEM * 2);
      if (i % 4 === 0) s.block(0, -0.6, APOTHEM + 0.8, 3, 0.62, 1.4, STONE);
    });
    s.room(0, 0, APOTHEM * 1.8, APOTHEM * 1.8, HIGH, 0.8);
    TABLES.push({ ...s.at(0, 0), y: s.y + FLOOR, turn: front });
    // Round enough to run round.
    s.solid(0, FLOOR, 0, 1.9, TABLE.h, 1.9);
    s.solid(0, FLOOR, 0, 1.9, TABLE.h, 1.9, Math.PI / 4);
    // Somebody worked here: a desk with papers, shelves, a ladder to nowhere.
    s.in(0, 0, Math.PI * 0.75, () => {
      s.table(0, APOTHEM - 0.85, 2, 0.8, 0, FLOOR);
      for (let i = 0; i < 4; i++) s.trim(-0.7 + i * 0.45, FLOOR + 0.8, APOTHEM - 0.9 + (rng() - 0.5) * 0.3, 0.32, 0.03, 0.42, CREAM, rng());
      s.chair(0.2, APOTHEM - 1.9, 2.8, FLOOR);
    });
    s.in(0, 0, -Math.PI * 0.75, () => {
      for (const y of [0.5, 1.2, 1.9]) s.trim(0, FLOOR + y, APOTHEM - 0.42, 2.4, 0.07, 0.4, PLANK);
      for (let i = 0; i < 15; i++) s.trim(-1 + (i % 5) * 0.45 + rng() * 0.12, FLOOR + 0.57 + Math.floor(i / 5) * 0.7, APOTHEM - 0.42, 0.12 + rng() * 0.16, 0.3 + rng() * 0.16, 0.26, ['#7a3b2e', '#4b6480', '#6b6a4a', CREAM][Math.floor(rng() * 4)]);
      s.solid(0, FLOOR, APOTHEM - 0.42, 2.4, 2.3, 0.4);
    });
    s.in(0, 0, Math.PI / 4, () => s.decor('locker', 0, APOTHEM - 0.75, 1, Math.PI, FLOOR));
    s.lamp(3.2, 2.6, -3.2, 5, 8);
    // Outside: a low wall of stones round a sundial, and a path of lamps.
    ring(7, 10.6, 0.5, (x, z, a, i) => i % 7 !== 3 && s.block(x, -0.2, z, 0.5, 0.9 + rng() * 0.3, 2.6, STONE, { turn: -a }));
    s.block(8.2, 0, 2.6, 0.7, 0.95, 0.7, STONE);
    s.trim(8.2, 0.95, 2.6, 0.95, 0.07, 0.95, '#b09a52');
    s.trim(8.2, 1, 2.6, 0.05, 0.36, 0.5, '#b09a52', 0.4);
    s.decor('barrel', -4.2, -7.4);
    for (const x of [-2.4, 2.4]) s.decor('lamp', x, 9.4, 1, Math.PI);
    s.loose('crate', 6.6, -4.4, 0.4);
    s.loose('keg', 5.7, -5.2, 0.4);
    s.block(-7.6, 0, 3.4, 2, 0.45, 0.6, WOOD, { turn: 0.5 });
  },
};

const ahead = (p: Player, o: Vec2) => Math.abs(angleBetween(p.aim, Math.atan2(o.x - p.x, o.z - p.z)));
/** At the table, and for one's own kind: he has no use for it. */
export const tableFor = (p: Player): Table | undefined => (p.role === 'killer' || p.status !== 'up' ? undefined
  : TABLES.find((t) => dist(t, p) < TABLE.r + 1.15 && Math.abs(p.y - t.y) < 1 && ahead(p, t) < 0.9));
export const burns = (w: Pick<World, 'sky' | 'time'>) => !!w.sky && w.time < w.sky.lit;
export const tooHot = (w: Pick<World, 'sky' | 'time'>) => !!w.sky && w.time < w.sky.dead;
/** Him, as long as the light shows him. In another's face, or under the ground, there is nobody to see. */
export function shown(w: Pick<World, 'sky' | 'time' | 'players' | 'phase'>): Player | undefined {
  if (!burns(w) || w.phase !== 'play') return undefined;
  return w.players.find((p) => p.role === 'killer' && p.guise === HIMSELF && p.hiding < 0 && !(p.under > 0));
}

/** The host's side. */
export class Watch {
  /** How long it has burned without a rest. */
  private heat = 0;
  constructor(private readonly game: Game) {}

  /** E held at the table. */
  hold(p: Player, before: number, dt: number): boolean {
    const t = tableFor(p);
    if (!t) return false;
    const w = this.game.world;
    const sky = (w.sky ??= { lit: 0, dead: 0 });
    // Told once a second is enough.
    if (tooHot(w) || (before > 0 && Math.floor(before + dt) === Math.floor(before))) return true;
    this.game.sound('newslide', t);
    sky.lit = w.time + AFTER;
    return true;
  }

  step(dt: number): void {
    const w = this.game.world;
    if (!w.sky) return;
    this.heat = burns(w) ? this.heat + dt : Math.max(0, this.heat - (dt * HOT) / COOL);
    if (this.heat < HOT || tooHot(w)) return;
    w.sky = { lit: 0, dead: w.time + COOL };
    this.game.sound('splash', TABLES[0]);
  }
}
