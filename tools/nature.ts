/** Plants and rocks on their own, for nature.html: ?of=palm,tree&from=<angle>&up=<height>&away=<metres>&light=moon|lamp|day&far */
import * as THREE from 'three';
import '../src/render/mist';
import '../src/render/shade';
import { surface } from '../src/render/kit';
import * as plants from '../src/render/plants';
import { rimmed, WIND } from '../src/render/surface';
import { tilesReady } from '../src/render/tiles';
import { GROUND } from '../src/render/patterns';

const ask = new URLSearchParams(location.search);
if (ask.has('walk')) await (await import('./walk')).walk(ask);
else await nursery();

async function nursery(): Promise<void> {
  const of = (ask.get('of') ?? 'palm,tree,jungle').split(',');
  const num = (k: string, other: number) => Number(ask.get(k) ?? other);
  const gap = num('gap', 5);
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(innerWidth, innerHeight);
  renderer.toneMapping = THREE.CustomToneMapping;
  renderer.toneMappingExposure = 1.6;
  renderer.shadowMap.enabled = true;
  document.body.append(renderer.domElement);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#2f3f5c');
  scene.fog = new THREE.FogExp2(new THREE.Color('#2f3f5c'), 0.012);
  const light = ask.get('light') ?? 'both';
  const moon = new THREE.DirectionalLight('#8fb0ea', light === 'day' ? 3 : light === 'lamp' ? 0.3 : 1.5);
  moon.position.set(-20, 30, 18);
  moon.castShadow = true;
  moon.shadow.mapSize.setScalar(2048);
  moon.shadow.normalBias = 0.05;
  Object.assign(moon.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, far: 90 });
  scene.add(moon, new THREE.HemisphereLight('#5b6d92', '#262430', light === 'day' ? 3 : 1.15));
  const lamp = new THREE.PointLight('#ffad5c', light === 'moon' || light === 'day' ? 0 : 17, 17, 1.5);
  lamp.position.set(num('lx', 0.6), num('ly', 1.4), num('lz', 2.4));
  scene.add(lamp);
  const floor = new THREE.PlaneGeometry(60, 60, 60, 60).rotateX(-Math.PI / 2);
  const n = floor.attributes.position.count;
  const c = new THREE.Color('#46512c');
  floor.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [c.r, c.g, c.b, GROUND]).flat(), 4));
  floor.setAttribute('soil', new THREE.Float32BufferAttribute(Array.from({ length: n }, (_, i) => [floor.attributes.position.getX(i) > num('path', 99) ? 1 : 0, 0, 0, 9]).flat(), 4));
  const ground = new THREE.Mesh(floor, rimmed(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }), 0.03, { land: true }));
  ground.receiveShadow = true;
  scene.add(ground);
  const make = plants as unknown as Record<string, (x?: unknown) => THREE.BufferGeometry>;
  const sizes: Record<string, string> = {};
  of.forEach((name, i) => {
    const from = performance.now();
    const big = name === 'tree' ? 0.75 : name === 'jungle' || name === 'giant' ? 1.1 : true;
    const g = ask.has('far') && name !== 'tuft' ? make[name](big) : make[name]();
    sizes[name] = `${g.index!.count / 3} tris ${Math.round(performance.now() - from)} ms`;
    for (const k of name === 'tuft' ? [...Array(120).keys()] : [0]) {
      const mesh = new THREE.Mesh(g, surface);
      mesh.position.set((i - (of.length - 1) / 2) * gap + (k ? Math.sin(k * 2.4) * Math.sqrt(k) * 0.42 : 0), 0, k ? Math.cos(k * 2.4) * Math.sqrt(k) * 0.42 : 0);
      mesh.rotation.y = k * 1.3 + num('turn', 0);
      mesh.castShadow = name !== 'tuft';
      mesh.receiveShadow = true;
      scene.add(mesh);
    }
  });
  const camera = new THREE.PerspectiveCamera(num('fov', 45), innerWidth / innerHeight, 0.05, 200);
  const a = num('from', 0.3);
  camera.position.set(Math.sin(a) * num('away', 12), num('up', 2.5), Math.cos(a) * num('away', 12));
  camera.lookAt(0, num('at', 3), 0);
  WIND.value = num('time', 0);
  await tilesReady;
  renderer.render(scene, camera);
  renderer.render(scene, camera);
  Object.assign(window, { done: sizes });
}
