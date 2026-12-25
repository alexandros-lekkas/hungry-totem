/**
 * Shot 4. One thought: what is a friend worth. He is hurt; there is a heart between its lips. It looks at the friend, so he looks too.
 * He goes back to the heart, takes it, the mouth snaps at his fingers, it goes into him, and the eyes that open are green. They go down to his hands.
 * 3.64 s, half a second more at both ends.
 * Two pictures. First both of them from the side, the whole stone face turned a little to us, until its mouth has shut. Then close on him.
 */
import { line, mix, soft, swell } from '../../tools/body.mjs';
const { sin, cos, PI, exp, max } = Math;
const HEART = [0.13, 0.84, 0.77], FRIEND = [4.4, 1.2, 0.9], TAKE = 2.27, SNAP = 2.52, HIT = 2.84, SIZE = 1.7;
const lean = (s) => 0.05 * soft(s, -0.1, 0.25) + 0.035 * soft(s, 1.55, 1.8) - 0.12 * swell(s, SNAP, SNAP + 0.07, SNAP + 0.12, SNAP + 0.5);
// It sits fast: two small pulls before it comes.
const tug = (s) => 0.03 * swell(s, TAKE + 0.06, TAKE + 0.11, TAKE + 0.12, TAKE + 0.16) + 0.055 * soft(s, TAKE + 0.17, SNAP);
const heart = (s) => [HEART[0], HEART[1] + 0.01 * sin(5 * s) * (1 - soft(s, TAKE - 0.2, TAKE)), HEART[2] - lean(s) + 0.05 - tug(s)];
// The open hand comes from below, the heart lies in the palm, the fingers close round it.
const held = (s) => { const [x, y, z] = heart(s); return [x, y - 0.075, z - 0.1]; };
const shot = {
  from: -0.5, to: 4.14,
  cast: { him: { key: '3', tint: '#e8e4da', act: (m) => {
    const y = m.f.waist - 0.1;
    return { root: () => ({ x: 0, y: 0, z: 0, yaw: 0.2 }),
      feet: { R: [{ on: -99, off: 99, x: -0.15, z: -0.08, y: 0, yaw: -0.3 }],
        L: [{ on: -99, off: 0.46, x: 0.15, z: 0.02, y: 0, yaw: 0.35, toe: 0.4 }, { on: 0.74, off: SNAP + 0.08, x: 0.13, z: 0.3, y: 0, yaw: 0.2, up: 0.05, heel: 0.2, toe: 0.2 }, { on: SNAP + 0.34, off: 99, x: 0.17, z: 0.04, y: 0, yaw: 0.35, up: 0.03, heel: 0.05 }] },
      keys: [
        // Hurt: all of him hangs over the right foot.
        [-1, { x: -0.06, y: y - 0.03, z: -0.04, lean: 0.1, rock: 0.07, swing: 0, bow: 0.3, twist: -0.06, side: 0.1, nod: 0.3, turn: -0.12, tilt: 0.1, shrug: 0.25, heed: 0.1, back: 0.02 }],
        [0.12, { heed: 0.1, nod: 0.3, turn: -0.12, back: 0.02 }], [0.2, { bow: 0.3, y: y - 0.03 }],
        [0.42, { heed: 0.75, nod: 0.04, turn: 0, back: 0.1, bow: 0.2, tilt: 0.02, x: -0.075, y: y - 0.045 }], [0.5, { nod: -0.1 }], [0.98, { nod: -0.08 }],
        // The step: the weight goes over to the front foot.
        [0.78, { x: 0.02, z: 0.1, y: y - 0.05, rock: -0.03, lean: 0.12, bow: 0.22, side: -0.02 }], [0.98, { x: 0.035, z: 0.08, y: y - 0.03, lean: 0.11, bow: 0.2, twist: -0.16, tilt: -0.04 }],
        // The friend. The head goes only half, the weight goes back.
        [1.2, { heed: 0.75, z: 0.13 }], [1.42, { x: -0.01, z: 0.03, y: y - 0.02, lean: 0.06, bow: 0.13, twist: 0.02, heed: 0.6, tilt: 0.07, shrug: 0.35, nod: 0.06 }], [1.62, { nod: 0.0, heed: 0.6 }],
        // Back to the heart. The eyes are there long before him.
        [1.78, { heed: 0.42, z: 0.03, bow: 0.14, tilt: 0.05 }], [2.0, { heed: 0.8, nod: 0.02, z: 0.06, x: 0, twist: 0.1, tilt: -0.02, bow: 0.18, lean: 0.07, shrug: 0.4 }],
        [2.1, { z: 0.03, twist: 0.14, bow: 0.12, y: y - 0.05 }], [TAKE, { z: 0.17, x: 0.03, lean: 0.17, bow: 0.3, twist: -0.24, y: y - 0.05, nod: 0.0, shrug: 0.3, side: 0 }], [-1.01, { elbowL: 0.45 }], [TAKE, { elbowL: 0.45 }], [SNAP - 0.02, { elbowL: 0.95 }], [HIT + 0.1, { elbowL: 0.9 }], [3.15, { elbowL: 0.45 }], [TAKE + 0.12, { z: 0.15, lean: 0.14, twist: -0.2 }], [TAKE + 0.16, { z: 0.16, lean: 0.16, twist: -0.24 }], [SNAP, { z: 0.11, lean: 0.09, bow: 0.26, twist: -0.14 }],
        // It snaps. He is thrown back on to the other foot.
        [SNAP + 0.17, { z: -0.1, x: -0.04, lean: -0.08, bow: 0.02, twist: 0.12, y: y - 0.05, nod: -0.05, shrug: 1, rock: 0.05, heed: 0.6 }], [HIT, { bow: 0.05, nod: 0.06 }],
        // And then it goes in: the chest opens, the head falls back.
        [HIT + 0.16, { z: -0.05, bow: -0.2, lean: -0.04, y: y + 0.01, nod: -0.3, turn: 0, tilt: 0.04, swell: 1, shrug: 0.7, heed: 0, twist: 0, back: 0 }], [HIT + 0.3, { nod: -0.3, swell: 1, shrug: 0.6 }],
        // Nothing hurts any more. He stands straight for the first time.
        [3.3, { x: -0.01, z: -0.02, y: y + 0.045, lean: 0, rock: 0, side: 0, bow: 0.02, nod: -0.02, tilt: 0, swell: 0.1, shrug: 0, heed: 0.1 }], [3.44, { heed: 0.2 }], [3.8, { heed: 0.62, bow: 0.07, back: 0.05 }], [4.3, { heed: 0.62, bow: 0.08 }]],
      // Short breath while it hurts; he holds it when he looks at the friend; long and slow after.
      also: (s) => { const b = sin(2 * PI * (s * 1.55 + 0.1)), a = 0.55 * (1 - soft(s, 1.0, 1.2)) + 0.4 * swell(s, 1.6, 1.9, 2.15, 2.3), g = 0.35 * soft(s, 3.2, 3.6) * sin(2 * PI * (s - 3.1) * 0.5); return { swell: a * b + g, y: 0.007 * a * b, nod: -0.02 * a * b, bow: 0.012 * sin(s * 4.1) * (1 - soft(s, 2.8, 3)), x: 0.006 * sin(s * 2.7), Lx: 0.004 * sin(31 * s) * swell(s, 0.8, 1, 2.2, 2.4), Ly: 0.005 * sin(37 * s) * swell(s, 0.8, 1, 2.2, 2.4) }; },
      soft: { chest: [15, 0.7], head: [15, 0.75], hands: [17, 0.7], hips: [22, 0.9] },
      hands: { R: [[-9, { chest: [0.02, -0.06, 0.2] }], [SNAP, { chest: [0.02, -0.06, 0.2] }], [SNAP + 0.2, { chest: [-0.3, 0.14, 0.24] }, 'out'], [HIT + 0.22, { chest: [-0.36, 0.0, 0.12] }], [3.1, { chest: [-0.33, -0.12, 0.08] }], [3.62, { chest: [-0.16, 0.13, 0.34] }], [4.2, { chest: [-0.15, 0.15, 0.34] }]],
        L: [[-9, { chest: [0.31, -0.18, 0.06] }], [0.62, { chest: [0.31, -0.18, 0.06] }], [0.98, { chest: [0.24, 0.1, 0.36] }], [1.14, { chest: [0.23, 0.12, 0.38] }], [1.52, { chest: [0.2, 0.02, 0.26] }], [1.92, { chest: [0.2, 0.02, 0.26] }], [2.05, { chest: [0.24, -0.04, 0.22] }], [TAKE, (s) => ({ at: held(s) }), 'pin'], [SNAP, (s) => ({ at: held(s) }), 'pin'], [HIT - 0.06, { chest: [0.17, 0.08, 0.31] }, 'pin'], [HIT + 0.04, { chest: [0.13, 0.12, 0.18] }, 'pin'], [HIT + 0.16, { chest: [0.13, 0.12, 0.18] }], [3.08, { chest: [0.3, -0.1, 0.1] }], [3.55, { chest: [0.17, 0.12, 0.33] }], [3.74, { chest: [0.18, 0.13, 0.34] }], [4.0, { chest: [0.15, 0.17, 0.33] }], [4.2, { chest: [0.16, 0.15, 0.34] }]] },
      eyes: [[-9, [0.3, 0.1, 1.2]], [0.14, HEART], [0.44, [0.1, 1.62, 1.05]], [0.76, HEART], [1.04, FRIEND], [1.68, HEART], [HIT + 0.2, [0.1, 1.2, 4]], [3.22, [0.05, 0.85, 0.42]]],
      signs: [{ side: 'L', kind: 'open', from: 0.72, to: 1.36, ahead: [0.05, 0.25, 1], back: [0.5, 1, -0.1], curl: 0.3 }, { side: 'L', kind: 'open', from: 1.98, to: TAKE + 0.02, ahead: [0, 0.12, 1], back: [0.15, -1, 0.1], curl: 0.05 }, { side: 'L', kind: 'open', from: TAKE + 0.02, to: HIT + 0.24, ahead: [0, 0.12, 1], back: [0.15, -1, 0.1], curl: 0.3, then: { from: SNAP - 0.02, to: HIT, ahead: [-0.62, 0.2, 0.75], back: [0.05, -1, 0.2], curl: 0.36 } },
        { side: 'L', kind: 'open', from: 3.2, to: 3.6, ahead: [-0.35, 0.75, 0.5], back: [0.1, -0.35, 1], curl: 0.45 }, { side: 'L', kind: 'open', from: 3.6, to: 3.86, ahead: [-0.35, 0.75, 0.5], back: [0.1, -0.35, 1], curl: 0.08 }, { side: 'L', kind: 'open', from: 3.86, ahead: [-0.2, 0.85, 0.35], back: [0.6, -0.2, 0.8], curl: 0.3 },
        { side: 'R', kind: 'open', from: 3.24, to: 3.7, ahead: [0.35, 0.75, 0.5], back: [-0.1, -0.35, 1], curl: 0.4 }, { side: 'R', kind: 'open', from: 3.7, to: 3.94, ahead: [0.35, 0.75, 0.5], back: [-0.1, -0.35, 1], curl: 0.1 }, { side: 'R', kind: 'open', from: 3.94, ahead: [0.2, 0.85, 0.35], back: [-0.6, -0.2, 0.8], curl: 0.28 }],
      look: [[-9, { look: 'pain', lid: 0.45, low: 0.2, slant: 0.3 }, 0], [0.18, { lid: 0.02, low: 0, slant: 0.35, mouth: 0.28, up: 0.06, down: 0.12, tall: 1.28, wide: 1.12, smile: -0.05 }, 0.14], [0.7, { slant: 0.4, mouth: 0.34, up: 0.05, down: 0.08, tall: 1.22, wide: 1.1, smile: 0.06 }, 0.3], [1.08, { slant: 0.62, lid: 0.08, mouth: 0.3, up: 0.02, down: 0.03, smile: -0.3 }, 0.22], [1.74, { lid: 0.38, low: 0.16, slant: 0.35, mouth: 0.32, up: 0.02, down: 0.02, smile: -0.3 }, 0.2], [2.08, { lid: 0.3, low: 0.24, slant: -0.12, mouth: 0.36, up: 0.03, down: 0.04, smile: -0.2 }, 0.12], [SNAP, 'startled', 0.05], [HIT, { lid: 1, low: 0.6, slant: 0.2, mouth: 0.26, up: 0.12, down: 0.2, wide: 1.05 }, 0.07], [HIT + 0.24, { lid: 0, low: 0, tall: 1.12, wide: 1.05, mouth: 0.24, up: 0.03, down: 0.07 }, 0.08], [3.24, { lid: 0.24, low: 0.1, slant: -0.12, mouth: 0.34, up: 0.01, down: 0.02, smile: 0.0 }, 0.4], [3.9, { lid: 0.24, low: 0.14, slant: -0.18, mouth: 0.4, up: 0.01, down: 0.02, smile: 0.22 }, 0.35]],
      blinks: [0.08, 1.36, 3.2] };
  } } },
  // The head, in blocks: face, upper lip, jaw, two eyes with pupils, the heart.
  props: [[0, -0.05, 0, 12, 0.1, 12, '#77806f'], [0, 0, 0, 0.115, 0.115, 0.075, '#e0303a', false, [0, 0, PI / 4]]],
  totem: (s) => ({ at: [0, 0, HEART[2] + 0.17 + 0.47 * SIZE - lean(s)], turn: [0.8 * lean(s), PI, 0], size: SIZE, maw: 0.95 * (1 - soft(s, SNAP + 0.02, SNAP + 0.07)), look: -1.1 * swell(s, 0.84, 0.94, 1.5, 1.6) }),
  move: (s, perf) => { const L = perf.him, k = 1 + 0.12 * max(0, sin(s * 6)) ** 4, u = soft(s, SNAP - 0.02, HIT);
    // From the moment it comes loose it lies where the palm is: a little ahead of the wrist, on the inner side of the hand.
    const at = Math.max(0, Math.round((s - L.from) * L.hz)) * 3, w = [L.L[at] + mix(0, -0.075, u), L.L[at + 1] + mix(0.075, 0.15, u), L.L[at + 2] + mix(0.1, 0.07, u) - 0.13 * soft(s, HIT - 0.02, HIT + 0.1)], h = heart(s), v = soft(s, SNAP - 0.03, SNAP + 0.03);
    return [[1, h.map((x, n) => mix(x, w[n], v)), [0, 0.4, PI / 4], k * (1 - soft(s, HIT + 0.02, HIT + 0.12))]]; },
  // Grey only: the eyes turn green as they open again, the hands a moment later.
  page: `(s) => { const f = S.people.him.person.face; f.ball.traverse?.((m) => { if (m.material) { m.material = m.userData.own ??= m.material.clone(); m.material.color.set(s > ${HIT + 0.1} ? '#38ff6a' : '#ffffff'); m.material.emissive?.set(s > ${HIT + 0.1} ? '#1fbf45' : '#000'); } }); }`,
  sun: [5, 2.6, 2.4, 0, 0.9, 0.2],
  cam: (s) => { const k = soft(s, -0.5, 2.3) * 0.7 + 0.3 * soft(s, 2.7, 3.7); return { from: [mix(2.2, 1.95, k), mix(1.0, 1.12, k), mix(1.24, 1.2, k)], to: [mix(0.02, 0.0, k), mix(0.86, 1.03, k) + 0.085 * swell(s, 2.5, 2.78, 2.95, 3.35), mix(0.32, 0.22, k)], fov: mix(32, 28.5, k) }; },
};
/** The cut lies between two pictures of the film (75 and 76), so that no picture has something of both. The camera is a step of the match behind, so it goes a step sooner. */
export const CUT = 2.654, TURN = 2.64;
export const staged = ({ from, to, fov, turn = 0.6, rise = 0.1, near = 0.12 }) => ({ ...shot,
  cam: (s) => { if (s >= TURN) return shot.cam(s); const k = near * soft(s, -0.5, SNAP); return { from: from.map((v, i) => mix(v, to[i], k)), to, fov }; },
  totem: (s) => { const t = shot.totem(s); if (s >= CUT) return t; const b = 0.47 * SIZE;
    return { ...t, at: [0.08 - sin(turn) * b, rise, HEART[2] + 0.17 + cos(turn) * b - lean(s)], turn: [t.turn[0], PI - turn, 0], look: t.look * 0.5 }; } });
export default staged({ from: [2.75, 0.8, -0.55], to: [0.1, 1.05, 0.8], fov: 42, turn: 0.75 });
