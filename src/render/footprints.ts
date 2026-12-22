/**
 * Footprints of everyone who runs, going faint until they are gone. The killer can follow them, so people see their own too.
 * One draw. Every browser keeps its own list from the positions it has anyway (sim/traces.ts), so nothing is sent.
 */
import * as THREE from 'three';
import type { World } from '../sim/game';
import { landHeight } from '../sim/island';
import { PRINT_TIME, Tracks } from '../sim/traces';

/** Eight people running all the time leave about this many. */
const MOST = 640;

export class Footprints {
  readonly tracks = new Tracks();
  private spot = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4);
  /** Slope, when it was made, left or right. */
  private look = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4);
  private uniforms = { now: { value: 0 } };
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private next = 0;
  private drawn = -1;
  private clock = 0;

  constructor() {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('spot', this.spot);
    g.setAttribute('look', this.look);
    g.instanceCount = 0;
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: this.uniforms,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: `
        attribute vec4 spot, look;
        uniform float now;
        varying vec2 at;
        varying float faint;
        void main() {
          at = vec2(position.x * look.w, position.y);
          float c = cos(spot.w), s = sin(spot.w);
          vec2 p = vec2(position.x * c + position.y * s, -position.x * s + position.y * c) * vec2(0.21);
          vec4 v = viewMatrix * vec4(spot.x + p.x, spot.y + dot(p, look.xy) + 0.025, spot.z + p.y, 1.0);
          float age = (now - look.z) / ${PRINT_TIME.toFixed(1)};
          // Faint with time, and nobody reads the ground from afar.
          faint = (1.0 - smoothstep(0.35, 1.0, age)) * (1.0 - smoothstep(9.0, 17.0, length(v.xyz))) * step(0.0, age);
          gl_Position = faint < 0.01 ? vec4(0.0, 0.0, 2.0, 1.0) : projectionMatrix * v;
          gl_Position.z -= 0.0012 * gl_Position.w;
        }`,
      fragmentShader: `
        varying vec2 at;
        varying float faint;
        void main() {
          // Ball and heel pressed in, five toes, and a rim of pushed-up earth that catches the moon.
          vec2 p = at;
          float d = length((p - vec2(0.02, 0.24)) / vec2(1.0, 0.86)) - 0.33;
          d = min(d, length((p - vec2(0.1, -0.5)) / vec2(0.82, 1.0)) - 0.27);
          float arch = length((p - vec2(0.17, -0.12)) / vec2(0.62, 1.25)) - 0.26;
          d = min(d, arch);
          for (float i = 0.0; i < 5.0; i++) d = min(d, length(p - vec2(-0.27 + i * 0.145, 0.75 - i * i * 0.022)) - (0.105 - i * 0.012));
          float a = smoothstep(0.03, -0.05, d);
          float rim = smoothstep(0.09, 0.0, abs(d - 0.05)) * (0.4 + 0.6 * smoothstep(-0.5, 0.7, at.y));
          gl_FragColor = vec4(vec3(0.004, 0.004, 0.006) * a + vec3(0.1, 0.12, 0.15) * rim, a * 0.78) * faint;
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    this.mesh.visible = false;
  }

  /** A new island. */
  clear(): void {
    Object.assign(this.tracks, new Tracks());
    this.next = this.mesh.geometry.instanceCount = 0;
    this.drawn = -1;
    this.mesh.visible = false;
  }

  update(world: World): void {
    if (world.time < this.clock) this.clear();
    if (world.time - this.clock < 0.1 && this.drawn >= 0) return void (this.uniforms.now.value = world.time);
    this.clock = this.uniforms.now.value = world.time;
    const { tracks, spot, look, mesh } = this;
    tracks.step(world.players, world.time);
    const fresh = tracks.prints.filter((p) => p.time > this.drawn);
    this.drawn = world.time;
    for (const p of fresh) {
      const i = this.next++ % MOST;
      const side = p.left ? 0.13 : -0.13;
      const x = p.x + Math.cos(p.aim) * side;
      const z = p.z - Math.sin(p.aim) * side;
      const ground = landHeight(x, z);
      const flat = Math.abs(p.y - ground) > 0.3;
      spot.setXYZW(i, x, flat ? p.y : ground, z, p.aim);
      look.setXYZW(i, flat ? 0 : (landHeight(x + 0.3, z) - landHeight(x - 0.3, z)) / 0.6, flat ? 0 : (landHeight(x, z + 0.3) - landHeight(x, z - 0.3)) / 0.6, p.time, p.left ? 1 : -1);
    }
    if (fresh.length) {
      spot.needsUpdate = look.needsUpdate = true;
      mesh.geometry.instanceCount = Math.min(MOST, this.next);
    }
    mesh.visible = tracks.prints.length > 0;
  }
}
