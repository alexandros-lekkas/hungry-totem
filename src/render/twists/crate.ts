/** The crate, its parachute and the plane, in the same chunky wood and cloth as the rest. */
import * as THREE from 'three';
import { CRATE } from '../../sim/twists/drop';
import { ball, box, shape, solid, surface, tube } from '../kit';
import { CANVAS, IRON, SMOOTH, WOOD_X, WOOD_Z } from '../patterns';

const H = CRATE.half;
const PINE = ['#a9794a', '#9b6c40', '#b38253'];
const RED = '#c0392f';
const CREAM = '#ead9b8';

/** The walls hang on the floor, so that it can fall open like a present. */
export function makeCrate(): { root: THREE.Object3D; walls: THREE.Object3D[]; lid: THREE.Object3D } {
  const root = solid([shape(box(H * 1.9, 0.08, H * 1.9), PINE[1], WOOD_X, { at: [0, 0.03, 0] })], surface);
  const walls: THREE.Object3D[] = [];
  for (let k = 0; k < 4; k++) {
    const turn = (k * Math.PI) / 2;
    const wall: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 3; i++) wall.push(shape(box(H * 1.92, 0.27, 0.07), PINE[(i + k) % 3], WOOD_X, { at: [0, 0.2 + i * 0.29, -0.05] }));
    wall.push(shape(box(0.15, 0.96, 0.15), PINE[0], WOOD_Z, { at: [H * 0.95, 0.5, -H * 0.05] }));
    // The tour company's stripe.
    wall.push(shape(box(0.3, 0.93, 0.03), RED, SMOOTH, { at: [0, 0.53, 0.005] }));
    const hinge = solid(wall, surface);
    hinge.rotation.order = 'YXZ';
    hinge.rotation.y = turn;
    hinge.position.set(Math.sin(turn) * H, 0, Math.cos(turn) * H);
    walls.push(hinge);
    root.add(hinge);
  }
  const top: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 4; i++) top.push(shape(box(H * 2.06, 0.08, 0.31), PINE[i % 3], WOOD_X, { at: [0, 0.04, 0.17 + i * 0.325] }));
  top.push(shape(box(H * 2.08, 0.096, 0.3), RED, SMOOTH, { at: [0, 0.045, H + 0.02] }));
  top.push(shape(box(0.3, 0.1, H * 2.08), RED, SMOOTH, { at: [0, 0.045, H + 0.02] }), shape(tube(0.1, 0.13, 0.1, 14), '#3c4148', IRON, { at: [0, 0.13, H] }), shape(ball(0.1, 12), '#ff5a3c', SMOOTH, { at: [0, 0.2, H] }));
  const lid = solid(top, surface);
  lid.position.set(0, 0.99, -H - 0.02);
  root.add(lid);
  return { root, walls, lid };
}

export function makeChute(): THREE.Object3D {
  const n = 12;
  const cloth: THREE.BufferGeometry[] = [];
  for (let i = 0; i < n; i++) cloth.push(shape(new THREE.SphereGeometry(2.5, 3, 7, (i / n) * Math.PI * 2, (Math.PI * 2) / n, 0, 1.3), i % 2 ? CREAM : RED, CANVAS, { at: [0, 2.1, 0], size: [1, 0.86, 1] }));
  const root = solid(cloth, surface);
  const lines: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const from = new THREE.Vector3(Math.sin(a) * 0.4, 0, Math.cos(a) * 0.4);
    const to = new THREE.Vector3(Math.sin(a) * 2.4, 2.68, Math.cos(a) * 2.4);
    const mid = from.clone().lerp(to, 0.5);
    const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize()));
    lines.push(shape(tube(0.012, 0.012, from.distanceTo(to), 4), '#cbb68d', SMOOTH, { at: [mid.x, mid.y, mid.z], turn: [e.x, e.y, e.z] }));
  }
  root.add(solid(lines, surface));
  return root;
}

export function makePlane(): THREE.Object3D {
  const root = solid([
    shape(ball(1, 14), '#d8c8a4', SMOOTH, { size: [0.95, 1, 3.6] }), shape(box(10, 0.18, 1.5), RED, SMOOTH, { at: [0, 0.75, 0.7] }),
    shape(box(3.6, 0.14, 0.8), RED, SMOOTH, { at: [0, 0.3, -3.1] }), shape(box(0.14, 1.5, 0.9), RED, SMOOTH, { at: [0, 0.9, -3.2] }),
    shape(tube(0.5, 0.75, 0.7, 14), '#6d5a50', SMOOTH, { at: [0, 0, 3.4], turn: [Math.PI / 2, 0, 0] }),
  ], surface);
  root.castShadow = false;
  root.add(solid([shape(box(3, 0.2, 0.06), '#54483f', SMOOTH, { at: [0, 0, 3.8] })], surface));
  for (const [x, color] of [[-5, '#ff4030'], [5, '#58ff8a']] as const) {
    const light = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 8), new THREE.MeshBasicMaterial({ color, fog: false }));
    light.position.set(x, 0.75, 0.7);
    root.add(light);
  }
  return root;
}
