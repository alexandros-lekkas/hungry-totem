/** Plays set moves in place, so animation can be judged and recorded. Open /sheet.html?moves=runners, or run tools/strips.mjs for strips of frames with measurements. */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Person, bodiesReady, lookKey, makeBody } from '../src/render/person';
import type { Player } from '../src/sim/game';
import { strips } from './reel';

type Step = [seconds: number, set: (p: Player, t: number) => void];
const go = (p: Player, v: number) => { p.vx = Math.sin(p.yaw) * v; p.vz = Math.cos(p.yaw) * v; p.speed = v; };
const stand = (p: Player) => { go(p, 0); Object.assign(p, { grounded: true, y: 0, vy: 0, pose: 0, limp: 0, carry: -1, windup: 0, q: [0, 0, 0, 1] }); };
const leap = (p: Player, t: number, v: number) => { p.grounded = false; p.vy = 7.75 - 25 * t; p.y = Math.max(0, 7.75 * t - 12.5 * t * t); go(p, v); };

const RUN: Step[] = [
  [0.7, stand], [0.8, (p) => { stand(p); go(p, 4); }], [1.5, (p) => { stand(p); go(p, 7); }], [0.62, (p, t) => leap(p, t, 7)],
  [0.6, (p) => { stand(p); go(p, 7); }],
  [0.3, (p, t) => leap(p, t, 7)], [0.35, (p, t) => { leap(p, 0.3 + t, 8); p.pose = 1; p.y = Math.max(0, 1.2 - t * 3.4); }],
  [0.45, (p, t) => { stand(p); p.pose = 2; go(p, 8 - t * 13); }], [0.32, (p) => { stand(p); p.pose = 3; }], [0.6, stand],
];
const HIT: Step[] = [
  [0.7, stand], [1.7, (p) => { stand(p); go(p, 4.3); }], [0.32, (p) => { stand(p); p.windup = 0.2; go(p, 2); }],
  [0.02, (p) => { stand(p); if (p.food === 0) { p.swings++; p.food = 1; } }], [0.7, stand],
  [1.3, (p) => { stand(p); p.food = 0; go(p, 6.6); }], [0.7, stand],
];
const HANDS: Step[] = [
  [0.4, stand], ...[0, 1, 2].flatMap((): Step[] => [[0.02, (p) => { stand(p); if (p.food === 0) { p.swings++; p.food = 1; } }], [0.3, (p) => { p.food = 0; }]]),
  [0.4, stand], [1.4, (p) => { stand(p); p.carry = 1; go(p, 5); }], [0.4, stand],
  [0.85, (p, t) => {
    // Knocked flying, the way physics would do it.
    p.limp = 1; p.grounded = false; p.vy = 6 - 22 * t; p.vx = p.vz = 0;
    p.y = Math.max(0.02, 6 * t - 11 * t * t);
    p.q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.min(1.5, t * 5), p.yaw, Math.min(0.5, t * 2), 'YXZ')).toArray() as Player['q'];
  }],
  [0.6, (p) => { p.vy = 0; p.y = 0.02; }], [0.9, stand],
];
const CASTS: Record<string, { who: string[]; gap: number; steps: Step[]; cam: [number, number, number]; look: number }> = {
  runners: { who: ['0', '2', '5', '7'], gap: 1.22, steps: RUN, cam: [0, 2, 11.2], look: 1.42 },
  killers: { who: ['fisherman', 'clown', 'hermit'], gap: 2.6, steps: HIT, cam: [0, 2.4, 13], look: 1.55 },
  hands: { who: ['3', '4', '6', '1'], gap: 1.32, steps: HANDS, cam: [0, 2, 9.5], look: 1.08 },
};

export async function moves(name: string): Promise<void> {
  if (name === 'strips') return strips();
  const cast = CASTS[name];
  const canvas = document.querySelector('canvas')!;
  canvas.width = 800;
  canvas.height = 420;
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  r.toneMapping = THREE.ACESFilmicToneMapping;
  r.shadowMap.enabled = true;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#1d2a3d');
  scene.environment = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment()).texture;
  scene.environmentIntensity = 0.5;
  const sun = new THREE.DirectionalLight('#ffe2bd', 2.0);
  sun.position.set(4, 8, 6);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 6, bottom: -4 });
  sun.shadow.mapSize.set(2048, 2048);
  scene.add(sun);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#39503f', roughness: 1 }));
  floor.receiveShadow = true;
  const stripes = new THREE.Group();
  for (let i = -20; i < 20; i++) {
    const s = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.01, 60), new THREE.MeshStandardMaterial({ color: '#456049', roughness: 1 }));
    s.position.x = i * 1.5;
    s.receiveShadow = true;
    stripes.add(s);
  }
  const facing = 0.95;
  const slide = new THREE.Group();
  slide.rotation.y = facing - Math.PI / 2;
  slide.add(stripes);
  scene.add(floor, slide);
  const cam = new THREE.PerspectiveCamera(name === 'killers' ? 19 : 17, 800 / 420, 0.1, 100);
  cam.position.set(...cast.cam);
  cam.lookAt(0, cast.look, 0);
  const people = cast.who.map((k, i) => {
    const killer = Number.isNaN(Number(k));
    const p = {
      id: i, role: killer ? 'killer' : 'survivor', look: Number(k), status: 'up', x: (i - (cast.who.length - 1) / 2) * cast.gap, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: facing, aim: facing, speed: 0,
      grounded: true, pose: 0, poseTime: 0, limp: 0, q: [0, 0, 0, 1], heldBy: -1, hiding: -1, carry: -1, grip: -1, stun: 0, windup: 0, swings: 0, food: 0,
    } as unknown as Player;
    const person = new Person(makeBody(lookKey(p, k as 'clown'), 0.022), killer);
    scene.add(person.root);
    return { p, person };
  });
  while (!bodiesReady()) await new Promise((done) => setTimeout(done, 30));
  const total = cast.steps.reduce((a, s) => a + s[0], 0);
  let time = 0;
  let shift = 0;
  const tick = (dt: number) => {
    people.forEach(({ p, person }, i) => {
      let t = (((time - i * 0.09) % total) + total) % total;
      for (const [length, set] of cast.steps) {
        if (t < length) { set(p, t); break; }
        t -= length;
      }
      person.update(p, dt, time);
    });
    shift = (shift + people[0].p.speed * dt) % 1.5;
    stripes.position.x = -shift;
    time += dt;
  };
  for (let i = 0; i < 60; i++) tick(1 / 60);
  time = 0;
  Object.assign(window, { frames: Math.round(total * 25), next: () => { for (let i = 0; i < 4; i++) tick(0.01); r.render(scene, cam); return canvas.toDataURL('image/jpeg', 0.93); } });
  document.body.dataset.ready = '1';
}
