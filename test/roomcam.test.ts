/** The camera in rooms: walls between you and it are not drawn, and that shows nobody you could not have seen. */
import * as THREE from 'three';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { Eye } from '../src/render/camera';
import { CUTS, Cutter, isCut, proven, roomy, type Plane } from '../src/render/cut';
import type { Player, World } from '../src/sim/game';
import { Pose, canTouch } from '../src/sim/move';
import { LONG } from './play';
import { SPOTS, buildIsland, floorAt, landHeight, pierPoint, sizeFor, solidsAt, type Solid, type Spot } from '../src/sim/island';

const { abs, max, hypot, sin, cos, PI } = Math;
const flat = (o: Solid, x: number, z: number) => { const [dx, dz] = [x - o.x, z - o.z]; return o.r ? hypot(dx, dz) - o.r : max(abs(dx * o.cos - dz * o.sin) - o.hx, abs(dx * o.sin + dz * o.cos) - o.hz); };
const solid = (x: number, y: number, z: number, room = 0) => solidsAt(x, z).some((o) => !o.bounce && y > o.y0 - room && y < o.y1 + room && flat(o, x, z) < room);
const stand = (x: number, y: number, z: number, role = 'survivor') => ({ id: 0, x, y, z, vx: 0, vy: 0, vz: 0, yaw: 0, aim: 0, speed: 0, grounded: true, role, status: 'up', hiding: -1, limp: 0, pose: 0, emote: 0, heldBy: -1 }) as unknown as Player;
type P = [number, number, number];

/** Is there nothing between these two? `tall`: only walls count. A barrel is as tall as it stands out of the ground: a head shows above it. */
const line = (a: P, b: P, tall: boolean) => { for (let k = 0.04; k < 0.985; k += 0.02) { const [x, y, z] = [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]; if (solidsAt(x, z).some((o) => !o.bounce && (!tall || (o.y1 - (o.r ? max(o.y0, landHeight(o.x, o.z)) : o.y0) > 1.7 && (o.r || max(o.hx, o.hz)) > 0.2)) && y > o.y0 && y < o.y1 && flat(o, x, z) < 0)) return false; } return true; };

/** Is there no wall between these two? Trunks, masts and single pillars are none. */
const sameSide = (a: P, b: P) => { for (let k = 0.04; k < 0.985; k += 0.02) { const [x, y, z] = [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]; if (solidsAt(x, z).some((o) => !o.bounce && !o.r && o.y1 - o.y0 > 1.7 && max(o.hx, o.hz) > 0.2 && !(abs(o.hx - o.hz) < 0.05 && o.hx < 0.7) && y > o.y0 && y < o.y1 && flat(o, x, z) < 0)) return false; } return true; };

/** Does the dark frame of a cut stand between these two, drawn as cut.ts draws it? */
const framed = (cuts: Eye['cuts'], a: P, b: P) => cuts.some(({ normal: n, at: o, left, right, top, bottom, ends, high }) => {
  if (abs(n.y) > 0.7) return false;
  const side = (q: P) => (q[0] - o.x) * n.x + (q[1] - o.y) * n.y + (q[2] - o.z) * n.z;
  const [s, e] = [side(a), side(b)];
  if (s * e > 0) return false;
  const [x, y, z] = [0, 1, 2].map((j) => a[j] + ((b[j] - a[j]) * s) / (s - e));
  const u = (x - o.x) * n.z - (z - o.z) * n.x;
  return y - o.y < high && u > -ends[0] && u < ends[1] && (u > right || u < -left || y - o.y > top || y - o.y < -bottom);
});

/** Rooms with their size; huts say it only by their ceiling. */
const rooms = (): { s: Spot; x: number; z: number; w: number; d: number }[] => SPOTS.flatMap((s) => (s.rooms.length ? s.rooms : s.blocks.filter((b) => b.hy < 0.12 && b.hx > 2 && b.hz > 2 && b.y > 2.4).map((b) => ({ x: b.x, z: b.z, w: 2 * b.hx - 0.6, d: 2 * b.hz - 0.6 }))).map((r) => ({ s, ...r })));
const places = (role: string): P[] => rooms().flatMap(({ s, x, z, w, d }) => [-1, 0, 1].flatMap((u) => [-1, 0, 1].map((v): P => {
  const [a, b] = [x + u * (w / 2 - 0.6), z + v * (d / 2 - 0.6)];
  const [px, pz] = [s.x + a * cos(s.turn) + b * sin(s.turn), s.z - a * sin(s.turn) + b * cos(s.turn)];
  return [px, floorAt(px, pz, s.y + 0.6, 0.3).y, pz];
}))).filter(([x, y, z]) => (role === 'killer' ? [0.6, 1.4, 2.3] : [0.5, 1, 1.6]).every((h) => !solid(x, y + h, z, role === 'killer' ? 0.5 : 0.33))).filter((_, i) => LONG || i % 4 === 0);

