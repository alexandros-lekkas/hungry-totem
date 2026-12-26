export default { ...{
  "look": "fisherman",
  "looks": [
    0,
    1,
    2,
    3,
    4
  ],
  "map": 13,
  "rel": true,
  "pre": 0.8,
  "sec": 6.6,
  "shutter": 0.4
},
setup: async function anonymous(
) {

  const w = t.world(), [me] = w.players, dad = crew.mates[0], k = crew.killer, V = window.game().view, FIN = V.finale; crew.only(me, dad, k); t.sim().tickTotem = () => {}; w.bloodMoon = false; V.red = 0;
  { const c = V.clues?.root; if (c) Object.defineProperty(c, 'visible', { get: () => false, set() {} }); if (V.clues) V.clues.glows = () => []; }
  // The warm line round what one could use belongs to playing.
  let rims = 0; V.scene.traverse((o) => { if (o.material?.fragmentShader?.includes('color * 1.15')) { rims++; Object.defineProperty(o, 'visible', { configurable: true, get: () => false, set() {} }); } });
  const W = {"map":13,"x":-19.69,"z":-84.73,"out":5.375,"top":9.89,"g":7.39,"side":-1,"tree":[1,-12.1,1.16]}, sd = W.side, n = { x: Math.sin(W.out), z: Math.cos(W.out) }, T = { x: n.z * sd, z: -n.x * sd }, into = Math.atan2(-n.x, -n.z), away = Math.atan2(-T.x, -T.z);
  // Metres out from the wall, metres along it towards the camera's end, height over the ground before it.
  const at = (d, s, h) => [W.x + n.x * d + T.x * s, W.g + h, W.z + n.z * d + T.z * s], spot = (d, s) => { const [x, , z] = at(d, s, 0); return { x, z }; };
  const dist = (p) => (p.x - W.x) * n.x + (p.z - W.z) * n.z, off = (p) => (p.x - W.x) * T.x + (p.z - W.z) * T.z;
  const A = -0.05, B = 0.5, GREEN = -0.72, JUMP = 1.55, SECOND = 3.7, OPEN = 4.45; let now = -0.8;
  const E = (a, b) => crew.ease(now, a, b), wrap = (v) => Math.atan2(Math.sin(v), Math.cos(v)), walk = (v, q) => ({ mx: Math.sin(v) * q, mz: Math.cos(v) * q });
  // They come slantwise out of the mist.
  const line = (p, o, s) => { const q = spot(o * Math.cos(0.35), s - o * Math.sin(0.35)); t.put(p, q.x, q.z, crew.to(q, spot(0, s))); }; line(me, 0.65 + 7 * (JUMP + 0.8), A); line(dad, 0.65 + 7 * (JUMP + 0.8) + 1.7, B + 0.2);
  const back = Math.hypot(W.tree[0] - 2.2, W.tree[1] - 4.1), far = [(W.tree[0] - 2.2) / back, (W.tree[1] - 4.1) / back], hide = spot(W.tree[0] + far[0] * 1.9, W.tree[1] + far[1] * 1.9), OUT = spot(W.tree[0] + far[1] * 2.3, W.tree[1] - far[0] * 2.3 + 0.2);
  t.put(k, hide.x, hide.z, crew.to(hide, OUT));
  // Dust of steps on the moss up there clings to the legs: none on the wall.
  { const D = V.effects.dots, was = D.spawn.bind(D); D.spawn = (kind, x, y, z, ...r) => { if (y > W.top - 0.5 && y < W.top + 1 && Math.hypot(x - W.x, z - W.z) < 3.5) return; return was(kind, x, y, z, ...r); }; }
  const log = [], note = (what) => { if (!log.some((l) => l === what)) { log.push(what); window.past?.push([what, +now.toFixed(3)]); } };
  const up = (p) => p.grounded && p.y > W.top - 0.12, slow = { yaw: into, ...walk(into, 0.12) }, ahead = (p, s) => crew.to(p, spot(Math.max(0, dist(p) - 2.4), s - Math.max(0, dist(p) - 2.4) * Math.tan(0.35))); let j1, j2, u1, u2, w1;
  crew.cast[0] = (m) => { m.stamina = 100; m.tired = j1 !== undefined && u1 === undefined; if (m.pose === 7) note('green grabs'); if (m.pose === 9) note('green pulls');
    if (u1 === undefined && up(m)) { u1 = now; note('green up'); }
    // On top he makes room along the wall, then turns to the one below.
    if (u1 !== undefined) { if (now < u1 + 0.2) return { yaw: into }; if (w1 === undefined && off(m) > GREEN && now < u1 + 1.1) return { yaw: into + wrap(away - into) * E(u1 + 0.2, u1 + 0.42), pitch: 0.2, ...walk(away, 0.4) };
      w1 ??= now; note('green turns'); const to = crew.to(m, dad), v = away + wrap(to - away) * E(w1, w1 + 0.4); return { yaw: v, pitch: 0.45, ...(now < w1 + 0.42 ? walk(v, 0.03) : {}) }; }
    if (j1 === undefined && dist(m) < 1.15) { j1 = now; note('green jumps'); } return m.pose === 9 ? slow : crew.go(j1 === undefined ? ahead(m, A) : into, { sprint: true, jump: j1 !== undefined && now < j1 + 0.4 }); };
  crew.cast[dad.id] = (m) => { m.stamina = 100; m.tired = j2 !== undefined && u2 === undefined; if (m.pose === 7) note('dad grabs'); if (m.pose === 9) note('dad pulls'); if (u2 === undefined && up(m)) { u2 = now; note('dad up'); }
    if (u2 !== undefined) return dist(m) > -0.4 ? { yaw: into, ...walk(into, 0.15) } : { yaw: into + wrap(away - into) * 0.6 * E(u2 + 0.2, u2 + 0.6) };
    if (now < SECOND) return dist(m) > 1.95 ? crew.go(ahead(m, B), { sprint: dist(m) > 3.4 }) : { yaw: into, pitch: -0.4 };
    if (j2 === undefined && dist(m) < 1.15) { j2 = now; note('dad jumps'); } return m.pose === 9 ? slow : crew.go(j2 === undefined ? crew.to(m, spot(0, B)) : into, { sprint: true, jump: j2 !== undefined && now < j2 + 0.4 }); };
  let round = false; crew.cast[k.id] = (m) => { if (crew.gap(m, OUT) < 0.45) round = true; const v = crew.to(m, round ? spot(1.5, 0) : OUT); return now > OPEN ? { yaw: v, ...walk(v, round ? 0.5 : 0.55) } : { yaw: v }; };
  { const o = V.people[k.id].root; Object.defineProperty(o, 'visible', { configurable: true, get: () => now >= OPEN - 0.3, set() {} }); }
  const e0 = crew.each; crew.each = (s) => { now = s; e0?.(s); me.lantern = dad.lantern = false; if (s >= OPEN) note('hood steps out'); };
  // From the knee to standing with their weight, not in a tenth of a second; and at the very end both see something.
  const HOOD = () => [k.x, k.y + 2.2, k.z];
  act.play(me, { moves: [[2.86, 0.15, { y: -0.25, bow: 0.34 }], [3.01, 0.48, { y: 0, bow: 0 }], [3.9, 0.4, { head: dad, eyes: dad, heed: 0.75 }], [5.72, 0.3, { head: HOOD, eyes: HOOD, heed: 0.85 }]] });
  act.play(dad, { moves: [[5.8, 0.32, { head: HOOD, eyes: HOOD, heed: 0.85 }]] });
  act.play(k, { moves: [], blinks: [] });
  // He is heavy: from his knee on, hips, chest, head and hands follow the game's own movement with some weight. The feet stay the game's.
  { const m = V.people[dad.id].motion, was = m.update; let at, v; m.update = (p, root, mood, dt, ...r) => { was(p, root, mood, dt, ...r); const w = m.pose, share = crew.ease(act.now(), 5.0, 5.12); if (share <= 0) { at = w.slice(0, 18); v ??= new Float32Array(18); return; }
    const Q = 11.5; for (let left = dt; left > 1e-6; left -= 0.004) { const h = Math.min(left, 0.004); for (let i = 0; i < 18; i++) { v[i] += ((w[i] - at[i]) * Q * Q - 2 * Q * v[i]) * h; at[i] += v[i] * h; } } for (let i = 0; i < 18; i++) w[i] += (at[i] - w[i]) * share; }; }
  const mix = (p, q, c) => p.map((v, i) => v + (q[i] - v) * c), P = [[at(0.3, 5.4, 2.0), at(3.6, -1.8, 1.25)], [at(1.5, 4.9, 2.6), at(0.75, -0.1, 1.75)], [at(2.0, 4.9, 2.9), at(0.7, -0.2, 2.08)], [at(2.1, 3.8, 3.1), at(0.5, -0.25, 2.8)]], WHEN = [[0, 2.1], [1.8, 3.9], [3.7, 5.6]];
  window.cam = (s) => { const [from, to] = [0, 1].map((i) => WHEN.reduce((v, [a, b], j) => { const c = crew.ease(s, a, b); return v.map((x, l) => x + (P[j + 1][i][l] - P[j][i][l]) * c); }, P[0][i])); return { from, to, fov: 46 - 4 * crew.ease(s, 3.7, 5.6) }; };
  const lamps = FIN.lamps.bind(FIN), C = V.moon.color.constructor, lamp = ([x, y, z], power, color, reach) => ({ x, y, z, power, color: new C(color), reach });
  FIN.lamps = (...x) => [...lamps(...x), lamp(at(2.8, 2.4, 3.4), 24, '#ffd0a0', 9), lamp(at(-1.6, -1.6, 4.6), 16, '#9fbcff', 8), lamp(at(6.5, 0.4, 3.4), 16, '#a9c0ee', 9), lamp([k.x + n.x * 1.2 + T.x * 1.6, k.y + 2.7, k.z + n.z * 1.2 + T.z * 1.6], 7 * E(OPEN + 0.2, OPEN + 1), '#7fa8ff', 5), lamp(at(10.5, -1.6, 3.6), 14 * (1 - E(1, 2.4)), '#a9c0ee', 9)];
  return { rims, ground: [0.6, 4, 8, 14].map((d) => +(crew.ground(spot(d, -d * 0.36).x, spot(d, -d * 0.36).z) - W.g).toFixed(2)) };
}
};
