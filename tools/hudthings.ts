/** Little portraits of the game's own things for the HUD: public/art/thing-*.webp. Run hudthings.mjs after a model changes. */
import * as THREE from 'three';
import { makeBoat, makeItem, thingsReady } from '../src/render/models';

const BIG = 512;
const SMALL = 160;
const canvas = document.createElement('canvas');
document.body.append(canvas);
const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
r.setSize(BIG, BIG);
r.toneMapping = THREE.ACESFilmicToneMapping;
r.toneMappingExposure = 1.5;

const clay = (color: string, rough = 0.45, metal = 0) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
/** A fat heart, the one thing the island itself does not have. */
function heart(color: string): THREE.Mesh {
  const s = new THREE.Shape();
  s.moveTo(0, -1);
  s.bezierCurveTo(-0.5, -0.55, -1.12, -0.1, -1.1, 0.45);
  s.bezierCurveTo(-1.08, 1.05, -0.3, 1.2, 0, 0.62);
  s.bezierCurveTo(0.3, 1.2, 1.08, 1.05, 1.1, 0.45);
  s.bezierCurveTo(1.12, -0.1, 0.5, -0.55, 0, -1);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.12, bevelEnabled: true, bevelThickness: 0.36, bevelSize: 0.3, bevelSegments: 14, curveSegments: 28 });
  g.center();
  return new THREE.Mesh(g, clay(color, 0.32));
}
function hook(): THREE.Group {
  const points = [[0, 1.2], [0, 0.45], [0.55, 0.1], [0.7, -0.5], [0.25, -1], [-0.4, -0.95], [-0.75, -0.45]].map(([x, y]) => new THREE.Vector3(x, y, 0));
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 60, 0.17, 14), clay('#a9b6bb', 0.35, 0.3)));
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.5, 14), clay('#a9b6bb', 0.35, 0.3));
  tip.position.set(-0.82, -0.22, 0);
  tip.rotation.z = 0.25;
  const grip = new THREE.Mesh(new THREE.CapsuleGeometry(0.27, 0.45, 8, 18), clay('#8d5432', 0.7));
  grip.position.y = 1.35;
  g.add(tip, grip);
  return g;
}

/** name: [what, turned how, seen from how high] */
const THINGS: Record<string, [() => THREE.Object3D, number, number]> = {
  fuel: [() => makeItem('fuel can'), 0.5, 0.25],
  battery: [() => makeItem('battery'), 0.55, 0.45],
  propeller: [() => makeItem('propeller'), 0.35, 0.3],
  coconut: [() => makeItem('coconut'), 0.4, 0.3],
  fish: [() => makeItem('fish'), 0.3, 0.45],
  bandage: [() => makeItem('bandage'), 0.5, 0.6],
  totem: [() => makeItem('totem'), 0.3, 0.12],
  snare: [() => makeItem('snare'), 0.5, 0.75],
  boat: [() => makeBoat(), 1.05, 0.32],
  heart: [() => heart('#d8372f'), -0.22, 0.12],
  lost: [() => heart('#33424d'), -0.22, 0.12],
  hook: [hook, 0.35, 0.1],
};

const make = (name: string): string => {
  const [build, turn, high] = THINGS[name];
  const thing = build();
  // From near by: the simpler shapes for far off have corners.
  thing.traverse((o) => (o.onBeforeRender = () => undefined));
  thing.rotation.y += turn;
  const scene = new THREE.Scene();
  const lamp = (color: string, power: number, x: number, y: number, z: number) => {
    const l = new THREE.DirectionalLight(color, power);
    l.position.set(x, y, z);
    scene.add(l);
  };
  lamp('#ffd9ae', 2.6, -2.4, 3.4, 4);
  lamp('#8fb8ff', 3.2, 3.4, 2, -3);
  scene.add(new THREE.HemisphereLight('#bcd0ea', '#5b4433', 1.5), thing);
  scene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(thing, true);
  const middle = box.getCenter(new THREE.Vector3());
  // Fit the real outline, corner by corner, so every picture fills its square.
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
  cam.position.copy(middle).add(new THREE.Vector3(0, Math.sin(high), Math.cos(high)).multiplyScalar(30));
  cam.lookAt(middle);
  cam.updateMatrixWorld(true);
  const seen = new THREE.Box2();
  thing.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || !o.visible) return;
    const at = (o.geometry as THREE.BufferGeometry).attributes.position;
    const v = new THREE.Vector3();
    for (let i = 0; i < at.count; i++) {
      v.fromBufferAttribute(at as THREE.BufferAttribute, i).applyMatrix4(o.matrixWorld).applyMatrix4(cam.matrixWorldInverse);
      seen.expandByPoint(new THREE.Vector2(v.x, v.y));
    }
  });
  const [size, mid] = [seen.getSize(new THREE.Vector2()), seen.getCenter(new THREE.Vector2())];
  const half = Math.max(size.x, size.y) * 0.53;
  Object.assign(cam, { left: mid.x - half, right: mid.x + half, top: mid.y + half, bottom: mid.y - half });
  cam.updateProjectionMatrix();
  r.render(scene, cam);
  const small = Object.assign(document.createElement('canvas'), { width: SMALL, height: SMALL });
  const c = small.getContext('2d')!;
  c.imageSmoothingQuality = 'high';
  c.drawImage(canvas, 0, 0, SMALL, SMALL);
  return small.toDataURL('image/webp', 0.88);
};
await thingsReady;
Object.assign(window, { make, names: Object.keys(THINGS) });
document.body.dataset.ready = '1';