/** In every door, half a step in and out of it, and outside before the walls. */
const doorsteps = (): P[] => SPOTS.flatMap((s) => [
  ...s.gaps.filter((g) => g.y0 < 0.4).flatMap((g) => [-0.8, 0, 0.8].map((off) => [g.x + (g.side ? off : 0), g.z + (g.side ? 0 : off), g.y0])),
  ...s.blocks.filter((b) => b.hy > 0.8 && max(b.hx, b.hz) > 0.9 && !b.turn).flatMap((b) => [-1, 1].map((w) => (b.hx > b.hz ? [b.x, b.z + w * (b.hz + 0.5), b.y - b.hy] : [b.x + w * (b.hx + 0.5), b.z, b.y - b.hy]))),
].map(([a, b, h]): P => { const [x, z] = [s.x + a * cos(s.turn) + b * sin(s.turn), s.z - a * sin(s.turn) + b * cos(s.turn)]; return [x, floorAt(x, z, s.y + h + 0.6, 0.3).y, z]; })).filter(([x, y, z]) => y > -0.3 && [0.5, 1, 1.6].every((h) => !solid(x, y + h, z, 0.33)));

describe.each(LONG ? [5, 7, 3, 4, 10] : [5])('rooms of island %i', (map) => {
  beforeAll(() => buildIsland(map, sizeFor(5)));
  const cam = new THREE.PerspectiveCamera(60, 16 / 9, 0.06, 150);
  const turn = (at: P, role: string, each: (eye: Eye, yaw: number, i: number, p: Player) => void) => {
    const eye = new Eye(cam);
    eye.begin();
    const p = stand(...at, role);
    const world = { players: [p], items: [] } as unknown as World;
    for (let i = -40; i < 120; i++) {
      const yaw = (max(0, i) / 120) * 2 * PI;
      eye.update(world, 0, { yaw, pitch: 0.1, first: false }, undefined, 0, 1 / 40, i / 40);
      cam.updateMatrixWorld();
      if (i >= 0) each(eye, yaw, i, p);
    }
  };

  it('turning on the spot, a survivor stays in the picture, nothing jumps and it is in nothing', () => {
    const role = 'survivor';
    let [frames, seen, far, quick, wall, full] = [0, 0, 0, 0, 0, 0];
    for (const at of places(role)) {
      let last: P | undefined;
      turn(at, role, (eye, yaw, _, p) => {
        const c = cam.position;
        const [dx, dy, dz] = [c.x - p.x, c.y - p.y, c.z - p.z];
        const rel: P = [dx * sin(yaw) + dz * cos(yaw), dy, dx * cos(yaw) - dz * sin(yaw)];
        if (last && hypot(rel[0] - last[0], rel[1] - last[1], rel[2] - last[2]) * 40 > 12) quick++;
        last = rel;
        frames++;
        if (!isCut(eye.cuts, c.x, c.y, c.z) && solid(c.x, c.y, c.z, 0.05)) throw new Error(`in a wall from ${at.map((r) => r.toFixed(2))}, turned ${yaw.toFixed(2)}`);
        const v = new THREE.Vector3(p.x, p.y + 1.5, p.z).project(cam);
        if (!eye.hidesMe(p) && !framed(eye.cuts, [c.x, c.y, c.z], [p.x, p.y + 1.2, p.z]) && v.z < 1 && abs(v.x) < 1 && abs(v.y) < 1) seen++;
        // How much of the picture is that wall, across the middle.
        let share = 0;
        for (let k = -4; k <= 4; k++) { const q = new THREE.Vector3(k / 4.5, 0, 0.5).unproject(cam).sub(c).setLength(25).add(c); if (framed(eye.cuts, [c.x, c.y, c.z], [q.x, q.y, q.z])) share += 1 / 9; }
        wall += share;
        if (share > 0.3) full++;
        if (hypot(dx, dz) > 1.1) far++;
      });
    }
    expect(frames).toBeGreaterThan(1000);
    expect(seen / frames).toBeGreaterThan(0.93);
    expect(far / frames).toBeGreaterThan(0.85);
    expect(quick / frames).toBeLessThan(0.01);
    expect(wall / frames).toBeLessThan(0.06);
    expect(full / frames).toBeLessThan(0.05);
  });

  it('shows nobody in another room or outside whom you could not have seen from your own', () => {
    let looked = 0;
    for (const at of [...places('survivor'), ...doorsteps().filter((_, i) => LONG || i % 5 === 0)]) turn(at, 'survivor', (eye, _, i, p) => {
      if (i % 6 || !eye.cuts.length) return;
      const c: P = [cam.position.x, cam.position.y, cam.position.z];
      const view = new THREE.Vector3();
      for (let k = 0; k < 10; k++) {
        const [a, d] = [k * 0.63 + 0.2, 2 + (k % 5) * 1.9];
        const q: P = [p.x + sin(a) * d, p.y + 1.2, p.z + cos(a) * d];
        view.set(...q).project(cam);
        if (abs(view.x) > 1 || abs(view.y) > 1 || view.z > 1 || isCut(eye.cuts, ...q) || solid(...q)) continue;
        // Where the look comes into what is drawn.
        let enter = 0;
        for (const { normal: n, at: o } of eye.cuts) { const [s, v] = [(c[0] - o.x) * n.x + (c[1] - o.y) * n.y + (c[2] - o.z) * n.z, (q[0] - c[0]) * n.x + (q[1] - c[1]) * n.y + (q[2] - c[2]) * n.z]; if (s < 0) enter = max(enter, -s / v); }
        const m: P = [0, 1, 2].map((j) => c[j] + (q[j] - c[j]) * (enter + 0.005)) as P;
        if (!enter) continue;
        const black = eye.cuts.some(({ normal: n, at: o, left, right, top, bottom, high }) => {
          if (abs(n.y) > 0.7 || abs((m[0] - o.x) * n.x + (m[1] - o.y) * n.y + (m[2] - o.z) * n.z) > 0.06) return false;
          const u = (m[0] - o.x) * n.z - (m[2] - o.z) * n.x, y = m[1] - o.y;
          return y < high && (u > right || u < -left || y > top || y < -bottom);
        });
        if (black || !line(m, q, false)) continue;
        looked++;
        // Past a trunk, a mast or a pillar any camera at your back sees somebody your head does not. But not through it.
        const [far, own] = [hypot(q[0] - p.x, q[2] - p.z), [p.x, p.y + 1.5, p.z] as P], beside = (w: number): P => [q[0] + ((q[2] - p.z) / far) * 0.25 * w, q[1], q[2] - ((q[0] - p.x) / far) * 0.25 * w];
        const past = () => sameSide(own, m) && (eye.shows(p, stand(q[0], p.y, q[2])) === false || [0, 1, -1].some((w) => line(own, beside(w), true) || line(c, beside(w), false)));
        if (!line(own, m, true) && !past()) throw new Error(`from ${p.x.toFixed(2)} ${p.z.toFixed(2)} at ${q.map((r) => r.toFixed(2))} through ${m.map((r) => r.toFixed(2))}`);
      }
    });
    expect(looked).toBeGreaterThan(30);
  });

  it('where no wall can be taken away the camera stays on this side of all of them', () => {
    const most = CUTS.most;
    CUTS.most = 0;
    try {
      for (const at of places('survivor')) turn(at, 'survivor', (eye, yaw) => {
        expect(eye.cuts.length).toBe(0);
        const { x, y, z } = cam.position;
        if (solid(x, y, z)) throw new Error(`in a wall from ${at.map((r) => r.toFixed(2))}, turned ${yaw.toFixed(2)}`);
      });
    } finally { CUTS.most = most; }
  });

  it('shows somebody else at a wall that is not drawn whole or not at all, and never whom your own head could not see', () => {
    let [whole, none] = [0, 0];
    for (const at of doorsteps().filter((_, i) => LONG || i % 8 === 0)) turn(at, 'survivor', (eye, _, i, p) => {
      if (i % 20 || !eye.cuts.length) return;
      for (const { normal: n, at: o } of eye.cuts) for (const u of [-1.5, -0.8, 0, 0.8, 1.5]) for (const off of [-0.2, -0.5, -0.9]) {
        const [x, z] = [o.x + n.x * off + n.z * u, o.z + n.z * off - n.x * u];
        if (solid(x, p.y + 1, z, 0.2)) continue;
        const shown = eye.shows(p, stand(x, p.y, z));
        // So near a wall the answer is always yes or no. A sloping roof is over a metre above them.
        if (shown === undefined && abs(n.y) > 0.5) continue;
        expect(shown).toBeDefined();
        if (shown) whole++; else none++;
        const far = hypot(x - p.x, z - p.z), side: P = [((z - p.z) / far) * 0.25, 0, ((p.x - x) / far) * 0.25];
        if (shown && !eye.cuts.every(({ normal: m, at: q }) => (x - q.x) * m.x + (p.y + 1 - q.y) * m.y + (z - q.z) * m.z >= 0)
          && ![0, 1, -1].some((w) => line([p.x, p.y + 1.4, p.z], [x + side[0] * w, p.y + 1, z + side[2] * w], true))) throw new Error(`seen through a wall from ${at.map((r) => r.toFixed(2))} at ${x.toFixed(2)} ${z.toFixed(2)}`);
      }
    });
    expect(whole).toBeGreaterThan(20);
    expect(none).toBeGreaterThan(20);
  });

  it('a killer whose blow could reach you never vanishes, as long as the lens is not in his flesh', () => {
    let [near, close] = [0, 0];
    for (const at of doorsteps().filter((_, i) => LONG || i % 16 === 0)) turn(at, 'survivor', (eye, _, i, p) => {
      if (i % 20) return;
      for (let a = 0; a < 6.2; a += 0.52) for (const d of [1, 2, 3]) {
        const k = stand(p.x + sin(a) * d, p.y, p.z + cos(a) * d, 'killer');
        if (solid(k.x, k.y + 1, k.z, 0.4) || !canTouch(k, p)) continue;
        if (eye.cuts.length) { near++; expect(eye.shows(p, k)).not.toBe(false); }
        if (eye.isIn(k)) close++;
        if (hypot(cam.position.x - k.x, cam.position.z - k.z) > 0.5) expect(eye.hides(p, k)).toBe(false);
      }
    });
    expect(near).toBeGreaterThan(20);
    expect(close).toBeGreaterThan(5);
  });

  it('beside the pier no deck is taken for a ceiling, and the sky stays', () => {
    let swims = 0;
    for (let out = 0; out <= 40; out += 4) for (const side of [-2.2, 2.2, 3]) {
      const q = pierPoint(out, side);
      if (landHeight(q.x, q.z) > -1) continue;
      const eye = new Eye(cam);
      eye.begin();
      const p = Object.assign(stand(q.x, -1.05, q.z), { pose: Pose.swim });
      for (let i = 0; i < 30; i++) {
        eye.update({ players: [p], items: [] } as unknown as World, 0, { yaw: i * 0.2, pitch: 0.1, first: false }, undefined, 0, 1 / 15, i / 15);
        expect(eye.cuts.length).toBe(0);
        swims++;
      }
    }
    expect(swims).toBeGreaterThan(100);
  });
});

