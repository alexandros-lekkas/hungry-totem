/** The play shots. Each is the running game with a player's own camera; people move only by the keys a player has. Names: shot + take. */
const HELP = `
  const g = window.game(), V = g.view, w = t.world(), sim = t.sim(), [me] = w.players, [a, b, d] = crew.mates, k = crew.killer, { boat, pier } = g;
  const yaw = pier.yaw, u = { x: Math.sin(yaw), z: Math.cos(yaw) }, n = { x: u.z, z: -u.x }, PI = Math.PI;
  /** On the pier: metres out from the shore, metres to the side. */
  const at = (out, side = 0) => ({ x: boat.x + u.x * (out - 20) + n.x * (side - 3.6), z: boat.z + u.z * (out - 20) + n.z * (side - 3.6) });
  const on = (p, out, side, look = yaw, y = 1.3) => { const q = at(out, side); t.put(p, q.x, q.z, look, { y }); };
  if (V.effects?.firm) V.effects.firm.update = () => undefined; /* no star over the killer */ sim.tickTotem = () => {}; w.bloodMoon = false; V.red = 0;
  const parts = (x) => { sim.parts.forEach((i) => { i.holder = -2; }); w.engine = x ? 1 : 0; w.sailing = x; };
  const did = crew.once(), ease = crew.ease, fresh = (...l) => l.forEach((p) => { p.stamina = 100; });
  const flip = (v) => Math.atan2(Math.sin(v), Math.cos(v));
  /** Hands on a mouse: a look that speeds up, goes a little too far and settles. */
  const look = (s, from, sec, by) => { const v = Math.max(0, s - from) / sec; return v <= 0 ? 0 : by * (1 - Math.exp(-4.2 * v * v) * Math.cos(2.1 * v)); };
  const sway = (s, much = 1) => (Math.sin(s * 2.3) * 0.02 + Math.sin(s * 3.7 + 1) * 0.012) * much;
  /** Runs after somebody and stays so many metres behind. */
  const after = (p, who, gap, more = {}) => { const way = crew.to(p, who), v = Math.min(1, Math.max(0, (crew.gap(p, who) - gap) * 1.6 + 0.25)); return crew.go(way, { sprint: true, mx: Math.sin(way) * v, mz: Math.cos(way) * v, ...more }); };
  /** An open beach that rises gently: at(o, l) is o metres out to sea from the water's edge, l along it. */
  const beach = (skip = 0, long = 13) => { const found = []; const h = (x, z) => g.land(x, z);
    for (let v = 0; v < 6.28; v += 0.04) { let r = 170; while (r > 5 && h(Math.sin(v) * r, Math.cos(v) * r) < 0) r -= 0.25;
      const o = { x: Math.sin(v), z: Math.cos(v) }, l = { x: o.z, z: -o.x }, spot = (out, side = 0) => ({ x: o.x * (r + out) + l.x * side, z: o.z * (r + out) + l.z * side });
      let last = 0, rough = 0; for (let s = 0; s <= long; s++) { const q = spot(-s), y = h(q.x, q.z); rough = Math.max(rough, Math.abs(y - last)); last = y; if (s > 1 && y < 0.15) rough = 9; }
      const deep = [3, 5].every((s) => { const q = spot(s); return h(q.x, q.z) < -0.5; }), A = spot(0), B = spot(-long);
      if (rough < 0.4 && deep && crew.clear(A.x, A.z, B.x, B.z, 1.5) && crew.gap(A, at(8)) > 25) found.push({ at: spot, way: v, score: rough }); }
    if (!found.length) throw new Error('no beach'); found.sort((p, q) => p.score - q.score); return found[skip % found.length]; };
  /** Round the big fire: r metres from it in the direction v0, l to the side. */
  const fire = t.place('camp'), round = (v0) => { const o = { x: Math.sin(v0), z: Math.cos(v0) }, s = { x: o.z, z: -o.x }; return (r, l = 0) => ({ x: fire.x + o.x * r + s.x * l, z: fire.z + o.z * r + s.z * l }); };
  const set = (p, q, face) => t.put(p, q.x, q.z, typeof face === 'number' ? face : crew.to(q, face));
`;
const base = { look: 'fisherman', looks: [0, 1, 2, 3, 4], role: 'survivor', pre: 0.5 };
const S = (body) => `() => {${HELP}\n${body}\n}`;
export const PLAY = {};
const add = (name, more, body) => { PLAY[name] = { ...base, ...more, setup: S(body) }; };

// P1 + P2: down the pier with the hood behind, friends in the boat; the hook comes down, he dives under it. One take.
const pier = (name, view, { gap = 2.0, blow = 1.9, leap = 0.32, side = 0.62, pace = 1, sec = 3.4, k0 = -2.0, gulls = true, lag = 0.4 } = {}) => add(name, { sec, pre: 0.4 }, `
  crew.only(me, a, b, k); parts(24); on(me, 0.6, 0.1); on(k, ${k0}, ${side}); ${gulls ? '' : 'V.creatures?.root.scale.setScalar(0.0001);'}; on(a, 20.4, 3.9, yaw + PI, 0.7); on(b, 18.4, 3.5, yaw + PI, 0.7);
  let hit = 9; crew.each = (s) => { fresh(me, k); if (k.windup > 0 && hit > 8) hit = s; };
  crew.cast[0] = (m, s) => { const v = ${view}; const way = yaw + 0.03 * Math.sin(s * 2), v2 = ${pace}; return crew.go(way, { sprint: true, mx: Math.sin(way) * v2, mz: Math.cos(way) * v2, yaw: yaw + v + sway(s), pitch: 0.1, jump: did('up', s > ${blow} + ${leap}) || did('dive', s > ${blow} + ${leap} + 0.12) }); };
  crew.cast[k.id] = (m, s) => { const i = after(m, me, ${gap}, { act: did('blow', s > ${blow}) }); if (s > ${blow} + 0.03) { i.mx = Math.sin(yaw) * ${lag}; i.mz = Math.cos(yaw) * ${lag}; } return i; };
  crew.cast[a.id] = (m, s) => ({ yaw: crew.to(m, me), emote: did('a', s > 0.1) ? 3 : 0 }); crew.cast[b.id] = (m, s) => ({ yaw: crew.to(m, me), emote: did('b', s > 0.6) ? 1 : 0 });`);
pier('p1a', '0.62');
pier('p1b', '-0.62', { side: -0.62 });
pier('p1c', 'look(s, 0.95, 0.34, 2.75)', { gap: 1.8 });
// The hood stays within an arm's length, no gulls, the look back comes early; to be cut as the hook goes into the planks, six pictures into the dive.
const near = { gap: 0.8, blow: 1.75, leap: -0.34, pace: 0.9, side: 0.3, sec: 2.4, k0: -1.3, gulls: false };
pier('p1d', 'look(s, 0.72, 0.3, 2.85)', near);
pier('p1g', 'look(s, 0.72, 0.3, 2.85)', { ...near, blow: 1.5, leap: -0.16, lag: 0.75 });
pier('p1h', 'look(s, 0.72, 0.3, 2.85)', { ...near, blow: 1.55, leap: -0.24, lag: 0.95, gap: 0.9 });
pier('p1e', 'look(s, 0.72, 0.3, -2.85)', { ...near, side: -0.25, leap: -0.28, gap: 1.15 });
pier('p1f', 'look(s, 0.72, 0.3, 2.6)', { ...near, gap: 1.0, side: 0.5, leap: -0.4 });

// P3: "Earlier that night." Four at the fire, all dancing.
const camp = (name, v0, me0, more = '') => add(name, { sec: 2.2, pre: 1.6 }, `
  crew.only(me, a, b, d); const q = round(${v0}), C = q(0); set(me, q(${me0[0]}, ${me0[1]}), C); set(a, q(0.6, 2.7), q(4, 0)); set(b, q(-2.2, 0.9), q(4, 0)); set(d, q(0.2, -2.6), q(4, 0));
  crew.cast[0] = (m, s) => ({ yaw: crew.to(m, C) + ${me0[2]} + 0.16 * (s - 2) + sway(s), pitch: 0.12, emote: did('0', s > 0.1) ? 8 : 0 });
  [a, b, d].forEach((p, i) => { crew.cast[p.id] = (m, s) => ({ yaw: crew.to(m, q(4, 0)), emote: did('e' + i, s > [0.35, 1.3, 1.5][i]) ? [8, 1, 5][i] : 0 }); }); ${more}`);
