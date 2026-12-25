import { CAMP, GLOW, MORE, S as S0, base } from '../tools/common.mjs';
/**
 * S2, "One of you is the killer." Four in a row behind the fire, and the suspicion goes along it from hand to hand: the strong one points at
 * the green one, he at the medic, who has nothing to do with it and points at the straw hat, who was only humming. The picture goes with
 * the finger, low over the flames, and stays with the last of them, alone. Core 0.5 to 3.1 s.
 */
export default { ...base, pre: 2.6, sec: 3.6, setup: S0(`${GLOW}\n${MORE}\n${CAMP}
  const E = act.ease, seat = [[a, -1.46, -1.12], [me, -0.5, -1.3], [d, 0.46, -1.3], [b, 1.5, -1.12]], near = q(0, 3.2);
  seat.forEach(([p, X, Z]) => { const o = q(X, Z); t.put(p, o.x, o.z, crew.to(o, near)); crew.cast[p.id] = () => ({ yaw: crew.to(o, near), emote: did('s' + p.id, true) ? 7 : 0 }); });
  { const o = q(0, 40); t.put(k, o.x, o.z, A); } let now = -9; crew.each = (s) => { now = s; dark(); quiet(); };
  const fire = q(0, 0, 0.5), song = q(1.2, 2.4, 1.7);
  // The faces are the scene: the flame only licks at the lower edge.
  { let top = V.people[me.id].root; while (top.parent) top = top.parent; top.traverse((o) => { const f = o.geometry?.attributes?.spot && o.geometry.attributes.shape; if (!f || f.less) return; f.less = true; for (let i = 0; i < f.count; i++) f.setY(i, f.getY(i) * 0.3); f.needsUpdate = true; }); }
  // No moths round the faces.
  if (V.creatures?.root) Object.defineProperty(V.creatures.root, 'visible', { configurable: true, get: () => false, set() {} });
  const warm = (side, n, sp) => (s) => ({ chest: [side * (0.15 + 0.02 * Math.sin(s * sp + n)), 0.02 + 0.03 * Math.sin(s * sp * 0.7 + n), 0.42 + 0.02 * Math.cos(s * sp + n)] });
  const palm = (side, from, to, ahead = [side === 'L' ? 0.1 : -0.1, 0.55, 0.85], back = [0, 0.85, -0.5]) => ({ side, kind: 'open', from, to, ahead, back, curl: 0.14 });
  // A hand on its way down keeps its own shape until it lies: let go in the air, the game would put it on the knee at once.
  const slack = (side, from) => ({ side, kind: 'open', from, to: 99, ahead: [side === 'L' ? -0.15 : 0.15, -0.35, 0.92], back: [0, 0.93, 0.35], curl: 0.3 });
  const point = (from, to, ahead) => ({ side: 'L', kind: 'point', from, to, ahead, back: [0, 1, 0.1] });
  // The strong one. Already turning when the picture comes: elbow back, and the arm goes out like a gate. Later he leans forward to see along the row.
  act.play(a, { warm: true, loose: 1.25, soft: 26, moves: [
      [-9, 0, { head: fire, heed: 0.8, eyes: fire, look: 'stern', lid: 0.3, bow: 0.1, L: warm(1, 0, 3.1), R: warm(-1, 0.6, 3.1), swell: 0.3 }],
      [-0.08, 0.07, { eyes: me }], [0, 0.34, { head: me, heed: 0.56 }], [0.14, 0.3, { twist: 0.2, bow: -0.02, side: -0.06, L: { chest: [0.24, 0.16, 0.12] }, elbowL: 0.8, swell: 1 }], [0.3, 0.3, { R: { chest: [-0.3, -0.22, 0.2] }, elbowR: 0.9 }],
      [0.56, 0.15, { twist: -0.3, x: 0.04, side: 0.1, bow: 0.08, L: { chest: [0.42, 0.24, 0.32] }, elbowL: 0.05 }, 'out'], [0.76, 0.18, { nod: 0.14, x: 0, twist: -0.12, side: 0.02, bow: 0, L: { chest: [0.28, 0.18, 0.3] }, elbowL: 0.5 }], [0.96, 0.13, { nod: 0, x: 0.07, twist: -0.32, side: 0.16, bow: 0.12, L: { chest: [0.44, 0.26, 0.32] }, elbowL: 0.05 }, 'out'],
      [1.12, 0.46, { L: { chest: [0.32, -0.2, 0.26] }, elbowL: 0.5 }], [1.3, 0.06, { eyes: d }], [1.36, 0.4, { bow: 0.42, x: 0.02, twist: -0.42, side: 0 }], [2.16, 0.06, { eyes: b }], [2.2, 0.3, { bow: 0.56, z: 0.06 }],
    ], blinks: [0.36, 1.26, 2.12], signs: [palm('L', -9, 0.3), palm('R', -9, 0.32), point(0.4, 1.3, [0.95, 0.04, 0.3]), slack('L', 1.3)], also: (s) => ({ swell: 0.25 * Math.sin(s * 4.1) }) });
  // The green one: caught, both hands up, and then the quickest way out of it, the next one along.
  act.play(me, { warm: true, loose: 1, soft: 26, moves: [
      [-9, 0, { head: fire, heed: 0.7, eyes: fire, look: 'smile', bow: 0.08, L: warm(1, 2, 4.3), R: warm(-1, 2.5, 4.3) }],
      [0.44, 0.05, { eyes: a }], [0.5, 0.22, { head: a, heed: 0.7 }], [0.66, 0.13, { x: 0.09, z: -0.04, side: 0.14, bow: -0.14, shrug: 0.9, swell: 1, look: 'startled' }, 'out'], [0.74, 0.16, { L: { chest: [0.28, 0.16, 0.24] }, R: { chest: [-0.28, 0.16, 0.24] } }, 'out'],
      [1.04, 0.05, { eyes: d }], [1.08, 0.24, { head: d, heed: 0.52, look: 'doubt', dx: 0, shrug: 0.2 }], [1.1, 0.18, { twist: 0.06, side: -0.08, bow: 0.1, L: { chest: [0.2, 0.06, 0.28] }, elbowL: 0.6 }], [1.12, 0.22, { R: { chest: [0.0, 0.22, 0.3] }, elbowR: 0.5 }],
      [1.32, 0.09, { x: -0.03, side: -0.16, L: { chest: [0.38, 0.22, 0.24] } }, 'out'], [1.33, 0.1, { turn: 0.12, tilt: 0.12 }, 'out'], [1.44, 0.08, { L: { chest: [0.27, 0.18, 0.25] } }], [1.53, 0.08, { L: { chest: [0.39, 0.24, 0.24] } }, 'out'], [1.62, 0.2, { turn: 0, tilt: 0 }], [1.62, 0.3, { x: -0.13, side: -0.24, bow: 0.02 }], [1.7, 0.05, { eyes: 'lens' }], [1.74, 0.16, { heed: 0.3 }], [1.92, 0.05, { eyes: d }], [1.94, 0.2, { heed: 0.5 }], [1.74, 0.3, { R: { chest: [-0.24, -0.1, 0.26] } }],
      [1.94, 0.34, { L: { chest: [0.28, -0.16, 0.28] }, elbowL: 0.4, side: -0.02 }], [2.12, 0.06, { eyes: b }], [2.2, 0.3, { bow: 0.3, z: 0.04, twist: -0.34 }],
    ], blinks: [0.22, 1.06, 2.08], signs: [palm('L', -9, 1.18), palm('R', -9, 1.7), slack('R', 1.7), slack('L', 2.02), { side: 'L', kind: 'thumb', from: 1.18, to: 2.02, ahead: [0, 0.8, 0.6], back: [0, -0.6, 0.8] }], also: (s) => ({ swell: 0.2 * Math.sin(s * 6.3 + 1), side: 0.02 * Math.sin(s * 3.3) }) });
  // The medic: back with the hips, the chest, and last both hands. No, no, no. That one!
  const no = (side, n) => (s) => ({ chest: [side * (0.3 + 0.08 * Math.sin((s - 1.5) * 15 + n) * E(s, 1.5, 1.6)), 0.24, 0.28] });
  act.play(d, { warm: true, loose: 1, soft: 26, moves: [
      [-9, 0, { head: fire, heed: 0.75, eyes: fire, look: 'calm', bow: 0.14, L: warm(1, 4, 3.7), R: warm(-1, 4.4, 3.7) }],
      [0.24, 0.3, { x: -0.03, side: 0.05 }], [0.72, 0.06, { eyes: a }], [0.78, 0.26, { head: me, heed: 0.55 }], [0.9, 0.24, { bow: 0.2, shrug: 0.3, x: 0.03 }], [1.2, 0.05, { eyes: me }],
      [1.36, 0.14, { z: -0.1, y: 0.02, lean: -0.08, x: 0.05, look: 'startled', smile: -0.1 }, 'out'], [1.42, 0.16, { bow: -0.16, side: 0.1, shrug: 1 }, 'out'], [1.48, 0.16, { L: no(1, 0), R: no(-1, 0.9), elbowL: 0.35, elbowR: 0.35 }, 'out'],
      [1.56, 0.12, { turn: 0.15 }], [1.68, 0.12, { turn: -0.15 }], [1.8, 0.12, { turn: 0.1 }], [1.9, 0.1, { turn: 0 }],
      [1.88, 0.05, { eyes: b }], [1.92, 0.24, { head: b, heed: 0.48, look: 'stern', slant: -0.3 }], [1.96, 0.18, { twist: 0.16, x: -0.02, side: -0.06, shrug: 0.4, L: { chest: [0.2, 0.16, 0.14] }, elbowL: 0.8 }], [2.0, 0.24, { R: { chest: [-0.24, 0.0, 0.26] } }],
      [2.13, 0.15, { x: 0.08, rock: -0.06, z: 0, bow: 0.18 }, 'out'], [2.17, 0.14, { twist: -0.26, side: 0.2, shrug: 0.1, L: { chest: [0.48, 0.24, 0.22] }, elbowL: 0.05 }, 'out'], [2.2, 0.12, { nod: 0.14 }, 'out'], [2.32, 0.14, { nod: 0 }], [2.42, 0.1, { L: { chest: [0.43, 0.19, 0.24] } }], [2.52, 0.1, { L: { chest: [0.5, 0.26, 0.22] } }, 'out'], [2.68, 0.24, { L: { chest: [0.3, 0.02, 0.24] }, elbowL: 0.1, x: -0.12, side: -0.12, twist: -0.1 }],
    ], blinks: [0.62, 1.32, 1.94], signs: [palm('L', -9, 1.42), palm('R', -9, 1.42), palm('L', 1.42, 2.06, [0.12, 1, 0.1], [0, 0.1, -1]), palm('R', 1.42, 2.1, [-0.12, 1, 0.1], [0, 0.1, -1]), slack('R', 2.1), slack('L', 2.8), point(2.06, 2.8, [0.99, 0.06, -0.1])], also: (s) => ({ swell: 0.2 * Math.sin(s * 5.2 + 2) }) });
  // The straw hat hums, swaying, chin up. It has become quiet. He looks along the row, gets smaller, and looks to us.
  const calm = (s) => 1 - E(s, 1.86, 2.2), hum = (s) => Math.sin(s * 5.0) * calm(s);
  act.play(b, { warm: true, loose: 1.05, moves: [
      [-9, 0, { head: song, heed: 0.85, eyes: song, nod: -0.14, look: 'cosy', bow: 0.04, L: warm(1, 1, 5), R: warm(-1, 1, 5) }],
      [2.14, 0.06, { eyes: d }], [2.16, 0.1, { lid: 0, low: 0, arch: 0 }], [2.24, 0.26, { head: d, heed: 0.5, nod: -0.24 }], [2.34, 0.16, { mouth: 0.24, smile: 0, up: 0.03, down: 0.08 }],
      [2.44, 0.2, { x: 0.08, z: -0.08, lean: -0.08, side: 0.1 }, 'out'], [2.5, 0.2, { bow: -0.1, shrug: 0.9, swell: 1 }, 'out'], [2.6, 0.26, { L: { chest: [0.11, 0.2, 0.23] }, elbowL: 0 }], [2.68, 0.26, { R: { chest: [-0.09, 0.15, 0.25] }, elbowR: 0 }], [2.7, 0.3, { shrug: 1, y: -0.08, bow: 0.12 }],
      [2.68, 0.05, { eyes: 'lens' }], [2.74, 0.22, { head: 'lens', heed: 1, nod: -0.36, side: 0.02 }], [2.8, 0.14, { tall: 1.42, wide: 1.22 }, 'out'], [3.0, 0.4, { tilt: 0.1, side: -0.04 }], [3.04, 0.05, { eyes: d }], [3.18, 0.05, { eyes: 'lens' }], [3.02, 0.2, { mouth: 0.3, smile: -0.3, down: 0.05, up: 0.02 }], [3.2, 0.14, { shrug: 1.15, y: -0.1 }], [3.38, 0.2, { shrug: 1 }],
    ], blinks: [0.9, 2.1, 3.3], signs: [palm('L', -9, 2.6), palm('R', -9, 2.6)],
    also: (s) => ({ side: 0.13 * hum(s), x: 0.05 * hum(s), rock: 0.05 * hum(s), tilt: 0.1 * Math.sin(s * 5.0 - 0.8) * calm(s), swell: 0.15 * Math.sin(s * 3.4) }) });
  glow = () => [lamp(q(-1.3, 1.1, 1.0), 9, WARM), lamp(q(1.3, 1.1, 1.0), 9, WARM), lamp(q(2.6, -2.9, 2.4), 10, COLD), lamp(q(-2.6, -2.9, 2.4), 10, COLD)];
  // Along the row with the finger, a little behind it, then on to the last one.
  window.cam = (s, tall) => { const X = -0.98 + 0.98 * E(s, 1.0, 1.62) + 0.92 * E(s, 1.78, 2.36) + 0.78 * E(s, 2.42, 2.84), n = E(s, 2.42, 2.84);
    return { from: q(X * 0.78, 1.55 - 0.08 * s, 1.5), to: q(X, -1.2, (tall ? 0.76 : 0.71) + 0.15 * n), fov: (tall ? 54 : 32.5) - (tall ? 14 : 10.5) * n }; };`) };
