/**
 * The Clown's puff: thick round smoke that hides one figure while another takes its place, and paper scraps that stay
 * on the ground for a while. One draw each. Nothing here knows who anybody is.
 */
import * as THREE from 'three';
import { landHeight } from '../sim/island';
import { PLAIN } from './surface';

const PUFFS = PLAIN ? 16 : 26;
const SCRAPS = PLAIN ? 14 : 44;
/** Seconds the smoke hangs, and the scraps lie. */
const HANGS = 1.05;
export const LIES = 20;
const SMOKE = ['#d9cdb0', '#cfc09c', '#e4dac2', '#9c4a40', '#a85d50', '#c7b58f'].map((c) => new THREE.Color(c));
/** The Junkman's: rust and dust, low over what he is lying down as. */
const DUST = ['#8f7a66', '#a08c76', '#86603f', '#b09c84', '#7d6c5c', '#96755a'].map((c) => new THREE.Color(c));
const FLAKES = ['#8a4a26', '#a35a2c', '#5a3222', '#82a09a'].map((c) => new THREE.Color(c));
const PAPER = ['#c2524a', '#e6d6a8', '#f2ead6', '#7b9da3', '#d9a45c'].map((c) => new THREE.Color(c));

interface Puff { x: number; y: number; z: number; r: number; out: THREE.Vector3; late: number }
interface Scrap { at: THREE.Vector3; v: THREE.Vector3; turn: THREE.Euler; spin: THREE.Vector3; down: boolean }

