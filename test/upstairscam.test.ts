/** The camera behind somebody who runs about at the top of the stairs in a house and down them: posts stand on both sides there, and it must not go from one to the other. */
import * as THREE from 'three';
import { expect, it } from 'vitest';
import { Eye } from '../src/render/camera';
import { CUTS } from '../src/render/cut';
import { idleInput, type Player, type World } from '../src/sim/game';
import { SPOTS, buildIsland, floorAt, sizeFor, solidsAt } from '../src/sim/island';
import { movePlayer } from '../src/sim/move';
import { started } from './play';

const DT = 1 / 60, { sin, cos, atan2, hypot, min, max, abs } = Math;
it('swings no more on the stairs of the hospital than before it looked ahead', () => {
  const someone = started(2).world.players[1], { most } = CUTS;
  CUTS.most = 0;
  try {
    let map = 7, house: (typeof SPOTS)[number] | undefined;
    while (!house && ++map < 48) { buildIsland(map, sizeFor(5)); house = SPOTS.find((s) => s.kind === 'Hospital' && s.climbs); }
    const { top, foot } = house!.climbs![0], l = hypot(top.x - foot.x, top.z - foot.z), [ux, uz] = [(top.x - foot.x) / l, (top.z - foot.z) / l];
    const [x, z] = [top.x + ux * 1.2, top.z + uz * 1.2];
    const way = [[x - uz * 3, z + ux * 3], [x + ux * 3, z + uz * 3], [x + uz * 3, z - ux * 3], [x, z]];
    for (const look of [0, 0.9]) {
      const [ax, az] = way.find(([a, b]) => floorAt(a, b, top.y + 0.5, 0.3).y > top.y - 0.7 && [0.6, 1.2, 1.7].every((h) => solidsAt(a, b).every((o) => { const y = top.y + h, [dx, dz] = [a - o.x, b - o.z]; return y < o.y0 || y > o.y1 || (o.r ? hypot(dx, dz) - o.r : max(abs(dx * o.cos - dz * o.sin) - o.hx, abs(dx * o.sin + dz * o.cos) - o.hz)) > 0.33; })))!;
      let yaw = atan2(way[0][0] - ax, way[0][1] - az), k = 0, stuck = 0;
      const p: Player = { ...structuredClone(someone), id: 0, role: 'survivor', x: ax, z: az, y: floorAt(ax, az, top.y + 0.5, 0.3).y, yaw, aim: yaw, vx: 0, vy: 0, vz: 0 };
      const eye = new Eye(new THREE.PerspectiveCamera(60, 16 / 9, 0.06, 150)), { camera } = eye as unknown as { camera: THREE.Camera };
      const world = { players: [p], items: [] } as unknown as World, offs: number[] = [];
      eye.begin();
      for (let t = 0; t < 900 && k < way.length; t++) {
        const [gx, gz] = way[k], turn = atan2(gx - p.x, gz - p.z) - yaw, go = t > 30 ? 1 : 0;
        yaw += max(-0.1, min(0.1, atan2(sin(turn), cos(turn)) * 0.25));
        const seen = yaw + look * sin(t / 50), was = [p.x, p.z];
        movePlayer(p, { ...idleInput(seen), mx: sin(yaw) * go, mz: cos(yaw) * go, sprint: true }, DT, false, false);
        p.stamina = 100;
        stuck = go && hypot(p.x - was[0], p.z - was[1]) < 0.008 ? stuck + 1 : 0;
        if (hypot(gx - p.x, gz - p.z) < 0.5 || stuck > 25) { k++; stuck = 0; }
        eye.update(world, 0, { yaw: seen, pitch: 0.05, first: false }, undefined, 0, DT, t * DT);
        const c = camera.position;
        if (t > 25) offs.push((c.x - p.x) * cos(seen) - (c.z - p.z) * sin(seen));
      }
      expect(offs.length).toBeGreaterThan(100);
      // In a tenth of a second. It was 0.4 m, and 1.6 m when it looked ahead in there.
      expect(max(...offs.slice(6).map((o, i) => abs(o - offs[i])))).toBeLessThan(0.9);
    }
  } finally { CUTS.most = most; }
});

it('glides over each stair in first person, walking and running both ways', () => {
  const { world } = started(2), p = world.players[1];
  for (const speed of [4, 7]) for (const way of [1, -1]) {
    const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.06, 150);
    const eye = new Eye(camera);
    eye.begin();
    // Above the island, so no ceiling or other player can move the camera.
    Object.assign(p, { x: 0, z: 0, y: 60, speed, vz: speed, grounded: true });
    const heights: number[] = [];
    for (let i = 0; i < 150; i++) {
      p.z = speed * DT * i;
      p.y = 60 + way * 0.31 * Math.min(11, Math.floor(p.z / 0.42));
      eye.update(world, 1, { yaw: 0, pitch: 0, first: true }, undefined, 0, DT, i * DT);
      heights.push(camera.position.y);
    }
    const rise = heights.slice(1).map((y, i) => y - heights[i]);
    expect(max(...rise.slice(1).map((v, i) => abs(v - rise[i])))).toBeLessThan(0.04);
    expect(abs(heights.at(-1)! - p.y - 1.5)).toBeLessThan(0.02);
  }
});
