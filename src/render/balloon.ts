/**
 * The field radio, and the balloon that answers it (sim/balloon.ts). What is far out is drawn closer and smaller, since the
 * camera sees 150 m.
 * Its canvas lies beside the basket, crawls, bulges and stands up as it fills: one mesh whose
 * points are worked out from how much air is in it, and only while that changes. The flame lights it from within.
 */
import * as THREE from 'three';
import type { World } from '../sim/game';
import { FLARE_BURNS, FLARE_FALLS, HANGS, basketAt, breath, landed, placeIn, type Balloon } from '../sim/balloon';
import { EDGE, landHeight } from '../sim/island';
import { ball, box, join, shape, solid, surface, tube } from './kit';
import { CANVAS, IRON, SMOOTH, WOOD_X, WOOD_Z } from './patterns';
import { GLOW_MAP } from './sky';
import { tone } from './sculpt';
import { rimmed } from './surface';

const RED = new THREE.Color('#ff4326');
const FLAME = new THREE.Color('#ff9a3c');
const [ROUND, LONG] = [24, 18];
/** Both sides of a seam have points of their own, so the stripes have clean edges. */
const COLS = Array.from({ length: (ROUND / 2) * 3 }, (_, i) => ({ stripe: Math.floor(i / 3), at: (Math.floor(i / 3) * 2 + (i % 3)) / ROUND }));
const WIDTH = COLS.length;
/** From the mouth to the crown, and how wide it is on the way. */
const HIGH = 8.6;
const WIDE = 3.7;
const MOUTH = 2.55;
const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** Half the width, from the mouth (0) to the crown (1). */
const girth = (u: number) => (u < 0.62 ? 0.17 + 0.83 * Math.sin((u / 0.62) * Math.PI * 0.5) ** 1.25 : Math.sqrt(Math.max(0, 1 - ((u - 0.62) / 0.38) ** 2)));

/** The canvas lights up in its own colours. */
function lit(): THREE.MeshStandardMaterial {
  const m = rimmed(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide, emissive: FLAME, emissiveIntensity: 0 }), 0.12);
  const before = m.onBeforeCompile;
  const key = m.customProgramCacheKey();
  m.onBeforeCompile = (shader, renderer) => {
    before.call(m, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance *= vColor.rgb * vColor.rgb * 2.2;');
  };
  m.customProgramCacheKey = () => `${key} balloon`;
  return m;
}

function canvas(): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  const n = WIDTH * (LONG + 1);
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
  const color = new Float32Array(n * 4);
  const [red, cream] = [tone('#b8382c'), tone('#e6d3ae')];
  for (let j = 0; j <= LONG; j++) for (let i = 0; i < WIDTH; i++) {
    const c = COLS[i].stripe % 2 ? cream : red;
    // Sooty at the mouth, a dark ring below the crown.
    const dim = j === 0 ? 0.35 : j === LONG - 3 ? 0.55 : 1;
    color.set([c.r * dim, c.g * dim, c.b * dim, CANVAS], (j * WIDTH + i) * 4);
  }
  g.setAttribute('color', new THREE.BufferAttribute(color, 4));
  const index: number[] = [];
  for (let j = 0; j < LONG; j++) for (let i = 0; i < WIDTH; i++) {
    if (i % 3 === 2) continue;
    const a = j * WIDTH + i;
    index.push(a, a + 1, a + WIDTH, a + 1, a + WIDTH + 1, a + WIDTH);
  }
  g.setIndex(index);
  return g;
}

