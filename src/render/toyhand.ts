/**
 * How a small thing out of the pocket lies in a hand while it is switched on (belt.ts). The hand with the lantern keeps the lantern,
 * so the other one holds it. Every kind says once where its fist goes, for the others to see and through your own eyes.
 */
import * as THREE from 'three';
import type { Player } from '../sim/game';
import type { Reach } from './ownarms';
import type { Person } from './person';
import { inFront, NEAR_LIGHT } from './firstperson';
import { holdOf, since, toySide } from './toyarm';
import { HOLDS } from './toyholds';

export { toySide };

const FROM = new THREE.Vector3();
/** Your own fist. The elbow stays below the picture. */
export function ownHold(p: Player, to: Reach, k: number, near: number, upright: boolean, body: { breath: number; pace: number; gait: number; turn: number }, time: number): boolean {
  const how = p.using ? holdOf(p.using) : undefined;
  if (!how) return false;
  const [x, y, z] = typeof how.own === 'function' ? how.own(p, time, since(p, time)) : how.own;
  to.fist = true;
  to.at.set(k * x * near + body.turn * 0.01, y + body.breath + Math.abs(Math.sin(body.gait)) * 0.018 * body.pace, -z * (upright ? 1.25 : 1));
  to.ahead.copy(to.at).sub(FROM.set(k * (x + 0.12) * near, y - 0.5, 0.05)).normalize();
  to.back.set(k * 0.75, 0.1, 0.65);
  return true;
}

const [AT, TURN, WAY] = [new THREE.Vector3(), new THREE.Quaternion(), new THREE.Euler()];
/** For `place` of OnBelt: the thing in that fist. */
export function inFist(kind: string, thing: THREE.Object3D, person: Person, p: Player, time: number): void {
  const how = HOLDS[kind];
  // The arms are full: it hangs on the belt meanwhile.
  if (p.carry >= 0 || p.grip >= 0) { thing.visible = !person.first; return person.belt(thing, how.size * 0.7); }
  const size = person.first ? how.ownSize ?? how.size : how.size * (how.hangs ? 1 : person.bigFist);
  const way = (person.first && how.ownTurn) || how.turn;
  const [a, b, c] = typeof way === 'function' ? way(p, time, since(p, time)) : way ?? [0, 0, 0];
  const k = toySide(p) ? -1 : 1;
  thing.quaternion.copy(person.root.quaternion).multiply(TURN.setFromEuler(WAY.set(a, b * k, c * k, 'YXZ')));
  thing.scale.setScalar(size);
  person.toyAt(p, thing.position).sub(AT.set(...how.grip).multiplyScalar(size).applyQuaternion(thing.quaternion));
  inFront(thing, person.first, NEAR_LIGHT);
}
