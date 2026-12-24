/** Turns things round for a look, in the game's own light. Open /things.html, or see tools/things/look.mjs. */
import * as THREE from 'three';
import { quality } from '../../src/render/quality';
import { WIND } from '../../src/render/surface';
import { ancient, barrel, bonfire, makeItem, makeLantern, makeNote, makeProp, makeTotem, showStuck, stuff, thingsReady, tiki } from '../../src/render/things';

const [W, H] = [1600, 900];
const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
r.setSize(W, H);
r.setPixelRatio(1);
r.shadowMap.enabled = true;
r.toneMapping = THREE.NeutralToneMapping;
r.toneMappingExposure = 1.25;
document.body.append(r.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color('#2a3650');
scene.fog = new THREE.FogExp2('#2a3650', 0.02);
const moon = new THREE.DirectionalLight('#a4bbea', 1.6);
moon.position.set(-4, 6, -4);
const sky = new THREE.HemisphereLight('#6b82b4', '#2c2a34', 1.3);
const lamp = new THREE.PointLight('#ffcfa0', 13, 15, 1.7);
lamp.position.set(1.6, 2, 2.6);
lamp.castShadow = true;
lamp.shadow.radius = 5;
lamp.shadow.bias = -0.004;
const ground = new THREE.Mesh(new THREE.CircleGeometry(30, 40).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#4a4440', roughness: 1 }));
ground.receiveShadow = true;
scene.add(moon, sky, lamp, ground);
const cam = new THREE.PerspectiveCamera(30, W / H, 0.05, 100);
await thingsReady;
// Always the full shapes: this lens is longer than the game's.
quality.now.reach = 50;

const mesh = (g: THREE.BufferGeometry, m = stuff) => { const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; return o; };
const totem = makeTotem();
const all: Record<string, () => THREE.Object3D> = {
  totem: () => totem.root, giant: () => mesh(tiki(), ancient), lantern: makeLantern, barrel: () => mesh(barrel()), bonfire: () => mesh(bonfire()), note: () => mesh(makeNote()),
  ...Object.fromEntries((['fuel can', 'battery', 'propeller', 'coconut', 'fish', 'bandage', 'snare', 'musket', 'powder'] as const).map((k) => [k, () => makeItem(k)])),
  ...Object.fromEntries((['crate', 'keg', 'ball', 'log', 'powderkeg'] as const).map((k) => [k, () => mesh(makeProp(k))])),
};
const root = new THREE.Group();
scene.add(root);
export interface Shot { row: { name: string; turn?: number; x?: number; y?: number; z?: number; tip?: number; size?: number; stuck?: number }[]; from: [number, number, number]; to: [number, number, number]; fov?: number; belly?: number; talk?: number; bloodMoon?: boolean; time?: number; lamp?: [number, number, number, number] }
let shown: Shot | undefined;
let clock = 0;
function shoot(s: Shot): void {
  shown = s;
  root.clear();
  for (const o of s.row) {
    const m = all[o.name]();
    m.position.set(o.x ?? 0, o.y ?? 0, o.z ?? 0);
    m.rotation.set(o.tip ?? 0, o.turn ?? 0, 0, 'YXZ');
    m.scale.setScalar(o.size ?? 1);
    if (o.stuck) showStuck(m, o.stuck, 0);
    root.add(m);
  }
  const at = s.time ?? 5;
  for (let i = 0; i < 240; i++) totem.update({ belly: s.belly ?? 80, talk: s.talk ?? 0, bloodMoon: s.bloodMoon ?? false }, 1 / 60, at - 4 + i / 60);
  WIND.value = clock = at;
  lamp.position.set(...((s.lamp?.slice(0, 3) ?? [1.6, 2, 2.6]) as [number, number, number]));
  lamp.intensity = s.lamp?.[3] ?? 13;
  cam.fov = s.fov ?? 30;
  cam.position.set(...s.from);
  cam.updateProjectionMatrix();
  cam.lookAt(...s.to);
  r.render(scene, cam);
}
/** The same shot a little later, for films. */
function later(seconds: number): void {
  const s = shown!;
  for (let left = seconds; left > 1e-4; left -= 1 / 60) totem.update({ belly: s.belly ?? 80, talk: s.talk ?? 0, bloodMoon: s.bloodMoon ?? false }, 1 / 60, (clock += 1 / 60));
  WIND.value = clock;
  r.render(scene, cam);
}
const count = (o: THREE.Object3D) => { let n = 0; o.traverse((m) => { if (m instanceof THREE.Mesh) n += (m.geometry.index?.count ?? 0) / 3; }); return n; };
Object.assign(window, { shoot, later, tris: () => Object.fromEntries(Object.entries(all).map(([k, f]) => [k, count(f())])) });
document.body.dataset.ready = '1';
