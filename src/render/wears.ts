/**
 * What people have earned and wear (src/wardrobe.ts): one mesh on the head, hat and hair and all. How far that reaches is read off
 * the body's own shape, so each fits all of them. On the head because heads are large here and rucksacks larger: anything round
 * the neck is hidden from behind, where one mostly sees one's friends. Nothing here is paler than the hats people have from the start.
 */
import * as THREE from 'three';
import type { Thing } from '../wardrobe';
import { HEAD, heldBy } from './locks';
import { join, surface } from './kit';

const { sin, cos, PI, max, min, hypot, atan2, floor, abs } = Math;
const v = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const BINS = 48;

/** A line round the head, tipped back, at this share of the way from the neck to the top. And the highest point, over its middle. */
function round(body: THREE.BufferGeometry, neck: number, share: number, air: number): { line: THREE.Vector3[]; top: THREE.Vector3 } {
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
  // What stands on the head stands over the middle, not on a visor.
  const over = mine.filter((p) => hypot(p.x - mid.x, p.z - mid.z) < 0.07);
  const crest = v(mid.x, over.reduce((m, p) => max(m, p.y), y), mid.z);
  return { top: crest, line: line.map((d, i) => {
    const a = ((i + 0.5) / BINS) * 2 * PI - PI;
    const z = cos(a) * (d + air);
    return v(mid.x + sin(a) * (d + air), y + (mid.z + z) * TIPPED, mid.z + z);
  }) };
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
const tube = (points: THREE.Vector3[], thick: number, color: string, steps = 24, sides = 6) => paint(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), steps, thick, sides), color);
/** A flat blade along these points, `wide` at its widest, hollow side down. */
function blade(points: THREE.Vector3[], across: THREE.Vector3, wide: (t: number) => number, thick: number, color: string, inside: string): THREE.BufferGeometry[] {
  const curve = new THREE.CatmullRomCurve3(points);
  const N = 7;
  const rows = Array.from({ length: N + 1 }, (_, i) => {
    const [t, at] = [i / N, curve.getPoint(i / N)];
    const up = curve.getTangent(t).cross(across).normalize().multiplyScalar(-thick);
    return [at.clone().addScaledVector(across, -wide(t)), at.clone().add(up), at.clone().addScaledVector(across, wide(t)), at];
  });
  const side = (a: number, b: number, c: number) => rows.slice(1).flatMap((q, i) => [rows[i][a], q[a], rows[i][b], rows[i][b], q[a], q[b], rows[i][b], q[b], rows[i][c], rows[i][c], q[b], q[c]]);
  return ([[0, 1, 2, color], [2, 3, 0, inside]] as const).map(([a, b, c, tint]) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(side(a, b, c).flatMap((p) => p.toArray()), 3));
    g.computeVertexNormals();
    return paint(g, tint);
  });
}


