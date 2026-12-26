/**
 * The light in the killer's eyes: two lights far off in the dark, long before the rest of him. One draw for both eyes and their trail,
 * the same on every machine: it is drawn in the 3D picture, so trees, leaves and walls hide it, and bloom only adds to it.
 */
import * as THREE from 'three';
import { gapTo, landHeight, solidsAt } from '../sim/island';
import { PLAIN } from './quality';

/** Seconds of the way behind him that his eyes leave in the air when he runs. */
const TRAIL = 0.16;
/** A light of his own for each: a candle, a cold bulb, something drowned. */
const TINTS: Record<string, string> = { hermit: '#ffd08a', clown: '#fff1ea', fisherman: '#d3e6ea', junkman: '#6fe0a4' };
const MOON_RED = new THREE.Color('#ea3420');
const { hypot, min, max, exp, ceil } = Math;
const smooth = (a: number, b: number, x: number) => { const t = min(1, max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** How strong it is that far away, in mist that thick: soft up close, where his eyes do it alone, and gone before he could be anybody's business. */
export const strength = (d: number, fog: number): number => (0.3 + 0.7 * smooth(2, 11, d)) * exp(-fog * 0.6 * max(0, d - 15)) * (1 - smooth(58, 82, d));

/** How much of his body is left at that distance: from about 22 m it sinks into the dark until only his eyes are there. Where a lamp or a fire shines on him (`lit`, 0 to 1) he is seen as ever. */
export const left = (d: number, lit: number): number => 1 - 0.9 * smooth(19, 33, d) * (1 - lit);
/** How much light a lamp that far from him throws on him. */
export const lights = (d: number): number => 1 - smooth(3.5, 8.5, d);

/** Nothing solid between two points: a halo is wider than a trunk, so it has to know that the eye behind it is hidden. Leaves hide it pixel by pixel. */
export function open(a: THREE.Vector3, b: THREE.Vector3): boolean {
  const n = ceil(a.distanceTo(b) / 0.4);
  for (let i = 1; i < n - 1; i++) {
    const [x, y, z] = [a.x + ((b.x - a.x) * i) / n, a.y + ((b.y - a.y) * i) / n, a.z + ((b.z - a.z) * i) / n];
    if (landHeight(x, z) > y) return false;
    for (const o of solidsAt(x, z)) if (!o.thin && o.y0 < y && o.y1 > y && gapTo(o, x, z) < -0.04) return false;
  }
  return true;
}

export class Gleam {
  private at = [new THREE.Vector4(), new THREE.Vector4()];
  private tail = [new THREE.Vector4(), new THREE.Vector4()];
  private mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { at: { value: this.at }, tail: { value: this.tail }, tint: { value: new THREE.Color() }, pixel: { value: 0.001 }, near: { value: 0.18 }, slit: { value: 1 } },
    vertexShader: `uniform vec4 at[2]; uniform vec4 tail[2]; uniform float pixel; uniform float near; attribute float spot;
      varying vec2 p; varying float core; varying float power; varying float trail; varying float far;
      void main() {
        int eye = int(mod(spot, 2.0) + 0.5);
        trail = step(1.5, spot);
        vec4 v = viewMatrix * vec4(at[eye].xyz, 1.0);
        float d = length(v.xyz), closer = max(1.0 - near / d, 0.3);
        // It spreads in the dark instead of shrinking to nothing, and is never less than some pixels.
        float r = max(0.09 + 0.019 * d, 8.0 * pixel * d);
        // Two small hard points with a faint halo at any distance, a little brighter far off.
        far = smoothstep(6.0, 26.0, d);
        core = max(0.024 + 0.0021 * d, 1.15 * pixel * d) / r;
        p = position.xy;
        power = at[eye].w * mix(1.0, tail[eye].w, trail);
        v.xyz *= closer;
        r *= closer;
        if (trail > 0.5) {
          // One soft stroke from the eye to where it was a moment ago.
          vec3 back = (viewMatrix * vec4(tail[eye].xyz, 1.0)).xyz * closer - v.xyz;
          vec2 along = back.xy / max(length(back.xy), 1e-4);
          float t = position.x * 0.5 + 0.5;
          v.xyz += back * t;
          v.xy += vec2(-along.y, along.x) * position.y * r * core * 2.2;
        } else v.xy += position.xy * r;
        gl_Position = power > 0.0 ? projectionMatrix * v : vec4(2.0, 2.0, 2.0, 1.0);
      }`,
    fragmentShader: `uniform vec3 tint; uniform float slit; varying vec2 p; varying float core; varying float power; varying float trail; varying float far;
      void main() {
        // The eye itself, white in the middle, and what it spreads in the air.
        vec2 q = p * vec2(1.0, slit);
        float heart = exp(-dot(q, q) / (core * core)), halo = pow(max(1.0 - length(p), 0.0), 3.4);
        if (trail > 0.5) { heart = 0.0; halo = pow(0.5 - 0.5 * p.x, 1.6) * pow(1.0 - p.y * p.y, 2.0); }
        float a = (heart + halo * HALO) * power;
        #ifdef PLAIN
          // Added to the finished picture instead of to its light, where the faint part would be lost.
          a = pow(a, 0.75);
        #endif
        gl_FragColor = vec4(mix(tint, vec3(1.0), heart * 0.7) * mix(1.0, BRIGHT, far), min(a, 1.0));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    // Smoke, mist and bloom are laid over the picture later where the machine can do that: what the mist takes, it gets here.
    defines: PLAIN ? { PLAIN: '', HALO: '0.2', BRIGHT: '1.0' } : { HALO: '0.24', BRIGHT: '1.6' },
  });
  readonly mesh = new THREE.Mesh(new THREE.BufferGeometry(), this.mat);
  /** Where the middle between his eyes was, the newest first. */
  private past: { t: number; x: number; y: number; z: number }[] = [];
  private shown = 0;
  /** Where he is in his step. */
  private step = 0;
  private asked = 0;
  private free = true;
  private a = new THREE.Vector3();
  private side = new THREE.Vector3();
  private way = new THREE.Vector3();

  constructor() {
    const [corners, spots, index] = [[] as number[], [] as number[], [] as number[]];
    for (let s = 0; s < 4; s++) {
      corners.push(-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0);
      spots.push(s, s, s, s);
      index.push(4 * s, 4 * s + 1, 4 * s + 2, 4 * s, 4 * s + 2, 4 * s + 3);
    }
    const g = this.mesh.geometry;
    g.setAttribute('position', new THREE.Float32BufferAttribute(corners, 3));
    g.setAttribute('spot', new THREE.Float32BufferAttribute(spots, 1));
    g.setIndex(index);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    // After the sea, or the water would be painted over it.
    this.mesh.renderOrder = 4;
  }

  hide(): void {
    this.mesh.visible = false;
    this.shown = this.past.length = 0;
  }

  /** `eyes`: the group they hang in, `from`: where you look from, `awake`: 0 while he is dazed, `ghost`: the dead always know him, `run`: how fast he goes. */
  update(eyes: THREE.Object3D, camera: THREE.PerspectiveCamera, tall: number, from: THREE.Vector3, look: string, awake: number, ghost: boolean, run: number, fog: number, red: number, dt: number, time: number): void {
    const { at, tail, past, a, side, way } = this;
    eyes.getWorldPosition(a);
    way.copy(camera.position).sub(a);
    const d = max(way.length(), 0.01);
    const facing = eyes.getWorldDirection(side).dot(way.divideScalar(d));
    if ((this.asked -= dt) <= 0) {
      this.asked = 0.1;
      this.free = ghost || open(from, a);
    }
    const want = this.free ? smooth(0.25, 0.7, facing) * awake : 0;
    this.shown += (want - this.shown) * (1 - exp(-(want > this.shown ? 9 : 22) * dt));
    // His own blink: view and faces.ts shut the eyes by their height.
    const lid = min(1, max(0, eyes.scale.y));
    const power = this.shown * max(strength(d, fog), ghost ? 0.6 : 0) * (1 + red * 0.35) * lid * (eyes.userData.shine ?? 1);
    // Far off the lights swing with his step, slowly: that walks.
    side.setFromMatrixColumn(eyes.matrixWorld, 0).normalize();
    this.step += min(run, 5) * dt * 1.9;
    const swing = 0.0075 * max(0, d - 14) * smooth(0.4, 1.6, run);
    a.addScaledVector(side, Math.sin(this.step) * swing);
    a.y += Math.abs(Math.cos(this.step)) * swing * 0.4;
    // A jump to somewhere else leaves no trail.
    if (past.length && hypot(past[0].x - a.x, past[0].z - a.z) > 3) past.length = 0;
    past.unshift({ t: time, x: a.x, y: a.y, z: a.z });
    while (past.length > 1 && time - past[past.length - 2].t > TRAIL) past.pop();
    // Sideways, wider with the distance, or two lights would run into one.
    const pixel = (2 * Math.tan((camera.fov * Math.PI) / 360)) / max(tall, 1) / camera.zoom;
    // The Junkman has one eye: one light, and nothing for the other.
    const one = eyes.userData.apart === 0;
    const half = one ? 0 : max((eyes.userData.apart ?? 0.056) * eyes.getWorldScale(way).x * (1 + d * 0.06), 2.3 * pixel * d);
    const last = past[past.length - 1];
    for (const [i, e] of [-1, 1].entries()) {
      at[i].set(a.x + side.x * half * e, a.y + side.y * half * e, a.z + side.z * half * e, one && e > 0 ? 0 : power);
      tail[i].set(last.x + side.x * half * e, last.y + side.y * half * e, last.z + side.z * half * e, smooth(3.2, 5, run) * 0.45);
    }
    const { uniforms: u } = this.mat;
    u.tint.value.set(TINTS[look] ?? TINTS.hermit).lerp(MOON_RED, red * 0.2);
    u.pixel.value = pixel;
    u.near.value = ghost ? min(0.7, d * 0.4) : 0.18;
    // The clown's are slits.
    u.slit.value = look === 'clown' ? 1.7 : 1;
    this.mesh.visible = power > 0.004;
  }
}