/** A card that draws the four pixels of `proven`. `faults`: what it gets wrong. */
const card = (on: Set<number>, faults: { half?: number[]; full?: number[]; link?: boolean; error?: number; breaks?: string } = {}) => {
  const left = new Map<string, number>();
  const calls: Record<string, unknown> = {
    VERTEX_SHADER: 1, FRAGMENT_SHADER: 2, isEnabled: (k: number) => on.has(k), enable: (k: number) => on.add(k), disable: (k: number) => on.delete(k), getParameter: (k: unknown) => (k === 'MAX_VARYING_VECTORS' ? 31 : [0, 0, 1, 1]),
    getProgramParameter: () => faults.link ?? true, getError: () => (drew ? (faults.error ?? 0) : 0), drawArrays: () => { drew = true; },
    readPixels: (...a: unknown[]) => { const p = on.has(0x3000) ? (faults.half ?? [0, 0, 1, 1]) : (faults.full ?? [1, 1, 1, 1]); (a[6] as Uint8Array).set(p.flatMap((v) => [v * 255, v * 255, v * 255, 255])); },
  };
  let drew = false;
  const gl = new Proxy(calls, { get: (o, k: string) => {
    if (k === faults.breaks) return () => { throw new Error(k); };
    if (k in o) return o[k];
    if (/^[A-Z]/.test(k)) return k;
    return () => { const what = k.replace(/^(create|delete)/, ''); if (what !== k) left.set(what, (left.get(what) ?? 0) + (k.startsWith('create') ? 1 : -1)); return {}; };
  } });
  return { gl: gl as unknown as WebGL2RenderingContext, left };
};

