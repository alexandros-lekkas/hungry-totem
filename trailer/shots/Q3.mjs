export default { ...{
  "look": "hermit",
  "looks": [
    0,
    1,
    2,
    3,
    4
  ],
  "role": "survivor",
  "pre": 0.05,
  "map": 30064771079,
  "sec": 5.6
},
setup: async () => { const said = await (async () => { const said = await (() => { window.game().controls.first = false; window.cam = () => ({ play: true }); return (() => { const flip = (r) => Math.atan2(Math.sin(r), Math.cos(r));const looksOf = ([moon, end]) => { const H = [{ x: -3.4, z: -2.3 }, { x: -3.3, z: 1.9 }, { x: -0.6, z: 2.3 }, { x: -1, z: -0.4 }], E = { x: 1.45, z: -1.3 }, W = [{ x: -4.3, z: -0.2 }, { x: 1.4, z: 3.3 }, { x: -2.2, z: 3.3 }, { x: 4.3, z: 0.6 }, { x: -0.4, z: -3.3 }], pt = (i) => (i < 4 ? H[i] : i === 4 ? E : W[i - 5]);
  return H.map((_, k) => { const to = [0, 1, 2, 3].filter((i) => i !== k && !(k === moon && i === end) && !(k === end && i === moon)); if (k === end) to.push(4); const ang = (i) => Math.atan2(pt(i).x - H[k].x, pt(i).z - H[k].z), ap = (x, y) => Math.abs(flip(ang(x) - ang(y))); while (to.length < 4) to.push([5, 6, 7, 8, 9].filter((i) => !to.includes(i)).sort((x, y) => Math.min(...to.map((q) => ap(y, q))) - Math.min(...to.map((q) => ap(x, q))) || x - y)[0]); return to.sort((x, y) => ang(y) - ang(x)); }); };
  const g = window.game(), V = g.view, w = t.world(), sim = t.sim(), [me] = w.players, [a] = crew.mates, l = g.locks[0], v = w.vaults[0];
  if (V.effects?.firm) V.effects.firm.update = () => undefined; sim.tickTotem = () => {}; w.bloodMoon = false; V.red = 0;
  const f = (x, z) => ({ x: l.x + Math.cos(l.turn) * x + Math.sin(l.turn) * z, z: l.z - Math.sin(l.turn) * x + Math.cos(l.turn) * z }), did = crew.once(), PI = Math.PI;
  const set = (p, x, z, tx, tz) => { const q = f(x, z); t.put(p, q.x, q.z, crew.to(q, f(tx, tz)), { y: l.y + 0.02 }); };
  /** The look follows like a hand on a mouse: a soft spring. */
  let yaw, vel = 0, last = 0; const turnTo = (goal, s, k) => { yaw ??= goal; const dt = Math.min(0.05, Math.max(0, s - last)); last = s; const d = flip(goal - yaw); vel += (d * k * k - 2 * k * vel) * dt; yaw += vel * dt; return yaw + Math.sin(s * 2.3) * 0.008; };
  /** Way points in the house: {at:[x,z], near, look:[x,z] or 'way', tap, wait, run}. */
  const walk = (list) => { let n = 0, since = 0; const log = window.takeLog = []; return (m, s) => {
    const p = list[Math.min(n, list.length - 1)], q = f(...p.at), way = crew.to(m, q), far = crew.gap(m, q); const goal = p.look === 'way' ? way : crew.to(m, f(...p.look));
    let press = false; const there = far < (p.near ?? 0.35) || p.stay;
    if (n < list.length && there && (!p.until || p.until(s, m))) { press = !!p.tap; log.push([n, +s.toFixed(2)]); n++; since = s; }
    const v = p.stay || (there && p.until) ? 0 : p.v ?? 1; const o = { yaw: turnTo(goal, s, p.k ?? 6), pitch: p.pitch ?? 0.06, mx: Math.sin(way) * v, mz: Math.cos(way) * v, sprint: v === 1 && p.run !== false, tapUse: press, use: press }; return o; }; };
  crew.each = () => { me.stamina = a.stamina = 100; };


  const Y = l.y, cam = { p: undefined, q: undefined, vp: [0, 0, 0], vq: [0, 0, 0], fov: 58, last: 0 };
  const world = (x, y, z) => { const o = f(x, z); return [o.x, Y + y, o.z]; }, home = (p) => { const s = Math.sin(l.turn), c = Math.cos(l.turn), dx = p.x - l.x, dz = p.z - l.z; return [dx * c - dz * s, dx * s + dz * c]; };
  const spring = (x, vx, goal, k, dt) => x.map((o, i) => { vx[i] += ((goal[i] - o) * k * k - 2 * k * vx[i]) * dt; return o + vx[i] * dt; });
  /** Where the camera wants to be and look, in house metres: a function of the hero and what has happened. */
  const shoot = (s, goal) => { const dt = Math.min(0.05, Math.max(0, s - cam.last)); cam.last = s; const G = goal(s, home(me)); const P = world(...G.p), Q = world(...G.q); if (!cam.p) { cam.p = P; cam.q = Q; cam.fov = G.fov ?? 58; }
    cam.k = cam.k === undefined ? G.k : cam.k + (G.k - cam.k) * Math.min(1, dt * 5); cam.p = spring(cam.p, cam.vp, P, cam.k, dt); cam.q = spring(cam.q, cam.vq, Q, cam.k * 1.5, dt); cam.fov += ((G.fov ?? 58) - cam.fov) * Math.min(1, dt * 3);
    const u = (n) => Math.sin(s * 0.9 + n) * 0.008 + Math.sin(s * 1.7 + n * 2.3) * 0.004; window.STILL = { from: cam.p.map((x, i) => x + u(i)), to: cam.q.map((x, i) => x + u(i + 4)), fov: cam.fov, film: 1 }; };
  const outside = (m, back = 2.9) => { const h = home(m), way = Math.atan2(m.vx, m.vz) - l.turn; return { p: [h[0] - Math.sin(way) * back, 1.75 + (m.y - Y), h[1] - Math.cos(way) * back], q: [h[0] + Math.sin(way) * 3, 1.05 + (m.y - Y), h[1] + Math.cos(way) * 3], k: 6, fov: 60 }; };

  window.got = undefined; crew.only(me, crew.killer); window.held = undefined; V.eye.hidesMe = () => false; v.answer = [1, 2, 3, 0]; v.got = 3; v.lit = 0; v.push = [3, w.time - 5]; set(me, -0.72, -1.72, -1.3, -2.7);
  let has, out; const wants = (s, h) => (out ? { ...outside(me, 3.1), k: Math.min(5, 2.4 + (s - out) * 3) } : has ? { p: [1.9, 1.75, 2.5], q: [h[0] + 0.3, 1.05, h[1]], k: 3.2, fov: 56 } : v.open && w.time > v.since + 0.8 ? { p: [1.9, 1.75, 2.5], q: [2.95, 1.05, -1.5], k: 2.3, fov: 54 } : { p: [0.5, 1.85, 2.7], q: [0.95, 1.15, -1.6], k: 2.3, fov: 56 }); const each = crew.each; crew.each = (s) => { each(); const h = home(me); if (me.carry >= 0) has ??= s; if (has && h[0] > 4.4) out ??= s; shoot(s, wants); };
  crew.cast[0] = walk([{ at: [-0.72, -1.72], stay: 1, tap: 1, look: [-1.3, -2.7], until: (s) => s > 0.45 }, { at: [-0.72, -1.72], stay: 1, look: [-1.3, -2.7], until: () => v.open && w.time > v.since - 0.1 }, { at: [-0.72, -1.72], stay: 1, look: [2.6, -1.0], k: 9, until: () => w.time > v.since + 0.42 }, { at: [0.6, -0.8], near: 0.45, look: 'way', k: 9 }, { at: [3.0, 0.1], near: 0.4, look: 'way', k: 9 }, { at: [3.1, -1.42], near: 0.2, look: 'way', k: 9 }, { at: [3.1, -1.42], stay: 1, tap: 1, look: [3.1, -2.45], k: 9, until: (s) => (window.got ??= s) + 0.12 < s }, { at: [3.1, -1.42], stay: 1, look: [3.1, -2.45], k: 9, until: (s) => me.carry >= 0 && (window.held ??= s) + 0.2 < s }, { at: [3.15, 0.35], near: 0.4, look: 'way', k: 9 }, { at: [5.4, 1.1], near: 0.6, look: 'way', k: 8 }, { at: [30, 2.5], look: 'way', k: 5 }]);
  return [l.house];
})(); })(); crew.each(0); window.cam = () => window.STILL; if (!window.STILL) throw new Error('no camera'); return said; })(); { const c = window.game().view.clues.root; Object.defineProperty(c, 'visible', { get: () => false, set() {} }); window.game().view.clues.glows = () => []; } { const V = window.game().view, place = V.placeLights.bind(V), strong = (t) => (t < 0 ? 0.4 : 0.45 + 0.55 * t); let t; window.glide = [];
  V.placeLights = (world, i, time, dt) => { place(world, i, time, dt); const p = world.players[0], me = V.people[0], h = me?.handAt, lean = me?.lean ?? { x: 0, z: 0 }; if (!h) return;
    const x = h.x + Math.sin(p.yaw) * 0.8 + lean.x * 2 - p.x, z = h.z + Math.cos(p.yaw) * 0.8 + lean.z * 2 - p.z; let own, step, near = 0.06;
    for (const l of V.lights) if (l.intensity > 0) for (const q of [1, 0.75, 0.5, 0.25, -0.3]) { const far = Math.hypot(l.position.x - p.x - x * q, l.position.z - p.z - z * q); if (far < near) { near = far; own = l; step = q; } }
    window.glide.push([+time.toFixed(3), step ?? 'none', t && +t.toFixed(2)]); if (!own) return; const goal = Math.max(0.25, step); t = t === undefined ? goal : t + (goal - t) * (1 - Math.exp(-Math.max(0, dt) / 0.08));
    own.intensity *= strong(t) / strong(step); own.position.x = p.x + x * t; own.position.z = p.z + z * t; }; }
 return said; }
};
