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
  "map": 3,
  "pre": 0.35,
  "sec": 6.7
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


  crew.only(me, k); V.creatures?.root.scale.setScalar(0.0001);
  let l; for (const room of [2, 1.6, 1.3]) for (const b0 of [4, 4 - 3]) try { l ??= crew.lane(25, { room, lush: false, back: b0, skip: 0 }); } catch {}
  if (!l) throw new Error('no lane');
  const gun = w.items.find((i) => i.kind === 'musket'); set(me, l.at(0), l.way); sim.physics.takeItem(gun.id); gun.holder = 0; gun.loaded = true; me.carry = gun.id; set(k, l.at(23, 0.15), l.way + PI);
  { const fire = sim.musket.fire.bind(sim.musket); sim.musket.fire = (w0, p0, i) => fire(w0, p0, { ...i, yaw: crew.to(p0, k), pitch: 0.03 }); }
  let down, y = l.way, pitch = 0.07, last = 0; crew.each = (s) => { fresh(me, k); if (k.limp > 0 || k.stun > 0) down ??= s;  dark = down && s > down + 0.78 ? Math.min(1, (s - down - 0.78) / 0.35) : 0; };
  let dark = 0, cower = 0;
  window.probe = () => crew.gap(k, me).toFixed(1) + '/' + me.grip + '/' + me.speed.toFixed(1);
  crew.cast[k.id] = (m, s) => (s < 1.05 || (down && s < down + 3) ? { yaw: down ? m.aim : crew.to(m, me) } : crew.go(crew.to(m, me), { sprint: true }));
  crew.cast[0] = (m, s) => { const gap = crew.gap(m, k), dt = Math.max(0, Math.min(0.1, s - last)); last = s; const run = down && s > down + 0.78, ran = run ? s - down - 0.78 : 0;
    const want = !run ? crew.to(m, k) + Math.asin(Math.min(0.35, 0.5 / Math.max(gap, 1.5))) : (ran < 0.55 ? crew.to(m, k) + 0.25 : l.way - 0.04);
    y += flip(want - y) * (1 - Math.exp(-dt * (run ? 4 : 9))); pitch += ((run ? 0.12 : down ? 0.09 : 0.05) - pitch) * (1 - Math.exp(-dt * 5));
    const i = { yaw: y + sway(s, 0.35), pitch, grab: s > 1.5 && !(down && s > down + 0.78 - 0.12), act: did('bang', s > 2 && gap < 4.3) };
    if (s < 1.25) return { ...crew.go(l.way, { sprint: false }), ...i };
    if (!run) return i;
    const side = ran < 0.75 ? 0.95 : 0; return { ...crew.go(l.way + side, { sprint: true }), ...i }; };
  })(); })(); { const c = window.game().view.clues.root; Object.defineProperty(c, 'visible', { get: () => false, set() {} }); window.game().view.clues.glows = () => []; } { const V = window.game().view, F = V.finale, had = F.lamps.bind(F), C = V.moon.color.constructor, moon = new C('#a9c0ee'); let hx = 0, hz = 0, x, z;
  F.lamps = (world, ...r) => { const p = world.players[0], k = world.players.find((q) => q.role === 'killer'), c = V.camera.position;
    if (x !== undefined) { const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz); if (d > 1e-4) { const g = Math.min(1, d * 0.8); hx += (dx / d - hx) * g; hz += (dz / d - hz) * g; } } x = p.x; z = p.z;
    const dx = c.x - k.x, dz = c.z - k.z, l = Math.hypot(dx, dz) || 1;
    return [...had(world, ...r), { x: p.x + hx * 3.4, y: p.y + 2.4, z: p.z + hz * 3.4, power: 4, color: moon, reach: 7 }, { x: k.x + (dx / l) * 1.7, y: k.y + 2.3, z: k.z + (dz / l) * 1.7, power: 8, color: moon, reach: 5 }]; }; }
 return said; }
};
