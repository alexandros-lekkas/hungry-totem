/**
 * What people have earned (src/wardrobe.ts), as a round pin on their clothes: small, on the left of the chest, so that hat, hair and
 * face stay theirs. Where there is flat cloth is read off the body's own shape, so it fits all of them. No shader, no shadow of its own.
 */
import * as THREE from 'three';
import type { Thing } from '../wardrobe';
import { join, surface } from './kit';
import { CHEST } from './locks';

const { PI, max, min, hypot, abs, ceil, floor } = Math;
const v = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const CLOTH = 2;
/** Of the pin, in metres. */
const R = 0.05;

/** A picture of the chest from the front: how far out it is at each place, in steps of a centimetre, and only where it is cloth that moves with the chest. */
const [CELL, WIDE, HIGH, NEAR] = [0.01, 30, 40, 4];
function spot(body: THREE.BufferGeometry, neck: number): { at: THREE.Vector3; way: THREE.Vector3 } {
  const [at, bone, much, color] = ['position', 'skinIndex', 'skinWeight', 'color'].map((n) => body.getAttribute(n));
  const index = body.index!;
  const low = neck - HIGH * CELL;
  const far = new Float32Array(WIDE * HIGH).fill(-9);
  const good = new Uint8Array(WIDE * HIGH);
  const { start, count } = body.drawRange;
  const end = min(index.count, start + count);
  for (let t = start; t < end; t += 3) {
    const [a, b, c] = [index.getX(t), index.getX(t + 1), index.getX(t + 2)];
    const [ax, bx, cx, ay, by, cy] = [at.getX(a), at.getX(b), at.getX(c), at.getY(a) - low, at.getY(b) - low, at.getY(c) - low];
    if (max(ax, bx, cx) < 0 || min(ax, bx, cx) > WIDE * CELL || max(ay, by, cy) < 0 || min(ay, by, cy) > HIGH * CELL) continue;
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (abs(area) < 1e-9) continue;
    let chest = 0;
    for (let k = 0; k < 4; k++) if (bone.getComponent(a, k) === CHEST) chest += much.getComponent(a, k);
    const fits = chest > 0.6 && floor(color.getW(a) / 2 + 0.02) === CLOTH;
    for (let y = max(0, ceil(min(ay, by, cy) / CELL)); y <= min(HIGH - 1, max(ay, by, cy) / CELL); y++) for (let x = max(0, ceil(min(ax, bx, cx) / CELL)); x <= min(WIDE - 1, max(ax, bx, cx) / CELL); x++) {
      const [px, py] = [x * CELL, y * CELL];
      const u = ((px - ax) * (cy - ay) - (py - ay) * (cx - ax)) / area;
      const w = ((bx - ax) * (py - ay) - (by - ay) * (px - ax)) / area;
      if (u < 0 || w < 0 || u + w > 1) continue;
      const z = at.getZ(a) * (1 - u - w) + at.getZ(b) * u + at.getZ(c) * w;
      if (z > far[y * WIDE + x]) { far[y * WIDE + x] = z; good[y * WIDE + x] = +fits; }
    }
  }
  let best = { bad: Infinity, at: v(0.1, neck - 0.2, 0.2), way: v(0, 0, 1) };
  for (let y = NEAR; y < HIGH - NEAR; y++) for (let x = NEAR; x < WIDE - NEAR; x++) {
    const z = (dx: number, dy: number) => far[(y + dy) * WIDE + x + dx];
    const [sx, sy] = [(z(3, 0) - z(-3, 0)) / 6, (z(0, 3) - z(0, -3)) / 6];
    const mid = z(0, 0);
    let [off, up, miss] = [0, 0, 0];
    for (let dy = -NEAR; dy <= NEAR; dy++) for (let dx = -NEAR; dx <= NEAR; dx++) if (hypot(dx, dy) <= NEAR + 0.5) {
      const d = z(dx, dy) - mid - sx * dx - sy * dy;
      off = max(off, abs(d));
      up = max(up, d);
      miss += 1 - good[(y + dy) * WIDE + x + dx];
    }
    // Flat and facing you first, then where one wears a pin: a hand under the shoulder, a hand from the middle.
    const bad = miss * 0.02 + min(off, 0.2) * 8 + hypot(sx, sy) * 12 + hypot(x * CELL - 0.105, (HIGH - y) * CELL - 0.17) * 2;
    if (bad < best.bad) best = { bad, way: v(-sx / CELL, -sy / CELL, 1).normalize(), at: v(x * CELL, low + y * CELL, mid + min(up, 0.012)) };
  }
  return best;
}

