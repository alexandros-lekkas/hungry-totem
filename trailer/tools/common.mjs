/** The pier, the end of a match, the run and the camp: where they are and who stands there. */
export const P = `const w = t.world(), [me] = w.players, [a, b, d] = crew.mates, k = crew.killer, { boat, pier } = window.game(), yaw = pier.yaw, u = { x: Math.sin(yaw), z: Math.cos(yaw) }, n = { x: u.z, z: -u.x };
  const at = (out, side, y) => { const q = { x: boat.x + u.x * (out - 20) + n.x * (side - 3.6), z: boat.z + u.z * (out - 20) + n.z * (side - 3.6) }; return y === undefined ? q : [q.x, y, q.z]; };
  const on = (p, out, side, look = yaw, y = 1.3) => { const q = at(out, side); t.put(p, q.x, q.z, look, { y }); return p; };
  const still = (from, to, fov, tallFov = fov * 1.45, more = {}) => { window.cam = (s, tall) => ({ from, to, fov: tall ? tallFov : fov, ...more }); };
  t.sim().tickTotem = () => {}; w.bloodMoon = false; window.game().view.red = 0;
  const parts = (x) => { t.sim().parts.forEach((i) => { i.holder = -2; }); w.engine = x ? 1 : 0; w.sailing = x; };
  const did = crew.once();`;
export const END = `crew.only(me, a, b, d, k); d.role = 'traitor'; t.sim().weight.deeds.set(d.id, ['tell']); parts(2.2);
  on(a, 19.6, 0.2); on(b, 17.8, -0.4); on(d, 18.8, 0.6); on(me, 8, 0); on(k, 2, 0);
  crew.each = () => { t.sim().weight.glow[d.id] = 2; };
  crew.cast[0] = (m) => crew.gap(m, at(11, 0)) > 0.5 && m.x ? crew.go(yaw, { sprint: true }) : { yaw };
  crew.cast[k.id] = () => crew.go(yaw, { mx: u.x * 0.5, mz: u.z * 0.5 });
  const F = () => window.game().view.finale, part = (p) => F().cast.find((o) => o.p.id === p.id);
  const deck = (x, y, z) => { const q = F().deck?.localToWorld({ x, y, z, applyMatrix4(m) { const e = m.elements; return { x: e[0] * x + e[4] * y + e[8] * z + e[12], y: e[1] * x + e[5] * y + e[9] * z + e[13], z: e[2] * x + e[6] * y + e[10] * z + e[14] }; } }); return q ? [q.x, q.y, q.z] : at(20, 3.6, 1); };`;
export const RUN = `crew.only(me, a, b, d, k); parts(20); on(me, 6, 0.1); on(k, 3.4, 0.55); on(a, 19.4, 3.9, yaw + 3.1, 0.7); on(b, 20.6, 3.3, yaw + 3.1, 0.7); on(d, 18.6, 3.5, yaw + 3.1, 0.7);
  crew.cast[0] = (m) => { m.stamina = 100; return crew.go(yaw, { sprint: true }); }; crew.cast[k.id] = (m) => { m.stamina = 100; return crew.go(yaw, { sprint: true }); };
  crew.cast[a.id] = crew.cast[b.id] = (m) => ({ yaw: crew.to(m, me) }); crew.cast[d.id] = (m, s) => ({ yaw: crew.to(m, me), emote: did('come', s > 0.2) ? 3 : 0 });`;
export const S = (body) => new Function(`${P}\n${body}`);
export const base = { look: 'fisherman', looks: [0, 1, 2, 3, 4] };
/** Two or three lamps so that faces can be judged. The film brings its own light. */
export const GLOW = `const V = window.game().view, lampsOf = V.finale.lamps.bind(V.finale); let glow = () => []; V.finale.lamps = (...l) => [...lampsOf(...l), ...glow()];
  const tone = (h) => new V.moon.color.constructor(h), WARM = tone('#ffb26b'), COLD = tone('#7fa8ff'), lamp = ([x, y, z], power, color, reach = 9) => ({ x, y, z, power, color, reach });`;

