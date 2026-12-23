/** Rooms as a player sees them: through his own eyes, with his own lantern, on the spot he could stand on. See rooms.mjs. */
import { View } from '../src/render/view';
import { Game, type World } from '../src/sim/game';
import { physicsReady } from '../src/sim/physics';
import { SPOTS, PLACES, floorAt, landHeight, sizeFor } from '../src/sim/island';

const params = new URLSearchParams(location.search);
await physicsReady;
const game = new Game(['A', 'B', 'C', 'D'].map((name, look) => ({ name, bot: false, look })), 3, Number(params.get('map') ?? 7), undefined, sizeFor(4));
const view = new View(document.getElementById('c') as HTMLCanvasElement);
const all = game.world.players;
const me = all.findIndex((p) => p.role !== 'killer');
const him = all.findIndex((p) => p.role === 'killer');
const world: World = { ...game.world, phase: 'play', time: 300, players: all.map((p, i) => (i === me || i === him ? { ...p } : { ...p, status: 'escaped' as const, y: -60 })) };
await view.begin(world, me);
let time = 5;

export interface Look { kind: string; x: number; z: number; yaw?: number; pitch?: number; up?: number; third?: boolean; dark?: boolean; killer?: [number, number, number]; as?: boolean; n?: number }
/** Everything is measured from the middle of the building, as in landmarks.ts. Yaw 0 looks along its +z, which is out of the front door. */
const shot = (o: Look) => {
  const p = PLACES.find((q) => q.name === o.kind);
  const s = p && SPOTS.find((q) => q.kind === o.kind && q.blocks.length && Math.hypot(q.x - p.x, q.z - p.z) < 3);
  if (!s) return false;
  const at = (x: number, z: number, up = 0) => {
    const [sin, cos] = [Math.sin(s.turn), Math.cos(s.turn)];
    const q = { x: s.x + x * cos + z * sin, z: s.z - x * sin + z * cos };
    return { ...q, y: floorAt(q.x, q.z, Math.max(landHeight(q.x, q.z), s.y) + up + 0.3, 0.3).y };
  };
  const yaw = s.turn + (o.yaw ?? 0);
  const still = { vx: 0, vy: 0, vz: 0, grounded: true, status: 'up' as const, hiding: -1, limp: 0, stun: 0 };
  const eye = o.as ? him : me;
  Object.assign(world.players[eye], still, at(o.x, o.z, o.up), { yaw, aim: yaw, lantern: !o.dark });
  const other = eye === me ? him : me;
  if (o.killer) Object.assign(world.players[other], still, at(o.killer[0], o.killer[1], o.up), { yaw: s.turn + o.killer[2], aim: s.turn + o.killer[2] });
  else Object.assign(world.players[other], { y: -60, status: 'escaped' });
  for (let i = 0; i < (o.n ?? 40); i++) view.render(world, eye, { yaw, pitch: o.pitch ?? 0, first: !o.third }, 0.03, (time += 0.03));
  return { calls: view.stats.calls, triangles: view.stats.triangles };
};
Object.assign(window, { rooms: { shot, names: PLACES.map((p) => p.name), view, world } });
