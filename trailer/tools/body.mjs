/**
 * Whole bodies, keyed. Plain sums, no browser: a performance is worked out once, 240 times a second, and then played back anywhere.
 * What follows late (chest, head, hands, hair, cloth) is worked out here from what leads (hips, feet, eyes).
 *
 * perform({ name: actor, ... }, { from, to }) -> { name: { hz, from, rows, n } }, play it with `playing` below.
 * actor = {
 *   f, size, arm, leg         the measures of that body (frames.json)
 *   root   (s) => ({ x, z, y, yaw })      the ground under them, and which way they are turned. y: height of that ground.
 *   feet   { L: [plant...], R: [...] }    plant = { on, off, x, z, y?, yaw?, up?, kick?, toe?, heel? } in the world (or on the deck, if the actor is).
 *            Stands from `on` to `off` and does not move. In between it flies to the next: `up` high, `kick` 0..1 heel to the seat first.
 *            on: -99 stands from the start. A foot with `free: (s) => [x, y, z, pitch]` hangs in the body's own metres.
 *   keys   [[second, { channel: value }, ease?], ...]    a smooth line through all values of one channel. Same value twice = held.
 *            ease on a key: how one gets there: 'line', 'in' (late and fast), 'out' (at once, then soft), 'hold' (jumps)
 *   also   (s, now) => ({ channel: added })              what repeats, on top, not softened
 *   soft   { chest: [quick, bounce], head, hands, hips } followers; bounce under 1 swings past the mark
 *   hands  { L: [[second, place, ease?]...], R: ... }    place = { chest: [x,y,z] } | { hips } | { head } | { at: [x,y,z] world } | { of: 'name', hand: 'R' (or foot: 'R'), off: [..] }
 *            ease 'pin' keeps it exactly there from its second on (contact).
 *   eyes   [[second, target], ...]   target = [x,y,z] | 'ahead' | { of: 'name' } | (s) => ...   eyes go at once, the head 2 pictures later, then the chest.
 *   heed   how far the head goes along (channel, 0.75), back: how far the chest does (channel, 0.25)
 *   look   [[second, face name or numbers, seconds it takes], ...]
 *   blinks [second, ...]
 * }
 * Channels: x y z hips from the root's ground (own metres); lean swing rock; bow twist side; nod turn tilt (from upright); elbowL elbowR; swell shrug.
 */
