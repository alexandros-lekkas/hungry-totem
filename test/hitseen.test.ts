/** What the killer's own blow draws must not cover whom he hits: the flash and the Clown's balloon. */
import * as THREE from 'three';
import { expect, it } from 'vitest';
import './measure';
import { Eye } from '../src/render/camera';
import { HIMSELF } from '../src/sim/gimmick';
import type { Player, World } from '../src/sim/game';
import { ROADS, buildIsland, clearLine, floorAt, landHeight, sizeFor } from '../src/sim/island';

const { Effects } = await import('../src/render/effects');
const { Guises } = await import('../src/render/guise');

const stand = (id: number, x: number, z: number, aim: number, role: string) => ({ id, look: id, x, y: floorAt(x, z, landHeight(x, z) + 0.2, 0.3).y, z, vx: 0, vy: 0, vz: 0, yaw: aim, aim, speed: 5, grounded: true, role, status: 'up', hiding: -1, limp: 0, pose: 0, emote: 0, heldBy: -1, guise: HIMSELF, windup: 0 }) as unknown as Player;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** A few places on the roads: the Clown two metres from somebody, his player keeping the dot on them. */
function* strikes() {
  buildIsland(7, sizeFor(5));
  for (const [n, s] of ROADS.flatMap((r) => r.slice(4, -4)).filter((_, i) => i % 40 === 0).entries()) {
    const way = n * 2.4, prey = stand(1, s.x, s.z, way, 'survivor');
    const from = (d: number) => stand(0, s.x - Math.sin(way) * d, s.z - Math.cos(way) * d, way, 'killer');
    if (!clearLine(from(6), prey)) continue;
    const camera = new THREE.PerspectiveCamera(48, 16 / 9, 0.06, 150);
    const eye = new Eye(camera);
    eye.begin();
    let yaw = way, world!: World;
    for (let t = 0; t < 150; t++) {
      world = { phase: 'play', props: [], players: [from(Math.max(2, 7 - t * 0.09)), prey], items: [], killerLook: 'clown' } as unknown as World;
      eye.update(world, 0, { yaw, pitch: 0.12, first: false }, undefined, 0, 1 / 60, t / 60);
      yaw += Math.max(-0.1, Math.min(0.1, wrap(Math.atan2(prey.x - camera.position.x, prey.z - camera.position.z) - yaw) * 0.3));
    }
    camera.updateMatrixWorld(true);
    yield { camera, world, prey };
  }
}

/** Where it is on the screen and how large, both as a share of the distance. */
const drawn = (camera: THREE.Camera, x: number, y: number, z: number, r: number) => {
  const v = new THREE.Vector3(x, y, z).applyMatrix4(camera.matrixWorldInverse);
  return { x: v.x / -v.z, y: v.y / -v.z, r: r / -v.z };
};

it('hangs the balloon beside whom he hits', () => {
  let seen = 0;
  for (const { camera, world, prey } of strikes()) {
    const guises = new Guises();
    const people = world.players.map(() => ({ root: new THREE.Object3D() })) as unknown as Parameters<InstanceType<typeof Guises>['update']>[3];
    const draw = (guise: number, time: number) => {
      world.players[0].guise = guise;
      guises.update(world, world, 0, people, new THREE.Group(), camera, false, 1 / 60, time);
    };
    draw(1, 0);
    draw(HIMSELF, 0.02);
    const { balloon } = guises as unknown as { balloon: THREE.Group };
    expect(balloon.visible).toBe(true);
    const b = drawn(camera, balloon.position.x, balloon.position.y, balloon.position.z, 0.3);
    const p = drawn(camera, prey.x, prey.y + 1, prey.z, 0.28);
    expect(Math.abs(b.x - p.x) - b.r - p.r).toBeGreaterThan(0);
    seen++;
  }
  expect(seen).toBeGreaterThan(5);
});

it('keeps the flash small enough to see whom he hits', () => {
  let seen = 0;
  for (const { camera, world, prey } of strikes()) {
    const effects = new Effects();
    effects.begin(world, { people: world.players.map(() => ({ root: new THREE.Object3D(), first: false, handAt: new THREE.Vector3(), steps: 0, cycle: 0 })), items: [], props: [], boat: new THREE.Object3D(), camera, lights: [] });
    let wide = 0;
    const { spawn } = effects.dots;
    effects.dots.spawn = (...a: Parameters<typeof spawn>) => {
      if (a[0].glow === 0.6) wide = Math.max(wide, a[0].size[1] * (a[7] ?? 1));
      spawn.apply(effects.dots, a);
    };
    effects.event({ type: 'sound', name: 'hit', x: prey.x, z: prey.z }, world);
    expect(wide).toBeGreaterThan(0.05);
    expect(wide).toBeLessThan(0.45);
    seen++;
  }
  expect(seen).toBeGreaterThan(5);
});
