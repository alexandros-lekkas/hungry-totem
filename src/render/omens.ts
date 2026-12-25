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
/** The bell that is rung. */
function bells(): Omen {
  const root = new THREE.Group();
  root.add(solid([-0.55, 0.55].map((x) => shape(box(0.13, 1.9, 0.14), DARK, WOOD_Z, { at: [x, 0.95, 0] })).concat(shape(box(1.4, 0.15, 0.18), '#8a5f3b', WOOD_X, { at: [0, 1.9, 0] })), surface));
  const bell = solid([
    shape(tube(0.05, 0.05, 0.3, 8), DARK, SMOOTH, { at: [0, -0.15, 0] }), shape(ball(0.27, 20), GOLD, SMOOTH, { at: [0, -0.48, 0] }),
    shape(tube(0.27, 0.36, 0.4, 24), GOLD, SMOOTH, { at: [0, -0.66, 0] }), shape(tube(0.42, 0.42, 0.07, 24), '#c98f2e', SMOOTH, { at: [0, -0.88, 0] }), shape(ball(0.09, 12), DARK, SMOOTH, { at: [0, -0.96, 0] }),
  ], surface);
  bell.position.y = 1.85;
  root.add(bell);
  root.rotation.y = -0.25;
  return { root, update(time) { bell.rotation.x = Math.sin(time * 2.6) * 0.3 * Math.max(0, Math.sin(time * 0.45)); } };
}
/** The mill's four sails, turning. */
function mill(): Omen {
  const root = new THREE.Group(), parts = [shape(tube(0.12, 0.12, 0.2, 12), DARK, SMOOTH, { turn: [Math.PI / 2, 0, 0] })];
  root.add(solid([shape(box(0.17, 1.3, 0.17), DARK, WOOD_Z, { at: [0, 0.65, -0.14] })], surface));
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), turn: [number, number, number] = [0, 0, a];
    parts.push(shape(box(0.07, 0.92, 0.06), '#8a5f3b', WOOD_Z, { at: [-s * 0.46, c * 0.46, 0], turn }), shape(box(0.24, 0.62, 0.03), CREAM, SMOOTH, { at: [c * 0.14 - s * 0.58, s * 0.14 + c * 0.58, 0.02], turn }));
  }
  const sails = solid(parts, surface);
  sails.position.y = 1.2;
  root.add(sails);
  root.rotation.y = -0.2;
  return { root, update(time) { sails.rotation.z = -time * 0.55; } };
}
/** One of the stone heads. It looks about, with the moon in its eye. */
function heads(): Omen {
  const root = new THREE.Group(), GREY = '#8b8375';
  root.add(solid([shape(box(0.62, 0.62, 0.62), '#6f685d', SMOOTH, { at: [0, 0.31, 0] }), shape(tube(0.4, 0.4, 0.08, 20), GOLD, SMOOTH, { at: [0, 0.66, 0] })], surface));
  const head = new THREE.Group();
  head.add(solid([
    shape(box(0.72, 0.74, 0.66), GREY, SMOOTH, { at: [0, 0.37, 0] }), shape(box(0.76, 0.14, 0.2), GREY, SMOOTH, { at: [0, 0.64, 0.32] }), shape(box(0.56, 0.16, 0.5), GREY, SMOOTH, { at: [0, 0.8, 0] }),
    shape(tube(0.19, 0.19, 0.08, 20), DARK, SMOOTH, { at: [0, 0.4, 0.33], turn: [Math.PI / 2, 0, 0] }), shape(box(0.36, 0.05, 0.04), DARK, SMOOTH, { at: [0, 0.12, 0.33] }),
  ], surface));
  const eye = new THREE.Mesh(ball(0.15, 16), new THREE.MeshStandardMaterial({ color: '#27313d', roughness: 0.15, emissive: '#a9cdff', emissiveIntensity: 1.6 }));
  eye.position.set(0, 0.4, 0.33);
  eye.scale.z = 0.5;
  head.add(eye);
  head.position.y = 0.7;
  root.add(head);
  return { root, update(time) {
    const t = time / 4, turn = Math.min(1, (t % 1) * 3), at = [-0.5, 0.35, 0, -0.2], k = Math.floor(t) % 4;
    head.rotation.y = at[k] + (at[(k + 1) % 4] - at[k]) * turn * turn * (3 - 2 * turn);
  } };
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
export const OMENS: Record<string, () => Omen> = { boar, crate, drums, slides, mill, bells, heads, chaos };
