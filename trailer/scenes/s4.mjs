import first, { CUT } from './body/s4.mjs';
import { real } from '../tools/real.mjs';
/** Shot 4 in the forest. */
export const make = (shot = first) => real(shot, { who: { him: 'd' }, green: { him: 3.3 }, faces: [{ who: 'him', side: 0.7, up: 0.3 }], place: '{ x: O4.x, y: crew.ground(O4.x, O4.z), z: O4.z, yaw: W4 }', lists: { HEART: (s, perf) => { const [, h, , k] = shot.move(s, perf).at(-1); return [...h, k]; } },
  before: `const G4 = window.stage({ away: 5.4, room: 2.6, free: [-4.6, 2.6, -1.8], turns: true }), O4 = G4.at(1.7, 0), W4 = G4.a - Math.PI / 2; crew.only(d); for (const c of window.game().view.clues.root.children) c.visible = false; t.put(d, O4.x, O4.z, W4); const F4 = G4.at(9, 4); t.put(me, F4.x, F4.z, W4);`,
  after: `// It goes on burning in the chest for a moment.
  const L4 = FIN.lamps, RED = new V.moon.color.constructor('#ff2a1c'); FIN.lamps = (...x) => { const p = 7 * act.ease(now, 2.88, 2.98) * (1 - act.ease(now, 3.06, 3.5)), m = V.people[d.id].bones[2].matrixWorld.elements, c = V.still?.from; if (p <= 0 || !c) return L4(...x); const i = c[0] - m[12], j = c[2] - m[14], l = Math.hypot(i, j); return [...L4(...x), { x: m[12] + i / l * 0.32, y: m[13] - 0.26, z: m[14] + j / l * 0.32, power: p, color: RED, reach: 1.6 }]; };
  more = () => { const [x, y, z, k] = read(HEART, now); T.heart.visible = k > 0.02; T.heart.position.set(...world([x, y, z])); T.heart.rotation.set(0, PLACE.yaw + (now < ${CUT} ? 1.65 : 0.6), 0); T.heart.scale.setScalar(Math.max(k, 0.001) * (now < ${CUT} ? 1.05 : 0.72)); };
  const e4 = crew.each; crew.each = (s) => { e4(s); t.sim().weight.glow[d.id] = now > 2.94 ? 2 : 0; d.role = now > 2.94 ? 'traitor' : 'survivor'; };` });
export default make();
