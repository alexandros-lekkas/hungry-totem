/** Poses the game's own people and things at film detail and hands them to Blender as glb. Run by art/make.mjs. */
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { Person, bodiesReady, makeBody } from '../src/render/person';
import { ARM, CHEST, FOOT, FORE, HEAD, HIPS, SHIN, THIGH } from '../src/render/mould';
import { makeItem } from '../src/render/models';
import { above, both, brick, cut, drum, egg, grow, join, limb, melt, mirror, orb, put, ring, sculpt, type Shape, type V } from '../src/render/sculpt';

interface Stance {
  key: string;
  lean?: number; roll?: number; twist?: number; low?: number;
  /** Turn, nod and tilt of the head. */
  head?: V;
  /** Left and right hand, in metres from the middle of the chest's joint. x is always outwards. */
  left?: V; right?: V;
  /** Feet moved from where they stand. */
  feet?: [V, V];
  /** The weapon: moved from the right hand, and turned. */
  weapon?: { at: V; turn: V };
  /** Which way elbows point. */
  elbow?: V;
}

/** Everyone in the pictures. */
const CAST: Record<string, Stance> = {
  // Held-up lantern, looking off to the side: did you hear that?
  camper: { key: '6', twist: -0.15, head: [0.35, -0.05, 0.05], right: [0.3, 0.13, 0.42], left: [0.36, -0.2, 0.08], feet: [[0.03, 0, 0.03], [0.02, 0, -0.05]] },
  camper_back: { key: '6', twist: 0.2, head: [-0.5, 0, 0], right: [0.3, 0.13, 0.42], left: [0.36, -0.2, 0.08] },
  dad: { key: '4', lean: -0.06, head: [-0.3, -0.05, -0.08], right: [0.13, 0.17, 0.3], left: [0.13, 0.2, 0.28], feet: [[-0.01, 0, 0.02], [-0.01, 0, 0]] },
  grandma: { key: '5', lean: 0.05, twist: 0.2, head: [0.25, 0.02, 0.1], right: [0.34, -0.26, 0.1], left: [0.2, 0.05, 0.36] },
  fisher: { key: '7', twist: 0.15, head: [0.45, 0.03, -0.04], right: [0.36, -0.24, 0.12], left: [0.36, -0.22, 0.1] },
  tourist: { key: '2', lean: -0.05, head: [0.2, -0.12, 0.08], right: [0.12, 0.13, 0.3], left: [0.36, -0.2, 0.12] },
  lifeguard: { key: '3', twist: -0.1, head: [-0.25, 0, 0.04], right: [0.36, -0.22, 0.1], left: [0.34, -0.2, 0.16] },
  jogger: { key: '0', twist: 0.1, head: [-0.2, -0.03, 0], right: [0.35, -0.22, 0.12], left: [0.35, -0.2, 0.1] },
  // Something behind the back, and a look over the shoulder.
  traitor: { key: '4', lean: 0.02, twist: -0.35, head: [1.12, 0.04, -0.06], right: [0.02, -0.17, -0.3], left: [0.1, -0.22, -0.3], elbow: [1.2, 0.1, -0.2] },
  fisherman: { key: 'fisherman', lean: 0.13, twist: -0.12, head: [0.08, 0.14, 0.06], right: [0.62, -0.12, 0.3], left: [0.6, -0.22, 0.36], feet: [[0.05, 0, 0.14], [0.05, 0, -0.08]], weapon: { at: [0, -0.05, 0], turn: [-0.35, -0.5, 0.2] } },
  clown: { key: 'clown', lean: 0.05, twist: 0.1, head: [-0.1, 0.1, 0.24], right: [0.3, 0.04, 0.34], left: [0.12, -0.3, 0.4], feet: [[0.06, 0, 0.06], [0.05, 0, -0.04]] },
  hermit: { key: 'hermit', lean: 0.1, twist: -0.1, head: [0.06, 0.1, -0.05], right: [0.4, 0.2, 0.2], left: [0.62, -0.2, 0.34], feet: [[0.05, 0, 0.1], [0.05, 0, -0.06]], weapon: { at: [0, 0, 0], turn: [-1.05, 0.5, 0] } },
};

const vec = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const turnOf = (x: number, y: number, z: number) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'YXZ'));