export const LOOKS = {
  calm: {}, startled: { wide: 1.07, tall: 1.15, mouth: 0.24, up: 0.17, down: 0.24, dy: 0.04 }, afraid: { wide: 1.03, tall: 1.08, lid: 0.2, slant: 0.4, mouth: 0.34, up: 0.03, down: 0.04, smile: -0.25 },
  scream: { wide: 1.08, tall: 1.2, lid: 0.12, slant: 0.42, mouth: 0.36, up: 0.27, down: 0.46, smile: -0.16 }, pain: { wide: 1.08, lid: 1, low: 1, slant: -0.45, arch: -0.1, mouth: 0.46, up: 0.07, down: 0.09, smile: -0.34 },
  tired: { lid: 0.5, low: 0.1, slant: 0.24, mouth: 0.28, up: 0.14, down: 0.2, dy: -0.04 }, heavy: { wide: 1.03, lid: 0.44, low: 0.14, slant: -0.28, mouth: 0.4, up: 0.035, down: 0.045, smile: -0.32 },
  joy: { wide: 1.06, tall: 0.84, dy: 0.06, mouth: 0.48, up: 0.035, down: 0.2, smile: 0.34 }, smile: { wide: 1.03, tall: 0.9, dy: 0.04, mouth: 0.44, up: 0.025, down: 0.035, smile: 0.32 },
  shock: { wide: 1.06, tall: 1.17, lid: 0.16, slant: 0.4, mouth: 0.22, up: 0.17, down: 0.25, dy: 0.04 }, doubt: { lid: 0.46, low: 0.26, slant: -0.12, dx: 0.3, mouth: 0.36, up: 0.03, down: 0.03, smile: -0.15 },
  sad: { lid: 0.42, slant: 0.7, dy: -0.08, mouth: 0.46, up: 0.04, down: 0.04, smile: -0.5 }, calling: { tall: 1.06, slant: 0.2, mouth: 0.36, up: 0.22, down: 0.3 }, proud: { lid: 0.3, low: 0.3, arch: -0.2, mouth: 0.5, up: 0.02, down: 0.08, smile: 0.4 },
  strain: { lid: 0.42, low: 0.3, slant: -0.3, mouth: 0.5, up: 0.06, down: 0.1, smile: -0.1 }, hope: { wide: 1.08, tall: 1.18, slant: 0.35, mouth: 0.42, up: 0.1, down: 0.26, smile: 0.18, dy: 0.04 },
};
const REST = { wide: 1, tall: 1, lid: 0, low: 0, slant: 0, arch: 0, dx: 0, dy: 0, mouth: 0, up: 0, down: 0, smile: 0 };
export const FACE = Object.keys(REST);
const { sin, cos, PI, min, max, hypot, atan2, sqrt, exp, tanh, abs } = Math;
export const clamp = (v, a = 0, b = 1) => min(b, max(a, v)), mix = (a, b, k) => a + (b - a) * k;
export const soft = (s, a = 0, b = 1) => { const u = clamp((s - a) / (b - a || 1e-9)); return u * u * u * (u * (6 * u - 15) + 10); };
export const swell = (s, a, b, c, d) => soft(s, a, b) * (1 - soft(s, c, d));
// Turns: yaw, pitch, roll, as the game does ('YXZ'). Rows of a 3x3.
const turn = (p, w, r) => { const [a, b, c, d, e, f] = [cos(p), sin(p), cos(w), sin(w), cos(r), sin(r)]; return [c * e + d * b * f, -c * f + d * b * e, a * d, a * f, a * e, -b, -d * e + c * b * f, d * f + c * b * e, a * c]; };
const mul = (A, B) => { const o = []; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) o.push(A[i * 3] * B[j] + A[i * 3 + 1] * B[3 + j] + A[i * 3 + 2] * B[6 + j]); return o; };
const ap = (M, v) => [M[0] * v[0] + M[1] * v[1] + M[2] * v[2], M[3] * v[0] + M[4] * v[1] + M[5] * v[2], M[6] * v[0] + M[7] * v[1] + M[8] * v[2]];
const un = (M, v) => [M[0] * v[0] + M[3] * v[1] + M[6] * v[2], M[1] * v[0] + M[4] * v[1] + M[7] * v[2], M[2] * v[0] + M[5] * v[1] + M[8] * v[2]];
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], sub = (a, b) => add(a, b, -1), len = (a) => hypot(...a);
const EASE = { line: (u) => u, in: (u) => u * u * u, out: (u) => 1 - (1 - u) ** 3, hold: () => 0, soft: (u) => u * u * u * (u * (6 * u - 15) + 10), pin: (u) => u * u * (3 - 2 * u) };
/** A smooth line through keys that never swings past them by itself. */
export function line(keys) {
  const t = keys.map((k) => k[0]), v = keys.map((k) => k[1]), e = keys.map((k) => k[2]), n = keys.length, m = new Array(n).fill(0);
  for (let i = 1; i < n - 1; i++) { const a = (v[i] - v[i - 1]) / (t[i] - t[i - 1]), b = (v[i + 1] - v[i]) / (t[i + 1] - t[i]); m[i] = a * b <= 0 ? 0 : (2 * a * b) / (a + b); }
  return (s) => {
    if (s <= t[0]) return v[0]; if (s >= t[n - 1]) return v[n - 1];
    let i = 0; while (s >= t[i + 1]) i++;
    const h = t[i + 1] - t[i], u = (s - t[i]) / h;
    if (e[i + 1]) return mix(v[i], v[i + 1], EASE[e[i + 1]](u));
    const u2 = u * u, u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * v[i] + (u3 - 2 * u2 + u) * h * m[i] + (-2 * u3 + 3 * u2) * v[i + 1] + (u3 - u2) * h * m[i + 1];
  };
}
const BALL = 0.115;
const NAMES = ['x', 'y', 'z', 'lean', 'swing', 'rock', 'bow', 'twist', 'side', 'nod', 'turn', 'tilt', 'elbowL', 'elbowR', 'swell', 'shrug', 'heed', 'back'];
const START = { elbowL: 0.45, elbowR: 0.45, heed: 0.75, back: 0.22 };
const SOFT = { hips: [34, 0.85], chest: [21, 0.62], head: [19, 0.6], hands: [21, 0.55] };
/** What a row holds: the game's own 33 numbers, then the body's place, stretch, lid, hair, cloth, pack, face, and what is measured. */
export const ROW = { pose: 0, x: 33, y: 34, z: 35, yaw: 36, tall: 37, lid: 38, hairP: 39, hairR: 40, clothP: 41, clothR: 42, packP: 43, packR: 44, face: 45, shrug: 57, size: 58 };

