import { GLOW, MORE, S as S0, base } from '../tools/common.mjs';
const S = (body) => S0(`${MORE.includes('const V =') ? '' : GLOW}\n${MORE}\n${body}`);
/**
 * S5, "One of you is for sale." The friend waves to the others with his whole body. The seller looks who is watching, points at him,
 * once more, and once is enough: two hands clap on the edge of the pier, the hood heaves itself up behind them. Core 0.5 to 3.1 s.
 */
export default { ...base, pre: 2.0, sec: 3.6, setup: S(`crew.only(me, d, k); d.role = 'traitor';
  const O = 16.2, FACE = yaw + 1.57; on(me, O + 0.78, 0.95, FACE); on(d, O - 0.72, 0.35, FACE - 0.25); on(k, O + 0.12, -2.75, FACE, -2.4);
  const H = at(O + 0.12, -2.75), E = (x, a, b, how) => act.ease(x, a, b, how); let now = -9;
  // Out of the water: the head, back under by its weight; up on straight arms, a halt; then a boot on the planks and the rest of him over the edge.
  const rise = (s) => -2.75 + 1.7 * E(s, 1.46, 1.76) - 0.22 * E(s, 1.7, 1.88) + 1.42 * E(s, 1.84, 2.2) - 0.1 * E(s, 2.18, 2.3) + 1.31 * E(s, 2.3, 2.66) - 0.06 * E(s, 2.62, 2.76);
  const near = (s) => -2.45 + 0.25 * E(s, 1.94, 2.2) + 0.86 * E(s, 2.28, 2.66), place = (s) => at(O + 0.1, near(s));
  fix(k.id, { guise: () => -1, x: () => place(now).x, z: () => place(now).z, y: () => rise(now), vy: () => 0, yaw: () => FACE, aim: () => FACE });
  crew.each = (s) => { now = s; wet(s); quiet(); t.sim().weight.glow[d.id] = 1; me.lantern = d.lantern = false; for (const p of window.game().session.world.players) p.lantern = false; };
  crew.cast[k.id] = () => ({ yaw: FACE }); crew.cast[0] = () => ({ yaw: FACE }); crew.cast[d.id] = () => ({ yaw: FACE - 0.25 });
  // The planks give when he takes hold and when he hangs his weight on them.
  const jolt = (s, at, much) => (s < at ? 0 : -much * Math.exp(-(s - at) * 8) * Math.sin((s - at) * 30)), planks = (s) => jolt(s, 1.31, 0.035) + jolt(s, 1.44, 0.045) + jolt(s, 1.98, 0.05) + jolt(s, 2.5, 0.085);
  // Water: a gush where he breaks through, and streams off his arms and shoulders as long as he is wet.
  let drop; const D = V.effects.dots, spawn = D.spawn.bind(D); D.spawn = (o, ...z) => { if (!drop && o.gravity > 12 && o.stretch >= 0.4) drop = o; spawn(o, ...z); };
  const wet = (s) => { if (s > 1.44 && did('gush', true)) V.effects.water?.enter?.(H.x, H.z, 1.3); if (s > 1.92 && did('gush2', true)) V.effects.water?.enter?.(H.x, H.z, 0.9);
    if (!drop || s < 1.5) return; const b = V.people[k.id].bones, much = 9 * (1 - 0.7 * E(s, 2.6, 3.4)); for (let n = 0; n < much; n++) { const e = b[[1, 2, 3, 4][n % 4]].matrixWorld.elements, r = () => (Math.random() - 0.5) * 0.5; spawn(drop, e[12] + r(), e[13] + 0.1 + r(), e[14] + r(), r(), -0.6, r(), 1.7, -1e3); } };
  // --- He waves: the hips go one way, the arm the other, from foot to foot, 2.1 times a second, and tires of it.
  // No two waves alike: a big one, one on his toes, a small one, one that forgets itself half way.
  const TIDE = [[-2, -1], [-1.6, 1], [-1.2, -1], [-0.75, 1], [-0.32, -0.9], [0.1, 1], [0.5, -1], [0.86, 0.95], [1.2, -0.95], [1.54, 1], [1.86, -0.8], [2.16, 0.75], [2.42, -0.45], [2.6, 0.1], [2.9, 0]];
  const sway = (s) => { const n = TIDE.findIndex(([x]) => x > s); if (n < 1) return n ? 0 : -1; const [[p, v], [r, z]] = [TIDE[n - 1], TIDE[n]], u = (s - p) / (r - p); return v + (z - v) * u * u * (3 - 2 * u); }, late = (s) => sway(s - 0.07);
  const others = at(O + 1.6, 9, 1.9), hood = () => [place(now).x, rise(now) + 2.1, place(now).z], hand = (s) => ({ chest: [-0.36 - 0.25 * late(s), 0.6 - 0.07 * Math.abs(late(s)), 0.12] });
  act.play(me, { loose: 1, moves: [
      [-9, 0, { head: others, heed: 0.85, eyes: others, look: 'joy', down: 0.2, R: hand, elbowR: 0.3, L: [0.42, 0.66, -0.02], swell: 0.5, fLx: 0.05, fRx: -0.05 }],
      // Up on his toes once, so that they see him.
      [0.62, 0.16, { y: -0.075, bow: 0.13 }], [0.8, 0.16, { y: 0.06, bow: -0.09, toeL: 0.55, toeR: 0.55, fLy: 0.05, fRy: 0.05, L: [0.5, 0.86, 0.02] }, 'out'], [1.02, 0.16, { y: -0.05, bow: 0.05, toeL: 0, toeR: 0, fLy: 0, fRy: 0, L: [0.42, 0.66, -0.02] }, 'in'], [1.2, 0.2, { y: 0 }],
      [0.84, 0.1, { down: 0.34, up: 0.08 }], [1.2, 0.2, { down: 0.18, up: 0.03 }],
      // Something clapped on the wood. Nothing. On he waves.
      [1.5, 0.06, { eyes: at(O + 0.1, 0.2, 1.4) }], [1.72, 0.06, { eyes: others }], [1.9, 0.2, { down: 0.3, up: 0.06 }],
      // The planks jump under him and it rains on his neck. The arm dies in the air, the smile goes last; eyes, head, and half a step away.
      [2.44, 0.1, { shrug: 0.9, nod: 0.1 }, 'out'], [2.5, 0.26, { R: { chest: [-0.42, 0.42, 0.18] } }], [2.52, 0.12, { down: 0.08, up: 0.02 }],
      [2.56, 0.06, { eyes: hood }], [2.6, 0.28, { head: hood, heed: 0.45, nod: 0 }], [2.66, 0.12, { tall: 1.28, wide: 1.12, lid: 0 }, 'out'], [2.72, 0.12, { smile: -0.16, mouth: 0.26, down: 0.3, up: 0.1 }],
      [2.74, 0.3, { x: -0.22, rock: -0.12, side: -0.1, twist: -0.16, shrug: 0.7, bow: -0.1, swell: 1 }, 'out'], [2.76, 0.24, { fRx: -0.34, fRz: 0.08 }], [2.76, 0.12, { fRy: 0.09 }, 'out'], [2.88, 0.12, { fRy: 0 }, 'in'], [3.04, 0.22, { fLx: -0.14 }], [3.04, 0.11, { fLy: 0.06 }, 'out'], [3.15, 0.11, { fLy: 0 }, 'in'],
      [2.84, 0.3, { R: { chest: [-0.3, 0.16, 0.26] } }], [2.8, 0.3, { L: { chest: [0.32, 0.1, 0.24] } }],
    ], blinks: [0.35, 1.9, [2.5, 0.8]], signs: [{ side: 'R', kind: 'open', from: -9, ahead: [-0.1, 1, 0.12], back: [0, 0.1, -1], curl: (s) => 0.08 + 0.1 * Math.abs(late(s)) + 0.3 * E(s, 2.6, 2.9) }],
    also: (s) => ({ x: 0.075 * sway(s), rock: 0.1 * sway(s), side: -0.17 * late(s), tilt: -0.13 * late(s), twist: 0.08 * late(s), y: 0.018 - 0.036 * Math.abs(sway(s)) + planks(s), toeL: 0.2 * Math.max(0, -sway(s)), toeR: 0.2 * Math.max(0, sway(s)), swell: 0.2 * Math.sin(s * 7) }) });
  // --- The seller. Eyes left, eyes right, then the arm.
  const him = () => { const e = V.people[me.id].bones[1].matrixWorld.elements; return [e[12], e[13] + 0.1, e[14]]; }, watchers = at(O - 3.2, 6, 1.7);
  act.play(d, { loose: 1.05, moves: [
      // Weight on the far foot, one hand rubbing the other.
      [-9, 0, { head: others, heed: 0.6, eyes: others, look: 'calm', lid: 0.24, low: 0.08, mouth: 0.32, x: 0.07, rock: 0.05, side: -0.06, bow: 0.05, L: [0.12, 0.74, 0.25], R: [-0.06, 0.77, 0.27], elbowL: 0.35, elbowR: 0.35 }],
      [0.3, 0.06, { eyes: watchers }], [0.34, 0.24, { head: watchers, heed: 0.6 }], [0.62, 0.06, { eyes: him }], [0.68, 0.24, { head: him, heed: 0.85, lid: 0.4, slant: -0.2 }],
      // Wind-up: back onto that foot, elbow behind him, small.
      [0.82, 0.24, { x: 0.12, y: -0.06, bow: 0.16, twist: -0.42, shrug: 0.5, R: { chest: [-0.36, 0.02, -0.12] }, elbowR: 0.8 }],
      // And out with it: hip, shoulder, finger. A step towards him.
      [1.08, 0.13, { x: -0.13, y: -0.02, rock: -0.09, twist: 0.36, bow: 0.05, side: -0.12, shrug: 0.25 }, 'out'], [1.1, 0.2, { fRx: -0.16, fRz: 0.05 }], [1.1, 0.09, { fRy: 0.07, toeR: -0.2 }, 'out'], [1.19, 0.1, { fRy: 0, toeR: 0 }, 'in'],
      [1.13, 0.12, { R: { chest: [-0.68, 0.24, 0.2] }, elbowR: 0.1 }, 'out'], [1.1, 0.2, { L: [0.4, 0.68, -0.08] }],
      // They came. He does not look round: he jabs again. This one. Yes, this one.
      [1.42, 0.05, { eyes: at(O, -1.6, 1.5) }], [1.5, 0.14, { twist: 0.08, x: -0.05, R: { chest: [-0.5, 0.26, 0.2] } }], [1.66, 0.1, { twist: 0.42, x: -0.15, R: { chest: [-0.72, 0.26, 0.18] } }, 'out'], [1.7, 0.05, { eyes: him }],
      [1.66, 0.12, { nod: 0.14 }], [1.8, 0.16, { nod: 0 }], [1.9, 0.1, { twist: 0.3, R: { chest: [-0.58, 0.24, 0.2] } }], [2.0, 0.1, { twist: 0.4, R: { chest: [-0.72, 0.22, 0.18] } }, 'out'],
      // Has anybody seen it?
      [1.8, 0.05, { eyes: watchers }], [1.8, 0.28, { head: watchers, heed: 0.42, shrug: 0.5 }], [2.08, 0.05, { eyes: him }], [2.1, 0.2, { head: him, heed: 0.8, shrug: 0.25 }],
      [2.04, 0.24, { R: { chest: [-0.68, -0.02, 0.24] } }],
      // He has come. The seller sees it, and puts the finger away, slowly, as if nothing had been: behind his back with it, eyes on the sky.
      [2.3, 0.06, { eyes: hood }], [2.34, 0.22, { head: hood, heed: 0.4, tilt: 0.05 }], [2.4, 0.26, { x: 0.04, rock: 0.04, shrug: 0.5 }],
      [2.56, 0.4, { R: { chest: [-0.46, 0.0, 0.3] }, twist: 0.12 }], [2.62, 0.06, { eyes: others }], [2.66, 0.3, { head: others, heed: 0.75, lid: 0.3, low: 0.12, smile: 0.12, mouth: 0.26 }], [2.7, 0.34, { x: 0.1, rock: 0.06, side: -0.05, bow: 0, shrug: 0.2 }],
      [2.84, 0.4, { R: { chest: [-0.3, -0.36, -0.12] }, L: { chest: [0.3, -0.36, -0.12] }, twist: 0, elbowR: 0.5, elbowL: 0.5 }], [2.94, 0.06, { eyes: at(O - 1.6, 5, 4.4) }], [3.04, 0.3, { nod: -0.1, tilt: -0.08 }],
    ], blinks: [0.56, 1.36, 2.64], signs: [{ side: 'R', kind: 'point', from: 1.1, to: 2.7, ahead: [-1, 0.05, 0.12], back: [0, 1, 0.1] }],
    also: (s) => ({ y: planks(s) * 1.2, swell: 0.35 + 0.3 * Math.sin(s * 6.1), L: 0, Lx: 0.012 * Math.sin(s * 15) * (1 - E(s, 0.7, 0.8)), Rx: 0.016 * Math.sin(s * 15) * (1 - E(s, 0.7, 0.8)) }) });
  // --- The hood. One hand, the other, and up.
  const edge = (o, up = 0) => ({ at: at(O + 0.1 + o, -1.5, 1.38 + up) });
  act.play(k, { loose: 1.5, moves: [
      [-9, 0, { head: 'lens', heed: 0.5, eyes: 'lens', bow: 0.3, L: { chest: [0.3, 0.55, 0.3] }, R: { chest: [-0.3, 0.55, 0.3] } }],
      [0.92, 0.28, { R: edge(0.42, 0.3) }], [1.2, 0.11, { R: edge(0.42) }, 'in'], [1.08, 0.26, { L: edge(-0.4, 0.3) }], [1.34, 0.1, { L: edge(-0.4) }, 'in'],
      // The head, and a look over the edge.
      [1.26, 0.2, { nod: -0.42, bow: 0.16 }], [1.7, 0.2, { nod: 0.12 }], [1.8, 0.18, { bow: 0.44, elbowL: 0.7, elbowR: 0.7 }],
      // One shoulder, the other, and the head falls back after them. Halt, on straight arms.
      [1.94, 0.18, { side: 0.24, twist: 0.2, shrug: 0.8 }], [2.06, 0.2, { side: -0.14, twist: -0.1, bow: 0.24, elbowL: 0, elbowR: 0 }], [2.12, 0.16, { nod: -0.24 }], [2.24, 0.16, { nod: 0.1, side: 0, shrug: 1 }],
      // A boot on the planks, the weight over it, and up.
      [2.28, 0.2, { fLy: 0.34, fLz: 0.36, bow: 0.5, rock: 0.1 }], [2.44, 0.1, { fLy: 0 }, 'in'], [2.4, 0.3, { fRz: -0.36 }], [2.46, 0.16, { y: -0.12 }], [2.62, 0.3, { y: 0, fLz: 0.06, rock: 0 }], [2.7, 0.14, { fRy: 0.14 }], [2.72, 0.28, { fRz: 0 }], [2.84, 0.14, { fRy: 0 }, 'in'],
      [2.5, 0.3, { R: { chest: [-0.4, -0.12, 0.24] }, elbowR: 0.4 }], [2.58, 0.3, { L: { chest: [0.4, -0.12, 0.24] }, elbowL: 0.4 }], [2.58, 0.4, { bow: 0.16, twist: 0, shrug: 0.35 }],
      [2.5, 0.08, { eyes: d }], [2.78, 0.08, { eyes: me }], [2.84, 0.34, { head: me, heed: 0.9, tilt: -0.14, side: -0.08, bow: 0.3 }],
    ], also: (s) => ({ swell: 0.5 + 0.5 * Math.sin(s * 5) }) });
  glow = () => [lamp(at(O + 0.1, -0.5, 2.7), 7, COLD), lamp(at(O + 1.4, 3.6, 2.6), 11, WARM), lamp(at(O - 2.2, -2.2, 3.0), 12, COLD), lamp(at(O + 1.6, -4.6, 3.0), 12, COLD), lamp(at(O - 1.5, 3.5, 2.4), 6, COLD)];
  window.cam = (s, tall) => { const shake = planks(s) * 0.45; return { from: at(O - 0.05, 4.2 - 0.1 * s, 2.45 + shake), to: at(O + 0.03, -1.0, 2.0 + 0.5 * E(s, 2.0, 2.75) + shake), fov: tall ? 52 : 33.5 + 3 * E(s, 2.2, 2.75) }; };`) };
