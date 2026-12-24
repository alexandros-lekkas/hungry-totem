/**
 * Your own hand while you emote, seen from the eye: up to wave, out to point, round to beckon. The arms themselves are
 * ownarms.ts, places are as there: +x right, +y up, -z ahead. The rest of the emotes are seen from outside (view.ts).
 */
import * as THREE from 'three';
import { EMOTE_TIME, Emote } from '../sim/emotes';
import type { Player } from '../sim/game';
import { clamp } from '../sim/island';
import { step } from './motion';
import type { Reach } from './ownarms';
import { openHand } from './signs';

const { sin, cos, max, min, exp, hypot } = Math;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/**
 * One finger more on the fist: straight ahead to point, sideways for a thumb up. In the fist's own colour, made the
 * first time it is needed and hung on the arm, so the files of the arms stay as small as they are.
 */
function finger(fist: THREE.Mesh, side: number, sign: 'point' | 'thumb'): THREE.Mesh {
  const [at, color] = [fist.geometry.getAttribute('position'), fist.geometry.getAttribute('color')];
  const k = side ? 1 : -1;
  let front = 0;
  for (let i = 0; i < at.count; i++) front = max(front, at.getZ(i));
  const size = front / 0.061;
  const point = sign === 'point';
  const [from, to, thick, thin] = point ? [[0.0385, 0.014, 0.03], [0.036, 0.012, 0.14], 0.0205, 0.0165] as const : [[0.05, 0, -0.012], [0.135, 0.004, -0.026], 0.0245, 0.019] as const;
  const [a, b] = [from, to].map(([x, y, z]) => new THREE.Vector3(x * k, y, z).multiplyScalar(size));
  const long = a.distanceTo(b);
  const g = new THREE.CapsuleGeometry(thick * size, long, 8, 16, 6);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    // Thinner towards the tip, a little fuller at the joint, and bent back a touch.
    const t = clamp(p.getY(i) / long + 0.5, 0, 1);
    const w = lerp(1, thin / thick, t) * (1 + 0.05 * exp(-(((t - 0.55) / 0.12) ** 2)));
    p.setXYZ(i, p.getX(i) * w, p.getY(i), p.getZ(i) * w + (point ? -0.05 : 0.1) * long * t * t);
  }
  g.computeVertexNormals();
  // The skin beside it.
  let near = 0;
  let best = Infinity;
  for (let i = 0; i < at.count; i++) {
    const d = hypot(at.getX(i) - a.x, at.getY(i) - a.y - thick * size, at.getZ(i) - a.z);
    if (d < best) { best = d; near = i; }
  }
  const paint = new Float32Array(p.count * 4);
  for (let i = 0; i < p.count; i++) paint.set([color.getX(near), color.getY(near), color.getZ(near), color.getW(near)], i * 4);
  g.setAttribute('color', new THREE.BufferAttribute(paint, 4));
  g.deleteAttribute('uv');
  const mesh = new THREE.Mesh(g, fist.material);
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  mesh.position.copy(a).add(b).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.sub(a).normalize());
  fist.add(mesh);
  // It has to be drawn over the world like the arm it sits on.
  fist.userData.inFront = undefined;
  return mesh;
}

/** The sculpted hands are a little bigger than these arms. */
const SMALL = 0.8;
/** An open hand with the fingers apart, in the skin of the back of the fist, and the arm without its fist. */
function opened(fist: THREE.Mesh, side: number): { hand: THREE.Mesh; arm: THREE.BufferGeometry } | undefined {
  const shape = openHand();
  if (!shape) return;
  const from = fist.geometry;
  const [at, color] = [from.getAttribute('position'), from.getAttribute('color')];
  let front = 0;
  for (let i = 0; i < at.count; i++) front = max(front, at.getZ(i));
  const size = front / 0.061;
  const index = from.index!;
  const keep: number[] = [];
  let [near, best] = [0, Infinity];
  for (let i = 0; i < index.count; i += 3) {
    const t = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    if (t.some((v) => at.getZ(v) < -0.068 * size)) keep.push(...t);
  }
  for (let i = 0; i < at.count; i++) {
    const d = hypot(at.getX(i), at.getY(i) - 0.05 * size, at.getZ(i) + 0.01 * size);
    if (d < best) { best = d; near = i; }
  }
  const arm = from.clone();
  arm.setIndex(keep);
  const g = new THREE.BufferGeometry();
  const place = (list: Float32Array, k: number) => new THREE.BufferAttribute(Float32Array.from(list, (v, i) => (i % 3 || side ? v : -v) * k), 3);
  g.setAttribute('position', place(shape.position, SMALL * size));
  g.setAttribute('normal', place(shape.normal, 1));
  const paint = new Float32Array((shape.position.length / 3) * 4);
  for (let i = 0; i < paint.length; i += 4) paint.set([color.getX(near), color.getY(near), color.getZ(near), color.getW(near)], i);
  g.setAttribute('color', new THREE.BufferAttribute(paint, 4));
  g.setIndex(new THREE.BufferAttribute(side ? shape.index : shape.index.map((_, i) => shape.index[i - (i % 3) + 2 - (i % 3)]), 1));
  const hand = new THREE.Mesh(g, fist.material);
  hand.frustumCulled = false;
  hand.receiveShadow = true;
  fist.add(hand);
  fist.userData.inFront = undefined;
  return { hand, arm };
}

