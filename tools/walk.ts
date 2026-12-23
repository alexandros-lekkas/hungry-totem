/** The whole island without a match, one still picture at a time, for nature.html?walk=<scene>&map=7. Much lighter than playing. */
import * as THREE from 'three';
import { CAMP, DECOR, LAMPS, PLACES, buildIsland, isBlocked, landHeight, pavedAt, sizeFor, type Decor } from '../src/sim/island';
import type { World } from '../src/sim/game';
import { MOON_WAY } from '../src/render/mist';
import { tilesReady } from '../src/render/tiles';
import { View } from '../src/render/view';

interface Shot { x: number; z: number; yaw: number; pitch?: number; up?: number; fov?: number; lamp?: boolean }

const facing = (from: { x: number; z: number }, to: { x: number; z: number }) => Math.atan2(to.x - from.x, to.z - from.z);
const place = (name: string) => PLACES.find((p) => p.name.toLowerCase().includes(name))!;
function open(x: number, z: number, room: number) {
  for (let r = 0; r < 60; r += 1.5) for (let a = 0; a < 6.28; a += 0.4) {
    const [px, pz] = [x + Math.sin(a) * r, z + Math.cos(a) * r];
    if (landHeight(px, pz) > 0.7 && !isBlocked(px, pz) && DECOR.every((d) => Math.hypot(d.x - px, d.z - pz) > room)) return { x: px, z: pz };
  }
  return { x, z };
}
const steep = (d: Decor) => Math.abs(landHeight(d.x + 3, d.z) - landHeight(d.x - 3, d.z)) + Math.abs(landHeight(d.x, d.z + 3) - landHeight(d.x, d.z - 3)) + (d.y < 2 ? 9 : 0);
const near = (d: Decor, away: number, turn = 0): Shot => {
  const o = open(d.x + Math.sin(d.turn) * away, d.z + Math.cos(d.turn) * away, 1.6);
  return { ...o, yaw: facing(o, d) + turn };
};
const shots: Record<string, () => Shot> = {
  camp: () => ({ x: CAMP.x + 5, z: CAMP.z + 5, yaw: -2.36 }),
  // Beside the fire, looking out in four directions: is there a way to go?
  ...Object.fromEntries([0, 1, 2, 3].map((k) => [`out${'abcd'[k]}`, () => ({ x: CAMP.x + Math.sin(k * 1.5708 + 0.4) * 2.6, z: CAMP.z + Math.cos(k * 1.5708 + 0.4) * 2.6, yaw: k * 1.5708 + 0.4 })])),
  // From the other side of the fire, and with your back to it.
  camp2: () => ({ x: CAMP.x - 6, z: CAMP.z + 4, yaw: 2.16 }),
  leave: () => ({ x: CAMP.x + 2, z: CAMP.z - 2, yaw: 2.2 }),
  // Lying on the ground among the plants.
  down: () => ({ ...near(DECOR.filter((d) => d.kind === 'flower')[6], 1.1), pitch: 0, up: 0.55, lamp: false }),
  jungle: () => near(DECOR.filter((d) => d.kind === 'jungle')[4], 3, 0.3),
  // On a road, looking along it.
  way: () => { for (let r = 20; r < 90; r += 2) for (let a = 0; a < 6.28; a += 0.1) { const [x, z] = [CAMP.x + Math.sin(a) * r, CAMP.z + Math.cos(a) * r]; if (pavedAt(x, z) > 0.95 && r > 30 && !isBlocked(x, z)) { let best = 0, yaw = 0; for (let w = 0; w < 6.28; w += 0.1) { let n = 0; for (let k = 2; k < 22; k += 2) n += pavedAt(x + Math.sin(w) * k, z + Math.cos(w) * k); if (n > best) [best, yaw] = [n, w]; } return { x, z, yaw, pitch: 0.12 }; } } return { x: 0, z: 0, yaw: 0 }; },
  road: () => { const a = place('lighthouse'); const o = open((a.x + CAMP.x) / 2, (a.z + CAMP.z) / 2, 2.5); return { ...o, yaw: facing(o, CAMP) }; },
  moon: () => ({ x: CAMP.x + 8, z: CAMP.z + 12.2, yaw: Math.atan2(-0.5, -0.76), pitch: -0.12, up: 2, fov: 65, lamp: false }),
  lighthouse: () => { const p = place('lighthouse'); return { x: p.x + Math.sin(0.5) * 15, z: p.z + Math.cos(0.5) * 15, yaw: 0.5 + Math.PI, up: 2.2 }; },
  swamp: () => { const p = place('swamp'); return { x: p.x + Math.sin(0.5) * 15, z: p.z + Math.cos(0.5) * 15, yaw: 0.5 + Math.PI, up: 2.2 }; },
  vista: () => ({ x: Math.sin(0.8) * 62, z: Math.cos(0.8) * 62, yaw: 0.8 + Math.PI, pitch: 0.3, up: 24, fov: 55, lamp: false }),
  up: () => ({ ...near(DECOR.filter((d) => d.kind === 'jungle')[2], 3.5), pitch: -0.75 }),
  flower: () => ({ ...near(DECOR.filter((d) => d.kind === 'flower')[6], 2.5), pitch: 0.3, up: 1.7 }),
  rock: () => near(DECOR.filter((d) => d.kind === 'boulder').sort((a, b) => steep(a) - steep(b))[0], 4.8),
  palm: () => near(DECOR.filter((d) => d.kind === 'palm')[5], 4.5, 0.2),
};