function basket(): THREE.Object3D {
  const parts: THREE.BufferGeometry[] = [shape(box(1.5, 0.1, 1.5), '#6f4c2d', WOOD_X, { at: [0, 0.12, 0] })];
  for (let k = 0; k < 4; k++) {
    const [s, c] = [Math.sin(k * Math.PI / 2), Math.cos(k * Math.PI / 2)];
    const turn: [number, number, number] = [0, (k * Math.PI) / 2, 0];
    // Woven: bands one over the other, every second one a little further out.
    for (let i = 0; i < 6; i++) {
      const out = 0.71 + (i % 2) * 0.025;
      parts.push(shape(box(1.52, 0.17, 0.07), ['#a87a45', '#96693a'][i % 2], WOOD_X, { at: [s * out, 0.22 + i * 0.16, c * out], turn }));
    }
    for (const x of [-0.42, 0, 0.42]) parts.push(shape(box(0.07, 0.96, 0.05), '#7d5630', WOOD_Z, { at: [s * 0.765 + c * x, 0.62, c * 0.765 - s * x], turn }));
    // A padded rim, and a post at each corner up to the burner.
    parts.push(shape(tube(0.075, 0.075, 1.56, 10), '#7a2f26', CANVAS, { at: [s * 0.73, 1.14, c * 0.73], turn: [0, (k * Math.PI) / 2, Math.PI / 2] }));
    const [x, z] = [(s + c) * 0.7, (c - s) * 0.7];
    parts.push(shape(tube(0.028, 0.035, 1.25, 8), '#4a4f54', IRON, { at: [x * 0.86, 1.72, z * 0.86], turn: [-z * 0.32, 0, x * 0.32] }));
  }
  for (const turn of [0, Math.PI / 2]) parts.push(shape(box(1.05, 0.05, 0.06), '#4a4f54', IRON, { at: [0, 2.31, 0], turn: [0, turn, 0] }));
  parts.push(shape(tube(0.2, 0.13, 0.3, 14), '#7d858b', IRON, { at: [0, 2.4, 0] }), shape(tube(0.13, 0.13, 0.42, 14), '#a8392d', SMOOTH, { at: [0.3, 0.42, 0.3] }));
  // Sandbags.
  for (let k = 0; k < 4; k++) parts.push(shape(ball(0.17, 10), '#b9a27a', CANVAS, { at: [Math.sin(k * 1.57) * 0.88 + Math.cos(k * 1.57) * 0.36, 0.72, Math.cos(k * 1.57) * 0.88 - Math.sin(k * 1.57) * 0.36], size: [0.85, 1.25, 0.85] }));
  return solid(parts, surface);
}

/** A tongue of fire from the origin upwards, bright at the root and gone at the tip, with a second one inside. */
function flame(): THREE.BufferGeometry {
  const at: number[] = [];
  const color: number[] = [];
  const index: number[] = [];
  const [root, tip] = [new THREE.Color('#ffb04a'), new THREE.Color('#e0481a')];
  for (const [wide, high, blue] of [[1, 1, 0], [0.5, 0.62, 0.5]]) {
    const first = at.length / 3;
    for (let j = 0; j <= 9; j++) for (let i = 0; i <= 12; i++) {
      const [u, a] = [j / 9, (i / 12) * Math.PI * 2];
      const r = wide * (0.09 + 0.13 * Math.sin(Math.min(1, u * 2.6) * Math.PI * 0.5)) * (1 - u) ** 0.7;
      at.push(Math.cos(a) * r, u * high, Math.sin(a) * r);
      const c = root.clone().lerp(tip, u);
      const k = (1 - u) ** 1.2 * 0.62;
      color.push(c.r * k, c.g * k, (c.b + blue * (1 - u)) * k);
      if (j && i) { const n = first + j * 13 + i; index.push(n, n - 1, n - 13, n - 1, n - 14, n - 13); }
    }
  }
  const g = new THREE.BufferGeometry().setIndex(index);
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  return g;
}

