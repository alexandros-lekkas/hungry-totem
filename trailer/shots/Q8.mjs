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
  "pre": 0.3,
  "sec": 8.5
},
setup: async () => { const said = await (() => { window.game().controls.first = false; window.cam = () => ({ play: true }); return (() => {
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


  crew.only(me, a, b, k); V.creatures?.root.scale.setScalar(0.0001); w.engine = 0; w.sailing = 0; sim.parts.forEach((i) => { i.holder = -2; }); const it = sim.parts.find((i) => i.kind === 'battery'); sim.physics.takeItem(it.id); it.holder = 0; me.carry = it.id;
  const Y = (o, l) => { const q = at(o, l); return Math.max(g.land(q.x, q.z), o > -1 ? 1.3 : -9); }; on(me, -5, 0.1, yaw, Y(-5, 0.1)); on(k, -10, -0.9, yaw, Y(-10, -0.9)); on(a, 20.6, 3.7, yaw + PI, 0.7); on(b, 18.9, 3.6, yaw + PI, 0.7);
  let done; crew.each = (s) => { fresh(me, a, b, k); V.loss = 0; if (me.carry < 0) done ??= s; }; const o = (p) => (p.x - boat.x) * u.x + (p.z - boat.z) * u.z + 20, e = (p) => (p.x - boat.x) * n.x + (p.z - boat.z) * n.z + 3.6, goal = at(17.0, 1.1);
  window.probe = () => o(me).toFixed(1) + '/' + crew.gap(me, k).toFixed(1) + '/' + w.phase + '/' + w.sailing;
  crew.cast[0] = (m, s) => { const x = o(m), way = x > 11 ? crew.to(m, goal) : yaw - 0.12 * (e(m) - 0.1), turn = look(s, 1.3, 0.34, -2.75) - look(s, 1.3 + 1.0, 0.34, -2.75), see = yaw + turn + (x > 9 ? look(s, window.near ??= s, 0.5, 0.75) : 0) + sway(s), pitch = 0.1 + (x > 9 ? look(s, window.near ??= s, 0.5, 0.15) : 0), tapUse = x > 13 && done === undefined && did('t' + Math.round(s * 15), true); return done === undefined && crew.gap(m, goal) > 0.5 ? crew.go(way, { sprint: true, yaw: see, pitch, tapUse }) : { yaw: see, pitch, tapUse, emote: done !== undefined && did('j', s > done + 0.5) ? 5 : 0 }; };
  crew.cast[k.id] = (m, s) => { const way = o(m) < 2 ? yaw - 0.12 * (e(m) - -0.9) : crew.to(m, me), v = Math.min(1, Math.max(0, (crew.gap(m, me) - 2.5) * 1.2 + (o(m) < 13 ? 0.6 : 0))); return crew.go(way, { sprint: true, mx: Math.sin(way) * v, mz: Math.cos(way) * v }); };
  crew.cast[a.id] = (m, s) => ({ yaw: crew.to(m, me), emote: did('a', s > 1.5) || did('a2', s > 4) ? 3 : 0 }); crew.cast[b.id] = (m, s) => ({ yaw: crew.to(m, me), emote: did('b', s > 2.4) || did('b2', s > 5) ? 3 : 0 });
})(); })(); { const c = window.game().view.clues.root; Object.defineProperty(c, 'visible', { get: () => false, set() {} }); window.game().view.clues.glows = () => []; } { const V = window.game().view, F = V.finale, had = F.lamps.bind(F), C = V.moon.color.constructor, moon = new C('#a9c0ee'); let hx = 0, hz = 0, x, z;
  F.lamps = (world, ...r) => { const p = world.players[0], k = world.players.find((q) => q.role === 'killer'), c = V.camera.position;
    if (x !== undefined) { const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz); if (d > 1e-4) { const g = Math.min(1, d * 0.8); hx += (dx / d - hx) * g; hz += (dz / d - hz) * g; } } x = p.x; z = p.z;
    const dx = c.x - k.x, dz = c.z - k.z, l = Math.hypot(dx, dz) || 1;
    return [...had(world, ...r), { x: p.x + hx * 3.4, y: p.y + 2.4, z: p.z + hz * 3.4, power: 4, color: moon, reach: 7 }, { x: k.x + (dx / l) * 1.7, y: k.y + 2.3, z: k.z + (dz / l) * 1.7, power: 8, color: moon, reach: 5 }]; }; }
 return said; }
};
