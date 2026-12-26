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
  "seed": 3,
  "map": 2,
  "sec": 4.1,
  "pre": 0.9,
  "ask": "noose=no"
},
setup: () => {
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

  crew.only(me, k); V.creatures?.root.scale.setScalar(0.0001);
  const T = g.hides[214], sg = -1, foot = { x: T.x, z: T.z }, R = 0.38 + 0.4, c = { x: T.x - Math.sin(T.turn) * R, z: T.z - Math.cos(T.turn) * R };
  const P = (a, d) => ({ x: c.x + Math.sin(T.turn + a) * d, z: c.z + Math.cos(T.turn + a) * d });
  const seat = 2.95 * T.scale, from = P(sg * 0.25, 3.4), hood = P(-sg * 1.65, 6.6), stand = P(-sg * 1.65 * 0.9, 1.75), L = P(sg * 0.62, 5.9);
  set(me, from, foot); set(k, hood, c); me.lantern = true; const prop = crew.lay('propeller', P(sg * 1.45, 3.3).x, P(sg * 1.45, 3.3).z, 0.05);
  let up, sat, hit, loose, ran; const lit = V.renderer?.toneMappingExposure;
  window.probe = () => crew.gap(k, c).toFixed(1) + '/h' + me.hiding + '/y' + (me.y - T.y).toFixed(1) + '/' + me.speed.toFixed(1);
  // The camera swims after three things: how high it looks, how far to the side, how close it is.
  const eye = { h: seat * 0.6, side: 0, near: 0, vh: 0, vs: 0, vn: 0 }; const swim = (n, v, to, w, dt) => { eye[v] += (w * w * (to - eye[n]) - 2 * w * eye[v]) * dt; eye[n] += eye[v] * dt; }; let was = 0;
  crew.each = (s) => { fresh(me, k); if (me.hiding >= 0) up ??= s; else if (up !== undefined) hit ??= s; if (up !== undefined && me.poseTime > 1.45) sat ??= s; if (hit !== undefined && me.limp <= 0 && s > hit + 0.2) loose ??= s;
    const dt = Math.min(0.05, Math.max(0, s - was)); was = s; const want = hit !== undefined ? 0.85 : seat * (sat === undefined ? 0.6 : 0.68);
    swim('h', 'vh', want, hit !== undefined ? 4.2 : 3.2, dt); swim('near', 'vn', up === undefined ? 0 : hit === undefined ? 1.0 : loose === undefined ? 0 : -0.7, 2.2, dt);
    const px = (me.x - c.x) * Math.cos(T.turn + sg * 0.62) - (me.z - c.z) * Math.sin(T.turn + sg * 0.62); swim('side', 'vs', up === undefined ? px * 0.5 : loose === undefined ? 0 : px * 0.92, loose === undefined ? 3 : 6.5, dt);
    const d = 5.9 - eye.near, E = P(sg * 0.62, d), w1 = (n) => (Math.sin(s * 0.9 + n * 1.7) * 0.5 + Math.sin(s * 1.7 + n * 2.3) * 0.3) * 0.025;
    V.still = { from: [E.x + w1(0), Math.max(T.y, g.land(E.x, E.z)) + 1.25 + w1(1), E.z + w1(2)], to: [c.x + Math.cos(T.turn + sg * 0.62) * eye.side + w1(5), T.y + eye.h + w1(6), c.z - Math.sin(T.turn + sg * 0.62) * eye.side + w1(7)], fov: 46, film: true };
    if (lit) V.renderer.toneMappingExposure = lit * 2.1 * (hit === undefined ? 1.3 : 1.3 - 0.3 * ease(s, hit, hit + 0.7));
  };
  if (1.25) { const each = crew.each; let near; crew.each = (s) => { each(s); if (loose !== undefined && crew.gap(me, prop) < 1.25 + 0.3) near ??= s; const q = Math.max(0.01, crew.gap(me, prop));
    window.reachFor = near === undefined ? undefined : { id: 0, k: ease(s, near, near + 0.16), x: prop.x + ((me.x - prop.x) / q) * 0.06, y: prop.y + 0.5, z: prop.z + ((me.z - prop.z) / q) * 0.06 }; }; }
  crew.cast[0] = (m, s) => { if (up === undefined) { const w = crew.to(m, foot), near = crew.gap(m, foot) < 1.0; return near ? { yaw: crew.to(m, c), tapUse: did('e', s > 0) } : crew.go(w, { sprint: true }); }
    if (hit === undefined || loose === undefined) return { yaw: T.turn };
    if (1.25 && crew.gap(m, prop) < 1.25) return { yaw: crew.to(m, prop) };
    if (!1.25 && m.carry < 0 && crew.gap(m, prop) < 2) return { ...crew.go(crew.to(m, prop), { sprint: true }), tapUse: Math.round(s * 60) % 6 === 0 }; return crew.go(m.carry < 0 ? crew.to(m, prop) : T.turn + sg * 1.75, { sprint: true }); };
  crew.cast[k.id] = (m, s) => { if (up === undefined || s < up + 0.35) return { yaw: crew.to(m, c) }; const d = crew.gap(m, stand); if (hit === undefined && d > 0.3) { const w = crew.to(m, stand), v = d > 0.3 ? Math.min(1, d / 1.2 + 0.35) * 0.82 : 0; return { yaw: v ? w : crew.to(m, c), mx: Math.sin(w) * v, mz: Math.cos(w) * v }; }
    ran ??= s; if (hit === undefined) return { yaw: crew.to(m, c), pitch: -0.7 * ease(s, ran, ran + 0.3), act: did('hook', s > ran + 0.5) }; if (loose === undefined || s < loose + 0.45) return { yaw: s > hit + 0.5 ? crew.to(m, me) : m.aim }; return crew.go(crew.to(m, me), { sprint: true }); };
}
};
