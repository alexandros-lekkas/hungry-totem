export default { ...{
  "look": "fisherman",
  "looks": [
    0,
    1,
    2,
    3,
    4
  ],
  "role": "survivor",
  "pre": 0.7,
  "ask": "noose",
  "seed": 3,
  "map": 7,
  "loop": 1,
  "dir": 1,
  "sec": 7.6
},
setup: async () => { const said = await (async () => { const said = await (async () => { const said = await (async () => { const said = await (async () => { const said = await (() => { window.game().controls.first = false; window.cam = () => ({ play: true }); return (() => {
  const g = window.game(), V = g.view, w = t.world(), sim = t.sim(), [me] = w.players, [a, b, d] = crew.mates, k = crew.killer, { boat, pier } = g;
  const yaw = pier.yaw, u = { x: Math.sin(yaw), z: Math.cos(yaw) }, n = { x: u.z, z: -u.x }, PI = Math.PI;
  /** On the pier: metres out from the shore, metres to the side. */
  const at = (out, side = 0) => ({ x: boat.x + u.x * (out - 20) + n.x * (side - 3.6), z: boat.z + u.z * (out - 20) + n.z * (side - 3.6) });
  const on = (p, out, side, look = yaw, y = 1.3) => { const q = at(out, side); t.put(p, q.x, q.z, look, { y }); };
  if (V.effects?.firm) V.effects.firm.update = () => undefined; /* no star over the killer */ sim.tickTotem = () => {}; w.bloodMoon = false; V.red = 0;
  const parts = (x) => { sim.parts.forEach((i) => { i.holder = -2; }); w.engine = x ? 1 : 0; w.sailing = x; };
  const did = crew.once(), ease = crew.ease, fresh = (...l) => l.forEach((p) => { p.stamina = 100; });
  const flip = (v) => Math.atan2(Math.sin(v), Math.cos(v));
  /** Hands on a mouse: a look that speeds up, goes a little too far and settles. */
  const look = (s, from, sec, by) => { const v = Math.max(0, s - from) / sec; return v <= 0 ? 0 : by * (1 - Math.exp(-4.2 * v * v) * Math.cos(2.1 * v)); };
  const sway = (s, much = 1) => (Math.sin(s * 2.3) * 0.02 + Math.sin(s * 3.7 + 1) * 0.012) * much;
  /** Runs after somebody and stays so many metres behind. */
  const after = (p, who, gap, more = {}) => { const way = crew.to(p, who), v = Math.min(1, Math.max(0, (crew.gap(p, who) - gap) * 1.6 + 0.25)); return crew.go(way, { sprint: true, mx: Math.sin(way) * v, mz: Math.cos(way) * v, ...more }); };
  /** An open beach that rises gently: at(o, l) is o metres out to sea from the water's edge, l along it. */
  const beach = (skip = 0, long = 13) => { const found = []; const h = (x, z) => g.land(x, z);
    for (let v = 0; v < 6.28; v += 0.04) { let r = 170; while (r > 5 && h(Math.sin(v) * r, Math.cos(v) * r) < 0) r -= 0.25;
      const o = { x: Math.sin(v), z: Math.cos(v) }, l = { x: o.z, z: -o.x }, spot = (out, side = 0) => ({ x: o.x * (r + out) + l.x * side, z: o.z * (r + out) + l.z * side });
      let last = 0, rough = 0; for (let s = 0; s <= long; s++) { const q = spot(-s), y = h(q.x, q.z); rough = Math.max(rough, Math.abs(y - last)); last = y; if (s > 1 && y < 0.15) rough = 9; }
      const deep = [3, 5].every((s) => { const q = spot(s); return h(q.x, q.z) < -0.5; }), A = spot(0), B = spot(-long);
      if (rough < 0.4 && deep && crew.clear(A.x, A.z, B.x, B.z, 1.5) && crew.gap(A, at(8)) > 25) found.push({ at: spot, way: v, score: rough }); }
    if (!found.length) throw new Error('no beach'); found.sort((p, q) => p.score - q.score); return found[skip % found.length]; };
  /** Round the big fire: r metres from it in the direction v0, l to the side. */
  const fire = t.place('camp'), round = (v0) => { const o = { x: Math.sin(v0), z: Math.cos(v0) }, s = { x: o.z, z: -o.x }; return (r, l = 0) => ({ x: fire.x + o.x * r + s.x * l, z: fire.z + o.z * r + s.z * l }); };
  const set = (p, q, face) => t.put(p, q.x, q.z, typeof face === 'number' ? face : crew.to(q, face));


  const N = w.nooses[1], way = N.turn + (1) * PI / 2; if (V.creatures) V.creatures.root.scale.setScalar(0.0001); V.clues?.root.scale.setScalar(0.0001);
  /** Metres past the loop along the road, metres to the side. */
  const r = (s, side = 0) => ({ x: N.x + Math.sin(way) * s + Math.cos(way) * side, z: N.z + Math.cos(way) * s - Math.sin(way) * side });
  let hang, free; window.probe = () => crew.gap(k, me).toFixed(1) + '/' + me.snared.toFixed(1) + '/' + me.speed.toFixed(1);
  const mark = (s) => { fresh(me, a, k); if (me.snared > 0) hang ??= s; else if (hang !== undefined) free ??= s; };
  const tap = (s, from, gap) => hang !== undefined && s > hang + from && Math.floor((s - hang - from) / (gap / 2)) % 2 === 0;
  /** Towards a point ahead, so that a body on the road stays on the line. */
  const line = (m, sg, side = 0) => { const s = (m.x - N.x) * Math.sin(way) + (m.z - N.z) * Math.cos(way); return crew.to(m, r(s + sg * 3, side)); };
  /** A soft turn of the camera between two seconds. */
  const turn = (s, from, sec, by) => by * ease(s, from, from + sec);


  crew.only(me, k, a); set(me, r(-15), way); set(a, r(-15 - 9, -1.1), way); set(k, r(13.6, 0.6), way + PI); crew.each = mark; let cut;
  crew.cast[k.id] = (m, s) => { if (hang === undefined || s < hang + 0.1) return { yaw: way + PI }; const to = crew.to(m, me); if (free === undefined || s < free + 0.35) { const v = crew.gap(m, me) > 3 ? 0.55 : 0; return { yaw: to, mx: Math.sin(to) * v, mz: Math.cos(to) * v }; } return crew.go(to, { sprint: true, act: did('hook', s > free + 0.92 && crew.gap(m, me) < 3.6) }); };
  crew.cast[a.id] = (m, s) => { if (free !== undefined && s > free + 0.12) return s < free + 0.62 ? { yaw: crew.to(m, k) } : crew.go(way + PI / 2 + 0.25, { sprint: true }); const to = crew.to(m, me), g1 = crew.gap(m, me);
    if (hang === undefined || s < hang + 1.9) { const v = g1 > 7.5 ? 1 : 0; return { ...crew.go(line(m, 1, -1.1)), mx: Math.sin(way) * v, mz: Math.cos(way) * v, sprint: true }; }
    const by = r(-0.15, -1.1); if (cut === undefined && crew.gap(m, by) > 0.35) return crew.go(crew.to(m, by), { sprint: crew.gap(m, by) > 1.2 }); cut ??= s; return { yaw: to, tapUse: did('e', s > cut + 0.12) }; };
  crew.cast[0] = (m, s) => { const see = way + sway(s, 0.7) + (hang === undefined ? 0 : turn(s, hang + 0.3, 1.4, 0.3));
    if (hang === undefined) return crew.go(line(m, 1), { sprint: true, yaw: see, pitch: 0.1 });
    if (free === undefined) return { yaw: see, pitch: 0.1 - 0.05 * ease(s, hang, hang + 1), jump: tap(s, 0.8, 0.32) };
    return crew.go(line(m, -1, 0.5), { sprint: true, yaw: see, pitch: 0.05 + 0.13 * ease(s, free, free + 0.7) }); };
})(); })(); { const c = window.game().view.clues.root; Object.defineProperty(c, 'visible', { get: () => false, set() {} }); window.game().view.clues.glows = () => []; } { const V = window.game().view, F = V.finale, had = F.lamps.bind(F), C = V.moon.color.constructor, moon = new C('#a9c0ee'); let hx = 0, hz = 0, x, z;
  F.lamps = (world, ...r) => { const p = world.players[0], k = world.players.find((q) => q.role === 'killer'), c = V.camera.position;
    if (x !== undefined) { const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz); if (d > 1e-4) { const g = Math.min(1, d * 0.8); hx += (dx / d - hx) * g; hz += (dz / d - hz) * g; } } x = p.x; z = p.z;
    const dx = c.x - k.x, dz = c.z - k.z, l = Math.hypot(dx, dz) || 1;
    return [...had(world, ...r), { x: p.x + hx * 3.4, y: p.y + 2.4, z: p.z + hz * 3.4, power: 4, color: moon, reach: 7 }, { x: k.x + (dx / l) * 1.7, y: k.y + 2.3, z: k.z + (dz / l) * 1.7, power: 8, color: moon, reach: 5 }]; }; }
 return said; })(); { const c = window.game().view.clues.root; Object.defineProperty(c, 'visible', { get: () => false, set() {} }); window.game().view.clues.glows = () => []; } { const V = window.game().view, place = V.placeLights.bind(V), strong = (t) => (t < 0 ? 0.4 : 0.45 + 0.55 * t); let t; window.glide = [];
  V.placeLights = (world, i, time, dt) => { place(world, i, time, dt); const p = world.players[0], me = V.people[0], h = me?.handAt, lean = me?.lean ?? { x: 0, z: 0 }; if (!h) return;
    const x = h.x + Math.sin(p.yaw) * 0.8 + lean.x * 2 - p.x, z = h.z + Math.cos(p.yaw) * 0.8 + lean.z * 2 - p.z; let own, step, near = 0.06;
    for (const l of V.lights) if (l.intensity > 0) for (const q of [1, 0.75, 0.5, 0.25, -0.3]) { const far = Math.hypot(l.position.x - p.x - x * q, l.position.z - p.z - z * q); if (far < near) { near = far; own = l; step = q; } }
    window.glide.push([+time.toFixed(3), step ?? 'none', t && +t.toFixed(2)]); if (!own) return; const goal = Math.max(0.25, step); t = t === undefined ? goal : t + (goal - t) * (1 - Math.exp(-Math.max(0, dt) / 0.08));
    own.intensity *= strong(t) / strong(step); own.position.x = p.x + x * t; own.position.z = p.z + z * t; }; }
 return said; })(); { const c = window.game().view.clues.root; Object.defineProperty(c, 'visible', { get: () => false, set() {} }); window.game().view.clues.glows = () => []; } { const m = window.game().view.people[0].motion, was = m.hang; if (typeof was !== 'function') throw new Error('no hang'); m.hang = function (p, since) { return was.call(this, p, since, since); }; }
 return said; })(); { const c = window.game().view.clues.root; Object.defineProperty(c, 'visible', { get: () => false, set() {} }); window.game().view.clues.glows = () => []; } { const me = window.game().view.people[0], hang = me.hang; let left = 0; me.hang = function (p, dt) { left += dt; const h = 1 / 240; if (left < h) { this.lean.copy(this.bob).sub(this.handAt); return; } const n = Math.floor(left / h + 1e-6); left -= n * h; return hang.call(this, p, n * h); }; }
 return said; })(); { const c = window.game().view.clues.root; Object.defineProperty(c, 'visible', { get: () => false, set() {} }); window.game().view.clues.glows = () => []; } { const V = window.game().view, place = V.placeLights.bind(V); let was;
  V.placeLights = (world, i, time, dt) => { place(world, i, time, dt); const p = world.players[0], l = V.lights[0]; if (!l || Math.hypot(l.position.x - p.x, l.position.z - p.z) > 2.6 || l.position.y - p.y > 3.2) return;
    const now = [l.position.x - p.x, l.position.y - p.y, l.position.z - p.z], k = was ? 1 - Math.exp(-Math.max(0, dt) / 0.05) : 1; was = now.map((x, n) => (was ? was[n] + (x - was[n]) * k : x));
    l.position.set(p.x + was[0], p.y + was[1], p.z + was[2]); }; }
 return said; }
};