// Nobody moves together with anybody.
const camp2 = (name, v0, sg) => add(name, { sec: 2.4, pre: 1.6 }, `
  crew.only(me, a, b, d); const q = round(${v0}), C = q(0), cam = q(5, 0); set(me, q(2.7, ${sg} * -1.2), cam); set(a, q(1.3, ${sg} * 2.2), cam); set(b, q(-1.7, ${sg} * 1.4), cam); set(d, q(0.3, ${sg} * -2.8), cam);
  crew.cast[0] = (m, s) => ({ yaw: crew.to(m, q(0, ${sg} * 0.4)) + 0.1 * ${sg} * (s - 2) + sway(s), pitch: 0.12, emote: did('0', s > 0.1) ? 8 : 0 });
  [a, b, d].forEach((p, i) => { crew.cast[p.id] = (m, s) => ({ yaw: crew.to(m, i === 2 ? me : cam), emote: did('e' + i, s > [0.62, 0.88, 1.5][i]) ? [8, 8, 1][i] : 0 }); });`);
camp2('p3c', 0.5, 1); camp2('p3d', 2.4, -1);
camp('p3a', 0.5, [3.0, 1.0, 0.1]); camp('p3b', 2.4, [3.0, -1.0, -0.1]);

// P7: out of the sea behind whoever carries the battery. The player looks back at the water, sees him, runs.
const sea = (name, skip, { from = 5, start = 0.7, turn = 1.35 } = {}) => add(name, { sec: 3.2, pre: 0.8 }, `
  crew.only(me, k); const B = beach(${skip}), out = B.way, me0 = B.at(-2.6, 0.2), k0 = B.at(${from}, -0.5); set(me, me0, out + PI); set(k, k0, out + PI); k.y = 0; crew.give(me, 'battery');
  crew.each = () => fresh(me, k);
  crew.cast[0] = (m, s) => { const see = out + 0.25 + sway(s); return s < ${turn} ? { yaw: see, pitch: 0.1, ...(s < ${turn} - 0.35 ? { mx: -Math.sin(out) * 0.45, mz: -Math.cos(out) * 0.45 } : {}) } : s < ${turn} + 0.4 ? { yaw: see, pitch: 0.1, mx: Math.sin(out) * 0.12, mz: Math.cos(out) * 0.12 } : crew.go(out + PI, { sprint: true, yaw: see, pitch: 0.12 }); };
  crew.cast[k.id] = (m, s) => (s > ${start} ? after(m, me, 1.9, { act: did('hook', s > 3.1) }) : { yaw: out + PI });`);
// No turn on the spot. He hears it, runs straight at the lens, and the blow comes within a second.
const surf = (name, skip, { run = 1.35, blow = 2.15, drop = false, start = 0.35, from = 4 } = {}) => add(name, { sec: 2.6, pre: 0.7 }, `
  crew.only(me, k); const B = beach(${skip}), out = B.way; set(me, B.at(-2.6, 0.2), out + PI); set(k, B.at(${from}, -0.6), out + PI); k.y = 0; crew.give(me, 'battery'); crew.each = () => fresh(me, k);
  crew.cast[0] = (m, s) => { const see = out + 0.22 + sway(s), v = s < ${run} ? 0.4 : 1; return { ...crew.go(out + PI, { sprint: s > ${run} }), mx: -Math.sin(out) * v, mz: -Math.cos(out) * v, yaw: see, pitch: 0.1, drop: ${drop} && did('drop', s > ${run}) }; };
  crew.cast[k.id] = (m, s) => (s > ${start} ? after(m, me, 1.3, { act: did('hook', s > ${blow}) }) : { yaw: out + PI });`);
surf('p7c', 2); surf('p7d', 2, { drop: true, blow: 1.95 }); surf('p7e', 0, { start: 0.2, blow: 2.1 });
sea('p7a', 0); sea('p7b', 2, { from: 4, turn: 1.5 });

// P21: "With friends." The dive at the strong man by the fire, seen by a third.
const tackle = (name, v0, w, o, r, n0, p, ml = -1.5) => add(name, { sec: 2.0, pre: 2.0 }, `
  crew.only(me, a, b, d); const q0 = round(${v0}), q = (r, l) => q0(r, l * ${w}), sa = q(${r}, ${o}), s0 = q(${r} + 0.2, ${o} - 6.6), sm = q(${r} + ${n0}, ${ml}), sd = q(-2.6, 1);
  set(me, sm, fire); set(a, sa, sm); set(b, s0, sa); set(d, sd, sm); const straight = crew.to(s0, sa); let down; crew.each = (s) => { fresh(b); if (a.limp > 0) down ??= s; }; let up;
  crew.cast[b.id] = (m, s) => (down || s < 1.75 ? { yaw: straight } : crew.go(straight, { sprint: true, jump: did('up', crew.gap(m, a) < 4.2 && (up ??= s) !== undefined) || did('dive', up !== undefined && s > up + 0.13) }));
  crew.cast[a.id] = (m, s) => ({ yaw: crew.to(m, me), emote: did('da', s > 1) ? 8 : 0 }); crew.cast[0] = (m, s) => ({ yaw: crew.to(q(9, 0), fire) + sway(s), pitch: ${p}, emote: did('lb', down && s > down + 0.35) ? 5 : 0 }); crew.cast[d.id] = (m, s) => ({ yaw: crew.to(m, a), emote: did('dd', s > 1.2) ? 8 : 0 });`);
tackle('p21a', 0.5, 1, 0.3, 3.2, 1.2, 0.05); tackle('p21b', 0.5, -1, 0.3, 3.0, 1.6, 0.05, 1.9); tackle('p21c', 2.4, -1, 0.3, 3.0, 1.9, 0.05, 1.3);

// P4: the propeller sits fast in the sand; two pull, it comes out, they run with it.
const prop = (name, skip, view) => add(name, { sec: 3.0, pre: 1.0 }, `
  crew.only(me, a); const l = crew.lane(20, { room: 1.6, lush: true, skip: ${skip} }), p0 = l.at(0), i = crew.lay('propeller', p0.x, p0.z, 0.05, 3.4); set(me, l.at(-0.9, 0.75), p0); set(a, l.at(0.5, -1.15), p0);
  let free; crew.each = (s) => { fresh(me, a); if (i.stuck <= 0) free ??= s; };
  crew.cast[0] = (m, s) => (!free || s < free + 0.25 ? { yaw: crew.to(m, i) + ${view}, pitch: 0.14, use: true } : m.carry < 0 && s < free + 0.6 ? { yaw: crew.to(m, i) + ${view}, pitch: 0.14, tapUse: did('t' + Math.round(s * 10), true) } : crew.go(l.way, { sprint: true, yaw: l.way + ${view} * 0.7 + sway(s), pitch: 0.12 }));
  crew.cast[a.id] = (m, s) => (!free || s < free + 0.5 ? { yaw: crew.to(m, i), use: i.stuck > 0.12 } : crew.go(l.way + (s < free + 1 ? -0.1 : 0.05), { sprint: true }));`);