it('takes walls away only where the card has drawn it right, and leaves nothing behind', () => {
  const ask = (faults?: Parameters<typeof card>[1]) => {
    const on = new Set<number>(), { gl, left } = card(on, faults), good = proven(gl);
    expect(on.has(0x3000)).toBe(false);
    if (!faults?.breaks) expect([...left.values()].every((n) => n === 0)).toBe(true);
    return good;
  };
  expect(ask()).toBe(true);
  for (const half of [[1, 1, 1, 1], [0, 0, 0, 0], [1, 1, 0, 0], [0, 1, 1, 1], [0, 0, 0.5, 1]]) expect(ask({ half })).toBe(false);
  expect(ask({ full: [0, 0, 1, 1] })).toBe(false);
  expect(ask({ link: false })).toBe(false);
  expect(ask({ error: 1282 })).toBe(false);
  for (const breaks of ['createProgram', 'linkProgram', 'drawArrays', 'readPixels', 'getError']) expect(ask({ breaks })).toBe(false);
  // Then no shader of the game is touched, and the camera is the one that keeps its walls.
  const { gl } = card(new Set(), { half: [1, 1, 1, 1] });
  vi.stubGlobal('location', { search: '?roomcam=1' });
  try {
    new Cutter({ getContext: () => gl } as unknown as THREE.WebGLRenderer);
    expect(CUTS.most).toBe(0);
    expect(Object.hasOwn(gl, 'shaderSource')).toBe(false);
  } finally { CUTS.most = 3; vi.unstubAllGlobals(); }
});

