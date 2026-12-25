/**
 * Shot 6. One thought: he leaves you there, and is nice about it. The boat draws away; the friend cannot stop before the edge and nearly falls;
 * the seller at the tiller looks round, thumb up, big smile, turns away again, and the smile goes before the thumb does.
 * 2.60 s, half a second more at both ends.
 */
import { line, mix, soft, swell } from '../../tools/body.mjs';
import { gait, treads, stood } from './moves.mjs';
const { sin, cos, PI, exp, max } = Math;
// The deck runs away along +z; its middle is 0 at second 0.
const GO = line([[-1.2, -1.5], [-0.5, -0.8], [0, 0], [0.6, 1.25], [1.3, 3.1], [2.1, 5.6], [3.2, 9.4]]), EDGE = -3.3, TOP = 0.9, PX = -2.75;
const rock = (s) => 0.1 * sin(s * 4.3 + 0.6), pitch = (s) => -0.05 - 0.045 * sin(s * 5.6), heave = (s) => 0.05 * sin(s * 5.6 + 1.1);
const deck = (s) => ({ x: 0.03 * sin(s * 3), y: heave(s), z: GO(s), roll: rock(s), pitch: pitch(s), yaw: 0.03 * sin(s * 2.1) });
const meZ = line([[-1.8, EDGE - 7.4], [0.12, EDGE - 0.75], [0.36, EDGE - 0.3], [0.62, EDGE - 0.2], [1.2, EDGE - 0.28], [3.2, EDGE - 0.28]]), me = (s) => ({ x: PX + 0.35, z: meZ(s), y: TOP, yaw: 0.06 + 0.2 * soft(s, 0.8, 1.6) });
const MINE = [-1.6, -1.4, -1.2, -1.0, -0.8, -0.6, -0.4, -0.2, 0.0], run = treads(me, MINE, 'L', { wide: 0.07, up: 0.32 });
// The last two: braked with the heel, then beside it, toes over the edge.
run.feet.L.at(-1).off = 0.12;
run.feet.R.push({ on: 0.24, off: 0.98, x: PX + 0.24, z: EDGE - 0.12, y: TOP, yaw: 0, up: 0.16, kick: 0.3, heel: 0.4, toe: 0.2 }, { on: 1.2, off: 99, x: PX + 0.2, z: EDGE - 0.42, y: TOP, yaw: -0.2, up: 0.06 });
run.feet.L.push({ on: 0.46, off: 99, x: PX + 0.5, z: EDGE - 0.1, y: TOP, yaw: 0.25, up: 0.14, kick: 0.2, heel: 0.3 });
const hood = (s) => ({ x: PX - 0.3, z: EDGE - 6.6 + 1.5 * (s + 0.5) , y: TOP, yaw: 0.1 }), HIS = [-1.3, -0.72, -0.14, 0.44, 1.02, 1.6, 2.18, 2.76, 3.34], his = treads(hood, HIS, 'L', { wide: 0.18, size: 1.6, stay: 1.12, up: 0.1, kick: 0.1, toe: 0.6, heel: 0.35 });
const TILLER = [-0.03, 1.2, -2.25], from = (s) => { const d = deck(s); return (p) => [p[0] - d.x, p[1] - d.y, p[2] - d.z]; };
// He stands on the step in the stern, beside the tiller, so that it is at his hip and the arm is seen.
const YAW = 0.05, SEATED = [-0.46, -2.12], BENCH = 0.3;
export default {
  from: -0.5, to: 3.1, deck,
  cast: {
    seller: { key: '3', tint: '#e8e4da', deck: true, act: (m) => {
      const y = BENCH + m.f.waist - 0.07; // He stands, and his knees give with the boat.
      return { root: () => ({ x: SEATED[0], y: 0, z: SEATED[1], yaw: YAW }),
        feet: Object.fromEntries(Object.entries(stood(SEATED[0], SEATED[1], YAW, { l: [0.15, 0.0], r: [-0.19, 0.1], out: 0.35 })).map(([k, l]) => [k, l.map((p) => ({ ...p, y: BENCH }))])),
        keys: [[-1, { elbowL: 0.05, x: 0, y, z: 0, lean: 0.02, rock: 0, swing: 0, bow: 0.14, twist: 0, side: 0, nod: 0, turn: 0.45, tilt: 0, shrug: 0.1, heed: 0.2, back: 0 }], [-0.1, { bow: 0.14, lean: 0.02, z: 0 }], [0.1, { bow: 0.02, lean: -0.1, z: -0.05 }], [0.32, { heed: 0.2, back: 0, turn: 0.45, bow: 0.2, lean: 0.07, z: 0.03 }], [0.5, { lean: 0.02, z: 0 }],
          // Hears him. Eyes, head, then the shoulder comes round and the weight goes over to the far side.
          [0.66, { heed: 0.62, turn: 0, tilt: 0.05, back: 0.1, bow: 0.12 }], [0.86, { back: 0.24, swing: -0.18, x: 0.05, rock: -0.09, bow: 0.08, side: 0.06 }],
          [1.0, { y: y - 0.015, bow: 0.18, side: 0.1, shrug: 0.1 }], [1.2, { y: y + 0.03, bow: -0.08, x: 0.07, rock: -0.15, side: -0.12, shrug: 0.5, swell: 0.7, tilt: -0.12 }], [1.42, { y, bow: 0, side: -0.05, shrug: 0.2, tilt: -0.08 }], [1.62, { y: y + 0.012, side: -0.04 }],
          // Away again: the eyes first, the arm last.
          [1.26, { heed: 0.62, back: 0.24, swing: -0.18 }], [1.56, { heed: 0.75, turn: 0.1, back: 0.05, tilt: 0.05, swing: -0.05, rock: -0.06, x: 0.03, swell: 0.5 }], [2.4, { heed: 0.8, turn: 0.1, tilt: 0, back: 0, swing: 0, rock: 0, x: 0, bow: 0.12, side: 0, swell: -0.2, shrug: 0 }]],
        // He gives with the boat: the hips go with it, the chest stays upright, late.
        also: (s) => ({ side: -0.7 * rock(s - 0.09), rock: -0.35 * rock(s - 0.04), bow: -0.8 * (pitch(s - 0.08) + 0.05) + 0.02 * sin(s * 3.1), tilt: -0.2 * rock(s - 0.16), y: -0.02 * (1 + sin(s * 5.6 + 0.6)), x: 0.35 * rock(s - 0.05), nod: 0.35 * (pitch(s - 0.14) + 0.05), Lx: 0.004 * sin(41 * s), Ly: 0.004 * sin(47 * s) }),
        soft: { chest: [15, 0.65], head: [15, 0.65], hands: [19, 0.45] },
        hands: { L: [[-9, { at: TILLER }, 'pin']], R: [[-9, { chest: [-0.2, -0.24, 0.3] }], [0.84, { chest: [-0.2, -0.24, 0.3] }], [1.02, { chest: [-0.3, -0.16, 0.18] }], [1.18, { chest: [-0.42, 0.46, 0.2] }, 'out'], [1.29, { chest: [-0.4, 0.37, 0.18] }], [1.39, { chest: [-0.45, 0.5, 0.24] }, 'out'], [1.52, { chest: [-0.4, 0.39, 0.2] }], [1.63, { chest: [-0.44, 0.49, 0.25] }, 'out'], [1.95, { chest: [-0.42, 0.44, 0.22] }], [2.26, { chest: [-0.4, 0.4, 0.2] }], [2.5, { chest: [-0.36, 0.3, 0.2] }], [2.95, { chest: [-0.2, -0.24, 0.3] }]] },
        signs: [{ side: 'L', kind: 'thumb', from: -9, ahead: [0.9, -0.1, -0.4], back: [0.1, 1, 0.1], curl: 0 }, { side: 'R', kind: 'thumb', from: 1.06, to: 2.8, ahead: [0.7, 0.05, 0.5], back: [-0.5, 0.1, 0.9], curl: 0 }],
        eyes: [[-9, [1.2, 1.7, 6]], [0.38, (s) => { const p = me(s); return from(s)([p.x, TOP + 1.1, p.z]); }], [1.22, [-0.3, 1.65, 1.6]], [2.24, [1.6, 1.6, 6]]],
        look: [[-9, { lid: 0.3, low: 0.1, mouth: 0.34, up: 0.01, down: 0.02 }, 0], [0.44, { lid: 0.05, tall: 1.08, mouth: 0.28, up: 0.03, down: 0.06 }, 0.1], [1.04, 'joy', 0.14], [1.98, { lid: 0.12, low: 0.05, tall: 1, mouth: 0.42, up: 0.02, down: 0.05, smile: 0.22 }, 0.2], [2.24, { lid: 0.32, low: 0.16, slant: -0.1, mouth: 0.34, up: 0.01, down: 0.015, smile: -0.06 }, 0.24]], blinks: [0.08, 0.5, 1.3, 2.1, 2.8] };
    } },
    me: { key: '0', tint: '#a9c23f', act: (m) => {
      const y = m.f.waist - 0.08, g = gait(m, run.wave, { amount: (s) => 1 - soft(s, 0.02, 0.2) }), w = (s) => swell(s, 0.3, 0.45, 0.95, 1.2);
      return { root: me, feet: run.feet,
        keys: [[-1, { y, lean: 0.26, bow: 0.12, nod: -0.04, z: 0, twist: 0, side: 0, shrug: 0.2 }], [0.08, { lean: 0.24, bow: 0.12, z: 0 }], [0.26, { lean: -0.22, y: y - 0.12, z: -0.12, bow: 0.22 }],
          [0.5, { lean: 0.22, z: 0.12, y: y - 0.05, bow: 0.5, nod: 0.4, shrug: 1 }], [0.68, { lean: 0.3, z: 0.15, bow: 0.58, side: 0.12, nod: 0.35 }], [0.9, { lean: -0.05, z: -0.08, y: y - 0.12, bow: 0.02, side: -0.1, nod: -0.06 }], [1.12, { lean: 0.06, z: 0.02, bow: 0.12, side: 0, y: y - 0.02, nod: 0 }],
          [1.35, { lean: 0.14, z: 0.05, bow: 0.16, twist: -0.3, shrug: 0.4 }], [1.62, { twist: -0.3, bow: 0.14, shrug: 0.4 }], [2.1, { twist: 0, lean: 0.03, z: -0.03, bow: 0.3, shrug: 0, y: y - 0.05, nod: 0.12, tilt: 0.1 }], [3, { bow: 0.34, nod: 0.14 }]],
        also: (s) => { const q = g(s), a = 17 * (s - 0.3), k = w(s); q.Ly = (q.Ly ?? 0) + 0.34 * k * sin(a); q.Lz = (q.Lz ?? 0) + 0.3 * k * cos(a); q.Ry = (q.Ry ?? 0) + 0.34 * k * sin(a + 2.4); q.Rz = (q.Rz ?? 0) + 0.3 * k * cos(a + 2.4); return q; },
        hands: { L: [[-9, { chest: [0.29, 0.05, 0.12] }], [0.2, { chest: [0.29, 0.05, 0.12] }], [0.42, { chest: [0.5, 0.26, 0.05] }], [1.0, { chest: [0.5, 0.2, 0.05] }], [1.32, { chest: [0.24, 0.42, 0.42] }], [1.7, { chest: [0.24, 0.4, 0.4] }], [2.2, { chest: [0.3, -0.18, 0.12] }]], R: [[-9, { chest: [-0.29, 0.05, 0.12] }], [0.2, { chest: [-0.29, 0.05, 0.12] }], [0.42, { chest: [-0.5, 0.26, 0.05] }], [1.0, { chest: [-0.5, 0.2, 0.05] }], [1.35, { chest: [-0.36, -0.12, 0.05] }]] },
        eyes: [[-9, { of: 'seller' }]].map(([t]) => [t, (s) => { const d = deck(s); return [d.x + SEATED[0], d.y + 1.8, d.z + SEATED[1]]; }]), look: [[-9, 'shock', 0], [1.1, 'calling', 0.15], [1.7, 'sad', 0.3]] };
    } },
    hook: { key: 'fisherman', tint: '#6d6670', act: (m) => ({ root: hood, feet: his.feet, keys: [[-1, { y: m.f.waist - 0.1, lean: 0.1, bow: 0.14 }]], also: gait(m, his.wave, { bounce: 0.03, hipTurn: 0.1, counter: 0.2, drop: 0.12, arm: 0.6 }), hands: { L: [[-9, { chest: [0.48, -0.1, 0.12] }]], R: [[-9, { chest: [-0.48, -0.1, 0.12] }]] }, eyes: [[-9, { of: 'me' }]] }) },
  },
  props: [[0, -0.35, 0, 80, 0.2, 80, '#6f8794']], boat: true, pier: [PX, TOP, EDGE - 24],
  sunAt: (s) => { const z = GO(s) - 2.2; return [-3, 6, z + 6, -0.8, 0.8, z]; },
  // It rides along, but it does not rock: so one sees that the boat does.
  cam: (s) => { const z = GO(s) + 0.12 * sin(s * 2), k = soft(s, 0.2, 2.6); return { from: [mix(-0.5, -0.62, k), mix(1.88, 1.84, k), z + mix(1.2, 0.9, k)], to: [mix(-1.02, -0.72, k), mix(1.32, 1.46, k), z - 2.4], fov: mix(34, 30, k) }; },
};
