/** Everybody alone, running with a lantern, on nothing: for the card of a duel (loading.ts). Driven by tools/runners.mjs. */
import * as THREE from 'three';
import '../src/render/shade';
import { makeLantern } from '../src/render/models';
import { Person, bodiesReady, makeBody } from '../src/render/person';
import type { Player } from '../src/sim/game';

const canvas = document.querySelector('canvas')!;
const [wide, tall] = [760, 1000];
const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
r.setSize(wide, tall, false);
r.setClearColor(0, 0);
r.toneMapping = THREE.CustomToneMapping;
r.toneMappingExposure = 1.75;
r.shadowMap.enabled = true;
const scene = new THREE.Scene();
// The light of the painted pier: a cold moon behind them on the left, torches behind on the right, their own lantern in front.
scene.add(new THREE.HemisphereLight('#6f8cc4', '#4a3322', 0.9));
/** Lights go along with whoever is drawn. */
const rig = new THREE.Group();
scene.add(rig);
const sun = (color: string, power: number, at: [number, number, number], shadow = false) => {
  const l = new THREE.DirectionalLight(color, power);
  l.position.set(...at);
  l.target.position.set(0, 0.9, 0);
  l.castShadow = shadow;
  Object.assign(l.shadow.camera, { left: -2, right: 2, top: 3, bottom: -1 });
  l.shadow.normalBias = 0.03;
  l.shadow.mapSize.set(2048, 2048);
  rig.add(l, l.target);
};
sun('#9dbdf5', 2.6, [-4, 4, -5]);
sun('#ffb478', 1.5, [3.4, 2.6, 4.6], true);
sun('#ff9a50', 1.1, [4, 1.5, -4]);
const glow = new THREE.PointLight('#ffab5c', 4.5, 6, 1.7);
scene.add(glow);
const cam = new THREE.PerspectiveCamera(26, wide / tall, 0.1, 50);
const lamp = makeLantern();
// Its flame is light added to what is behind, and here is nothing behind: so it covers as much as it is bright.
lamp.traverse((o) => {
  const m = (o as THREE.Mesh).material;
  if (!(m instanceof THREE.ShaderMaterial) || m.blending !== THREE.AdditiveBlending) return;
  m.fragmentShader = m.fragmentShader.replace(/\}\s*$/, 'gl_FragColor.a = min(1.0, max(gl_FragColor.r, max(gl_FragColor.g, gl_FragColor.b))); }');
  Object.assign(m, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor, needsUpdate: true });
});
scene.add(lamp);
/** Far outside every island, so nobody steps on a hill that is not there. */
const FAR = 4000;

Object.assign(window, {
  async shoot(who: number, yaw: number, at: number, speed: number): Promise<string> {
    const person = new Person(makeBody(String(who)), false);
    scene.add(person.root);
    while (!bodiesReady() || !person.ready) await new Promise((done) => setTimeout(done, 30));
    const p = {
      id: 1, role: 'survivor', look: who, status: 'up', x: FAR, y: 0, z: 0, vx: Math.sin(yaw) * speed, vy: 0, vz: Math.cos(yaw) * speed, yaw, aim: yaw, speed, grounded: true, pose: 0, poseTime: 0, limp: 0,
      q: [0, 0, 0, 1], heldBy: -1, hiding: -1, carry: -1, grip: -1, stun: 0, windup: 0, swings: 0, stamina: 100, hold: 0, ledge: 0, food: 0, lantern: true, snared: 0, hp: 3, emote: 0, tilt: 0, load: 1,
    } as unknown as Player;
    for (let t = 0; t < at; t += 1 / 60) {
      p.x += p.vx / 60;
      p.z += p.vz / 60;
      person.update(p, 1 / 60, t + 3, { scared: 0.4 });
    }
    lamp.visible = person.lampOut;
    lamp.position.copy(person.handAt);
    lamp.quaternion.copy(person.lampTurn);
    glow.position.copy(person.handAt).add(new THREE.Vector3(0, -0.2, 0.25));
    cam.position.set(p.x - 0.25, 0.98, p.z + 5.4);
    cam.lookAt(p.x, 0.92, p.z);
    rig.position.set(p.x, 0, p.z);
    r.render(scene, cam);
    const picture = canvas.toDataURL('image/png');
    scene.remove(person.root);
    person.dispose();
    return picture;
  },
});
document.body.dataset.ready = '1';
