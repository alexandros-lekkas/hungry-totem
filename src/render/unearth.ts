/**
 * How the stone head breaks out of the ground and drops back (tempter.ts): the ground bulges and cracks, two heaves with
 * earth and green smoke, and then it stands there, heavy. Everything is made in code and runs on the time it is given.
 */
import * as THREE from 'three';

const { sin, cos, min, max, PI } = Math;
const clamp = (v: number) => min(1, max(0, v));
/** Out fast and slowing down, and falling: the two ways a heavy thing moves. */
const push = (v: number) => 1 - (1 - v) ** 3;
const drop = (v: number) => v * v;
const soft = (v: number) => v * v * (3 - 2 * v);

type Key = [at: number, value: number, how: (v: number) => number];
const along = (keys: Key[], t: number): number => {
  let [from, was] = [0, 0];
  for (const [at, value, how] of keys) {
    if (t < at) return was + (value - was) * how(clamp((t - from) / (at - from)));
    [from, was] = [at, value];
  }
  return was;
};
/** The two heaves, and when it comes down on its foot. */
export const FIRST = 0.2, SECOND = 0.66, THUD = 1.02;
/** How much of it is out: up, a breath, up, and it settles with all its weight. */
export const risen = (t: number): number => along([[FIRST, 0.05, soft], [0.4, 0.68, push], [0.54, 0.6, soft], [SECOND, 0.58, soft], [0.9, 1.08, push], [THUD, 1, drop]], t);
/** It works itself loose, first on one side, then on the other. */
export const tilted = (t: number): number => along([[FIRST, 0.03, soft], [0.4, -0.17, push], [SECOND, -0.12, soft], [0.9, 0.1, push], [THUD, 0, drop], [1.1, -0.025, push], [1.22, 0, soft]], t);
/** How hard it pushes: then, and only then, it shakes. */
export const strains = (t: number): number => clamp(t / 0.1) * (1 - clamp((t - 0.34) / 0.08)) + clamp((t - 0.58) / 0.08) * (1 - clamp((t - 0.82) / 0.08));
/** Down again: a moment, then it falls. From 1 to 0. */
export const falls = (t: number): number => 1 + 0.03 * sin(clamp(t / 0.1) * PI) - drop(clamp((t - 0.1) / 0.26));
export const FALLEN = 0.36;

const RINGS = 5, SIDES = 18, CRACKS = 7, STEPS = 4, CLODS = 32, BITS = 150;
const HIGH = 0.2, WIDE = 0.92;
/** The same rough numbers every time. */
const rough = (n: number) => { const v = sin(n * 127.1 + 11.7) * 43758.5453; return v - Math.floor(v); };
/** The bulge, from its middle to its rim. */
const hill = (r: number, a: number) => max(0, 1 - r * r) * (0.75 + 0.25 * sin(a * 3 + 1) * sin(a * 5));

type Ground = (x: number, z: number) => number;
/** What it comes through. Planks crack but do not bulge, and out of the water comes only spray. */
type Through = 'ground' | 'planks' | 'water';
interface Clod { at: number; a: number; r: number; out: number; up: number; size: number; spin: number }
const thrown: Clod[] = Array.from({ length: CLODS }, (_, i) => {
  const wave = i < 12 ? 0 : i < 26 ? 1 : 2;
  return { at: [FIRST + 0.03, SECOND + 0.04, THUD][wave] + 0.06 * rough(i), a: i * 2.39996 + rough(i + 40), r: 0.34 + 0.14 * rough(i + 80), out: [0.7, 1.1, 0.8][wave] * (0.5 + rough(i + 120)), up: [2.1, 2.9, 1.1][wave] * (0.7 + 0.6 * rough(i + 160)), size: (wave === 2 ? 0.04 : 0.055) + 0.085 * rough(i + 200) ** 2, spin: 4 + 9 * rough(i + 240) };
});

interface Bit { x: number; y: number; z: number; vx: number; vy: number; vz: number; age: number; life: number; size: number; grow: number; alpha: number; color: THREE.Color; drag: number }
const DUST = new THREE.Color('#b0977a'), SMOKE = new THREE.Color('#6cf58a'), GREEN = new THREE.Color('#62ff7a'), BREATH = new THREE.Color('#dfeadd');

