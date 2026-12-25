/**
 * The locked house with the stone heads (sim/vaults.ts). The moon falls through the roof on one of them. Each has one eye of glass, takes the
 * light in and throws it out where it looks, and the same eye sits beside the gate.
 */
import * as THREE from 'three';
import { EYE, GATE, GAZE, HEADS, HOUSE } from '../sim/vaulthouse';
import { TO_EYE, light, lookPoint, looks, shut, stray, type Vault } from '../sim/vaults';
import { Clay } from './clay';
import { IRON, MOSSY, STONE } from './patterns';

const MOON = new THREE.Color('#a9cdff');
const GREEN = new THREE.Color('#74e68c');
const WARM = new THREE.Color('#ffb14a');
const DARK = '#38322e';
/** How far before the middle of a head its eye is. */
const FRONT = 0.36;
const soft = (from: number, to: number, speed: number, dt: number) => from + (to - from) * (1 - Math.exp(-speed * dt));

/** Bright in the middle and gone at its edges, wherever one looks at it from. */
const VERTEX = `varying vec3 n; varying vec3 e; varying float far; 
void main() { vec4 p = modelViewMatrix * vec4(position, 1.); n = normalMatrix * normal; e = -p.xyz; far = uv.y; gl_Position = projectionMatrix * p; }`;
const FRAGMENT = `uniform vec3 color; uniform float power; uniform float time; uniform float fade; varying vec3 n; varying vec3 e; varying float far;
void main() {
  float mid = pow(abs(dot(normalize(n), normalize(e))), 2.2);
  float dust = .82 + .18 * sin(far * 21. - time * .9) * sin(far * 8. + time * .5);
  float near = smoothstep(.15, .9, length(e));
  gl_FragColor = vec4(color * power * mid * dust * near * mix(1., 1. - far, fade), 1.);
  #include <colorspace_fragment>
}`;
class Beam {
  readonly mesh: THREE.Mesh<THREE.CylinderGeometry, THREE.ShaderMaterial>;
  constructor(from: number, to: number, fade: number) {
    // One long, along z.
    const g = new THREE.CylinderGeometry(to, from, 1, 14, 1, true).translate(0, 0.5, 0).rotateX(Math.PI / 2);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { color: { value: MOON.clone() }, power: { value: 0 }, time: { value: 0 }, fade: { value: fade } } }));
    this.mesh.renderOrder = 3;
  }
  set(power: number, time: number, color = MOON): void {
    const u = this.mesh.material.uniforms;
    u.power.value = power;
    u.time.value = time;
    u.color.value.copy(color);
    this.mesh.visible = power > 0.01;
  }
}
const glass = () => new THREE.MeshStandardMaterial({ color: '#27313d', roughness: 0.12, metalness: 0.1, emissive: MOON.clone(), emissiveIntensity: 0 });
const eyeball = (look: THREE.Material, r: number) => {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 14), look);
  m.scale.z = 0.55;
  return m;
};
/** The setting of an eye: a ring of iron round the glass. */
const ring = (c: Clay, r: number, z: number) => {
  for (let i = 0; i < 14; i++) c.at([0, 0, z], [0, 0, (i / 14) * Math.PI * 2], () => c.box([0, r + 0.03, 0], [0.105, 0.065, 0.1], { color: '#8a7440', pattern: IRON, bevel: 0.015 }));
};

function head(k: number): THREE.Mesh {
  const c = new Clay(120 + k);
  const stone = { color: ['#8b8375', '#857f77', '#90846f', '#7f7a70'][k], pattern: STONE, bevel: 0.05 };
  // In the middle of it the eye, and all else of the face round that.
  c.box([0, 0, -0.02], [0.6, 0.62, 0.56], { ...stone, bevel: 0.09, rough: 0.012 });
  c.box([0, 0.25, 0.27], [0.64, 0.13, 0.17], stone);
  c.box([0, 0.39, -0.02], [0.5, 0.2, 0.48], { ...stone, taper: 0.75 });
  for (const s of [-1, 1]) {
    c.box([s * 0.34, -0.03, -0.02], [0.11, 0.36, 0.22], stone);
    c.box([s * 0.22, -0.05, 0.27], [0.12, 0.3, 0.1], stone);
  }
  c.box([0, -0.2, 0.31], [0.13, 0.12, 0.13], { ...stone, taper: 0.8 });
  c.box([0, -0.36, 0.02], [0.52, 0.16, 0.54], stone);
  c.box([0, -0.315, 0.285], [0.32, 0.045, 0.03], { color: '#1d1916', pattern: STONE, bevel: 0.004 });
  for (const x of [-0.09, 0.02, 0.1]) c.box([x, -0.315, 0.3], [0.05, 0.05, 0.03], { color: '#b5ab97', pattern: STONE, bevel: 0.01 });
  ring(c, 0.125, 0.29);
  if (k % 2) c.blob([-0.14, 0.48, -0.08], [0.17, 0.05, 0.15], { color: '#4a5a33', pattern: MOSSY });
  return c.mesh();
}

