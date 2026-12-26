/** What a killer sees of his own hands: the hook that leaves them, the reach into a bush, the daze, the borrowed lantern. */
import * as THREE from 'three';
import { expect, it } from 'vitest';
import './measure';
import type { Player } from '../src/sim/game';

const { FirstPerson } = await import('../src/render/firstperson');
const { Motion } = await import('../src/render/motion');
const { outfitFor } = await import('../src/render/mould');

const DT = 1 / 60;
function eyes(key: string, more: Partial<Player> = {}, killer = true) {
  const person = new THREE.Group();
  const weapon = killer ? new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.6).translate(0, 0, 0.3), new THREE.MeshStandardMaterial()) : undefined;
  if (weapon) person.add(weapon);
  const own = new FirstPerson(key, weapon);
  person.add(own.root);
  const m = new Motion(outfitFor(key).frame, key, 1);
  const cam = new THREE.PerspectiveCamera(72, 16 / 9, 0.06, 100);
  cam.position.set(0, 2, 0.1);
  cam.rotation.y = Math.PI;
  cam.updateMatrixWorld(true);
  const p = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, aim: 0, speed: 0, status: 'up', role: killer ? 'killer' : 'survivor', limp: 0, carry: -1, grip: -1, lantern: false, food: 0, stun: 0, windup: 0, hold: 0, trick: 0, grounded: true, pose: 0, emote: 0, fuse: 0, ...more } as unknown as Player;
  const clock = m as unknown as { casting: boolean; cast: number; strike: number };
  clock.strike = clock.cast = 9;
  let time = 0;
  const go = (n = 1) => { for (let i = 0; i < n; i++) { time += DT; clock.cast += DT; own.update(p, m, person, cam, DT, time, 'coconut'); person.updateMatrixWorld(true); } };
  const seen = (v: THREE.Vector3) => person.localToWorld(v.clone()).project(cam);
  const head = () => weapon!.localToWorld(new THREE.Vector3(0, 0, 0.6)).project(cam);
  return { motion: m, own, p, go, weapon: weapon!, clock, seen, head, /** How much of the fist is round the handle, and so in the picture. */ fist: () => (own as unknown as { grip: number }).grip };
}

it('a thrown hook is gone from the hand until the rope has brought it back, and no fist fills the picture', () => {
  const { own, p, go, weapon, clock, seen, fist } = eyes('fisherman');
  go(40);
  expect(weapon.visible).toBe(true);
  clock.casting = true;
  for (let left = 0.55; left > 0; left -= DT) {
    p.windup = left;
    go();
    expect(weapon.visible).toBe(true);
    expect(fist()).toBe(0);
  }
  p.windup = 0;
  clock.casting = false;
  clock.cast = 0;
  own.away = true;
  for (let i = 0; i < 50; i++) {
    go();
    expect(weapon.visible).toBe(false);
    // The rope begins under the edge of the picture.
    expect(seen(own.lantern).y).toBeLessThan(-1);
  }
  const let_ = seen(own.let);
  expect(Math.abs(let_.x)).toBeLessThan(1);
  expect(Math.abs(let_.y)).toBeLessThan(1);
  own.away = false;
  go(40);
  expect(weapon.visible).toBe(true);
});

it('reaching into a bush sends the weapon in and hauls it out again', () => {
  for (const key of ['fisherman', 'hermit', 'clown']) {
    const { own, go, weapon, head } = eyes(key);
    go(60);
    const [rest, far] = [head(), weapon.position.z];
    own.rake();
    go(7);
    expect(head().x, key).toBeLessThan(rest.x - 0.15);
    expect(weapon.position.z, key).toBeGreaterThan(far + 0.1);
    go(60);
    expect(head().distanceTo(rest), key).toBeLessThan(0.12);
  }
});

it('dazed, his weapon sinks over and comes back when it has worn off', () => {
  for (const key of ['fisherman', 'hermit', 'clown']) {
    const { p, go, head } = eyes(key);
    go(60);
    const rest = head();
    for (p.stun = 0.7; p.stun > 0.3; p.stun -= DT) go();
    expect(head().distanceTo(rest), key).toBeGreaterThan(0.15);
    p.stun = 0;
    go(80);
    expect(head().distanceTo(rest), key).toBeLessThan(0.12);
  }
});

it('the lantern of a borrowed face comes up from below, any other is simply there', () => {
  const other = eyes('0', { lantern: true }, false);
  other.go();
  expect(other.own.lit).toBe(true);
  const { own, go } = eyes('0', { lantern: true }, false);
  own.unpacks = true;
  go();
  expect(own.lit).toBe(false);
  go(60);
  expect(own.lit).toBe(true);
});

function attack(key: string) {
  const { p, motion } = eyes(key, { swings: 0, hiding: -1, heldBy: -1, stamina: 100, poseTime: 0 });
  const root = new THREE.Group();
  let time = 0;
  const draw = () => motion.update(p, root, { scared: 0 }, DT, time += DT, false);
  draw();
  return { motion, p, draw };
}

it('only follows through on a hook that actually left the hand', () => {
  for (const thrown of [false, true]) {
    const { motion, p, draw } = attack('fisherman');
    for (let i = 33; i > 0; i--) {
      p.stun = p.windup = i * DT;
      draw();
    }
    expect(motion.throwing).toBe(true);
    p.windup = 0;
    p.stun = thrown ? 0 : 0.7;
    if (thrown) p.swings++;
    draw();
    expect(motion.busy).toBe(thrown ? 'cast' : 'stun');
    expect(motion.throwing).toBe(thrown);
    for (let i = 0; i < 40; i++) draw();
    expect(motion.busy).not.toBe('swing');
  }
});

it.each(['fisherman', 'clown', 'hermit', 'junkman'])('a shot interrupts the follow-through of the %s', (key) => {
  const { motion, p, draw } = attack(key);
  p.windup = 0.1;
  draw();
  p.windup = 0;
  p.swings++;
  draw();
  expect(motion.busy).toBe('swing');
  p.stun = 3.5;
  draw();
  expect(motion.busy).toBe('kneel');
});
