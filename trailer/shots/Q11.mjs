export default { ...{
  "look": "fisherman",
  "looks": [
    0,
    1,
    2,
    3,
    4,
    5,
    6
  ],
  "role": "survivor",
  "pre": 0.5,
  "ask": "night=balloon&players=8",
  "sec": 9.5,
  "map": 2
},
setup: async () => { const said = await (async () => { const said = await (() => { window.game().controls.first = false; window.cam = () => ({ play: true }); return (() => {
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

  /* the burner breathes every nine seconds: burnAt puts a breath where the picture needs its light */ const burnAt = 4.8; w.time = 30; w.time += (((9 - burnAt - (w.time + 0.8 + 7.5)) % 9) + 9) % 9;
  const o = w.out, F = sim.flight, L = F.land; if (!o) throw new Error('no balloon');
  Object.assign(o, { at: { ...L.at }, yaw: L.yaw, on: true, call: 1, live: false, comes: Math.max(1, w.time - 30), air: 1, full: true, lit: true, left: 0 }); F.air = 1; F.called = 4;
  sim.tickTotem = () => {}; w.items.forEach((i) => { if (i.kind === 'totem') i.holder = -2; }); w.killerWait = 0;
  const B = o.at, spot = (v, r, side = 0) => ({ x: B.x + Math.sin(v) * r + Math.cos(v) * side, z: B.z + Math.cos(v) * r - Math.sin(v) * side });
  const flat = (v, r) => { let bad = 0; for (let i = 2; i <= r; i++) bad = Math.max(bad, Math.abs(g.land(...Object.values(spot(v, i))) - B.y)); return bad; };
  const free = (v, r, room = 1.1) => { const p = spot(v, 1.6), q = spot(v, r); return crew.clear(p.x, p.z, q.x, q.z, room); };
  const ways = []; for (let v = 0; v < 6.28; v += 0.1) if (free(v, 16)) ways.push([+flat(v, 16).toFixed(1), +v.toFixed(1)]); ways.sort((p, q) => p[0] - q[0]);
  const keep = () => { fresh(me, a, b, k); if (!o.left) { F.quiet = 0; o.lit = true; } };
  /* Whoever flies off is no longer 'up', so the game puts their lanterns out in one picture. Here they die down over 0.3 s. */
  if (V.placeLights) { const lights = V.placeLights.bind(V); let cutAt; V.placeLights = (world, me1, time, dt) => { if (o.left && V.balloon) { cutAt ??= w.time; const f = 1 - (w.time - cutAt) / 0.3;
    if (f > 0) world.players.forEach((p, i) => { const h = V.people[i]?.handAt; if (!p.seat || !p.lantern || p.status === 'up' || !h) return; const own = i === me1, eye = own && V.eye?.inside, out = eye ? 0.55 : own ? 0.8 : 0.45, v = eye ? p.aim : p.yaw;
      V.balloon.sparks.push({ x: h.x + Math.sin(v) * out, y: (eye ? h.y + 0.75 : Math.max(h.y, p.y + 0.5) + (own ? 0.55 : 0.12)), z: h.z + Math.cos(v) * out, power: (eye ? 14.5 : own ? 14 : 4.6) * f * f * (3 - 2 * f), flame: i }); }); } return lights(world, me1, time, dt); }; }
  /** Up to the basket's side, then in. */
  const board = (m, s, key, from, more = {}) => { if (m.seat) return { yaw: more.see ?? m.aim, pitch: more.pitch ?? 0.1, use: !!more.cut }; if (s < from) return { yaw: crew.to(m, B) }; const r = crew.gap(m, B); return r > 1.95 ? crew.go(crew.to(m, B), { sprint: r > 3, yaw: more.look ?? crew.to(m, B), pitch: 0.06 }) : { yaw: crew.to(m, B), tapUse: did(key, true) }; };


  crew.only(me, a, b, k); const V0 = 3; set(me, spot(V0, 19.5), B); set(k, spot(V0, 19.5 + 7.5, 0.8), B); set(a, spot(V0 + 1.25, 8.6), B); set(b, spot(V0 - 1.05, 9.6), B);
  let up = 99; crew.each = (s) => { keep(); if (o.left && up > 90) up = s; };
  crew.cast[a.id] = (m, s) => { if (m.seat && b.seat) window.both ??= s; const cut = window.both && s > window.both + 0.2 && !o.left; if (cut && did('hold', true)) m.hold = Math.max(0, 3 - (3 - s)); return { ...board(m, s, 'a', 0), ...(m.seat ? { yaw: crew.to(m, me), pitch: 0.15 } : {}), use: cut, emote: did('wave', up < 90 && s > up + 1.4) ? 1 : 0 }; };
  crew.cast[b.id] = (m, s) => (m.seat ? { yaw: crew.to(m, me), pitch: 0.2 } : board(m, s, 'b', 0));
  const goal = spot(V0, 2.7); let dip = 0.05, turned; const post = (() => { const c = spot(V0, 2.6), v = V0 + -1.3; return { x: c.x + Math.sin(v) * 4.1, z: c.z + Math.cos(v) * 4.1 }; })();
  crew.cast[0] = (m, s) => { const r = crew.gap(m, goal), run = r > 0.5 && !m.there, back = look(s, up + 2.7, 0.62, flip(crew.to(m, k) - crew.to(m, B)) * 1); if (!run) m.there = true; const T = up + 2.7;
    const high = -Math.atan2((o.left ? V.balloon.body.position.y : B.y) + 1.8 - m.y - 1.4, Math.max(3, crew.gap(m, B)) + 3.4); dip += ((s < up ? 0.05 : s < T ? Math.max(-0.75, high) : 0.06) - dip) * 0.06;
    const yaw = crew.to(m, B) + back + sway(s, 0.6); if (run) return crew.go(crew.to(m, goal), { sprint: true, yaw, pitch: dip });
    if (s < T + 2.0) return { yaw, pitch: dip, jump: did('hop', s > up + 0.25) || did('hop2', s > up + 1.1) };
    const away = crew.to(k, m) + 0.5 * 0.35; turned ??= [yaw, flip(away - yaw)]; return crew.go(away, { sprint: true, yaw: turned[0] + look(s, T + 2.0, 0.5, turned[1]), pitch: dip }); };
  crew.cast[k.id] = (m, s) => { const way = crew.to(m, me), T = up + 2.7; return s < up - 0.4 ? after(m, me, 7.5, {}) : s < T + 2.15 ? (!m.home && crew.gap(m, post) > 0.4 ? crew.go(crew.to(m, post), { mx: Math.sin(crew.to(m, post)) * 0.85, mz: Math.cos(crew.to(m, post)) * 0.85 }) : ((m.home = true), { yaw: way })) : crew.go(way, { sprint: true, act: did('blow', s > T + 3.4 && crew.gap(m, me) < 2.3) }); };
})(); })(); { const c = window.game().view.clues.root; Object.defineProperty(c, 'visible', { get: () => false, set() {} }); window.game().view.clues.glows = () => []; } { const V = window.game().view, F = V.finale, had = F.lamps.bind(F), C = V.moon.color.constructor, moon = new C('#a9c0ee'); let hx = 0, hz = 0, x, z;
  F.lamps = (world, ...r) => { const p = world.players[0], k = world.players.find((q) => q.role === 'killer'), c = V.camera.position;
    if (x !== undefined) { const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz); if (d > 1e-4) { const g = Math.min(1, d * 0.8); hx += (dx / d - hx) * g; hz += (dz / d - hz) * g; } } x = p.x; z = p.z;
    const dx = c.x - k.x, dz = c.z - k.z, l = Math.hypot(dx, dz) || 1;
    return [...had(world, ...r), { x: p.x + hx * 3.4, y: p.y + 2.4, z: p.z + hz * 3.4, power: 4, color: moon, reach: 7 }, { x: k.x + (dx / l) * 1.7, y: k.y + 2.3, z: k.z + (dz / l) * 1.7, power: 8, color: moon, reach: 5 }]; }; }
 return said; })(); { const c = window.game().view.clues.root; Object.defineProperty(c, 'visible', { get: () => false, set() {} }); window.game().view.clues.glows = () => []; } { const k = crew.killer, me = t.world().players[0], m = window.game().view.people[k.id].motion, had = m.look.bind(m), more = crew.each; let now = 0; if (typeof m.look !== 'function') throw new Error('no look'); /* and he does not blink just as the camera reaches him */ if (typeof m.lid !== 'number') throw new Error('no lid'); let lid = m.lid; Object.defineProperty(m, 'lid', { configurable: true, get: () => lid, set: (x) => { lid = now > 4 ? Math.max(1, x) : x; } });
  crew.each = (s) => { now = s; more?.(s); }; m.look = (p, mood, ...rest) => had(p, now > 4 ? { ...mood, look: { x: me.x, y: me.y, z: me.z } } : mood, ...rest); }
 return said; }
};
