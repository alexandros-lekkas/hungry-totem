/** Plants nobody can bump into: they close in on the campfire and the roads, and fill the dark between the trees. Drawn only, so the match knows nothing of them. */
import {
  BRIDGES, CAMP, DECOR, EDGE, GRID, LAVA, PLACES, ROADS, SPOTS, TRAILS, floorAt, isBlocked, landHeight, noise, pavedAt, smooth, thicket, type Decor,
} from '../sim/island';

export type Green = 'blades' | 'thick';
export type Planted = Omit<Decor, 'kind'> & { kind: Decor['kind'] | Green };

const luck = (x: number, z: number, n = 0) => {
  const v = Math.sin(x * 127.1 + z * 311.7 + n * 74.7) * 43758.5453;
  return v - Math.floor(v);
};

/** How far each square metre is from the middle of the nearest road, with a sign for the side. 9 is far away. */
export function* lanes(): Generator<void, Float32Array> {
  const near = new Float32Array(GRID * GRID).fill(9);
  const whose = new Uint8Array(GRID * GRID);
  for (const [k, line] of [...ROADS, ...TRAILS].entries()) for (let i = 1; i < line.length; i++) {
    if (i % 24 === 0) yield;
    const [a, b] = [line[i - 1], line[i]];
    const [dx, dz] = [b.x - a.x, b.z - a.z];
    const l = Math.hypot(dx, dz);
    if (l < 0.01) continue;
    const [mx, mz] = [(a.x + b.x) / 2, (a.z + b.z) / 2];
    for (let z = Math.ceil(mz - 4); z <= mz + 4; z++) for (let x = Math.ceil(mx - 4); x <= mx + 4; x++) {
      const at = (z + EDGE) * GRID + x + EDGE;
      const t = Math.min(1, Math.max(0, ((x - a.x) * dx + (z - a.z) * dz) / (l * l)));
      const d = Math.hypot(x - a.x - dx * t, z - a.z - dz * t);
      // Where a road runs along an older one, the older one keeps the ground.
      if (d >= Math.min(4, Math.abs(near[at]) - (whose[at] === k + 1 ? 1e-4 : 0.7))) continue;
      near[at] = (x - a.x) * dz - (z - a.z) * dx < 0 ? -d : d;
      whose[at] = k + 1;
    }
  }
  // Just outside, the same side as the neighbour, or a line would show where the two meet.
  yield;
  const edge: number[] = [];
  for (let at = GRID + 1; at < near.length - GRID - 1; at++) if (near[at] === 9 && [1, -1, GRID, -GRID, GRID + 1, GRID - 1, 1 - GRID, -1 - GRID].some((n) => near[at + n] < 0)) edge.push(at);
  for (const at of edge) near[at] = -9;
  return near;
}

/** The open ground at the fire: no circle, and wider where a road comes in. */
export const clearing = (x: number, z: number) => {
  const [dx, dz] = [x - CAMP.x, z - CAMP.z];
  const a = Math.atan2(dx, dz);
  return Math.hypot(dx, dz) / (5.9 + 1.0 * Math.sin(a * 2 + CAMP.x) + 0.7 * Math.sin(a * 5 + CAMP.z));
};

/** Where a road leaves the fire nothing tall may stand in the way, so its pale ground shows from the middle of the camp. */
function gates(): (x: number, z: number) => boolean {
  const at = [...ROADS, ...TRAILS].flatMap((line) => line.filter((p) => Math.hypot(p.x - CAMP.x, p.z - CAMP.z) < 21).filter((_, i) => i % 2 === 0));
  return (x, z) => at.some((p) => Math.hypot(p.x - x, p.z - z) < 3.6);
}

/** How far the longest leaves reach from the middle at size 1. */
const REACH: Record<string, number> = { thick: 2.2, blades: 1.65, fern: 1.65, flower: 1.25 };