const prop2 = (name, skip, view) => add(name, { sec: 2.6, pre: 1.0 }, `
  crew.only(me, a); const l = crew.lane(20, { room: 1.6, lush: true, skip: ${skip} }), p0 = l.at(0), i = crew.lay('propeller', p0.x, p0.z, 0.05, 3.4), i0 = l.at(-0.95, 0.35); set(me, i0, p0); set(a, l.at(0.75, -1.0), p0);
  let free; crew.each = (s) => { fresh(me, a); if (i.stuck <= 0) free ??= s; }; const see = (s) => l.way + ${view} + sway(s);
  crew.cast[0] = (m, s) => (!free || s < free + 0.2 ? { yaw: see(s), pitch: 0.14, use: true } : m.carry < 0 && s < free + 0.6 ? { yaw: see(s), pitch: 0.14, tapUse: did('t' + Math.round(s * 10), true) } : crew.go(l.way, { sprint: true, yaw: see(s), pitch: 0.12 }));
  crew.cast[a.id] = (m, s) => (!free || s < free + 0.45 ? { yaw: crew.to(m, i), use: i.stuck > 0.12 } : crew.go(l.way + (s < free + 1 ? -0.1 : 0.05), { sprint: true }));`);
prop2('p4c', 0, 0.3); prop2('p4d', 1, -0.2); prop2('p4e', 2, 0.25);
prop('p4a', 0, 0.55); prop('p4b', 1, -0.5);

// P8: he comes running, a coconut in the face, over he goes, the player runs past.
const coco = (name, skip, { far = 11, thr = 5.6, view = 0.16, lush = true, stay = false } = {}) => add(name, { sec: 2.8, pre: 0.5 }, `
  crew.only(me, k); const l = crew.lane(24, { back: 2, room: 1.9, lush: ${lush}, skip: ${skip} }); set(me, l.at(0, 0.3), l.way); set(k, l.at(${far}, 0), l.way + PI);
  { const i = w.items.find((o) => o.kind === 'coconut' && !o.fake); if (i.holder === -1) sim.physics.takeItem(i.id); i.holder = -3; me.food = 1; }
  { const f = sim.throwFood.bind(sim); sim.throwFood = (p, v) => { const old = [p.yaw, p.aim]; p.yaw = p.aim = crew.to(p, k); f(p, v); [p.yaw, p.aim] = old; }; }
  let hit; crew.each = (s) => { fresh(me, k); if (k.stun > 0 || k.limp > 0) hit ??= s; };
  crew.cast[k.id] = (m, s) => (hit ? { yaw: m.aim } : crew.go(crew.to(m, me), { sprint: true }));
  crew.cast[0] = (m, s) => { const see = crew.to(m, k); return !hit || s < hit + 0.22 ? { yaw: see + ${view} + sway(s), pitch: 0.03, feed: did('throw', crew.gap(m, k) < ${thr}) } : ${stay} ? { yaw: see + ${view} + sway(s), pitch: 0.06, jump: did('hop', s > hit + 0.4) } : crew.go(l.way + (crew.gap(m, k) < 5 && s < hit + 0.75 ? 0.32 : 0), { sprint: true, yaw: l.way + sway(s), pitch: 0.1 }); };`);
coco('p8a', 0); coco('p8b', 1, { far: 9.5, thr: 4.4, lush: false }); coco('p8d', 1, { far: 14.5, thr: 8.6, lush: false }); coco('p8e', 0, { far: 14, thr: 7.6, lush: false, view: 0.2 }); coco('p8f', 1, { far: 13, thr: 6.4, lush: false, view: 0.3, stay: true }); coco('p8g', 1, { far: 12, thr: 5.2, lush: false, view: 0.34, stay: true }); coco('p8h', 0, { far: 13, thr: 5.8, lush: false, view: 0.32, stay: true }); coco('p8c', 0, { far: 9.5, thr: 4.2, lush: false, view: 0.2 });

// P9: the Clown's hammer comes down where the player just stood.
const hammer = (name, skip, side, when, far = 3.9) => add(name, { look: 'clown', sec: 2.4, pre: 0.4 }, `
  crew.only(me, k); const l = crew.lane(12, { back: 3, room: 2.4, lush: false, skip: ${skip} }); set(me, l.at(0), l.way); set(k, l.at(7.5), l.way + PI); let hit; crew.each = (s) => { fresh(me, k); if (k.windup > 0) hit ??= s; };
  const aside = l.way + ${side} * 1.45;
  crew.cast[k.id] = (m, s) => (hit && s > hit + 0.02 && s < hit + 1.0 ? { yaw: m.aim } : crew.go(crew.to(m, me), { sprint: true, act: did('blow', crew.gap(m, me) < 2.7) }));
  crew.cast[0] = (m, s) => { const see = l.way + flip(crew.to(m, k) - l.way) * 0.7 + sway(s); if (!window.fled && crew.gap(m, k) < ${far}) window.fled = s; return !window.fled ? { yaw: see, pitch: 0.1 } : crew.go(aside, { sprint: true, yaw: see, pitch: 0.1, jump: did('up', s > window.fled + ${when}) || did('dive', s > window.fled + ${when} + 0.12) }); };`);
hammer('p9a', 0, 1, 0.12, 4.3); hammer('p9b', 1, -1, 0.05, 4.0); hammer('p9c', 0, -1, 0.2, 4.8);

// P10: aimed at the hood; straw hat walks into the line.
const musket = (name, skip, cross, near = 4.6) => add(name, { looks: [0, 1, 2, 3, 4], sec: 3.0, pre: 0.6 }, `
  crew.only(me, k, b); const l = crew.lane(22, { room: 2.1, lush: false, back: 4, skip: ${skip} }), gun = w.items.find((i) => i.kind === 'musket'); set(me, l.at(0), l.way); sim.physics.takeItem(gun.id); gun.holder = 0; gun.loaded = true; me.carry = gun.id;
  set(k, l.at(13, 0.4), l.way + PI); set(b, l.at(${near}, ${-1} * ${cross} * 4.6), l.way + ${cross} * 1.5);
  const soon = (o, way, s) => (b.x + b.vx * s - o.x) * Math.cos(way) - (b.z + b.vz * s - o.z) * Math.sin(way); let shot, down; crew.each = (s) => { if (b.limp > 0) down ??= s; };
  crew.cast[k.id] = (m, s) => crew.go(crew.to(m, me), { sprint: s > 1.8 && !down });
  crew.cast[b.id] = (m, s) => (s > 0.35 && !down ? crew.go(l.way + ${cross} * 1.5, { sprint: false, emote: 0 }) : { yaw: m.aim });
  crew.cast[0] = (m, s) => { const far = crew.gap(m, k), way = crew.to(m, k) + Math.asin(Math.min(1, 1 / Math.max(far, 1))); const act = did('bang', s > 0.7 && Math.abs(soon(m, crew.to(m, k), 0.42)) < 0.3); return { yaw: way + sway(s, 0.6), pitch: 0.12, act }; };`);
musket('p10a', 0, -1); musket('p10b', 1, -1); musket('p10c', 0, -1, 3.3); musket('p10d', 1, 1, 3.3); musket('p10h', 0, -1, 2.2); musket('p10i', 1, 1, 2.2);

// P10: he comes straight at us, the player aims, bang at the last moment, down he goes. Stand-in with today's gun: aiming is the burning fuse.
const aimed = (name, skip, { far = 15, light = 6.6, lush = false, off = 1 } = {}) => add(name, { sec: 3.4, pre: 0.5 }, `
  crew.only(me, k); const l = crew.lane(22, { room: 2.0, lush: ${lush}, back: 3, skip: ${skip} }), gun = w.items.find((i) => i.kind === 'musket'); set(me, l.at(0), l.way); sim.physics.takeItem(gun.id); gun.holder = 0; gun.loaded = true; me.carry = gun.id; set(k, l.at(${far}, 0.1), l.way + PI);
  // input.ts turns the shot to what lies under the dot; our keys skip that step, so it is done here.
  { const fire = sim.musket.fire.bind(sim.musket); sim.musket.fire = (w0, p0, i) => fire(w0, p0, { ...i, yaw: crew.to(p0, k), pitch: 0.03 }); }
  let down; crew.each = (s) => { fresh(k); if (k.limp > 0 || k.stun > 0) { if (!down) window.hitAt = crew.gap(k, me); down ??= s; } }; window.probe = () => crew.gap(k, me).toFixed(1);
  crew.cast[k.id] = (m, s) => (down ? { yaw: m.aim } : crew.go(crew.to(m, me), { sprint: true }));
  crew.cast[0] = (m, s) => { const gap = crew.gap(m, k), back = !down && s < 1.0 ? 0.35 : 0, way = crew.to(m, k); return { yaw: way + (down ? 0.12 : Math.asin(Math.min(0.6, ${off} / Math.max(gap, 1)))) + sway(s, 0.7), pitch: 0.04, act: did('bang', gap < ${light}) }; };`);
