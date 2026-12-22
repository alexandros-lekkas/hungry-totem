/** Every model is built from simple shapes in code, so there is nothing to download or license. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { ItemKind, KillerLook, Player } from '../sim/game';

type Vec3 = [number, number, number];
interface Place {
  at?: Vec3;
  turn?: Vec3;
  size?: Vec3 | number;
}

function shape(geo: THREE.BufferGeometry, color: THREE.ColorRepresentation, { at = [0, 0, 0], turn = [0, 0, 0], size = 1 }: Place = {}) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.deleteAttribute('uv');
  const s = typeof size === 'number' ? new THREE.Vector3(size, size, size) : new THREE.Vector3(...size);
  g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)), s));
  const c = new THREE.Color(color);
  const colors = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < colors.length; i += 3) c.toArray(colors, i);
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return g;
}

const ball = (r = 0.5, detail = 14) => new THREE.SphereGeometry(r, detail, Math.ceil(detail * 0.7));
const blob = (r = 0.5, detail = 1) => new THREE.IcosahedronGeometry(r, detail);
const tube = (top: number, bottom: number, h: number, sides = 10) => new THREE.CylinderGeometry(top, bottom, h, sides);
const box = (x: number, y: number, z: number) => new THREE.BoxGeometry(x, y, z);
const pill = (r: number, h: number) => new THREE.CapsuleGeometry(r, h, 5, 12);

export const matte = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
export const faceted = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true });
const eyeWhite = new THREE.MeshStandardMaterial({ color: '#fff', emissive: '#fff', emissiveIntensity: 0.45, roughness: 0.4 });

const join = (parts: THREE.BufferGeometry[]) => mergeGeometries(parts)!;
const solid = (parts: THREE.BufferGeometry[], material: THREE.Material = matte) => {
  const mesh = new THREE.Mesh(join(parts), material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
};

// --- Scenery ------------------------------------------------------------------------

function palm() {
  const parts: THREE.BufferGeometry[] = [];
  let x = 0;
  for (let i = 0; i < 6; i++) {
    parts.push(shape(tube(0.17 - i * 0.012, 0.23 - i * 0.012, 0.95, 7), i % 2 ? '#8a6a48' : '#7a5b3d', { at: [x, 0.4 + i * 0.86, 0], turn: [0, 0, -0.05 * i] }));
    x += 0.045 * i;
  }
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    for (let j = 0; j < 3; j++) {
      const out = 0.55 + j * 0.8;
      parts.push(shape(new THREE.ConeGeometry(0.36 - j * 0.07, 1.15, 4), ['#3f9b52', '#358a48', '#4cae5c'][(i + j) % 3], {
        at: [x + Math.cos(a) * out, 5.35 - j * j * 0.27, Math.sin(a) * out],
        turn: [0, -a, -Math.PI / 2 - 0.12 - j * 0.33], size: [1, 1, 1],
      }));
    }
  }
  for (const [dx, dz] of [[0.2, 0.1], [-0.15, 0.2], [0, -0.2]]) parts.push(shape(blob(0.17), '#5a3a22', { at: [x + dx, 5, dz] }));
  return join(parts);
}

function tree() {
  return join([
    shape(tube(0.24, 0.46, 3.2, 7), '#5e4330', { at: [0, 1.5, 0] }),
    shape(tube(0.08, 0.16, 1.5, 5), '#5e4330', { at: [0.55, 2.7, 0], turn: [0, 0, -0.9] }),
    shape(blob(1.55), '#2f7d46', { at: [0, 4.1, 0], size: [1, 0.78, 1] }),
    shape(blob(1.1), '#3b9152', { at: [1.15, 3.6, 0.35], size: [1, 0.75, 1] }),
    shape(blob(1.15), '#286d3d', { at: [-1, 3.5, -0.4], size: [1, 0.75, 1] }),
    shape(blob(0.9), '#48a45d', { at: [0.1, 5, 0.1], size: [1, 0.75, 1] }),
  ]);
}

const rock = () => join([
  shape(blob(0.85), '#6f7884', { at: [0, 0.35, 0], size: [1, 0.85, 0.9] }),
  shape(blob(0.45), '#5d6673', { at: [0.6, 0.12, 0.35] }),
]);

const bush = () => join([
  shape(blob(0.75), '#35854a', { at: [0, 0.5, 0] }),
  shape(blob(0.6), '#2b7340', { at: [0.6, 0.4, 0.2] }),
  shape(blob(0.6), '#429a57', { at: [-0.5, 0.45, 0.3] }),
  shape(blob(0.55), '#2f7a45', { at: [0.1, 0.45, -0.55] }),
  ...[0, 1, 2, 3].map((i) => shape(blob(0.1, 0), '#ff7fa8', { at: [Math.cos(i * 1.7) * 0.65, 0.85, Math.sin(i * 1.7) * 0.6] })),
]);

const barrel = () => join([
  shape(tube(0.5, 0.5, 1.2, 12), '#8d5c33', { at: [0, 0.6, 0] }),
  shape(tube(0.56, 0.56, 0.5, 12), '#9b683c', { at: [0, 0.6, 0] }),
  shape(tube(0.57, 0.57, 0.09, 12), '#3d4550', { at: [0, 0.95, 0] }),
  shape(tube(0.57, 0.57, 0.09, 12), '#3d4550', { at: [0, 0.25, 0] }),
]);

function hut() {
  const roof = new THREE.ConeGeometry(2.7, 1.7, 4);
  return join([
    shape(box(3.1, 2.2, 3.1), '#8a6242', { at: [0, 1.1, 0] }),
    ...[-1.2, -0.4, 0.4, 1.2].map((x) => shape(box(0.07, 2.2, 0.05), '#6b4a30', { at: [x, 1.1, 1.57] })),
    shape(box(0.95, 1.6, 0.1), '#3d2a1d', { at: [0, 0.8, 1.6] }),
    shape(box(0.6, 0.55, 0.12), '#ffc766', { at: [1.05, 1.35, 1.58] }),
    shape(roof, '#b98f4e', { at: [0, 3.05, 0], turn: [0, Math.PI / 4, 0] }),
    shape(box(3.5, 0.15, 3.5), '#93703b', { at: [0, 2.22, 0] }),
  ]);
}

function tent() {
  const parts: THREE.BufferGeometry[] = [];
  const n = 12;
  for (let i = 0; i < n; i++) {
    const color = i % 2 ? '#f4e6cf' : '#d8433f';
    const start = (i / n) * Math.PI * 2;
    parts.push(shape(new THREE.CylinderGeometry(2.7, 2.7, 1.9, 2, 1, true, start, (Math.PI * 2) / n), color, { at: [0, 0.95, 0] }));
    parts.push(shape(new THREE.ConeGeometry(3, 2.3, 2, 1, true, start, (Math.PI * 2) / n), color, { at: [0, 3, 0] }));
  }
  parts.push(shape(ball(0.22), '#ffcf4a', { at: [0, 4.2, 0] }));
  parts.push(shape(box(1.1, 1.5, 0.1), '#2a1720', { at: [0, 0.75, 2.66] }));
  return join(parts);
}

const tower = () => join([
  shape(tube(1.35, 2, 3.2, 16), '#f1e9dc', { at: [0, 1.6, 0] }),
  shape(tube(1.15, 1.35, 3, 16), '#cf4742', { at: [0, 4.7, 0] }),
  shape(tube(0.98, 1.15, 3, 16), '#f1e9dc', { at: [0, 7.7, 0] }),
  shape(tube(1.5, 1.3, 0.3, 16), '#38414d', { at: [0, 9.3, 0] }),
  shape(tube(0.75, 0.75, 1.3, 12), '#ffe6a0', { at: [0, 10, 0] }),
  shape(new THREE.ConeGeometry(1.25, 1.1, 16), '#cf4742', { at: [0, 11.2, 0] }),
  shape(box(0.9, 1.7, 0.4), '#4a3020', { at: [0, 0.85, 1.85] }),
]);

function mast() {
  const parts: THREE.BufferGeometry[] = [];
  for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    parts.push(shape(box(0.14, 10.2, 0.14), '#c9503f', { at: [x * 0.55, 5, z * 0.55], turn: [-z * 0.09, 0, x * 0.09] }));
  }
  for (let i = 0; i < 6; i++) {
    const w = 2 - i * 0.29;
    parts.push(shape(box(w, 0.1, 0.1), '#e9e3da', { at: [0, 0.8 + i * 1.7, w / 2] }), shape(box(w, 0.1, 0.1), '#e9e3da', { at: [0, 0.8 + i * 1.7, -w / 2] }));
    parts.push(shape(box(0.1, 0.1, w), '#e9e3da', { at: [w / 2, 0.8 + i * 1.7, 0] }), shape(box(0.1, 0.1, w), '#e9e3da', { at: [-w / 2, 0.8 + i * 1.7, 0] }));
  }
  parts.push(shape(ball(0.2), '#ff5544', { at: [0, 10.3, 0] }));
  return join(parts);
}

const fire = () => join([
  ...Array.from({ length: 9 }, (_, i) => {
    const a = (i / 9) * Math.PI * 2;
    return shape(blob(0.28, 0), '#77808c', { at: [Math.cos(a) * 0.95, 0.12, Math.sin(a) * 0.95] });
  }),
  ...[0, 1, 2].map((i) => shape(tube(0.12, 0.14, 1.3, 7), '#5a3d28', { at: [0, 0.3, 0], turn: [1.15, i * 2.1, 0] })),
]);

export const scenery = { palm, tree, rock, bush, barrel, hut, tent, tower, mast, fire };

export function makeFlames(): THREE.Group {
  const group = new THREE.Group();
  ['#ff7a1f', '#ffb52e', '#fff0a0'].forEach((color, i) => {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.55 - i * 0.15, 1.5 - i * 0.35, 7), new THREE.MeshBasicMaterial({ color, fog: false }));
    cone.position.y = 0.8 - i * 0.1;
    group.add(cone);
  });
  return group;
}

export function makePier(length: number): THREE.Mesh {
  const parts: THREE.BufferGeometry[] = [];
  for (let z = 0; z < length; z += 0.55) {
    parts.push(shape(box(3, 0.14, 0.46), Math.round(z / 0.55) % 3 ? '#8b6644' : '#7c5a3b', { at: [0, -0.07, z + 0.25] }));
  }
  for (let z = 0.6; z < length; z += 3.6) {
    for (const x of [-1.45, 1.45]) parts.push(shape(tube(0.13, 0.13, 4.2, 7), '#60452f', { at: [x, -1.5, z] }));
  }
  return solid(parts, faceted);
}

export function makeBoat(): THREE.Group {
  const boat = new THREE.Group();
  const hull = new THREE.SphereGeometry(1.35, 14, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
  boat.add(solid([
    shape(hull, '#d8433f', { size: [1, 0.85, 2.4] }),
    shape(new THREE.TorusGeometry(1.33, 0.11, 6, 20), '#f4e6cf', { turn: [Math.PI / 2, 0, 0], size: [1, 2.4, 1] }),
    shape(new THREE.CircleGeometry(1.3, 18), '#8b6644', { at: [0, -0.22, 0], turn: [-Math.PI / 2, 0, 0], size: [1, 2.35, 1] }),
    shape(box(2.1, 0.12, 0.5), '#a57a50', { at: [0, 0.05, 0.3] }),
    shape(box(0.7, 0.85, 0.5), '#38414d', { at: [0, 0.35, 2.9] }),
  ]));
  return boat;
}

// --- Things you carry -----------------------------------------------------------------

export function makeItem(kind: ItemKind): THREE.Object3D {
  switch (kind) {
    case 'totem': return makeTotem().root;
    case 'coconut': return solid([shape(blob(0.24), '#6b4528', { at: [0, 0.24, 0] }), shape(blob(0.05, 0), '#2a190e', { at: [0.08, 0.36, 0.19] }), shape(blob(0.05, 0), '#2a190e', { at: [-0.08, 0.36, 0.19] })]);
    case 'fish': return solid([
      shape(ball(0.24), '#62b8d8', { at: [0, 0.2, 0], size: [1.5, 0.8, 0.5] }),
      shape(new THREE.ConeGeometry(0.2, 0.3, 4), '#3f93b5', { at: [-0.45, 0.2, 0], turn: [0, 0, -Math.PI / 2], size: [1, 1, 0.4] }),
      shape(ball(0.045), '#fff', { at: [0.23, 0.25, 0.1] }),
    ]);
    case 'bandage': return solid([
      shape(box(0.6, 0.4, 0.4), '#f4f1ea', { at: [0, 0.22, 0] }),
      shape(box(0.3, 0.09, 0.42), '#d8433f', { at: [0, 0.22, 0] }), shape(box(0.09, 0.28, 0.42), '#d8433f', { at: [0, 0.22, 0] }),
    ]);
    case 'fuel can': return solid([
      shape(box(0.62, 0.72, 0.32), '#d8433f', { at: [0, 0.38, 0] }), shape(box(0.4, 0.08, 0.1), '#9e2b2b', { at: [-0.04, 0.84, 0] }),
      shape(tube(0.05, 0.07, 0.28, 8), '#ffcf4a', { at: [0.27, 0.84, 0], turn: [0, 0, -0.6] }), shape(box(0.4, 0.22, 0.34), '#ffcf4a', { at: [0, 0.38, 0] }),
    ]);
    case 'battery': return solid([
      shape(box(0.72, 0.46, 0.44), '#2f3945', { at: [0, 0.23, 0] }), shape(box(0.74, 0.12, 0.46), '#ffcf4a', { at: [0, 0.4, 0] }),
      shape(tube(0.07, 0.07, 0.14, 8), '#d8433f', { at: [0.22, 0.52, 0] }), shape(tube(0.07, 0.07, 0.14, 8), '#4a90d9', { at: [-0.22, 0.52, 0] }),
    ]);
    case 'propeller': return solid([
      shape(tube(0.12, 0.12, 0.26, 10), '#8d6b1f', { at: [0, 0.5, 0], turn: [Math.PI / 2, 0, 0] }),
      ...[0, 1, 2].map((i) => {
        const a = i * 2.094 + Math.PI / 2;
        return shape(ball(0.26), '#e8b23c', { at: [Math.cos(a) * 0.3, 0.5 + Math.sin(a) * 0.3, 0], turn: [0.35, 0, a], size: [1.15, 0.62, 0.22] });
      }),
    ]);
  }
}

export interface Totem {
  root: THREE.Group;
  jaw: THREE.Object3D;
  pupils: THREE.Object3D[];
}

/** The star of the show: a googly-eyed tiki head with a huge mouth. */
export function makeTotem(): Totem {
  const root = new THREE.Group();
  root.add(solid([
    shape(box(0.86, 0.62, 0.66), '#a85a2a', { at: [0, 0.82, 0] }),
    shape(box(0.94, 0.16, 0.74), '#c8743a', { at: [0, 1.12, 0] }),
    shape(box(0.86, 0.5, 0.3), '#8d4820', { at: [0, 0.32, -0.18] }),
    shape(box(0.7, 0.42, 0.1), '#35100f', { at: [0, 0.35, 0] }),
    shape(box(0.38, 0.1, 0.1), '#4a2411', { at: [-0.23, 1.0, 0.35], turn: [0, 0, -0.35] }),
    shape(box(0.38, 0.1, 0.1), '#4a2411', { at: [0.23, 1.0, 0.35], turn: [0, 0, 0.35] }),
    shape(box(0.16, 0.24, 0.16), '#c8743a', { at: [0, 0.68, 0.38] }),
    shape(box(0.16, 0.34, 0.28), '#7a3f1f', { at: [-0.5, 0.8, 0] }), shape(box(0.16, 0.34, 0.28), '#7a3f1f', { at: [0.5, 0.8, 0] }),
    ...[-0.26, -0.09, 0.09, 0.26].map((x) => shape(box(0.13, 0.14, 0.1), '#fff3d6', { at: [x, 0.5, 0.27] })),
    ...[-0.32, -0.16, 0, 0.16, 0.32].map((x, i) => shape(new THREE.ConeGeometry(0.13, 0.55, 4), i % 2 ? '#7bd66f' : '#43b05c', { at: [x, 1.42 - Math.abs(x) * 0.35, 0], turn: [0, 0, -x * 1.9] })),
  ]));
  const jaw = new THREE.Group();
  jaw.position.set(0, 0.2, 0);
  jaw.add(solid([
    shape(box(0.8, 0.2, 0.62), '#a85a2a', { at: [0, 0, 0.03] }),
    ...[-0.18, 0, 0.18].map((x) => shape(box(0.13, 0.12, 0.1), '#fff3d6', { at: [x, 0.14, 0.27] })),
    shape(ball(0.2), '#e4576a', { at: [0, 0.1, 0.08], size: [1.2, 0.45, 1.1] }),
  ]));
  root.add(jaw);
  const pupils: THREE.Object3D[] = [];
  for (const x of [-0.22, 0.22]) {
    const eye = new THREE.Mesh(ball(0.17), eyeWhite);
    eye.position.set(x, 0.83, 0.33);
    const pupil = new THREE.Mesh(ball(0.075, 10), new THREE.MeshStandardMaterial({ color: '#17100c', roughness: 0.3 }));
    pupil.position.set(0, 0, 0.13);
    eye.add(pupil);
    pupils.push(pupil);
    root.add(eye);
  }
  return { root, jaw, pupils };
}

