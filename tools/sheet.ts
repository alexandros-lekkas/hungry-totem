/**
 * Shows characters on their own, on the light grey of the reference pictures. Open /sheet.html in the dev server.
 *   ?only=clown      front, side and back
 *   (nothing)        everybody in a row; &night=lantern, fire, moon or dark for the light of the game
 *   ?only=3&near     one of them from the front, as large as in the reference pictures
 *   ?pose=run        any of the poses below, or `rest`: as sculpted, to measure against the pictures
 */
import * as THREE from 'three';
import { bodiesReady, lookKey, makeBody } from '../src/render/bodies';
import { Person } from '../src/render/person';
import type { Player } from '../src/sim/game';

import { quality } from '../src/render/quality';
import { moves } from './moves';
import { night, skinSpots, studio } from './studio';

const q = new URLSearchParams(location.search);
if (q.has('moves')) await moves(q.get('moves')!);
else await sheet();

async function sheet(): Promise<void> {
  const pose = q.get('pose') ?? 'stand';
  const only = q.get('only');
  // The full shapes, however far the camera stands.
  if (only) quality.now.reach = 99;
  const r = new THREE.WebGLRenderer({ canvas: document.querySelector('canvas')!, antialias: true, preserveDrawingBuffer: true });
  r.setSize(1800, 1150, false);
  const scene = new THREE.Scene();
  const shoot = q.has('night') ? await night(r, scene, q.get('night')!) : studio(r, scene);
  const cam = new THREE.PerspectiveCamera(24, 1800 / 1150, 0.1, 100);
  const isKiller = (k: string) => Number.isNaN(Number(k));
  const near = q.has('near');
  const names = near ? [only!] : only ? [only, only, only] : ['0', '1', '2', '3', '4', '5', '6', '7', 'fisherman', 'clown', 'hermit'];
  const people = names.map((k, i) => {
    const killer = isKiller(k);
    const turn = only ? [0, 1.35, Math.PI][i] : Number(q.get('turn') ?? 0);
    const p = {
      id: i, role: killer ? 'killer' : 'survivor', look: Number(k), status: 'up', x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: turn, aim: turn, speed: 0,
      grounded: true, pose: 0, poseTime: 0, limp: 0, q: [0, 0, 0, 1], heldBy: -1, hiding: -1, carry: -1, grip: -1, stun: 0, windup: 0, swings: 0, stamina: 100, hold: 0, ledge: 0, food: 0, lantern: false,
    } as unknown as Player;
    if (near) p.yaw = p.aim = 0;
    else if (only) p.x = (i - 1) * (killer ? 2.7 : 1.3);
    else if (killer) Object.assign(p, { x: (i - 9) * 2.7, z: -1.6 });
    else Object.assign(p, { x: (i - 3.5) * 0.98, z: 2.6 });
    const person = new Person(makeBody(lookKey(p, k as 'clown')), killer);
    scene.add(person.root);
    return { person, p };
  });
  while (!bodiesReady()) await new Promise((done) => setTimeout(done, 30));
  document.title = `${Math.round(people.reduce((n, { person }) => n + person.triangles, 0) / (only ? 3 : 1) / 1000)}k triangles`;
  if (only) {
    cam.position.set(0, isKiller(only) ? 1.9 : 1.1, isKiller(only) ? 13 : 6.4);
    cam.lookAt(0, isKiller(only) ? 1.38 : 0.9, 0);
  } else {
    cam.position.set(0, 2.1, 14);
    cam.lookAt(0, 1.3, 0);
  }
  if (!only) cam.zoom = 1.3;
  if (near) cam.zoom = isKiller(only!) ? 1.5 : 1.4;
  // `far=8`: from 8 m, through the lens of the game.
  if (q.has('far')) { cam.fov = 70; cam.zoom = 1; cam.position.z = Number(q.get('far')); }
  cam.updateProjectionMatrix();
  Object.assign(window, { people, again: () => r.render(scene, cam) });
  if (pose === 'rest') {
    for (const { person, p } of people) { person.root.visible = true; (person as unknown as { bones: THREE.Bone[]; rest: THREE.Vector3[] }).bones.forEach((b, i) => { b.position.copy((person as unknown as { rest: THREE.Vector3[] }).rest[i]); b.quaternion.identity(); }); person.root.position.set(p.x, p.y, p.z); person.root.rotation.y = p.yaw; }
  } else for (let f = 0; f < 75; f++) {
    for (const { person, p } of people) {
      if (pose === 'run') { p.vx = Math.sin(p.yaw) * 6.5; p.vz = Math.cos(p.yaw) * 6.5; p.speed = 6.5; }
      if (pose === 'dive') p.pose = 1;
      if (pose === 'carry') p.carry = 1;
      if (pose === 'windup') p.windup = 0.2;
      if (pose === 'punch' && f === 68) p.swings++;
      if (pose === 'limp') { p.limp = 1; p.q = [-0.62, 0.1, 0.2, 0.75]; }
      if (pose === 'jump') { p.grounded = false; p.vy = 2; }
      person.update(p, 1 / 60, f / 60);
    }
  }
  await r.compileAsync(scene, cam);
  shoot(cam);
  if (near) document.title += ` ${only} ${JSON.stringify(skinSpots(r.domElement, cam, people[0].person.root))}`;
  document.body.dataset.ready = '1';
}
