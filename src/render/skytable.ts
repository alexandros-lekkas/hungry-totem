/**
 * The observatory (sim/observatory.ts): the dome with its long glass, the table with the island on it, and the light that shows the killer there.
 * The island lies on the table as it lies under your feet: what is that way on it is that way outside.
 */
import * as THREE from 'three';
import type { World } from '../sim/game';
import { CAMP, DOCK, EDGE, GRID, HEIGHTS, PLACES, TABLES, pavedAt } from '../sim/island';
import { HOT, TABLE, burns, shown, small, tooHot } from '../sim/observatory';
import { Clay } from './clay';
import { GLOW, IRON, PLANKS, STONE } from './patterns';
import type { Glow } from './post';
import type { Spark } from './twists';

const BRASS = '#b09a52';
const DARK = '#38322e';
const OAK = '#66482f';
const RED = new THREE.Color('#ff4a2e');
const LIGHT = new THREE.Color('#ffe2a6');
const [DISC, DOME, UP] = [1.22, 6.15, 3.85];
const soft = (from: number, to: number, speed: number, dt: number) => from + (to - from) * (1 - Math.exp(-speed * dt));

/** The island from above, round, in the colours of an old globe. */
function island(): THREE.Texture {
  const n = 256;
  const wide = DISC / small(DISC);
  const canvas = Object.assign(document.createElement('canvas'), { width: n, height: n });
  const c = canvas.getContext('2d')!;
  const image = c.createImageData(n, n);
  const at = (x: number, z: number) => HEIGHTS[Math.min(GRID - 1, Math.max(0, Math.round(z + EDGE))) * GRID + Math.min(GRID - 1, Math.max(0, Math.round(x + EDGE)))];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const [x, z] = [(i / (n - 1) - 0.5) * 2 * wide, (j / (n - 1) - 0.5) * 2 * wide];
    const h = at(x, z);
    // Light from the upper left, as on every map.
    const lean = 1 + Math.max(-0.35, Math.min(0.35, (h - at(x - 3, z - 3)) * 0.13));
    const [r, g, b] = h < -0.35 ? [14, 42, 74] : h < 0.05 ? [36, 92, 120] : pavedAt(x, z) > 0.4 ? [214, 186, 128] : h < 1 ? [176, 146, 88] : h < 7 ? [62, 92, 44] : h < 14 ? [92, 84, 50] : [120, 100, 84];
    image.data.set([r * lean, g * lean, b * lean, 255], (j * n + i) * 4);
  }
  c.putImageData(image, 0, 0);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Light one sees in the air: a cone that fades towards its far end. */