export async function walk(ask: URLSearchParams): Promise<void> {
  const map = Number(ask.get('map') ?? 7);
  const size = sizeFor(5);
  buildIsland(map, size);
  const canvas = document.createElement('canvas');
  document.body.append(canvas);
  const view = new View(canvas) as unknown as Record<string, any> & { still?: { from: number[]; to: number[]; fov?: number } };
  // Lists nobody told this page about are empty.
  const world = new Proxy({ map, size, players: [], items: [], props: [], bloodMoon: ask.has('red'), phase: 'play', sailing: 0, engine: 0, killerLook: 'hermit', time: 0 } as Record<string | symbol, unknown>, { get: (o, k) => (k in o ? o[k] : []) }) as unknown as World;
  const s = shots[ask.get('walk')!]();
  const ground = Math.max(0, landHeight(s.x, s.z));
  const from = [s.x, ground + (s.up ?? 1.5), s.z];
  const pitch = s.pitch ?? 0.05;
  view.still = { from, to: [from[0] + Math.sin(s.yaw) * Math.cos(pitch), from[1] - Math.sin(pitch), from[2] + Math.cos(s.yaw) * Math.cos(pitch)], fov: s.fov ?? (innerWidth < innerHeight ? 78 : 72) };
  view.creatures.update = view.effects.update = () => {};
  view.placeLights = () => {
    const [x, z] = [Math.round(s.x + Math.sin(s.yaw) * 8), Math.round(s.z + Math.cos(s.yaw) * 8)];
    const y = landHeight(x, z);
    view.moon.position.set(x + MOON_WAY.x * 60, y + MOON_WAY.y * 60, z + MOON_WAY.z * 60);
    view.moon.target.position.set(x, y, z);
    const lamps = LAMPS.map((l) => ({ ...l, power: 20 })).sort((a, b) => Math.hypot(a.x - s.x, a.z - s.z) - Math.hypot(b.x - s.x, b.z - s.z));
    // Your own lantern, held out to the right.
    if (s.lamp !== false) lamps.unshift({ x: from[0] + Math.sin(s.yaw - 0.7) * 0.6, y: from[1] + 0.3, z: from[2] + Math.cos(s.yaw - 0.7) * 0.6, power: 9 });
    view.lights.forEach((l: THREE.PointLight, i: number) => { l.intensity = lamps[i]?.power ?? 0; if (lamps[i]) l.position.set(lamps[i].x, lamps[i].y, lamps[i].z); });
  };
  // Nobody is here, but the game warms up somebody's ghost.
  let [people, starting] = [[] as object, true];
  Object.defineProperty(view, 'people', { get: () => people, set: (v: object) => (people = new Proxy(v, { get: (t, k) => (k === '0' && starting ? { spirit: () => new THREE.Group() } : Reflect.get(t, k)) })) });
  await tilesReady;
  await view.begin(world, 0);
  starting = false;
  const time = Number(ask.get('time') ?? 3);
  view.render(world, 0, { yaw: 0, pitch: 0, first: true }, 0.016, time);
  // Simpler shapes for far things are made in the background.
  await new Promise((r) => setTimeout(r, 6000));
  for (let i = 0; i < 3; i++) view.render(world, 0, { yaw: 0, pitch: 0, first: true }, 0.016, time + i * 0.016);
  const { calls, triangles } = view.stats;
  const share: Record<string, number> = {};
  view.scene.traverseVisible((o: THREE.Object3D) => {
    if (!(o instanceof THREE.Mesh)) return;
    const g = o.geometry as THREE.BufferGeometry;
    const n = Math.min(g.drawRange.count, (g.index ?? g.attributes.position).count) / 3 * (o instanceof THREE.InstancedMesh ? o.count : 1);
    const name = o instanceof THREE.InstancedMesh ? o.name || 'crowd' : o.name || (g.boundingSphere && n > 6000 ? `mesh ${Math.round(n)}` : 'small meshes');
    share[name] = Math.round((share[name] ?? 0) + n);
  });
  Object.assign(window, { done: { calls, triangles, share: Object.fromEntries(Object.entries(share).filter(([, n]) => n > 8000).sort((a, b) => b[1] - a[1])) } });
}
