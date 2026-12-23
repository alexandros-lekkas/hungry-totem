/**
 * Looks at your own arms in every frame, without a browser or a graphics card, for folds, holes and ends that show:
 *   ~/.local/share/totem-climb/cpu-turn node tools/arms.mjs [out dir] [0 clown ...]
 * One line per character and movement: the widest angle between neighbouring triangles of the skin in view, how many are
 * over 30 degrees, edges without a neighbour, pixels that show the inside, and frames where the arm's far end is in the picture.
 * Every fourth frame is also drawn, as <out dir>/<who>-<movement>-<frame>.ppm.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { inflateRawSync } from 'node:zlib';
import { createServer } from 'vite';

const blank = new Proxy({}, { get: () => () => ({ data: [], addColorStop() {} }), set: () => true });
globalThis.document ??= { createElement: () => ({ getContext: (k) => (k === '2d' ? blank : null), style: {} }), createElementNS: () => ({}), addEventListener() {} };
globalThis.window ??= globalThis;
globalThis.addEventListener ??= () => {};
globalThis.location ??= { search: '', href: 'http://x/' };
globalThis.matchMedia ??= () => ({ matches: false, addEventListener() {} });
globalThis.localStorage ??= { getItem: () => null, setItem() {} };
globalThis.fetch = async (path) => (/hands/.test(path) ? new Response(readFileSync(`.${String(path).split('?')[0]}`)) : new Promise(() => {}));

const [out = '/tmp/arms', ...who] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const server = await createServer({ configFile: false, server: { middlewareMode: true, watch: null, hmr: false, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true, include: [] } });
const load = (path) => server.ssrLoadModule(path);
const THREE = await load('three');
const [{ unpack }, { outfitFor }, { proportion }, { FirstPerson }, { Motion }] = await Promise.all(['pack', 'mould', 'outfits', 'firstperson', 'motion'].map((n) => load(`/src/render/${n}.ts`)));
const [W, H, DT] = [960, 540, 1 / 60];
const vec = (a, i) => new THREE.Vector3().fromBufferAttribute(a, i);

function body(key) {
  const all = unpack(new Uint8Array(inflateRawSync(readFileSync(`src/people/${key}.bin`))));
  const geometry = (m) => {
    if (!m) return undefined;
    const g = new THREE.BufferGeometry();
    for (const [n, wide] of [['position', 3], ['normal', 3], ['color', 4], ['uv', 2], ['skinIndex', 4], ['skinWeight', 4]]) if (m[n]) g.setAttribute(n, new THREE.BufferAttribute(m[n], wide));
    return g.setIndex(new THREE.BufferAttribute(m.index, 1));
  };
  const outfit = outfitFor(key);
  const { frame } = outfit;
  const at = (v) => proportion(outfit, v, false);
  const joints = Object.fromEntries(['hip', 'knee', 'ankle', 'shoulder', 'elbow', 'hand'].map((n) => [n, at(frame[n])]));
  return { geometry: geometry(all.body), weapon: geometry(all.weapon), outfit, frame: { ...joints, waist: at([0, frame.waist, 0])[1], neck: at([0, frame.neck, 0])[1] } };
}

/** A small painter: nearest surface wins. The inside of a surface comes out pink and is counted. */
class Picture {
  color = new Float32Array(W * H * 3).fill(0.12);
  depth = new Float32Array(W * H).fill(Infinity);
  inside = new Uint8Array(W * H);
  draw(mesh, cam) {
    const g = mesh.geometry;
    const [P, N, C] = ['position', 'normal', 'color'].map((n) => g.getAttribute(n));
    const see = new THREE.Matrix4().multiplyMatrices(cam.matrixWorldInverse, mesh.matrixWorld);
    const turn = new THREE.Matrix3().getNormalMatrix(see);
    const spots = [];
    const light = [];
    for (let i = 0; i < P.count; i++) {
      const v = vec(P, i).applyMatrix4(see);
      const z = -v.z;
      v.applyMatrix4(cam.projectionMatrix);
      spots.push([(v.x * 0.5 + 0.5) * W, (0.5 - v.y * 0.5) * H, z]);
      light.push(0.25 + 0.75 * Math.max(0, vec(N, i).applyMatrix3(turn).normalize().dot(LIGHT) * 0.75 + 0.25));
    }
    const end = Math.min(g.index.count, g.drawRange.count);
    for (let t = 0; t < end; t += 3) {
      const I = [0, 1, 2].map((k) => g.index.getX(t + k));
      const [p, q, r] = I.map((i) => spots[i]);
      if (p[2] < 0.06 || q[2] < 0.06 || r[2] < 0.06) continue;
      const area = (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
      if (!area) continue;
      const span = (k, most) => [Math.max(0, Math.floor(Math.min(p[k], q[k], r[k]))), Math.min(most - 1, Math.ceil(Math.max(p[k], q[k], r[k])))];
      const [[x0, x1], [y0, y1]] = [span(0, W), span(1, H)];
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const u = ((q[0] - x) * (r[1] - y) - (q[1] - y) * (r[0] - x)) / area;
        const w = ((r[0] - x) * (p[1] - y) - (r[1] - y) * (p[0] - x)) / area;
        const s = 1 - u - w;
        if (u < 0 || w < 0 || s < 0) continue;
        const z = 1 / (u / p[2] + w / q[2] + s / r[2]);
        const at = y * W + x;
        if (z >= this.depth[at]) continue;
        this.depth[at] = z;
        this.inside[at] = area > 0 ? 1 : 0;
        const l = u * light[I[0]] + w * light[I[1]] + s * light[I[2]];
        for (let k = 0; k < 3; k++) this.color[at * 3 + k] = area > 0 ? +(k !== 1) : (u * C.getComponent(I[0], k) + w * C.getComponent(I[1], k) + s * C.getComponent(I[2], k)) * Math.sqrt(l);
      }
    }
  }
  save(path) { writeFileSync(path, Buffer.concat([Buffer.from(`P6 ${W} ${H} 255\n`), Buffer.from(Uint8ClampedArray.from(this.color, (v) => v * 255))])); }
}
const LIGHT = new THREE.Vector3(0.5, 0.8, 0.6).normalize();

