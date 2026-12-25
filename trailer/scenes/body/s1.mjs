/**
 * Shot 1. One thought: somebody wants me. He runs for his life, looks round, the hook goes over his head because he stumbles,
 * and when he looks up there is a hand. 2.08 s, half a second more at both ends.
 */
import { line, mix, soft, swell, clamp } from '../../tools/body.mjs';
import { gait, treads, stood } from './moves.mjs';
const { sin, cos, PI, hypot } = Math, TOP = 1.2, BOAT = [3.6, 0.5, 21.05];
const V = 4.6, meZ = line([[-1.6, 16.2 - V * 3.68], [0.5, 16.2 - V * 1.62], [0.8, 16.2 - V * 1.24], [1.1, 16.2 - V * 0.99], [2.08, 16.2], [2.8, 16.2 + V * 0.66]]), meX = line([[-1.6, -0.5], [0.4, -0.35], [0.85, -0.2], [2.08, 0.75], [2.8, 1.15]]);
const me = (s) => ({ x: meX(s), z: meZ(s), y: TOP, yaw: 0.02 + 0.2 * soft(s, 0.9, 1.5) });
// Behind him, nearest when he strikes; the blow pulls him off his line and costs him two steps.
const gap = line([[-1.6, 3.3], [0, 2.75], [0.64, 1.85], [0.95, 2.5], [1.35, 3.3], [2.08, 2.9], [2.8, 2.6]]);
const him = (s) => ({ x: -0.85 + 0.5 * swell(s, 0.6, 0.95, 1.3, 2.1) + 0.5 * soft(s, 1.4, 2.4), z: meZ(s) - gap(s), y: TOP - 0.035, yaw: 0.05 + 0.25 * swell(s, 0.62, 0.85, 1.1, 1.6) });
const MINE = [-1.52, -1.32, -1.12, -0.92, -0.72, -0.52, -0.32, -0.12, 0.08, 0.28, 0.48, 0.67, 0.8, 0.92, 1.05, 1.22, 1.42, 1.62, 1.82, 2.02, 2.22, 2.42, 2.62, 2.82], HIS = [-1.7, -1.38, -1.06, -0.74, -0.42, -0.1, 0.2, 0.46, 0.72, 0.98, 1.28, 1.6, 1.93, 2.26, 2.59, 2.92];
const mine = treads(me, MINE, 'L', { wide: 0.07, up: 0.32, kick: 1, more: { 10: { dx: 0.02 }, 11: { dx: -0.14, up: 0.1, kick: 0.3, stay: 0.75 }, 12: { dx: 0.14, up: 0.1, kick: 0.3, stay: 0.75 }, 13: { dx: -0.08, up: 0.14, kick: 0.5 } } });
const his = treads(him, HIS, 'R', { wide: 0.17, size: 1.6, stay: 0.7, up: 0.15, kick: 0.35, toe: 0.7, heel: 0.3 });
const CAMZ = line([[-0.6, 15.6], [0.4, 18.4], [1.1, 21.9], [1.45, 22.8], [1.75, 22.2], [2.08, 21.0], [2.35, 20.9], [2.7, 21.6]]);
// The planks give under the hood: the camera, which stands on them, feels every step of his.
const thud = (s) => HIS.reduce((v, t) => v + (s < t ? 0 : -0.022 * Math.exp(-13 * (s - t)) * sin(34 * (s - t))), 0);
const deck = (s) => ({ x: BOAT[0], y: BOAT[1] + 0.035 * sin(s * 2.6) - 0.03 * soft(s, 0.95, 1.2), z: BOAT[2], roll: 0.03 * sin(s * 2.2 + 1) + 0.09 * soft(s, 0.92, 1.25) + 0.02 * sin(12 * (s - 1.2)) * Math.exp(-3 * Math.max(0, s - 1.2)) * soft(s, 1.1, 1.25), pitch: 0.02 * sin(s * 1.9) });
const onDeck = (p) => [p[0] - BOAT[0], p[1] - BOAT[1], p[2] - BOAT[2]];
const FACES = Math.atan2(-1.6, -1.35), SEAT = -1.75;
export default {
  from: -0.5, to: 2.58,
  cast: {
    me: { key: '0', tint: '#a9c23f', act: (m) => {
      const run = gait(m, mine.wave, { bounce: 0.055, hipTurn: 0.24, counter: 0.5, amount: (s) => 1 - 0.55 * swell(s, 0.55, 0.68, 0.95, 1.15) }), y = m.f.waist - 0.08;
      return { root: me, feet: mine.feet,
        keys: [[-1, { y, lean: 0.24, bow: 0.1, twist: 0, side: 0, nod: 0.02, tilt: 0, shrug: 0.2, x: 0, z: 0, swell: 0, elbowL: 0.4, elbowR: 0.4 }], [0.1, { lean: 0.24, bow: 0.1, twist: 0, shrug: 0.2, nod: 0.02 }],
          [0.34, { twist: -0.34, bow: 0.02, lean: 0.2, shrug: 0.7, tilt: 0.1 }], [0.5, { y, twist: -0.4, lean: 0.2, z: 0, side: 0 }],
          // The foot catches: hips drop, the chest falls ahead of them, the back rounds under the hook.
          [0.68, { y: y - 0.17, lean: 0.52, bow: 0.5, twist: -0.1, z: 0.1, nod: 0.55, shrug: 1, side: 0.14, tilt: 0 }], [0.82, { y: y - 0.2, lean: 0.56, bow: 0.42, twist: 0.12, nod: 0.45, side: -0.1, z: 0.14 }],
          [1.02, { y: y - 0.1, lean: 0.44, bow: 0.2, nod: 0.1, side: 0, twist: 0, z: 0.1, shrug: 0.5 }], [1.16, { nod: -0.18, y: y - 0.02, lean: 0.3, bow: 0, z: 0.02, swell: 0 }],
          // Hope: he comes up, a breath, then everything goes into that arm.
          [1.3, { twist: 0.14, bow: -0.06, lean: 0.2, y: y + 0.02, swell: 1, nod: -0.1, shrug: 0.1 }], [1.56, { twist: -0.5, bow: 0.12, lean: 0.36, z: 0.05, side: -0.12, shrug: 0.3, swell: 0.3, y: y }], [2.08, { twist: -0.42, bow: 0.14, lean: 0.38, side: -0.14 }], [2.6, { twist: -0.55, bow: 0.18, lean: 0.42 }]],
        also: (s) => { const g = run(s), r = 1 - 0.85 * soft(s, 1.3, 1.5); g.Lx *= r; g.Ly *= r; g.Lz *= r; return g; },
        soft: { chest: [24, 0.6] },
        hands: { L: [[-9, { chest: [0.29, 0.05, 0.12] }], [0.5, { chest: [0.29, 0.05, 0.12] }], [0.7, { chest: [0.5, 0.34, 0.24] }, 'out'], [0.84, { chest: [0.44, 0.02, 0.3] }], [0.98, { chest: [0.52, 0.3, 0.1] }], [1.14, { chest: [0.3, 0.05, 0.15] }], [1.32, { chest: [0.3, 0.02, -0.08] }], [1.52, { chest: [0.3, 0.44, 0.42] }, 'out'], [9, { chest: [0.3, 0.44, 0.42] }]],
          R: [[-9, { chest: [-0.29, 0.05, 0.12] }], [0.5, { chest: [-0.29, 0.05, 0.12] }], [0.7, { chest: [-0.46, 0.2, 0.32] }, 'out'], [0.84, { chest: [-0.52, 0.4, 0.0] }], [0.98, { chest: [-0.42, 0.0, 0.26] }], [1.14, { chest: [-0.29, 0.05, 0.12] }]] },
        eyes: [[-9, (s) => [me(s).x, TOP + 1.1, me(s).z + 6]], [0.14, (s) => [me(s).x - 1.6, TOP + 1.7, me(s).z + 0.3]], [0.62, (s) => [me(s).x + 0.1, TOP, me(s).z + 0.9]], [1.0, { of: 'med' === 0 ? '' : 'me' }]].slice(0, 3).concat([[1.0, (s) => [2.2, 2.0, 19.2]]]),
        heed: 0.95, signs: [{ side: 'L', kind: 'open', from: 1.36, ahead: [0.25, 0.25, 1], back: [0.4, 1, -0.2], curl: 0.12 }],
        look: [[-9, 'afraid', 0], [0.18, 'startled', 0.1], [0.5, 'scream', 0.08], [0.98, 'shock', 0.08], [1.18, 'hope', 0.2]], blinks: [0.12, 0.96] };
    } },
    hook: { key: 'fisherman', tint: '#6d6670', act: (m) => {
      const run = gait(m, his.wave, { bounce: 0.04, hipTurn: 0.18, counter: 0.26, drop: 0.12, amount: (s) => 1 - 0.7 * swell(s, 0.3, 0.55, 0.9, 1.25) }), y = m.f.waist - 0.1;
      return { root: him, feet: his.feet,
        keys: [[-1, { y, lean: 0.24, bow: 0.16, twist: 0, side: 0, nod: 0.06, rock: 0 }], [0.18, { y, lean: 0.24, bow: 0.16, twist: 0, side: 0 }],
          // Winds up over a whole step, everything goes back and up. Then the hip, the chest, the arm, the hook.
          [0.54, { y: y + 0.03, lean: 0.06, bow: -0.14, twist: -0.75, swing: -0.25, side: -0.16, nod: 0.12 }], [0.7, { swing: 0.3, lean: 0.34, y: y - 0.07, side: 0.1 }], [0.78, { twist: 0.6, bow: 0.42, lean: 0.38 }], [0.92, { twist: 0.85, bow: 0.55, swing: 0.4, y: y - 0.12, side: 0.2, rock: -0.1, nod: 0.1 }],
          [1.2, { twist: 0.35, bow: 0.3, swing: 0.1, y: y - 0.04, side: 0, rock: 0, lean: 0.2 }], [1.5, { twist: 0, bow: 0.18, swing: 0, lean: 0.26, y, nod: 0.02 }], [2.6, { lean: 0.3, bow: 0.2 }]],
        also: run, soft: { chest: [15, 0.6], hands: [20, 0.5], hips: [24, 0.8] },
        hands: { R: [[-9, { chest: [-0.42, 0.08, 0.22] }], [0.14, { chest: [-0.42, 0.08, 0.22] }], [0.52, { chest: [-0.5, 0.86, -0.2] }], [0.6, { chest: [-0.52, 0.84, -0.24] }], [0.71, { chest: [-0.62, 0.62, 0.34] }, 'in'], [0.79, { chest: [0.0, 0.62, 0.62] }, 'line'], [0.88, { chest: [0.46, 0.22, 0.46] }, 'line'], [1.15, { chest: [0.18, -0.06, 0.4] }], [1.5, { chest: [-0.42, 0.08, 0.22] }]],
          L: [[-9, { chest: [0.42, 0.08, 0.22] }], [0.2, { chest: [0.42, 0.08, 0.22] }], [0.5, { chest: [0.36, 0.42, 0.5] }], [0.74, { chest: [0.6, 0.12, -0.2] }], [1.0, { chest: [0.7, 0.34, -0.12] }], [1.4, { chest: [0.5, 0.1, 0.1] }], [1.72, { chest: [0.66, 0.8, 0.02] }], [1.9, { chest: [0.68, 0.86, 0.06] }], [2.2, { chest: [0.5, 0.3, 0.62] }, 'in'], [2.45, { chest: [0.46, 0.0, 0.5] }]] },
        eyes: [[-9, { of: 'me' }]], heed: 0.7 };
    } },
    med: { key: '3', tint: '#e8e4da', deck: true, act: (m) => {
      // One foot on the edge, one on the bench, his friend has him by the other hand: he can lean out further than one can.
      const y = 0.52 + m.f.waist - 0.1;
      return { root: () => ({ x: -0.86, y: 0, z: SEAT, yaw: FACES }), feet: { L: [{ on: -99, off: 0.72, x: -0.76, z: SEAT - 0.16, y: 0.4, yaw: FACES + 0.2, toe: 0.5 }, { on: 0.95, off: 99, x: -1.14, z: SEAT - 0.13, y: 0.64, yaw: FACES + 0.1, up: 0.14, kick: 0.2 }], R: [{ on: -99, off: 0.98, x: -0.66, z: SEAT + 0.1, y: 0.4, yaw: FACES - 0.4, toe: 1 }, { on: 1.3, free: (s) => [-0.16, 0.72 + 0.09 * sin(5.2 * (s - 1.2)), -0.42 - 0.05 * sin(5.2 * s), 1.1] }] },
        keys: [[-1, { y: y - 0.04, z: -0.04, lean: 0.05, bow: 0.1, twist: 0, side: 0, nod: 0, x: 0 }], [0.74, { y: y - 0.1, z: -0.08, x: -0.04, lean: 0, bow: 0.05, twist: 0.45 }], [1.0, { y: y, z: 0.12, x: 0.05, lean: 0.36, bow: 0.18, twist: -0.4, nod: -0.05 }], [1.16, { y: y - 0.03, z: 0.2, x: 0.08, lean: 0.48, bow: 0.26, twist: -0.6 }],
          [1.36, { z: 0.15, lean: 0.4, bow: 0.18, twist: -0.46, y: y }], [1.54, { z: 0.21, lean: 0.5, bow: 0.28, twist: -0.62 }], [1.74, { z: 0.16, lean: 0.42, bow: 0.2, twist: -0.5 }], [1.96, { z: 0.23, lean: 0.54, bow: 0.3, twist: -0.66, y: y - 0.03 }], [2.6, { z: 0.24, lean: 0.56, bow: 0.32, twist: -0.7 }]],
        hands: { L: [[-9, { chest: [0.34, 0.0, 0.1] }], [0.78, { chest: [0.36, 0.1, -0.12] }], [1.04, { chest: [0.54, 0.56, 0.2] }, 'out'], [1.32, { chest: [0.49, 0.44, 0.14] }], [1.5, { chest: [0.55, 0.6, 0.2] }], [1.72, { chest: [0.48, 0.52, 0.12] }], [1.92, { chest: [0.54, 0.63, 0.22] }]], R: [[-9, { chest: [-0.34, 0, 0.1] }], [0.8, { chest: [-0.42, 0.2, 0.1] }], [1.08, { chest: [-0.52, 0.42, -0.16] }], [1.36, { chest: [-0.5, 0.3, -0.24] }], [1.6, { chest: [-0.52, 0.44, -0.16] }], [1.85, { chest: [-0.5, 0.32, -0.24] }], [2.1, { chest: [-0.52, 0.44, -0.18] }]] },
        eyes: [[-9, (s) => onDeck([me(s).x, 2.3, me(s).z])]], signs: [{ side: 'L', kind: 'open', from: 0.8, ahead: [0.75, 0.4, 0.55], back: [-0.3, 0.9, -0.3], curl: 0.08 }], look: [[-9, 'calling', 0], [1.3, 'strain', 0.1], [1.5, 'calling', 0.1]] };
    } },
    mus: { key: '1', tint: '#c98a4b', deck: true, act: (m) => {
      const y = m.f.waist - 0.12, yaw = -2.45;
      return { root: () => ({ x: -0.46, y: 0, z: SEAT + 0.3, yaw }), feet: stood(-0.46, SEAT + 0.3, yaw, { l: [0.17, -0.16], r: [-0.15, 0.2], out: 0.35 }),
        keys: [[-1, { y, z: 0, lean: 0, bow: 0.1 }], [0.95, { y, z: 0, lean: 0.02, bow: 0.12, twist: 0 }], [1.12, { y: y - 0.01, z: 0.08, lean: 0.14, bow: 0.2, twist: 0.3 }], [1.36, { y: y - 0.07, z: -0.09, lean: -0.24, bow: 0.05, twist: 0.1 }], [2.0, { y: y - 0.08, z: -0.1, lean: -0.28, bow: 0.02 }]],
        hands: { R: [[-9, { chest: [-0.24, 0.1, 0.36] }], [0.95, { chest: [-0.24, 0.1, 0.36] }], [1.2, { of: 'med', foot: 'R', off: [0, 0.02, 0.05] }, 'pin']], L: [[-9, { chest: [0.24, 0.1, 0.36] }], [0.98, { chest: [0.24, 0.1, 0.36] }], [1.26, { of: 'med', foot: 'R', off: [0.03, 0.12, -0.05] }, 'pin']] }, eyes: [[-9, { of: 'med' }], [1.4, (s) => onDeck([me(s).x, 2.2, me(s).z])]], look: [[-9, 'strain', 0]] };
    } },
  },
  props: [[0, -0.1, 14, 60, 0.2, 60, '#6f8794']], boat: true, pier: [0, TOP, 0],
  deck,
  sunAt: (s) => { const z = me(s).z; return [-5, 8, z + 5, 0.6, 1, z]; },
  // A long lens at first: he fills the picture and the hood stands right over him. Then it opens to let the hand in.
  cam: (s) => { const k = soft(s, 0.3, 1.7), q = soft(s, 0.62, 1.25), z = me(s).z, e = soft(s, 1.5, 2.05), a = [me(s).x - 0.2 + 0.1 * e, 2.12 + 0.12 * e, z - 0.8 + 0.8 * e], b = [1.45, 1.95, 18.6], d = (p) => { const l = hypot(p[0] - F[0], p[2] - F[2]); return p.map((v, i) => (v - F[i]) / l); }, F = [mix(-1.1, 0.0, k), mix(1.62, 2.05, k) + thud(s), CAMZ(s)], A = d(a), B = d(b), w = 0.58 * q * (1 - 0.55 * soft(s, 1.5, 2.08)); return { from: F, to: F.map((v, i) => v + 5 * mix(A[i], B[i], w)), fov: mix(19, 27, q) - 4 * e }; },
};
