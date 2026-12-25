/**
 * Directed acting, for the film only. Runs in the page, over the game's own movement; the game itself is not touched.
 *
 * act.play(player, { moves, blinks, also, quiet }) in a shot's setup.
 *   moves   [[start, seconds, { channel: value, ... }, ease], ...]   "from this second, taking this long, go there".
 *           A later move takes over from an earlier one smoothly, also in the middle of it. Channels move on their own.
 *   show    true: drawn even where the game hides them (a friend's ghost). green: hands that speak are green and wet. warm: sits warming the hands
 *   loose   1: every part is a spring behind the one it hangs on (hips, chest, head, hands), so nothing starts or stops at once.
 *           More is heavier and slower (a killer: 1.5). Hands on something in the world ({ at }) stay there.
 *   fLx fLy fLz toeL (and fR.. toeR)  the feet: to their left, up, ahead, toes down. They stand still unless told.
 *   blinks  [second, [second, how slow]]
 *   also    (s, body) => ({ channel: added })   for what repeats: laughing, shaking, breath.
 *   ease    soft (default), out, in, pop (past the mark and back), antic (a little back first), line, cut
 *
 * Channels. All in this body's own metres and radians, added to what the game does unless it says otherwise.
 *   x y z         hips: to their left, up, ahead            lean swing rock   hips: forward, to the left, sideways
 *   bow twist side  chest on the hips                       swell  breath in the chest, 0 to 1     shrug  both shoulders up, 0 to 1
 *   head          what the head points at (a target), eyes  what the eyes look at (a target)
 *   heed          how much of the way the head goes, 1 all of it
 *   nod turn tilt   added to the head: down, to their left, ear to shoulder
 *   L R           where the left and right wrist go: null (the game's), [x, y, z] from the ground under them,
 *                 { head: [x,y,z] } or { chest: [...] } on the own body, { of: player, head: [...] } on somebody else, { at: [x,y,z] } in the world
 *   elbowL elbowR how far the elbows stick out
 *   look          a whole face by name (faces.ts), then any of: wide tall lid low slant arch dx dy mouth up down smile
 * A target: 'lens', 'ahead', a player, [x, y, z] in the world, or a function (s) => one of those.
 */