function posed(s: Stance): THREE.Group {
  const killer = Number.isNaN(Number(s.key));
  const person = new Person(makeBody(s.key, FINE), killer);
  // The game keeps these to itself; here they are moved by hand.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const p = person as any;
  const f = p.f;
  const side = (v: V, i: number) => vec(i ? -v[0] : v[0], v[1], v[2]);
  const tilt = turnOf(s.lean ?? 0, 0, s.roll ?? 0);
  const hips = vec(0, f.waist - 0.06 - (s.low ?? 0), 0);
  p.set(HIPS, hips, tilt.clone().multiply(turnOf(0, -(s.twist ?? 0) * 0.3, 0)));
  const chestQ = tilt.clone().multiply(turnOf((s.lean ?? 0) * 0.6, s.twist ?? 0, 0));
  const chest = vec(0, 0.12, 0).applyQuaternion(tilt).add(hips);
  p.set(CHEST, chest, chestQ);
  const neck = vec(0, f.neck - f.waist - 0.06, 0).applyQuaternion(chestQ).add(chest);
  const [yaw, nod, cock] = s.head ?? [0, 0, 0];
  p.set(HEAD, neck, turnOf(nod, yaw, cock));
  for (const i of [0, 1]) {
    const sign = i ? -1 : 1;
    const hip = side(f.hip, i).sub(p.rest[HIPS]).applyQuaternion(tilt).add(hips);
    const foot = side(f.ankle, i).add(side(s.feet?.[i] ?? [0, 0, 0], i));
    const at = p.bend(THIGH + i, SHIN + i, hip, foot, vec(sign * 0.2, 0, 1));
    p.set(FOOT + i, at, turnOf(0, sign * (killer ? 0.35 : 0.2), 0));
    const shoulder = side(f.shoulder, i).sub(p.rest[CHEST]).applyQuaternion(chestQ).add(chest);
    const want = (i ? s.right : s.left) ?? [0.36, -0.24, 0.08];
    const hand = vec(sign * want[0], want[1] + f.shoulder[1] - f.waist - 0.06, want[2]).applyQuaternion(chestQ).add(chest);
    const e = s.elbow ?? [0.6, -0.45, -0.75];
    const tip = p.bend(ARM + i, FORE + i, shoulder, hand, vec(sign * e[0], e[1], e[2]).applyQuaternion(chestQ));
    const mark = new THREE.Object3D();
    mark.name = i ? 'right' : 'left';
    mark.position.copy(tip);
    p.root.add(mark);
    p.hands[i].at.copy(tip);
  }
  if (p.weapon) {
    if (s.weapon) {
      p.weapon.position.copy(p.hands[1].at).add(vec(...s.weapon.at));
      p.weapon.quaternion.copy(turnOf(...s.weapon.turn));
    } else {
      const along = p.hands[1].at.clone().sub(p.hands[0].at).normalize();
      p.weapon.quaternion.setFromUnitVectors(vec(0, 0, 1), along);
      p.weapon.position.copy(p.hands[1].at).addScaledVector(along, -0.06);
    }
  }
  p.root.visible = true;
  p.root.updateMatrixWorld(true);
  p.mesh.skeleton.update();
  const out = new THREE.Group();
  const g = p.mesh.geometry.clone();
  const v = vec();
  for (let i = 0; i < g.attributes.position.count; i++) {
    p.mesh.getVertexPosition(i, v).applyMatrix4(p.mesh.matrixWorld);
    g.attributes.position.setXYZ(i, v.x, v.y, v.z);
  }
  g.deleteAttribute('skinIndex');
  g.deleteAttribute('skinWeight');
  g.deleteAttribute('normal');
  out.add(plain(g, killer ? 'cloth' : 'person', p.mesh.material.map));
  if (p.weapon) out.add(plain(p.weapon.geometry.clone().applyMatrix4(p.weapon.matrixWorld), 'weapon'));
  for (const eye of p.eyes.children) out.add(plain(eye.geometry.clone().applyMatrix4(eye.matrixWorld), killer ? 'glow' : 'eye'));
  for (const c of p.root.children) if (c.name === 'left' || c.name === 'right') {
    const m = new THREE.Object3D();
    m.name = c.name;
    c.getWorldPosition(m.position);
    out.add(m);
  }
  return out;
}

/** What a surface is made of travels beside its colour, because pictures of colours stop at 1. */
function plain(g: THREE.BufferGeometry, name: string, map: THREE.Texture | null = null): THREE.Mesh {
  const c = g.attributes.color;
  if (c) {
    const rgb = new Float32Array(c.count * 3);
    const worn = new Float32Array(c.count);
    for (let i = 0; i < c.count; i++) {
      rgb.set([c.getX(i), c.getY(i), c.getZ(i)], i * 3);
      worn[i] = c.itemSize > 3 ? c.getW(i) : 0;
    }
    g.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
    g.setAttribute('_worn', new THREE.BufferAttribute(worn, 1));
  }
  const material = new THREE.MeshStandardMaterial({ map, vertexColors: !!c });
  material.name = name;
  const mesh = new THREE.Mesh(g, material);
  mesh.name = name;
  return mesh;
}

