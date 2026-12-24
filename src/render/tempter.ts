/**
 * The totem comes to whoever it asks. On their own screen, and on nobody else's, its head comes up out of the ground
 * with a heart between its lips. It looks at you, then at the friend it would have for it, and at you again.
 * Drawn from your own `deal` alone.
 */
import * as THREE from 'three';
import type { Player, World } from '../sim/game';
import { clearLine, dist, floorAt, isBlocked, landHeight } from '../sim/island';
import { Deal, OFFER_TIME } from '../sim/weight';
import { makeTotem, type Totem } from './things';

const { sin, cos, min, max, atan2, hypot } = Math;
export const TEMPT = new THREE.Color('#4dff62');
/** Metres off, the best first. */
const AWAY = [3.4, 4.2, 2.7, 5, 2.1];
/** On an upright screen it stands further off, or your own head would hide its mouth. */
const UPRIGHT = [7, 6, 5, 4.2, 3.4, 2.7];
/** On a slope as near as can be, or it would stand high above the cards. */
const NEAR = [2.1, 2.7, 3.4];
/** Its share of the height of the picture, if there is room for that between the cards. */
const WIDE = 0.27;
/** The cards come first, then it comes between them. */
const AFTER = 0.4;
/** Until then it follows the view. After that it is a stone and stays where it is. */
const SETTLE = 3;
const wrap = (a: number) => atan2(sin(a), cos(a));

const heartShape = (() => {
  let made: THREE.BufferGeometry | undefined;
  return () => {
    if (made) return made;
    const s = new THREE.Shape();
    s.moveTo(0, -0.1);
    s.bezierCurveTo(-0.03, -0.065, -0.115, -0.01, -0.115, 0.045);
    s.bezierCurveTo(-0.115, 0.105, -0.025, 0.12, 0, 0.055);
    s.bezierCurveTo(0.025, 0.12, 0.115, 0.105, 0.115, 0.045);
    s.bezierCurveTo(0.115, -0.01, 0.03, -0.065, 0, -0.1);
    made = new THREE.ExtrudeGeometry(s, { depth: 0.035, bevelEnabled: true, bevelSize: 0.022, bevelThickness: 0.03, bevelSegments: 4, curveSegments: 10 }).translate(0, 0, -0.018);
    made.userData.keep = true;
    return made;
  };
})();

export class Tempter {
  readonly root = new THREE.Group();
  /** Its light, for view.ts. */
  readonly light = { x: 0, y: 0, z: 0, power: 0, color: TEMPT };
  private body?: Totem;
  private heart = new THREE.Mesh(heartShape(), new THREE.MeshStandardMaterial({ color: '#d8202c', emissive: '#c0101c', emissiveIntensity: 0.4, roughness: 0.35 }));
  /** 0 under the ground, 1 all there. */
  private up = 0;
  private asked = false;
  private at = { x: 0, y: 0, z: 0 };
  private size = 1;
  private hp = 0;
  /** Since the answer: the heart comes to you. */
  private given = 9;
  private from = new THREE.Vector3();
  private mouth = new THREE.Vector3();
  private bite = 0;
  /** Since it was asked for, and the page's own cards: it stands between them. */
  private since = 0;
  private cards?: HTMLElement | null;
  private gap = { x: 0, wide: 0 };
  private away = 3;
  private spot = new THREE.Vector3();
  /** Where on the screen it was put. In a narrow place that is not always between the cards. */
  private aimed = 0;

  constructor() {
    this.root.name = 'tempter';
    this.heart.name = 'heart';
    this.root.add(this.heart);
    this.root.visible = false;
  }

  /** Where it stands while it asks, so that leaves make way (view.ts). */
  get stands(): { x: number; z: number } | undefined {
    return this.asked && this.up > 0 ? this.at : undefined;
  }

  /** Built while the match loads, so nothing waits for it later. */
  begin(): void {
    if (!this.body) {
      this.body = makeTotem();
      this.root.add(this.body.root);
    }
    Object.assign(this, { up: 0, asked: false, given: 9, bite: 0 });
    this.part(false);
    this.root.visible = false;
    this.light.power = 0;
  }

