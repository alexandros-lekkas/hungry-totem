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
  "pre": 1.2,
  "sec": 5.5,
  "shutter": 0.5
},
setup: async () => { const said = await (async () => { const said = await (async () => { const said = await (async function anonymous(
) {
const w = t.world(), [me] = w.players, k = crew.killer, V = window.game().view, FIN = V.finale, did = crew.once(); crew.only(me, k); t.sim().tickTotem = () => {}; w.bloodMoon = false; V.red = 0;
  // A straight free stretch beside the camp.
  const l = crew.lane(47, { room: 2.7, flat: 0.35, back: 9, lush: true, who: 0 }), said = { x: l.x, z: l.z }, dir = () => l.way, ux = Math.sin(l.way), uz = Math.cos(l.way), out = (p) => (p.x - l.x) * ux + (p.z - l.z) * uz, off = (p) => (p.x - l.x) * uz - (p.z - l.z) * ux;
  // The ground under a camera is the mean of what lies about it: it glides over bumps.
  const floor = (o, side = 0) => { let y = 0; for (let i = -4; i <= 4; i++) { const q = l.at(o + i * 0.7, side); y += crew.ground(q.x, q.z); } return y / 9; };
  const at = (o, side, up) => { const q = l.at(o, side); return [q.x, Math.max(floor(o), side ? floor(o, side) : -9) + up, q.z]; };
  // What the camera follows: the runner without his bobbing.
  const glide = (p, v) => { let was, o = 0, n = 0; return (s) => { if (was === undefined || s < was || s - was > 0.5) { o = out(p); n = off(p); } else { const d = s - was; o += v() * d; const g = 1 - Math.exp(-3 * d); o += (out(p) - o) * g; n += (off(p) - n) * (1 - Math.exp(-1.6 * d)); } was = s; return [o, n]; }; };
  const lamps0 = FIN.lamps.bind(FIN), C = V.moon.color.constructor; let own = () => []; FIN.lamps = (...x) => [...lamps0(...x), ...own()];
  const lamp = ([x, y, z], power, color, reach) => ({ x, y, z, power, color: new C(color), reach });
    const p = l.at(13.4, 0), q = l.at(7.6, -5.6); const V0 = dir(15); t.put(me, p.x, p.z, V0); t.put(k, q.x, q.z, V0 + 0.9); let now = -2;
    crew.cast[0] = () => (now < 1.1 ? crew.go(V0, { mx: Math.sin(V0) * 0.32, mz: Math.cos(V0) * 0.32 }) : { yaw: V0 });
    crew.cast[k.id] = (m) => { const g = l.at(10.4, -2.5), far = crew.gap(m, g), v = crew.to(m, g); return now > 1.7 && far > 0.25 && !did.done ? crew.go(v, { mx: Math.sin(v) * 0.45, mz: Math.cos(v) * 0.45, yaw: crew.to(m, me) }) : { yaw: crew.to(m, me) }; };
    const e0 = crew.each; crew.each = (s) => { now = s; e0?.(s); me.lantern = true; };
    const L = l.at(20, 3.2), R = l.at(19.6, -3.4); act.play(me, { moves: [[1.3, 0.5, { head: [L.x, me.y + 1.2, L.z], heed: 0.8, eyes: [L.x, me.y + 1.2, L.z] }], [2.9, 0.35, { head: [R.x, me.y + 1.1, R.z], eyes: [R.x, me.y + 1.1, R.z] }], [1.2, 0.5, { wide: 1.05, tall: 1.18, slant: 0.6, smile: -0.2, mouth: 0.26, up: 0.03, down: 0.05 }]], blinks: [0.5, 2.3] });
    window.cam = (s) => { const c = crew.ease(s, -1.2, 5.4); return { from: at(21.2 - 0.9 * c, 1.2 - 0.1 * c, 1.15), to: at(14, -0.55, 1.3), fov: 33 }; };
    own = () => [lamp(at(out(k) - 1.4, off(k) - 1.2, 3), 8 * crew.ease(now, 1.2, 2.6), '#7fa8ff', 6)]; return { said };
})(); { const c = window.game().view.clues.root; Object.defineProperty(c, 'visible', { get: () => false, set() {} }); window.game().view.clues.glows = () => []; }
 return said; })(); { const c = window.game().view.clues.root; Object.defineProperty(c, 'visible', { get: () => false, set() {} }); window.game().view.clues.glows = () => []; } { const m = window.game().view.people[0].motion; if (typeof m.fear !== 'number') throw new Error('no fear'); let f = Math.min(0.5, m.fear); Object.defineProperty(m, 'fear', { configurable: true, get: () => f, set: (x) => { f = Math.min(0.5, x); } }); }
 return said; })(); { const c = window.game().view.clues.root; Object.defineProperty(c, 'visible', { get: () => false, set() {} }); window.game().view.clues.glows = () => []; } { const o = window.game().view.people[0].motion.own; if (o) { o[1].out += 0.24; o[1].bend += 1.1; } }
 return said; }
};