export function perform(cast, { from, to, hz = 240, deck } = {}) {
  const n = Math.round((to - from) * hz) + 1, h = 1 / hz, out = {}, acts = [];
  for (const [name, a] of Object.entries(cast)) {
    const f = a.f, stand = f.hip[1] * 0 + f.waist - 0.06, tracks = {};
    for (const c of NAMES) tracks[c] = [];
    for (const [t, what, e] of [...a.keys].sort((p, q) => p[0] - q[0])) for (const [c, v] of Object.entries(what)) { if (!tracks[c]) throw new Error(`${name}: no channel ${c}`); tracks[c].push([t, v, e]); }
    const get = {}; for (const c of NAMES) { const rest = START[c] ?? (c === 'y' ? stand - 0.02 : 0); get[c] = tracks[c].length ? line(tracks[c]) : () => rest; }
    const face = {}; for (const c of FACE) { const ks = []; for (const [t, l, d = 0.12] of a.look ?? [[-99, 'calm']]) { const v = { ...REST, ...(typeof l === 'string' ? LOOKS[l] : { ...(LOOKS[l.look] ?? {}), ...l }) }[c]; if (ks.length) ks.push([max(t, ks.at(-1)[0] + 0.001), ks.at(-1)[1]]); ks.push([t + d, v, 'soft']); } face[c] = line(ks); }
    const act = { name, a, f, get, face, rows: new Float32Array(n * ROW.size), sp: {}, soft: { ...SOFT, ...a.soft }, warn: { reach: 0, reachAt: 0, arm: 0, armAt: 0 }, stand };
    acts.push(act); out[name] = { hz, from, n, rows: act.rows, warn: act.warn, L: new Float32Array(n * 3), R: new Float32Array(n * 3) };
  }
  // One spring step towards `to`. The first time it is simply there.
  const follow = (act, key, to2, [q, b]) => { const s = (act.sp[key] ??= { x: to2, v: 0 }); s.v += ((to2 - s.x) * q * q - 2 * b * q * s.v) * h; s.x += s.v * h; return s.x; };
  const pushed = (act, key, force, [q, b]) => { const s = (act.sp[key] ??= { x: 0, v: 0 }); s.v += (force - s.x * q * q - 2 * b * q * s.v) * h; s.x += s.v * h; return s.x; };
  const Y = (yaw) => turn(0, yaw, 0);
  const world = (act, p) => add(ap(Y(act.at.yaw), p.map((v) => v * act.a.size)), [act.at.x, act.at.y, act.at.z]);
  const local = (act, p) => un(Y(act.at.yaw), sub(p, [act.at.x, act.at.y, act.at.z])).map((v) => v / act.a.size);
  const foot = (act, side, s) => {
    const list = act.a.feet?.[side]; const h0 = act.f.ankle[1];
    if (!list?.length) return { p: local(act, [act.at.x, act.at.y, act.at.z]), pitch: 0, yaw: 0, down: 0 };
    const stance = (p, t) => { // Heel first, flat, then over the ball.
      const g = act.at0y?.(p) ?? p.y ?? act.at.y, L = p.off - p.on, heel = (p.heel ?? 0) * (1 - soft(t, p.on, p.on + min(0.07, L * 0.3))), toe = (p.toe ?? 0.75) * (p.off > 90 ? 0 : soft(t, p.off - min(0.16, L * 0.5), p.off + 0.01));
      const pitch = toe - heel, yaw = p.yaw ?? act.at.yaw, z = act.a.size;
      const about = toe > 0 ? BALL : 0, dy = (toe > 0 ? about * sin(pitch) + h0 * cos(pitch) : h0 + 0.03 * abs(sin(pitch))), dz = toe > 0 ? about - about * cos(pitch) + h0 * sin(pitch) : 0;
      return { w: [p.x + sin(yaw) * dz * z, g + dy * z, p.z + cos(yaw) * dz * z], pitch, yaw };
    };
    let i = 0; while (i < list.length - 1 && s >= list[i + 1].on) i++;
    const p = list[i], q = list[i + 1];
    if (p.free && s >= p.on && !(q && s >= q.on)) { const v = p.free(s); return { p: v, pitch: v[3] ?? 0, yaw: v[4] ?? 0, down: 0 }; }
    if (s < p.off || !q) { const o = stance(p, min(s, p.off)); return { p: local(act, o.w), pitch: o.pitch, yaw: o.yaw - act.at.yaw, down: 1, w: o.w }; }
    const u = (s - p.off) / (q.on - p.off), A = stance(p, p.off), hang = q.free?.(s), B = hang ? { w: world(act, hang), pitch: hang[3] ?? 0, yaw: act.at.yaw } : stance(q, q.on), k = q.kick ?? 0, e = u * u * (3 - 2 * u) * (1 - 0.25 * k) + 0.25 * k * u * u;
    const up = (q.up ?? 0.12) * act.a.size * (k ? sin(PI * u ** 0.72) : sin(PI * u) ** 0.9);
    const w = [mix(A.w[0], B.w[0], e), mix(A.w[1], B.w[1], u) + up, mix(A.w[2], B.w[2], e)];
    const pitch = mix(A.pitch, B.pitch, soft(u, 0.15, 0.95)) + k * 0.7 * sin(PI * min(1, u * 1.5)) - 0.25 * sin(PI * u) * (1 - k);
    return { p: local(act, w), pitch, yaw: mix(A.yaw, B.yaw, soft(u)) - act.at.yaw, down: 0, near: max(hang ? 0 : soft(u, 0.5, 1), 1 - soft(u, 0, 0.35)), w };
  };
  for (let i = 0; i < n; i++) {
    const s = from + i * h;
    for (const act of acts) {
      const { a, f, get } = act, r = a.root(s); act.at = { x: r.x, y: r.y ?? 0, z: r.z, yaw: r.yaw ?? 0 };
      const c = {}; for (const k of NAMES) c[k] = get[k](s);
      const more = a.also?.(s, act) ?? {};
      // What they look at. Head and chest go after the eyes.
      let gaze = [0, 0];
      if (a.eyes?.length && act.neck) {
        let k = 0; while (k < a.eyes.length - 1 && s >= a.eyes[k + 1][0]) k++;
        let T = a.eyes[k][1]; if (typeof T === 'function') T = T(s);
        if (T !== 'ahead') { const o = T.of ? acts.find((o) => o.name === T.of) : 0, p = T.of ? (o.headW ?? [o.at.x, o.at.y + 1.3 * o.a.size, o.at.z]) : T, v = sub(local(act, p), add(act.neck, ap(act.headR, [0, 0.2, 0.08]))); gaze = [atan2(v[0], v[2]), -atan2(v[1], hypot(v[0], v[2]))]; }
      }
      const eyeW = follow(act, 'ew', gaze[0], [75, 1]), eyeP = follow(act, 'ep', gaze[1], [75, 1]);
      const late = (act.queue ??= []); late.push(gaze); const g2 = late.length > 0.07 * hz ? late.shift() : late[0];
      const sH = act.soft.hips, sC = act.soft.chest, sN = act.soft.head;
      const x = follow(act, 'x', c.x, sH) + (more.x ?? 0), z = follow(act, 'z', c.z, sH) + (more.z ?? 0);
      let y = follow(act, 'y', c.y, sH) + (more.y ?? 0);
      const lean = follow(act, 'lean', c.lean, sH) + (more.lean ?? 0), swing = follow(act, 'swing', c.swing + 0.25 * c.back * g2[0], sH) + (more.swing ?? 0), rock = follow(act, 'rock', c.rock, sH) + (more.rock ?? 0);
      const breath = follow(act, 'swell', c.swell, sC) + (more.swell ?? 0);
      const bow = follow(act, 'bow', c.bow, sC) + (more.bow ?? 0) - 0.07 * breath, twist = follow(act, 'twist', c.twist + c.back * g2[0], sC) + (more.twist ?? 0), side = follow(act, 'side', c.side, sC) + (more.side ?? 0);
      const nod = follow(act, 'nod', c.nod + c.heed * g2[1], sN) + (more.nod ?? 0), tw = follow(act, 'turn', c.turn + c.heed * g2[0], sN) + (more.turn ?? 0), tilt = follow(act, 'tilt', c.tilt, sN) + (more.tilt ?? 0);
      // Feet, then the hips come down as far as a standing leg asks.
      const feet = { L: foot(act, 'L', s), R: foot(act, 'R', s) }, hipR = turn(lean, swing, rock), most = (a.leg[0] + a.leg[1]) * 0.985;
      let low = 0;
      for (const [k, d] of [[1, 'L'], [-1, 'R']]) { const o = feet[d], j = add([x, y, z], ap(hipR, [k * f.hip[0], f.hip[1] - f.waist + 0.06, f.hip[2] ?? 0])), flat = hypot(o.p[0] - j[0], o.p[2] - j[2]); o.joint = j; const much = o.down || o.near; if (!much) continue;
        const free = flat < most ? sqrt(most * most - flat * flat) : 0, over = (j[1] - (o.p[1] + free)) * much; if (over > low) low = over; if (o.down && flat > most && flat - most > act.warn.reach) { act.warn.reach = flat - most; act.warn.reachAt = s; } }
      // Goes down at once, comes up softly.
      act.low = max(low, (act.low ?? 0) * exp(-14 * h)); y -= act.low; if (act.low > (act.warn.low ?? 0)) { act.warn.low = act.low; act.warn.lowAt = s; }
      const at = [x, y, z], chestR = mul(hipR, turn(bow, twist, side)), chest = add(at, ap(hipR, [0, 0.12, 0])), neck = add(chest, ap(chestR, [0, f.neck - f.waist - 0.06, 0])), headR = turn(nod, tw, tilt);
      Object.assign(act, { hip: at, hipR, chest, chestR, neck, headR, feetNow: feet, headW: world(act, add(neck, ap(headR, [0, 0.18, 0.05]))) });
      const o = i * ROW.size, R = act.rows;
      R.set([x, y, z, lean, swing, rock, bow, twist, side, nod, tw, tilt], o);
      R.set([...feet.L.p, ...feet.R.p, feet.L.pitch, feet.R.pitch, feet.L.yaw, feet.R.yaw], o + 21);
      R[o + 31] = c.elbowL + (more.elbowL ?? 0); R[o + 32] = c.elbowR + (more.elbowR ?? 0);
      R[o + 33] = act.at.x; R[o + 34] = act.at.y; R[o + 35] = act.at.z; R[o + 36] = act.at.yaw; R[o + 37] = 1 + 0.02 * breath + (more.tall ?? 0);
      let shut = 0; for (const b of a.blinks ?? []) shut = max(shut, swell(s, b, b + 0.05, b + 0.07, b + 0.17)); R[o + 38] = 1 - 0.98 * shut;
      // Hair, cloth and pack are dragged along by what they hang on.
      const drag = (key, p, spring, much, start) => { const w = world(act, p), m = (act.sp[key] ??= { w, v: [0, 0, 0] }), v = sub(w, m.w).map((q) => q / h), acc = sub(v, m.v).map((q) => clamp(q / h, -60, 60)); if (i < 3) acc.fill(0); m.w = w; m.v = v; const l = un(Y(act.at.yaw), acc); R[o + start] = clamp(pushed(act, key + 'p', -much * l[2], spring), -0.5, 0.5); R[o + start + 1] = clamp(pushed(act, key + 'r', much * l[0], spring), -0.5, 0.5); };
      drag('hair', add(neck, ap(headR, [0, 0.3, 0])), [17, 0.28], 1.6, 39); drag('cloth', at, [13, 0.3], 2.2, 41); drag('pack', chest, [19, 0.32], 1.2, 43);
      const seen = [eyeW - tw, eyeP - nod], look = {}; for (const k of FACE) look[k] = act.face[k](s) + (more[k] ?? 0);
      if (a.eyes?.length) { look.dx += 0.95 * tanh(atan2(sin(seen[0]), cos(seen[0])) * 1.9); look.dy -= 0.42 * tanh(seen[1] * 1.5); }
      FACE.forEach((k, j) => { R[o + ROW.face + j] = look[k]; });
      act.c = c; act.more = more; R[o + ROW.shrug] = c.shrug + (more.shrug ?? 0);
    }
    // Hands last: they may hold on to somebody else.
    for (const act of acts) for (const d of ['L', 'R']) {
      const { a, f } = act, k = d === 'L' ? 1 : -1, list = a.hands?.[d], S = (list ??  [[-99, { chest: [k * 0.36, -0.1, 0.05] }]]);
      const place = (p) => { if (typeof p === 'function') p = p(s, act); if (p.at) return local(act, p.at); if (p.of) { const o = acts.find((q) => q.name === p.of), q = p.foot ? world(o, o.feetNow[p.foot].p) : o['hand' + p.hand] ? world(o, o['hand' + p.hand]) : [o.at.x, o.at.y + 1, o.at.z]; return local(act, add(q, p.off ?? [0, 0, 0])); } if (p.hips) return add(act.hip, ap(act.hipR, p.hips)); if (p.head) return add(act.neck, ap(act.headR, p.head)); return add(act.chest, ap(act.chestR, p.chest)); };
      let j = 0; while (j < S.length - 1 && s >= S[j + 1][0]) j++;
      let P = place(S[j][1]), pin = S[j][2] === 'pin' ? 1 : 0; const q = S[j + 1];
      if (q) { const u = clamp((s - S[j][0]) / (q[0] - S[j][0])), e = (EASE[q[2]] ?? EASE.soft)(u), Q = place(q[1]), arc = q[3] ?? 0; P = [0, 1, 2].map((m) => mix(P[m], Q[m], e)); P[1] += arc * sin(PI * u); pin = mix(pin, q[2] === 'pin' ? 1 : 0, u); }
      P = add(P, [act.more[d + 'x'] ?? 0, act.more[d + 'y'] ?? 0, act.more[d + 'z'] ?? 0]);
      const w = P.map((v, m) => mix(follow(act, d + m, v, act.soft.hands), v, pin));
      act['hand' + d] = w; out[act.name][d].set(world(act, w), i * 3); // Where it really is, for what lies in it.
      const sh = add(act.chest, ap(act.chestR, [k * f.shoulder[0], f.shoulder[1] - f.waist - 0.06, f.shoulder[2] ?? 0])), far = len(sub(w, sh)) - (a.arm[0] + a.arm[1]);
      if (pin > 0.9 && far > act.warn.arm) { act.warn.arm = far; act.warn.armAt = s; }
      const l = un(act.chestR, sub(w, act.chest)); act.rows.set([l[0], l[1] + f.waist + 0.06, l[2]], i * ROW.size + (d === 'L' ? 12 : 15));
    }
  }
  return out;
}

