export default { ...{
  "look": "fisherman",
  "looks": [
    0,
    1,
    2,
    3,
    4
  ],
  "map": 7,
  "rel": true,
  "pre": 1.6,
  "sec": 7.3,
  "shutter": 0.5
},
setup: async () => { const said = await (async function anonymous(
) {
const w = t.world(), [me] = w.players, k = crew.killer, V = window.game().view, FIN = V.finale, did = crew.once(); crew.only(me, k); t.sim().tickTotem = () => {}; w.bloodMoon = false; V.red = 0;
  // A stretch of one of the island's own roads: bends, but no sharp turn, no steep piece, nothing on it, jungle on both sides.
  const { ROADS, BRIDGES, PLACES, landHeight, solidsAt } = await import('/src/sim/island.ts'), LONG = 62, tries = [];
  const even = (line) => { const o = []; let left = 0; for (let i = 1; i < line.length; i++) { const [p, q] = [line[i - 1], line[i]], d = Math.hypot(q.x - p.x, q.z - p.z); for (; left < d; left += 0.5) o.push({ x: p.x + (q.x - p.x) * left / d, z: p.z + (q.z - p.z) * left / d }); left -= d; }
    return o.map((_, i) => { let x = 0, z = 0, n = 0; for (let k = Math.max(0, i - 9); k <= Math.min(o.length - 1, i + 9); k++) { const g = 10 - Math.abs(k - i); x += o[k].x * g; z += o[k].z * g; n += g; } return { x: x / n, z: z / n }; }); };
  const leaves = window.game().decor;
  for (const road of ROADS) for (const line of [even(road), even([...road].reverse())]) for (let i = 4; i + LONG * 2 < line.length - 4; i += 8) {
    const c = line.slice(i, i + LONG * 2), way = (k) => Math.atan2(c[k + 2].x - c[k].x, c[k + 2].z - c[k].z); let turn = 0, steep = 0, close = 0, bad = 0, green = 0, all = 0;
    for (let k = 0; k + 14 < c.length; k += 2) { const v = way(k + 12) - way(k), d = Math.atan2(Math.sin(v), Math.cos(v)); turn = Math.max(turn, Math.abs(d)); all += Math.abs(d); steep = Math.max(steep, Math.abs(landHeight(c[k + 2].x, c[k + 2].z) - landHeight(c[k].x, c[k].z))); const v0 = way(k); for (const m of [-1.6, 0, 1.6]) if (solidsAt(c[k].x + Math.cos(v0) * m, c[k].z - Math.sin(v0) * m).some((o) => o.r !== undefined && !o.hx && Math.hypot(o.x - c[k].x - Math.cos(v0) * m, o.z - c[k].z + Math.sin(v0) * m) < (o.r ?? 0) + 0.5)) bad++; }
    for (const p of c.filter((_, k) => k % 10 === 0)) { for (const b of BRIDGES) if (Math.hypot(b.x - p.x, b.z - p.z) < b.half + 5) bad += 9; for (const q of PLACES) if (Math.hypot(q.x - p.x, q.z - p.z) < q.flat) close++; }
    for (const d of leaves) { let near = 99; for (let k = 0; k < c.length; k += 3) near = Math.min(near, Math.hypot(d.x - c[k].x, d.z - c[k].z)); if (near < 1.9) bad += 1.5; else if (near < 8 && ['jungle', 'tree', 'palm'].includes(d.kind)) green++; }
    if (turn < 0.75 && steep < 0.45) tries.push({ c, score: green - bad * 2.5 - close * 1.2 + Math.min(all, 6), turn, steep, bad, close, green });
  }
  tries.sort((p, q) => q.score - p.score); const T = tries[0] ?? tries[0], said = T && Object.fromEntries(['score', 'turn', 'steep', 'bad', 'close', 'green'].map((n) => [n, +T[n].toFixed(2)])), c = T.c;
  const dir = (o) => { const u = Math.max(1, Math.min(c.length - 3.01, o * 2 + 18)), k = Math.floor(u), f = u - k, d = (a) => (c[k + 1][a] - c[k - 1][a]) * (1 - f) + (c[k + 2][a] - c[k][a]) * f; return Math.atan2(d('x'), d('z')); };
  // Metre 0 lies nine metres in, so that somebody can be behind it.
  const l = { x: c[18].x, z: c[18].z, at: (o, side = 0) => { const u = Math.max(0, Math.min(c.length - 1.01, o * 2 + 18)), k = Math.floor(u), f = u - k, v = dir(o); return { x: c[k].x + (c[k + 1].x - c[k].x) * f + Math.cos(v) * side, z: c[k].z + (c[k + 1].z - c[k].z) * f - Math.sin(v) * side }; } };
  const where = (p) => { let best = 0, far = 1e9; c.forEach((q, k) => { const d = Math.hypot(q.x - p.x, q.z - p.z); if (d < far) { far = d; best = k; } }); const o = best / 2 - 9, v = dir(o), q = c[best], a = (p.x - q.x) * Math.sin(v) + (p.z - q.z) * Math.cos(v); return [o + a, (p.x - q.x) * Math.cos(v) - (p.z - q.z) * Math.sin(v)]; };
  const out = (p) => where(p)[0], off = (p) => where(p)[1];
  // The ground under a camera is the mean of what lies about it: it glides over bumps.
  const floor = (o, side = 0) => { let y = 0; for (let i = -4; i <= 4; i++) { const q = l.at(o + i * 0.7, side); y += crew.ground(q.x, q.z); } return y / 9; };
  const at = (o, side, up) => { const q = l.at(o, side); return [q.x, Math.max(floor(o), side ? floor(o, side) : -9) + up, q.z]; };
  // What the camera follows: the runner without his bobbing.
  const glide = (p, v) => { let was, o = 0, n = 0; return (s) => { if (was === undefined || s < was || s - was > 0.5) { o = out(p); n = off(p); } else { const d = s - was; o += v() * d; const g = 1 - Math.exp(-3 * d); o += (out(p) - o) * g; n += (off(p) - n) * (1 - Math.exp(-1.6 * d)); } was = s; return [o, n]; }; };
  const lamps0 = FIN.lamps.bind(FIN), C = V.moon.color.constructor; let own = () => []; FIN.lamps = (...x) => [...lamps0(...x), ...own()];
  const lamp = ([x, y, z], power, color, reach) => ({ x, y, z, power, color: new C(color), reach });
  const PRE = 1.6, MISS = 5.5, line = (o) => 0.35 * Math.sin(o * 0.21), start = l.at(0, 0), back = l.at(-8.9, 0.3); t.put(me, start.x, start.z, dir(0)); t.put(k, back.x, back.z, dir(-8.9));
  crew.give(me, 'propeller'); let now = -PRE;
  const run = (p, side, more) => { const q = l.at(out(p) + 2.6, side); return crew.go(crew.to(p, q), { sprint: true, ...more }); };
  const down = () => false; crew.cast[0] = (m) => { m.stamina = 100; if (down()) return { yaw: m.aim }; const o = out(m); return run(m, line(o) - 1.3 * crew.ease(now, MISS - 0.35, MISS + 0.3)); };
  crew.cast[k.id] = (m) => { m.stamina = 100; const g = crew.gap(m, me); if (down()) { const v = crew.to(m, me); return g > 2.3 ? crew.go(v, { mx: Math.sin(v) * 0.75, mz: Math.cos(v) * 0.75 }) : { yaw: v }; } return run(m, line(out(me)) * (now < MISS - 0.1 ? 1 : 0.4) + 0.1, { act: did('hit', now > MISS - 0.42) }); };
  let sat; const e0 = crew.each; crew.each = (s) => { now = s; e0?.(s); me.hp = Math.max(me.hp, 2); };
  // After the blow he stays limp until he lies still, or he would get up in the middle of the roll. Then he sits up, sees who stands over him, and gets no further.
  act.play(me, { moves: [[-2, 0.2, { look: 'afraid' }], [MISS - 0.3, 0.14, { look: 'scream' }], [MISS + 0.7, 0.4, { look: 'afraid' }]] });
  const A = glide(me, () => me.speed), B = glide(k, () => k.speed); let a = [0, 0], b = [0, 0]; const seen = (s) => { a = A(s); b = B(s); };
  window.gaps = () => [now, out(me), out(k), me.speed, k.speed, k.windup, me.hp].map((x) => +(+x).toFixed(2));
    const BACK = [[2.7,99]], look = (s) => BACK.reduce((n, [a, b]) => n + 2.75 * crew.ease(s, a, a + 0.66) * (1 - crew.ease(s, b, b + 0.66)), 0), run0 = crew.cast[0];
    // The view follows the way ahead slowly, not every turn of the feet.
    crew.cast[0] = (m) => { const i = run0(m); return { ...i,  yaw: dir(a[0] + 1.5) - look(now), pitch: 0.1 - 0.03 * Math.min(1, look(now)) }; };
    window.cam = (s) => { seen(s); return { play: true }; };
    own = () => [lamp(at(b[0] + 1.2, b[1] - 1.6, 2.6), 6, '#7fa8ff', 5)]; return { said };
})(); { const c = window.game().view.clues.root; Object.defineProperty(c, 'visible', { get: () => false, set() {} }); window.game().view.clues.glows = () => []; } { const V = window.game().view, F = V.finale, had = F.lamps.bind(F), C = V.moon.color.constructor, moon = new C('#a9c0ee'); let hx = 0, hz = 0, x, z;
  F.lamps = (world, ...r) => { const p = world.players[0], k = world.players.find((q) => q.role === 'killer'), c = V.camera.position;
    if (x !== undefined) { const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz); if (d > 1e-4) { const g = Math.min(1, d * 0.8); hx += (dx / d - hx) * g; hz += (dz / d - hz) * g; } } x = p.x; z = p.z;
    const dx = c.x - k.x, dz = c.z - k.z, l = Math.hypot(dx, dz) || 1;
    return [...had(world, ...r), { x: p.x + hx * 3.4, y: p.y + 2.4, z: p.z + hz * 3.4, power: 9, color: moon, reach: 7 }, { x: k.x + (dx / l) * 1.7, y: k.y + 2.3, z: k.z + (dz / l) * 1.7, power: 7, color: moon, reach: 5 }]; }; }
 return said; }
};