// --- People -----------------------------------------------------------------------------

interface Outfit {
  skin: string;
  shirt: string;
  dots: string;
  shorts: string;
  hat: () => THREE.BufferGeometry[];
}

const brim = (color: string, band: string) => () => [
  shape(tube(0.52, 0.56, 0.07, 18), color, { at: [0, 0.27, 0] }),
  shape(tube(0.29, 0.34, 0.27, 14), color, { at: [0, 0.42, 0] }),
  shape(tube(0.335, 0.35, 0.08, 14), band, { at: [0, 0.34, 0] }),
];
const cap = (color: string) => () => [
  shape(new THREE.SphereGeometry(0.4, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), color, { at: [0, 0.12, 0] }),
  shape(box(0.46, 0.05, 0.36), color, { at: [0, 0.15, 0.44] }),
];
const beanie = (color: string, pom: string) => () => [
  shape(new THREE.SphereGeometry(0.41, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), color, { at: [0, 0.1, 0], size: [1, 1.15, 1] }),
  shape(ball(0.12), pom, { at: [0, 0.6, 0] }),
];
const bun = (color: string) => () => [
  shape(new THREE.SphereGeometry(0.42, 14, 8, 0, Math.PI * 2, 0, Math.PI / 1.8), color, { at: [0, 0.05, -0.05] }),
  shape(ball(0.2), color, { at: [0, 0.45, -0.14] }),
];