aimed('p10e', 0); aimed('p10f', 1, { light: 5.9, far: 14 }); aimed('p10g', 0, { light: 5.6, far: 14, lush: true });

// P10 with real aiming: the gun comes up while he runs at us, bang at an arm's length.
const sight = (name, skip, { far = 14, light = 3.4, up = 0.9, lush = false, off = 0.45, after = 0.1 } = {}) => add(name, { sec: 3.6, pre: 0.4 }, `
  crew.only(me, k); V.creatures?.root.scale.setScalar(0.0001); const l = crew.lane(22, { room: 2.0, lush: ${lush}, back: 3, skip: ${skip} }), gun = w.items.find((i) => i.kind === 'musket'); set(me, l.at(0), l.way); sim.physics.takeItem(gun.id); gun.holder = 0; gun.loaded = true; me.carry = gun.id; set(k, l.at(${far}, 0.1), l.way + PI);
  { const fire = sim.musket.fire.bind(sim.musket); sim.musket.fire = (w0, p0, i) => fire(w0, p0, { ...i, yaw: crew.to(p0, k), pitch: 0.03 }); }
  let down; crew.each = (s) => { fresh(k); if (k.limp > 0 || k.stun > 0) { if (!down) window.hitAt = crew.gap(k, me); down ??= s; } }; window.probe = () => crew.gap(k, me).toFixed(1) + '/' + me.grip;
  crew.cast[k.id] = (m, s) => (down ? { yaw: m.aim } : crew.go(crew.to(m, me), { sprint: true }));
  crew.cast[0] = (m, s) => { const gap = crew.gap(m, k), way = crew.to(m, k); return { yaw: way + (down ? ${after} : Math.asin(Math.min(0.35, ${off} / Math.max(gap, 1)))) + sway(s, 0.6), pitch: down ? 0.1 : 0.04, grab: s > ${up} && !(down && s > down + 0.9), act: did('bang', gap < ${light}) }; };`);
sight('p10m', 0, { light: 4.2 }); sight('p10n', 1, { light: 4.7 }); sight('p10o', 0, { lush: true, light: 4.7, off: 0.7 });

// P11: a burning keg rolls to the player's feet; too late.
const keg = (name, skip, speed = 3.4, from = 5.5, flee = 1.95, side = 0.5) => add(name, { ask: 'boom', sec: 3.4, pre: 0.4 }, `
  const l = crew.lane(20, { room: 1.8, lush: false, back: 4, skip: ${skip} }); crew.only(me, k, a); const n0 = w.kegs[0].prop;
  const lay = (prop, q, up) => { const o = w.props[prop], y = g.land(q.x, q.z) + up; Object.assign(o, { x: q.x, y, z: q.z }); const r = sim.physics.props[prop]; r.setTranslation({ x: q.x, y, z: q.z }, true); r.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true); r.setLinvel({ x: 0, y: 0, z: 0 }, true); return r; };
  set(me, l.at(0), l.way); set(a, l.at(1.6, -1.7), l.way + 0.6); set(k, l.at(13, 1), l.way + PI); const r = lay(n0, l.at(${from}, ${side}), 0.5);
  crew.each = (s) => { fresh(me, a, k); if (did('light', s > 0.05)) { sim.powder.light(0, k.id); } if (did('roll', s > 0.1)) r.setLinvel({ x: -Math.sin(l.way) * ${speed}, y: 0.6, z: -Math.cos(l.way) * ${speed} }, true); };
  const o = w.props[n0]; window.probe = () => crew.gap(o, me).toFixed(1) + '/' + (o.y - me.y).toFixed(1); crew.cast[k.id] = (m, s) => ({ yaw: crew.to(m, me) });
  crew.cast[a.id] = (m, s) => (s > 2.2 ? crew.go(crew.to(o, m), { sprint: true }) : { yaw: crew.to(m, o), pitch: 0.2 });
  crew.cast[0] = (m, s) => (s > ${flee} ? crew.go(crew.to(o, m) + 0.2, { sprint: true, yaw: l.way + sway(s), pitch: 0.16 }) : { yaw: l.way + sway(s), pitch: 0.16 });`);
keg('p11a', 0, 3.4, 3.4, 2.3); keg('p11b', 1, 3.4, 3.1, 2.38); keg('p11c', 2, 3.0, 3.0, 2.25); keg('p11d', 0, 3.4, 3.4, 2.3, 1.5); keg('p11e', 1, 3.4, 3.3, 2.35, 1.4);

// P12: the bush by the path has eyes. The Hermit steps out; the player turns on the spot.
const bush = (name, skip, side) => add(name, { look: 'hermit', sec: 3.4, pre: 0.8 }, `
  crew.only(me, k); const l = crew.lane(18, { back: 5, room: 1.3, lush: true, sprint: false, skip: ${skip} }); set(me, l.at(0), l.way); const h = l.at(8.6, ${side} * 1.6); set(k, h, crew.to(h, me)); crew.each = () => fresh(me, k); let seen;
  crew.cast[k.id] = (m, s) => { if (crew.gap(m, me) < 4.6) seen ??= s; return seen && s > seen + 0.05 ? after(m, me, 1.9, { act: did('blow', crew.gap(m, me) < 2.6) }) : { yaw: m.aim }; };
  crew.cast[0] = (m, s) => (!seen || s < seen + 0.32 ? crew.go(l.way, { mx: Math.sin(l.way) * 0.75, mz: Math.cos(l.way) * 0.75, yaw: l.way + sway(s), pitch: 0.08 }) : crew.go(l.way + PI, { sprint: true, yaw: l.way + sway(s), pitch: 0.1 }));`);
bush('p12a', 0, -1); bush('p12b', 2, 1);

// M1: quiet. The player walks along the path without his lamp, the bush beside it has eyes. Then the bush stands up.
const quiet = (name, skip, side, { stand = 0.9, more = 7.2 } = {}) => add(name, { look: 'hermit', sec: 4.2, pre: 1.4 }, `
  crew.only(me, k); me.lantern = false; const l = crew.lane(18, { back: 5, room: 1.0, lush: true, sprint: false, skip: ${skip} }); set(me, l.at(0), l.way); const h = l.at(${more}, ${side}); set(k, h, crew.to(h, me)); crew.each = () => { fresh(me, k); me.lantern = false; }; let seen, up;
  crew.cast[k.id] = (m, s) => { if (crew.gap(m, me) < 2.9) seen ??= s; return seen !== undefined && s > seen + ${stand} ? after(m, me, 1.9, { act: did('blow', crew.gap(m, me) < 2.7) }) : { yaw: m.aim }; };
  crew.cast[0] = (m, s) => { const v = seen !== undefined && s > seen + 0.1 ? 0 : 0.5, see = l.way + flip(crew.to(m, k) - l.way) * 0.45 + sway(s); return seen === undefined || s < seen + ${stand} + 0.3 ? { yaw: see, pitch: 0.08, mx: Math.sin(l.way) * v, mz: Math.cos(l.way) * v } : crew.go(l.way + PI, { sprint: true, yaw: see, pitch: 0.1 }); };`);
for (const [i, n] of ['m1a', 'm1b', 'm1c', 'm1d', 'm1e', 'm1f', 'm1g', 'm1h'].entries()) quiet(n, i >> 1, i % 2 ? 1.5 : -1.5);

