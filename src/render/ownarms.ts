/**
 * Your own arms, only while you hit something or swim. Made for the eye, not cut out of the body others see: a forearm
 * and a hand in one closed, smooth piece that never bends. There is an open hand for the water and a fist for blows.
 * Skin, thickness, sleeves and gloves are each character's own.
 * Places are seen from the eye: +x right, +y up, -z ahead. Side 0 is the left arm, side 1 the right.
 */
import * as THREE from 'three';
import type { Mould } from './mould';
import { unpack } from './pack';
import { lost } from '../net/newpage';

const vec = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

const FILES = import.meta.glob<string>('../hands/*.bin', { query: '?url', import: 'default', eager: true });

/** Fetched once, for the one character you are. */
const cache = new Map<string, Promise<Record<string, Mould>>>();
async function fetched(key: string): Promise<Record<string, Mould>> {
  for (let wait = 500; ; wait = Math.min(8000, wait * 2)) {
    try {
      const file = await fetch(FILES[`../hands/${key}.bin`]);
      if (!file.ok) {
        void lost();
        throw new Error(`${file.status}`);
      }
      return unpack(new Uint8Array(await new Response(file.body!.pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()));
    } catch {
      await new Promise((done) => setTimeout(done, wait));
    }
  }
}

/** One side of a shape. Files hold the right one, with white where the skin goes. */
function sided(m: Mould, side: number, skin?: THREE.Color): THREE.BufferGeometry {
  const [position, normal, color] = [m.position.slice(), m.normal.slice(), m.color.slice()];
  if (!side) for (let i = 0; i < position.length; i += 3) { position[i] *= -1; normal[i] *= -1; }
  if (skin) {
    const root = [Math.sqrt(skin.r), Math.sqrt(skin.g), Math.sqrt(skin.b)];
    for (let i = 0; i < color.length; i += 4) for (let k = 0; k < 3; k++) color[i + k] = root[k];
  }
  const index = m.index.slice();
  if (!side) for (let i = 0; i < index.length; i += 3) [index[i + 1], index[i + 2]] = [index[i + 2], index[i + 1]];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  g.setAttribute('color', new THREE.BufferAttribute(color, 4));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  return g;
}

/** The skin on this character's forearms, as the finished body has it. */
function skinOf(body: THREE.BufferGeometry): THREE.Color {
  const [bone, much, color] = [body.getAttribute('skinIndex'), body.getAttribute('skinWeight'), body.getAttribute('color')];
  const sum = new THREE.Color(0, 0, 0);
  let count = 0;
  for (let i = 0; i < color.count; i += 3) {
    if (Math.floor(color.getW(i) * 0.5 + 0.002) !== 1) continue;
    let fore = 0;
    for (let k = 0; k < 4; k++) if (bone.getComponent(i, k) === 5 || bone.getComponent(i, k) === 6) fore += much.getComponent(i, k);
    if (fore < 0.9) continue;
    sum.r += color.getX(i) ** 2; sum.g += color.getY(i) ** 2; sum.b += color.getZ(i) ** 2;
    count++;
  }
  return count ? sum.multiplyScalar(1 / count) : sum.set('#c09074');
}

// --- For signs.ts: the hands of the bodies others see ---

/** How a character's hand was made: where its wrist and finger joints lie past the end of the forearm, and whether it can open. */
export interface Make { wrist: number; knuckle: number; finger: number; fist: boolean; straight: boolean; size: number }
const KILLER = { knuckle: 1, finger: 1, fist: true, straight: false, size: 1 };
export const make = (key: string): Make => {
  if (key === 'clown') return { ...KILLER, wrist: -0.1 };
  if (key === 'fisherman' || key === 'hermit') return { ...KILLER, wrist: -0.13 };
  if (key === '6' || key === '7') return { wrist: 0, knuckle: 1, finger: 1, fist: true, straight: true, size: 1 };
  if (key === '4' || key === '5') return { wrist: 0, knuckle: 0.066, finger: 0.108, fist: false, straight: true, size: 0.82 };
  return { wrist: -0.055, knuckle: 0.022, finger: 0.066, fist: false, straight: false, size: [0.86, 1.06, 0.76, 1][Number(key)] ?? 0.9 };
};

// --- Where they are --------------------------------------------------------------------------------------------------

/** Where one arm should be. */
export interface Reach {
  /** The middle of the palm. */
  at: THREE.Vector3;
  /** The way the whole arm points. */
  ahead: THREE.Vector3;
  /** The way the back of the hand looks. */
  back: THREE.Vector3;
  fist: boolean;
  /** Emotes: a fist with one finger or the thumb out. */
  sign?: 'point' | 'thumb';
}

const M = new THREE.Matrix4();
const [X, Y, Z] = [vec(), vec(), vec()];

export class OwnArms {
  /** Everything that hangs in the scene, hidden until it is needed: left open, right open, left fist, right fist. */
  readonly parts: THREE.Mesh[] = [];
  readonly to: Reach[] = [0, 1].map(() => ({ at: vec(), ahead: vec(0, 0, -1), back: vec(0, 1), fist: false }));

  constructor(key: string, body: THREE.BufferGeometry, material: THREE.Material) {
    // Killers' files have their own colours.
    const skin = key.length > 1 ? undefined : skinOf(body);
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Mesh(new THREE.BufferGeometry(), material);
      m.frustumCulled = m.visible = false;
      m.receiveShadow = true;
      this.parts.push(m);
    }
    if (!cache.has(key)) cache.set(key, fetched(key));
    void cache.get(key)!.then((made) => this.parts.forEach((m, i) => {
      m.geometry = sided(i < 2 ? made.open : made.fist, i % 2, skin);
      if (!made.left || i % 2) return;
      const more = new THREE.Mesh(sided(made.left, 0), material);
      more.frustumCulled = false;
      m.add(more);
      // It has to be drawn the same way as the arm it sits on.
      m.userData.inFront = undefined;
    }));
  }

  show(side: number, on: boolean): void {
    const { fist } = this.to[side];
    this.parts[side].visible = on && !fist;
    this.parts[side + 2].visible = on && fist;
  }

  /** Puts one arm where `to` says, all in one piece. */
  pose(side: number): void {
    const { at, ahead, back, fist } = this.to[side];
    const m = this.parts[side + (fist ? 2 : 0)];
    Z.copy(ahead).normalize();
    Y.copy(back).addScaledVector(Z, -back.dot(Z)).normalize();
    X.crossVectors(Y, Z);
    m.position.copy(at);
    m.quaternion.setFromRotationMatrix(M.makeBasis(X, Y, Z));
  }
}
