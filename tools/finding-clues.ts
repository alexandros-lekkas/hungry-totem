import { clues } from '../src/sim/clues';
export const near = (w: any, p: any, ok: (q: any) => boolean): boolean => w.nests.some((n: any) => Math.hypot(n.x - p.x, n.z - p.z) < 75 && clues(n).some((m) => Math.abs(m.x - p.x) < 9 && Math.abs(m.z - p.z) < 9 && (n.went === undefined || m.kind === 'feet') && ok(m)));