export class MoonHeads {
  readonly inside = new THREE.Group();
  /** The moon over the roof, seen from afar. */
  readonly above = new THREE.Group();
  readonly things: (THREE.Object3D | undefined)[] = [];
  /** Where light falls. */
  readonly lights: { x: number; y: number; z: number; on: number; color: THREE.Color }[] = [];
  private heads: { at: THREE.Group; eye: THREE.MeshStandardMaterial; beam: Beam; turn: number; long: number; lit: number }[] = [];
  private gem = glass();
  private lit = 0;
  private shaft = new Beam(0.17, 0.3, 0);
  private sky = new Beam(0.3, 0.9, 1);
  private hole = new THREE.Mesh(new THREE.CircleGeometry(0.3, 24), new THREE.MeshBasicMaterial({ color: MOON.clone().multiplyScalar(1.6) }));

  constructor(v: Vault) {
    const c = new Clay(118);
    HEADS.forEach((h, k) => {
      c.stones([h.x, 0.5, h.z], [0.56, 1, 0.56], { color: '#6f685d', size: 0.5 });
      c.lathe([h.x, 1, h.z], [[0, 0], [0.36, 0], [0.36, 0.1], [0, 0.1]], 20, { color: '#8a7440', pattern: IRON });
      const at = new THREE.Group();
      at.position.set(h.x, GAZE, h.z);
      const eye = glass();
      const ball = eyeball(eye, 0.125);
      ball.position.z = 0.29;
      const beam = new Beam(0.05, 0.075, 0);
      beam.mesh.position.z = FRONT;
      const mesh = head(k);
      at.add(mesh, ball, beam.mesh);
      const to = this.goal(v, k);
      at.rotation.y = to.turn;
      this.inside.add(at);
      this.heads.push({ at, eye, beam, ...to, lit: 0 });
      this.things[k] = mesh;
      this.lights.push({ x: h.x, y: GAZE, z: h.z, on: 0, color: MOON });
    });
    // The eye beside the gate, on a post of iron, and its chain up to where the gate hangs.
    c.box([EYE.x, 0.06, EYE.z], [0.5, 0.12, 0.5], { color: DARK, pattern: IRON, bevel: 0.02 });
    c.beam([EYE.x, 0.1, EYE.z], [EYE.x, GAZE - 0.2, EYE.z], 0.16, 0.16, { color: DARK, pattern: IRON });
    c.at([EYE.x, GAZE, EYE.z], [0, this.facing(), 0], () => {
      c.lathe([0, 0, 0], [[0, -0.2], [0.17, -0.17], [0.23, 0], [0.17, 0.17], [0, 0.2]], 14, { color: DARK, pattern: IRON });
      ring(c, 0.17, 0.17);
    });
    c.tube([[EYE.x, GAZE + 0.18, EYE.z], [EYE.x, HOUSE.h - 0.4, EYE.z], [GATE.x, HOUSE.h - 0.4, GATE.z]], 0.045, { color: '#8a7440', pattern: IRON, sides: 8 });
    const gem = eyeball(this.gem, 0.17);
    gem.position.set(EYE.x + Math.sin(this.facing()) * 0.18, GAZE, EYE.z + Math.cos(this.facing()) * 0.18);
    gem.rotation.y = this.facing();
    this.inside.add(c.mesh(), gem);
    this.lights.push({ x: EYE.x - 0.4, y: GAZE, z: EYE.z + 0.5, on: 0, color: MOON });
    this.things[6] = gem;
    const moon = HEADS[v.answer[0]];
    // What the stone throws back into the room: there is no lamp in here, and a small light in the hand does not reach the walls.
    this.lights.push({ x: moon.x * 0.4, y: GAZE + 0.95, z: moon.z * 0.4, on: 3.6, color: MOON });
    const top = HOUSE.h - HOUSE.floor - 0.02;
    this.shaft.mesh.position.set(moon.x, GAZE + 0.45, moon.z);
    this.shaft.mesh.rotation.x = -Math.PI / 2;
    this.shaft.mesh.scale.z = top - GAZE - 0.45;
    this.hole.position.set(moon.x, top, moon.z);
    this.hole.rotation.x = Math.PI / 2;
    this.inside.add(this.shaft.mesh, this.hole);
    this.sky.mesh.position.set(moon.x, HOUSE.h + 0.4, moon.z);
    this.sky.mesh.rotation.x = -Math.PI / 2;
    this.sky.mesh.scale.z = 24;
    this.above.add(this.sky.mesh);
  }