/** Four ropes to pegs in the ground. They go tight as it fills. */
function ropes(at: Balloon['at'], yaw: number): THREE.Object3D {
  const parts: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 4; k++) {
    const a = k * 1.571 + 0.785;
    const [x, z] = [Math.sin(a) * 2.7, Math.cos(a) * 2.7];
    const [s, c] = [Math.sin(yaw), Math.cos(yaw)];
    const y = landHeight(at.x + x * c + z * s, at.z + z * c - x * s) - at.y;
    const [from, to] = [new THREE.Vector3(Math.sin(a) * 1.02, 1.05, Math.cos(a) * 1.02), new THREE.Vector3(x, y + 0.2, z)];
    const mid = from.clone().lerp(to, 0.5);
    const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize()));
    parts.push(shape(tube(0.022, 0.022, from.distanceTo(to), 6), '#c6b083', SMOOTH, { at: [mid.x, mid.y, mid.z], turn: [e.x, e.y, e.z] }));
    parts.push(shape(tube(0.05, 0.025, 0.5, 7), '#7d5630', WOOD_Z, { at: [x, y + 0.12, z], turn: [Math.cos(a) * 0.3, 0, -Math.sin(a) * 0.3] }));
  }
  return solid(parts, surface);
}

/** The bell of a loudspeaker, open towards +z. */
const horn = () => new THREE.LatheGeometry([[0.045, -0.2], [0.05, 0], [0.075, 0.16], [0.13, 0.3], [0.24, 0.4], [0.31, 0.43], [0.32, 0.46], [0.28, 0.43], [0.1, 0.28], [0, 0.2]].map(([x, y]) => new THREE.Vector2(x, y)), 18).rotateX(Math.PI / 2);