function paint(g: THREE.BufferGeometry, color: string): THREE.BufferGeometry {
  const out = g.index ? g.toNonIndexed() : g;
  out.deleteAttribute('uv');
  const c = new THREE.Color(color);
  const n = out.getAttribute('position').count;
  // The fourth number would be a pattern (patterns.ts): none.
  const list = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) list.set([c.r, c.g, c.b, 0], i * 4);
  return out.setAttribute('color', new THREE.BufferAttribute(list, 4));
}
/** On the pin's own face, in shares of its radius. */
const Z = R * 0.3;
const line = (points: [number, number][], thick: number, color: string) => paint(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(([x, y]) => v(x * R, y * R, Z))), max(2, points.length * 3), thick * R, 5), color);
const dot = (x: number, y: number, r: number, color: string) => paint(new THREE.SphereGeometry(r * R, 7, 5).translate(x * R, y * R, Z), color);
/** One plain leaf, leaning, with its stem. */
const leaf = () => {
  const s = new THREE.Shape().moveTo(0, -0.6 * R).quadraticCurveTo(0.95 * R, 0, 0, 0.75 * R).quadraticCurveTo(-0.95 * R, 0, 0, -0.6 * R);
  return paint(new THREE.ShapeGeometry(s, 8).rotateZ(-0.7).translate(0, 0, Z), '#6a9a3a');
};
/** Ground, rim and what is on it. Each is known by its colours before one can see the picture. */
const MAKE: Record<Thing, [ground: string, rim: string, picture: () => THREE.BufferGeometry[]]> = {
  cap: ['#22406b', '#d9a63a', () => [
    line([[0, 0.42], [0, -0.55]], 0.11, '#f0c04c'), line([[-0.52, -0.12], [-0.3, -0.48], [0, -0.58], [0.3, -0.48], [0.52, -0.12]], 0.11, '#f0c04c'),
    line([[-0.28, 0.2], [0.28, 0.2]], 0.09, '#f0c04c'), dot(0, 0.52, 0.16, '#f0c04c'),
  ]],
  coconut: ['#3d8f86', '#f2ead6', () => [
    paint(new THREE.SphereGeometry(0.58 * R, 12, 5, 0, 2 * PI, 0, PI / 2).scale(1, 1, 0.45).translate(0, -0.2 * R, Z), '#6b3f22'),
    line([[-0.6, -0.22], [0.6, -0.22]], 0.13, '#f7f0de'), dot(-0.2, 0.1, 0.1, '#2b1a10'), dot(0.2, 0.1, 0.1, '#2b1a10'),
  ]],
  hook: ['#a5362c', '#c6ced2', () => [
    line([[0.22, 0.58], [0.22, -0.2], [0.05, -0.5], [-0.25, -0.48], [-0.42, -0.2], [-0.4, 0.05]], 0.13, '#eef2f3'), dot(0.22, 0.56, 0.18, '#eef2f3'),
  ]],
  leaves: ['#efe3bd', '#5f8a35', () => [leaf(), line([[-0.52, -0.62], [-0.1, -0.12], [0.26, 0.31]], 0.09, '#35591f')]],
};
function pin(thing: Thing): THREE.BufferGeometry {
  const [ground, rim, picture] = MAKE[thing];
  const plate = (r: number, thick: number, z: number, color: string) => paint(new THREE.CylinderGeometry(r * 0.94, r, thick, 20, 1).rotateX(PI / 2).translate(0, 0, z), color);
  return join([plate(R, 0.012, 0.004, rim), plate(R * 0.84, 0.004, 0.0115, ground), ...picture()]);
}

const made = new Map<Thing, THREE.BufferGeometry>();
const places = new WeakMap<THREE.BufferGeometry, ReturnType<typeof spot>>();
/** For the chest bone of this body, whose joint is at `joint`. */
export function makeBadge(thing: Thing, body: THREE.BufferGeometry, neck: number, joint: THREE.Vector3): THREE.Mesh {
  let place = places.get(body);
  if (!place) places.set(body, (place = spot(body, neck)));
  let shape = made.get(thing);
  if (!shape) {
    made.set(thing, (shape = pin(thing)));
    // Kept for the next match, like the body itself.
    shape.userData.keep = true;
  }
  const mesh = new THREE.Mesh(shape, surface);
  mesh.position.copy(place.at).sub(joint);
  mesh.quaternion.setFromUnitVectors(v(0, 0, 1), place.way);
  mesh.receiveShadow = true;
  mesh.name = thing;
  return mesh;
}