/** Between brims and visors and the crown of a hat. */
const SHARE = 0.76;
const TIPPED = 0.24;
type Make = (line: THREE.Vector3[], top: THREE.Vector3, wide: number) => THREE.BufferGeometry[];
/** Each is known by its outline from across the fire. */
const MAKE: Record<Thing, Make> = {
  /** The captain's, a size too small on most. */
  cap: (line, top, wide) => {
    const base = line.reduce((m, p) => m + p.y, 0) / BINS;
    const y = max(base + 0.01, top.y - 0.06);
    const r = wide * 1.07;
    const ring = (a: number, b: number, h: number, up: number, color: string) => paint(new THREE.CylinderGeometry(a, b, h, 20, 1).translate(top.x, up, top.z), color);
    const visor = new THREE.SphereGeometry(1, 14, 4, 0, PI, 0, PI / 2).scale(r * 1.02, 0.05, r * 0.72).rotateX(0.34).translate(top.x, y - 0.045, top.z + r * 0.72);
    const [ax, ay, az] = [top.x, y + 0.075, top.z + r * 1.16];
    return [
      ring(r, r * 0.98, 0.085, y, '#1d2a3c'), ring(r * 1.32, r, 0.075, y + 0.08, '#cfc6ae'),
      paint(new THREE.SphereGeometry(r * 1.32, 18, 5, 0, 2 * PI, 0, PI / 2).scale(1, 0.3, 1).translate(top.x, y + 0.117, top.z), '#d6cdb6'),
      paint(visor, '#14181f'),
      tube([v(ax - r * 0.62, y - 0.03, top.z + r * 0.86), v(ax, y - 0.035, top.z + r * 1.05), v(ax + r * 0.62, y - 0.03, top.z + r * 0.86)], 0.011, '#c4942f', 12, 5),
      // A gold anchor.
      tube([v(ax, ay + 0.045, az + 0.008), v(ax, ay - 0.045, az - 0.012)], 0.01, '#d9a63a', 2, 5),
      tube([v(ax - 0.045, ay - 0.012, az - 0.008), v(ax, ay - 0.05, az - 0.01), v(ax + 0.045, ay - 0.012, az - 0.008)], 0.01, '#d9a63a', 8, 5),
      tube([v(ax - 0.026, ay + 0.022, az), v(ax + 0.026, ay + 0.022, az)], 0.008, '#d9a63a', 2, 4),
    ];
  },
  /** His hook, in at one side of the hat and out at the other. */
  hook: (line, top, wide) => {
    // Halfway up the hat, so that it goes through and does not lie on top.
    const y = top.y * 0.45 + (line.reduce((m, p) => m + p.y, 0) / BINS) * 0.55;
    const at = (x: number, up: number) => v(top.x + x, y + up, top.z);
    const [l, k] = [-wide - 0.13, wide + 0.06];
    const bend = Array.from({ length: 7 }, (_, i) => { const a = -PI / 2 + (i / 6) * PI * 1.12; return at(k + cos(a) * 0.105, 0.105 + sin(a) * 0.105); });
    const tip = bend.at(-1)!;
    return [
      tube([at(l, 0), at(0, 0), ...bend], 0.025, '#aab4ba', 44, 7),
      paint(new THREE.ConeGeometry(0.046, 0.11, 6).rotateZ(PI / 2 + 0.35).translate(tip.x - 0.025, tip.y - 0.012, tip.z), '#c6ced2'),
      paint(new THREE.TorusGeometry(0.042, 0.018, 5, 12).translate(top.x + l - 0.036, y, top.z), '#aab4ba'),
      // A bit of his rope is still on it.
      tube([at(l - 0.05, -0.01), at(l - 0.085, -0.08), at(l - 0.06, -0.17), at(l - 0.09, -0.24)], 0.015, '#a98a57', 10, 5),
    ];
  },
  /** Half a shell, white inside its rim. */
  coconut: (line, top, wide) => {
    const r = wide * 1.2;
    const tall = max(r * 0.78, top.y - line.reduce((m, p) => m + p.y, 0) / BINS + 0.05);
    const y = top.y + 0.035 - tall;
    const parts = [paint(new THREE.SphereGeometry(1, 16, 6, 0, 2 * PI, 0, PI / 2).scale(r, tall, r).translate(top.x, y, top.z), '#6b452a'), paint(new THREE.TorusGeometry(r - 0.004, 0.018, 5, 20).rotateX(PI / 2).translate(top.x, y, top.z), '#f2ead6')];
    // The three eyes every coconut has, and its hair.
    for (const a of [-0.5, 0.5, PI]) parts.push(paint(new THREE.SphereGeometry(0.024, 6, 4).translate(top.x + sin(a) * r * 0.42, y + tall * 0.9, top.z + cos(a) * r * 0.42), '#2b1a10'));
    for (let i = 0; i < 5; i++) { const a = i * 1.257; parts.push(paint(new THREE.ConeGeometry(0.012, 0.09, 4).rotateX(cos(a) * 0.6).rotateZ(-sin(a) * 0.6).translate(top.x + sin(a) * 0.03, y + tall + 0.03, top.z + cos(a) * 0.03), '#8a6238')); }
    return parts;
  },
  /** Out of the bush, with the bush. */
  leaves: (_, top, wide) => Array.from({ length: 11 }, (_, i) => {
    const [a, tall, lean] = [i * 2.4, i < 4 ? 0.27 : 0.17, i < 4 ? 0.09 : 0.2];
    const out = v(sin(a), 0, cos(a));
    const root = v(top.x, top.y - (i < 4 ? 0.01 : 0.03), top.z).addScaledVector(out, i < 4 ? 0.02 : wide * 0.6);
    const p = (r: number, up: number) => root.clone().addScaledVector(out, r).setY(root.y + up);
    return blade([p(0, 0), p(lean * 0.3, tall * 0.55), p(lean, tall * 0.95), p(lean * 1.6, tall)], v(cos(a), 0, -sin(a)), (t) => 0.006 + 0.05 * sin(PI * min(1, t * 0.92 + 0.08)), 0.01, i % 3 ? '#5f8a35' : '#86a944', '#4c7030');
  }).flat(),
};

const made = new WeakMap<THREE.BufferGeometry, Map<Thing, THREE.BufferGeometry>>();
/** To sit on the head bone of this body, whose joint is at `joint`. No shader and no shadow of its own. */
export function makeThing(thing: Thing, body: THREE.BufferGeometry, neck: number, joint: THREE.Vector3): THREE.Mesh {
  let all = made.get(body);
  if (!all) made.set(body, (all = new Map()));
  let shape = all.get(thing);
  if (!shape) {
    const { line, top } = round(body, neck, SHARE, 0.004);
    all.set(thing, (shape = join(MAKE[thing](line, top, line.reduce((m, p) => m + hypot(p.x - top.x, p.z - top.z), 0) / BINS))));
    // Kept for the next match, like the body itself.
    shape.userData.keep = true;
  }
  const mesh = new THREE.Mesh(shape, surface);
  mesh.position.copy(joint).negate();
  mesh.receiveShadow = true;
  mesh.name = thing;
  return mesh;
}