const OUTFITS: Outfit[] = [
  { skin: '#f0b48c', shirt: '#2f8fc4', dots: '#ffe08a', shorts: '#c9b183', hat: brim('#c9b183', '#7a5b3d') },
  { skin: '#8d5a3b', shirt: '#e8663d', dots: '#fff1cf', shorts: '#3c4a66', hat: cap('#d8433f') },
  { skin: '#e2a071', shirt: '#7cc65a', dots: '#ffffff', shorts: '#6d4a8c', hat: bun('#4a2c1d') },
  { skin: '#5f3d2a', shirt: '#f2c53d', dots: '#d8433f', shorts: '#2d6e6a', hat: brim('#f4e6cf', '#d8433f') },
  { skin: '#f3c6a5', shirt: '#d95a93', dots: '#ffd1e3', shorts: '#4a5d78', hat: beanie('#4a90d9', '#ffffff') },
  { skin: '#b57a50', shirt: '#37a39a', dots: '#d3fff4', shorts: '#a85a2a', hat: cap('#ffcf4a') },
  { skin: '#e9ad84', shirt: '#8a63c9', dots: '#ffe08a', shorts: '#5a6b3c', hat: bun('#e0a83a') },
  { skin: '#6e4730', shirt: '#f4f1ea', dots: '#2f8fc4', shorts: '#d8433f', hat: beanie('#5aa34a', '#ffcf4a') },
];