/** The arms never bend, so their shape has to be measured only once. */
function shapeOf(parts) {
  let [widest, sharp, open] = [0, 0, 0];
  for (const { geometry: g } of parts) {
    const P = g.getAttribute('position');
    g.computeBoundingBox();
    const far = g.boundingBox.min.z * 0.8;
    const edges = new Map();
    const id = (v) => v.toArray().map((n) => Math.round(n * 1e5)).join();
    for (let t = 0; t < g.index.count; t += 3) {
      const v = [0, 1, 2].map((k) => vec(P, g.index.getX(t + k)));
      const n = v[1].clone().sub(v[0]).cross(v[2].clone().sub(v[0]));
      if (n.length() < 1e-9) continue;
      n.normalize();
      v.forEach((a, k) => {
        const b = v[(k + 1) % 3];
        const name = [id(a), id(b)].sort().join('|');
        const other = edges.get(name);
        if (!other) { edges.set(name, { n, count: 1 }); return; }
        other.count++;
        // The far end is never seen, and a speck shows nothing.
        if (a.z < far || a.distanceTo(b) < 2e-4) return;
        const angle = THREE.MathUtils.radToDeg(n.angleTo(other.n));
        widest = Math.max(widest, angle);
        if (angle > 30) sharp++;
      });
    }
    for (const e of edges.values()) if (e.count === 1) open++;
  }
  return `widest angle ${widest.toFixed(0)}, over 30: ${sharp}, open edges ${open}`;
}

for (const key of who.length ? who : ['0', '1', '2', '3', '4', '5', '6', '7', 'fisherman', 'hermit', 'clown']) {
  const made = body(key);
  const big = key.length > 1;
  for (const what of big ? ['swim', 'blow'] : ['swim', 'float', 'punch']) {
    const swims = what === 'swim' || what === 'float';
    const person = new THREE.Group();
    person.scale.setScalar(big ? 1.6 : 1);
    const weapon = made.weapon && new THREE.Mesh(made.weapon, new THREE.MeshBasicMaterial());
    if (weapon) person.add(weapon);
    const eyes = new FirstPerson(key, weapon, { key, geometry: made.geometry, material: new THREE.MeshBasicMaterial(), ready: true, outfit: made.outfit });
    person.add(eyes.root);
    const m = new Motion(made.frame, key, big ? 1.6 : 1);
    m.fist = 0;
    const cam = new THREE.PerspectiveCamera(72, W / H, 0.06, 100);
    cam.position.set(0, big ? 2.3 : 1.5, 0.3);
    cam.rotation.y = Math.PI;
    cam.updateMatrixWorld(true);
    const p = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, aim: 0, speed: what === 'swim' ? 2.4 : 0, status: 'up', limp: 0, carry: -1, grip: -1, lantern: true, food: 0, stun: 0, windup: 0, hold: 0, grounded: true, pose: swims ? 5 : 0, role: big ? 'killer' : 'survivor', swings: 0 };
    let time = 0;
    const go = () => {
      time += DT; m.punch += DT; m.strike += DT; m.cast = 9;
      if (swims) m.cyc = (m.cyc + DT * (what === 'swim' ? 1.25 : 0.75)) % 1;
      eyes.update(p, m, person, cam, DT, time, 'coconut');
    };
    go();
    while (!eyes.arms?.parts[3].geometry.index) { await new Promise((done) => setTimeout(done, 50)); go(); }
    for (let i = 0; i < 60; i++) go();
    if (what === 'punch') m.punch = 0;
    let [frames, inside, ends] = [0, 0, 0];
    for (let f = 1; f <= (what === 'punch' ? 17 : what === 'blow' ? 62 : 48); f++) {
      if (what === 'blow') {
        const t = f * DT - 0.32;
        if (t < 0) { p.windup = -t; m.strike = 9; } else if (p.windup > 0 || m.strike > 5) { p.windup = 0; m.strike = t; }
      }
      go();
      person.updateMatrixWorld(true);
      const shown = eyes.arms.parts.filter((q) => q.visible).flatMap((q) => [q, ...q.children.filter((c) => c.visible)]);
      if (!shown.length) continue;
      frames++;
      const picture = new Picture();
      shown.forEach((q) => picture.draw(q, cam));
      inside += picture.inside.reduce((a, b) => a + b, 0);
      for (const q of shown) {
        q.geometry.computeBoundingBox();
        const v = new THREE.Vector3(0, 0, q.geometry.boundingBox.min.z).applyMatrix4(q.matrixWorld).project(cam);
        if (eyes.arms.parts.includes(q) && v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1) ends++;
      }
      if (f % 4) continue;
      if (weapon?.visible) picture.draw(weapon, cam);
      picture.save(`${out}/${key}-${what}-${String(f).padStart(2, '0')}.ppm`);
    }
    console.log(key.padEnd(10), what.padEnd(6), `${frames} frames, ${shapeOf(eyes.arms.parts)}, inside ${inside} px, far end in view ${ends}`);
  }
}
await server.close();
