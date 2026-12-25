/** The garland (src/garland.ts): one mesh on the head, hat and all. How far that reaches is read off the body's own shape. On the head because heads are large here
 * and rucksacks larger: anything round the neck is hidden from behind, where one mostly sees one's friends. */
import * as THREE from 'three';
import { HEAD, heldBy } from './locks';
import { join, surface } from './kit';

const { sin, cos, PI, max, min, hypot, atan2, floor, abs } = Math;
const v = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const BINS = 48;

/** A line round the head, tipped back, at this share of the way from the neck to the top. */
function round(body: THREE.BufferGeometry, neck: number, share: number, air: number): THREE.Vector3[] {
  const [at, bone, much] = ['position', 'skinIndex', 'skinWeight'].map((n) => body.getAttribute(n));
  const mine: THREE.Vector3[] = [];
  for (let i = 0; i < at.count; i++) {
    let head = 0;
    for (let k = 0; k < 4; k++) if (heldBy(bone.getComponent(i, k)) === HEAD) head += much.getComponent(i, k);
    if (head > 0.5) mine.push(v(at.getX(i), at.getY(i), at.getZ(i)));
  }
  const top = mine.reduce((m, p) => max(m, p.y), neck);
  const y = neck + (top - neck) * share;
  const ring = mine.filter((p) => abs(p.y - y - p.z * TIPPED) < 0.024);
  // Its middle, for hats sit a little back.
  const [xs, zs] = [ring.map((p) => p.x), ring.map((p) => p.z)];
  const mid = ring.length ? v((Math.min(...xs) + Math.max(...xs)) / 2, 0, (Math.min(...zs) + Math.max(...zs)) / 2) : v();
  const far = Array.from({ length: BINS }, () => 0);
  for (const p of ring) {
    const [x, z] = [p.x - mid.x, p.z - mid.z];
    const n = floor(((atan2(x, z) + PI) / (2 * PI)) * BINS) % BINS;
    far[n] = max(far[n], hypot(x, z));
  }
  const known = far.filter(Boolean).sort((a, b) => a - b);
  const middle = known[known.length >> 1] ?? 0.2;
  // A visor or a lock that sticks out does not pull it along, and gaps are bridged.
  let line = far.map((d) => (d ? min(max(d, middle * 0.85), middle * 1.15) : middle));
  for (let turn = 0; turn < 4; turn++) line = line.map((d, i) => max(d * 0.98, (line[(i + 1) % BINS] + d + line[(i - 1 + BINS) % BINS]) / 3));
  return line.map((d, i) => {
    const a = ((i + 0.5) / BINS) * 2 * PI - PI;
    const z = cos(a) * (d + air);
    return v(mid.x + sin(a) * (d + air), y + (mid.z + z) * TIPPED, mid.z + z);
  });
}

function paint(g: THREE.BufferGeometry, color: string, light = 1): THREE.BufferGeometry {
  const out = g.index ? g.toNonIndexed() : g;
  out.deleteAttribute('uv');
  const c = new THREE.Color(color).multiplyScalar(light);
  const n = out.getAttribute('position').count;
  // The fourth number would be a pattern (patterns.ts): none.
  const list = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) list.set([c.r, c.g, c.b, 0], i * 4);
  return out.setAttribute('color', new THREE.BufferAttribute(list, 4));
}
/** One round petal along +y, hollow like a spoon. */
function petal(long: number, wide: number, deep: number): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  const [a, l, r, m, n, t] = [[0, 0, 0], [-wide * 0.85, long * 0.5, deep], [wide * 0.85, long * 0.5, deep], [-wide * 0.7, long * 0.86, deep * 0.9], [wide * 0.7, long * 0.86, deep * 0.9], [0, long, deep * 0.5]];
  const c = [0, long * 0.6, 0];
  g.setAttribute('position', new THREE.Float32BufferAttribute([a, c, l, a, r, c, l, c, m, r, n, c, m, c, t, c, n, t].flat(), 3));
  g.computeVertexNormals();
  return g;
}

/** Large and pale, so that they show on any hat and by the light of a lantern. */
const [PALE, GOLD, COUNT, SIZE] = ['#f4e8cc', '#e9b03a', 12, 0.088];
/** Above brims and visors, under the crown of a hat. */
const SHARE = 0.76;
/** The front stands higher: the show looks up from below, where a visor would hide it. */
const TIPPED = 0.24;
function flowers(body: THREE.BufferGeometry, neck: number): THREE.BufferGeometry {
  const line = round(body, neck, SHARE, 0.004);
  const curve = new THREE.CatmullRomCurve3(line, true);
  const heart = line.reduce((m, p) => m.addScaledVector(p, 1 / BINS), v());
  const parts = [paint(new THREE.TubeGeometry(curve, 40, 0.017, 4, true), '#4d6a35')];
  for (let i = 0; i < COUNT; i++) {
    const at = curve.getPointAt((i + 0.5) / COUNT);
    // Outwards and a little up.
    const out = v(at.x - heart.x, 0, at.z - heart.z).normalize().setY(0.2).normalize();
    at.addScaledVector(out, 0.016).y += 0.012 * (i % 2 ? 1 : -1);
    const facing = new THREE.Quaternion().setFromUnitVectors(v(0, 0, 1), out);
    const size = SIZE * (i % 2 ? 1 : 0.88);
    for (let k = 0; k < 5; k++) {
      const turn = facing.clone().multiply(new THREE.Quaternion().setFromAxisAngle(v(0, 0, 1), (k / 5) * 2 * PI + i * 1.7));
      parts.push(paint(petal(size, size * 0.46, size * 0.22).applyQuaternion(turn).translate(at.x, at.y, at.z), PALE, 1 - 0.09 * (k % 2)));
    }
    parts.push(paint(new THREE.SphereGeometry(0.021, 6, 4).translate(at.x + out.x * 0.008, at.y + out.y * 0.008, at.z + out.z * 0.008), GOLD));
  }
  const g = join(parts);
  // Kept for the next match, like the body itself.
  g.userData.keep = true;
  return g;
}

const made = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();
/** To sit on the head bone of this body, whose joint is at `joint`. No shader and no shadow of its own. */
export function makeGarland(body: THREE.BufferGeometry, neck: number, joint: THREE.Vector3): THREE.Mesh {
  let shape = made.get(body);
  if (!shape) made.set(body, (shape = flowers(body, neck)));
  const mesh = new THREE.Mesh(shape, surface);
  mesh.position.copy(joint).negate();
  mesh.receiveShadow = true;
  mesh.name = 'garland';
  return mesh;
}