const KILLERS: Record<KillerLook, Outfit> = {
  fisherman: {
    skin: '#7f9a94', shirt: '#e3b52b', dots: '#b98f1e', shorts: '#3b4a45',
    hat: () => [
      shape(tube(0.5, 0.62, 0.1, 18), '#d3a622', { at: [0, 0.24, -0.06], turn: [-0.12, 0, 0] }),
      shape(new THREE.SphereGeometry(0.38, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), '#e3b52b', { at: [0, 0.26, 0] }),
      ...[-0.2, 0, 0.2].map((x) => shape(ball(0.17), '#c8d0cc', { at: [x, -0.26 - Math.abs(x) * -0.2, 0.28] })),
    ],
  },
  clown: {
    skin: '#f3ece4', shirt: '#7a3fb0', dots: '#ffcf4a', shorts: '#d8433f',
    hat: () => [
      ...[[-0.42, 0.1], [0.42, 0.1], [-0.34, 0.32], [0.34, 0.32]].map(([x, y]) => shape(blob(0.24), '#e2442f', { at: [x, y, -0.05] })),
      shape(ball(0.12), '#ff3b30', { at: [0, -0.06, 0.42] }),
      shape(new THREE.ConeGeometry(0.2, 0.5, 12), '#38a3d8', { at: [0.08, 0.6, 0], turn: [0, 0, -0.2] }),
    ],
  },
  hermit: {
    skin: '#a87850', shirt: '#4b6b34', dots: '#79964f', shorts: '#5b4229',
    hat: () => [
      ...Array.from({ length: 9 }, (_, i) => {
        const a = (i / 9) * Math.PI * 2;
        return shape(new THREE.ConeGeometry(0.16, 0.5, 4), i % 2 ? '#3f9b52' : '#6e4a2a', { at: [Math.cos(a) * 0.32, 0.3, Math.sin(a) * 0.32], turn: [Math.sin(a) * 0.8, 0, -Math.cos(a) * 0.8] });
      }),
      shape(new THREE.ConeGeometry(0.34, 0.75, 8), '#6e5a48', { at: [0, -0.42, 0.2], turn: [Math.PI, 0, 0] }),
    ],
  },
};

