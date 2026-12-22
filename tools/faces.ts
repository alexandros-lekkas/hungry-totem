/** Quick portraits of everyone for public/art/face-*.webp. The keyart climb replaces them with rendered ones. */
import * as THREE from 'three';
import { Person, bodiesReady, makeBody } from '../src/render/person';
import type { Player } from '../src/sim/game';

const canvas = document.createElement('canvas');
document.body.append(canvas);
const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
r.setSize(576, 576);
r.toneMapping = THREE.ACESFilmicToneMapping;
r.toneMappingExposure = 1.25;
r.shadowMap.enabled = true;
const lamp = (color: string, power: number, at: [number, number, number], shadow = false) => {
  const l = new THREE.DirectionalLight(color, power);
  l.position.set(...at);
  l.castShadow = shadow;
  l.shadow.mapSize.setScalar(2048);
  l.shadow.radius = 8;
  l.shadow.normalBias = 0.02;
  Object.assign(l.shadow.camera, { left: -3, right: 3, top: 4, bottom: -1 });
  return l;
};
const make = async (key: string): Promise<string> => {
  const killer = Number.isNaN(Number(key));
  const person = new Person(makeBody(key, 0.014), killer);
  while (!bodiesReady()) await new Promise((done) => setTimeout(done, 30));
  const p = { id: 1, role: killer ? 'killer' : 'survivor', look: Number(key), status: 'up', x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0.12, aim: -0.1, speed: 0, grounded: true, pose: 0, poseTime: 0, limp: 0, q: [0, 0, 0, 1], heldBy: -1, hiding: -1, carry: -1, grip: -1, stun: 0, windup: 0, swings: 0 } as unknown as Player;
  for (let f = 0; f < 40; f++) person.update(p, 1 / 60, 0.2);
  const scene = new THREE.Scene();
  scene.add(person.root, new THREE.HemisphereLight('#7fa0cc', '#3a2c22', 1.1), lamp('#ffc489', killer ? 2.6 : 2.4, [2.6, 2.4, 4], true), lamp('#7fb0ff', 4, [-3, 3.4, -3]), lamp('#7fb0ff', 1.2, [3.4, 3, -2.4]));
  const box = new THREE.Box3().setFromObject(person.root);
  const [y, d] = killer ? [box.max.y - (key === 'clown' ? 0.5 : 0.56), 11] : [box.max.y - 0.33, 6.4];
  const cam = new THREE.PerspectiveCamera(killer ? (key === 'clown' ? 6 : 6.6) : 6.3, 1, 0.1, 50);
  cam.position.set(0, y + 0.1, d);
  cam.lookAt(0, y, 0);
  r.render(scene, cam);
  const small = Object.assign(document.createElement('canvas'), { width: 288, height: 288 });
  const c = small.getContext('2d')!;
  c.imageSmoothingQuality = 'high';
  c.drawImage(canvas, 0, 0, 288, 288);
  return small.toDataURL('image/webp', 0.86);
};
Object.assign(window, { make });
document.body.dataset.ready = '1';
