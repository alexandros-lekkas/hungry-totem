/** The island without anyone on it, for quick pictures of buildings. See places.mjs. */
import * as THREE from 'three';
import { clayed } from '../src/render/clay';
import { View } from '../src/render/view';
import { Game, type World } from '../src/sim/game';
import { physicsReady } from '../src/sim/physics';
import { SPOTS, DECOR, PLACES, landHeight, sizeFor } from '../src/sim/island';

const params = new URLSearchParams(location.search);
const map = Number(params.get('map') ?? 7);
const size = sizeFor(4);
await physicsReady;
const game = new Game(['A', 'B', 'C', 'D'].map((name, look) => ({ name, bot: false, look })), 3, map, undefined, size);
const view = new View(document.getElementById('c') as HTMLCanvasElement);
// Nobody is there: one player stands far below, only to say which part of the island to draw.
const nobody = { ...game.world.players[0], y: -60, role: 'survivor', status: 'escaped' } as World['players'][number];
const world: World = { ...game.world, phase: 'play', time: 300, players: [nobody] };
await view.begin(world, 0);
let time = 5;
const draw = (n = 3) => { for (let i = 0; i < n; i++) view.render(world, 0, { yaw: 0, pitch: 0, first: false }, 0.016, (time += 0.016)); };
draw();
/** How far back to stand, how high, and where to look. */
const VIEWS: Record<string, [number, number, number]> = { 'old hotel': [30, 6, 4], circus: [25, 5, 4], lighthouse: [30, 5, 8.5], hospital: [23, 5.5, 2.5], shipwreck: [17, 4, 2.4], 'old dock': [17, 4, 0.5], volcano: [58, 6, 7], 'radio tower': [28, 5, 8], 'fishing village': [24, 9, 1.5] };
const shot = (name: string, o: { angle?: number; away?: number; up?: number; at?: number; fov?: number; dx?: number; dz?: number } = {}) => {
  const p = PLACES.find((q) => q.name.toLowerCase().includes(name));
  if (!p) return false;
  const usual = VIEWS[p.name.toLowerCase()] ?? [17, 4.5, 2.2];
  // 0 looks at the front of a building.
  const front = SPOTS.find((s) => s.kind === p.name && Math.hypot(s.x - p.x, s.z - p.z) < 3)?.turn ?? 0;
  const { angle: ask = 0.5, away = usual[0], up = usual[1], at = usual[2], fov = 55, dx = 0, dz = 0 } = o;
  const want = ask + front;
  const [x, z] = [p.x + dx, p.z + dz];
  const y = Math.max(0, landHeight(x, z));
  // Step aside when a tree is in the way.
  const spot = (a: number) => [x + Math.sin(a) * away, z + Math.cos(a) * away];
  const hidden = (a: number) => {
    const [fx, fz] = spot(a);
    return DECOR.reduce((n, d) => {
      if (!['palm', 'tree', 'jungle', 'dead'].includes(d.kind)) return n;
      const t = Math.max(0, Math.min(0.8, ((d.x - fx) * (x - fx) + (d.z - fz) * (z - fz)) / away ** 2));
      const r = Math.hypot(d.x - fx - (x - fx) * t, d.z - fz - (z - fz) * t);
      return n + Math.max(0, (d.kind === 'jungle' ? 6 : 4) - r);
    }, 0);
  };
  const angle = [0, 0.15, -0.15, 0.3, -0.3, 0.45, -0.45, 0.6, -0.6].map((k) => want + k).reduce((a, b) => (hidden(b) < hidden(a) - 0.5 ? b : a));
  const [fx, fz] = spot(angle);
  world.players = [{ ...nobody, x, z }];
  view.still = { from: [fx, Math.max(y + up, landHeight(fx, fz) + 0.4, 0.7), fz], to: [x, y + at, z], fov };
  const own: THREE.Object3D[] = [];
  (view as unknown as { scene: THREE.Scene }).scene.traverse((m) => { if ((m as THREE.Mesh).material === clayed && m.visible) own.push(m); });
  for (const m of own) m.visible = false;
  draw();
  const without = { ...view.stats };
  for (const m of own) m.visible = true;
  draw();
  return { ...view.stats, mine: `${view.stats.triangles - without.triangles} in ${view.stats.calls - without.calls} calls` };
};
Object.assign(window, { places: { shot, names: PLACES.map((p) => p.name) } });