function ray(top: number, bottom: number, high: number, strong: number): THREE.Mesh<THREE.CylinderGeometry, THREE.ShaderMaterial> {
  const look = new THREE.ShaderMaterial({
    uniforms: { on: { value: 0 }, tone: { value: LIGHT.clone() } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: 'varying float up; varying float edge; void main() { up = uv.y; vec3 n = normalize(normalMatrix * normal); vec4 p = modelViewMatrix * vec4(position, 1.0); edge = abs(dot(n, normalize(p.xyz))); gl_Position = projectionMatrix * p; }',
    fragmentShader: `uniform float on; uniform vec3 tone; varying float up; varying float edge; void main() { gl_FragColor = vec4(tone * on * ${strong.toFixed(3)} * pow(edge, 2.0) * (1.0 - up * up), 1.0); }`,
  });
  const m = new THREE.Mesh(new THREE.CylinderGeometry(top, bottom, high, 28, 1, true), look);
  m.frustumCulled = false;
  return m;
}

export class SkyTable {
  readonly root = new THREE.Group();
  readonly sparks: Spark[] = [];
  readonly glows: Glow[] = [];
  private dome = new THREE.Group();
  private inside = new THREE.Group();
  private him = new THREE.Group();
  private crank = new THREE.Group();
  private map: THREE.MeshStandardMaterial;
  private rim = new THREE.MeshStandardMaterial({ color: BRASS, roughness: 0.45, metalness: 0.4, emissive: LIGHT.clone(), emissiveIntensity: 0 });
  private eyes = new THREE.MeshStandardMaterial({ color: '#3a0f0a', emissive: RED, emissiveIntensity: 2.4 });
  private halo = new THREE.MeshBasicMaterial({ color: RED, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
  private pulse: THREE.Mesh;
  private down = ray(0.12, DISC * 0.98, UP + 1.6 - TABLE.h, 0.035);
  private beam = ray(2.6, 0.7, 46, 0.2);
  private light = 0;
  private spin = 0;

  constructor() {
    const t = TABLES[0];
    this.root.position.set(t.x, t.y, t.z);
    const turned = new THREE.Group();
    turned.rotation.y = t.turn;
    const c = new Clay(120);
    c.stones([0, 0.16, 0], [1.5, 0.32, 1.5], { color: '#837a6e', size: 0.6 });
    c.lathe([0, 0.3, 0], [[0.62, 0], [0.42, 0.12], [0.36, 0.3], [0.5, 0.46], [1.1, 0.54], [1.3, 0.56]], 24, { color: OAK, pattern: PLANKS });
    // The sky it was made for hangs under the dome: rings of brass.
    for (const [r, x, z] of [[1.5, 0.35, 0.2], [1.25, -0.5, 0.35], [0.95, 0.9, -0.3]]) c.at([0, UP + 0.15, 0], [x, 0, z], () => c.tube(Array.from({ length: 25 }, (_, i): [number, number, number] => [Math.cos(i * 0.2618) * r, 0, Math.sin(i * 0.2618) * r]), 0.028, { color: BRASS, pattern: IRON, sides: 5, steps: 48 }));
    turned.add(c.mesh());
    const rim = new THREE.Mesh(new THREE.TorusGeometry(1.29, 0.065, 8, 40), this.rim);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = TABLE.h - 0.04;
    turned.add(rim);
    // The crank, where one stands coming in.
    const k = new Clay(121);
    k.lathe([0, 0, 0], [[0, -0.03], [0.2, -0.03], [0.2, 0.03], [0, 0.03]], 18, { color: BRASS, pattern: IRON });
    k.box([0, 0.05, 0.09], [0.05, 0.05, 0.24], { color: DARK, pattern: IRON, bevel: 0.01 });
    k.tube([[0, 0.05, 0.19], [0, 0.2, 0.19]], 0.032, { color: '#a4473b', pattern: PLANKS, sides: 8 });
    this.crank.add(k.mesh());
    this.crank.position.set(0.55, TABLE.h - 0.22, 1.2);
    this.crank.rotation.x = Math.PI / 2 - 0.5;
    turned.add(this.crank);
    this.root.add(turned);

    const skin = island();
    this.map = new THREE.MeshStandardMaterial({ map: skin, color: '#8c8c8c', roughness: 0.95, emissive: '#ffffff', emissiveMap: skin, emissiveIntensity: 0.1 });
    const disc = new THREE.Mesh(new THREE.CircleGeometry(DISC + 0.02, 48), this.map);
    disc.rotation.x = -Math.PI / 2;
    disc.position.y = TABLE.h - 0.03;
    disc.receiveShadow = true;
    this.inside.add(disc);
    // What one knows the island by: the fire, the boat, and a post for every big place.
    const pins = new Clay(122);
    const ground = TABLE.h - 0.03;
    const scale = small(DISC);
    for (const p of PLACES) {
      const [x, z] = [p.x * scale, p.z * scale];
      if (p === CAMP) pins.lathe([x, ground, z], [[0, 0], [0.04, 0.02], [0.028, 0.07], [0, 0.13]], 8, { color: '#ff9a3c', pattern: IRON });
      else if (p === DOCK) {
        pins.box([x, ground + 0.03, z], [0.13, 0.045, 0.06], { color: '#a4473b', pattern: PLANKS, bevel: 0.012 });
        pins.box([x, ground + 0.1, z], [0.012, 0.12, 0.012], { color: OAK, pattern: PLANKS, bevel: 0.002 });
        pins.box([x + 0.03, ground + 0.12, z], [0.055, 0.06, 0.006], { color: '#e9dfc4', pattern: PLANKS, bevel: 0.002 });
      } else if (p.name === 'Observatory') {
        // You are here: the only dome on it, in brass.
        pins.lathe([x, ground, z], [[0, 0], [0.05, 0], [0.05, 0.05], [0.035, 0.09], [0, 0.105]], 12, { color: '#ffd98a', pattern: GLOW });
      } else pins.box([x, ground + 0.03, z], [0.035, 0.06, 0.035], { color: '#e9dfc4', pattern: STONE, bevel: 0.008, taper: 0.4 });
    }
    this.inside.add(pins.mesh());

    // Him, a foot high: black, broad, with eyes that burn.
    const h = new Clay(123);
    h.lathe([0, 0, 0], [[0, 0], [0.05, 0.005], [0.042, 0.07], [0.06, 0.125], [0.03, 0.155], [0.034, 0.185], [0, 0.215]], 10, { color: '#17110f', pattern: STONE });
    this.him.add(h.mesh());
    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.0095, 8, 6), this.eyes);
      eye.position.set(s * 0.015, 0.185, 0.03);
      this.him.add(eye);
    }
    this.pulse = new THREE.Mesh(new THREE.RingGeometry(0.075, 0.1, 28), this.halo);
    this.pulse.rotation.x = -Math.PI / 2;
    this.pulse.position.y = 0.006;
    this.him.add(this.pulse);
    this.him.position.y = ground;
    this.him.scale.setScalar(1.7);
    this.inside.add(this.him);
    this.down.position.y = (TABLE.h + UP + 1.6) / 2;
    this.down.rotation.x = Math.PI;
    this.inside.add(this.down);
    this.root.add(this.inside);

    // The dome, open in one place, and the glass that looks out there.
    const d = new Clay(124);
    const gap = 0.2;
    d.sheet((u, v) => {
      const a = gap + u * (Math.PI * 2 - gap * 2);
      const e = v * 1.42;
      return [Math.sin(a) * Math.cos(e) * DOME, Math.sin(e) * DOME * 0.86, Math.cos(a) * Math.cos(e) * DOME];
    }, 30, 9, { color: '#5b6a66', pattern: IRON, round: true });
    for (const s of [-1, 1]) d.tube(Array.from({ length: 9 }, (_, i): [number, number, number] => { const e = (i / 8) * 1.42; return [Math.sin(gap * s) * Math.cos(e) * DOME * 1.01, Math.sin(e) * DOME * 0.87, Math.cos(gap) * Math.cos(e) * DOME * 1.01]; }), 0.11, { color: DARK, pattern: IRON, sides: 6 });
    for (let i = 1; i < 8; i++) d.tube(Array.from({ length: 8 }, (_, k): [number, number, number] => { const [a, e] = [(i / 8) * Math.PI * 2, (k / 7) * 1.42]; return [Math.sin(a) * Math.cos(e) * DOME * 1.005, Math.sin(e) * DOME * 0.866, Math.cos(a) * Math.cos(e) * DOME * 1.005]; }), 0.06, { color: DARK, pattern: IRON, sides: 5 });
    d.lathe([0, -0.05, 0], [[DOME - 0.05, 0], [DOME + 0.18, 0], [DOME + 0.18, 0.28], [DOME - 0.05, 0.28]], 32, { color: DARK, pattern: IRON });
    d.at([0, 1.1, 0], [-0.62, 0, 0], () => {
      d.tube([[0, 0, -1.6], [0, 0, 3]], 0.42, { color: BRASS, pattern: IRON, sides: 16 });
      d.tube([[0, 0, 3], [0, 0, 7.4]], 0.34, { color: '#8d7a45', pattern: IRON, sides: 16 });
      for (const z of [-1.4, 2.9, 7.2]) d.tube([[0, 0, z], [0, 0, z + 0.3]], z > 3 ? 0.42 : 0.49, { color: DARK, pattern: IRON, sides: 16 });
    });
    this.dome.add(d.mesh());
    this.dome.position.y = UP - 0.1;
    this.beam.position.set(0, 1.1 + 25, 0);
    const lean = new THREE.Group();
    lean.rotation.x = 0.4;
    lean.add(this.beam);
    this.dome.add(lean);
    this.root.add(this.dome);
  }

  update(world: World, camera: THREE.Camera, dt: number, time: number): void {
    this.sparks.length = this.glows.length = 0;
    const t = TABLES[0];
    const far = Math.hypot(camera.position.x - t.x, camera.position.z - t.z);
    const lit = burns(world);
    // It flickers before it gives up, and glows red until it has cooled.
    const old = lit && world.sky ? world.sky.lit - world.time : 0;
    const goal = lit ? (old < 1.2 ? 0.45 + 0.4 * Math.abs(Math.sin(time * 23)) : 1) : 0;
    this.light = soft(this.light, goal, lit ? 7 : 5, dt);
    this.root.visible = far < 130 || this.light > 0.01;
    if (!this.root.visible) return;
    const k = shown(world);
    // The glass follows him.
    if (k) {
      const want = Math.atan2(k.x - t.x, k.z - t.z);
      const off = ((want - this.dome.rotation.y + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      this.dome.rotation.y += Math.max(-0.7 * dt, Math.min(0.7 * dt, off));
    }
    this.beam.visible = this.light > 0.01;
    this.beam.material.uniforms.on.value = this.light;
    this.inside.visible = far < 40;
    if (far > 40) return;
    const hot = tooHot(world);
    this.map.emissiveIntensity = 0.12 + 0.6 * this.light;
    this.down.visible = this.light > 0.01;
    this.down.material.uniforms.on.value = this.light;
    // Until somebody has turned it, the rim says where hands belong.
    const calls = !world.sky ? 0.45 + 0.25 * Math.sin(time * 2.4) : 0;
    this.rim.emissive.copy(hot ? RED : LIGHT);
    this.rim.emissiveIntensity = soft(this.rim.emissiveIntensity, hot ? 0.9 * Math.min(1, (world.sky!.dead - world.time) / HOT + 0.3) : Math.max(calls, this.light * 0.5), 5, dt);
    const turns = world.players.some((p) => p.hold > 0 && p.role !== 'killer' && Math.hypot(p.x - t.x, p.z - t.z) < 2.6);
    if (turns && !hot) this.spin += dt * 5;
    this.crank.children[0].rotation.y = this.spin;
    this.him.visible = !!k && this.light > 0.2;
    if (k) {
      const [x, z] = [k.x * small(DISC), k.z * small(DISC)];
      const r = Math.max(1, Math.hypot(x, z) / (DISC - 0.08));
      this.him.position.x = x / r;
      this.him.position.z = z / r;
      this.him.rotation.y = k.yaw;
      const beat = (time * 0.9) % 1;
      this.pulse.scale.setScalar(0.7 + beat * 1.5);
      this.halo.opacity = 0.9 * (1 - beat);
      this.glows.push({ x: t.x + x / r, y: t.y + TABLE.h + 0.15, z: t.z + z / r, color: RED, tight: 3, power: 0.012 });
    }
    if (this.light > 0.03) this.sparks.push({ x: t.x, y: t.y + 2.6, z: t.z, power: 6 * this.light, color: LIGHT });
    else if (calls) this.sparks.push({ x: t.x, y: t.y + 1.6, z: t.z, power: 4 * calls });
  }

  dispose(): void {
    this.root.removeFromParent();
    this.root.traverse((o) => o instanceof THREE.Mesh && o.geometry.dispose());
    for (const m of [this.map, this.rim, this.eyes, this.halo, this.down.material, this.beam.material]) m.dispose();
    this.map.map?.dispose();
  }
}