/** On two crates: a set with a big round dial, a crank and a handset, and a mast with two loudspeakers and a red lamp. */
function radioSet(): { root: THREE.Group; crank: THREE.Object3D; set: THREE.Group; dial: THREE.MeshBasicMaterial; needle: THREE.Object3D; shine: THREE.Sprite; lamp: THREE.MeshBasicMaterial; halo: THREE.Sprite; loud: THREE.MeshStandardMaterial; glassy: THREE.Object3D } {
  const [GREEN, DARK, STEEL] = ['#5d6b42', '#33383a', '#8b9296'];
  const table = solid([
    shape(box(1.0, 0.44, 0.72), '#7b5a35', WOOD_X, { at: [0, 0.2, 0] }),
    ...[-0.4, 0.4].map((x) => shape(box(0.09, 0.46, 0.76), '#5f4326', WOOD_Z, { at: [x, 0.2, 0] })),
    shape(box(0.86, 0.2, 0.6), '#8a673f', WOOD_X, { at: [0, 0.52, 0] }),
    // The mast, its stays and the wire down to the set.
    shape(tube(0.035, 0.06, 6.7, 8), STEEL, IRON, { at: [-0.62, 3.3, -0.3] }),
    ...[4.6, 5.3, 6].map((y, i) => shape(tube(0.02, 0.02, 1.4 - i * 0.3, 6), STEEL, IRON, { at: [-0.62, y, -0.3], turn: [0, 0, Math.PI / 2] })),
    shape(tube(0.1, 0.12, 0.06, 10), DARK, IRON, { at: [-0.62, 6.66, -0.3] }),
    shape(tube(0.013, 0.013, 2.6, 5), DARK, SMOOTH, { at: [-0.46, 2.2, -0.24], turn: [0, 0, 0.13] }),
  ], surface);
  // Heard from both sides, and known for what it is from both sides, over any fence: they glow a little by themselves.
  const loud = rimmed(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide, emissive: '#d98a3c' }), 0.12);
  const horns = solid([
    shape(horn().scale(1.7, 1.7, 1.7), '#d8cba6', SMOOTH, { at: [-0.62, 3.6, 0], turn: [0.12, 0.3, 0] }),
    shape(horn().scale(1.7, 1.7, 1.7), '#d8cba6', SMOOTH, { at: [-0.62, 3.6, -0.6], turn: [0.12, Math.PI + 0.3, 0] }),
    shape(tube(0.12, 0.12, 0.7, 12), '#a8392d', SMOOTH, { at: [-0.62, 3.6, -0.3], turn: [Math.PI / 2, 0, 0.3] }),
  ], loud);
  const set = new THREE.Group();
  set.position.y = 0.62;
  set.scale.setScalar(1.28);
  const front: THREE.BufferGeometry[] = [
    shape(box(0.74, 0.48, 0.4), GREEN, SMOOTH, { at: [0, 0.25, 0] }),
    shape(box(0.68, 0.42, 0.03), '#46522f', SMOOTH, { at: [0, 0.25, 0.2] }),
    // A raised carry handle and a slotted grille beside the tuning dial.
    ...[-0.215, 0.215].map((x) => shape(box(0.06, 0.11, 0.055), STEEL, IRON, { at: [x, 0.535, 0] })),
    ...Array.from({ length: 6 }, (_, i) => shape(box(0.092, 0.024, 0.012), '#211f19', SMOOTH, { at: [-0.118, 0.13 + i * 0.05, 0.217] })),
    shape(tube(0.03, 0.03, 0.5, 8), DARK, SMOOTH, { at: [0, 0.59, 0], turn: [0, 0, Math.PI / 2] }),
    shape(tube(0.175, 0.175, 0.05, 24), '#b9a36a', SMOOTH, { at: [0.13, 0.27, 0.215], turn: [Math.PI / 2, 0, 0] }),
    ...[0.38, 0.27, 0.15].map((y) => shape(tube(0.038, 0.045, 0.06, 12), y > 0.3 ? '#d34a2c' : '#ead7ab', SMOOTH, { at: [-0.25, y, 0.235], turn: [Math.PI / 2, 0, 0] })),
    // The handset on its hook.
    shape(tube(0.033, 0.033, 0.24, 8), DARK, SMOOTH, { at: [-0.42, 0.3, 0.08] }),
    ...[0.18, 0.42].map((y) => shape(ball(0.068, 9), DARK, SMOOTH, { at: [-0.42, y, 0.11] })),
  ];
  const dial = new THREE.MeshBasicMaterial({ color: '#2a2417' });
  const glass = new THREE.Mesh(new THREE.CircleGeometry(0.155, 28), dial);
  glass.position.set(0.13, 0.27, 0.243);
  // Its marks and its hand are dark on the light.
  const ink = new THREE.MeshBasicMaterial({ color: '#2b1a0c' });
  glass.add(new THREE.Mesh(join(Array.from({ length: 9 }, (_, i) => {
    const a = -1.9 + i * 0.475;
    return new THREE.PlaneGeometry(0.012, i % 2 ? 0.025 : 0.045).rotateZ(-a).translate(Math.sin(a) * 0.125, Math.cos(a) * 0.125, 0.003);
  })), ink));
  const needle = new THREE.Mesh(join([new THREE.PlaneGeometry(0.014, 0.13).translate(0, 0.05, 0), new THREE.CircleGeometry(0.023, 12)]), ink);
  needle.position.z = 0.005;
  glass.add(needle);
  const shine = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW_MAP, color: '#ffb95e', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  shine.position.set(0.13, 0.27, 0.34);
  const crank = solid([
    shape(tube(0.02, 0.02, 0.14, 8), STEEL, IRON, { at: [0.07, 0, 0], turn: [0, 0, Math.PI / 2] }),
    shape(box(0.03, 0.24, 0.045), STEEL, IRON, { at: [0.13, 0.1, 0] }),
    shape(tube(0.03, 0.03, 0.13, 10), '#8c3a2c', SMOOTH, { at: [0.2, 0.2, 0], turn: [0, 0, Math.PI / 2] }),
  ], surface);
  crank.position.set(0.37, 0.24, 0);
  crank.castShadow = horns.castShadow = false;
  set.add(solid(front, surface), glass, crank, shine);
  const lamp = new THREE.MeshBasicMaterial({ color: '#3a0f0c', fog: false });
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 8), lamp);
  bulb.position.set(-0.62, 6.78, -0.3);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW_MAP, color: '#ff4a32', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  halo.position.copy(bulb.position);
  const root = new THREE.Group();
  root.add(table, horns, set, bulb, halo);
  return { root, crank, set, dial, needle, shine, lamp, halo, loud, glassy: glass };
}