/**
 * Steps for somebody who walks or runs. `list`: [[lands, side, z, x?, more?], ...] in order; `along(x, z)` puts them into the world.
 * Gives { feet, wave(s) }: wave = { u: 0..1 in this step, side: 1 left foot down / -1 right, swing: -1..1 how far the left leg is ahead }.
 */
export function steps(list, { stay = 0.55, up = 0.3, kick = 1, toe = 1.0, heel = 0.12, along = (x, z) => ({ x, z }), yaw } = {}) {
  const feet = { L: [], R: [] };
  list.forEach(([on, side, z, x = 0, more = {}], i) => { const next = list[i + 1]?.[0] ?? on + 0.25; feet[side].push({ on: i < 2 ? on - 9 * (i === 0 && 0) : on, off: on + (more.stay ?? stay) * (next - on), ...along(x, z), up, kick, toe, heel, yaw, ...more }); });
  const wave = (s) => { let i = 0; while (i < list.length - 2 && s >= list[i + 1][0]) i++; const [a, side] = list[i], b = list[i + 1][0], u = clamp((s - a) / (b - a)), k = side === 'L' ? 1 : -1; return { u, side: k, swing: k * cos(PI * u), i }; };
  return { feet, wave };
}

/** Plays it on the game's own people. In the page: playing()(person, performance) once, then person.sec = second before every picture. */
export const playing = () => (person, perf, clock) => {
  const { hz, from, n } = perf, rows = perf.rows, SIZE = 58, m = person.motion, feel = person.face.feeling, FACE = ['wide', 'tall', 'lid', 'low', 'slant', 'arch', 'dx', 'dy', 'mouth', 'up', 'down', 'smile'];
  const row = new Float32Array(SIZE), look = {}, shoulders = [3, 4].map((b) => person.rest[b].y);
  const read = () => { const u = Math.min(n - 1.001, Math.max(0, (clock() - from) * hz)), i = Math.floor(u), k = u - i; for (let c = 0; c < SIZE; c++) row[c] = rows[i * SIZE + c] * (1 - k) + rows[(i + 1) * SIZE + c] * k; if (perf.place) { const { x, y, z, yaw } = perf.place, [a, b] = [row[33], row[35]]; row[33] = x + a * Math.cos(yaw) + b * Math.sin(yaw); row[34] += y; row[35] = z - a * Math.sin(yaw) + b * Math.cos(yaw); row[36] += yaw; } perf.row = row; };
  m.rebase = () => {}; m.restart = () => {};
  m.update = () => { m.pose.set(row.subarray(0, 33)); m.tall = row[37]; m.lid = row[38]; [m.hair, m.cloth, m.pack].forEach((l, i) => { if (!l) return; l[0].x = row[39 + i * 2]; l[1].x = row[40 + i * 2]; }); [0, 1].forEach((s) => { person.rest[3 + s].y = shoulders[s] + 0.06 * row[57]; }); m.acting.signs.fill(undefined); perf.signs?.forEach((g) => { const s = clock(); if (s < g.from || s >= (g.to ?? 99)) return;
      // `then`: { from, to, ahead, back, curl }: the hand turns over, it does not jump.
      const t = g.then, u = t ? Math.min(1, Math.max(0, (s - t.from) / (t.to - t.from))) : 0, k = u * u * (3 - 2 * u), way = (a, b) => person.root.position.clone().set(...a.map((v, n) => v + ((b?.[n] ?? v) - v) * k)).normalize(), curl = typeof g.curl === 'function' ? g.curl(s) : g.curl ?? 0.1;
      m.acting.signs[g.side === 'R' ? 1 : 0] = { kind: g.kind, ahead: way(g.ahead, t?.ahead), back: way(g.back, t?.back), curl: curl + ((t?.curl ?? curl) - curl) * k, much: 1 }; }); };
  feel.update = () => { FACE.forEach((k, i) => { look[k] = row[45 + i]; }); feel.name = 'calm'; person.face.drawn = 6; person.face.far = Math.max(2.4, person.face.far); return { ...look }; };
  Object.defineProperty(feel, 'resting', { get: () => false });
  const was = person.update.bind(person);
  person.update = (p, dt, ...more) => { read(); was({ ...p, x: row[33], y: row[34], z: row[35], yaw: row[36], aim: row[36], grounded: true, limp: 0, emote: 0, hiding: -1, hold: 0 }, dt, ...more); };
};
