/** Lines up the animals for a look. Open /zoo.html in the dev server, with ?turn=0.6, ?only=crab or ?rest. */
import * as THREE from 'three';
import '../src/render/mist';
import '../src/render/shade';
import { BEASTS, makeBeast, type Beast } from '../src/render/beasts';
import { hide } from '../src/render/hide';

const q = new URLSearchParams(location.search);
const canvas = document.querySelector('canvas')!;
if (q.has('island')) await (await import('./habitat')).fauna(canvas, q);
else sheet();

function sheet(): void {
const r = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
r.toneMapping = THREE.CustomToneMapping;
r.toneMappingExposure = 1.6;
const scene = new THREE.Scene();
scene.background = new THREE.Color('#16222e');
scene.add(new THREE.HemisphereLight('#6f94c8', '#2a2a26', 1.3));
const moon = new THREE.DirectionalLight('#8fb0ea', 1.4);
moon.position.set(-3, 4, -4);
const lamp = new THREE.PointLight('#ffad5c', 34, 20, 1.5);
lamp.position.set(1.5, 2.6, 4);
scene.add(moon, lamp);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 40).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#4a4034', roughness: 1 }));
scene.add(ground);
/** A nice pose for each: joints 1 to 7 and the eyelids. */
const POSE: Record<Beast, number[]> = {
  crab: [0.25, 0.1, 0.35, 0.5, 1.0, 0.35, 0, 0], owl: [0.5, 0.1, 0, 0, 0, 0, 0, 0], parrot: [-0.4, 0.05, 0, 0, 0, 0, 0, 0], gull: [0, 0, -1.15, 1.62, 0, 0, 0, 0],
  frog: [0, 0, 0, 0, 0, 0, 0, 0], rat: [0.3, 0, 0.3, 0.4, 0.3, 0, 0, 0], bat: [0.35, -0.2, 0, 0, 0, 0, 0, 0], monkey: [0.3, 0.1, 2.9, 0.2, 0, 0, 0, 0], dragonfly: [0.3, 0.1, 0.1, 0, 0, 0, 0, 0], fish: [0.3, 0.3, 0, 0, 0, 0, 0, 0], liana: [0, 0, 0, 0, 0, 0, 0, 0], pad: [0, 0, 0, 0, 0, 0, 0, 0],
};
const only = q.get('only') as Beast | null;
const list = only ? [only] : BEASTS.filter((b) => b !== 'liana' && b !== 'pad');
const note: string[] = [];
list.forEach((kind, i) => {
  const t0 = performance.now();
  const g = makeBeast(kind, q.has('rough'), false);
  note.push(`${kind} ${Math.round(performance.now() - t0)}ms ${g.index!.count / 3}`);
  const pose = q.has('rest') ? new Array(8).fill(0) : POSE[kind];
  g.setAttribute('turnA', new THREE.InstancedBufferAttribute(new Float32Array(pose.slice(0, 4)), 4));
  g.setAttribute('turnB', new THREE.InstancedBufferAttribute(new Float32Array(pose.slice(4)), 4));
  const m = new THREE.InstancedMesh(g, hide, 1);
  const o = new THREE.Object3D();
  const row = i < 5 ? 0 : 1;
  o.position.set(only ? 0 : ((i % 5) - 2) * 1.25, { bat: 0.45, dragonfly: 0.4, fish: 0.3 }[kind as string] ?? 0, only ? 0 : row * -1.6 + 0.9);
  if (!only && row) o.position.y += 0.55;
  o.rotation.y = Number(q.get('turn') ?? 0.35);
  if (kind === 'bat') o.rotation.x = -0.5;
  o.updateMatrix();
  m.setMatrixAt(0, o.matrix);
  m.frustumCulled = false;
  scene.add(m);
});
if (!only) {
  const shelf = new THREE.Mesh(new THREE.BoxGeometry(8, 0.55, 1.2), ground.material);
  shelf.position.set(0, 0.275, -0.8);
  scene.add(shelf);
}
const cam = new THREE.PerspectiveCamera(24, canvas.width / canvas.height, 0.1, 100);
if (only) { cam.position.set(0, 0.8, 2.9); cam.lookAt(0, 0.3, 0); } else { cam.position.set(0, 1.9, 9.6); cam.lookAt(0, 0.62, 0); }
r.render(scene, cam);
document.title = note.join(', ');
document.body.dataset.ready = '1';
}
