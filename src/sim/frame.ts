/** Trees that close in on the campfire and lean over the roads, where chance left the edge open. Planted last, so they move nothing else. */
import { atan2, cos, hypot, sin } from './exact';
import { BRIDGES, CAMP, DECOR, EDGE, HEIGHTS, GRID, LAVA, LOOSE, PLACES, ROADS, SOLIDS, SPARE, SPOTS, STREAMS, landHeight, pavedAt, type DecorKind, type Vec2 } from './island';
import { BODY, addDecor, type Rng } from './site';

/** The way to the moon as seen from the fire. It stays open. */
const MOON = 3.72;
const TALL: DecorKind[] = ['jungle', 'tree', 'palm', 'dead'];

export function* frame(rng: Rng): Generator<void> {
  const trees = DECOR.filter((o) => TALL.includes(o.kind)) as Vec2[];
  const steep = (p: Vec2) => hypot(landHeight(p.x + 1, p.z) - landHeight(p.x - 1, p.z), landHeight(p.x, p.z + 1) - landHeight(p.x, p.z - 1)) / 2;
  const put = (kind: DecorKind, p: Vec2, scale: number, turn: number, apart: number): void => {
    const r = BODY[kind]![0] * scale;
    if (Math.abs(p.x) > EDGE - 34 || Math.abs(p.z) > EDGE - 34 || HEIGHTS.length !== GRID * GRID) return;
    if (landHeight(p.x, p.z) < 1.6 || steep(p) > 0.4) return;
    if (trees.some((t) => hypot(t.x - p.x, t.z - p.z) < apart)) return;
    for (const d of [r + 0.7, r + 1.3]) for (let a = 0; a < 6.2; a += 0.8) if (pavedAt(p.x + sin(a) * d, p.z + cos(a) * d) > 0.3) return;
    if (SPOTS.some((s) => hypot(s.x - p.x, s.z - p.z) < 3) || SPARE.some((s) => hypot(s.x - p.x, s.z - p.z) < s.r + 2)) return;
    if (BRIDGES.some((b) => hypot(b.x - p.x, b.z - p.z) < b.half + 5) || STREAMS.some((l) => l.some((s) => hypot(s.x - p.x, s.z - p.z) < s.w / 2 + 4))) return;
    // The ways out of the camp stay wide open.
    if (hypot(p.x - CAMP.x, p.z - CAMP.z) < 22 && ROADS.some((l) => l.some((q) => hypot(q.x - p.x, q.z - p.z) < 5))) return;
    // Two people side by side still fit between any two things. There are thousands, so this comes last.
    if (SOLIDS.some((s) => hypot(s.x - p.x, s.z - p.z) < (s.r || hypot(s.hx, s.hz)) + r + 2.1)) return;
    trees.push(addDecor(kind, p.x, p.z, scale, turn));
  };

  const from = rng() * 6.28;
  for (let k = 0; k < 15; k++) {
    const a = from + (k / 15) * 6.2832 + (rng() - 0.5) * 0.2;
    const [r, size, roll, lean] = [9.4 + rng() * 3.4, rng(), rng(), rng()];
    let off = (a - MOON) % 6.2832;
    if (off > 3.1416) off -= 6.2832;
    if (Math.abs(off) < 0.3) continue;
    // Their low bough reaches in over the clearing.
    put(roll < 0.72 ? 'jungle' : 'palm', { x: CAMP.x + sin(a) * r, z: CAMP.z + cos(a) * r }, 0.78 + size * 0.34, a + 3.1416 + (lean - 0.5) * 0.8, 4.2);
  }

  // What somebody left behind, and somebody who never left.
  for (const [kind, size] of [['suitcase', 1], ['suitcase', 0.8], ['bones', 1]] as [DecorKind, number][]) for (let tries = 0; tries < 12; tries++) {
    const [a, r, turn] = [rng() * 6.28, (kind === 'bones' ? 6.6 : 4.9) + rng() * 0.8, rng() * 6.28];
    const [x, z] = [CAMP.x + sin(a) * r, CAMP.z + cos(a) * r];
    if (DECOR.some((o) => o.kind !== 'bonfire' && hypot(o.x - x, o.z - z) < 2) || LOOSE.some((o) => hypot(o.x - x, o.z - z) < 1.8)) continue;
    addDecor(kind, x, z, size, turn);
    break;
  }

  yield;
  // Here and there a dead tree beside the road looks like somebody who waits.
  for (const line of ROADS) for (let i = 16; i < line.length - 12; i += 24) {
    const [p, q] = [line[i], line[i + 1]];
    const l = hypot(q.x - p.x, q.z - p.z) || 1;
    const [side, far] = [rng() < 0.5 ? 1 : -1, 4.4 + rng() * 2.4];
    const [nx, nz] = [((q.z - p.z) / l) * side, ((p.x - q.x) / l) * side];
    if (hypot(CAMP.x - p.x, CAMP.z - p.z) > 24 && PLACES.every((o) => hypot(o.x - p.x, o.z - p.z) > o.flat + 9) && !(LAVA && hypot(LAVA.x - p.x, LAVA.z - p.z) < 40)) put('dead', { x: p.x + nx * far, z: p.z + nz * far }, 0.95 + rng() * 0.2, atan2(-nx, -nz), 2.4);
  }

  for (const line of ROADS) for (let i = 6; i < line.length - 6; i += 5) {
    if (i % 60 === 6) yield;
    const [p, q] = [line[i], line[i + 1]];
    const l = hypot(q.x - p.x, q.z - p.z) || 1;
    const [nx, nz] = [(q.z - p.z) / l, (p.x - q.x) / l];
    for (const side of [1, -1]) {
      const [far, size, roll, lean] = [4.2 + rng() * 1.6, rng(), rng(), rng()];
      const at = { x: p.x + nx * side * far, z: p.z + nz * side * far };
      if (PLACES.some((o) => hypot(o.x - at.x, o.z - at.z) < (o === CAMP ? 14 : o.flat + 7)) || (LAVA && hypot(LAVA.x - at.x, LAVA.z - at.z) < 40)) continue;
      put(roll < 0.62 ? 'jungle' : roll < 0.84 ? 'tree' : 'palm', at, 0.82 + size * 0.36, atan2(-nx * side, -nz * side) + (lean - 0.5) * 0.7, 6.5);
    }
  }

}
