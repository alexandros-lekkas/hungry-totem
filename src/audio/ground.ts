/** What is under someone's feet, and what kind of place they are in. */
import { BLOCKS, DECOR, HIDING_SPOTS, LAVA, PLACES, STREAMS, alongPier, clamp, dist, landHeight, pavedAt, roofAt, PIER_SIZE, type Vec2 } from '../sim/island';
import { berthOf } from '../render/berth';

export type Ground = 'sand' | 'dirt' | 'grass' | 'planks' | 'stone' | 'water' | 'mud';
type Body = Vec2 & { y: number };

/** Stone is grey and pale. Everything else people build with here is wood. */
const stony = (color: string) => {
  const n = parseInt(color.slice(1), 16);
  const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255];
  return Math.max(r, g, b) - Math.min(r, g, b) < 40 || (r > 200 && g > 180);
};

/** 0 to 1: how much ground stands up around this spot. 1 is the floor of the ravine. */
export function walled(p: Vec2): number {
  let up = 0;
  for (let i = 0; i < 8; i++) up += landHeight(p.x + Math.sin(i * 0.785) * 16, p.z + Math.cos(i * 0.785) * 16);
  return clamp((up / 8 - landHeight(p.x, p.z) - 2) / 2.5, 0, 1);
}

/** How far the sea is, up to 45 metres, and which way. It feels its way out, so it works on any coast. */
export function sea(p: Vec2): { away: number; x: number; z: number } {
  if (landHeight(p.x, p.z) < 0) return { away: 0, x: 0, z: 0 };
  for (const r of [2, 4, 7, 11, 16, 22, 29, 37, 45]) {
    let [x, z, n] = [0, 0, 0];
    for (let i = 0; i < 12; i++) {
      const [sin, cos] = [Math.sin(i * 0.5236), Math.cos(i * 0.5236)];
      if (landHeight(p.x + sin * r, p.z + cos * r) < 0) { x += sin; z += cos; n++; }
    }
    if (n) return { away: r, x: x / n, z: z / n };
  }
  return { away: 60, x: 0, z: 0 };
}

/** What the wall is made of that somebody hangs from or pushes off: before the chest, or behind the back. */
export function wallOf(p: Body & { yaw: number }): 'planks' | 'stone' {
  for (const way of [0.75, -0.75]) {
    const [x, z] = [p.x + Math.sin(p.yaw) * way, p.z + Math.cos(p.yaw) * way];
    for (const b of BLOCKS) {
      const [dx, dz] = [x - b.x, z - b.z];
      if (Math.abs(dx) + Math.abs(dz) > b.hx + b.hz + 1 || Math.abs(b.y - p.y - 1) > b.hy + 1) continue;
      const [sin, cos] = [Math.sin(b.turn), Math.cos(b.turn)];
      if (Math.abs(dx * cos - dz * sin) < b.hx + 0.25 && Math.abs(dx * sin + dz * cos) < b.hz + 0.25) return stony(b.color) ? 'stone' : 'planks';
    }
  }
  return DECOR.some((d) => Math.abs(d.x - p.x) + Math.abs(d.z - p.z) < 3 * d.scale && ['rock', 'boulder', 'pillar', 'tiki'].includes(d.kind)) ? 'stone' : 'planks';
}

export function groundAt(p: Body): Ground {
  const land = landHeight(p.x, p.z);
  // The boat's own boards lie as low as the water.
  if (berthOf(p)) return 'planks';
  if (p.y < 0.12 && land < 0.05) return 'water';
  if (p.y < land + 0.12) {
    for (const s of STREAMS) for (const w of s) if (Math.abs(w.x - p.x) + Math.abs(w.z - p.z) < w.w * 0.8) return 'water';
  } else {
    const pier = alongPier(p);
    if (pier.out > -1 && pier.out < PIER_SIZE.length + 1 && Math.abs(pier.side) < PIER_SIZE.halfWidth + 0.4) return 'planks';
    for (const b of BLOCKS) {
      const dx = p.x - b.x;
      const dz = p.z - b.z;
      if (Math.abs(dx) + Math.abs(dz) > b.hx + b.hz + 1 || Math.abs(b.y + b.hy - p.y) > 0.25) continue;
      const [sin, cos] = [Math.sin(b.turn), Math.cos(b.turn)];
      if (Math.abs(dx * cos - dz * sin) < b.hx + 0.3 && Math.abs(dx * sin + dz * cos) < b.hz + 0.3) return stony(b.color) ? 'stone' : 'planks';
    }
    const on = DECOR.find((d) => Math.abs(d.x - p.x) + Math.abs(d.z - p.z) < 3 * d.scale && ['rock', 'boulder', 'pillar', 'tiki'].includes(d.kind));
    if (p.y > land + 0.3) return on ? 'stone' : 'planks';
  }
  const near = place(p);
  if (near.in > 0 && near.name === 'Swamp') return 'mud';
  if (near.name === 'Volcano' && near.away < 24) return 'stone';
  if (land < 1.35) return 'sand';
  return pavedAt(p.x, p.z) > 0.35 ? 'dirt' : 'grass';
}

/** The nearest named place, how far it is, and how much this spot belongs to it (0 to 1). */
export function place(p: Vec2): { name: string; x: number; z: number; away: number; in: number } {
  let best = PLACES[0];
  let least = Infinity;
  for (const q of PLACES) {
    const d = dist(p, q) - q.flat;
    if (d < least) { least = d; best = q; }
  }
  const away = dist(p, best);
  return { name: best.name, x: best.x, z: best.z, away, in: clamp(1 - (away - best.flat) / 16, 0, 1) };
}

/** 1 under a real roof, 0 under the sky. A branch or a doorway is not a roof, so it feels around a little. */
export function roofed(p: Body): number {
  let n = 0;
  for (const [x, z] of [[0, 0], [1.2, 0], [-1.2, 0], [0, 1.2], [0, -1.2]]) if (roofAt(p.x + x, p.z + z, p.y + 1.7, 0.3) < p.y + 8) n++;
  return n >= 4 ? 1 : 0;
}

/** Everything that burns, for the crackle of the nearest ones. */
export function fires(): (Vec2 & { y: number; big: number })[] {
  return DECOR.filter((d) => d.kind === 'torch' || d.kind === 'bonfire').map((d) => ({ x: d.x, z: d.z, y: d.y + (d.kind === 'torch' ? 1.8 : 0.4), big: d.kind === 'torch' ? 0.45 : 1 }));
}

export const lavaAt = () => LAVA;

/** Whether there is a hiding place here at all, and not only leaves. */
export const hides = (p: Vec2) => HIDING_SPOTS.some((h) => dist(h, p) < 3);

/** What you hear when someone gets into, or looks inside, the hiding place nearest to a point. */
export function hideKind(p: Vec2): 'bush' | 'tent' | 'locker' | 'barrel' {
  let best = 3;
  let kind = 'bush';
  for (const h of HIDING_SPOTS) { const d = dist(h, p); if (d < best) { best = d; kind = h.kind === 'perch' ? 'bush' : h.kind; } }
  return kind as 'bush';
}