// --- Things only the pictures have ---------------------------------------------------------------------------

const wobble = (a: Shape, deep: number, size: number): Shape => grow(a, (x, y, z) =>
  deep * (Math.sin(x * size + y * 1.7) * Math.sin(y * size * 1.1 + z) * Math.sin(z * size * 0.9 + x * 2) + 0.5 * Math.sin(x * size * 2.3 + 1) * Math.sin(y * size * 2.1) * Math.sin(z * size * 2.2 + 2)));
const rand = (i: number) => { const s = Math.sin(i * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };

/** The hungry one, two units tall, as on the concept: a stack of worn blocks with sunken eyes. */
function totem(): THREE.Group {
  const body = melt(0.06, brick([0, 0.95, 0], [0.62, 0.62, 0.52], 0.17), brick([0, 1.42, 0.03], [0.66, 0.15, 0.57], 0.12), brick([0, 1.62, -0.02], [0.5, 0.12, 0.43], 0.11));
  const jaw = brick([0, 0.4, 0.06], [0.66, 0.2, 0.58], 0.12);
  const plinth = brick([0, 0.1, 0.03], [0.86, 0.17, 0.76], 0.1);
  const nose = melt(0.05, limb([0, 1.24, 0.5], [0, 0.98, 0.63], 0.07, 0.115), mirror(orb([0.09, 0.95, 0.6], 0.075)));
  const brow = mirror(limb([0.1, 1.34, 0.54], [0.5, 1.4, 0.46], 0.09, 0.075));
  const cheek = mirror(egg([0.42, 0.94, 0.45], [0.17, 0.12, 0.13]));
  const socket = mirror(egg([0.3, 1.17, 0.56], [0.17, 0.145, 0.24]));
  const inner = mirror(egg([0.3, 1.17, 0.42], [0.13, 0.11, 0.2]));
  // Corners pulled down: it is never full.
  const mouth: Shape = (x, y, z) => brick([0, 0.68, 0.5], [0.4, 0.115, 0.4], 0.09)(x, y + x * x * 0.75 - 0.03, z) * 0.85;
  const lips: Shape = (x, y, z) => brick([0, 0.68, 0.5], [0.46, 0.175, 0.13], 0.11)(x, y + x * x * 0.75 - 0.03, z) * 0.85;
  const ears = mirror(melt(0.03, brick([0.66, 1.08, -0.02], [0.09, 0.24, 0.16], 0.06), brick([0.69, 0.82, 0], [0.07, 0.08, 0.1], 0.05)));
  const whole = cut(cut(melt(0.05, body, jaw, nose, brow, cheek, lips, ears), socket), mouth);
  // Joints between the blocks it is built from, and a few cracks.
  const groove = (d: number, w: number) => Math.max(0, 1 - Math.abs(d) / w) ** 1.5;
  const joints: Shape = (x, y, z) => {
    const back = z < 0.44 || Math.abs(x) > 0.52 ? 1 : 0;
    const rows = [0.56, 0.93, 1.29, 1.53].reduce((d, h, i) => Math.max(d, groove(y - h - 0.012 * Math.sin(x * 9 + i) - 0.008 * Math.sin(z * 11), 0.022)), 0);
    const row = y < 0.56 ? 0 : y < 0.93 ? 1 : y < 1.29 ? 2 : y < 1.53 ? 3 : 4;
    const ups = [[-0.3, 0.34], [-0.58, 0.1, 0.6], [-0.6, 0.62], [-0.32, 0.02, 0.36], [-0.12, 0.2]][row].reduce((d, k) => Math.max(d, groove(x - k - 0.014 * Math.sin(y * 13), 0.02)), 0);
    const sides = [-0.12, 0.2, -0.05, 0.14, 0][row];
    return Math.max(rows * Math.max(back, 0.55), Math.abs(z) > 0.4 ? ups * Math.max(back, 0.5) : 0, Math.abs(x) > 0.5 ? groove(z - sides, 0.02) : 0);
  };
  const cracks: Shape = (x, y, z) => (z < 0.2 ? 0 : [[0.18, 1.5, 0.5, 0.17], [-0.44, 0.86, -0.4, 0.15], [0.46, 0.74, 0.8, 0.14], [-0.1, 1.42, -0.9, 0.12], [-0.3, 0.42, 0.6, 0.13]].reduce((d, [cx, cy, s, l]) => {
    const t = (y - cy) / l;
    return Math.abs(t) > 1 ? d : Math.max(d, groove(x - cx - s * (y - cy) - 0.02 * Math.sin(y * 60), 0.013 * (1 - Math.abs(t)) + 0.002));
  }, 0));
  const chips = join(...Array.from({ length: 16 }, (_, i) => orb([(rand(i) - 0.5) * 1.5, 0.3 + rand(i + 30) * 1.35, 0.35 + rand(i + 60) * 0.35], 0.03 + rand(i + 90) * 0.035)));
  const stone = grow(wobble(whole, 0.014, 6), (x, y, z) => -0.024 * joints(x, y, z) - 0.02 * cracks(x, y, z) - 0.012 * Math.max(0, Math.min(1, -chips(x, y, z) * 40)));
  const under = grow(plinth, (x, y, z) => -0.022 * Math.max(groove(x - 0.33, 0.02), groove(x + 0.36, 0.02), groove(z - 0.1, 0.02)));
  const teeth = join(...[-0.3, -0.155, 0.0, 0.15, 0.3].map((x, i) => put(brick([0, 0, 0], [0.058 + rand(i) * 0.012, 0.075 + (i % 2) * 0.012, 0.045], 0.03), [x, 0.765 - x * x * 0.75 - (i % 2) * 0.012, 0.5 - Math.abs(x) * 0.12], [0, x * 0.5, (rand(i + 4) - 0.5) * 0.18])),
    ...[-0.24, 0.08, 0.23].map((x, i) => put(brick([0, 0, 0], [0.05, 0.05, 0.045], 0.028), [x, 0.615 - x * x * 0.75, 0.49 - Math.abs(x) * 0.12], [0, x * 0.5, (rand(i + 14) - 0.5) * 0.25])));
  // Moss lies on every ledge in thick cushions and hangs over the edges.
  const hang = (n: number, rx: number, rz: number, y: number, long: number, seed: number): Shape[] => Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2 + rand(i + seed) * 0.2;
    // A rounded square, like the stone it lies on.
    const k = 1 / (Math.abs(Math.sin(a)) ** 5 + Math.abs(Math.cos(a)) ** 5) ** 0.2;
    const p: V = [Math.sin(a) * rx * k, y, Math.cos(a) * rz * k];
    const front = Math.cos(a) > 0.6 && Math.abs(p[0]) < 0.45 ? 0.45 : 1;
    const l = long * (0.25 + 0.95 * rand(i * 3 + seed) ** 1.6) * front;
    return limb(p, [p[0] * 1.03, y - l, p[2] * 1.03], 0.052 + rand(i) * 0.03, 0.014);
  });
  const crown = melt(0.07, both(grow(melt(0.06, brick([0, 1.42, 0.03], [0.66, 0.15, 0.57], 0.12), brick([0, 1.62, -0.02], [0.5, 0.12, 0.43], 0.11)), 0.045), (x, y, z) => 1.475 - y + 0.05 * Math.sin(x * 7) * Math.sin(z * 6)), ...Array.from({ length: 24 }, (_, i) => egg([Math.sin(i * 2.4) * 0.42 * Math.sqrt(rand(i + 2)), 1.7 + 0.03 * rand(i), Math.cos(i * 2.4) * 0.36 * Math.sqrt(rand(i + 7))], [0.11 + rand(i) * 0.08, 0.06 + rand(i + 1) * 0.045, 0.11 + rand(i + 3) * 0.08])));
  const shelf = mirror(melt(0.05, ...Array.from({ length: 7 }, (_, i) => egg([0.6 + rand(i) * 0.2, 0.25 + rand(i + 1) * 0.04, 0.62 - i * 0.18], [0.15, 0.055, 0.14]))));
  const tufts = melt(0.03, ...Array.from({ length: 13 }, (_, i) => {
    const [x, y, z] = [[-0.5, 1.45, 0.47], [0.52, 1.44, 0.45], [0.02, 1.33, 0.56], [-0.42, 1.0, 0.55], [-0.66, 1.3, 0.1], [0.7, 1.32, 0.05], [0.56, 0.58, 0.55], [-0.6, 0.58, 0.52], [-0.45, 0.585, 0.6], [0.66, 0.57, 0.3], [-0.7, 0.57, 0.2], [0.34, 0.285, 0.76], [-0.36, 0.28, 0.76]][i];
    return egg([x, y, z], [0.12 + rand(i) * 0.06, 0.035, 0.07]);
  }));
  const fuzz = (s: Shape) => grow(wobble(s, 0.016, 17), (x, y, z) => 0.008 * Math.sin(x * 47 + z * 13) * Math.sin(y * 43) * Math.sin(z * 51 + y * 9));
  const g = sculpt([
    { color: '#8d7f7c', worn: 6, shape: stone, shade: (x, y, z) => 1 - 0.6 * joints(x, y, z) - 0.55 * cracks(x, y, z) },
    { color: '#7d716f', worn: 6, shape: wobble(under, 0.014, 6) },
    { color: '#d9cba4', worn: 0, shape: teeth },
    { color: '#1b1512', worn: 0, shape: both(mouth, (_x, _y, z) => z - 0.3) },
    { color: '#5f6f2c', worn: 7, shape: fuzz(melt(0.035, crown, ...hang(46, 0.67, 0.6, 1.5, 0.52, 3))) },
    { color: '#566628', worn: 7, shape: fuzz(melt(0.035, shelf, tufts, ...hang(30, 0.87, 0.78, 0.25, 0.16, 40))) },
  ], [-1.05, -0.12, -0.95], [1.05, 1.95, 1.05], FINE * 1.1, 0.16);
  const out = new THREE.Group();
  out.add(plain(g, 'stone'));
  // Two coals deep in the sockets.
  for (const x of [-0.3, 0.3]) out.add(plain(new THREE.SphereGeometry(0.062, 32, 20).scale(1, 1.12, 0.6).translate(x, 1.165, 0.385), 'spirit'));
  void inner;
  return out;
}