// The same without the game's yellow rim: no hiding place near him, and he stands at the edge of the path, his face free.
const calm = (name, n, side, by = 0.3) => add(name, { look: 'hermit', sec: 3.6, pre: 1.4 }, `
  crew.only(me, k); me.lantern = false; const PL = { bush: [1.5, 1], jungle: [1.9, 1], reeds: [1.6, 0.7], fern: [1.4, 0.5], tree: [1.4, 0.5], palm: [1.1, 0.4] }, all = g.decor.filter((d) => PL[d.kind]);
  const green = (h) => all.reduce((v, d) => v + (crew.gap(d, h) < PL[d.kind][0] + 0.4 * d.scale - 0.1 ? PL[d.kind][1] : 0), 0), free = (h, o) => all.every((d) => { if (d.kind === 'fern' || d.kind === 'palm') return crew.gap(d, h) > 0.5; for (let i = 0; i <= 8; i++) if (crew.gap(d, { x: h.x + (o.x - h.x) * i / 8, z: h.z + (o.z - h.z) * i / 8 }) < 1.25) return false; return true; });
  const found = []; for (let i = 0; i < 30 && found.length <= ${n}; i++) { let l; try { l = crew.lane(18, { back: 5, room: 0.8, lush: true, sprint: false, skip: i }); } catch { break; } let best; for (let o = 6.4; o < 9.6; o += 0.4) for (let c = -2.2; c <= 2.21; c += 0.2) { const h = l.at(o, c), from = l.at(o - 7.2 + 4); if (Math.sign(c) === Math.sign(${side}) && Math.abs(c) > 0.7 && green(h) >= 1 && free(h, from) && !g.hides.some((q) => crew.gap(q, h) < 3.6) && (!best || Math.abs(c) < Math.abs(best.c))) best = { l, h, c, o }; }
    if (best && found.every((f) => crew.gap(f.h, best.h) > 5)) found.push(best); }
  if (!found[${n}]) throw new Error('no place, found ' + found.length); const { l, h, o, c } = found[${n}]; window.probe = () => k.guise; set(me, l.at(o - 7.2), l.way); set(k, h, crew.to(h, me)); crew.each = () => { fresh(me, k); me.lantern = false; }; let seen;
  crew.cast[k.id] = (m, s) => { if (crew.gap(m, me) < 3.0) seen ??= s; return seen !== undefined && s > seen + 1.35 ? after(m, me, 1.9, { act: did('blow', crew.gap(m, me) < 2.7) }) : { yaw: m.aim }; };
  crew.cast[0] = (m, s) => { const v = seen !== undefined && s > seen + 0.1 ? 0 : 0.5, see = crew.to(m, k) + ${by} * Math.min(1.3, 4 / Math.max(2.5, crew.gap(m, k))) + sway(s); return { yaw: see, pitch: 0.08, mx: Math.sin(l.way) * v, mz: Math.cos(l.way) * v }; }; return [found.length, +c.toFixed(1), +o.toFixed(1)];`);
for (const [i, n] of ['m3a', 'm3b', 'm3c', 'm3d', 'm3e', 'm3f'].entries()) calm(n, i >> 1, i % 2 ? -1 : 1); calm('m4a', 0, 1, 0.3); calm('m4c', 2 >> 1, 1, 0.3); calm('m4d', 1, 1, 0.42);

// P13: in the barrel. The killer walks past, stops, looks at it, goes on.
const barrel = (name, kinds, look, view = 'PI + 0.3', stop = 2.3) => add(name, { look, sec: 5.4, pre: 0.2 }, `
  const spot = (h) => (s, side = 0) => ({ x: h.x + Math.sin(h.turn) * s + Math.cos(h.turn) * side, z: h.z + Math.cos(h.turn) * s - Math.sin(h.turn) * side }), dry = (q) => g.land(q.x, q.z) > 0.4;
  const fits = (h) => { const q = spot(h); return [q(2), q(6), q(2.2, 7), q(2.2, -7)].every(dry) && crew.runs(me, q(7), q(2)) && crew.runs(k, q(2.3, 7), q(2.3, -7)); }, list = ${JSON.stringify(kinds)}.flatMap((x) => g.hides.filter((o) => o.kind === x)), h = list.find(fits) ?? list[0], q = spot(h), c = q(2.3, -9);
  crew.only(me, k); set(me, q(4.6, 0.3), h); set(k, q(2.3, ${stop} * 2.8 - 0.3), c); crew.each = () => fresh(me, k);
  crew.cast[0] = (m, s) => (m.hiding >= 0 ? { yaw: h.turn + ${view} + Math.sin(s * 0.7) * 0.12, pitch: 0.16 } : crew.gap(m, h) > 1.5 ? crew.go(crew.to(m, h), { sprint: true }) : { yaw: crew.to(m, h), tapUse: did('in', true) });
  crew.cast[k.id] = (m, s) => (s < 0.5 ? { yaw: m.aim } : s > ${stop} && s < ${stop} + 0.8 ? { yaw: crew.to(m, h) } : crew.go(crew.to(m, c)));
  return h.kind;`);
barrel('p13a', ['barrel', 'bush', 'tent'], 'fisherman'); barrel('p13c', ['barrel'], 'fisherman', '0.35', 1.7); barrel('p13d', ['barrel'], 'clown', '-0.35', 1.7);

// P14: he picks a friend up at the edge of the pier and throws him into the sea.
const toss = (name, out, side) => add(name, { looks: [1, 2, 0, 3, 4], sec: 3.2, pre: 0.6 }, `
  crew.only(me, a, b); V.creatures?.root.scale.setScalar(0.0001); on(a, ${out}, ${side} * 1.0, yaw + ${side} * 1.57); on(me, ${out} - 1.6, ${side} * -0.2, yaw + ${side} * 0.9); on(b, ${out} + 2.6, 0.2, yaw + PI);
  const way = yaw + ${side} * 1.57; crew.cast[a.id] = (m, s) => ({ yaw: way, emote: did('w', s > 0.1) ? 1 : 0 }); crew.cast[b.id] = (m, s) => ({ yaw: crew.to(m, a), emote: did('l', s > 2.4) ? 8 : 0 });
  crew.cast[0] = (m, s) => { const near = crew.gap(m, a); return { yaw: s < 1.1 ? crew.to(m, a) : way + ${side} * -0.6 + sway(s), pitch: s < 1.7 ? 0.1 : -0.1, ...(near > 1.15 && s < 1 ? { mx: Math.sin(crew.to(m, a)) * 0.7, mz: Math.cos(crew.to(m, a)) * 0.7 } : {}), grab: s > 0.9 && s < 1.9 }; };`);
toss('p14a', 12, 1); toss('p14b', 9, -1);

// P17: the seller's own eyes. After the deal the hands are green.
const hands = (name, v0, emo) => add(name, { role: 'traitor', first: true, looks: [3, 1, 2, 0, 4], sec: 2.6, pre: 1.0 }, `
  crew.only(me, a, b); const q = round(${v0}), C = q(0); set(me, q(6.4, 0.2), C); set(a, q(2.7, 1.5), me); set(b, q(2.9, -1.3), me); me.role = 'traitor'; me.lantern = false; sim.weight.deeds.set(me.id, ['tell']); crew.each = () => { sim.weight.glow[me.id] = 2; };
  crew.cast[0] = (m, s) => { const way = crew.to(m, C), v = s < 1.9 ? 0.4 : 0; return { yaw: way + 0.05 * Math.sin(s * 1.6), pitch: 0.1, mx: Math.sin(way) * v, mz: Math.cos(way) * v, emote: did('t', s > 2.05) ? ${emo} : 0 }; };
  crew.cast[a.id] = (m, s) => ({ yaw: crew.to(m, me), emote: did('w', s > 1.3) ? 1 : 0 }); crew.cast[b.id] = (m, s) => ({ yaw: crew.to(m, me), emote: did('d', s > 0.6) ? 8 : 0 });`);
hands('p17a', 0.5, 1); hands('p17b', 2.4, 5);