export class OwnSigns {
  private fingers = new Map<string, THREE.Mesh>();
  private open: ({ hand: THREE.Mesh; arm: THREE.BufferGeometry; fist: THREE.BufferGeometry } | undefined)[] = [];

  /** Shows the finger that belongs to what this hand says, and no other. `fists` are the closed hands, left and right. */
  dress(fists: THREE.Mesh[], side: number, sign?: Reach['sign']): void {
    const there = fists[side].geometry.getAttribute('position');
    if (sign === 'open' && !this.open[side] && there) {
      const made = opened(fists[side], side);
      if (made) this.open[side] = { ...made, fist: fists[side].geometry };
    }
    const open = this.open[side];
    if (open) {
      open.hand.visible = sign === 'open';
      fists[side].geometry = sign === 'open' ? open.arm : open.fist;
    }
    if (sign && sign !== 'open' && !this.fingers.has(sign + side) && there) this.fingers.set(sign + side, finger(fists[side], side, sign));
    this.fingers.forEach((mesh, name) => { if (name.endsWith(String(side))) mesh.visible = name === `${sign}${side}`; });
  }

  private emote = 0;
  private t = 0;
  /** 0: below the picture. 1: there. */
  private up = 0;

  /** Every frame. False when there is nothing to show. */
  update(p: Player, dt: number): boolean {
    const now = p.emote ?? 0;
    const hands = now >= Emote.wave && now <= Emote.thumb;
    if (hands && now !== this.emote) { this.emote = now; this.t = 0; }
    this.t += dt;
    const on = hands && this.t < EMOTE_TIME[now] - 0.22;
    this.up += ((on ? 1 : 0) - this.up) * (1 - exp(-(on ? 15 : 12) * dt));
    if (!hands && this.up < 0.03) this.emote = 0;
    return this.emote > 0;
  }

  /** Where the hand of this side is, or false when it has nothing to say. The lantern and the weapon stay where they are. */
  place(p: Player, side: number, to: Reach, near: number, five = 0): boolean {
    if (!this.emote || side !== (p.role === 'killer' || p.lantern ? 0 : 1)) return false;
    const k = side ? 1 : -1;
    const { t } = this;
    const low = (1 - this.up) * 0.55;
    const put = (x: number, y: number, ahead: number, way: [number, number, number], back: [number, number, number], sign?: Reach['sign']) => {
      to.at.set(k * x * near, y - low, -ahead);
      to.ahead.set(k * way[0], way[1], -way[2]);
      to.back.set(k * back[0], back[1], -back[2]);
      // Until the open hand has been fetched it is the one for swimming.
      const shown = sign ?? (openHand() ? 'open' : undefined);
      to.fist = !!shown;
      to.sign = shown;
    };
    const big = p.role === 'killer' ? 1.5 : 1;
    switch (this.emote) {
      case Emote.wave: {
        const swing = sin(max(0, t - 0.3) * 7.4) * min(1, max(0, t - 0.22) * 5) * (1 - 0.6 * step(1.3, 2, t));
        // Somebody close waves back: palm on palm, in the middle.
        put(lerp(0.3 + 0.07 * swing, 0.1, five), lerp(-0.06, -0.02, five), lerp(0.62 * big, 0.78, five), [(0.05 + 0.42 * swing) * (1 - five), 1, 0.16], [0, 0.16, -1]);
        break;
      }
      case Emote.point: {
        const out = 1 - exp(-9 * t) * cos(11 * t) - 0.35 * step(1, 1.16, t) * (1 - step(1.29, 1.45, t));
        put(0.2, -0.2, (0.46 + 0.2 * out) * big, [-0.5, 0.42, 0.9], [0.2, 1, -0.3], 'point');
        break;
      }
      case Emote.come: {
        const n = min(2.999, max(0, t - 0.25) / 0.6);
        const pull = step(0.05, 0.5, n % 1) * (1 - step(0.62, 1, n % 1));
        put(0.2, lerp(-0.24, -0.15, pull), lerp(0.66, 0.5, pull) * big, [-0.1, lerp(0.35, 1, pull), lerp(1, -0.1, pull)], [0.1, lerp(-1, -0.1, pull), lerp(0.35, 1, pull)]);
        break;
      }
      case Emote.hush:
        put(0.03, -0.25, 0.42 * big, [-0.06, 1, 0.05], [0.4, 0, 1], 'point');
        break;
      default: {
        const out = 1 - exp(-9 * max(0, t - 0.1)) * cos(11 * max(0, t - 0.1));
        put(0.2, -0.17 + 0.03 * step(0.55, 0.75, t) * (1 - step(0.85, 1.05, t)), (0.44 + 0.14 * out) * big, [-0.45, 0.25, 1], [1, 0.05, 0.45], 'thumb');
      }
    }
    return true;
  }
}
