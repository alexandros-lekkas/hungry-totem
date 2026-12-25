import { GLOW, MORE, S as S0, base } from '../tools/common.mjs';
/**
 * S3, the Clown's double. Smoke, and beside the strong man stands the strong man. One gets a fright, the other a beat later; one bends in, the
 * other too; one lifts a hand, the other too. He is delighted. Behind his back the other becomes what he is, hammer up. Core 0.5 to 3.1 s.
 */
export default { ...base, look: 'clown', pre: 1.4, sec: 3.6, setup: S0(`${GLOW}\n${MORE}\n crew.only(me, a, k);
  const G = window.stage({ away: 5, room: 2.6, free: [-2.6, 2.6, -2] }), l = G.at(0.6, 0), r = G.at(-0.6, 0), far = G.at(0, 30), y = crew.ground(l.x, l.z), E = act.ease;
  const POOF = 0.72, BACK = 2.46, SWING = 3.0, YA = G.a - 0.35, YK = G.a + 0.35; t.put(a, l.x, l.z, YA); t.put(k, r.x, r.z, YK); t.put(me, far.x, far.z, G.a);
  crew.cast[a.id] = () => ({ yaw: YA }); // He looks past the other one until he strikes, or the game lets that one duck before he knows of anything.
  crew.cast[k.id] = (p, s) => ({ yaw: s >= BACK ? G.a - 0.12 : YK });
  const was = k.guise, breath = (n) => (s) => ({ swell: 0.3 + 0.25 * Math.sin(s * 5 + n) });
  // One part for both. \`o\`: the other, \`m\`: 1 or -1 for the mirror, \`w\`: how late he copies.
  const part = (p, o, m, w, first) => { const I = m > 0 ? 'R' : 'L', J = m > 0 ? 'L' : 'R', arm = (x, up, z) => ({ chest: [-m * x, up, z] }), other = (x, up, z) => ({ chest: [m * x, up, z] }), e = (n, v) => ({ [n]: v });
    act.play(p, { loose: 1.2, moves: [
      ...first,
      // The fright: down a little, then up and away from each other, onto the outer foot.
      [1.12 + w, 0.05, { eyes: o }], [1.15 + w, 0.16, { head: o, heed: 0.68 }, 'out'], [1.2 + w, 0.08, { y: -0.05, bow: 0.1 }, 'in'],
      [1.28 + w, 0.12, { y: 0.05, x: m * 0.13, rock: m * 0.09, side: m * 0.16, bow: -0.12, twist: -m * 0.1, shrug: 1, swell: 1, look: 'startled', [I]: arm(0.4, 0.34, 0.26), [J]: other(0.42, 0.3, 0.24), [m > 0 ? 'fLx' : 'fRx']: m * 0.12, elbowL: 0.5, elbowR: 0.5 }, 'out'], [1.4 + w, 0.12, { y: -0.04 }, 'in'], [1.52 + w, 0.18, { y: 0 }],
      // Closer: the trunk over the hip, nose to nose, head on one side.
      [1.66 + w, 0.26, { x: -m * 0.1, rock: -m * 0.1, side: -m * 0.2, bow: 0.12, twist: -m * 0.2, shrug: 0.1, swell: 0.4, look: 'doubt', dx: 0, tilt: -m * 0.2, [I]: arm(0.36, -0.02, 0.2), [J]: other(0.4, -0.04, 0.12) }],
    ], blinks: [1.05 + w * 0.5, 1.98 + w], also: breath(w * 9) }); };
  const wave = (m) => (s) => ({ chest: [-m * (0.42 + 0.1 * Math.sin((s - 2.1) * 17)), 0.52, 0.18] });
  const proud = [[-9, 0, { head: 'lens', heed: 0.7, eyes: 'lens', look: 'proud', L: { chest: [0.3, -0.1, 0.24] }, R: { chest: [-0.3, -0.1, 0.24] }, elbowL: 0.9, elbowR: 0.9, x: -0.04 }],
      // He shows them his arms, first one side, then the other.
      [0.05, 0.22, { L: { head: [0.42, 0.06, 0.04] }, elbowL: 1, x: 0.07, side: 0.12, twist: 0.2, swell: 1, bow: -0.08 }], [0.34, 0.1, { shrug: 0.5 }], [0.44, 0.12, { shrug: 0 }],
      [0.76, 0.12, { shrug: 0.9, bow: 0.08, lid: 0.8, low: 0.6, L: { chest: [0.3, 0.3, 0.2] }, side: 0.18 }, 'out'], [0.98, 0.2, { shrug: 0.2, side: 0, lid: 0.1, low: 0, L: { chest: [0.36, 0, 0.18] }, R: { chest: [-0.36, 0, 0.18] }, twist: 0 }]];
  const hat = () => { const e = V.people[k.id].bones[2].matrixWorld.elements; return [e[12], e[13] + 0.6, e[14]]; };
  part(a, k, 1, 0, proud);
  // He tries it out: a hand. It waves back! A friend! He tells us.
  act.on.get(a.id); const A2 = act.on.get(a.id).score; A2.moves.push([1.98, 0.2, { R: wave(1), elbowR: 0.3, side: -0.05, tilt: 0.05, x: 0 }], [2.3, 0.05, { eyes: 'lens' }], [2.34, 0.22, { head: 'lens', heed: 0.95, tilt: 0.12, twist: 0.05 }], [2.3, 0.18, { look: 'joy', down: 0.3 }], [2.36, 0.11, { y: -0.05 }, 'in'], [2.47, 0.13, { y: 0.06, toeL: 0.4, toeR: 0.4, fLy: 0.04, fRy: 0.04 }, 'out'], [2.6, 0.12, { y: -0.03, toeL: 0, toeR: 0, fLy: 0, fRy: 0 }, 'in'], [2.74, 0.16, { y: 0 }],
      [2.72, 0.05, { eyes: hat }], [2.8, 0.2, { head: hat, heed: 0.66, tilt: -0.05 }], [2.78, 0.14, { R: { chest: [-0.4, 0.3, 0.26] } }], [2.82, 0.1, { look: 'startled', tall: 1.3, wide: 1.14 }, 'out'], [2.94, 0.16, { y: -0.13, bow: 0.12, shrug: 1, x: 0.08, side: 0.12, L: { chest: [0.3, 0.2, 0.24] } }, 'out']);
  A2.signs = [{ side: 'R', kind: 'open', from: 2.0, to: 99, ahead: [-0.1, 1, 0.1], back: [0.3, 0.1, -1], curl: 0.08 }]; act.play(a, A2);
  const double = () => { part(k, a, -1, 0.1, [[-9, 0, { head: 'lens', heed: 0.7, eyes: 'lens', look: 'proud', L: { chest: [0.36, 0, 0.18] }, R: { chest: [-0.36, 0, 0.18] }, elbowL: 0.6, elbowR: 0.6, y: -0.05, bow: 0.14 }], [0.74, 0.2, { y: 0.02, bow: -0.06, side: -0.1, x: -0.05 }, 'out'], [0.92, 0.2, { y: 0, bow: 0, L: { chest: [0.32, -0.08, 0.26] }, R: { chest: [-0.34, -0.06, 0.24] } }], [0.94, 0.05, { eyes: a }], [1.08, 0.05, { eyes: 'lens' }], [1.02, 0.16, { side: 0.04, x: 0.02 }]]);
    const s2 = act.on.get(k.id).score; s2.moves.push([2.04, 0.13, { R: { chest: [-0.5, 0.42, 0.18] }, elbowR: 0.3 }], [2.16, 0.05, { eyes: 'lens' }], [2.22, 0.12, { R: { chest: [-0.36, -0.06, 0.22] } }, 'in'], [2.24, 0.14, { L: wave(-1), elbowL: 0.3, side: 0.05, tilt: -0.05, x: 0 }], [2.34, 0.2, { look: 'proud', smile: 0.6, mouth: 0.62, lid: 0.45, low: 0.1, slant: -0.4 }], [2.42, 0.18, { L: { head: [0.16, 0.3, -0.05] }, R: { head: [-0.16, 0.3, -0.05] }, bow: -0.16, y: -0.03 }]);
    s2.signs = [{ side: 'R', kind: 'open', from: 2.06, to: 2.26, ahead: [-0.1, 1, 0.1], back: [0.3, 0.1, -1], curl: 0.08 }, { side: 'L', kind: 'open', from: 2.24, to: 2.42, ahead: [0.1, 1, 0.1], back: [-0.3, 0.1, -1], curl: 0.08 }]; act.play(k, s2); };
  const clown = () => act.play(k, { loose: 1.6, moves: [[-9, 0, { head: a, heed: 0.55, eyes: a }], [-0.06, 0.3, { x: -0.09, rock: -0.06, side: 0.1, twist: 0.1 }], [0.34, 0.26, { x: 0.07, rock: 0.05, side: -0.07, twist: -0.06 }], [0.2, 0.05, { eyes: 'lens' }], [0.24, 0.3, { head: 'lens', heed: 0.8 }], [0.4, 0.2, { swell: 1, y: -0.05, bow: 0.1 }], [BACK, 0, { head: 'lens', heed: 0.9, eyes: 'lens', swell: 0.4, bow: 0.06 }], [BACK + 0.04, 0.06, { eyes: a }], [BACK + 0.12, 0.26, { head: a, heed: 0.72 }], [BACK + 0.02, 0.14, { y: -0.06, bow: 0.12 }], [BACK + 0.16, 0.3, { bow: -0.16, y: 0.05, swell: 1, x: 0.08, side: 0.1, twist: -0.2 }]] });
  clown(); let body = V.people[k.id]?.motion;
  // The game ducks him as soon as a hammer goes up beside him. Here he must see it first.
  let clock = -9; { const m = V.people[a.id].motion; let low = 0; Object.defineProperty(m, 'cower', { configurable: true, get: () => (clock < 2.9 ? 0 : low), set: (v) => { low = v; } }); }
  crew.each = (s) => { clock = s; quiet(); for (const p of [a, k]) p.lantern = false; for (const p of window.game().session.world.players) p.lantern = false; V.lanterns.forEach((o) => o.traverse((q) => q.layers.set(5))); const as = s > POOF && s < BACK; k.guise = as ? 1 : was; if (as) t.sim().gimmick.left = 14;
    // The wind-up of the game itself, slower on the way up; the cut falls into the blow.
    if (s >= BACK) { k.windup = Math.max(0, s < SWING ? Math.max(0.1, 0.3 - (s - BACK) * 0.44) : 0.1 - (s - SWING)); if (!k.windup && did('down', true)) k.swings++; }
    const m = V.people[k.id]?.motion; if (m && m !== body) { body = m; act.on.delete(k.id); (as ? double : clown)(); } };
  // The smoke is smaller, goes twice as fast and stays on his side: the other one must be seen, and the copying after it. A third of the paper.
  const P = V.guises?.poof; if (P && !P.tamed) { P.tamed = true; const burst = P.burst.bind(P), update = P.update.bind(P), gap = Math.hypot(l.x - r.x, l.z - r.z), ux = (l.x - r.x) / gap, uz = (l.z - r.z) / gap;
    P.burst = (...z) => { burst(...z); for (const o of P.puffs) { o.r *= 0.66; const run = Math.max(0, o.out.x * ux + o.out.z * uz); o.out.x -= run * ux * 1.3; o.out.z -= run * uz * 1.3; } P.scraps = P.scraps.filter((_, n) => n % 3 === 0); P.paper.count = P.scraps.length; P.paper.material.emissiveIntensity = 0.05; P.paper.material.color.setScalar(0.45); };
    P.update = (dt, c) => update(dt * (P.quick ? 4 : 2), c); }
  glow = () => { const p = (x, z, h) => { const o = G.at(x, z); return [o.x, y + h, o.z]; }; return [lamp(p(1.3, 2.7, 2.3), 34, WARM), lamp(p(-1.3, 2.7, 2.5), 24, COLD), lamp(p(1.7, -1.5, 2.5), 22, COLD), lamp(p(-1.8, -1.5, 2.9), 22, COLD)]; };
  window.cam = (s, tall) => { const n = E(s, 0.74, 1.3) - E(s, 2.36, 2.66); return { from: G.see(0, 4.3 - 0.06 * s, 1.35), to: G.see(0, 0, 2.05 - 0.85 * n), fov: (tall ? 74 : 54) - (tall ? 11 : 13) * n }; };`) };
