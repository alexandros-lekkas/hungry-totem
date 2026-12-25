/**
 * Hands that say something: open, pointing, thumb up. Bodies are made with one resting hand, so for as long as an emote
 * needs another, that hand is left out of the body and one of these hangs from the wrist in its place, in the same skin.
 * Nothing here is loaded or made before somebody emotes. signshape.ts is how the hands were sculpted.
 */
import * as THREE from 'three';
import { FORE, type Mould } from './mould';
import type { Frame } from './outfits';
import { make, type Make } from './ownarms';
import { unpack } from './pack';

export type SignKind = 'open' | 'point' | 'thumb';
/** What one hand says. Directions are seen from the chest. */
export interface Sign {
  kind: SignKind;
  /** The way the fingers point, and the way the back of the hand looks. */
  ahead: THREE.Vector3;
  back: THREE.Vector3;
  /** How far the fingers close, 0 to 1. */
  curl: number;
  /** 0: in line with the arm. 1: as asked. */
  much: number;
}

/** From here on fingers bend. */
const KNUCKLE = 0.026;
/** From the palm back to the wrist. */
export const WRIST = 0.07;
const FILES = import.meta.glob<string>('../hands/signs.bin', { query: '?url', import: 'default', eager: true });
let shapes: Record<string, Mould> | undefined;
let asked = 0;
/** Fetched when somebody emotes for the first time. Until it is here they gesture with the hand they have. */
export function fetched(): boolean {
  if (shapes || asked > performance.now()) return !!shapes;
  asked = performance.now() + 5000;
  void fetch(FILES['../hands/signs.bin']).then(async (file) => {
    if (file.ok) shapes = unpack(new Uint8Array(await new Response(file.body!.pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()));
  }).catch(() => undefined);
  return false;
}

/** The open hand for the arms of the first person, once it is here. */
export const openHand = (): Mould | undefined => (fetched() ? shapes!.open : undefined);

/** How big this person's hand is. */
export const signSize = (key: string, m: Make): number => (key.length > 1 ? 1.62 : m.size * 1.12);

interface Bare { geometry: THREE.BufferGeometry; color: number[]; uv: number[] }
const bare = new WeakMap<THREE.BufferGeometry, (Bare | undefined)[]>();
/** One has been cut for this picture. That takes a while, and when everybody dances at once it would all fall into one. */
let busy = false;
/** Begun ahead of time and not finished yet. */
const begun = new WeakMap<THREE.BufferGeometry, (Generator<void, Bare> | undefined)[]>();
/** The same body without one hand (or both, side 2), and what that hand's skin looks like. */
function without(body: THREE.BufferGeometry, side: number, f: Frame, m: Make, size: number): Bare {
  const had = bare.get(body)?.[side];
  if (had) return had;
  const work = begun.get(body)?.[side] ?? cutting(body, side, f, m, size);
  for (;;) {
    const { done, value } = work.next();
    if (!done) continue;
    busy = true;
    // When this picture is done with.
    queueMicrotask(() => (busy = false));
    return value;
  }
}
/** So many corners in one step: well under a millisecond, or a few on a slow computer. */
const STEP = 2047;
function* cutting(body: THREE.BufferGeometry, side: number, f: Frame, m: Make, size: number): Generator<void, Bare> {
  const [at, bone, much, paint, map] = ['position', 'skinIndex', 'skinWeight', 'color', 'uv'].map((n) => body.getAttribute(n));
  const down = new THREE.Vector3(f.hand[0] - f.elbow[0], f.hand[1] - f.elbow[1], f.hand[2] - f.elbow[2]).normalize();
  const way = m.straight ? new THREE.Vector3(0, -1, 0) : down;
  const wrist = new THREE.Vector3(...f.hand).addScaledVector(down, m.wrist);
  const gone = new Uint8Array(at.count);
  /** Of the forearm, and how far before the cut (below 0). */
  const along = new Float32Array(at.count).fill(-9);
  for (let i = 0; i < at.count; i++) {
    if ((i & STEP) === STEP) yield;
    let fore = 0;
    for (let k = 0; k < 4; k++) if (bone.getComponent(i, k) >= FORE && bone.getComponent(i, k) < FORE + 2) fore += much.getComponent(i, k);
    const x = at.getX(i);
    if (fore < 0.5 || (side < 2 && x < 0 !== (side === 1))) continue;
    const [dx, dy, dz] = [Math.abs(x) - wrist.x, at.getY(i) - wrist.y, at.getZ(i) - wrist.z];
    along[i] = dx * way.x + dy * way.y + dz * way.z;
    gone[i] = along[i] > 0.004 ? 1 : 0;
  }
  const from = body.index!;
  const [first, count] = [body.drawRange.start, Math.min(body.drawRange.count, from.count - body.drawRange.start)];
  // A killer has eighty thousand triangles: no lists of three, no calls.
  const corners = from.array;
  const keep = new Uint32Array(count);
  const used = new Uint8Array(at.count);
  const lost: number[] = [];
  let n = 0;
  for (let i = first; i < first + count; i += 3) {
    if ((i - first) % 24576 === 24573) yield;
    const [a, b, c] = [corners[i], corners[i + 1], corners[i + 2]];
    if (gone[a] && gone[b] && gone[c]) { lost.push(a); continue; }
    used[a] = used[b] = used[c] = 1;
    keep[n++] = a;
    keep[n++] = b;
    keep[n++] = c;
  }
  // Triangles across the cut still hold on to a knuckle or a finger tip, and some forearms are thicker than the new
  // wrist: the end is drawn in to a round stump that fits inside it.
  const facing = body.getAttribute('normal');
  const [place, turned] = [new Float32Array(at.count * 3), new Float32Array(at.count * 3)];
  for (let i = 0; i < at.count; i++) {
    if ((i & STEP) === STEP) yield;
    const o = i * 3;
    place[o] = at.getX(i);
    place[o + 1] = at.getY(i);
    place[o + 2] = at.getZ(i);
    turned[o] = facing.getX(i);
    turned[o + 1] = facing.getY(i);
    turned[o + 2] = facing.getZ(i);
  }
  for (let v = 0; v < at.count; v++) {
    if ((v & 8191) === 8191) yield;
    const d = along[v];
    if (!used[v] || d < -0.075 * size) continue;
    const k = at.getX(v) < 0 ? -1 : 1;
    A.set(at.getX(v) * k, at.getY(v), at.getZ(v)).sub(wrist).addScaledVector(way, -d);
    const wide = A.length();
    const most = 0.036 * size + Math.max(0, -d) * 0.55;
    if (!gone[v] && wide <= most) continue;
    A.clampLength(0, most);
    B.copy(A).normalize();
    if (wide > 0.004) turned.set([B.x * k, B.y, B.z], v * 3);
    A.add(wrist).addScaledVector(way, Math.min(d, 0));
    place.set([A.x * k, A.y, A.z], v * 3);
  }
  yield;
  const g = new THREE.BufferGeometry();
  g.userData.keep = true;
  // Or thrift.ts measures it all over again.
  g.boundingSphere = body.boundingSphere?.clone() ?? null;
  // The same numbers in buffers of their own: thrift.ts throws the body's away once when its simpler versions arrive.
  for (const [name, a] of Object.entries(body.attributes)) g.setAttribute(name, new THREE.BufferAttribute(a.array, a.itemSize, a.normalized));
  g.setAttribute('position', new THREE.BufferAttribute(place, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(turned, 3));
  g.setIndex(new THREE.BufferAttribute(at.count > 65535 ? keep.slice(0, n) : Uint16Array.from(keep.subarray(0, n)), 1));
  // The skin of the back of the hand: the commonest colour there.
  const like = lost.length ? lost.map((v) => ({ v, l: paint.getX(v) + paint.getY(v) + paint.getZ(v) })).sort((a, b) => a.l - b.l)[Math.floor(lost.length / 2)].v : 0;
  let list = bare.get(body);
  if (!list) bare.set(body, (list = []));
  const going = begun.get(body);
  if (going) going[side] = undefined;
  return (list[side] = { geometry: g, color: [paint.getX(like), paint.getY(like), paint.getZ(like), Math.floor(paint.getW(like) * 0.5 + 0.002)], uv: map ? [map.getX(like), map.getY(like)] : [] });
}

const [A, B, X] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
const [Q, R] = [new THREE.Quaternion(), new THREE.Quaternion()];
const M = new THREE.Matrix4();
const NONE = new THREE.Matrix4();
/** A turn that brings +z onto `ahead` and +y as near as it can to `back`. */
export function handTurn(out: THREE.Quaternion, ahead: THREE.Vector3, back: THREE.Vector3): THREE.Quaternion {
  A.copy(ahead).normalize();
  B.copy(back).addScaledVector(A, -back.dot(A)).normalize();
  return out.setFromRotationMatrix(M.makeBasis(X.crossVectors(B, A), B, A));
}

/** Colours one of the shapes for one body and hangs it on three joints: forearm, hand and fingers. */
export function signMesh(kind: SignKind, side: number, skin: { color: number[]; uv: number[] }, material: THREE.Material, bones: THREE.Bone[]): THREE.SkinnedMesh {
  const { position, normal, index, color: open } = shapes![kind];
  const count = open.length / 4;
  const g = new THREE.BufferGeometry();
  const flip = (from: Float32Array) => (side ? from : from.map((v, i) => (i % 3 ? v : -v)));
  g.setAttribute('position', new THREE.BufferAttribute(flip(position), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(flip(normal), 3));
  const color = new Float32Array(count * 4);
  const uv = new Float32Array(count * 2);
  const [joints, weights] = [new Uint16Array(count * 4), new Float32Array(count * 4)];
  const smooth = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  for (let i = 0; i < count; i++) {
    const z = position[i * 3 + 2];
    color.set([skin.color[0], skin.color[1], skin.color[2], 2 * (skin.color[3] + 0.9375 * open[i * 4])], i * 4);
    uv.set(skin.uv.length ? skin.uv : [0, 0], i * 2);
    const fore = 1 - smooth(-0.115, -0.06, z);
    const finger = kind === 'open' && position[i * 3] < 0.085 ? smooth(KNUCKLE - 0.018, KNUCKLE + 0.024, z) : 0;
    joints.set([0, 1, 2, 0], i * 4);
    weights.set([fore, 1 - fore - finger, finger, 0], i * 4);
  }
  g.setAttribute('color', new THREE.BufferAttribute(color, 4));
  if (skin.uv.length) g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(joints, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(weights, 4));
  g.setIndex(new THREE.BufferAttribute(side ? index : index.map((_, i) => index[i - (i % 3) + 2 - (i % 3)]), 1));
  const mesh = new THREE.SkinnedMesh(g, material);
  mesh.frustumCulled = false;
  // It is always drawn, so nobody needs to know how far it reaches. three.js would measure every corner of it.
  mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 1);
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.bind(new THREE.Skeleton(bones, [NONE, NONE, new THREE.Matrix4().makeTranslation(0, -0.008, -KNUCKLE)]), NONE);
  return mesh;
}
/** Puts the three joints of such a hand where they belong: the wrist, the way the forearm runs, and the hand itself. */
export function poseSign(bones: THREE.Bone[], wrist: THREE.Vector3, fore: THREE.Quaternion, turn: THREE.Quaternion, size: number, curl: number): void {
  const [f, h, k] = bones;
  h.quaternion.copy(turn);
  h.position.set(0, 0, WRIST * size).applyQuaternion(turn).add(wrist);
  f.quaternion.copy(fore);
  f.position.set(0, 0, WRIST * size).applyQuaternion(fore).add(wrist);
  k.position.set(0, 0.008 * size, KNUCKLE * size).applyQuaternion(turn).add(h.position);
  k.quaternion.copy(turn).multiply(Q.setFromAxisAngle(X.set(1, 0, 0), curl * 1.5));
  for (const b of bones) b.scale.setScalar(size);
}

/** Not drawn. But whatever has it is sent to the graphics card. */
const SENT = new THREE.MeshBasicMaterial({ visible: false });

/** The speaking hands of one body, seen from outside. */
export class Signs {
  private made: Make;
  private size: number;
  private hands = new Map<string, { mesh: THREE.SkinnedMesh; bones: THREE.Bone[] }>();
  private shown = '';
  constructor(key: string, private body: THREE.BufferGeometry, private mesh: THREE.SkinnedMesh, private f: Frame) {
    this.made = make(key);
    this.size = signSize(key, this.made);
  }

  /** What saying this will take, in small steps. `true`: go on in the next picture. */
  *ahead(says: [kind: SignKind, side: number][]): Generator<boolean | void> {
    while (!fetched()) yield true;
    const { body } = this;
    for (const [n, [kind, side]] of says.entries()) {
      // The second hand speaks while the first one does.
      const cut = n ? 2 : side;
      if (!bare.get(body)?.[cut]) {
        let list = begun.get(body);
        if (!list) begun.set(body, (list = []));
        yield* (list[cut] ??= cutting(body, cut, this.f, this.made, this.size));
        const sent = new THREE.Mesh(bare.get(body)![cut]!.geometry, SENT);
        sent.frustumCulled = false;
        yield true;
        this.mesh.parent?.add(sent);
        yield true;
        sent.removeFromParent();
      }
      if (!this.hands.has(kind + side)) this.hand(kind, side, cut).mesh.visible = false;
      yield true;
    }
  }
  private hand(kind: SignKind, side: number, cut: number) {
    const joints = [0, 1, 2].map(() => new THREE.Bone());
    const h = { bones: joints, mesh: signMesh(kind, side, without(this.body, cut, this.f, this.made, this.size), this.mesh.material as THREE.Material, joints) };
    this.hands.set(kind + side, h);
    this.mesh.parent!.add(h.mesh, ...joints);
    return h;
  }

  /** `bones` are the body's own, already where they are this frame; `chest` is how the chest is turned. */
  update(signs: (Sign | undefined)[], on: boolean, bones: THREE.Bone[], tips: THREE.Vector3[], chest: THREE.Quaternion): void {
    let says = signs.map((s) => (on && s && s.much > 0.12 && fetched() ? s : undefined));
    const cut = says[0] && says[1] ? 2 : says[1] ? 1 : 0;
    // Its turn comes a picture later. Until then they gesture with the hand they have.
    if (says.some(Boolean) && !bare.get(this.body)?.[cut] && busy) says = [undefined, undefined];
    const now = says.map((s) => s?.kind ?? '').join();
    if (now !== this.shown) {
      this.shown = now;
      const side = says[0] && says[1] ? 2 : says[1] ? 1 : says[0] ? 0 : -1;
      this.mesh.geometry = side < 0 ? this.body : without(this.body, side, this.f, this.made, this.size).geometry;
      this.hands.forEach((h, name) => (h.mesh.visible = says.some((s, i) => s && name === s.kind + i)));
    }
    says.forEach((s, side) => {
      if (!s) return;
      const h = this.hands.get(s.kind + side) ?? this.hand(s.kind, side, says[0] && says[1] ? 2 : side);
      h.mesh.material = this.mesh.material;
      const from = bones[FORE + side].position;
      const way = A.copy(tips[side]).sub(from).normalize().clone();
      const wrist = way.clone().multiplyScalar(this.made.wrist).add(tips[side]);
      const back = s.back.clone().applyQuaternion(chest);
      const fore = handTurn(new THREE.Quaternion(), way, back);
      handTurn(R, s.ahead.clone().applyQuaternion(chest), back);
      poseSign(h.bones, wrist, fore, Q.copy(fore).slerp(R, Math.min(1, s.much)).clone(), this.size, s.curl);
    });
  }
}
