/** Loose things that tumble around: their sizes, and what they are to someone walking into them. */
import { hypot } from './exact';
import { HEIGHTS, even, landHeight, type LooseKind, type Solid } from './island';

export type Quat = [x: number, y: number, z: number, w: number];
export const UPRIGHT: Quat = [0, 0, 0, 1];

export interface Prop {
  kind: LooseKind;
  x: number;
  y: number;
  z: number;
  q: Quat;
}

export const PROP_SIZE = {
  crate: { half: 0.45, mass: 8 },
  keg: { r: 0.4, half: 0.5, mass: 7 },
  ball: { r: 0.5, mass: 1.2 },
  log: { r: 0.28, half: 0.95, mass: 9 },
  /** Goes off (powder.ts). */
  powderkeg: { r: 0.36, half: 0.45, mass: 6 },
} as const;

/** A prop as upright shapes people can bump into and stand on. Balls just roll away. */
export function propSolid(p: Prop, id: number): Solid[] {
  if (p.kind === 'ball') return [];
  const [x, y, z, w] = p.q;
  // Where the prop's own up direction points now.
  const up = { x: 2 * (x * y - w * z), y: 1 - 2 * (x * x + z * z), z: 2 * (y * z + w * x) };
  const base = { x: p.x, z: p.z, r: 0, bounce: 0, id };
  if (p.kind === 'crate') {
    const a = { x: 1 - 2 * (y * y + z * z), z: 2 * (x * z - w * y) };
    const b = { x: 2 * (x * z + w * y), z: 1 - 2 * (x * x + y * y) };
    const flat = hypot(a.x, a.z) > hypot(b.x, b.z) ? a : b;
    const n = hypot(flat.x, flat.z) || 1;
    const h = PROP_SIZE.crate.half;
    return [{ ...base, y0: p.y - h, y1: p.y + h, hx: h, hz: h, cos: flat.x / n, sin: -flat.z / n }];
  }
  const { r, half } = PROP_SIZE[p.kind];
  if (Math.abs(up.y) > 0.75) return [{ ...base, r, y0: p.y - half, y1: p.y + half, hx: 0, hz: 0, sin: 0, cos: 1 }];
  const n = hypot(up.x, up.z) || 1;
  // Thin, so that it is stepped over. Up at your chest it is as thick as it looks, or you would press it into a wall.
  const lying = { hx: p.y - landHeight(p.x, p.z) > 0.8 ? r : r * 0.4, sin: up.x / n, cos: up.z / n };
  if (Math.abs(up.y) < 0.12) return [{ ...base, ...lying, y0: p.y - r, y1: p.y + r, hz: half }];
  // On a slope: three steps, or its low end would be an invisible bar in the air.
  return [-2, 0, 2].map((k) => {
    const t = (k * half) / 3;
    const y = p.y + t * up.y;
    return { ...base, ...lying, x: p.x + t * up.x, z: p.z + t * up.z, y0: y - r, y1: y + r, hz: (half * n) / 3 };
  });
}

/** What each prop was last time. Most of them lie still for the whole match. By number, because friends of the host get new props with all the news. */
const known: { kind: LooseKind; x: number; y: number; z: number; q: Quat; ground: unknown; solids: Solid[] }[] = [];
const alike = (a: Quat, b: Quat) => a === b || (a[0] === b[0] && a[1] === b[1] && a[2] === b[2] && a[3] === b[3]);

export function propSolids(props: Prop[]): Solid[] {
  const list: Solid[] = [];
  for (let id = 0; id < props.length; id++) {
    const p = props[id];
    let was = known[id];
    // How a log lies depends on the ground as well.
    if (!was || was.x !== p.x || was.y !== p.y || was.z !== p.z || !alike(was.q, p.q) || was.kind !== p.kind || was.ground !== HEIGHTS) {
      known[id] = was = { kind: p.kind, x: p.x, y: p.y, z: p.z, q: [...p.q], ground: HEIGHTS, solids: propSolid(p, id).map(even) };
    }
    for (const s of was.solids) list.push(s);
  }
  return list;
}

/** Where a prop hits people: a log all along its length. */
export function strikers(p: Prop): { x: number; y: number; z: number }[] {
  if (p.kind !== 'log') return [p];
  const [x, y, z, w] = p.q;
  const up = { x: 2 * (x * y - w * z), y: 1 - 2 * (x * x + z * z), z: 2 * (y * z + w * x) };
  return [-0.6, 0, 0.6].map((t) => ({ x: p.x + up.x * t, y: p.y + up.y * t, z: p.z + up.z * t }));
}
