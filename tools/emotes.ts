/** Films every emote on its own, in the light of the game. Driven by tools/emotes.mjs. */
import * as THREE from 'three';
import { makeLantern } from '../src/render/models';
import { Person, bodiesReady, makeBody } from '../src/render/person';
import type { Player } from '../src/sim/game';
import { night } from './studio';

const canvas = document.querySelector('canvas')!;
const r = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
const scene = new THREE.Scene();
const shoot = await night(r, scene, new URLSearchParams(location.search).get('light') ?? 'dark');
const cam = new THREE.PerspectiveCamera(24, 1, 0.1, 100);
const people = new Map<string, Person>();

export interface Take { who: string; emote: number; lantern?: boolean; secs: number; yaw?: number; aim?: number; tilt?: number; wide?: number; tall?: number; fps?: number; /** Close by: the height looked at, how wide, and how far to the side. */ near?: [number, number, number]; at?: number }
let now: { p: Player; person: Person; take: Take; time: number } | undefined;
let warm = false;
const lamp = makeLantern();
scene.add(lamp);

function tick(dt: number): void {
  const { p, person, take } = now!;
  // Half a second of standing before and after.
  p.emote = now!.time >= 0.4 && now!.time < take.secs - 0.6 ? take.emote : 0;
  person.update(p, dt, now!.time + 3);
  lamp.visible = person.lampOut;
  lamp.position.copy(person.handAt);
  lamp.quaternion.copy(person.lampTurn);
  now!.time += dt;
}

Object.assign(window, {
  async begin(take: Take): Promise<number> {
    const { who, wide = 300, tall = 300 } = take;
    r.setSize(wide, tall, false);
    const killer = Number.isNaN(Number(who));
    let person = people.get(who);
    if (!person) {
      people.set(who, (person = new Person(makeBody(who), killer)));
      scene.add(person.root);
    }
    while (!bodiesReady()) await new Promise((done) => setTimeout(done, 30));
    people.forEach((q) => (q.root.visible = false));
    const yaw = take.yaw ?? 0.35;
    const p = {
      id: 1, role: killer ? 'killer' : 'survivor', look: Number(who) || 0, status: 'up', x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw, aim: yaw + (take.aim ?? 0), speed: 0, grounded: true, pose: 0, poseTime: 0, limp: 0,
      q: [0, 0, 0, 1], heldBy: -1, hiding: -1, carry: -1, grip: -1, stun: 0, windup: 0, swings: 0, stamina: 100, hold: 0, ledge: 0, food: 0, lantern: !!take.lantern, snared: 0, hp: 3, emote: 0, tilt: take.tilt ?? 0,
    } as unknown as Player;
    const size = killer ? 1.55 : 1;
    cam.aspect = wide / tall;
    cam.position.set(0, 1.5 * size, 5.6 * size);
    cam.lookAt(0, 0.86 * size, 0);
    cam.fov = take.near?.[1] ?? 24;
    if (take.near) { cam.position.y = (take.near[0] + 0.25) * size; cam.lookAt((take.near[2] ?? 0) * size, take.near[0] * size, 0); }
    cam.updateProjectionMatrix();
    now = { p, person, take, time: -1 };
    while (now.time < 0) tick(1 / 60);
    // The speaking hands are fetched the first time.
    if (!warm) { now.time = 0.4; tick(1 / 60); await new Promise((done) => setTimeout(done, 800)); warm = true; now.time = -1; while (now.time < 0) tick(1 / 60); }
    now.time = 0;
    return Math.round(take.secs * (take.fps ?? 20));
  },
  /** One picture, this long after the start of the emote. */
  still(at: number): string {
    while (now!.time < at + 0.4) tick(1 / 60);
    shoot(cam);
    return canvas.toDataURL('image/png');
  },
  /** One picture of the whole body, and where in it the parts are that a cut must have, as [left, top, right, bottom] in pixels. */
  plate(at: number): { picture: string; parts: Record<string, number[]> } {
    while (now!.time < at + 0.4) tick(1 / 60);
    shoot(cam);
    const { person } = now!;
    const parts: Record<string, number[]> = {};
    const V = new THREE.Vector3();
    const add = (name: string) => {
      const x = (V.x * 0.5 + 0.5) * canvas.width, y = (0.5 - V.y * 0.5) * canvas.height;
      const b = (parts[name] ??= [1e9, 1e9, -1e9, -1e9]);
      parts[name] = [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)];
    };
    person.root.updateMatrixWorld(true);
    const skins: THREE.SkinnedMesh[] = [];
    person.root.traverseVisible((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) skins.push(o as THREE.SkinnedMesh); });
    const body = skins.reduce((a, b) => (b.skeleton.bones.length > a.skeleton.bones.length ? b : a));
    for (const m of skins) {
      const g = m.geometry;
      const drawn = new Set(g.index!.array as Uint16Array);
      for (const i of drawn) {
        m.getVertexPosition(i, V).applyMatrix4(m.matrixWorld).project(cam);
        add('all');
        if (m !== body) { add('hands'); continue; }
        const bone = g.getAttribute('skinIndex').getX(i);
        if (g.getAttribute('skinWeight').getX(i) < 0.6) continue;
        if (bone === 2) add('head');
        if (bone === 5 || bone === 6) add(`arm${bone - 5}`);
      }
    }
    const held = (person as unknown as { weapon?: THREE.Mesh }).weapon;
    if (held?.visible) for (let i = 0, p = held.geometry.getAttribute('position'); i < p.count; i++) {
      V.fromBufferAttribute(p, i).applyMatrix4(held.matrixWorld).project(cam);
      add('all');
      add('held');
    }
    return { picture: canvas.toDataURL('image/jpeg', 0.97), parts };
  },
  next(): string {
    const fps = now!.take.fps ?? 20;
    for (let i = 0; i < 3; i++) tick(1 / fps / 3);
    shoot(cam);
    return canvas.toDataURL('image/jpeg', 0.94);
  },
});
document.body.dataset.ready = '1';