  update(world: World, me: number, off: boolean, dt: number, time: number, camera: THREE.PerspectiveCamera): void {
    const p = world.players[me];
    const { body, heart, light } = this;
    const asking = !!p && world.phase === 'play' && (p.deal === Deal.asked || p.deal === Deal.left);
    const asks = asking && !off;
    if (!p || !body || off || (!asks && !this.asked && this.up <= 0 && this.given > 1)) {
      Object.assign(this, { up: 0, asked: false, given: 9 });
      // A machine that turns weak in the middle keeps the cards where they are.
      if (!asking) this.part(false);
      this.root.visible = false;
      light.power = 0;
      return;
    }
    if (asks !== this.asked) { this.part(asks); this.since = 0; }
    this.since += dt;
    const early = asks && this.since < AFTER;
    const shift = this.spot.set(this.at.x, this.at.y + 0.6 * this.size, this.at.z).project(camera).z < 1 ? Math.abs(((this.spot.x + 1) / 2) * innerWidth - this.aimed) : 1e4;
    const astray = early || dist(p, this.at) > this.away + 4 || dist(p, this.at) < 1.2 || shift > this.gap.wide * 0.4;
    // You walked off, past it or looked away. It is there before you.
    if (asks && astray) { this.up = max(0, this.up - dt * 3); if (this.up <= 0 && !early) this.come(p, camera); }
    // The view may still be settling while it comes up.
    else if (asks && this.up < 1) this.between(p, camera, this.away, this.at.y);
    else if (asks && this.since < SETTLE) {
      const { x, z } = this.at, k = 1 - Math.exp(-5 * dt);
      this.between(p, camera, this.away, this.at.y);
      Object.assign(this.at, { x: x + (this.at.x - x) * k, z: z + (this.at.z - z) * k });
    }
    if (!asks && this.asked) {
      // Either answer gives the heart. Only you know what your screen shows.
      if (p.hp > this.hp) { this.given = 0; this.from.copy(heart.position); }
      this.bite = p.role === 'traitor' ? 1 : 0;
    }
    this.asked = asks;
    if (asks) this.hp = p.hp;
    this.given += dt * 1.7;
    this.bite = max(0, this.bite - dt * 0.8);
    const walks = asks && astray;
    const there = asks || this.bite > 0;
    if (!walks) this.up = min(1, max(0, this.up + dt * (there ? 1.15 : -0.9)));
    this.root.visible = true;

    const { at } = this;
    const k = this.up * this.up * (3 - 2 * this.up);
    // At you, but so that you see its face past your own back.
    const eye = camera.position;
    const you = atan2(p.x - at.x, p.z - at.z);
    const face = you + 0.8 * wrap(atan2(eye.x - at.x, eye.z - at.z) - you);
    const friend = world.players.filter((q) => q !== p && q.role !== 'killer' && q.status === 'up' && q.hiding < 0).sort((a, b) => dist(a, p) - dist(b, p))[0];
    // You, the friend, you.
    const spent = OFFER_TIME - p.dealTime;
    const aside = friend && p.deal === Deal.asked && spent % 5 > 2.4 && spent % 5 < 4.2 ? wrap(atan2(friend.x - at.x, friend.z - at.z) - body.root.rotation.y) : undefined;
    body.root.visible = k > 0;
    if (body.root.visible) {
      if (this.up < 0.2) body.root.rotation.y = face;
      body.root.scale.setScalar(this.size);
      const shiver = k < 1 ? 0.012 : 0;
      body.root.position.set(at.x + sin(time * 50) * shiver, at.y - (1 - k) * 1.45 * this.size, at.z + cos(time * 43) * shiver);
      body.update({ belly: 50, talk: 0, bloodMoon: false, tempt: asks ? 1 : this.bite, maw: !asks && this.bite > 0 ? 0 : undefined, near: { yaw: aside ?? wrap(face - body.root.rotation.y), pitch: 0 }, moved: k < 1 ? 1 : 0 }, dt, time);
    }
    body.root.updateMatrixWorld();
    body.root.localToWorld(this.mouth.set(0, 0.5, 0.5));
    const seen = asks && k > 0.55;
    heart.visible = seen || this.given < 1;
    if (seen) {
      heart.position.copy(this.mouth);
      heart.position.y += 0.015 * sin(time * 2.1);
      heart.rotation.set(0, face + 0.35 * sin(time * 1.3), 0);
      const beat = max(0, sin(time * 5.2)) ** 6 * 0.14;
      heart.scale.setScalar(this.size * ((this.gap.wide < 170 ? 1 : 0.72) + beat));
    } else if (heart.visible) {
      const g = max(0, this.given);
      heart.position.lerpVectors(this.from, this.mouth.set(p.x, p.y + 0.85, p.z), g * g);
      heart.position.y += 0.7 * g * (1 - g);
      heart.scale.setScalar(1.3 * (1 - 0.75 * g));
    }
    const s = this.size;
    Object.assign(light, { x: at.x + sin(face) * 1.05 * s, y: at.y + 0.75 * s, z: at.z + cos(face) * 1.05 * s });
    light.power = 9 * k * (0.85 + 0.15 * sin(time * 2.1)) * (asks ? 1 : this.bite);
  }

  /** After the boat has left it comes for whoever has not paid (finale.ts). */
  take(due: { x: number; z: number; yaw: number; up: number; maw: number }, eye: THREE.Vector3, dt: number, time: number): void {
    const { body, light } = this;
    if (!body) return;
    const size = 3;
    // Half towards whoever watches, or the motor would hide its mouth.
    const yaw = due.yaw + 0.6 * wrap(atan2(eye.x - due.x, eye.z - due.z) - due.yaw);
    this.root.visible = body.root.visible = true;
    this.heart.visible = false;
    body.root.scale.setScalar(size);
    body.root.position.set(due.x, -0.05 - (1 - due.up) * 1.4 * size, due.z);
    body.root.rotation.y = yaw;
    body.update({ belly: 50, talk: 0, bloodMoon: false, tempt: 1, maw: due.maw, moved: due.up < 1 ? 1 : 0 }, dt, time);
    Object.assign(light, { x: due.x + sin(yaw) * 3, y: 2.4, z: due.z + cos(yaw) * 3, power: 13 * due.up });
  }

