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
  "pre": 0.2,
  "sec": 6.4
},
setup: async () => { const said = await (async () => { const said = await (async () => { const said = await (() => { window.game().controls.first = false; window.cam = () => ({ play: true }); return (() => {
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


  crew.only(me, a, b, d, k); V.creatures?.root.scale.setScalar(0.0001); parts(0.5); on(me, 11, -0.3); on(k, 9.4, 0.2); on(a, 20.4, 3.9, yaw + PI, 0.7); on(b, 18.4, 3.5, yaw + PI, 0.7); on(d, 19.4, 3.7, yaw + PI, 0.7); crew.each = () => { fresh(me, k); V.loss = 0; if (false) { sim.weight.glow[d.id] = 3; d.mark = 3; } };
  window.probe = () => w.phase + ' ' + V.finale.on + ' ' + [me, a, b, d, k].map((p) => p.status).join(',');
  crew.cast[0] = (m, s) => ({ yaw: crew.to(m, boat) + sway(s), pitch: 0.1 }); crew.cast[k.id] = (m, s) => (crew.gap(m, me) > 1.6 ? after(m, me, 1.5) : { yaw: crew.to(m, me) });
})(); })(); { const c = window.game().view.clues.root; Object.defineProperty(c, 'visible', { get: () => false, set() {} }); window.game().view.clues.glows = () => []; } { const V = window.game().view, F = V.finale, had = F.lamps.bind(F), C = V.moon.color.constructor, moon = new C('#a9c0ee'); let hx = 0, hz = 0, x, z;
  F.lamps = (world, ...r) => { const p = world.players[0], k = world.players.find((q) => q.role === 'killer'), c = V.camera.position;
    if (x !== undefined) { const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz); if (d > 1e-4) { const g = Math.min(1, d * 0.8); hx += (dx / d - hx) * g; hz += (dz / d - hz) * g; } } x = p.x; z = p.z;
    const dx = c.x - k.x, dz = c.z - k.z, l = Math.hypot(dx, dz) || 1;
    return [...had(world, ...r), { x: p.x + hx * 3.4, y: p.y + 2.4, z: p.z + hz * 3.4, power: 4, color: moon, reach: 7 }, { x: k.x + (dx / l) * 1.7, y: k.y + 2.3, z: k.z + (dz / l) * 1.7, power: 8, color: moon, reach: 5 }]; }; }
 return said; })(); { const c = window.game().view.clues.root; Object.defineProperty(c, 'visible', { get: () => false, set() {} }); window.game().view.clues.glows = () => []; } { const F = window.game().view.finale, e9 = crew.each; window.glide = []; if (!Array.isArray(F.cast)) throw new Error('no cast');
  crew.each = (s) => { e9?.(s); for (const a of F.cast) { if (window.glide.length < 400 && s > 3.2) { const m = window.game().view.people[a.p.id]?.motion, w = m?.want; window.glide.push([+s.toFixed(2), a.p.id + ' ' + a.how + ' bench ' + a.seat?.bench + ' speed ' + a.p.speed?.toFixed?.(2) + ' v ' + a.p.vx?.toFixed(1) + ' ' + a.p.vz?.toFixed(1) + ' bent ' + m?.bent?.toFixed?.(2) + ' run ' + m?.run?.toFixed?.(2) + ' carry ' + a.p.carry + ' emote ' + a.p.emote + ' ground ' + a.p.grounded + ' act ' + a.mood.act + ' look ' + a.p.look + ' arms ' + m?.arms + ' mode ' + (m?.mode ?? m?.was) + ' startle ' + m?.startle?.much + ' girth ' + m?.girth + ' gun ' + m?.gun + ' labour ' + JSON.stringify(m?.labour, (k, v) => (typeof v === 'object' && k && k !== 'now' ? undefined : v))?.slice(0, 200) + ' lifts ' + m?.lifts?.on + ' WANT ' + [...(w ?? [])].map((x) => +x.toFixed(2)).join() + ' IS ' + Object.entries(m ?? {}).filter(([k, v]) => (Array.isArray(v) || ArrayBuffer.isView(v)) && v.length === w?.length && typeof v[0] === 'number').map(([k, v]) => k + ':' + [...v].map((x) => +x.toFixed(2)).join()).join(' ; ') + ' HANDS ' + JSON.stringify(window.game().view.people[a.p.id]?.hands?.map?.((h) => h.toArray?.().map((x) => +x.toFixed(2)))) + ' size ' + m?.size]); } if (a.how === 'ride') Object.assign(a.p, { carry: -1, speed: 0, vx: 0, vy: 0, vz: 0 }); } }; }
 return said; })(); { const c = window.game().view.clues.root; Object.defineProperty(c, 'visible', { get: () => false, set() {} }); window.game().view.clues.glows = () => []; } for (const x of window.game().view.people) { const m = x?.motion; if (!m) continue; if (typeof m.wade !== 'number') throw new Error('no wade'); Object.defineProperty(m, 'wade', { configurable: true, get: () => 0, set: () => {} }); }
 return said; }
};