export class Person {
  readonly root = new THREE.Group();
  private body = new THREE.Group();
  private head = new THREE.Group();
  private arms: THREE.Group[] = [];
  private legs: THREE.Group[] = [];
  private eyes: THREE.Mesh[] = [];
  private phase = 0;
  private strike = 0;
  private lean = 0;
  private ghost = false;

  constructor(private isKiller: boolean, look: number, killerLook: KillerLook) {
    const o = isKiller ? KILLERS[killerLook] : OUTFITS[look % OUTFITS.length];
    const dots = Array.from({ length: 13 }, (_, i) => {
      const a = i * 2.4;
      const y = 0.72 + ((i * 7) % 13) * 0.04;
      return shape(blob(0.055, 0), o.dots, { at: [Math.cos(a) * 0.345, y, Math.sin(a) * 0.31] });
    });
    this.body.add(solid([
      shape(pill(0.35, 0.34), o.shirt, { at: [0, 0.93, 0], size: [1, 1, 0.9] }),
      shape(tube(0.35, 0.31, 0.26, 14), o.shorts, { at: [0, 0.6, 0], size: [1, 1, 0.9] }),
      ...dots,
    ]));
    this.head.position.y = 1.62;
    this.head.add(solid([shape(ball(0.4, 18), o.skin, { size: [1, 0.95, 0.95] }), ...o.hat()]));
    for (const x of [-0.14, 0.14]) {
      const eye = new THREE.Mesh(ball(0.09, 12), eyeWhite);
      eye.position.set(x, 0.03, 0.35);
      eye.scale.set(0.85, 1.4, 0.55);
      this.eyes.push(eye);
      this.head.add(eye);
    }
    this.body.add(this.head);
    for (const side of [-1, 1]) {
      const arm = new THREE.Group();
      arm.position.set(side * 0.4, 1.17, 0);
      const parts = [
        shape(pill(0.115, 0.2), o.shirt, { at: [side * 0.03, -0.12, 0] }),
        shape(pill(0.09, 0.24), o.skin, { at: [side * 0.04, -0.36, 0] }),
        shape(ball(0.145), isKiller ? '#f4f1ea' : o.skin, { at: [side * 0.04, -0.58, 0] }),
      ];
      if (isKiller && side === 1) {
        parts.push(
          shape(tube(0.05, 0.05, 1.15, 8), '#7a5b3d', { at: [0.04, -0.62, 0.38], turn: [Math.PI / 2, 0, 0] }),
          shape(tube(0.24, 0.24, 0.56, 12), '#9b4f2a', { at: [0.04, -0.62, 0.95], turn: [0, 0, Math.PI / 2] }),
          shape(tube(0.255, 0.255, 0.1, 12), '#ffcf4a', { at: [0.24, -0.62, 0.95], turn: [0, 0, Math.PI / 2] }),
          shape(tube(0.255, 0.255, 0.1, 12), '#ffcf4a', { at: [-0.16, -0.62, 0.95], turn: [0, 0, Math.PI / 2] }),
        );
      }
      arm.add(solid(parts));
      this.arms.push(arm);
      this.body.add(arm);
      const leg = new THREE.Group();
      leg.position.set(side * 0.17, 0.52, 0);
      leg.add(solid([
        shape(pill(0.125, 0.14), o.shorts, { at: [0, -0.07, 0] }),
        shape(pill(0.1, 0.18), isKiller ? o.shorts : o.skin, { at: [0, -0.26, 0] }),
        shape(ball(0.15), isKiller ? '#2f2a28' : '#f4f1ea', { at: [0, -0.44, 0.06], size: [0.95, 0.6, 1.4] }),
      ]));
      this.legs.push(leg);
      this.root.add(leg);
    }
    this.root.add(this.body);
    if (isKiller) this.root.scale.set(1.6, 1.55, 1.6);
  }