  /** Makes room between the cards, or takes it back (weight.css). */
  private part(open: boolean): void {
    this.cards ??= document.getElementById('bargain');
    this.cards?.classList.toggle('faced', open);
  }

  private come(p: Player, camera: THREE.PerspectiveCamera): void {
    this.up = 0;
    const { gap, at } = this;
    const [a, b] = [...(this.cards?.querySelectorAll('.offer button') ?? [])].map((e) => e.getBoundingClientRect());
    Object.assign(gap, b?.width ? { x: (a.right + b.left) / 2, wide: b.left - a.right } : { x: innerWidth / 2, wide: innerWidth });
    const eye = camera.position;
    // First on level ground where nothing stands between it and the camera either, then on a slope.
    for (const [clear, step] of [[true, 0.9], [false, 0.9], [false, 2.6]] as const) for (const away of step > 1 ? NEAR : innerWidth < innerHeight ? UPRIGHT : AWAY) {
      this.between(p, camera, away, p.y);
      const y = floorAt(at.x, at.z, p.y + 0.4, 0.4).y;
      if (Math.abs(y - p.y) > step) continue;
      this.between(p, camera, away, y);
      const r = this.size * 0.3;
      const around = [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]].some(([u, v]) => isBlocked(at.x + u, at.z + v));
      if (landHeight(at.x, at.z) >= 0.1 && !around && clearLine(p, at) && (!clear || clearLine({ x: eye.x, y: p.y, z: eye.z }, at))) return;
    }
    // No room anywhere: then it comes through whatever is there. Better than nobody asking.
    this.between(p, camera, 2.4, p.y);
  }

  /** Puts it that far from you where it is seen between the cards, as big as they leave room for. */
  private between(p: Player, camera: THREE.PerspectiveCamera, away: number, y: number): void {
    const { gap, at, spot } = this;
    const x = (gap.x / innerWidth) * 2 - 1;
    let [from, to] = [-1.35, 1.35];
    for (let i = 0; i < 14; i++) {
      // To your right is a smaller angle.
      const turn = (from + to) / 2;
      spot.set(p.x + sin(p.aim + turn) * away, y + 0.6, p.z + cos(p.aim + turn) * away).project(camera);
      if (spot.x > x) from = turn;
      else to = turn;
    }
    this.away = away;
    Object.assign(at, { x: p.x + sin(p.aim + from) * away, y, z: p.z + cos(p.aim + from) * away });
    // Its cheeks may go a little behind the cards.
    const wide = min(gap.wide * 1.08, innerHeight * WIDE) / innerHeight;
    const deep = -spot.set(at.x, y + 0.6, at.z).applyMatrix4(camera.matrixWorldInverse).z;
    this.size = max(0.4, wide * 2 * Math.tan((camera.fov * Math.PI) / 360) * deep);
    this.aimed = ((spot.set(at.x, y + 0.6 * this.size, at.z).project(camera).x + 1) / 2) * innerWidth;
  }
}

/** Whom the real one looks at: whoever stands closest and can be seen by anybody, for a long time. Yaw and pitch as it sees them. */
export class Regard {
  /** What it says now is a lie: it cannot look at them. */
  aside = false;
  private who = -1;
  private until = 0;
  private turn = new THREE.Quaternion();
  private way = new THREE.Vector3();
  look(world: World, idol: THREE.Object3D, holder: number, speaks: boolean, time: number): { yaw: number; pitch: number } | undefined {
    const at = idol.position;
    // Nobody in hiding: its eyes may not tell where they are.
    const open = (p: Player, i: number) => i !== holder && p.status !== 'ghost' && p.status !== 'escaped' && p.hiding < 0 && !(p.under > 0) && hypot(p.x - at.x, p.z - at.z) < 9 && Math.abs(p.y - at.y) < 4;
    const now = world.players[this.who];
    if (!now || !open(now, this.who) || time > this.until) {
      let best = -1, far = 99;
      world.players.forEach((p, i) => {
        if (!open(p, i)) return;
        const d = hypot(p.x - at.x, p.z - at.z);
        if (d < far) [best, far] = [i, d];
      });
      if (best !== this.who) this.until = time + 4 + (best + 2) % 3;
      this.who = best;
    }
    // It speaks to the one who carries it, over its shoulder.
    const p = world.players[speaks && holder >= 0 ? holder : this.who];
    if (!p) return undefined;
    this.way.set(p.x - at.x, p.y + 1.2 - at.y - 0.85, p.z - at.z).applyQuaternion(this.turn.copy(idol.quaternion).invert());
    const yaw = atan2(this.way.x, this.way.z);
    if (speaks && this.aside) return { yaw: yaw > 0 ? -1.5 : 1.5, pitch: 0.2 };
    return { yaw, pitch: atan2(this.way.y, hypot(this.way.x, this.way.z)) };
  }
}
