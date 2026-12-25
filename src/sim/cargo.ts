/**
 * The cargo ship, broken in two on the shore. A rope hangs on her bridge: one pull, and the steam begins to rise. Some seconds later her horn
 * goes over the whole island, and by then whoever pulled it can be far away. He hears where it comes from as well as anybody.
 *
 * `world.horn` is everything there is to know, sent as text whenever it changes.
 */
import { ROPES, dist, type Vec2 } from './island';
import type { Kind } from './landmarks';
import type { Game, Player, World } from './game';
import { angleBetween } from './move';
import { CREAM, PLANK, STEEL, Site, WOOD, doorAt, windowAt, type Gap } from './site';

/** When it blows, and until when there is no steam for another. */
export interface Horn { at: number; dead: number }
/** Where the rope hangs, and the way her bow points. */
export interface Rope extends Vec2 { y: number; turn: number }
/** In the bridge, from its middle. */
const ROPE = { x: 1.55, z: 1.35 };
/** Seconds from the pull to the horn: a good run away. How long it blows, and how long the boiler then needs. */
export const STEAM = 11;
export const BLOWS = 4.5;
export const REST = 45;

export const CARGO: Kind = {
  name: 'Cargo Ship', flat: 17, coast: 14,
  build(p, rng, out) {
    const s = new Site('Cargo Ship', p.x, p.z, out + 1.35);
    const [wide, deck] = [4.1, 3.3];
    const [HULL, DARK, HOUSE] = ['#9c4631', '#465158', '#e3d9c0'];
    /** One side of her: plates, the dark band under the rail, and round windows. */
    const side = (x: number, z: number, long: number, gaps: Gap[] = [], open?: [number, number]) => {
      s.wall(x, z, long, deck, HULL, true, gaps, -0.7, 0.3);
      // The rail, open where the plank arrives.
      const ends = open ? [[-long / 2, open[0]], [open[1], long / 2]] : [[-long / 2, long / 2]];
      for (const [a, b] of ends) s.block(x, deck, z + (a + b) / 2, 0.34, 0.9, b - a, DARK);
      s.trim(x, deck - 0.7, z, 0.34, 0.68, long, DARK);
      // The white line she used to float by.
      let from = -long / 2;
      for (const [a, b] of [...gaps.map((g) => [g.at - g.width / 2, g.at + g.width / 2]), [long / 2, 0]]) { s.trim(x, 0.62, z + (from + a) / 2, 0.33, 0.16, a - from, HOUSE); from = b; }
      for (let k = -long / 2 + 1.4; k < long / 2 - 0.8; k += 2.6) {
        if (gaps.some((g) => Math.abs(g.at - k) < g.width / 2 + 0.6)) continue;
        s.trim(x, 1.35, z + k, 0.38, 0.62, 0.62, STEEL);
        s.trim(x, 1.45, z + k, 0.42, 0.42, 0.42, '#1d1712');
      }
    };

    // The front half. Its sides meet at the stem. Somebody cut a door into the plates.
    side(-wide, 6, 8.4, [{ at: 1.2, width: 2.2, from: 0, to: 3.1 }]);
    side(wide, 6, 8.4, [], [-0.2, 2.2]);
    // Where she broke, torn ribs point into the crack.
    for (const k of [-1, 1]) s.after(() => s.solid(k * 4.18, -0.7, 1.5, 0.4, 3.3, 0.7));
    for (const k of [-1, 1]) s.in(k * wide * 0.5, 13.2, -k * 0.61, () => {
      s.block(0, -0.7, 0, 0.32, 3.8, 7.3, HULL);
      s.block(0, 3.1, 0, 0.36, 2.3, 7.4, DARK);
    });
    s.block(0, -0.7, 16.1, 0.5, 6.6, 0.5, DARK);
    for (const k of [-1, 1]) s.trim(k * 1.5, 2.6, 14.5, 0.3, 0.9, 0.5, STEEL, -k * 0.61);
    // Her deck, with the hatch open: one drops through it into the hold.
    s.block(-2.95, deck - 0.24, 6, 2, 0.24, 8.4, PLANK);
    s.block(2.95, deck - 0.24, 6, 2, 0.24, 8.4, PLANK);
    s.block(0, deck - 0.24, 3.1, 3.9, 0.24, 2.6, PLANK);
    s.block(0, deck - 0.24, 9.2, 3.9, 0.24, 2, PLANK);
    s.block(0, deck - 0.24, 11.5, 5.4, 0.24, 2.7, PLANK);
    s.block(0, deck - 0.24, 13.8, 2.6, 0.24, 2, PLANK);
    for (const x of [-1.95, 1.95]) s.trim(x, deck, 6.3, 0.14, 0.24, 3.8, STEEL);
    s.block(0, -0.3, 6, 7.9, 0.4, 8.4, PLANK);
    s.block(0, -0.3, 11.4, 5.2, 0.4, 2.4, PLANK);
    // Lamps along her: from the water one sees that this was a ship.
    s.lamp(0, deck + 2.6, 15.6, 7, 12);
    s.trim(0, deck + 1.9, 15.6, 0.14, 1.4, 0.14, STEEL);
    s.after(() => s.block(0, deck + 3.2, 15.6, 0.34, 0.4, 0.34, '#ffb45a'));
    // The hold: goods to run round and to hide behind.
    s.room(0, 6.4, 8, 9.2, 3, 0.8);
    const goods = ['#7d5a3c', '#8a6b45', '#4b6480', '#7a3b2e'];
    const paint = () => goods[Math.floor(rng() * goods.length)];
    s.block(1.5, 0, 6.4 + rng() * 0.6, 1.7, 1.5, 2.4, paint());
    s.block(1.6, 1.5, 6.3 + rng() * 0.5, 1.4, 1.1, 1.3, paint());
    s.block(-1.3, 0, 4 + rng() * 0.4, 1.5, 1.2, 1.5, paint());
    s.decor('locker', 3.4, 9.5, 1, -Math.PI / 2, 0);
    s.decor('barrel', -3.1, 9.6, 1, 0, 0);
    s.decor('barrel', 0.4, 11.4, 1, 0, 0);
    s.lamp(-0.4, 2.5, 9.6, 6, 8);
    s.trim(-0.4, 2.5, 9.6, 0.2, 0.3, 0.2, CREAM);
    // Up to the deck over a cargo plank that fell against her side.
    s.in(wide + 1.05, -1.1, -Math.PI / 2, () => s.stairs(0, 0, 11, 0.3, 0.64, 1.7, WOOD, 0, true));
    s.block(wide + 0.95, -0.3, 7, 1.9, deck + 0.3, 2.6, PLANK);
    // A crane over the hatch, bent.
    s.block(0, deck, 10.9, 0.5, 6.4, 0.5, STEEL);
    s.trim(0, deck + 5.2, 8.7, 0.3, 0.3, 5, STEEL);
    s.trim(0, deck + 2.6, 6.4, 0.07, 2.8, 0.07, '#1d1712');
    s.trim(0, deck + 1.9, 6.4, 1.3, 0.9, 1.3, WOOD, 0.4);

    // The back half has turned a little. One runs through the crack between them.
    s.in(-1.2, -9.2, 0.17, () => {
      side(-wide, 0, 11.4, [], [-5, -2.8]);
      for (const k of [-1, 1]) s.after(() => s.solid(k * 4.18, -0.7, 6, 0.4, 3.3, 0.7));
      // Her own gangway, on the other side than the plank.
      s.in(-wide - 1.05, 3.6, Math.PI / 2, () => s.stairs(0, 0, 11, 0.3, 0.64, 1.7, WOOD, 0, true));
      s.block(-wide - 0.95, -0.3, -3.9, 1.9, deck + 0.3, 2.4, PLANK);
      side(wide, 0, 11.4, [{ at: -2.6, width: 2.2, from: 0, to: 3.1 }]);
      s.wall(0, -5.7, wide * 2, 4.2, HULL, false, [], -0.7, 0.32);
      s.after(() => s.block(0, 0.6, -6, 0.3, 2.2, 0.9, STEEL));
      for (const a of [-0.8, 0.8]) s.after(() => s.block(0, 0.9, -6.1, 1.9, 0.4, 0.14, '#8a6a34', { turn: a * 0.2 }));
      s.block(0, deck - 0.24, 0, wide * 2, 0.24, 11.4, PLANK);
      s.block(0, -0.3, 0, 7.9, 0.4, 11.3, STEEL);
      s.room(0, 0, 8, 11.2, 3, 1);
      // The boiler, in the middle of the engine room.
      s.block(0, 0, -0.6, 2.1, 2, 3.6, '#4a4f50');
      for (const z of [-1.8, -0.6, 0.6]) s.trim(0, 0, z, 2.24, 2.08, 0.16, '#8a6a34');
      s.trim(0, 0.5, 1.24, 0.9, 0.7, 0.08, '#e2763a');
      s.lamp(0, 1, 2, 5, 6);
      s.decor('locker', -3.4, -4.6, 1, Math.PI / 2, 0);
      s.decor('barrel', 3.2, 3.6, 1, 0, 0);
      // The bridge: a white house with a door to the crack and one to either side of the deck.
      s.wall(0, 2.2, 4.6, 3.2, HOUSE, false, [doorAt(0, 2.4, 2.95)], deck, 0.2);
      s.wall(0, -2.4, 4.6, 3.2, HOUSE, false, [windowAt(0, 1.7, 1.1, 2.2)], deck, 0.2);
      for (const x of [-2.3, 2.3]) s.wall(x, -0.1, 4.8, 3.2, HOUSE, true, [doorAt(0, 2.4, 2.95)], deck, 0.2);
      s.block(0, deck + 3.2, -0.1, 5.4, 0.2, 5.4, DARK);
      s.room(0, -0.1, 4.4, 4.4, 3.1, 0.5, deck);
      s.cupboard(0, -1.95, 0, deck, 2.4, 0.95, PLANK);
      s.after(() => s.block(0, deck + 0.95, -1.5, 1, 1, 0.1, '#8a6a34'));
      s.lamp(0, deck + 2.6, 0, 8, 9);
      // The rope of her horn hangs in the corner of the bridge, in sight of all three doors.
      ROPES.push({ ...s.at(ROPE.x, ROPE.z), y: s.y + deck, turn: out + 1.35 + 0.17 });
      // Funnel and mast, black against the sky.
      s.block(0, deck, -4, 1.7, 5.6, 1.5, HULL);
      s.trim(0, deck + 4.5, -4, 1.84, 0.7, 1.64, CREAM);
      s.trim(0, deck + 5.4, -4, 1.9, 0.5, 1.7, DARK);
      s.trim(0, deck + 2.9, 1.6, 0.18, 5.4, 0.18, STEEL);
      s.trim(0, deck + 6.2, 1.6, 2.6, 0.12, 0.12, STEEL);
      s.trim(0, deck + 8.2, 1.6, 0.34, 0.4, 0.34, '#ff5a3c');
      s.lamp(0, deck + 8.4, 1.6, 9, 22);
    });
    // The cover of the hatch fell across the crack and joins the halves.
    s.block(-1.1, deck - 0.12, -0.7, 2.6, 0.2, 6.4, PLANK, { turn: 0.08 });

    // What spilled out, half sunk: low enough that the killer's arm reaches whoever stands on it.
    for (const [x, z, a] of [[8.6, -6.4, 0.5], [-10, 3.4, 1.2], [-11.4, -8.6, 2.5]] as const) {
      s.block(x, -0.2, z, 2.2, 1.4, 4, paint(), { turn: a + (rng() - 0.5) * 0.5 });
    }
    s.decor('barrel', 9.4, 1.4);
    s.decor('barrel', -7, 1.2);
    s.decor('suitcase', 6.8, -9, 1, 0.7);
    s.decor('rowboat', -7.6, 12, 1, 0.5);
    s.decor('torch', 6.4, -2.6);
    s.decor('torch', -6.2, -1.2);
    for (let i = 0; i < 4; i++) s.loose(i % 2 ? 'keg' : 'crate', 7.6 + rng() * 2, 3 + i * 1.8, 0.5);
    s.loose('crate', -2.4, 7.2, 0.5);
  },
};

