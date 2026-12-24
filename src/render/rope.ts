/** The fisherman's hook on its rope: out fast, then dragged back. */
import * as THREE from 'three';
import { BARK, join, shape, surface, tube } from './kit';
import { IRON, TRUNK } from './patterns';

const OUT = 0.2;
const BACK = 0.34;
/** As long as somebody hangs on it. */
const HAUL = 0.95;
const STEPS = 28;

export class Rope {
  readonly root = new THREE.Group();
  private line: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private hook: THREE.Mesh;
  private age = 9;
  private far = new THREE.Vector3();
  private tip = new THREE.Vector3();
  private caught = false;
  /** Thrown by yourself, seen through your own eyes: it leaves from where you let it go, the rope from your hand below. */
  private own = false;

  constructor() {
    const pos: number[] = [];
    const index: number[] = [];
    for (let i = 0; i <= STEPS; i++) {
      pos.push(i / STEPS, -1, 0, i / STEPS, 1, 0);
      if (i < STEPS) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    }
    const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)).setIndex(index);
    this.line = new THREE.Mesh(g, new THREE.ShaderMaterial({
      side: THREE.DoubleSide, fog: true,
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), from: { value: new THREE.Vector3() }, to: { value: new THREE.Vector3() }, slack: { value: 0 }, shade: { value: 1 }, time: { value: 0 } },
      vertexShader: `
        #include <fog_pars_vertex>
        uniform vec3 from, to; uniform float slack, time; varying vec2 at;
        void main() {
          float t = position.x, bow = 4.0 * t * (1.0 - t);
          vec3 way = to - from;
          float far = max(length(way), 0.01);
          vec3 aside = normalize(vec3(way.z, 0.0, -way.x) + 1e-4);
          vec3 p = from + way * t - vec3(0.0, bow * slack, 0.0);
          // A loose rope snakes.
          p += (aside * sin(t * 13.0 - time * 30.0) + vec3(0.0, cos(t * 11.0 - time * 26.0), 0.0)) * bow * slack * 0.35;
          p += normalize(cross(way / far, cameraPosition - p)) * position.y * 0.032;
          at = vec2(t * far, position.y);
          vec4 mvPosition = viewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: `
        #include <common>
        #include <fog_pars_fragment>
        varying vec2 at;
        uniform float shade;
        void main() {
          float strand = abs(fract(at.x * 7.0 + at.y * 0.35) - 0.5) * 2.0;
          vec3 c = vec3(0.3, 0.21, 0.12) * (0.55 + 0.45 * smoothstep(0.0, 0.35, strand)) * (0.5 + 0.5 * sqrt(max(0.0, 1.0 - at.y * at.y)));
          gl_FragColor = vec4(c * shade, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
    }));
    this.line.frustumCulled = false;
    // Points along +z, the way it flies.
    this.hook = new THREE.Mesh(join([
      shape(tube(0.035, 0.045, 0.34, 8), '#7c8288', IRON, { at: [0, 0, -0.1], turn: [Math.PI / 2, 0, 0] }),
      shape(new THREE.TorusGeometry(0.15, 0.036, 8, 18, 3.9), '#8b9298', IRON, { at: [0, -0.15, 0.06], turn: [0, Math.PI / 2, 0] }),
      shape(tube(0.055, 0.055, 0.1, 8), BARK, TRUNK, { at: [0, 0, -0.26], turn: [Math.PI / 2, 0, 0] }),
    ]), surface);
    this.hook.castShadow = true;
    this.root.add(this.line, this.hook);
    this.root.visible = false;
  }

  /** The very hook he had in his hand, as big as it was there. */
  wear(weapon: THREE.Mesh): void {
    if (this.hook.geometry === weapon.geometry) return;
    this.hook.geometry = weapon.geometry;
    this.hook.material = weapon.material;
    weapon.getWorldScale(this.hook.scale);
  }
  get flying(): boolean { return this.root.visible; }
  private from = new THREE.Vector3();

  /** Lets go of the hook. `caught` pulls the rope tight on the way back. */
  fly(to: { x: number; y: number; z: number }, caught: boolean, from?: THREE.Vector3): void {
    // Near your own eyes a rope this pale would shine.
    this.line.material.uniforms.shade.value = from ? 0.5 : 1;
    if (from) this.from.copy(from);
    this.own = !!from;
    this.far.set(to.x, to.y, to.z);
    this.caught = caught;
    this.age = 0;
  }

  /** Where the hook is now, or nothing when it is back. */
  update(hand: THREE.Vector3, dt: number, time: number, prey?: { x: number; y: number; z: number }): THREE.Vector3 | undefined {
    const hauls = this.caught && !!prey;
    const flying = this.age < OUT + (hauls ? HAUL : BACK) && !(hauls && this.age > OUT + 0.15 && Math.hypot(prey!.x - hand.x, prey!.z - hand.z) < 1.4);
    this.root.visible = flying;
    if (!flying) return undefined;
    this.age += dt;
    const out = Math.min(1, this.age / OUT);
    const back = Math.min(1, Math.max(0, (this.age - OUT) / BACK));
    this.tip.lerpVectors(this.own && out < 1 ? this.from : hand, this.far, (1 - (1 - out) ** 2) * (1 - back * back));
    // Whoever is caught comes along on the end of it.
    if (hauls && this.age > OUT) this.tip.set(prey!.x, prey!.y + 0.8, prey!.z);
    const { from, to, slack, time: clock } = this.line.material.uniforms;
    from.value.copy(hand);
    to.value.copy(this.tip);
    clock.value = time;
    // A short piece has no room to snake.
    slack.value = back > 0 && this.caught ? 0.03 : Math.min(0.12 + 0.3 * back, 0.07 * hand.distanceTo(this.tip));
    this.hook.position.copy(this.tip);
    this.hook.lookAt(this.far.x * 2 - hand.x, this.far.y * 2 - hand.y, this.far.z * 2 - hand.z);
    return this.tip;
  }

  reset(): void {
    this.age = 9;
    this.root.visible = false;
  }
}
