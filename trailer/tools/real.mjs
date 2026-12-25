/**
 * A grey shot, played by the game's own people in the game itself. The acting is worked out before the page opens and only played back there.
 * real(shot, { who: { name: 'me' | 'a' | 'b' | 'd' | 'k' }, place: 'code: { x, y, z, yaw } of the stage in the world', before, after: 'code', ...how the match is opened })
 * `lists`: { NAME: (s) => numbers } can be read in the page with read(NAME, now); `picture` is called before every picture.
 * `lit`: who of `who` carries his lantern (right hand). `faces`: [{ who, near, side, up, power, color, reach, from, to }], small lamps that go with a head: `near` metres towards
 * the camera, `side` to the right of the picture, `up` above. Coloured, so that the game gives them no glow in the mist.
 * `green`: { name: second } from when on the hands are green. `birds: false`: no animals before the lens.
 * Second 0 of the scene is `from` of the grey shot. The deck of the boat goes where the grey deck went.
 */
import { readFileSync } from 'node:fs';
import { perform, playing } from './body.mjs';
import { S, base } from './common.mjs';
const frames = JSON.parse(readFileSync(new URL('./frames.json', import.meta.url), 'utf8')), FLOOR = -0.52, HZ = 120;
const round = (v) => Math.round(v * 1e5) / 1e5;
export function real(shot, { who, place, before = '', after = '', lift = 0, pre = 1, lists = {}, lit = [], faces = [], green = {}, birds = true, ...how }) {
  const cast = Object.fromEntries(Object.entries(shot.cast).map(([n, c]) => [n, { ...frames[c.key], ...c.act(frames[c.key], frames) }]));
  const perf = perform(cast, { from: shot.from - pre - 0.4, to: shot.to + 0.3 }), t0 = shot.from - pre - 0.4, n = Math.ceil((shot.to + 0.3 - t0) * HZ);
  // Camera and boat as lists too, so that nothing of the grey shot has to run in the page.
  const list = (f) => Array.from({ length: n + 1 }, (_, i) => f(t0 + i / HZ, perf).map(round));
  const cam = list((s) => { const c = shot.cam(Math.max(s, shot.from)); return [...c.from, ...c.to, c.fov]; }), deck = shot.deck && list((s) => { const d = shot.deck(s); return [d.x ?? 0, (d.y ?? 0) - FLOOR + lift, d.z ?? 0, d.pitch ?? 0, d.yaw ?? 0, d.roll ?? 0]; });
  const signs = (n) => (cast[n].signs ?? []).map((g) => ({ to: 99, curl: 0.1, ...g }));
  const actors = Object.keys(cast).map((n) => `{ p: ${who[n]}, deck: ${!!shot.cast[n].deck}, hz: ${perf[n].hz}, from: ${perf[n].from}, n: ${perf[n].n}, signs: ${JSON.stringify(signs(n))}, rows: '${Buffer.from(perf[n].rows.buffer).toString('base64')}' }`);
  return { ...base, rel: true, pre, sec: shot.to - shot.from, ...how, setup: S(`${before}
  const PLACE = ${place}, FROM = ${shot.from}, T0 = ${t0}, HZ = ${HZ}, CAM = ${JSON.stringify(cam)}, DECK = ${JSON.stringify(deck ?? null)}, V = window.game().view, FIN = V.finale;
  const read = (l, s) => { const u = Math.min(l.length - 1.001, Math.max(0, (s - T0) * HZ)), i = Math.floor(u), k = u - i; return l[i].map((v, j) => v + (l[i + 1][j] - v) * k); };
  const world = ([x, y, z]) => [PLACE.x + x * Math.cos(PLACE.yaw) + z * Math.sin(PLACE.yaw), PLACE.y + y, PLACE.z - x * Math.sin(PLACE.yaw) + z * Math.cos(PLACE.yaw)];
  ${Object.entries(lists).map(([n, f]) => `const ${n} = ${JSON.stringify(list(f))};`).join('\n  ')}
  let picture = () => {}, more, now = FROM;
  const LIT = [${lit.map((n) => who[n]).join()}], lamps0 = FIN.lamps.bind(FIN), FACES = [${faces.map(({ who: n, near = 1.1, side = 0.6, up = 0.25, power = 2.6, color = '#ffc890', reach = 3, from = -99, to = 99 }) => `[${who[n]}.id, ${near}, ${side}, ${up}, ${power}, new V.moon.color.constructor('${color}'), ${reach}, ${from}, ${to}]`).join(', ')}];
  FIN.lamps = (...x) => [...lamps0(...x), ...FACES.map(([id, near, side, up, power, color, reach, from, to]) => { const m = V.people[id]?.bones[2]?.matrixWorld.elements, c = V.still?.from; if (!m || !c || now < from || now > to) return; const w = [c[0] - m[12], c[2] - m[14]], l = Math.hypot(...w) || 1, i = w[0] / l, j = w[1] / l;
    return { x: m[12] + i * near + j * side, y: m[13] + 0.17 + up, z: m[14] + j * near - i * side, power: power * Math.min(1, (now - from) / 0.25), color, reach }; }).filter(Boolean)];
  // A loose thing of the island is put somewhere else on the stage's own metres, and lies still.
  const lay = (kind, near, out, side, y) => { const w = t.world(), o = w.props.map((p, i) => [p, i]).filter(([p]) => p.kind === kind).sort(([p], [q]) => crew.gap(p, near) - crew.gap(q, near))[0]; if (!o) return; const q = at(out, side), b = t.sim().physics.props[o[1]]; Object.assign(o[0], { x: q.x, y, z: q.z }); b.setTranslation({ x: q.x, y, z: q.z }, true); b.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true); b.setLinvel({ x: 0, y: 0, z: 0 }, true); b.setAngvel({ x: 0, y: 0, z: 0 }, true); };
  const ACTORS = [${actors.join(',\n    ')}], play = (${playing})();
  for (const q of ACTORS) { const b = atob(q.rows), v = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) v[i] = b.charCodeAt(i); q.rows = new Float32Array(v.buffer); if (!q.deck) q.place = PLACE; else for (let i = 0; i < q.n; i++) q.rows[i * 58 + 34] += ${FLOOR}; q.person = V.people[q.p.id]; play(q.person, q, () => now); }
  const GREEN = new Map([${Object.entries(green).map(([n, s]) => `[${who[n]}.id, ${s}]`).join()}]), wet = (person, from) => { for (const h of person.signs?.hands.values() ?? []) if (!h.green) { const own = h.mesh.material; h.green = new person.face.ball.material.constructor({ color: '#45cf70', emissive: '#1fa84a', emissiveIntensity: 0.55, roughness: 0.22 }); Object.defineProperty(h.mesh, 'material', { get: () => (now >= from ? h.green : own), set() {} }); } };
  if (DECK) {
    // The game shows the deck only in its own ending, and would hide who sits there: it measures from the boat's middle, not from the island's.
    V.match.add(FIN.deck);
    for (const q of ACTORS) if (q.deck) { const r = q.person.root, all = r.traverse; r.userData.gone = false; r.userData.dark = true; all.call(r, (c) => { c.layers.enable(0); if (c.userData.casts) [c.castShadow, c.userData.casts] = [true, false]; }); r.traverse = (f) => { all.call(r, f); all.call(r, (c) => c.layers.enable(0)); }; }
    for (const o of V.items) Object.defineProperty(o, 'visible', { get: () => false, set() {} });
  }
  // While its engine runs the boat calls through the mist, a pulse of light every second or so. In a film that is a flicker: here it holds still, at a glimmer.
  Object.defineProperty(V, 'turn', { get: () => 0.45, set() {} });
  if (${!birds}) Object.defineProperty(V.creatures.root, 'visible', { get: () => false, set() {} });
  const played = FIN.play.bind(FIN);
  FIN.play = (i, person, dt, time) => { const q = ACTORS.find((q) => q.p.id === i); if (q === ACTORS[0]) picture(dt, time); if (!q) return played(i, person, dt, time); const home = q.deck ? FIN.deck : V.match; if (person.root.parent !== home) home.add(person.root); person.update(q.p, dt, time); person.root.visible = true; if (GREEN.has(i)) wet(person, GREEN.get(i)); return true; };
  if (DECK) FIN.float = (boat) => { const [x, y, z, p, w, r] = read(DECK, now), g = world([x, y, z]); boat.position.set(...g); boat.rotation.order = 'YXZ'; boat.rotation.set(p, PLACE.yaw + w, r); FIN.deck.position.copy(boat.position); FIN.deck.rotation.copy(boat.rotation); FIN.deck.updateMatrix(); FIN.deck.matrixWorld.copy(FIN.deck.matrix); return 0; };
  // The match goes on underneath: whoever acts stands there about where he is seen, those in the boat on the pier beside it.
  const each0 = crew.each; crew.each = (s) => { now = s + FROM; each0?.(s); for (const q of ACTORS) { q.p.lantern = LIT.includes(q.p); q.p.stamina = 100; if (q.deck || !q.person) continue; const i = Math.max(0, Math.min(q.n - 1, Math.round((now - q.from) * q.hz))) * 58, [x, , z] = world([q.rows[i + 33], 0, q.rows[i + 35]]); t.put(q.p, x, z, PLACE.yaw + q.rows[i + 36], { y: PLACE.y + q.rows[i + 34] }); } for (const p of window.game().session.world.players) p.lantern = LIT.some((l) => l.id === p.id); };
  window.cam = (s, tall) => { const c = read(CAM, s + FROM); return { from: world(c.slice(0, 3)), to: world(c.slice(3, 6)), fov: tall ? c[6] * 1.45 : c[6] }; };
  ${shot.totem ? `const HEAD = ${JSON.stringify(list((s, p) => { const h = shot.totem(s, p); return [...h.at, ...h.turn, h.size, h.maw, h.look, h.moved ?? 0]; }))}, T = V.tempter; T.update = () => {};
  picture = (dt, time) => { const h = read(HEAD, now), b = T.body.root; T.root.visible = b.visible = h[1] > -1.45 * h[6]; T.earth.root.visible = T.heart.visible = false; b.position.set(...world(h.slice(0, 3))); b.rotation.order = 'YXZ'; b.rotation.set(h[3], h[4] + PLACE.yaw, h[5]); b.scale.setScalar(h[6]);
    T.body.update({ belly: 50, talk: 0, bloodMoon: false, tempt: 1, maw: h[7], near: { yaw: h[8], pitch: 0 }, moved: h[9] }, dt, time); const f = h[4], g = world([h[0] + Math.sin(f) * 0.9 * h[6], h[1] + 0.75 * h[6], h[2] + Math.cos(f) * 0.9 * h[6]]); Object.assign(T.light, { x: g[0], y: g[1], z: g[2], power: b.visible ? 4 * h[6] * Math.min(1, Math.max(0, h[1] / h[6] + 1.2)) : 0 }); more?.(dt, time); };` : ''}
  ${after}`) };
}