export const ropeFor = (p: Player): Rope | undefined => (p.role === 'killer' || p.status !== 'up' ? undefined
  : ROPES.find((r) => dist(r, p) < 1.6 && Math.abs(p.y - r.y) < 1 && Math.abs(angleBetween(p.aim, Math.atan2(r.x - p.x, r.z - p.z))) < 0.9));
/** The steam rises: 0 to 1 until it blows. */
export const rising = (w: Pick<World, 'horn' | 'time'>): number => (w.horn && w.time < w.horn.at ? 1 - (w.horn.at - w.time) / STEAM : 0);
export const blows = (w: Pick<World, 'horn' | 'time'>): boolean => !!w.horn && w.time >= w.horn.at && w.time < w.horn.at + BLOWS;
export const spent = (w: Pick<World, 'horn' | 'time'>): boolean => !!w.horn && w.time < w.horn.dead;

/** The host's side. */
export class Whistle {
  private blown = 0;
  constructor(private readonly game: Game) {}

  /** E pressed at the rope. */
  tap(p: Player): boolean {
    const r = ropeFor(p);
    if (!r) return false;
    const w = this.game.world;
    if (spent(w)) return true;
    w.horn = { at: w.time + STEAM, dead: w.time + STEAM + REST };
    this.game.sound('pull', r);
    return true;
  }

  step(): void {
    const w = this.game.world;
    if (!w.horn || w.time < w.horn.at || this.blown === w.horn.at) return;
    this.blown = w.horn.at;
    // Loaded in the middle of it, it has been heard.
    if (!blows(w)) return;
    this.game.sound('foghorn', ROPES[0]);
    this.game.ping(ROPES[0], 'horn');
  }
}