export const acting = () => {
  const g = window.game();
  const { sin, cos, exp, min, max, atan2, hypot, PI } = Math;
  const clamp = (v, a, b) => min(b, max(a, v));
  const lerp = (a, b, k) => a + (b - a) * k;
  const POSE = { x: 0, y: 1, z: 2, lean: 3, swing: 4, rock: 5, bow: 6, twist: 7, side: 8, elbowL: 31, elbowR: 32, fLx: 21, fLy: 22, fLz: 23, fRx: 24, fRy: 25, fRz: 26, toeL: 27, toeR: 28, wp: 18, ww: 19, wr: 20 };
  /** loose: how quick (radians a second) each part follows, and how much it swings past. Hips lead, chest, head and hands come later. */
  const LAG = { x: [21, 0.62], y: [24, 0.6], z: [21, 0.62], lean: [18, 0.55], swing: [18, 0.55], rock: [18, 0.55], bow: [14.5, 0.48], twist: [14, 0.48], side: [14, 0.48], nod: [15, 0.45], turn: [15, 0.5], tilt: [12.5, 0.42], shrug: [16, 0.5] };
  const spring = (o, to, quick, bounce, dt) => { if (o.x === undefined) { o.x = to; o.v = 0; } for (let left = dt; left > 1e-5; left -= 0.005) { const h = min(left, 0.005); o.v += ((to - o.x) * quick * quick - 2 * bounce * quick * o.v) * h; o.x += o.v * h; } return o.x; };
  const FACE = ['wide', 'tall', 'lid', 'low', 'slant', 'arch', 'dx', 'dy', 'mouth', 'up', 'down', 'smile'];
  const REST = { wide: 1, tall: 1, lid: 0, low: 0, slant: 0, arch: 0, dx: 0, dy: 0, mouth: 0, up: 0, down: 0, smile: 0 };
  const LOOKS = {
  calm: {},
  startled: { wide: 1.07, tall: 1.15, mouth: 0.24, up: 0.17, down: 0.24, dy: 0.04 },
  afraid: { wide: 1.03, tall: 1.08, lid: 0.2, slant: 0.4, mouth: 0.34, up: 0.03, down: 0.04, smile: -0.25 },
  scream: { wide: 1.08, tall: 1.2, lid: 0.12, slant: 0.42, mouth: 0.36, up: 0.27, down: 0.46, smile: -0.16 },
  pain: { wide: 1.08, lid: 1, low: 1, slant: -0.45, arch: -0.1, mouth: 0.46, up: 0.07, down: 0.09, smile: -0.34 },
  falling: { wide: 1.08, tall: 1.17, mouth: 0.31, up: 0.28, down: 0.42, dy: 0.05 },
  tired: { lid: 0.5, low: 0.1, slant: 0.24, mouth: 0.28, up: 0.14, down: 0.2, dy: -0.04 },
  cold: { lid: 1, low: 1, slant: 0.4, arch: -0.05, mouth: 0.26, up: 0.03, down: 0.05, smile: -0.2 },
  heavy: { wide: 1.03, lid: 0.44, low: 0.14, slant: -0.28, mouth: 0.4, up: 0.035, down: 0.045, smile: -0.32 },
  joy: { wide: 1.06, tall: 0.84, dy: 0.06, mouth: 0.48, up: 0.035, down: 0.2, smile: 0.34 },
  smile: { wide: 1.03, tall: 0.9, dy: 0.04, mouth: 0.44, up: 0.025, down: 0.035, smile: 0.32 },
  shock: { wide: 1.06, tall: 1.17, lid: 0.16, slant: 0.4, mouth: 0.22, up: 0.17, down: 0.25, dy: 0.04 },
  relief: { lid: 1, low: 1, arch: -0.45, mouth: 0.44, up: 0.03, down: 0.06, smile: 0.32 },
  doubt: { lid: 0.46, low: 0.26, slant: -0.12, dx: 0.3, mouth: 0.36, up: 0.03, down: 0.03, smile: -0.15 },
  stern: { lid: 0.34, slant: -0.4, mouth: 0.36, up: 0.03, down: 0.03, smile: -0.08 },
  sad: { lid: 0.42, slant: 0.7, dy: -0.08, mouth: 0.46, up: 0.04, down: 0.04, smile: -0.5 },
  calling: { tall: 1.06, mouth: 0.33, up: 0.22, down: 0.28 },
  shh: { wide: 1.05, tall: 1.05, lid: 0.26, low: 0.2, mouth: 0.15, up: 0.1, down: 0.1 },
  cosy: { lid: 0.55, low: 0.15, arch: -0.2, mouth: 0.44, up: 0.03, down: 0.03, smile: 0.3 },
  dazed: { lid: 0.5, low: 0.18, slant: 0.4, mouth: 0.3, up: 0.05, down: 0.12, smile: -0.2 },
  proud: { lid: 0.3, low: 0.3, arch: -0.2, mouth: 0.5, up: 0.02, down: 0.08, smile: 0.4 },
  caught: { wide: 1.14, tall: 1.36, slant: 0.35, lid: 0.1, dx: 0.5, mouth: 0.36, up: 0.05, down: 0.06, smile: -0.3 },
  hunting: { wide: 1.04, tall: 0.96, lid: 0.3, low: 0.1, slant: -0.35 },
  flare: { wide: 1.22, tall: 1.32 },
  strike: { wide: 1.1, lid: 0.42, low: 0.22, slant: -0.6 },
  dizzy: { lid: 0.4, low: 0.2, slant: 0.3 },
  };
  const HEAD = 2, CHEST = 1, ARM = 3;
  const EASE = {
    soft: (u) => u * u * u * (u * (6 * u - 15) + 10),
    out: (u) => 1 - (1 - u) ** 3,
    in: (u) => u ** 3,
    pop: (u) => 1 + 2.4 * (u - 1) ** 3 + 1.4 * (u - 1) ** 2,
    antic: (u) => u * u * (2.4 * u - 1.4),
    line: (u) => u,
    cut: (u) => (u >= 1 ? 1 : 0),
  };
  const A = (window.act = { LOOKS, base: 0, zero: performance.now(), on: new Map() });
  /** The camera's second. The runner calls it before every picture; in between the film's own clock goes on. */
  A.at = (s) => { A.base = s; A.zero = performance.now(); };
  A.now = () => A.base + (performance.now() - A.zero) / 1000;
  A.ease = (s, a, b, how = 'soft') => EASE[how](clamp((s - a) / (b - a || 1e-6), 0, 1));
  /** Up from a to b, and down again from c to d. */
  A.swell = (s, a, b, c, d) => A.ease(s, a, b) * (1 - A.ease(s, c, d));
  const share = (m, s) => (m.long <= 0 ? (s >= m.from ? 1 : 0) : s <= m.from ? 0 : s >= m.from + m.long ? 1 : EASE[m.ease](clamp((s - m.from) / m.long, 0, 1)));

  const read = (moves) => {
    const list = {};
    for (const [from, long, what, ease = 'soft'] of moves) {
      const all = { ...what };
      if (all.look !== undefined) { const l = { ...REST, ...LOOKS[all.look] }; delete all.look; for (const n of FACE) if (all[n] === undefined) all[n] = l[n]; }
      for (const [name, to] of Object.entries(all)) (list[name] ??= []).push({ from, long, to, ease });
    }
    for (const l of Object.values(list)) l.sort((a, b) => a.from - b.from);
    return list;
  };

  A.play = (player, score) => {
    const person = g.view.people[player.id];
    const m = person.motion, face = person.face;
    const V = person.root.position.constructor, Q = person.root.quaternion.constructor, E = person.root.rotation.constructor;
    const v = () => new V(), q = (x, y, z) => new Q().setFromEuler(new E(x, y, z, 'YXZ'));
    const before = A.on.get(player.id);
    const tracks = read(score.moves);
    const me = { score, tracks, now: {} };
    if (before) { Object.assign(before, me); return; }
    A.on.set(player.id, me);
    let raw, lastHead;
    const shoulders = (person.shoulders ??= [0, 1].map((s) => person.rest[ARM + s].clone()));
    const fists = [0, 1].map(() => v());
    const plain = (name, s, rest) => { let at = rest; for (const k of me.tracks[name] ?? []) { if (s < k.from) break; at = lerp(at, k.to, share(k, s)); } return at; };
    /** Where the head is and how the chest is turned, from the pose alone. In the body's own metres. */
    const bones = (w) => {
      const { f } = person;
      const hip = q(w[3], w[4], w[5]), at = new V(w[0], w[1], w[2]);
      const chest = hip.clone().multiply(q(w[6], w[7], w[8]));
      const chestAt = new V(0, 0.12, 0).applyQuaternion(hip).add(at);
      const neck = new V(0, f.neck - f.waist - 0.06, 0).applyQuaternion(chest).add(chestAt);
      return { hip, at, chest, chestAt, neck, head: q(w[9], w[10], w[11]) };
    };
    const world = (p) => g.view.people[p.id].bones[HEAD].localToWorld(new V(0, 0.17, 0.05));
    /** From the world to this body's own metres, also when it hangs from the deck of the boat. */
    const into = (p, root) => { root.parent?.worldToLocal(p); return p.sub(root.position).applyQuaternion(root.quaternion.clone().invert()).divideScalar(person.size); };
    /** To the left and down, seen from the body, of something to look at. */
    const way = (t, s, b, root) => {
      if (typeof t === 'function') t = t(s);
      if (t === 'ahead' || t === undefined || t === null) return [0, 0];
      const p = t === 'lens' ? new V(...(g.view.still?.from ?? g.view.camera.position.toArray())) : Array.isArray(t) ? new V(...t) : world(t);
      const eye = new V(0, 0.2, 0.1).applyQuaternion(b.head).add(b.neck);
      into(p, root).sub(eye);
      return [atan2(p.x, p.z), -atan2(p.y, hypot(p.x, p.z))];
    };
    // Always round by the front: from one neighbour to the other the shorter way can be behind his back.
    const gaze = (name, s, b, root, rest) => { let at = rest; for (const k of me.tracks[name] ?? []) { if (s < k.from) break; const to = k.to === null ? rest : way(k.to, s, b, root), n = share(k, s); at = [lerp(at[0], to[0], n), lerp(at[1], to[1], n)]; } return at; };
    const place = (t, s, b, root, own) => {
      if (typeof t === 'function') t = t(s);
      if (t === null) return own.clone();
      if (Array.isArray(t)) return new V(...t);
      if (t.at) return into(new V(...t.at), root);
      if (t.of) return into(g.view.people[t.of.id].bones[t.head ? HEAD : CHEST].localToWorld(new V(...(t.head ?? t.chest))), root);
      if (t.head) return new V(...t.head).applyQuaternion(b.head).add(b.neck);
      return new V(...t.chest).applyQuaternion(b.chest).add(b.chestAt);
    };

    // A body that comes back after a disguise was directed before: start from what the game made of it, not from our own layer.
    if (m.own) { Object.assign(m, m.own); if (m.bare) m.pose.set(m.bare); } else m.own = { update: m.update, rebase: m.rebase, look: m.look };
    const update = m.update.bind(m), rebase = m.rebase.bind(m);
    m.rebase = (...a) => { if (raw) m.pose.set(raw); rebase(...a); raw?.set(m.pose); };
    // Whose head is directed does not also look about on their own: that turned the chest under held hands.
    const glance = m.look.bind(m), none = { w: 0, p: 0 };
    m.look = (...a) => { const l = glance(...a); return me.tracks.head ? none : l; };
    m.update = (p, root, mood, dt, time, first) => {
      if (me.score.show) Object.defineProperty(root, 'visible', { configurable: true, get: () => true, set() {} });
      // Speaking hands are made anew from plain skin: a guilty one has to stay green.
      if (me.score.green && person.signs) for (const h of person.signs.hands.values()) if (!h.green) {
        h.green = new person.face.ball.material.constructor({ color: '#45cf70', emissive: '#1fa84a', emissiveIntensity: 0.55, roughness: 0.22 });
        Object.defineProperty(h.mesh, 'material', { get: () => h.green, set() {} });
      }
      if (raw) m.pose.set(raw);
      update(p, root, mood, dt, time, first);
      (raw ??= m.pose.slice()).set(m.pose); m.bare = raw;
      // Whoever sits by the fire warms their hands every few seconds: not in the middle of a scene.
      if (p.emote === 7 && !me.score.warm) m.acting.t = min(m.acting.t, 3.6);
      const s = A.now(), w = m.pose, more = me.score.also?.(s, me) ?? {};
      const loose = me.score.loose ?? 0, S = (me.springs ??= {});
      const get = (name, rest = 0) => { const to = plain(name, s, rest) + (more[name] ?? 0), l = loose && LAG[name]; return l ? spring((S[name] ??= {}), to, l[0] / loose, l[1], dt) : to; };
      for (const [name, n] of Object.entries(POSE)) w[n] += get(name);
      if (loose) {
        // What hangs on the hips is dragged along: the chest stays behind when they go, and comes past when they stop.
        const d = (n) => clamp(S[n]?.v ?? 0, -3, 3);
        w[8] -= 0.075 * d('x') * loose; w[6] -= 0.05 * d('z') * loose - 0.035 * d('y') * loose;
        w[9] += 0.05 * d('y') * loose - 0.045 * d('bow'); w[11] += 0.06 * d('x') * loose - 0.06 * d('side'); w[10] -= 0.04 * d('twist');
      }
      // Breath lifts the chest and the shoulders a little, and takes the head back over them.
      const swell = get('swell'), shrug = get('shrug');
      w[6] -= 0.075 * swell; w[1] += 0.004 * swell;
      m.tall = 1 + 0.028 * swell + (m.tall - 1) * (me.tracks.swell ? 0.3 : 1);
      for (const k of [0, 1]) person.rest[ARM + k].y = shoulders[k].y + 0.02 * swell + 0.06 * shrug;
      // The head, then the eyes in it.
      let b = bones(w);
      if (me.tracks.head) {
        const to = gaze('head', s, b, root, [w[10], w[9]]), heed = plain('heed', s, 1);
        w[10] = to[0] * heed; w[9] = to[1] * heed;
      }
      w[9] += get('nod'); w[10] += get('turn'); w[11] += get('tilt');
      b = bones(w);
      if (lastHead && m.hair) { m.hair[0].x -= clamp(w[9] - lastHead[0], -0.1, 0.1) * (loose ? 1.1 : 0.45); m.hair[1].x -= clamp(w[11] - lastHead[1], -0.1, 0.1) * (loose ? 1.1 : 0.45); }
      lastHead = [w[9], w[11]];
      const look = (me.look = {});
      for (const n of FACE) look[n] = plain(n, s, REST[n]) + (more[n] ?? 0);
      if (me.tracks.eyes) {
        const to = gaze('eyes', s, b, root, [w[10], w[9]]);
        const [a, c] = [atan2(sin(to[0] - w[10]), cos(to[0] - w[10])), to[1] - w[9]];
        // Soft towards the ends: the ovals never leave the face.
        look.dx += 0.95 * Math.tanh(a * 1.9); look.dy -= 0.42 * Math.tanh(c * 1.5);
        me.off = [a, c];
      }
      let shut = 0;
      for (const k of me.score.blinks ?? []) { const [t, slow] = Array.isArray(k) ? k : [k, 1]; shut = max(shut, A.swell(s, t, t + 0.06 * slow, t + 0.075 * slow, t + 0.19 * slow)); }
      m.lid = 1 - 0.98 * shut;
      // Hands last: they stay on what they touch while the body moves under them.
      for (const k of [0, 1]) {
        const list = me.tracks[k ? 'R' : 'L'], h = k ? 15 : 12, f = person.f;
        if (!list) continue;
        const own = new V(w[h], w[h + 1] - f.waist - 0.06, w[h + 2]).applyQuaternion(b.chest).add(b.chestAt);
        let at = own.clone();
        for (const n of list) { if (s < n.from) break; const e = share(n, s); at.lerp(place(n.to, s, b, root, own), e); if (n.to?.arc) at.y += n.to.arc * sin(PI * clamp((s - n.from) / n.long, 0, 1)); }
        // A hand trails too, unless it holds on to something.
        const last = list.filter((n) => s >= n.from).pop(), target = typeof last?.to === 'function' ? last.to(s) : last?.to;
        if (loose) { const H = (S['h' + k] ??= [{}, {}, {}]), fast = target?.at ? 60 : (last?.quick ?? 24) / loose; at.fromArray(H.map((o, i) => spring(o, at.getComponent(i), fast, target?.at ? 1 : 0.5, dt))); }
        fists[k].copy(at);
        at.sub(b.chestAt).applyQuaternion(b.chest.clone().invert());
        w[h] = at.x + (more[k ? 'Rx' : 'Lx'] ?? 0); w[h + 1] = at.y + f.waist + 0.06 + (more[k ? 'Ry' : 'Ly'] ?? 0); w[h + 2] = at.z + (more[k ? 'Rz' : 'Lz'] ?? 0);
        const sign = (me.score.signs ?? []).filter((o) => o.side === (k ? 'R' : 'L') && s >= o.from && s < (o.to ?? 99)).pop();
        // The game's own wave has no business in a directed hand.
        if (!sign) m.acting.signs[k] = undefined; else m.acting.signs[k] = { kind: sign.kind, ahead: new V(...sign.ahead), back: new V(...sign.back), curl: typeof sign.curl === 'function' ? sign.curl(s) : sign.curl ?? 0.1, much: 1 };
        // With `soft`, the wrist turns from one sign to the next over about three pictures.
        if (me.score.soft && sign) {
          const to = m.acting.signs[k], T = (S['sign' + k] ??= { ahead: to.ahead.clone().normalize(), back: to.back.clone().normalize(), s }), e = 1 - Math.exp(-clamp(s - T.s, 0, 0.1) * me.score.soft);
          for (const n of ['ahead', 'back']) { T[n].lerp(to[n].normalize(), e).normalize(); to[n] = T[n].clone(); }
          T.s = s;
        }
      }
      me.said = { s, head: [w[9], w[10], w[11]], look };
    };
    const feel = face.feeling; if (feel.own) feel.update = feel.own; else feel.own = feel.update;
    const was = feel.update.bind(feel);
    const directed = () => FACE.some((n) => me.tracks[n]) || me.tracks.eyes;
    feel.update = (...a) => { const l = was(...a); if (!directed()) return l; feel.name = 'calm'; face.drawn = 6; { const o = person.bones[HEAD].matrixWorld.elements, c = (g.view.still?.from ?? g.view.camera.position.toArray()); face.far = max(2.4, hypot(c[0] - o[12], c[1] - o[13], c[2] - o[14])); } return me.look ?? l; };
    const rests = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(feel), 'resting').get;
    Object.defineProperty(feel, 'resting', { configurable: true, get: () => !directed() && rests.call(feel) });
  };

  /** Laughter: bursts of ha-ha that get weaker. Each one throws the chest, the head follows, the jaw drops on the breath out. */
  A.laugh = (s, from, to, { beat = 4.6, hard = 1 } = {}) => {
    const k = hard * A.ease(s, from, from + 0.12) * (1 - A.ease(s, to - 0.45 * (to - from), to));
    if (k <= 0) return {};
    const u = (s - from) * beat, ha = 0.5 - 0.5 * cos(u * 2 * PI), late = 0.5 - 0.5 * cos((u - 0.18) * 2 * PI);
    return { bow: 0.075 * k * ha, y: -0.007 * k * ha, shrug: 0.5 * k * ha, nod: 0.06 * k * late - 0.02 * k, down: 0.13 * k * (ha - 0.5), up: 0.02 * k * (ha - 0.5), side: 0.012 * k * sin(u * PI) };
  };
  A.sum = (...l) => { const o = {}; for (const m of l) for (const k in m) o[k] = (o[k] ?? 0) + m[k]; return o; };
  /** Fear in the muscles: small, uneven, fast. */
  A.shake = (s, much) => ({ nod: 0.004 * much * sin(s * 61) * (0.6 + 0.4 * sin(s * 7)), tilt: 0.005 * much * sin(s * 53 + 1), smile: 0.05 * much * sin(s * 47), dx: 0.015 * much * sin(s * 71) });
};
