/**
 * Where something stuck has groaned (sim/toll.ts), dust goes up over the trees, red with rust and lit from below. From afar only
 * roughly there, and drawn nearer and smaller, so that the night does not swallow it. Whoever works stands under it.
 */
import * as THREE from 'three';
import { landHeight, type Vec2 } from '../sim/island';
import { rand } from './kit';

const PUFFS = 16;
/** Seconds it hangs there. */
const STAY = 9;
/** Nothing is drawn further away than this. */
const DRAWN = 95;
/** Nobody further off than this sees it. */
const FAR = 190;
const smooth = (n: number) => { const t = Math.min(1, Math.max(0, n)); return t * t * (3 - 2 * t); };

export class Dust {
  readonly root: THREE.InstancedMesh;
  private light = new THREE.InstancedBufferAttribute(new Float32Array(PUFFS * 2), 2);
  private o = new THREE.Object3D();
  private now?: { x: number; y: number; z: number; at: number };

  constructor() {
    const geo = new THREE.PlaneGeometry(2, 2);
    geo.setAttribute('lit', this.light.setUsage(THREE.DynamicDrawUsage));
    this.root = new THREE.InstancedMesh(geo, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, toneMapped: false,
      vertexShader: 'attribute vec2 lit; varying vec2 p; varying vec2 l; void main() { p = position.xy; l = lit; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec2 p; varying vec2 l;
        // In whole numbers: with fractions neighbouring squares disagreed about their shared corner, and the dust fell into blocks.
        float hash(vec2 q) { uvec2 k = uvec2(ivec2(q)); uint h = (k.x * 1597334677u) ^ (k.y * 3812015801u); h = (h ^ (h >> 16)) * 2654435769u; return float(h >> 16) / 65535.0; }
        float puff(vec2 q) { vec2 i = floor(q), f = fract(q); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }
        void main() {
          vec2 q = p * 2.1 + l.y * 23.0;
          float n = 0.65 * puff(q) + 0.35 * puff(q * 2.3 + 5.0);
          float a = smoothstep(1.0, 0.0, length(p) + (n - 0.5) * 0.9) * smoothstep(0.2, 0.75, n) * l.x;
          // The noise reaches past the edge of the square, which would show as a straight cut.
          a *= 1.0 - smoothstep(0.65, 1.0, length(p));
          if (a < 0.004) discard;
          gl_FragColor = vec4(mix(vec3(0.17, 0.085, 0.06), vec3(0.6, 0.27, 0.11), smoothstep(1.1, -0.2, l.y + p.y * 0.12) * (0.6 + 0.6 * n)), a);
        }`,
    }), PUFFS);
    this.root.frustumCulled = false;
    this.root.renderOrder = 8;
    this.root.visible = false;
  }

  rise(at: Vec2, eye: Vec2, time: number): void {
    const d = Math.hypot(at.x - eye.x, at.z - eye.z);
    if (d > FAR) return;
    // The place, not the spot. Close by everybody sees what it comes from.
    const [a, off] = [rand(at.x * 7 + at.z) * 6.283, d > 25 ? d * 0.12 : 0];
    const [x, z] = [at.x + Math.cos(a) * off, at.z + Math.sin(a) * off];
    this.now = { x, y: Math.max(0, landHeight(x, z)), z, at: time };
  }

  update(camera: THREE.Camera, time: number): void {
    const { now, o, root } = this;
    const t = now ? time - now.at : 99;
    root.visible = !!now && t >= 0 && t < STAY;
    if (!now || !root.visible) return;
    const { x: ex, y: ey, z: ez } = camera.position;
    o.quaternion.copy(camera.quaternion);
    for (let i = 0; i < PUFFS; i++) {
      const [a, b, c] = [rand(i + 3), rand(i + 57), rand(i + 91)];
      const up = i / (PUFFS - 1), own = t - up * 1.1;
      const rise = smooth(own / 3);
      const wide = (0.6 + up * 3.4) * rise;
      const x = now.x + Math.cos(a * 6.283) * wide + t * 0.25 * up, z = now.z + Math.sin(a * 6.283) * wide;
      const y = now.y + 0.8 + up * 19 * rise + b;
      const far = Math.hypot(x - ex, y - ey, z - ez), near = Math.min(1, DRAWN / far);
      o.position.set(ex + (x - ex) * near, ey + (y - ey) * near, ez + (z - ez) * near);
      // Smaller with the distance, but never too small to be seen.
      o.scale.setScalar((1.2 + rise * (1.6 + up * 2.2 + c)) * near * (1 + Math.min(1, far / 110)));
      o.updateMatrix();
      root.setMatrixAt(i, o.matrix);
      // Nobody who stands in it is to be blind.
      this.light.setXY(i, smooth(own * 2) * (1 - smooth((t - 4.5) / (STAY - 4.5))) * 0.6 * smooth((far - 2) / 9), up);
    }
    root.instanceMatrix.needsUpdate = this.light.needsUpdate = true;
  }
}