/** Round and thick in the middle, torn at the edge, lit from above. `state`: how solid, and which cloud. */
export function smokeMaterial(solid = false): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: solid, colorWrite: !solid, fog: true, defines: solid ? { SOLID: 1 } : {},
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { warm: { value: 0 }, soft: { value: 0 }, mid: { value: new THREE.Vector3() } }]),
    vertexShader: `
      attribute vec2 state;
      uniform vec3 mid;
      varying vec2 at;
      // Flat: a rounding error in its number would jump to other noise, in squares.
      flat varying vec2 how;
      varying vec3 tint;
      varying float close;
      #include <fog_pars_vertex>
      void main() {
        at = position.xy;
        how = state;
        tint = instanceColor;
        vec4 mvPosition = viewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        float r = length(instanceMatrix[0].xyz);
        // Never a wall in front of somebody's eyes.
        close = smoothstep(0.55, 1.5, -mvPosition.z);
        mvPosition.xy += position.xy * r;
        gl_Position = projectionMatrix * mvPosition;
        #ifdef SOLID
          // One flat card for the whole cloud: puffs at different depths would throw square shadows on each other.
          vec4 flat_ = projectionMatrix * viewMatrix * vec4(mid, 1.0);
          gl_Position.z = flat_.z / flat_.w * gl_Position.w;
        #endif
        #include <fog_vertex>
      }`,
    fragmentShader: `
      uniform float warm;
      uniform float soft;
      varying vec2 at;
      // Flat: a rounding error in its number would jump to other noise, in squares.
      flat varying vec2 how;
      varying vec3 tint;
      varying float close;
      #include <fog_pars_fragment>
      // In whole numbers: with the usual sine, two neighbours disagree about the corner they share, which cuts the smoke into squares.
      float hash(vec2 p) {
        uvec2 u = uvec2(ivec2(p) + 512);
        uint n = u.x * 1597334677u ^ u.y * 3812015801u;
        n = (n ^ (n >> 15)) * 2246822519u;
        return float((n ^ (n >> 13)) >> 8) / 16777215.0;
      }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
      }
      void main() {
        vec2 q = at * 2.1 + vec2(how.y * 7.0, mod(how.y, 5.0) * 9.0);
        float n = noise(q) * 0.62 + noise(q * 2.3 + 5.0) * 0.38;
        float d = length(at) + (n - 0.5) * 0.62;
        // As it thins, it is eaten from the edge inwards.
        float a = smoothstep(0.86, mix(0.5, 0.12, soft), d + (1.0 - how.x) * mix(0.55, 0.3, soft)) * min(1.0, how.x * mix(1.6, 1.15, soft)) * close * smoothstep(1.0, 0.76, length(at));
        #ifdef SOLID
          if (a < 0.3) discard;
        #endif
        if (a < 0.01) discard;
        float top = clamp(0.5 + at.y * 0.55 + (n - 0.5) * 0.9, 0.0, 1.0);
        vec3 c = tint * mix(vec3(0.055, 0.06, 0.085), vec3(0.21, 0.215, 0.24), top) + tint * vec3(0.5, 0.27, 0.12) * warm * (0.35 + 0.65 * top);
        gl_FragColor = vec4(c, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
}

export class Poof {
  readonly root = new THREE.Group();
  private smoke: THREE.InstancedMesh;
  private near: THREE.InstancedMesh;
  private paper: THREE.InstancedMesh;
  private puffs: Puff[] = [];
  private scraps: Scrap[] = [];
  private state = new THREE.InstancedBufferAttribute(new Float32Array(PUFFS * 2), 2);
  /** He bursts out of it: open in front at once. */
  private quick = false;
  private rust = false;
  private age = 99;
  private own = false;
  private behind = false;
  private at = new THREE.Vector3();
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private p = new THREE.Vector3();
  private s = new THREE.Vector3();

  constructor() {
    this.smoke = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2), smokeMaterial(), PUFFS);
    this.smoke.geometry.setAttribute('state', this.state);
    this.smoke.renderOrder = 6;
    // Mist is added later by how far away things are. Without this it would lie over the smoke as over the hills behind it.
    this.near = new THREE.InstancedMesh(this.smoke.geometry, smokeMaterial(true), PUFFS);
    this.near.instanceMatrix = this.smoke.instanceMatrix;
    this.near.renderOrder = 7;
    this.near.frustumCulled = false;
    this.smoke.add(this.near);
    this.paper = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.085, 0.055), new THREE.MeshStandardMaterial({ roughness: 0.9, side: THREE.DoubleSide, emissive: '#3a3228', emissiveIntensity: 0.35 }), SCRAPS);
    for (let i = 0; i < PUFFS; i++) this.smoke.setColorAt(i, SMOKE[i % SMOKE.length]);
    this.near.instanceColor = this.smoke.instanceColor;
    for (let i = 0; i < SCRAPS; i++) this.paper.setColorAt(i, PAPER[i % PAPER.length]);
    for (const o of [this.smoke, this.paper]) { o.frustumCulled = false; this.root.add(o); }
    this.clear();
  }

  clear(): void {
    this.age = 99;
    this.smoke.visible = this.paper.visible = false;
  }

  /** `own`: he looks out from the middle of it, so it stays at the edges. `behind`: he sees himself from behind, and past it whoever he is about to strike. */
  burst(x: number, y: number, z: number, own: boolean, quick: boolean, warm: number, behind = false, rust = false): void {
    this.age = 0;
    this.rust = rust;
    this.quick = quick;
    const { uniforms } = this.smoke.material as THREE.ShaderMaterial;
    uniforms.warm.value = warm * (rust ? 0.6 : 1);
    uniforms.soft.value = rust ? 1 : 0;
    // Dust has no hard front: you look into it.
    this.near.visible = !rust;
    this.own = own;
    this.behind = behind;
    this.at.set(x, y, z);
    this.puffs = Array.from({ length: PUFFS }, (_, i) => {
      // Winds up from the feet to over his hat, so no piece of him looks out.
      const h = (i + 0.5) / PUFFS;
      const a = i * 2.4;
      const wide = 0.62 * Math.sin(Math.PI * (0.16 + 0.72 * h));
      if (rust) {
        // Half of it in a heap over the part, the rest in puffs of their own round about, close to the ground.
        const heap = i % 2 === 0, far = heap ? 0.3 * Math.sqrt(h) : 0.6 + 0.65 * Math.random();
        return { x: Math.cos(a) * far, y: heap ? 0.2 + h * 0.75 : 0.16 + 0.16 * Math.random(), z: Math.sin(a) * far, r: heap ? 0.42 + 0.12 * Math.random() : 0.2 + 0.2 * Math.random(), out: new THREE.Vector3(Math.cos(a), heap ? 0.12 : 0.05, Math.sin(a)).multiplyScalar(0.7 + Math.random() * 0.8), late: heap ? 0.1 * Math.random() : -0.12 * Math.random() };
      }
      return { x: Math.cos(a) * wide, y: 0.2 + h * 2.75, z: Math.sin(a) * wide, r: 0.52 + 0.24 * Math.random(), out: new THREE.Vector3(Math.cos(a), 0.25 + h * 0.7, Math.sin(a)).multiplyScalar(0.7 + Math.random() * 0.8), late: Math.random() * 0.2 };
    });
    this.scraps = Array.from({ length: SCRAPS }, () => {
      const a = Math.random() * 6.283;
      const v = 1 + Math.random() * 2.6;
      return { at: new THREE.Vector3(x + Math.cos(a) * 0.3, y + 1.2 + Math.random(), z + Math.sin(a) * 0.3), v: new THREE.Vector3(Math.cos(a) * v, 2 + Math.random() * 3, Math.sin(a) * v), turn: new THREE.Euler(Math.random() * 6, Math.random() * 6, 0), spin: new THREE.Vector3(Math.random() * 9 - 4, 0, Math.random() * 9 - 4), down: false };
    });
    // Going in he leaves nothing on the ground that would tell the part from a real one.
    this.smoke.visible = true;
    this.paper.visible = !rust || quick;
    for (let i = 0; i < SCRAPS; i++) this.paper.setColorAt(i, rust ? FLAKES[i % FLAKES.length] : PAPER[i % PAPER.length]);
    this.paper.instanceColor!.needsUpdate = true;
  }

  update(dt: number, cam: THREE.Camera): void {
    this.age += dt;
    const { age, m, q, p, s, at } = this;
    this.smoke.visible = age < HANGS + 0.25;
    this.paper.visible &&= age < LIES;
    if (this.smoke.visible) {
      // On his near side, or his shape would shade the smoke in front of him. Round his own eyes the cloud goes where he looks.
      const mid = (this.near.material as THREE.ShaderMaterial).uniforms.mid.value as THREE.Vector3;
      if (this.own) mid.set(0, 0, -1.6).applyMatrix4(cam.matrixWorld);
      else mid.set(at.x, at.y + (this.rust ? 0.6 : 1.2), at.z).lerp(cam.position, Math.min(0.5, 1 / Math.max(0.1, cam.position.distanceTo(at))));
      const holds = this.rust && !this.quick ? 0.42 : this.behind ? (this.quick ? 0.07 : 0.12) : this.quick ? 0.13 : 0.24;
      const thin = this.behind ? 0.62 : 1;
      const lasts = this.behind ? 0.42 : HANGS - (this.quick ? 0.15 : 0);
      const grow = Math.min(1, age / (this.quick ? 0.06 : 0.09));
      const [tx, tz] = [cam.position.x - at.x, cam.position.z - at.z];
      const away = Math.hypot(tx, tz) || 1;
      const list = this.puffs.map((o, i) => {
        const go = Math.max(0, age - holds - o.late * (this.quick ? 0.3 : 1));
        const drift = 1 - Math.exp(-(this.quick ? 9 : 3.2) * go);
        const solid = Math.max(0, 1 - go / (lasts - holds));
        if (this.own) {
          const a = i * 2.4;
          // It rolls in from the edges and off again, never a wreath before his eyes.
          const wide = 0.5 * (1 - grow) + 1.4 * age;
          p.set(Math.cos(a) * (2.45 + wide), Math.sin(a) * (1.5 + wide * 0.6), -1.6).applyMatrix4(cam.matrixWorld);
          return { x: p.x, y: p.y, z: p.z, r: 0.85, solid: Math.min(1, age / 0.05) * Math.max(0, 1 - age / 0.42), i, d: i };
        }
        // Some stand between him and whoever looks, whichever side that is. They go first.
        const front = i < 5;
        const [ox, oz] = front ? [(tx / away) * 0.75, (tz / away) * 0.75] : [o.x, o.z];
        const [x, y, z] = [at.x + ox + o.out.x * drift * (this.quick ? 1.7 : 1), at.y + (front ? (this.rust ? 0.22 + i * 0.17 : 0.35 + i * 0.62) : o.y) + o.out.y * drift * 0.8, at.z + oz + o.out.z * drift * (this.quick ? 1.7 : 1)];
        return { x, y, z, r: (front ? (this.rust ? 0.5 : 0.95) : o.r * 1.45) * thin * grow * (1 + 0.35 * drift), solid: front ? (this.behind ? 0 : Math.max(0, 1 - go / (this.quick ? 0.12 : 0.34))) : this.behind && o.y > 1.9 ? 0 : solid, i, d: -Math.hypot(x - cam.position.x, y - cam.position.y, z - cam.position.z) };
      }).sort((a, b) => a.d - b.d);
      // Furthest first, or the near ones would be drawn under them.
      list.forEach((o, n) => {
        this.smoke.setMatrixAt(n, m.compose(p.set(o.x, o.y, o.z), q.identity(), s.setScalar(Math.max(0.0001, o.r))));
        this.smoke.setColorAt(n, (this.rust ? DUST : SMOKE)[o.i % SMOKE.length]);
        this.state.setXY(n, o.solid, o.i);
      });
      this.state.needsUpdate = this.smoke.instanceColor!.needsUpdate = true;
      this.smoke.instanceMatrix.needsUpdate = true;
    }
    if (this.paper.visible && (age < 4 || age > LIES - 2)) {
      const size = Math.min(1, (LIES - age) / 2);
      this.scraps.forEach((o, i) => {
        if (!o.down) {
          o.v.y = Math.max(-1.1, o.v.y - 9 * dt);
          o.v.x *= 1 - 1.8 * dt;
          o.v.z *= 1 - 1.8 * dt;
          o.at.addScaledVector(o.v, dt);
          o.turn.x += o.spin.x * dt;
          o.turn.z += o.spin.z * dt;
          const ground = Math.max(landHeight(o.at.x, o.at.z), at.y - 0.4) + 0.03;
          if (o.at.y < ground && o.v.y < 0) {
            o.at.y = ground;
            o.turn.set(-Math.PI / 2 + (i % 5) * 0.08 - 0.16, 0, i);
            o.down = true;
          }
        }
        this.paper.setMatrixAt(i, m.compose(o.at, q.setFromEuler(o.turn), s.setScalar((i % 3 ? 1 : 2) * size * Math.min(1, Math.max(0.0001, o.at.distanceTo(cam.position) - 1.1)))));
      });
      this.paper.instanceMatrix.needsUpdate = true;
    }
  }
}