it('is off unless the address asks for it, also on a card that can', () => {
  const start = (search: string) => {
    const { gl } = card(new Set());
    vi.stubGlobal('location', { search });
    new Cutter({ getContext: () => gl, domElement: { addEventListener: () => {} }, shadowMap: { render: () => {} }, renderBufferDirect: () => {} } as unknown as THREE.WebGLRenderer);
    return [CUTS.most, Object.hasOwn(gl, 'shaderSource')];
  };
  try {
    for (const search of ['', '?test', '?roomcam', '?roomcam=0']) expect(start(search)).toEqual([0, false]);
    expect(start('?roomcam=1')).toEqual([3, true]);
  } finally { CUTS.most = 3; vi.unstubAllGlobals(); }
});

it('once it is on, leaves the walls standing on phones and on cards with little room, unless asked', () => {
  const has = (n: number) => ({ getParameter: () => n }) as unknown as WebGL2RenderingContext;
  expect([roomy(has(30), false, '', true), roomy(has(31), false, '?test', true)]).toEqual([true, true]);
  expect([roomy(has(29), false, '', true), roomy(has(15), false, '', true), roomy(has(31), true, '', true), roomy(has(31), true, '?roomcam=0', true)]).toEqual([false, false, false, false]);
  expect(roomy(has(15), true, '?roomcam=1')).toBe(true);
});

it('cuts the walls, but neither people nor their shadows', () => {
  const on = new Set<number>(), drawn: [string, number][] = [];
  const { gl } = card(on);
  const renderer = {
    getContext: () => gl, domElement: { addEventListener: () => {} }, shadowMap: { render: () => { renderer.renderBufferDirect(null, null, null, null, wall, null); } },
    renderBufferDirect: (..._a: unknown[]) => { drawn.push([(_a[4] as THREE.Object3D).name, on.size]); }, getClearAlpha: () => 1, getClearColor: () => {}, setClearColor: () => {},
  };
  const [wall, body, hat, away] = ['wall', 'body', 'hat', 'away'].map((name) => Object.assign(new THREE.Object3D(), { name }));
  body.add(hat);
  vi.stubGlobal('location', { search: '?roomcam=1' });
  const cutter = new Cutter(renderer as unknown as THREE.WebGLRenderer);
  vi.unstubAllGlobals();
  const plane: Plane = { normal: new THREE.Vector3(0, 0, 1), at: new THREE.Vector3(), left: 1, right: 1, top: 1, bottom: 1, ends: [9, 9], high: 9 };
  const scene = vi.fn(() => { renderer.shadowMap.render(); for (const o of [wall, body, hat, away]) renderer.renderBufferDirect(null, null, null, null, o, null); });
  cutter.draw([plane, plane], new THREE.PerspectiveCamera(), scene, [body]);
  expect(drawn).toEqual([['wall', 0], ['wall', 2], ['body', 0], ['hat', 0], ['away', 2]]);
  expect(on.size).toBe(0);
  drawn.length = 0;
  cutter.draw([], new THREE.PerspectiveCamera(), scene);
  expect(drawn.every(([, n]) => n === 0)).toBe(true);
  CUTS.most = 3;
});