/** Look across edges shared by all three ground meshes. The hill must clear the lamp by a metre even on the coarsest one. */
function behindHill(eye: THREE.Vector3, lamp: THREE.Vector3): boolean {
  const across = Math.abs(lamp.x - eye.x) > Math.abs(lamp.z - eye.z);
  const a = across ? eye.x : eye.z;
  const b = across ? lamp.x : lamp.z;
  for (let edge = Math.ceil((Math.min(a, b) + EDGE) / 4) * 4 - EDGE; edge < Math.max(a, b); edge += 4) {
    const t = (edge - a) / (b - a);
    if (t < 0.1 || t > 0.95) continue;
    const at = across ? eye.z + t * (lamp.z - eye.z) : eye.x + t * (lamp.x - eye.x);
    const top = eye.y + t * (lamp.y - eye.y) + 1.15;
    const height = (u: number) => across ? landHeight(edge, u) : landHeight(u, edge);
    if (height(at) < top) continue;
    const clears = (step: number) => {
      const lo = Math.floor((at + EDGE) / step) * step - EDGE;
      return height(lo) + (height(lo + step) - height(lo)) * (at - lo) / step >= top;
    };
    if (clears(2) && clears(4)) return true;
  }
  return false;
}

export class BalloonScene {
  readonly root = new THREE.Group();
  sparks: { x: number; y: number; z: number; power: number; color?: THREE.Color; reach?: number }[] = [];
  private readonly radio = radioSet();
  private pegged = false;
  private busy = 0;
  private readonly lamp = new THREE.Vector3();
  private readonly checked = new THREE.Vector3();
  private nextCheck = 0;
  private readonly stuff = lit();
  private readonly cloth = new THREE.Mesh(canvas(), this.stuff);
  private readonly body = new THREE.Group();
  private ropes = new THREE.Object3D();
  private readonly fire = new THREE.Mesh(flame(), new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide }));
  private readonly glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW_MAP, color: FLAME, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  /** The light they threw down: its core and its red halo. */
  private readonly star = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), new THREE.MeshBasicMaterial({ color: '#ffd9c0', fog: false }));
  private readonly red = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW_MAP, color: '#ff3a24', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  /** Its smoke, lit red from below: over the trees one sees where it lies. */
  private readonly smoke = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW_MAP, color: '#ff3a24', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  /** Before anybody calls it hangs on this, from the top of the radio's mast. */
  private readonly rope = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, HANGS - 6.6, 5), new THREE.MeshStandardMaterial({ color: '#c6b083', roughness: 1, emissive: '#c6b083', emissiveIntensity: 0.12 }));
  private air = -1;
  private drawn = -1;
  private heat = 0;

  constructor(o: Balloon) {
    this.radio.root.position.set(o.radio.x, o.radio.y, o.radio.z);
    this.radio.root.rotation.y = o.face;
    this.radio.halo.getWorldPosition(this.lamp);
    this.cloth.castShadow = this.cloth.receiveShadow = true;
    this.fire.position.y = 2.5;
    this.body.add(basket(), this.cloth, this.fire, this.glow);
    // After the sea, which would cut them off at its edge.
    this.red.renderOrder = this.smoke.renderOrder = this.glow.renderOrder = 6;
    this.star.visible = this.red.visible = this.smoke.visible = false;
    // From the lamp on the mast to the basket's floor.
    const [s, c] = [Math.sin(o.face), Math.cos(o.face)];
    this.rope.position.set(o.radio.x + (-0.62 * c - 0.3 * s) / 2, o.radio.y + (HANGS + 6.6) / 2, o.radio.z + (0.62 * s - 0.3 * c) / 2);
    this.root.add(this.rope, this.body, this.radio.root, this.star, this.red, this.smoke);
  }

  dispose(): void {
    this.root.removeFromParent();
    // Everything made here. The painted stuff of the kit goes on with the next island, and so do the flat square of all glows and its picture.
    this.root.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.dispose();
      if ((o instanceof THREE.Mesh || o instanceof THREE.Sprite) && o.material !== surface) (o.material as THREE.Material).dispose();
    });
  }

  /** Every point of the canvas for this much air. */
  private blow(air: number, at: Balloon['at'], yaw: number, grounded: boolean): void {
    const g = this.cloth.geometry;
    const pos = g.attributes.position as THREE.BufferAttribute;
    const list = pos.array as Float32Array;
    // It fills where it lies first, then stands up.
    const lift = smooth(0.34, 0.8, air) * Math.PI * 0.5;
    const thick = 0.05 + 0.95 * smooth(0.02, 0.62, air);
    const full = smooth(0.5, 1, air);
    const [s, c] = [Math.sin(yaw), Math.cos(yaw)];
    const up = smooth(0.1, 0.5, air);
    for (let j = 0; j <= LONG; j++) {
      const u = j / LONG;
      const r = girth(u) * WIDE * (0.72 + 0.28 * full);
      for (let i = 0; i < WIDTH; i++) {
        const a = (COLS[i].at % 1) * Math.PI * 2;
        // Gores bulge between their seams. Without air they are folds.
        const fold = (1 - full) * (0.07 * Math.sin(a * 6 + j * 1.3) + 0.05 * Math.sin(a * 11 - j * 2.1)) - 0.025 * full * Math.abs(Math.cos(a * 6));
        const side = Math.cos(a) * r * (1 + fold);
        const over = Math.sin(a) * r * thick * (1 + fold * 2);
        // Along its own axis: from the mouth away from the basket, and then upwards.
        const along = u * HIGH;
        const out = 1.05 * (1 - up) + along * Math.cos(lift) - over * Math.sin(lift);
        let y = MOUTH * up + 0.12 * (1 - up) + along * Math.sin(lift) + over * Math.cos(lift);
        if (grounded && lift < 1.5) {
          const [wx, wz] = [at.x + side * c + out * s, at.z + out * c - side * s];
          y = Math.max(y, landHeight(wx, wz) - at.y + 0.16 + 0.05 * Math.abs(fold) * 10 * (Math.sin(a) > 0 ? 1 : 0));
        }
        const n = (j * WIDTH + i) * 3;
        list[n] = side;
        list[n + 1] = y;
        list[n + 2] = out;
      }
    }
    pos.needsUpdate = true;
    g.computeVertexNormals();
    // Cloth goes on round a seam: the same normal on both sides.
    const nor = g.attributes.normal as THREE.BufferAttribute;
    for (let j = 0; j <= LONG; j++) for (let i = 2; i < WIDTH; i += 3) {
      const [a, b] = [j * WIDTH + i, j * WIDTH + ((i + 1) % WIDTH)];
      const v = [nor.getX(a) + nor.getX(b), nor.getY(a) + nor.getY(b), nor.getZ(a) + nor.getZ(b)];
      const l = Math.hypot(v[0], v[1], v[2]) || 1;
      for (const k of [a, b]) nor.setXYZ(k, v[0] / l, v[1] / l, v[2] / l);
    }
    nor.needsUpdate = true;
    g.computeBoundingSphere();
  }

  /** Puts whoever is in it where it is drawn. Before the people and the camera. */
  seat(world: World): void {
    if (world.out && world.phase !== 'over') for (const p of world.players) if (p.seat > 0) Object.assign(p, placeIn(world.out, p.seat, world.time));
  }

  private flare(o: Balloon, camera: THREE.Camera, now: number, time: number): void {
    const age = o.flare ? now - o.flare.from : 99;
    const on = !!o.flare && age >= 0 && age < FLARE_FALLS + FLARE_BURNS;
    this.star.visible = this.red.visible = this.smoke.visible = on;
    if (!on) return;
    const f = o.flare!;
    const from = basketAt(o, f.from);
    // It falls in a bow, then lies there and burns down.
    const k = Math.min(1, age / FLARE_FALLS);
    this.star.position.set(from.x + (f.x - from.x) * k, from.y + 1 + (f.y + 0.2 - from.y - 1) * k * k, from.z + (f.z - from.z) * k);
    this.red.position.copy(this.star.position);
    const power = smooth(0, 0.3, age) * (1 - smooth(FLARE_FALLS + FLARE_BURNS - 2.5, FLARE_FALLS + FLARE_BURNS, age)) * (0.85 + 0.15 * Math.sin(time * 37) * Math.sin(time * 11));
    const d = this.star.position.distanceTo(camera.position);
    this.red.material.opacity = power;
    this.red.scale.setScalar((5 + Math.min(22, d * 0.16)) * (0.6 + 0.4 * k));
    const rise = smooth(FLARE_FALLS, FLARE_FALLS + 1.6, age);
    const tall = 26 * rise;
    this.smoke.position.set(f.x, f.y + tall * 0.36, f.z);
    this.smoke.scale.set(5 + d * 0.05, Math.max(0.1, tall), 1);
    this.smoke.material.opacity = power * rise * 0.8;
    this.star.scale.setScalar(0.5 + 0.5 * power);
    this.sparks.push({ x: this.star.position.x, y: this.star.position.y + 0.9, z: this.star.position.z, power: 60 * power, color: RED, reach: 26 });
  }

  private call(o: Balloon, camera: THREE.Camera, dt: number, time: number): void {
    const { set, crank, dial, needle, shine, lamp, halo, loud, glassy } = this.radio;
    this.busy += ((o.live ? 1 : 0) - this.busy) * (1 - Math.exp(-8 * dt));
    crank.rotation.x += this.busy * dt * 9;
    // Smashed it hangs over the edge, and comes back up as it is mended.
    set.rotation.set(0.5 * o.broken, 0.25 * o.broken, -0.16 * o.broken);
    set.position.set(0, 0.62 - 0.04 * o.broken, 0.14 * o.broken);
    const alive = !o.on ? 0 : o.broken ? (Math.sin(time * 31) * Math.sin(time * 7.3) > 0.75 ? 0.5 : 0) : 1;
    const shows = alive * (0.6 + 0.4 * Math.max(this.busy * (0.75 + 0.25 * Math.sin(time * 19)), o.comes ? 1 : 0));
    dial.color.set('#ffc877').multiplyScalar(0.12 + 0.95 * shows);
    loud.emissiveIntensity = 0.5 * shows;
    // Its hand climbs with the call, and trembles while somebody speaks.
    needle.rotation.z = 1.9 - 3.8 * (o.comes ? 1 : o.call) + this.busy * 0.12 * Math.sin(time * 27) * Math.sin(time * 5.1);
    // The lamp: a slow wink by itself, quick while somebody calls, steady once they were heard.
    const wink = o.comes ? 1 : o.broken || !o.on ? 0 : o.live ? (time % 0.36 < 0.2 ? 1 : 0.1) : time % 1.7 < 0.55 ? 1 : 0.12;
    lamp.color.set('#ff5a3c').multiplyScalar(0.15 + 0.85 * wink);
    const d = Math.hypot(camera.position.x - o.radio.x, camera.position.z - o.radio.z);
    // From far off one sees the horns and the lamps, not the knobs.
    glassy.visible = crank.visible = d < 45;
    halo.visible = wink > 0;
    shine.visible = shows > 0 && d > 1.5;
    halo.material.opacity = wink * 0.95;
    halo.scale.setScalar(2 + Math.min(6, d * 0.1));
    shine.material.opacity = 0.45 * shows * smooth(1.5, 8, d);
    shine.scale.setScalar(0.8 + Math.min(1.6, d * 0.04));
    if (o.live || (alive > 0 && d < 25)) this.sparks.push({ x: o.radio.x + Math.sin(o.face) * 0.6, y: o.radio.y + 1.3, z: o.radio.z + Math.cos(o.face) * 0.6, power: 2.2 + 5 * this.busy, color: FLAME, reach: 6 });
  }

  update(world: World, camera: THREE.Camera, dt: number, time: number, mist = 0): void {
    const o = world.out;
    this.root.visible = !!o;
    this.rope.visible = !o?.comes;
    this.sparks.length = 0;
    if (!o) return;
    const mast = this.radio.root;
    const eye = camera.position;
    if (o.on || o.live || o.comes || eye.y >= 20 || eye.distanceTo(this.lamp) * mist < (mast.visible ? 1.96 : 1.88)) mast.visible = true;
    else if (time >= this.nextCheck) {
      this.nextCheck = time + 0.25;
      this.checked.copy(eye);
      mast.visible = !behindHill(eye, this.lamp);
    } else if (eye.distanceToSquared(this.checked) > 1) mast.visible = true;
    if (mast.visible) this.call(o, camera, dt, time);
    this.flare(o, camera, world.time, time);
    const b = basketAt(o, world.time);
    const flies = o.left > 0 || !landed(o, world.time);
    // Beyond what the camera sees: closer and smaller, which looks the same.
    const [dx, dy, dz] = [b.x - camera.position.x, b.y - camera.position.y, b.z - camera.position.z];
    const way = Math.hypot(dx, dy, dz);
    const near = Math.min(1, 118 / way);
    this.body.position.set(camera.position.x + dx * near, camera.position.y + dy * near, camera.position.z + dz * near);
    this.body.scale.setScalar(near);
    const calm = o.full && !flies;
    this.body.rotation.set((flies ? 0.035 : calm ? 0.012 : 0) * Math.sin(time * 0.7), o.yaw, (flies ? 0.045 : calm ? 0.016 : 0) * Math.sin(time * 0.93 + 1), 'YXZ');
    if (!flies && !this.pegged) {
      this.pegged = true;
      this.ropes = ropes(o.at, o.yaw);
      this.ropes.position.set(o.at.x, o.at.y, o.at.z);
      this.ropes.rotation.y = o.yaw;
      this.root.add(this.ropes);
    }
    this.ropes.visible = !flies;
    this.air = this.air < 0 ? o.air : this.air + (o.air - this.air) * (1 - Math.exp(-3 * dt));
    if (Math.abs(this.air - this.drawn) > 0.003) {
      this.drawn = this.air;
      this.blow(this.air, o.at, o.yaw, !flies);
    }
    // In the air it burns in long breaths. On its rope they are short and bright, with dark between them.
    const roped = !o.comes;
    const burns = roped ? (breath(world.time) ? 1 : 0) : flies ? (Math.sin(world.time * 0.8) > 0.2 ? 1 : 0.12) : o.lit ? 1 : 0;
    this.heat += (burns - this.heat) * (1 - Math.exp(-(burns > this.heat ? 9 : 2.5) * dt));
    const beat = this.heat * (0.86 + 0.14 * Math.sin(time * 23) * Math.sin(time * 9.1));
    // High over the mist it glows by itself, for all to see.
    const sky = flies ? 0.35 * smooth(20, 90, way) : 0;
    this.stuff.emissiveIntensity = 0.05 * this.air + sky + (roped ? 1.5 : 0.75) * beat * smooth(0.05, 0.6, this.air);
    this.fire.visible = beat > 0.03;
    this.fire.scale.set(0.9 + 0.3 * beat, beat * (1.35 + 0.2 * Math.sin(time * 31)), 0.9 + 0.3 * beat);
    // Into the mouth of the canvas, wherever that is.
    this.fire.rotation.x = 1.15 * (1 - smooth(0.34, 0.75, this.air));
    // The mist carries the light, so one sees between the trees that it burns.
    const d = Math.min(way, 118);
    this.glow.visible = beat > 0.02 || sky > 0;
    this.glow.position.y = 3 + 3.5 * smooth(0.4, 0.9, this.air);
    this.glow.scale.setScalar(Math.min(26, 3 + d * 0.12) / near * (flies ? 1.25 : 1));
    this.glow.material.opacity = Math.max(beat * (roped ? 1.9 : 1), sky * 1.6) * 0.42 * smooth(4, 16, d);
    if (beat > 0.03 && way < 60) this.sparks.push({ x: b.x, y: b.y + 2.7, z: b.z, power: 26 * beat, color: FLAME, reach: 15 });
  }
}
