/**
 * Your own arms, only while you hit something or swim. Made for the eye, not cut out of the body others see: a forearm
 * and a hand in one closed, smooth piece that never bends. There is an open hand for the water and a fist for blows.
 * Emotes take the hands others see you make (signs.ts), on the same forearm.
 * Skin, thickness, sleeves and gloves are each character's own.
 * Places are seen from the eye: +x right, +y up, -z ahead. Side 0 is the left arm, side 1 the right.
 */
import * as THREE from 'three';
import type { Mould } from './mould';
import { step } from './motion';
import { shapes } from './shapes';
import { WRIST, fetched as signsHere, handTurn, poseSign, signMesh, type SignKind } from './signs';

const { abs, max, min } = Math;

const vec = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

const FILES = import.meta.glob<string>('../hands/*.bin', { query: '?url', import: 'default', eager: true });

/** Fetched once, for the one character you are. */
const cache = new Map<string, Promise<Record<string, Mould>>>();
const fetched = (key: string) => shapes('moulds', FILES[`../hands/${key}.bin`]);

/** One side of a shape. Files hold the right one, with white where the skin goes. */
function sided(m: Mould, side: number, skin?: THREE.Color, slim = false): THREE.BufferGeometry {
  const [position, normal, color] = [m.position.slice(), m.normal.slice(), m.color.slice()];
  if (!side) for (let i = 0; i < position.length; i += 3) { position[i] *= -1; normal[i] *= -1; }
  // So near to the eye a forearm looks like a thigh. It gets thinner the further it is behind the fist.
  if (slim) for (let i = 0; i < position.length; i += 3) {
    const thin = 1 - 0.62 * step(0.07, 0.4, -position[i + 2]);
    position[i] *= thin; position[i + 1] *= thin;
  }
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
  if (key === 'fisherman' || key === 'hermit' || key === 'junkman') return { ...KILLER, wrist: -0.13 };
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
  /** Emotes: a hand that says something, how far its fingers close, and the way the forearm runs if not as `ahead`. */
  sign?: SignKind;
  curl?: number;
  fore?: THREE.Vector3;
}

/** A forearm without its hand, and the hand that goes on it. */
interface Hand { arm: THREE.Mesh; mesh: THREE.SkinnedMesh; bones: THREE.Bone[]; size: number }
/** How wide a speaking hand is at the wrist, and where it goes into the arm. */
const [CUFF, INTO] = [0.0575, 0.105];
function handOn(kind: SignKind, side: number, whole: THREE.Mesh, material: THREE.Material): Hand {
  const g = whole.geometry;
  const [at, color] = [g.getAttribute('position'), g.getAttribute('color')];
  let wide = 0;
  // The skin, or the glove, on the back of the hand.
  let skin = 0;
  for (let i = 0; i < at.count; i++) {
    if (abs(at.getZ(i) + 0.08) < 0.006) wide = max(wide, abs(at.getX(i)));
    if (abs(at.getZ(i)) + abs(at.getX(i)) < abs(at.getZ(skin)) + abs(at.getX(skin)) && at.getY(i) > 0) skin = i;
  }
  const size = wide / CUFF;
  const from = g.index!;
  const keep: number[] = [];
  for (let i = 0; i < from.count; i += 3) {
    const t = [from.getX(i), from.getX(i + 1), from.getX(i + 2)];
    if (t.some((v) => at.getZ(v) < -INTO * size)) keep.push(...t);
  }
  // Its end dips into the wrist, so no edge shows, however the hand bends.
  const cut = g.clone().setIndex(keep);
  const place = cut.getAttribute('position');
  for (const v of new Set(keep)) {
    const z = min(place.getZ(v), -INTO * size);
    const thin = 1 - 0.12 * step(-0.15, -0.115, z / size);
    place.setXYZ(v, place.getX(v) * thin, place.getY(v) * thin, z);
  }
  const arm = new THREE.Mesh(cut, material);
  arm.receiveShadow = true;
  arm.frustumCulled = false;
  // What is worn on that arm stays on it.
  for (const c of whole.children) arm.add(c.clone());
  const bones = [0, 1, 2].map(() => new THREE.Bone());
  const mesh = signMesh(kind, side, { color: [color.getX(skin), color.getY(skin), color.getZ(skin), Math.floor(color.getW(skin) * 0.5 + 0.002)], uv: [] }, material, bones);
  mesh.castShadow = false;
  return { arm, mesh, bones, size };
}
const [FORE, TURN, WRIST_AT] = [new THREE.Quaternion(), new THREE.Quaternion(), vec()];

export class OwnArms {
  /** Everything that hangs in the scene, hidden until it is needed: left open, right open, left fist, right fist. */
  readonly parts: THREE.Mesh[] = [];
  readonly to: Reach[] = [0, 1].map(() => ({ at: vec(), ahead: vec(0, 0, -1), back: vec(0, 1), fist: false }));

  /** Forearms and hands of emotes, made when they are first needed. */
  readonly root = new THREE.Group();
  private hands = new Map<string, Hand>();

  constructor(key: string, body: THREE.BufferGeometry, private material: THREE.Material) {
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
      m.geometry = sided((i % 2 ? undefined : made.other) ?? (i < 2 ? made.open : made.fist ?? made.open), i % 2, skin, i > 1 && key.length < 2);
      if (!made.left || i % 2) return;
      const more = new THREE.Mesh(sided(made.left, 0), material);
      more.frustumCulled = false;
      m.add(more);
      // It has to be drawn the same way as the arm it sits on.
      m.userData.inFront = undefined;
    }));
    // The hands of emotes come after everything that matters more.
    void cache.get(key)!.then(signsHere);
  }

  show(side: number, on: boolean): void {
    const { fist, sign } = this.to[side];
    // Nothing without a shape: the file may still be on its way.
    const there = on && !!this.parts[side].geometry.index;
    this.parts[side].visible = there && !fist && !sign;
    this.parts[side + 2].visible = there && fist && !sign;
    this.hands.forEach((h, name) => { if (name.endsWith(String(side))) h.arm.visible = h.mesh.visible = there && name === `${sign}${side}`; });
  }

  /** Puts one arm where `to` says, all in one piece. */
  pose(side: number): void {
    const { at, ahead, back, fist, sign, curl = 0, fore = ahead } = this.to[side];
    if (sign) {
      // The slimmer forearm of the fist.
      const whole = this.parts[side + 2];
      if (!whole.geometry.index || !signsHere()) return;
      let h = this.hands.get(sign + side);
      if (!h) {
        this.hands.set(sign + side, (h = handOn(sign, side, whole, this.material)));
        this.root.add(h.arm, h.mesh, ...h.bones);
      }
      handTurn(TURN, ahead, back);
      handTurn(FORE, fore, back);
      WRIST_AT.set(0, 0, -WRIST * h.size).applyQuaternion(TURN).add(at);
      poseSign(h.bones, WRIST_AT, FORE, TURN, h.size, curl);
      h.arm.position.copy(h.bones[0].position);
      h.arm.quaternion.copy(FORE);
      return;
    }
    const m = this.parts[side + (fist ? 2 : 0)];
    m.position.copy(at);
    handTurn(m.quaternion, ahead, back);
  }
}
