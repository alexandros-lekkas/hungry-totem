/** Out of breath, a chest heaves. It must not shake, however long the page has been open. */
import * as THREE from 'three';
import { beforeAll, expect, it, vi } from 'vitest';
import type { Player } from '../src/sim/game';
import { bodies } from './measure';
import { sameLuck } from './play';

vi.mock('../src/render/clothes', async () => { const { Texture } = await import('three'); return { clothesOf: () => [new Texture(), undefined] }; });
sameLuck();
const { makeBody } = await import('../src/render/person');
const { Motion, C } = await import('../src/render/motion');
const { FirstPerson } = await import('../src/render/firstperson');
const { outfitFor } = await import('../src/render/mould');

beforeAll(async () => {
  makeBody('0');
  await bodies();
  Motion.ground = (_x, _z, y) => y;
});

const DT = 1 / 60;
const LONG = 3 * 60;

/** Somebody who ran until nothing was left stands and gets it back at the speed of the rules (move.ts), `clock` seconds after the page was opened: how the chest turns, in degrees, and how high the lantern hangs in the own view, in millimetres, picture by picture. */
function rests(clock: number): { chest: number[]; lantern: number[] } {
  const m = new Motion(outfitFor('0').frame, '0', 1);
  const root = new THREE.Group(), person = new THREE.Group();
  const own = new FirstPerson('0', undefined, makeBody('0') as never);
  person.add(own.root);
  const cam = new THREE.PerspectiveCamera(72, 16 / 9, 0.06, 100);
  cam.position.set(0, 1.5, 0.1);
  cam.rotation.y = Math.PI;
  cam.updateMatrixWorld(true);
  const p = { id: 1, role: 'survivor', look: 0, status: 'up', x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, aim: 0, speed: 0, hp: 3, food: 0, stamina: 0, tired: false, grounded: true,
    pose: 0, poseTime: 0, limp: 0, q: [0, 0, 0, 1], heldBy: -1, hiding: -1, carry: -1, grip: -1, stun: 0, windup: 0, swings: 0, hold: 0, face: 0, lantern: true } as unknown as Player;
  const seen = { chest: [] as number[], lantern: [] as number[] };
  for (let n = -120; n < LONG; n++) {
    const time = clock + n * DT;
    p.stamina = Math.min(100, Math.max(0, n * DT * 20));
    m.update(p, root, { scared: 0 }, DT, time, false);
    own.update(p, m, person, cam, DT, time, 'coconut');
    if (n < 0) continue;
    seen.chest.push((m.pose[C.cp] * 180) / Math.PI);
    seen.lantern.push((own as unknown as { lamp: { at: THREE.Vector3 } }).lamp.at.y * 1000);
  }
  return seen;
}
/** How often it turns from up to down or back, in a second. */
const turns = (v: number[]) => v.filter((x, i) => i > 1 && (x - v[i - 1]) * (v[i - 1] - v[i - 2]) < 0).length / (LONG * DT);

it.each(['chest', 'lantern'] as const)('%s: heaves as slowly after half an hour as at the start', (what) => {
  for (const clock of [2, 60, 600, 1800]) expect(turns(rests(clock)[what]), `${clock} s`).toBeLessThan(4);
});