// P17 again: what the others see. The player comes up behind the medic, he turns round, and his eyes and hands are green. He waves.
const caught = (name, skip, sg, turn = 1.35) => add(name, { sec: 2.8, pre: 0.6 }, `
  crew.only(me, d); const l = crew.lane(16, { back: 3, room: 1.7, lush: true, sprint: false, skip: ${skip} }); set(me, l.at(0), l.way); set(d, l.at(4.6, ${sg} * -0.7), l.way); d.role = 'traitor'; d.lantern = false; sim.weight.deeds.set(d.id, ['tell']); crew.each = () => { fresh(me, d); sim.weight.glow[d.id] = 3; };
  crew.cast[d.id] = (m, s) => (s < ${turn} - 0.25 ? crew.go(l.way, { mx: Math.sin(l.way) * 0.35, mz: Math.cos(l.way) * 0.35 }) : { yaw: l.way + look(s, ${turn}, 0.3, ${sg} * 2.95), emote: did('w', s > ${turn} + 0.42) ? 1 : 0 });
  crew.cast[0] = (m, s) => { const v = s < ${turn} + 0.1 ? 0.5 : s > ${turn} + 0.55 && s < ${turn} + 0.95 ? -0.45 : 0; return { yaw: l.way + sway(s), pitch: 0.06, mx: Math.sin(l.way) * v, mz: Math.cos(l.way) * v }; };`);
// Closer, with his lantern on, and the player stops dead instead of walking back.
const caught2 = (name, skip, sg, emo = 1, turn = 1.2) => add(name, { sec: 2.6, pre: 0.6 }, `
  crew.only(me, d); const l = crew.lane(16, { back: 3, room: 1.7, lush: false, sprint: false, skip: ${skip} }); set(me, l.at(0), l.way); set(d, l.at(3.1, -0.75), l.way); d.role = 'traitor'; sim.weight.deeds.set(d.id, ['tell']); crew.each = () => { fresh(me, d); sim.weight.glow[d.id] = 3; };
  crew.cast[d.id] = (m, s) => (s < ${turn} - 0.15 ? crew.go(l.way, { mx: Math.sin(l.way) * 0.35, mz: Math.cos(l.way) * 0.35 }) : { yaw: l.way + look(s, ${turn} - 0.1, 0.3, ${sg} * 2.95), emote: did('w', s > ${turn} + 0.35) ? ${emo} : 0 });
  crew.cast[0] = (m, s) => { const v = s < ${turn} + 0.05 ? 0.42 : 0; return { yaw: l.way - 0.12 + sway(s), pitch: 0.04, mx: Math.sin(l.way) * v, mz: Math.cos(l.way) * v }; };`);
caught2('p17e', 0, 1); caught2('p17f', 1, -1, 4);
caught('p17c', 0, 1); caught('p17d', 1, -1);

// PK: you are the killer. His own eyes: two run away from the hook, one looks back, the blow hits him.
const prey = (name, look, skip, { gap = 2.1, blow = 1.35, side = 0.55, v = 0.93, first = true } = {}) => add(name, { role: 'killer', look, first, sec: 2.6, pre: 0.7 }, `
  const [p1, p2] = w.players.filter((p) => p !== me); crew.only(me, p1, p2); const l = crew.lane(24, { back: 2, room: 1.9, lush: true, skip: ${skip} }); set(me, l.at(0), l.way); set(p1, l.at(${gap} + 0.9, ${side}), l.way); set(p2, l.at(${gap} + 3.4, -1.7 * (${side})), l.way); crew.each = () => fresh(me, p1, p2);
  const run = (off) => (m, s) => { const way = l.way + 0.1 * Math.sin(s * 3 + off); return crew.go(way, { sprint: true, mx: Math.sin(way) * ${v}, mz: Math.cos(way) * ${v} }); }; let down; crew.cast[p1.id] = (m, s) => (m.limp > 0 || m.hp < 3 && !m.limp && down ? ((down ??= s), { yaw: m.aim }) : run(0)(m, s)); crew.cast[p2.id] = run(2);
  crew.cast[0] = (m, s) => crew.go(l.way, { sprint: true, yaw: l.way + flip(crew.to(m, p1) - l.way) * 0.75 + sway(s), pitch: 0.12, act: did('blow', s > ${blow}) });`);
prey('pk5', 'clown', 3, { side: -0.55 }); prey('pk6', 'clown', 5, { side: 0.55 }); prey('pk1', 'fisherman', 0); prey('pk2', 'clown', 1, { side: -0.55 }); prey('pk3', 'fisherman', 1, { first: false }); prey('pk4', 'hermit', 0, { side: -0.5 });

// P5: "One boat." The last steps down the pier with a part, into the boat with it; the friend at the engine cheers.
const fit = (name, sg, view, more = 0) => add(name, { sec: 2.8, pre: 0.5 }, `
  crew.only(me, a, b); V.creatures?.root.scale.setScalar(0.0001); w.engine = 0; w.sailing = 0; sim.parts.forEach((i) => { i.holder = -2; }); const it = sim.parts.find((i) => i.kind === 'battery'); sim.physics.takeItem(it.id); it.holder = 0; me.carry = it.id;
  if (Math.abs(${view}) > 0.5) w.props.forEach((o, i) => { const out = (o.x - boat.x) * u.x + (o.z - boat.z) * u.z + 20; if (out > 5 && out < 24 && Math.hypot(o.x - at(out).x, o.z - at(out).z) < 3 && i !== it.prop) sim.physics.props[i]?.setTranslation?.({ x: at(-20, 9).x, y: g.land(at(-20, 9).x, at(-20, 9).z) + 0.6, z: at(-20, 9).z }, true); });
  on(me, 9.2, 0.6); on(a, 17.2, 1.9, yaw + PI); on(b, 11.6, -0.4); let done; crew.each = (s) => { fresh(me, a, b); if (me.carry < 0) done ??= s; };
  const goal = at(17.0, 1.1); crew.cast[0] = (m, s) => { const gap = crew.gap(m, goal), see = yaw + ${view} + sway(s); return done !== undefined ? { yaw: see, pitch: 0.12, emote: did('j', s > done + 0.45) ? 5 : 0 } : gap > 0.5 ? crew.go(crew.to(m, goal), { sprint: true, yaw: see, pitch: 0.12, tapUse: crew.gap(m, boat) < 4.4 && did('t' + Math.round(s * 15), true) }) : { yaw: see, tapUse: did('t' + Math.round(s * 15), true) }; };
  crew.cast[a.id] = (m, s) => ({ yaw: crew.to(m, me), emote: done !== undefined ? (did('a', s > done + 0.1) ? 8 : 0) : did('c', s > 0.3) ? 3 : 0 }); crew.cast[b.id] = (m, s) => { const q = at(16.2, -0.6); return crew.gap(m, q) > 0.5 ? crew.go(crew.to(m, q), { sprint: true }) : { yaw: crew.to(m, boat), emote: did('b', done !== undefined && s > done + 0.3) ? 1 : 0 }; };`);
