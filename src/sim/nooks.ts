/** Small places without a name, between the landmarks, so that no walk is empty. Each tells a little story. */
import { cos, sin } from './exact';
import type { Vec2 } from './island';
import { hut, lowWall, ring } from './landmarks';
import { CREAM, PLANK, RED, STEEL, STONE, Site, WOOD, type Rng } from './site';

export interface Nook {
  kind: string;
  /** Radius of its clearing. */
  r: number;
  /** Where it belongs. Anywhere inland if not given. */
  on?: 'beach' | 'islet' | 'mesa';
  /** Huts come back several times on one island. */
  often?: boolean;
  /** The front, +z, faces the trail that leads here. */
  build(s: Site, rng: Rng, p: Vec2): void;
}

const GAP: [number, number] = [NaN, NaN];

export const NOOKS: Nook[] = [
  {
    kind: 'Hut', r: 6.5, often: true,
    build(s, rng, p) {
      hut('Hut', rng, p.x, p.z, s.turn, s.y);
      s.decor('barrel', 4.8, 2.2);
      s.decor('lamp', -4.4, 5, 1, 0.6);
      if (rng() < 0.6) s.loose('keg', -4.6, 1.6, 0.8);
    },
  },
  {
    kind: 'Rocks', r: 6, often: true,
    build(s, rng) {
      // Waist-high cover, to run circles round.
      const n = 4 + Math.floor(rng() * 2);
      ring(n, 3.7, rng() * 6, (x, z, a, i) => {
        s.decor(i % 3 === 1 ? 'stump' : 'rock', x, z, i % 3 === 1 ? 1.5 : 1.25 + rng() * 0.35, a);
        if (i % 2) s.decor('bush', x * 1.45, z * 1.45);
      });
      if (rng() < 0.5) s.decor('fallen', 0, 0, 0.72, rng() * 3);
      else { s.decor('bonfire', 0, 0, 0.5); s.lamp(0, 0.9, 0); }
      s.loose('log', 1.2, 1.6, 0.6);
    },
  },
  {
    kind: 'Plane', r: 8,
    build(s) {
      s.decor('plane', 0, -0.6, 1, 0.5);
      for (const [x, z, t] of [[-2.6, 3.4, 0.4], [-3.6, 4.6, 1.4], [0.4, 5.4, 2.2], [-4.4, 1.2, 0.2], [2.8, 5.6, 1]]) s.decor('suitcase', x, z, 0.85 + (t % 0.4), t);
      s.trim(-1.4, 0, 5.2, 0.5, 0.05, 0.35, RED, 0.5);
      s.trim(-3, 0, 2.2, 0.6, 0.05, 0.3, '#4b6480', 1.1);
      s.decor('bonfire', -4.6, -3, 0.5);
      s.lamp(-4.6, 0.9, -3);
      s.decor('bush', -5, 0);
      s.loose('crate', 2.6, 3.6, 0.5);
      s.loose('log', -3, -4.4, 0.5);
    },
  },
  {
    kind: 'Shrine', r: 5.5,
    build(s) {
      s.block(0, -0.3, -1, 3.4, 0.6, 3, STONE);
      s.block(0, 0.3, -1.2, 1.8, 0.4, 1.8, STONE);
      s.decor('idol', 0, -1.2, 1.15, 0, 0.7);
      for (const x of [-2.6, 2.6]) s.decor('torch', x, 0.8);
      s.decor('bones', 0.9, 0.1, 0.8, 0.4, 0.3);
      s.trim(-0.9, 0.3, 0, 0.36, 0.12, 0.36, CREAM);
      s.decor('pillar', -3.6, -3, 0.6);
      s.decor('pillar', 3.6, -3.2, 0.45);
      s.decor('bush', 4.4, 1.6);
    },
  },
  {
    kind: 'Camp', r: 5.5,
    build(s) {
      s.decor('tent', -2.4, -2.2, 1, 0.5);
      s.decor('bonfire', 0.8, 0.8, 0.6);
      s.lamp(0.8, 1, 0.8);
      s.block(0.8, 0, -1.2, 1.9, 0.4, 0.5, WOOD);
      s.chair(2.7, 0.9, -Math.PI / 2, 0);
      s.fallenChair(0.2, 2.8, 0.4, 0);
      s.decor('suitcase', -3.6, 0.8, 1, 0.4);
      s.loose('log', 3.2, -1.8, 0.5);
      s.decor('barrel', 3.8, -3);
    },
  },
  {
    kind: 'Graves', r: 6,
    build(s, rng) {
      for (let i = 0; i < 7; i++) s.decor('grave', -3 + (i % 4) * 2 + (rng() - 0.5) * 0.4, i < 4 ? -2.8 : 0.4, 0.85 + rng() * 0.35, (rng() - 0.5) * 0.4);
      // Dug for the next one.
      s.trim(3, -0.02, 1.4, 0.9, 0.06, 1.9, '#1d1712');
      s.block(4, -0.2, 1.4, 0.8, 0.6, 2, '#5a4632');
      s.after(() => s.block(4, 0.3, 1.8, 0.1, 1.4, 0.12, WOOD, { turn: 0.3 }));
      lowWall(s, [[-1.6, 4], [-5.2, 3.8], [-5.4, -1], GAP, [-5.2, -3.4], [-2, -5], [3.4, -4.9], [5.4, -2.4]]);
      s.decor('lamp', 1.6, 4, 1, 3);
      s.decor('dead', -4, 2.2, 0.8);
    },
  },
  {
    kind: 'Fallen Tree', r: 7,
    build(s, rng) {
      // Run along it, or hide behind it.
      s.decor('fallen', 0, 0, 1.15, 0.35);
      s.decor('stump', -5.4, 1.8, 1.3);
      s.decor('bush', 1.6, -2.4);
      for (let i = 0; i < 5; i++) s.decor('shroom', -3 + i * 1.3, 2.4 + (i % 2) * 0.9, 0.24 + rng() * 0.22);
      s.block(4.4, 0, 3.2, 0.5, 0.42, 1.6, WOOD, { turn: 0.5 });
      s.decor('lamp', 5.4, 3.6, 1, -2);
      s.loose('log', -2.4, -3, 0.5);
    },
  },
  {
    kind: 'Stones', r: 7,
    build(s, rng) {
      ring(8, 5.4, 0.39, (x, z, a, i) => s.block(x, -0.4, z, 0.8, 1.9 + ((i * 5) % 4) * 0.5, 1.4, STONE, { turn: -a + (rng() - 0.5) * 0.3 }));
      s.block(0, -0.2, 0, 2.2, 0.75, 1.4, '#8d9690', { turn: 0.4 });
      s.decor('bones', 0.2, 0, 0.9, 1, 0.55);
      s.decor('torch', 1.9, 1.2);
      s.decor('torch', -1.9, -1.2);
      s.decor('bush', -3, 3.2);
    },
  },
  {
    kind: 'Cart', r: 5.5,
    build(s) {
      s.decor('cart', -0.4, -0.8, 1.15, 0.7);
      s.loose('crate', 1.8, 0.4, 0.5);
      s.loose('crate', 2.4, -0.8, 0.5);
      s.loose('keg', -2.8, 1.4, 0.6);
      s.loose('ball', 0.8, 2.6, 0.6);
      s.decor('barrel', -3.4, -2);
      s.decor('lamp', 3.4, 1.8, 1, -2.4);
      s.trim(1, 0, 2, 0.6, 0.05, 0.4, CREAM, 0.6);
    },
  },
  {
    kind: 'Well', r: 6,
    build(s) {
      s.decor('well', 0, 0);
      s.wall(-3.6, -1, 5, 2.3, STONE, true, [windowAtLow(0.4)], -0.2, 0.6);
      s.wall(-1.2, -3.6, 4.4, 1.6, STONE, false, [], -0.2, 0.6);
      s.block(3.4, -0.2, -2, 0.6, 1.1, 2.4, STONE, { turn: 0.3 });
      s.decor('lamp', 2.4, 2.2, 1, -2.4);
      s.decor('bones', 1.7, -0.4, 0.8);
      s.decor('bush', -1.95, -1.85);
      s.loose('keg', 2, -3.4, 0.6);
    },
  },
  {
    kind: 'Arch', r: 6.5,
    build(s) {
      s.decor('arch', 0, 0.6);
      s.decor('pillar', -4.6, -1.4, 0.7);
      s.decor('pillar', 4.8, -2, 0.45);
      s.decor('torch', -3.4, 2.4);
      s.block(3.4, -0.3, -4, 3.4, 1.2, 0.8, STONE, { turn: 0.4 });
      s.block(-2.6, -0.3, -4.4, 2.6, 1.8, 0.8, STONE, { turn: -0.3 });
      s.decor('idol', 0.4, -4.8, 0.7);
      s.decor('barrel', 4.8, 2.4);
    },
  },
  {
    kind: 'Hammocks', r: 5.5,
    build(s) {
      s.decor('hammock', -1.4, -1.6, 1, 0.3);
      s.decor('hammock', 2, 1.4, 1, 1.4);
      s.table(-2.8, 1.8, 1, 1, 0.3, 0);
      s.decor('lamp', 0.2, 0.4, 1, 2);
      s.decor('suitcase', 3.8, -1.2, 1, 0.4);
      s.decor('barrel', -4, -2.8);
      s.loose('ball', -0.4, 3.4, 0.6);
    },
  },
  {
    kind: 'Stall', r: 5.5,
    build(s) {
      // Souvenirs. Every one of them looks a little like the big one.
      for (const x of [-2, 2]) for (const z of [-1.4, 1.2]) s.block(x, 0, z, 0.2, 2.7, 0.2, WOOD);
      s.roof(0, 2.6, -0.1, 5.2, 3.8, 1.1, RED);
      s.block(0, 0, 0.9, 3.6, 1, 0.7, PLANK);
      s.shelf(0, -1.2, 0, 0, 3, [STONE, '#776e62', STONE, CREAM]);
      for (const x of [-1.2, -0.3, 0.7]) s.trim(x, 1, 0.9, 0.24, 0.32, 0.22, STONE, x);
      s.lamp(0, 2.1, 0);
      s.decor('barrel', 3.4, -1);
      s.loose('crate', -3.2, 0.6, 0.5);
      s.loose('crate', -3.4, -0.6, 0.5);
    },
  },
  {
    kind: 'Pumps', r: 5.5,
    build(s) {
      s.block(-1.4, 0, -0.6, 2.2, 1.5, 1.6, STEEL);
      s.block(1, 0, -0.6, 2.6, 0.7, 0.7, STEEL);
      s.block(2.6, 0, -0.6, 0.8, 1.2, 0.8, RED);
      s.after(() => s.block(-1.4, 1.5, -0.6, 0.4, 1.1, 0.4, '#3b3f42'));
      s.lamp(-0.1, 1.5, 0.4);
      s.block(-3.6, 0, -2.8, 0.2, 1.4, 3, PLANK);
      s.block(1.4, 0, -3.8, 4, 1.4, 0.2, PLANK);
      s.decor('locker', 3.8, 1.6, 1, -1.2);
      s.loose('keg', -3, 1.8, 0.6);
      s.loose('keg', -2.2, 2.2, 0.6);
    },
  },
  {
    kind: 'Shack', r: 7, on: 'beach',
    build(s, rng, p) {
      hut('Shack', rng, p.x, p.z, s.turn, s.y);
      s.decor('rack', -5, 2.4, 1, 0.9);
      s.decor('rowboat', 5.2, 4.4, 1, 0.5);
      s.decor('lamp', -2.6, 5.4, 1, 0.4);
      s.loose('keg', 5, 0.4, 0.6);
      s.decor('barrel', 4.8, -1.4);
    },
  },
  {
    kind: 'Luggage', r: 6, on: 'beach',
    build(s) {
      for (const [x, z, t] of [[-1.4, 0.4, 0.3], [-0.2, 1.4, 1.2], [1.6, -0.4, 2], [0.4, -1.8, 0.6], [-2.8, -1.4, 1.7], [3, 1.6, 0.1]]) s.decor('suitcase', x, z, 0.85 + (t % 0.4), t);
      s.trim(0.9, 0, 0.6, 0.7, 0.05, 0.4, RED, 0.4);
      s.trim(-0.8, 0, -0.6, 0.6, 0.05, 0.4, '#4b6480', 1.3);
      s.decor('umbrella', 2.6, -2.2, 1, 0.4);
      s.decor('rowboat', -3.8, 1.8, 1, 0.9);
      s.decor('torch', 1.2, 3);
      s.decor('bush', 4.4, -0.4);
      s.loose('crate', -1.6, -3.2, 0.5);
    },
  },
  {
    kind: 'Boats', r: 6, on: 'beach',
    build(s) {
      s.decor('rowboat', -2.2, -0.6, 1, 0.3);
      s.decor('rowboat', 0.6, -1.4, 1, -0.2);
      s.decor('rack', 3.6, 0.8, 1, 1.2);
      s.block(-0.4, 0, 2.4, 1.6, 0.42, 0.5, PLANK, { turn: 0.3 });
      s.decor('lamp', 2, 3.2, 1, -2.6);
      s.decor('barrel', -4.2, 1.6);
      s.loose('log', 3.2, -2.8, 0.5);
      s.loose('keg', -3.4, -2.8, 0.6);
    },
  },
  {
    kind: 'Lookout', r: 8, on: 'mesa',
    build(s) {
      // A bench with a view, and a fire anyone can see from below.
      s.decor('bonfire', 0, 0, 0.8);
      s.lamp(0, 1.4, 0);
      s.block(0, 0, -3.4, 2.4, 0.42, 0.5, PLANK);
      s.after(() => s.block(0, 0.42, -3.18, 2.4, 0.5, 0.08, PLANK));
      s.block(-4.4, -0.3, -4.4, 3.4, 1.2, 0.7, STONE, { turn: 0.7 });
      s.block(4.4, -0.3, -4.4, 3.4, 1.2, 0.7, STONE, { turn: -0.7 });
      s.decor('tent', 5.2, 1.6, 1, -1.2);
      s.decor('sign', -3.4, 3.8, 1, 0.4);
      s.loose('log', 2.6, 1.4, 0.5);
      s.loose('crate', -4.4, 0, 0.5);
      s.decor('bush', -6, 2);
    },
  },
  {
    kind: 'Islet', r: 7, on: 'islet',
    build(s) {
      s.decor('idol', 0, -1, 1.3);
      s.block(0, -0.4, -1, 2, 0.5, 2, STONE);
      s.decor('torch', -1.8, 0.4);
      s.decor('grave', 2.6, -2.2, 1, 0.3);
      s.decor('grave', 3.6, -1, 1, 0.7);
      s.decor('palm', -4, -2.4, 1.1, 1);
      s.decor('palm', 4.4, 1.8, 1, 3);
      s.decor('palm', -2.6, -4.6, 0.9, 5);
      s.decor('rowboat', -3.6, 2.6, 1, 1);
      s.decor('bush', 1.2, -4.2);
      s.loose('crate', 2, 1.6, 0.5);
    },
  },
];

function windowAtLow(at: number) {
  return { at, width: 1.6, from: 0.95, to: 3 };
}

/** The way a spot on a circle faces outwards. */
export const facing = (a: number) => ({ x: sin(a), z: cos(a) });
