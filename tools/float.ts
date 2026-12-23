/** Things that hang in the air or are sunk in the ground, and plants that come up through a floor. Run by float.mjs. */
import * as I from '../src/sim/island';
/** How wide each thing stands, in metres at scale 1. */
const FOOT: Record<string, number> = { barrel: 0.35, locker: 0.4, tent: 1.1, lamp: 0.1, torch: 0.1, pillar: 0.4, umbrella: 0.2, lounger: 0.7, rowboat: 1, trampoline: 1.3, sign: 0.1, suitcase: 0.3, grave: 0.3, idol: 0.3, cart: 0.8, plane: 1.5, rack: 1, dummy: 0.25, well: 0.8, palm: 0.2, tree: 0.3, jungle: 0.5, dead: 0.2, bush: 0.3, fern: 0.1, flower: 0.05, reeds: 0.1, rock: 0.4, boulder: 0.9, stump: 0.3, shroom: 0.1 };
const GREEN = new Set(['palm', 'tree', 'jungle', 'dead', 'bush', 'fern', 'flower', 'reeds', 'stump', 'shroom', 'rock', 'boulder']);
export interface Fault { what: string; x: number; y: number; z: number; how: number; at: string }
export function floats(map: number, players: number): Fault[] {
  I.buildIsland(map, I.sizeFor(players));
  const out: Fault[] = [];
  const place = (x: number, z: number) => { const s = [...I.SPOTS].sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))[0]; const [n, c] = [Math.sin(s.turn), Math.cos(s.turn)]; return Math.hypot(s.x - x, s.z - z) > 30 ? 'wild' : `${s.kind} ${((x - s.x) * c - (z - s.z) * n).toFixed(1)}, ${((x - s.x) * n + (z - s.z) * c).toFixed(1)}`; };
  // The top of what is solid right under a point, no higher than `y`.
  const under = (x: number, y: number, z: number, own?: { x: number; z: number }) => {
    let top = I.landHeight(x, z);
    for (const o of I.solidsAt(x, z)) {
      if (o.y1 > y + 0.12 || o.y1 <= top) continue;
      if (own && Math.abs(o.x - own.x) < 0.02 && Math.abs(o.z - own.z) < 0.02) continue;
      const [dx, dz] = [x - o.x, z - o.z];
      const flat = o.r ? Math.hypot(dx, dz) - o.r : Math.max(Math.abs(dx * o.cos - dz * o.sin) - o.hx, Math.abs(dx * o.sin + dz * o.cos) - o.hz);
      if (flat < 0.1) top = o.y1;
    }
    return top;
  };
  for (const d of I.DECOR) {
    const r = FOOT[d.kind];
    if (r === undefined) continue;
    const w = r * d.scale;
    const spots = [0, 1, 2, 3, 4, 5].map((i) => [d.x + Math.sin(i * 1.047 + d.turn) * w, d.z + Math.cos(i * 1.047 + d.turn) * w]);
    const gaps = [[d.x, d.z], ...spots].map(([x, z]) => d.y - under(x, d.y + 0.05, z, d));
    const sea = gaps.length && I.landHeight(d.x, d.z) < 0;
    if (sea) continue;
    const least = Math.min(...gaps), most = Math.max(...gaps);
    if (least > 0.06) out.push({ what: `${d.kind} floats`, x: d.x, y: d.y, z: d.z, how: least, at: place(d.x, d.z) });
    else if (!GREEN.has(d.kind) && most > 0.35 && d.kind !== 'plane') out.push({ what: `${d.kind} hangs over an edge`, x: d.x, y: d.y, z: d.z, how: most, at: place(d.x, d.z) });
    const land = I.landHeight(d.x, d.z);
    if (!GREEN.has(d.kind) && land - d.y > 0.2) out.push({ what: `${d.kind} is sunk`, x: d.x, y: d.y, z: d.z, how: land - d.y, at: place(d.x, d.z) });
    if (GREEN.has(d.kind)) {
      // A floor, step or block over its foot: it comes up through it.
      for (const o of I.solidsAt(d.x, d.z)) {
        if (o.x === d.x && o.z === d.z) continue;
        const [dx, dz] = [d.x - o.x, d.z - o.z];
        const flat = o.r ? Math.hypot(dx, dz) - o.r : Math.max(Math.abs(dx * o.cos - dz * o.sin) - o.hx, Math.abs(dx * o.sin + dz * o.cos) - o.hz);
        if (flat < -0.03 && o.y0 < d.y + 1.2 && o.y1 > d.y + 0.08) { out.push({ what: `${d.kind} through something solid`, x: d.x, y: d.y, z: d.z, how: Math.min(-flat, o.y1 - d.y), at: place(d.x, d.z) }); break; }
      }
    }
  }
  // Loose things as they start.
  for (const l of I.LOOSE) { const gap = l.y - under(l.x, l.y, l.z); if (gap > 1.1) out.push({ what: `${l.kind} dropped from high up`, x: l.x, y: l.y, z: l.z, how: gap, at: place(l.x, l.z) }); }
  // The ground through a floor inside a building.
  for (const s of I.SPOTS) for (const b of s.blocks) {
    if (b.hy > 0.35 || Math.min(b.hx, b.hz) < 0.8 || b.y > 1.2) continue;
    const [n, c, bn, bc] = [Math.sin(s.turn), Math.cos(s.turn), Math.sin(s.turn + b.turn), Math.cos(s.turn + b.turn)];
    let worst = 0, where = [0, 0];
    for (let u = -b.hx + 0.1; u < b.hx; u += 0.5) for (let v = -b.hz + 0.1; v < b.hz; v += 0.5) {
      const [x, z] = [s.x + b.x * c + b.z * n + u * bc + v * bn, s.z - b.x * n + b.z * c - u * bn + v * bc];
      const up = I.landHeight(x, z) - (s.y + b.y + b.hy);
      if (up > worst) { worst = up; where = [x, z]; }
    }
    if (worst > 0.03) out.push({ what: 'ground through a floor', x: where[0], y: s.y + b.y + b.hy, z: where[1], how: worst, at: place(where[0], where[1]) });
  }
  return out;
}