export class Earth {
  readonly root = new THREE.Group();
  private mound: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  private cracks: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private clods: THREE.InstancedMesh;
  private cloud: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private bits: Bit[] = [];
  private size = 1;
  private ground: Ground = () => 0;
  private through: Through = 'ground';
  private drawn = -1;
  private done = new Set<string>();
  private gone = 0;

  constructor() {
    const indices: number[] = [];
    for (let r = 0; r < RINGS; r++) for (let s = 0; s < SIDES; s++) {
      const [a, b] = [r * SIDES + s, r * SIDES + ((s + 1) % SIDES)];
      indices.push(a, a + SIDES, b, b, a + SIDES, b + SIDES);
    }
    const mound = new THREE.BufferGeometry();
    mound.setAttribute('position', new THREE.BufferAttribute(new Float32Array((RINGS + 1) * SIDES * 3), 3));
    mound.setIndex(indices);
    this.mound = new THREE.Mesh(mound, new THREE.MeshStandardMaterial({ color: '#4b3a29', roughness: 1, flatShading: true }));
    this.mound.receiveShadow = true;
    const strips: number[] = [];
    for (let c = 0; c < CRACKS; c++) for (let s = 0; s < STEPS; s++) { const a = (c * (STEPS + 1) + s) * 2; strips.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
    const cracks = new THREE.BufferGeometry();
    cracks.setAttribute('position', new THREE.BufferAttribute(new Float32Array(CRACKS * (STEPS + 1) * 6), 3));
    const fade = new Float32Array(CRACKS * (STEPS + 1) * 6);
    for (let c = 0; c < CRACKS; c++) for (let v = 0; v < (STEPS + 1) * 2; v++) fade.fill((1 - (v >> 1) / STEPS) ** 1.4, (c * (STEPS + 1) * 2 + v) * 3, (c * (STEPS + 1) * 2 + v + 1) * 3);
    cracks.setAttribute('color', new THREE.BufferAttribute(fade, 3));
    cracks.setIndex(strips);
    this.cracks = new THREE.Mesh(cracks, new THREE.MeshBasicMaterial({ color: '#4dff62', vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    this.clods = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ color: '#54402c', roughness: 1, flatShading: true }), CLODS);
    const cloud = new THREE.BufferGeometry();
    cloud.setAttribute('position', new THREE.BufferAttribute(new Float32Array(BITS * 3), 3));
    cloud.setAttribute('look', new THREE.BufferAttribute(new Float32Array(BITS * 2), 2));
    cloud.setAttribute('color', new THREE.BufferAttribute(new Float32Array(BITS * 3), 3));
    this.cloud = new THREE.Points(cloud, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { high: { value: 600 } },
      vertexShader: `attribute vec2 look; attribute vec3 color; uniform float high; varying vec4 tint;
        void main() {
          vec4 p = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * p;
          gl_PointSize = min(256.0, look.x * projectionMatrix[1][1] * high * 0.5 / max(0.1, -p.z));
          tint = vec4(color, look.y);
        }`,
      fragmentShader: `varying vec4 tint;
        void main() {
          vec2 at = gl_PointCoord * 2.0 - 1.0;
          float r = length(at + 0.13 * sin(at.yx * 5.0));
          gl_FragColor = vec4(tint.rgb, tint.a * smoothstep(1.0, 0.05, r));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    const size = new THREE.Vector2();
    this.cloud.onBeforeRender = (renderer) => { this.cloud.material.uniforms.high.value = renderer.getRenderTarget()?.height ?? renderer.getDrawingBufferSize(size).y; };
    this.cloud.renderOrder = 6;
    for (const m of [this.mound, this.cracks, this.clods, this.cloud]) m.frustumCulled = false;
    this.root.add(this.mound, this.cracks, this.clods, this.cloud);
    this.root.visible = false;
    this.root.name = 'unearth';
  }

  /** `ground` gives the height beside the spot, measured from it. */
  begin(at: { x: number; y: number; z: number }, size: number, through: Through, ground: Ground): void {
    this.root.position.set(at.x, at.y, at.z);
    Object.assign(this, { size, through, ground, drawn: -1, gone: 0, bits: [] });
    this.done.clear();
    this.root.visible = true;
  }

  end(): void {
    this.bits = [];
    this.root.visible = false;
  }

  /** `t` since it began. `back`: seconds since the head was gone again, or below 0. */
  update(t: number, back: number, dt: number, glow: number): void {
    const { size, done } = this;
    const once = (name: string, when: boolean) => when && !done.has(name) && !!done.add(name);
    if (back < 0) {
      if (once('first', t >= FIRST)) { this.dust(10, 1); this.smoke(9, 0.9); }
      if (once('second', t >= SECOND + 0.04)) { this.dust(12, 1.3); this.smoke(12, 1.2); }
      if (once('thud', t >= THUD)) this.dust(16, 1.9, 0.25);
    }
    if (once('back', back >= 0)) { this.dust(16, 1.7, 0.4); this.smoke(8, 0.8); }
    this.gone = back < 0 ? 0 : clamp(back / 0.7);
    // It swells before anything shows, once more before the second heave, and falls in when the head has gone.
    const bulge = (0.55 * push(clamp(t / FIRST)) + 0.45 * push(clamp((t - 0.55) / 0.3))) * (1 - 0.92 * soft(clamp(back / 0.35)));
    const open = clamp(t / 0.3) * 0.65 + clamp((t - SECOND) / 0.2) * 0.35;
    const shape = bulge + open * 10 + this.gone * 100;
    if (shape !== this.drawn) { this.drawn = shape; this.shape(bulge, open); }
    this.cracks.material.opacity = glow * open * (1 - soft(this.gone));
    this.cracks.visible = this.cracks.material.opacity > 0.01 && this.through !== 'water';
    this.throw(t);
    this.drift(dt);
    this.root.visible = this.gone < 1 || this.bits.length > 0;
    this.clods.visible = this.gone < 1 && this.through !== 'water';
    this.mound.visible = this.gone < 1 && this.through === 'ground';
    this.mound.scale.setScalar(size);
    this.cracks.scale.setScalar(size);
  }

  private shape(bulge: number, open: number): void {
    const { size, ground } = this;
    const lies = (r: number, a: number) => ground(sin(a) * r * size, cos(a) * r * size) / size + (this.through === 'ground' ? HIGH * bulge * hill(r / WIDE, a) : 0);
    const mound = this.mound.geometry.attributes.position as THREE.BufferAttribute;
    for (let r = 0; r <= RINGS; r++) for (let s = 0; s < SIDES; s++) {
      const n = r * SIDES + s;
      const a = ((s + 0.5 * (r % 2) + 0.5 * rough(n)) / SIDES) * PI * 2;
      const far = (r / RINGS) * WIDE * (1 - 0.13 * rough(n + 500) * +(r > 1));
      // Its rim goes under the grass. What has fallen in sinks after it.
      mound.setXYZ(n, sin(a) * far, lies(far, a) + 0.045 * (rough(n + 900) - 0.5) * bulge - (r === RINGS ? 0.05 : 0) - 0.09 * this.gone, cos(a) * far);
    }
    mound.needsUpdate = true;
    const cracks = this.cracks.geometry.attributes.position as THREE.BufferAttribute;
    for (let c = 0; c < CRACKS; c++) {
      const long = (0.9 + 0.7 * rough(c + 70)) * open;
      for (let s = 0; s <= STEPS; s++) {
        const k = s / STEPS;
        const r = 0.3 + max(0, long - 0.3) * k;
        const a = (c / CRACKS) * PI * 2 + 0.6 * rough(c + 30) + (s ? 0.34 * (rough(c * 9 + s) - 0.5) : 0);
        const half = (0.055 * (1 - k) + 0.004) / max(0.3, r);
        for (const side of [0, 1]) { const b = a + (side ? half : -half); cracks.setXYZ((c * (STEPS + 1) + s) * 2 + side, sin(b) * max(0, r), lies(max(0, r), b) + 0.03, cos(b) * max(0, r)); }
      }
    }
    cracks.needsUpdate = true;
  }

  private static at = new THREE.Matrix4();
  private static turn = new THREE.Quaternion();
  private static axis = new THREE.Vector3();
  private static spot = new THREE.Vector3();
  private static large = new THREE.Vector3();
  private throw(t: number): void {
    const { at, turn, axis, spot, large } = Earth;
    const { size } = this;
    thrown.forEach((c, i) => {
      const from = 0.1 * size, up = c.up * Math.sqrt(size), age = max(0, t - c.at);
      const land = (up + Math.sqrt(up * up + 2 * 9.8 * from)) / 9.8;
      const flies = min(age, land);
      const r = c.r * size + c.out * size * flies;
      const [x, z] = [sin(c.a) * r, cos(c.a) * r];
      const lies = this.ground(x, z) + 0.3 * c.size * size;
      spot.set(x, max(lies, lies + from + up * flies - 4.9 * flies * flies), z);
      turn.setFromAxisAngle(axis.set(sin(i), 0.3, cos(i)).normalize(), c.spin * flies);
      const s = age > 0 ? c.size * size * (1 - this.gone) : 0;
      this.clods.setMatrixAt(i, at.compose(spot, turn, large.set(s, s * 0.75, s * 0.9)));
    });
    this.clods.instanceMatrix.needsUpdate = true;
  }

  private add(b: Partial<Bit> & { color: THREE.Color }): void {
    if (this.bits.length < BITS) this.bits.push({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, age: 0, life: 0.8, size: 0.3, grow: 1.5, alpha: 0.3, drag: 2, ...b });
  }
  /** Out from under it, low over the ground. */
  private dust(n: number, force: number, flat = 0.6): void {
    const s = this.size;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * PI * 2 + Math.random() * 0.4, k = force * (0.6 + 0.6 * Math.random()) * s;
      this.add({ x: sin(a) * 0.45 * s, y: 0.12 * s, z: cos(a) * 0.45 * s, vx: sin(a) * k, vy: flat * k * Math.random() + 0.15, vz: cos(a) * k, color: this.through === 'water' ? BREATH : DUST, life: 0.7 + 0.4 * Math.random(), size: 0.5 * s, grow: 2.1, alpha: 0.42, drag: 2.6 });
    }
  }
  private smoke(n: number, force: number): void {
    const s = this.size;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * PI * 2;
      this.add({ x: sin(a) * 0.55 * s, y: 0.1, z: cos(a) * 0.55 * s, vx: sin(a) * 0.25 * s, vy: (0.5 + 0.7 * Math.random()) * force * s, vz: cos(a) * 0.25 * s, color: SMOKE, life: 0.7 + 0.5 * Math.random(), size: 0.5 * s, grow: 2.2, alpha: 0.17, drag: 1 });
    }
  }
  /** Two jets out of its nose. Given in the world, like the way it looks. */
  snort(at: THREE.Vector3, yaw: number): void {
    const s = this.size, { x, y, z } = this.root.position;
    for (let i = 0; i < 14; i++) {
      const side = i % 2 ? 1 : -1, a = yaw + side * 0.35, k = (1.2 + 1.6 * Math.random()) * s;
      this.add({ x: at.x - x + cos(yaw) * side * 0.07 * s, y: at.y - y, z: at.z - z - sin(yaw) * side * 0.07 * s, vx: sin(a) * k, vy: -0.75 * k, vz: cos(a) * k, color: BREATH, life: 0.35 + 0.3 * Math.random(), size: 0.11 * s, grow: 3.2, alpha: 0.42, drag: 3 });
    }
  }
  /** One green pulse on its way: called in every picture with where it is, in the world. */
  spark(x: number, y: number, z: number, size: number, life = 0.2): void {
    const p = this.root.position;
    this.add({ x: x - p.x, y: y - p.y, z: z - p.z, color: GREEN, life, size, grow: 0.4, alpha: 0.8, drag: 0 });
  }

  private drift(dt: number): void {
    this.bits = this.bits.filter((b) => (b.age += dt) < b.life);
    const { position, look, color } = this.cloud.geometry.attributes as Record<string, THREE.BufferAttribute>;
    this.bits.forEach((b, i) => {
      const slow = Math.exp(-b.drag * dt), k = b.age / b.life;
      b.vx *= slow; b.vy *= slow; b.vz *= slow;
      b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
      position.setXYZ(i, b.x, b.y, b.z);
      look.setXY(i, b.size * (1 + (b.grow - 1) * push(k)), b.alpha * (1 - k) * clamp(b.age / 0.04 + 0.4));
      color.setXYZ(i, b.color.r, b.color.g, b.color.b);
    });
    for (const a of [position, look, color]) a.needsUpdate = true;
    this.cloud.geometry.setDrawRange(0, this.bits.length);
    this.cloud.visible = this.bits.length > 0;
  }
}
