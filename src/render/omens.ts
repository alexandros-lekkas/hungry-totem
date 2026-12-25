/** What stands by the fire while people wait, for a night the host has asked for: the same thing as on the board. */
import * as THREE from 'three';
import { TIP } from '../sim/powder';
import { ball, box, shape, solid, surface, tube } from './kit';
import { SMOOTH, WOOD_X, WOOD_Z } from './patterns';
import { makeProp, stuff } from './things';
import { makeBoar } from './twists/boar';
import { makeChute, makeCrate } from './twists/crate';

/** `keg`: where there is room for one on the ground, seen from the root. `fuse`: something burns there. */
export interface Omen { root: THREE.Object3D; fuse?: THREE.Object3D; update(time: number, keg?: THREE.Vector3): void }
const CREAM = '#e8dcb8', DARK = '#4a3527', RED = '#c0392f', BLUE = '#3f86a3', GOLD = '#e3a83c', GREEN = '#5f9a4b';

/** Smaller than the one out there, but awake. */
function boar(): Omen {
  const { root, head, ears } = makeBoar();
  root.scale.setScalar(0.66);
  root.rotation.y = -0.15;
  // In the gap between two who sit in front of it, and high enough to look over the log.
  root.position.set(-0.12, 0.2, 0);
  return { root, update(time) {
    head.rotation.set(0.1 + Math.sin(time * 1.3) * 0.07, Math.sin(time * 0.5) * 0.3, 0);
    ears.forEach((ear, i) => (ear.rotation.z = Math.max(0, Math.sin(time * 3.1 + i * 2) - 0.8)));
  } };
}
/** It has not quite come down yet. */
function crate(): Omen {
  const root = new THREE.Group(), all = new THREE.Group(), chute = makeChute();
  chute.position.y = 1.05;
  all.add(makeCrate().root, chute);
  all.scale.setScalar(0.46);
  root.add(all);
  return { root, update(time) {
    all.position.y = 0.4 + Math.sin(time * 0.8) * 0.16;
    all.rotation.set(Math.sin(time * 0.9) * 0.06, 0.5 + Math.sin(time * 0.3) * 0.3, Math.sin(time * 0.7) * 0.08);
  } };
}
/** Three drums, one on the other. Now and then one turns. */
function drums(): Omen {
  const root = new THREE.Group();
  const signs = [RED, BLUE, GOLD];
  const all = signs.map((_, k) => {
    const parts = [shape(tube(0.42, 0.42, 0.5, 20), CREAM, SMOOTH, { at: [0, 0, 0] }), ...[-0.26, 0.26].map((y) => shape(tube(0.46, 0.46, 0.07, 20), DARK, WOOD_X, { at: [0, y, 0] }))];
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2, at: [number, number, number] = [Math.sin(a) * 0.42, 0, Math.cos(a) * 0.42];
      parts.push(i % 2 ? shape(ball(0.14, 12), signs[(i + k) % 3], SMOOTH, { at, size: [1, 1, 0.25], turn: [0, a, 0] }) : shape(box(0.24, 0.24, 0.05), signs[(i + k) % 3], SMOOTH, { at, turn: [0, a, i ? Math.PI / 4 : 0] }));
    }
    const drum = solid(parts, surface);
    drum.position.y = 0.32 + k * 0.6;
    root.add(drum);
    return drum;
  });
  return { root, update(time) {
    all.forEach((drum, k) => {
      const t = time / 3.2 + k * 0.37, turn = Math.min(1, (t % 1) * 4);
      drum.rotation.y = ((Math.floor(t) + turn * turn * (3 - 2 * turn)) * Math.PI * 2) / 3 + 0.2;
    });
  } };
}
/** A picture in nine pieces with one missing. */
function slides(): Omen {
  const parts = [shape(box(1.34, 1.34, 0.06), DARK, WOOD_X, { at: [0, 1.1, -0.04] })];
  for (const s of [-1, 1]) parts.push(shape(box(0.1, 1.5, 0.12), '#8a5f3b', WOOD_Z, { at: [s * 0.68, 1.1, 0] }), shape(box(1.46, 0.1, 0.12), '#8a5f3b', WOOD_X, { at: [0, 1.1 + s * 0.68, 0] }), shape(box(0.1, 0.5, 0.1), DARK, WOOD_Z, { at: [s * 0.5, 0.2, -0.05] }));
  // Sun, sea and grass, not in order.
  [BLUE, GREEN, GOLD, GREEN, BLUE, BLUE, GOLD, BLUE].forEach((color, i) => {
    const at: [number, number, number] = [((i % 3) - 1) * 0.42, 1.52 - Math.floor(i / 3) * 0.42, 0.02];
    parts.push(shape(box(0.39, 0.39, 0.06), color, SMOOTH, { at }));
    if (color === GOLD) parts.push(shape(ball(0.11, 12), CREAM, SMOOTH, { at: [at[0], at[1], 0.05], size: [1, 1, 0.2] }));
  });
  const root = solid(parts, surface);
  root.rotation.set(-0.08, -0.3, 0);
  return { root, update() {} };
}
/** Everything at once: the crate comes down over the boar, and before all of them somebody has lit a keg. */
function chaos(): Omen {
  const root = new THREE.Group(), below = boar(), above = crate(), keg = new THREE.Mesh(makeProp('powderkeg'), stuff), fuse = new THREE.Object3D();
  above.root.position.set(0.1, 1.25, -0.3);
  above.root.scale.setScalar(0.85);
  fuse.position.set(...TIP);
  keg.add(fuse);
  root.add(below.root, above.root, keg);
  return { root, fuse, update(time, at) {
    below.update(time);
    above.update(time);
    // It breathes, faster and faster, thinks better of it and begins anew.
    const heat = (time % 5) / 5, swell = (0.015 + 0.045 * heat) * Math.sin(time * 9 + heat * heat * 30);
    keg.scale.set(1 + swell, 1 - swell * 0.7, 1 + swell).multiplyScalar(0.72);
    if (at) keg.position.copy(at).setY(at.y + 0.45 * keg.scale.y);
  } };
}
export const OMENS: Record<string, () => Omen> = { boar, crate, drums, slides, chaos };