/** A storm lantern, hanging from its ring at the origin. */
function lantern(): THREE.Group {
  const out = new THREE.Group();
  const iron = join(
    ring([0, -0.2, 0], 0.075, 0.012), drum([0, -0.235, 0], 0.03, 0.105, 0.05, 1, 0.012), drum([0, -0.275, 0], 0.014, 0.12, 0.118, 1, 0.01), drum([0, -0.185, 0], 0.025, 0.045, 0.036, 1, 0.01),
    drum([0, -0.49, 0], 0.022, 0.125, 0.115, 1, 0.012), drum([0, -0.525, 0], 0.016, 0.105, 0.125, 1, 0.01),
    ...[0.4, 1.97, 3.54, 5.11].map((a) => limb([Math.sin(a) * 0.1, -0.27, Math.cos(a) * 0.1], [Math.sin(a) * 0.106, -0.49, Math.cos(a) * 0.106], 0.0085)),
    put(both(ring([0, 0, 0], 0.1, 0.009), (_x, _y, z) => z), [0, -0.2, 0], [Math.PI / 2, 0, 0]),
  );
  out.add(plain(sculpt([{ color: '#5a4632', worn: 4, shape: iron }], [-0.2, -0.6, -0.2], [0.2, 0.05, 0.2], 0.0045, 0.02), 'iron'));
  out.add(plain(new THREE.CylinderGeometry(0.083, 0.088, 0.2, 40).translate(0, -0.38, 0), 'pane'));
  const flame = new THREE.SphereGeometry(0.036, 24, 24);
  const at = flame.attributes.position;
  for (let i = 0; i < at.count; i++) {
    const k = at.getY(i) / 0.036;
    const w = k > 0 ? 1 - k * 0.85 : 1;
    at.setXYZ(i, at.getX(i) * w, k > 0 ? at.getY(i) * 2.3 : at.getY(i), at.getZ(i) * w);
  }
  out.add(plain(flame.translate(0, -0.425, 0), 'flame'));
  return out;
}