  update(p: Player, dt: number, time: number): void {
    const [left, right] = this.arms;
    const run = Math.min(1, p.speed / 5);
    this.phase += dt * (this.isKiller ? 1.55 : 2.35) * p.speed;
    const step = Math.sin(this.phase) * run;
    this.root.position.set(p.x, p.y, p.z);
    this.root.rotation.y = p.yaw;
    this.root.visible = p.hiding < 0 && p.status !== 'escaped';

    this.legs[0].rotation.x = step * 0.95;
    this.legs[1].rotation.x = -step * 0.95;
    this.lean += (run * 0.16 - this.lean) * Math.min(1, dt * 8);
    this.body.rotation.set(this.lean, 0, Math.sin(this.phase) * 0.05 * run);
    this.body.position.y = Math.abs(Math.cos(this.phase)) * 0.06 * run + Math.sin(time * 2 + p.id) * 0.012;
    this.head.rotation.set(-this.lean * 0.8, Math.sin(time * 0.7 + p.id * 2) * 0.12 * (1 - run), 0);

    const holding = p.carry >= 0;
    const calm = Math.sin(time * 2 + p.id) * 0.05;
    left.rotation.set(holding ? -2.95 : -step * 1.05 + calm, 0, holding ? 0.25 : -0.14);
    right.rotation.set(holding ? -2.95 : step * 1.05 - calm, 0, holding ? -0.25 : 0.14);
    if (p.windup > 0) this.strike = 1;
    else this.strike = Math.max(0, this.strike - dt * 3.2);
    if (p.windup > 0) right.rotation.x = -2.9;
    else if (this.strike > 0) right.rotation.x = -2.9 + (1 - this.strike) * 3;

    const eyesOpen = p.status === 'down' ? 0.25 : p.stun > 0 ? 0.35 : p.safe > 0.4 ? 1.9 : Math.sin(time * 0.9 + p.id * 1.7) > 0.985 ? 0.15 : 1.4;
    for (const e of this.eyes) e.scale.y += (eyesOpen - e.scale.y) * Math.min(1, dt * 18);

    if (p.status === 'down') {
      this.root.rotation.set(-Math.PI / 2.15, p.yaw, 0, 'YXZ');
      this.root.position.y += 0.35;
      left.rotation.z = -1.1;
      right.rotation.z = 1.1;
    } else if (p.stun > 0.5) this.body.rotation.z = Math.sin(time * 9) * 0.22;
    if (p.status === 'ghost' && !this.ghost) this.becomeGhost();
    if (this.ghost) this.root.position.y += 0.35 + Math.sin(time * 2) * 0.12;
  }

  private becomeGhost(): void {
    this.ghost = true;
    const pale = new THREE.MeshStandardMaterial({ color: '#cfe8ff', emissive: '#7fb4e8', emissiveIntensity: 0.4, transparent: true, opacity: 0.4 });
    this.root.traverse((o) => {
      if (!(o instanceof THREE.Mesh) || this.eyes.includes(o)) return;
      o.material = pale;
      o.castShadow = false;
    });
    this.legs.forEach((l) => (l.visible = false));
  }
}