fit('p5a', 1, 0.35); fit('p5b', 1, -0.25); fit('p5c', 1, -0.7); fit('p5d', 1, -1.0); fit('p5e', 1, 0.6); fit('p5f', 1, 0.95);
// Battery AND boat. The look from above, the friends wait in the boat, nothing in the way.
const load = (name, view, down, from = 9.6) => add(name, { sec: 2.8, pre: 0.5 }, `
  crew.only(me, a, b); V.creatures?.root.scale.setScalar(0.0001); w.engine = 0; w.sailing = 0; sim.parts.forEach((i) => { i.holder = -2; }); const it = sim.parts.find((i) => i.kind === 'battery'); sim.physics.takeItem(it.id); it.holder = 0; me.carry = it.id;
  w.props.forEach((o, i) => { const out = (o.x - boat.x) * u.x + (o.z - boat.z) * u.z + 20; if (out > 5 && out < 24 && Math.hypot(o.x - at(out).x, o.z - at(out).z) < 3 && i !== it.prop) sim.physics.props[i]?.setTranslation?.({ x: at(-20, 9).x, y: g.land(at(-20, 9).x, at(-20, 9).z) + 0.6, z: at(-20, 9).z }, true); });
  on(me, ${from}, 0.5); on(a, 20.6, 3.7, yaw + PI, 0.7); on(b, 18.9, 3.6, yaw + PI, 0.7); let done; crew.each = (s) => { fresh(me, a, b); if (me.carry < 0) done ??= s; };
  const goal = at(17.0, 1.1); crew.cast[0] = (m, s) => { const gap = crew.gap(m, goal), see = yaw + ${view} + sway(s), pitch = ${down}; return done !== undefined ? { yaw: see, pitch, emote: did('j', s > done + 0.45) ? 5 : 0 } : gap > 0.5 ? crew.go(crew.to(m, goal), { sprint: true, yaw: see, pitch, tapUse: crew.gap(m, boat) < 4.4 && did('t' + Math.round(s * 15), true) }) : { yaw: see, pitch, tapUse: did('t' + Math.round(s * 15), true) }; };
  crew.cast[a.id] = (m, s) => ({ yaw: crew.to(m, me), emote: done !== undefined ? (did('a', s > done + 0.1) ? 8 : 0) : did('c', s > 0.3) ? 3 : 0 }); crew.cast[b.id] = (m, s) => ({ yaw: crew.to(m, me), emote: done !== undefined ? (did('b', s > done + 0.25) ? 5 : 0) : did('d', s > 0.7) ? 1 : 0 });`);
load('p5g', 0.4, 0.42); load('p5h', 0.1, 0.45); load('p5i', 0.75, 0.38); load('p5j', 1.15, 0.36, 12); load('p5k', 1.45, 0.4, 12.4);

// P6: the riddle. The last of the three drums, the gate goes up, there lies the part.
const drums = (name, k, view, look = 'fisherman') => add(name, { map: 7 + 2 ** 32, look, sec: 2.8, pre: 0.6 }, `
  const l = g.locks[0], v = w.vaults[0], f = (o, x, z) => ({ x: o.x + Math.cos(o.turn) * x + Math.sin(o.turn) * z, z: o.z - Math.sin(o.turn) * x + Math.cos(o.turn) * z }), D = [0.42, 0.95, 1.48], q = (x, z) => f(l.works, x, z);
  crew.only(me, a); v.drums = [...v.answer]; v.drums[${k}] = (v.answer[${k}] + 5) % 6; set(me, q(D[${k}] - 0.25, 0.25), q(D[${k}], -0.98)); set(a, f(l.cage, 3.3, 0.7), f(l.cage, 3.1, -0.9)); let up; crew.each = (s) => { if (v.open) up ??= s; };
  crew.cast[0] = (m, s) => ({ yaw: crew.to(m, q(D[${k}], -0.98)) + ${view} * (up !== undefined ? Math.min(1, Math.max(0, (s - up - 0.2) / 0.35)) : 0) + sway(s, 0.5), pitch: 0.04, tapUse: did('t', s > 1.0) });
  crew.cast[a.id] = (m, s) => (up === undefined ? { yaw: crew.to(m, f(l.cage, 3.1, -2.4)) } : s < up + 0.7 ? { yaw: crew.to(m, me), emote: did('y', s > up + 0.1) ? 8 : 0 } : { yaw: crew.to(m, f(l.cage, 3.1, -2.4)) }); return [l.house, l.kind];`);
drums('p6a', 2, -0.55); drums('p6b', 2, 0.55);

// P18: into the snare at full speed; the Hermit comes.
const snare = (name, skip, view, down = 0.1) => add(name, { look: 'hermit', sec: 3.2, pre: 0.4 }, `
  crew.only(me, k); const l = crew.lane(20, { back: 6, room: 1.6, skip: ${skip} }); set(me, l.at(0), l.way); set(k, l.at(-5.5, 0.4), l.way); const p0 = l.at(7.5); crew.lay('snare', p0.x, p0.z); let caught; crew.each = (s) => { fresh(me, k); if (me.snared > 0) caught ??= s; };
  crew.cast[0] = (m, s) => (caught ? { yaw: l.way + look(s, caught + 0.35, 0.35, ${view}) + sway(s), pitch: 0.08 } : crew.go(l.way, { sprint: true, yaw: l.way + sway(s), pitch: ${down} }));
  crew.cast[k.id] = (m, s) => after(m, me, 1.8, { act: did('blow', caught && crew.gap(m, me) < 2.5) });`);
snare('p18a', 0, 2.7); snare('p18b', 1, -2.5); snare('p18c', 0, 2.7, 0.34);

// P19: the boat leaves without him.
const late = (name, sail, from, hop) => add(name, { sec: 4.2, pre: 0.3 }, `
  crew.only(me, a, b, k); parts(${sail}); on(me, ${from}, 0.1); on(k, ${from} - 4, 0.6); on(a, 20.4, 3.9, yaw + PI, 0.7); on(b, 18.4, 3.5, yaw + PI, 0.7); crew.each = () => fresh(me, k);
  const o = () => (me.x - boat.x) * u.x + (me.z - boat.z) * u.z + 20;
  crew.cast[0] = (m, s) => crew.go(yaw + (o() > 14 ? 0.18 : 0), { sprint: true, yaw: yaw + sway(s), pitch: 0.08, jump: did('up', o() > ${hop}) || did('dive', o() > ${hop} + 0.9) }); crew.cast[k.id] = (m) => after(m, me, 3);
  crew.cast[a.id] = (m, s) => ({ yaw: crew.to(m, me), emote: did('a', s > 0.5) ? 3 : 0 }); crew.cast[b.id] = (m, s) => ({ yaw: crew.to(m, me), emote: did('b', s > 0.8) ? 1 : 0 });`);
late('p19a', 1.4, 1, 18.5); late('p19b', 2.6, 0, 18.5);
// The seller sits in the boat, the friend stands alone on the pier with the hood behind him; the colours of the other shots.
const left = (name, k0, sail = 0.5, sold = false) => add(name, { sec: 5.4, pre: 0.2 }, `
  crew.only(me, a, b, d, k); V.creatures?.root.scale.setScalar(0.0001); parts(${sail}); on(me, 11, -0.3); on(k, ${k0}, 0.2); on(a, 20.4, 3.9, yaw + PI, 0.7); on(b, 18.4, 3.5, yaw + PI, 0.7); on(d, 19.4, 3.7, yaw + PI, 0.7); crew.each = () => { fresh(me, k); V.loss = 0; if (${sold}) { sim.weight.glow[d.id] = 3; d.mark = 3; } };
  window.probe = () => w.phase + ' ' + V.finale.on + ' ' + [me, a, b, d, k].map((p) => p.status).join(',');
  crew.cast[0] = (m, s) => ({ yaw: crew.to(m, boat) + sway(s), pitch: 0.1 }); crew.cast[k.id] = (m, s) => (crew.gap(m, me) > 1.6 ? after(m, me, 1.5) : { yaw: crew.to(m, me) });`);
left('p19c', 9.4); left('p19d', 7.5, 0.2); left('p19e', 9.4, 0.5, true);

// P20: alone on the pier with him. He dances. So does the killer.
const alone = (name, out, far, emo, look = 'fisherman') => add(name, { look, sec: 3.0, pre: 0.6 }, `
  crew.only(me, k); V.creatures?.root.scale.setScalar(0.0001); on(me, ${out}, 0.3, yaw + PI); on(k, ${out} - ${far} - 1.5, -0.1, yaw); let stop;
  crew.cast[0] = (m, s) => ({ yaw: yaw + PI + 0.12 + sway(s), pitch: 0.06, emote: did('d', s > 0.7) ? 8 : 0 });
  crew.cast[k.id] = (m, s) => (crew.gap(m, me) > ${far} && !stop ? crew.go(yaw, { mx: u.x * 0.55, mz: u.z * 0.55 }) : ((stop ??= s), { yaw, emote: did('k', s > stop + 0.55) ? ${emo} : 0 }));`);