const THINGS: Record<string, () => THREE.Object3D> = {
  totem, lantern,
  ...Object.fromEntries((['propeller', 'battery', 'fuel can', 'coconut'] as const).map((k) => [k.replace(' ', '_'), () => {
    const out = new THREE.Group();
    makeItem(k).traverse((m) => { if (m instanceof THREE.Mesh) out.add(plain(m.geometry.clone(), 'thing')); });
    return out;
  }])),
};

const q = new URLSearchParams(location.search);
const FINE = Number(q.get('fine') ?? 0.01);
export {};
Object.assign(window, {
  names: [...Object.keys(CAST), ...Object.keys(THINGS)],
  async make(name: string): Promise<string> {
    if (CAST[name]) {
      makeBody(CAST[name].key, FINE);
      while (!bodiesReady()) await new Promise((r) => setTimeout(r, 50));
    }
    const root = CAST[name] ? posed(CAST[name]) : THINGS[name]();
    const data = (await new GLTFExporter().parseAsync(root, { binary: true })) as ArrayBuffer;
    const url = URL.createObjectURL(new Blob([data]));
    return new Promise((done) => {
      const a = Object.assign(document.createElement('a'), { href: url, download: `${name}.glb` });
      a.click();
      done(name);
    });
  },
});
document.body.dataset.ready = '1';