/** How far a point is from the nearest house, up to 4 m. A house reaches from door to windows, or as far as its rooms. */
function houses(): (x: number, z: number) => number {
  const list = SPOTS.flatMap((s) => {
    if (s.gaps.length < 2 && !s.rooms.length) return [];
    const xs = [...s.gaps.map((g) => Math.abs(g.x)), ...s.rooms.map((r) => Math.abs(r.x) + r.w / 2)];
    const zs = [...s.gaps.map((g) => Math.abs(g.z)), ...s.rooms.map((r) => Math.abs(r.z) + r.d / 2)];
    return [{ x: s.x, z: s.z, sin: Math.sin(s.turn), cos: Math.cos(s.turn), w: Math.max(...xs), d: Math.max(...zs) }];
  });
  return (x, z) => {
    let near = 4;
    for (const h of list) {
      const [dx, dz] = [x - h.x, z - h.z];
      if (Math.abs(dx) + Math.abs(dz) > (h.w + h.d) * 1.42 + 6) continue;
      near = Math.min(near, Math.hypot(Math.max(0, Math.abs(dx * h.cos - dz * h.sin) - h.w), Math.max(0, Math.abs(dx * h.sin + dz * h.cos) - h.d)));
    }
    return near;
  };
}

/** A little at a time, so the page never stops for it. */
export function* dress(): Generator<void, Planted[]> {
  const out: Planted[] = [];
  const gate = gates();
  const house = houses();
  const cells = new Map<number, Planted[]>();
  const cell = (x: number, z: number) => Math.floor(x / 4 + 500) * 1024 + Math.floor(z / 4 + 500);
  const put = (kind: Planted['kind'], x: number, z: number, scale: number, turn: number, room: number): boolean => {
    const y = landHeight(x, z);
    if (y < 1.5 || pavedAt(x, z) > 0.62 || isBlocked(x, z)) return false;
    if (kind !== 'flower' && Math.hypot(x - CAMP.x, z - CAMP.z) < 24 && gate(x, z)) return false;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const o of cells.get(cell(x + i * 4, z + j * 4)) ?? []) if (Math.hypot(o.x - x, o.z - z) < room) return false;
    // Not up through a floor. Asked last, because it takes longest.
    if (floorAt(x, z, y, 0.4).y > y + 0.02) return false;
    // Nor through a wall: beside a house it is smaller, and right against it there is none.
    const most = house(x, z) / REACH[kind];
    if (most < scale * 0.45) return false;
    const item: Planted = { kind, x, y, z, scale: Math.min(scale, most), turn };
    out.push(item);
    const k = cell(x, z);
    const list = cells.get(k);
    if (list) list.push(item);
    else cells.set(k, [item]);
    return true;
  };
  // What already grows there keeps its room.
  for (const o of DECOR) if (['bush', 'fern', 'flower', 'rock', 'boulder', 'barrel', 'note', 'sign', 'lamp', 'torch', 'stump'].includes(o.kind)) {
    const k = cell(o.x, o.z);
    cells.set(k, [...(cells.get(k) ?? []), o]);
  }

  // Two red flowers stand at each way out of the camp, and none elsewhere round the fire: whoever is new sees where to go.
  for (const line of [...ROADS, ...TRAILS]) for (const way of [line, [...line].reverse()]) {
    if (Math.hypot(way[0].x - CAMP.x, way[0].z - CAMP.z) > 6) continue;
    const i = way.findIndex((p) => clearing(p.x, p.z) > 1.12);
    if (i < 1) continue;
    const [p, q] = [way[i], way[i - 1]];
    const l = Math.hypot(q.x - p.x, q.z - p.z) || 1;
    for (const side of [1, -1]) for (const off of [3.3, 3.7, 4.1]) if (put('flower', p.x + ((q.z - p.z) / l) * side * off, p.z - ((q.x - p.x) / l) * side * off, 1.05, p.x * 7 + side, 1)) break;
  }
  // The camp: low leaves in front, tall ones behind, in clumps with dark gaps between, and open where the roads leave.
  for (let j = -16; j <= 16; j++) for (let i = -16; i <= 16; i++) {
    const f = [0, 1, 2, 3, 4].map((n) => luck(CAMP.x + i, CAMP.z + j, n));
    const [x, z] = [CAMP.x + i + f[0] - 0.5, CAMP.z + j + f[1] - 0.5];
    const c = clearing(x, z);
    if (c < 1 || c > 2.4 || pavedAt(x, z) > 0.12) continue;
    const clump = smooth(noise(x / 3.4 + 60, z / 3.4) * 2.8 - 0.9);
    if (c < 1.22) { if (f[2] < 0.45 * clump) put(f[3] < 0.45 ? 'fern' : 'blades', x, z, 0.5 + 0.25 * f[4], f[4] * 40, 1); }
    else if (c < 1.55) { if (f[2] < 0.75 * clump) put(f[3] < 0.55 ? 'blades' : 'fern', x, z, 0.6 + 0.7 * clump * f[4], f[4] * 40, 1.25); }
    else if (f[2] < 0.12 + 0.43 * clump) put(f[3] < 0.6 ? 'thick' : 'blades', x, z, 1 + 0.35 * f[4], f[4] * 40, 1.7);
  }

  // Both sides of every road, in clumps with gaps between them.
  for (const [k, line] of [...ROADS, ...TRAILS].entries()) {
    const wide = k < ROADS.length ? 0 : -0.6;
    yield;
    for (let i = 3; i < line.length - 3; i++) {
      if (i % 40 === 0) yield;
      const [p, q] = [line[i], line[i + 1]];
      const l = Math.hypot(q.x - p.x, q.z - p.z) || 1;
      if (PLACES.some((o) => o.flat && Math.hypot(o.x - p.x, o.z - p.z) < (o === CAMP ? 9 : o.flat * 0.9)) || BRIDGES.some((b) => Math.hypot(b.x - p.x, b.z - p.z) < b.half + 3)) continue;
      if (LAVA && Math.hypot(LAVA.x - p.x, LAVA.z - p.z) < 38) continue;
      for (const side of [1, -1]) {
        const f = [0, 1, 2, 3, 4].map((n) => luck(p.x * 1.7, p.z * 1.3, n + side * 7));
        const at = (off: number) => [p.x + ((q.z - p.z) / l) * side * off, p.z - ((q.x - p.x) / l) * side * off] as const;
        const full = smooth(noise(p.x / 7 + side * 20, p.z / 7) * 2.6 - 0.55);
        if (f[0] < 0.62 * full + 0.1) {
          const [x, z] = at(1.95 + wide + f[1] * 1.1);
          put(f[2] < 0.42 ? 'fern' : 'blades', x, z, 0.5 + 0.4 * f[3], f[4] * 40, 1.05);
        }
        if (f[2] < 0.7 * full + 0.12) {
          const [x, z] = at(3.3 + wide + f[3] * 1.9);
          put(f[1] < 0.44 ? 'thick' : f[1] < 0.8 ? 'blades' : 'flower', x, z, 0.85 + 0.5 * f[4], f[0] * 40, 1.6);
        }
      }
    }
  }

  // Tall leaves close the view between the trunks of the deep jungle.
  for (let z = -EDGE + 36; z < EDGE - 36; z += 4.4) for (let x = -EDGE + 36; x < EDGE - 36; x += 4.4) {
    if (x === -EDGE + 36) yield;
    const f = [0, 1, 2].map((n) => luck(x, z, n + 30));
    const [px, pz] = [x + f[0] * 4, z + f[1] * 4];
    if (f[2] > 0.5 || thicket(px, pz) < 0.5 || pavedAt(px, pz) > 0.02 || PLACES.some((o) => Math.hypot(o.x - px, o.z - pz) < o.flat + 1)) continue;
    put('thick', px, pz, 0.95 + f[0] * 0.55, f[1] * 40, 2);
  }

  return out;
}
