/** What every story shot gets besides its own scene: warm light on the faces, a few lamps and repairs for single shots, the straw hat put right, the finer stone head in 4 and 7. */
import { grey } from './stone.mjs';
import { hat } from './hat.mjs';
import { NET } from './hull.mjs';
/** At the end of a scene, where everybody has a name. */
const more = (shot, code) => { const s = String(shot.setup), end = s.lastIndexOf('}'), last = s.lastIndexOf('return '), i = last > 0 && /^return [^;]*;\s*$/.test(s.slice(last, end)) ? last : end; return { shutter: 0.4, ...shot, setup: `${s.slice(0, i)}\n${code}\n${s.slice(i)}` }; };
/** A small warm lamp for each face: `near` metres off towards the camera, `side` to the right of the picture, `up` above. Coloured, so the game gives it no glow in the mist. */
const faces = (list) => `{ const V4 = window.game().view, before = V4.finale.lamps.bind(V4.finale), C4 = V4.moon.color.constructor;
  V4.finale.lamps = (...x) => [...before(...x), ...[${list.map(({ who, near = 1.1, side = 0.6, up = 0.25, power = 2.6, color = '#ffc890', reach = 3, when = '() => 1' }) => `() => { const m4 = V4.people[${who}.id]?.bones[2]?.matrixWorld.elements, c4 = V4.still?.from; if (!m4 || !c4) return; const w4 = [c4[0] - m4[12], c4[2] - m4[14]], l4 = Math.hypot(...w4) || 1, a4 = w4[0] / l4, b4 = w4[1] / l4;
    return { x: m4[12] + a4 * ${near} + b4 * ${side}, y: m4[13] + 0.17 + ${up}, z: m4[14] + b4 * ${near} - a4 * ${side}, power: ${power} * (${when})(window.cine?.s ?? 0), color: new C4('${color}'), reach: ${reach} }; }`).join(', ')}].map((f) => f()).filter(Boolean)]; }`;
// Light for what the faces' lamps do not reach, in the scene's own words.
const EXTRA = {
  // The red glow in his chest: half, so that the eyes stay green.
  s4: `{ const l4b = FIN.lamps; FIN.lamps = (...x) => l4b(...x).map((l) => (l.reach === 1.6 ? { ...l, power: l.power * 0.45 } : l)); }`,
  s7: NET,
  s2: `{ const g2 = glow; glow = () => g2().map((l) => (l.color === WARM ? { ...l, power: l.power * 0.35 } : l));
    // The game's own fire is made for a camera further off: half of it here.
    const put2 = V.placeLights; V.placeLights = function (...z) { put2.apply(this, z); for (const l of this.lights) if (l.distance === 9) l.intensity *= 0.55; }; }`,
  // Whoever sits in the boat hangs on the ending's deck, which is only there once an ending runs. No gulls, no loose things in the way.
  s1: `{ V.match.add(FIN.deck); V.creatures.root.scale.setScalar(0.0001);
    const P1 = t.world(), away = []; P1.props.forEach((p, i) => { for (let o = 4; o < 25; o += 0.5) for (const l of [-1.4, 0, 1.4]) { const q = at(o, l); if (Math.hypot(p.x - q.x, p.z - q.z) < 0.9) { if (!away.includes(i)) away.push(i); } } });
    for (const i of away) { const b = t.sim().physics.props[i], q = at(10, 60); Object.assign(P1.props[i], { x: q.x, z: q.z }); b.setTranslation({ x: q.x, y: 3, z: q.z }, true); } console.log('s1: put away', away.map((i) => P1.props[i].kind).join()); }`,
  // The hood's hands on the edge, then his boot: cold, low, from the side, so that they stand off the dark cloth.
  s3: `{ const g3 = glow, up3 = (x) => act.ease(x, 2.3, 2.6); glow = () => { const p = (x, z, h) => { const o = G.at(x, z); return [o.x, y + h, o.z]; }; return [...g3(), lamp(p(-1.7, -1.1, 3.6), 16 * up3(clock), tone('#a9ccff'), 5), lamp(p(-1.9, 1.3, 3.2), 9 * up3(clock), tone('#9cc4ff'), 4.5)]; }; }`,
  s5: `{ const e5 = crew.each; crew.each = (s) => { if (window.cine?.part > 0) now = s; else e5(s); t.sim().weight.glow[d.id] = 2; // The seller's hands are green as in S4 and S6, the pointing one too.
      const one = V.people[d.id]; for (const h of one?.signs?.hands.values() ?? []) if (!h.green) { h.green = new one.face.ball.material.constructor({ color: '#45cf70', emissive: '#1fa84a', emissiveIntensity: 0.55, roughness: 0.22 }); Object.defineProperty(h.mesh, 'material', { get: () => h.green, set() {} }); } }; const g5 = glow, up5 = (x, a, b) => act.ease(x, a, b); glow = () => [...g5(), lamp(at(O + 1.0, -0.7, 1.95), 5 * up5(now, 0.9, 1.3) * (1 - 0.5 * up5(now, 2.9, 3.3)), tone('#9cc4ff'), 3), lamp(at(O - 0.75, -0.9, 1.8), 4 * up5(now, 0.9, 1.3), tone('#9cc4ff'), 2.6)]; }`,
};
const LIGHT = {
  // The fire lights them already; more, and the white eyes are lost on the skin. Only he under the hat needs a little.
  s2: [{ who: 'b', side: 0.3, power: 1.1 }],
  s3: [{ who: 'a', side: 0.6 }],
  s5: [{ who: 'd', side: 0.6 }, { who: 'me', side: -0.6 }],
};
/** The shot as the film has it. */
export const lit = (name, shot) => { const l = { shutter: 0.4, ...shot, rel: true, ...(name === 's4' ? { shutter: 0.25 } : {}) }, done = hat(LIGHT[name] || EXTRA[name] ? more(l, faces(LIGHT[name] ?? []) + (EXTRA[name] ?? '')) : l); return name === 's4' || name === 's7' ? grey(done, name === 's4' ? { leaf: 0.5 } : {}) : done; };