  /** Towards the middle of the room, where the heads are. */
  private facing(): number { return Math.atan2(-1.9 - EYE.x, 0.5 - EYE.z); }

  private goal(v: Vault, k: number): { turn: number; long: number } {
    const to = looks(v.answer, k)[v.drums[k]];
    const at = lookPoint(to);
    const [dx, dz] = [at.x - HEADS[k].x, at.z - HEADS[k].z];
    // Up to the stone of the next one, or to the glass, or to the wall.
    return { turn: Math.atan2(dx, dz), long: Math.hypot(dx, dz) - FRONT - (to < TO_EYE ? 0.3 : to === TO_EYE ? 0.24 : 0) };
  }

  update(v: Vault, dt: number, time: number, near: boolean, hand: number): void {
    const closed = shut(v);
    const color = v.open && !v.broken ? GREEN : MOON;
    this.sky.set(0.14, time);
    if (!near) return;
    const way = light(v);
    this.shaft.set(0.6, time);
    const wants = v.helps && closed ? stray(v)?.head : undefined;
    this.heads.forEach((h, k) => {
      const to = this.goal(v, k);
      const left = Math.atan2(Math.sin(to.turn - h.turn), Math.cos(to.turn - h.turn));
      h.turn += left * (1 - Math.exp(-9 * dt));
      h.long = soft(h.long, to.long, 9, dt);
      h.at.rotation.y = h.turn;
      h.at.position.y = GAZE + Math.abs(left) * 0.012 * Math.abs(Math.sin(time * 38));
      // One after the other, as the light gets there. What is on its way round passes nothing on.
      const before = way.indexOf(k) - 1;
      const given = way.indexOf(k) < 0 ? 0 : before < 0 ? 1 : this.heads[way[before]].lit > 0.8 && this.still(v, way[before]) ? 1 : 0;
      h.lit = given ? Math.min(1, h.lit + dt * 5) : Math.max(0, h.lit - dt * 9);
      h.beam.mesh.scale.z = Math.max(0.01, h.long * h.lit);
      h.beam.set(1.1 * h.lit, time, color);
      const asks = k === wants ? 0.9 + 0.7 * Math.sin(time * 5) : 0;
      h.eye.emissive.copy(asks ? WARM : color);
      h.eye.emissiveIntensity = Math.max(2.4 * h.lit, asks, hand === k ? 0.35 : 0.03);
      const end = this.lights[k];
      // It shines where it ends, a little before that.
      end.x = HEADS[k].x + Math.sin(h.turn) * (h.long + FRONT - 0.35);
      end.z = HEADS[k].z + Math.cos(h.turn) * (h.long + FRONT - 0.35);
      end.on = 0.6 * h.lit;
      end.color = color;
    });
    const last = way[way.length - 2];
    const there = way[way.length - 1] === TO_EYE && this.heads[last].lit > 0.9 && this.still(v, last);
    this.lit = soft(this.lit, there ? 1 : 0, 8, dt);
    this.gem.emissive.copy(color);
    // Until the light is there it opens and shuts slowly, so that one sees where the light has to end.
    this.gem.emissiveIntensity = Math.max(3 * this.lit, closed ? 0.55 + 0.45 * Math.sin(time * 2) : 0);
    this.lights[HEADS.length].on = this.lit;
    this.lights[HEADS.length].color = color;
  }

  private still(v: Vault, k: number): boolean {
    const d = this.goal(v, k).turn - this.heads[k].turn;
    return Math.abs(Math.atan2(Math.sin(d), Math.cos(d))) < 0.08;
  }
}