export const MORE = `
  const people = (p) => V.people[p.id], CALMLY = -9;
  const thumb = (side, from, to) => ({ side, kind: 'thumb', from, to, ahead: [side === 'R' ? 0.35 : -0.35, 0.1, 1], back: [side === 'R' ? -1 : 1, 0.05, 0.2] });
  /** The hand that makes a sign is a mesh of its own, without the wet green of the game's hands: it gets it here. */
  let paint; const wetHands = (p) => { const hands = people(p)?.signs?.hands; hands?.forEach((h) => { if (h.done) return; h.done = true; paint ??= Object.assign(h.mesh.material.clone(), { map: null, vertexColors: false, roughness: 0.22, emissiveIntensity: 0.55 }); paint.color.set('#2f9a49'); paint.emissive.set('#1d9c40'); Object.defineProperty(h.mesh, 'material', { get: () => paint, set() {} }); }); };
  /** The dance somebody knows again: both arms up and wide, the hip far out, on the game's own steps (0.52 s a count). */
  const dance = (p, from, face = {}) => { const g = (s) => { const v = Math.sin(((s - from) / 0.52) * Math.PI); return Math.tanh(2.4 * v) * act.ease(s, from, from + 0.3); };
    const arm = (k) => (s) => { const w = g(s); return { chest: [k * 0.36 + 0.34 * w, 0.6 + 0.2 * w * k, 0.12] }; };
    act.play(p, { moves: [[CALMLY, 0, { ...face }], [from, 0.28, { L: arm(1), R: arm(-1), elbowL: 0.35, elbowR: 0.35 }, 'pop']],
      signs: ['L', 'R'].map((side) => ({ side, kind: 'open', from: from + 0.05, ahead: [side === 'L' ? 0.3 : -0.3, 1, 0.1], back: [0, 0.05, -1], curl: 0.15 })),
      also: (s) => { const w = g(s); return { x: -0.2 * w, rock: -0.34 * w, side: 0.5 * w, tilt: -0.2 * w, y: -0.03 * (1 - Math.abs(w)) }; } }); };
  const keep = (p, teach) => { const h = people(p)?.motion; if (h && keep.body !== h) { keep.body = h; act.on.delete(p.id); teach(); } };
  const quiet = () => { V.creatures?.root.scale.setScalar(0.0001); };
  const fix = (id, o) => { for (const v of [w, window.game().session.world]) for (const [n, f] of Object.entries(o)) Object.defineProperty(v.players[id], n, { configurable: true, enumerable: true, get: f, set() {} }); };`;
export const CAMP = `const c = t.place('camp'), A = 0.5, q = (X, Z, up) => { const x = c.x + Math.cos(A) * X + Math.sin(A) * Z, z = c.z - Math.sin(A) * X + Math.cos(A) * Z; return up === undefined ? { x, z } : [x, y + up, z]; }, y = crew.ground(c.x, c.z);
  crew.only(me, a, b, d, k); const dark = () => { for (const p of w.players) p.lantern = false; for (const p of window.game().session.world.players) p.lantern = false; V.lanterns.forEach((l) => l.traverse((o) => o.layers.set(5))); };
  const HOLE = [1.05, -0.35], SIT = [[a, -2.0, 0.5], [b, -1.35, 1.15], [me, 2.05, 0.5], [d, 2.75, 1.05]];
  const sit = () => SIT.forEach(([p, X, Z]) => { const o = q(X, Z), h = q(HOLE[0], HOLE[1] + 1.6); t.put(p, o.x, o.z, crew.to(o, h)); crew.cast[p.id] = () => ({ yaw: crew.to(p, h), emote: did('s' + p.id, true) ? 7 : 0 }); });
  const fisher = (X, Z) => { const o = q(X, Z); t.put(k, o.x, o.z, A); };
  const lights = () => [lamp(q(0.2, 3.2, 1.7), 9, WARM), lamp(q(3.6, 3.6, 2.4), 6, COLD), lamp(q(1.2, -2.2, 2.6), 7, COLD, 6)];`;
