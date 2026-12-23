/** What the builders drew near a spot, each with its size. Run by what.mjs. */
import * as I from '../src/sim/island';
import { Clay } from '../src/render/clay';
import { makeBuildings } from '../src/render/buildings';
export function what(map: number, players: number, x: number, y: number, z: number, r: number) {
  I.buildIsland(map, I.sizeFor(players));
  const parts: any[] = [], own = Clay.prototype.geometry, made = new Map<object, [number, number, string][]>(); let inside = 0;
  for (const k of Object.getOwnPropertyNames(Clay.prototype)) {
    const d = Object.getOwnPropertyDescriptor(Clay.prototype, k)!;
    if (typeof d.value !== 'function' || ['constructor', 'at', 'in', 'part', 'geometry', 'mesh', 'pick', 'rand', 'paint'].includes(k)) continue;
    const real = d.value;
    (Clay.prototype as any)[k] = function (this: any, ...a: any[]) { if (inside) return real.apply(this, a); const by = new Error().stack!.split('\n')[2] ?? ''; inside++; const from = this.pos.length / 3; try { return real.apply(this, a); } finally { inside--; const l = made.get(this) ?? []; made.set(this, l); l.push([from, this.pos.length / 3, `${k} ${by.trim()}`]); } };
  }
  Clay.prototype.geometry = function (...a) { const g = own.apply(this, a); parts.push([g, made.get(this)]); return g; };
  for (const _ of makeBuildings());
  const out: any[] = [];
  for (const [g, list] of parts) { const P = g.attributes.position, C = g.attributes.color; for (const [a, b, by] of list ?? []) { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = a; i < b; i++) for (let k = 0; k < 3; k++) { const v = P.array[i * 3 + k]; lo[k] = Math.min(lo[k], v); hi[k] = Math.max(hi[k], v); } if ([x, y, z].every((v, k) => v > lo[k] - r && v < hi[k] + r)) out.push({ by, lo, hi, c: [0, 1, 2].map((k) => C.getComponent(a, k)) }); } }
  return out;
}