alone('p20a', 17, 3.2, 8); alone('p20b', 17, 3.0, 8, 'clown');
// A clearer mockery. He lays a hand on his heart and bows deeply; the one left behind shivers (c) or dances (d).
const bowed = (name, out, far, mine) => add(name, { look: 'fisherman', sec: 3.4, pre: 0.6 }, `
  crew.only(me, k); V.creatures?.root.scale.setScalar(0.0001); on(me, ${out}, 0.45, yaw + PI); on(k, ${out} - ${far} - 0.5, -0.25, yaw); let stop;
  crew.cast[0] = (m, s) => ({ yaw: yaw + PI + 0.12 + sway(s), pitch: 0.06, emote: did('d', s > 0.4) ? ${mine} : 0 });
  crew.cast[k.id] = (m, s) => (crew.gap(m, me) > ${far} && !stop ? crew.go(yaw, { mx: u.x * 0.55, mz: u.z * 0.55 }) : ((stop ??= s), { yaw, emote: did('k', s > stop + 0.2) ? 9 : 0 }));`);
bowed('p20c', 17, 2.9, 6); bowed('p20d', 17, 2.9, 8);

// P22: downhill side by side; one goes down.
const hill = (name, skip, fall) => add(name, { sec: 2.6, pre: 1.1 }, `
  const best = []; for (let i = 0; i < 4000; i++) { const r = Math.sqrt((i * 0.618034) % 1) * 85, v = i * 2.39996, way = (i * 1.7) % 6.2832, x = Math.sin(v) * r, z = Math.cos(v) * r, q = (s, e = 0) => ({ x: x + Math.sin(way) * s + Math.cos(way) * e, z: z + Math.cos(way) * s - Math.sin(way) * e }); const hs = Array.from({ length: 17 }, (_, s) => { const p = q(s); return g.land(p.x, p.z); }); const steps = hs.slice(1).map((h, j) => hs[j] - h); if (Math.min(...hs) < 0.5 || Math.min(...steps) < 0 || Math.max(...steps) > 0.62) continue; const A = q(0), B = q(17); if (!crew.clear(A.x, A.z, B.x, B.z, 1.7)) continue; best.push({ q, way, drop: hs[0] - hs[16] }); }
  if (!best.length) throw new Error('no hill'); best.sort((x, y) => y.drop - x.drop); const h = best[Math.min(${skip} * 6, best.length - 1)]; crew.only(me, a); set(me, h.q(0, 0.7), h.way); set(a, h.q(1.6, -0.75), h.way); crew.each = () => fresh(me, a);
  crew.cast[0] = (m, s) => crew.go(h.way + Math.sin(s * 3) * 0.05, { sprint: true, yaw: h.way - 0.12 + sway(s), pitch: 0.16, jump: did('j', s > 1.5) }); crew.cast[a.id] = (m, s) => crew.go(h.way, { sprint: true, jump: did('u', s > ${fall}) || did('v', s > ${fall} + 0.13) }); return Math.round(h.drop * 10) / 10;`);
hill('p22a', 0, 1.9); hill('p22b', 1, 2.1);

// P23: a run and a leap into the water.
const leap = (name, side, two) => add(name, { sec: 2.8, pre: 0.4 }, `
  crew.only(me, a); const way = yaw + ${side} * 0.5; V.creatures?.root.scale.setScalar(0.0001); on(me, 5.6, ${side} * -0.5); on(a, 7.6, ${side} * -0.1); crew.each = () => fresh(me, a); const o = (p) => (p.x - boat.x) * u.x + (p.z - boat.z) * u.z + 20, e = (p) => ((p.x - boat.x) * n.x + (p.z - boat.z) * n.z + 3.6) * ${side}; const run = (tag) => (m, s) => crew.go(o(m) > 9.2 ? way + ${side} * 0.35 : yaw, { sprint: true, yaw: yaw + ${side} * 0.35 + sway(s), pitch: 0.1, jump: did('u' + tag, e(m) > 0.75) || did('v' + tag, e(m) > 0.75 && s > (window['h' + tag] ??= s) + 0.13) });
  crew.cast[0] = run('m'); crew.cast[a.id] = run('a');`);
leap('p23a', -1); leap('p23b', 1);

// P24: the last picture. The player and the strong man dance, the others cheer in their own way, the hood dances too.
const all = (name, v0, own) => add(name, { sec: 3.2, pre: 1.8 }, `
  crew.only(me, a, b, d, k); const q = round(${v0}), C = q(0), cam = q(5, 0); set(me, q(3.0, -1.5), cam); set(a, q(1.0, 2.3), cam); set(b, q(2.5, 0.9), cam); set(d, q(0.6, -2.7), cam); set(k, q(-1.6, 1.0), cam);
  crew.cast[0] = (m, s) => ({ yaw: crew.to(m, C) + 0.2 + sway(s), pitch: 0.08, emote: did('0', s > 0.1) ? 8 : 0 }); [a, b, d, k].forEach((p, i) => { crew.cast[p.id] = (m, s) => ({ yaw: crew.to(m, cam), emote: did('e' + i, s > [0.35, 1.7, 1.95, 0.9][i]) ? [8, 1, 5, ${own}][i] : 0 }); });`);
// The hood dances beside the fire, lit, the same dance as the player; the seller is not there any more.
const all2 = (name, v0, sg, pre = 1.8, sec = 3.6) => add(name, { sec, pre }, `
  crew.only(me, a, b, k); const q = round(${v0}), C = q(0), cam = q(6, 0); set(me, q(3.1, ${sg} * -1.5), cam); set(k, q(1.5, ${sg} * 2.1), cam); set(a, q(0.3, ${sg} * -2.7), cam); set(b, q(-1.9, ${sg} * 0.9), cam);
  crew.cast[0] = (m, s) => ({ yaw: crew.to(m, q(0, ${sg} * 0.5)) + sway(s), pitch: 0.08, emote: did('0', s > 0.1) ? 8 : 0 }); [a, b, k].forEach((p, i) => { crew.cast[p.id] = (m, s) => ({ yaw: crew.to(m, cam), emote: did('e' + i, s > [0.6, 0.35, 0.1][i]) ? 8 : 0 }); });`);
all2('p24c', 0.5, 1); all2('p24d', 2.4, -1); all2('p24e', 0.5, 1, 4.1, 4.2); all2('p24f', 2.4, -1, 4.0);
// The last shot does not turn round in one dance: the hood bows first and then joins in, the strong man puts his thumb up first.
const all3 = (name, bow, join, mine = '') => add(name, { sec: 4.9, pre: 4.1 }, `
  crew.only(me, a, b, k); const q = round(0.5), C = q(0), cam = q(6, 0); set(me, q(3.1, -1.5), cam); set(k, q(1.5, 2.1), cam); set(a, q(0.3, -2.7), cam); set(b, q(-1.9, 0.9), cam);
  crew.cast[0] = (m, s) => ({ yaw: crew.to(m, q(0, 0.5)) + sway(s), pitch: 0.08, emote: ${mine || `did('0', s > 0.1) ? 8 : 0`} });
  crew.cast[a.id] = (m, s) => ({ yaw: crew.to(m, cam), emote: did('a', s > 4.3) ? 5 : did('a2', s > ${join - 0.1}) ? 8 : 0 }); crew.cast[b.id] = (m, s) => ({ yaw: crew.to(m, cam), emote: did('b', s > 0.4) ? 8 : 0 });
  crew.cast[k.id] = (m, s) => ({ yaw: crew.to(m, cam), emote: did('k', s > ${bow}) ? 9 : did('k2', s > ${join}) ? 8 : 0 });`);
all3('p24g', 3.7, 6.1); all3('p24h', 3.5, 5.7); all3('p24i', 3.9, 6.45, `did('0', s > 4.4) ? 3 : did('1', s > 6.45) ? 8 : 0`);
all('p24a', 0.5, 8); all('p24b', 2.4, 9);
