/**
 * Every emote on every body, frame by frame, as others and as you yourself see it. One picture for each emote and view:
 * a row for each body, time from left to right. Driven by tools/emotes-all.mjs.
 * `friend`: from the eye of somebody 6 m away. `own`: from behind, over the right shoulder, where the camera hangs in a match.
 */
import * as THREE from 'three';
import { makeLantern } from '../src/render/models';
import { Person, bodiesReady, makeBody } from '../src/render/person';
import type { Player, World } from '../src/sim/game';
import { night } from './studio';

const canvas = document.querySelector('canvas')!;
const r = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
const scene = new THREE.Scene();
const shoot = await night(r, scene, new URLSearchParams(location.search).get('light') ?? 'dark');
const lamp = makeLantern();
scene.add(lamp);
const cam = new THREE.PerspectiveCamera(20, 1, 0.1, 100);
const people = new Map<string, Person>();
const page = document.createElement('canvas');
const pen = page.getContext('2d')!;

export interface Sheet { who: string[]; emote: number; times: number[]; secs: number; view: 'friend' | 'own' | 'side'; lantern?: boolean; wide: number; tall: number; aim?: number; tilt?: number; turn?: number }

const body = (key: string): Person => {
  let one = people.get(key);
  if (!one) {
    people.set(key, (one = new Person(makeBody(key), key.length > 1)));
    scene.add(one.root);
  }
  return one;
};
const stander = (key: string, yaw: number, lantern: boolean) => ({
  id: 1, role: key.length > 1 ? 'killer' : 'survivor', look: Number(key) || 0, status: 'up', x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw, aim: yaw, speed: 0, grounded: true, pose: 0, poseTime: 0, limp: 0,
  q: [0, 0, 0, 1], heldBy: -1, hiding: -1, carry: -1, grip: -1, stun: 0, windup: 0, swings: 0, stamina: 100, hold: 0, ledge: 0, food: 0, lantern, snared: 0, hp: 3, emote: 0, tilt: 0,
}) as unknown as Player;

/** Where the camera is for one view: its place, what it looks at, and how much of the world is in the cell. */
function look(view: Sheet['view'], big: boolean, wide: number, tall: number): void {
  const high = big ? 3.1 : 2.35;
  const mid = big ? 1.25 : 0.95;
  if (view === 'friend') cam.position.set(0, 1.55, 6);
  else if (view === 'side') cam.position.set(6, 1.55, 0);
  // Yaw 0 looks along +z. The right shoulder is at -x.
  else cam.position.set(big ? -1.45 : -0.62, big ? 3.2 : 1.95, big ? -4.3 : -3.15);
  cam.lookAt(0, mid, 0);
  cam.aspect = wide / tall;
  cam.fov = (2 * Math.atan(high / 2 / cam.position.distanceTo(new THREE.Vector3(0, mid, 0))) * 180) / Math.PI;
  cam.updateProjectionMatrix();
}

Object.assign(window, {
  async sheet(s: Sheet): Promise<string> {
    const { who, times, wide, tall } = s;
    who.forEach(body);
    while (!bodiesReady()) await new Promise((done) => setTimeout(done, 30));
    r.setSize(wide, tall, false);
    page.width = wide * times.length;
    page.height = tall * who.length;
    for (const [row, key] of who.entries()) {
      people.forEach((q) => (q.root.visible = false));
      const person = body(key);
      const p = stander(key, s.turn ?? 0, !!s.lantern && key.length < 2);
      p.aim = p.yaw + (s.aim ?? 0);
      p.tilt = s.tilt ?? 0;
      look(s.view, key.length > 1, wide, tall);
      const world = { players: [p] } as unknown as World;
      let t = -1.2;
      const tick = (dt: number) => {
        t += dt;
        p.emote = t >= 0 && t < s.secs ? s.emote : 0;
        person.update(p, dt, t + 3, { scared: 0, world });
        lamp.visible = person.lampOut;
        lamp.position.copy(person.handAt);
        lamp.quaternion.copy(person.lampTurn);
      };
      while (t < -0.4) tick(1 / 60);
      for (const [col, at] of times.entries()) {
        while (t < at - 1e-6) tick(1 / 60);
        shoot(cam);
        // The speaking hands are fetched the first time they are asked for.
        pen.drawImage(canvas, col * wide, row * tall);
        if (!row) { pen.font = '12px sans-serif'; pen.fillStyle = '#ffd'; pen.fillText(at.toFixed(2), col * wide + 4, 13); }
      }
    }
    return page.toDataURL('image/jpeg', 0.9);
  },
  /** One body once, so that its hands have been fetched. */
  async warm(): Promise<void> {
    const person = body('0');
    while (!bodiesReady()) await new Promise((done) => setTimeout(done, 30));
    const p = stander('0', 0, false);
    p.emote = 1;
    for (let i = 0; i < 40; i++) person.update(p, 1 / 60, i / 60);
    await new Promise((done) => setTimeout(done, 1500));
  },
});
document.body.dataset.ready = '1';
