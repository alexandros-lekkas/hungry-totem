(() => {
  const g = window.game(), s = g.stage, T = window.THREE, S = window.set = { exposure: 1, light: 1, hand: { mx: 0.13, my: 0.12, mc: 0.45, mw: 0.04, mp: 0.2, kx: 0.69, ky: 0.13, hop: 1, kc: 0.4, kp: 0.3, ...(window.handSet ?? {}) } };
  const list = [{ name: 'a', look: 0, peer: '', seat: -1 }, { name: 'b', look: 5, peer: 'p1', seat: -1 }];
  Object.defineProperty(g.lobby, 'who', { get: () => list, set() {} }); g.lobby.on.members = () => {}; s.setFriends(list); s.setRules({}, 0, 2);
  const O = [0, 0, 4], at = (x, y, z) => s.camp.out(x + O[0], y + O[1], z + O[2]).clone();
  const d = S.desk = window.makeDesk(); d.root.position.set(...O); s.camp.root.add(d.root);
  const HERO = [0.99, -0.06], step = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); }, mix = (a, b, k) => a + (b - a) * k;
  S.t = 0; S.back = false;
  s.real = s.render.bind(s);
  const stand = s.stand.bind(s);
  s.stand = () => { stand(); s.totem.root.position.set(0, -60, 0); const [r, u] = [5.2, 7.4].map((a) => a * Math.PI / 180); s.camp.out(Math.sin(r) * Math.cos(u), Math.sin(u), -Math.cos(r) * Math.cos(u), s.high).sub(s.camp.root.position).setY(Math.sin(u)); };
  s.turnAir = () => Object.assign(s.air2, { mist: 0.75, moon: 1, warm: 0.5, stone: 0 });
  s.startle = () => {}; s.rackless = true;
  s.haunt = (a) => { a.shown = false; a.person.root.visible = false; };
  const who = s.who.bind(s);
  s.who = (now) => {
    const l = who(now);
    l.forEach((a, i) => { if (i) { a.shown = false; a.jump([40, 40], 0); return; }
      const face = Math.atan2(-1, 0.2); a.jump([O[0] + HERO[0], O[2] + HERO[1]], face); a.lift = 0.04; a.habit = undefined; a.p.emote = 0; a.p.lantern = false; if (a.lamp) a.lamp.scale.setScalar(0);
      const t = S.t, stop = step(3.05, 3.12, t), typing = 1 - stop;
      // Keys: one hop about every seventh of a second, from key to key.
      const beat = t / 0.145, k = Math.floor(beat), f = beat - k, key = (n) => { const r = Math.sin(n * 91.7) * 4375.5; return r - Math.floor(r); };
      const pos = mix(key(k), key(k + 1), step(0.1, 0.75, f)), hop = Math.sin(Math.PI * Math.min(1, f / 0.8)) * 0.022 * typing;
      const mx = Math.sin(t * 2.1) * 0.03 * typing + Math.sin(3.05 * 2.1) * 0.03 * stop, mz = Math.sin(t * 1.37 + 1) * 0.02 * typing + Math.sin(3.05 * 1.37 + 1) * 0.02 * stop;
      d.mouse.position.set(0.475 - mz, d.TOP + 0.002, 0.2 + mx);
      const lean = mix(0.02, 0.3, step(0.7, 2.1, t)) - 0.12 * step(3.1, 3.3, t);
      const own = (x, y, z) => { const [dx, dz] = [x - HERO[0], z - HERO[1]]; return [dx * Math.cos(face) - dz * Math.sin(face), y - 0.04, dx * Math.sin(face) + dz * Math.cos(face)]; };
      const H = S.hand, L = own(d.mouse.position.x + H.mx, d.TOP + H.my, d.mouse.position.z), R = own(H.kx, d.TOP + H.ky + hop * H.hop, -0.08 - pos * 0.12);
      const down = Math.max(0, Math.cos(Math.PI * 2 * f)) * typing;
      const signs = [{ push: H.mw, curl: H.mc, ahead: [0, -H.mp, 1], back: [0, 1, H.mp] }, { curl: H.kc + 0.16 * down, ahead: [0, -H.kp, 1], back: [0, 1, H.kp] }];
      a.mood.bench = 0.22; a.mood.desk = { l: L, r: R, lean, head: 0.36, signs }; a.mood.posed = true; a.mood.scared = 0; a.mood.act = undefined;
      a.mood.face = t < 1.2 ? 'smile' : t < 3.12 ? 'joy' : 'startled';
      // At the end he feels it, and only his eyes turn a little.
      const scr = at(-0.1, 0.98, 0.34), off = at(0.3, 1.1, 1.2); a.fixed = scr.lerp(off, 0.35 * step(3.45, 3.7, t)); a.until = 1e9; a.bored = 1e9;
    });
    return l;
  };
  const cam = () => S.back ? { from: [1.62, 1.5, 0.62], to: [0.0, 0.85, -0.1], fov: 52 } : (() => { const k = 1 - (1 - Math.min(1, S.t / 4)) ** 2; return { from: [mix(-0.08, 0.02, k), mix(1.28, 1.22, k), mix(3.5, 3.12, k)], to: [mix(0.02, 0.07, k), mix(1.0, 0.99, k), 0], fov: 37.5 }; })();
  s.frame = (now, sea, tall, people) => { const { from, to, fov } = cam(); s.move(at(...from), at(...to), { fov, aside: 0, up: 0 }, 1); s.shadeUnder(people); };
  const light = s.light.bind(s), Cq = (h) => new T.Color(h);
  s.light = (...a) => { light(...a); const t = S.t, flick = 1 + 0.03 * Math.sin(t * 9) + 0.02 * Math.sin(t * 23);
    const L = [[at(0.42, 1.08, 0.3), '#a8d8ff', 1.9], [at(-0.66, 1.0, -0.12), '#ffab55', 3.2 * flick], [at(0.66, 1.75, -0.8), '#7fa6e8', 2.2], [at(0.7, 2.3, -2.4), '#9fc0f0', 6], [at(-0.6, 2.2, 2.6), '#a9b4c6', 1.8 - 0.9 * step(2.2, 3.0, t)]];
    s.lights.forEach((l, i) => { const x = L[i]; l.intensity = x ? x[2] * S.light : 0; if (x) { l.color.set(x[1]); l.position.copy(x[0]); } }); s.glare = []; s.moon.intensity = 0; };
  s.tufts.visible = false; s.sparks = () => {}; if (s.fires) s.fires.mesh.visible = false;
  // What grows where the hut stands.
  s.camp.root.traverse((m) => { if (!m.isInstancedMesh) return; const M = new T.Matrix4(), V = new T.Vector3(); for (let i = 0; i < m.count; i++) { m.getMatrixAt(i, M); V.setFromMatrixPosition(M); if (Math.abs(V.x) < 4.2 && V.z > 1.2) m.setMatrixAt(i, M.makeScale(0, 0, 0).setPosition(0, -50, 0)); } m.instanceMatrix.needsUpdate = true; });
  // Jungle right outside the window.
  const X = (x, z) => [x + O[0], z + O[2]], grow = (kind, l) => { const m = window.crowd(kind, l.map(([x, z, k, turn]) => [kind, ...X(x, z), k, turn])); s.camp.root.add(m); };
  grow('palm', [[0.1, -5.2, 0.8, 0.6], [2.1, -6.4, 0.9, 2.4]]); grow('fern', [[0.15, -3.9, 1.2, 0], [1.2, -4.0, 1.35, 2], [0.75, -4.8, 1.35, 4]]);
  for (const m of s.free) m.removeFromParent(); s.free = [];
  // The picture on the screen: a plain browser window, the game in it.
  const ctx = d.canvas.getContext('2d'), W = 1280, H = 938; let img;
  const round = (x, y, w, h, r, c) => { ctx.fillStyle = c; ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill(); };
  window.page = async (src) => {
    if (src) { img = new Image(); img.src = src; await img.decode(); }
    ctx.fillStyle = '#20252c'; ctx.fillRect(0, 0, W, H); round(26, 18, 440, 80, [20, 20, 0, 0], '#38414c'); ctx.fillStyle = '#38414c'; ctx.fillRect(0, 74, W, 92);
    round(48, 38, 34, 34, 8, '#e3a83c'); ctx.fillStyle = '#2a211c'; ctx.beginPath(); ctx.arc(58, 52, 4.5, 0, 7); ctx.arc(72, 52, 4.5, 0, 7); ctx.fill(); ctx.fillRect(56, 61, 18, 5);
    ctx.fillStyle = '#eef2f6'; ctx.font = '600 32px Cabin, sans-serif'; ctx.fillText('Hungry Totem', 98, 66);
    ctx.strokeStyle = '#aeb9c5'; ctx.lineWidth = 6; ctx.lineCap = 'round'; for (const [x, k] of [[48, -1], [106, 1]]) { ctx.beginPath(); ctx.moveTo(x - k * 6, 108); ctx.lineTo(x + k * 8, 121); ctx.lineTo(x - k * 6, 134); ctx.stroke(); }
    round(160, 88, 1080, 66, 33, '#20252c'); ctx.fillStyle = '#dfe6ee'; ctx.font = '500 38px Cabin, sans-serif'; ctx.fillText('hungry-totem.aflekkas.com', 200, 134);
    ctx.fillStyle = '#0a141c'; ctx.fillRect(0, 166, W, H - 166);
    if (img) { const h = H - 166, w = h * img.width / img.height, x = (W - w) * 0.5; ctx.drawImage(img, x, 166, w, h); }
    d.page.needsUpdate = true;
  };
  window.when = (t, back) => { S.t = t; S.back = back; d.screen.material.color.setScalar(back ? 0.8 : 1.15);
    const o = step(3.0, 3.09, t) * (1 - step(3.55, 3.59, t) + step(3.63, 3.68, t)); d.eyes.position.set(1.66, 1.68, -0.6); d.eyes.lookAt(s.camera.position); d.eyes.scale.set(0.82, Math.max(0.001, o * 0.95), 1); d.him.position.copy(d.eyes.position); d.him.position.y -= 0.35; d.him.position.z -= 0.04; d.him.lookAt(s.camera.position.clone().setY(d.him.getWorldPosition(new T.Vector3()).y)); d.him.material.uniforms.much.value = back ? 0 : 0.97 * step(2.3, 3.0, t); d.eyes.visible = o > 0.01 && !back; };
  window.note = () => { const a = s.friends[0], h = []; a.person.root.updateMatrixWorld(true); a.person.fists([new T.Vector3(), new T.Vector3()]).forEach((v) => h.push(d.root.worldToLocal(v.clone()).toArray().map((x) => +x.toFixed(3)))); return JSON.stringify({ ready: a.ready, hands: h, spot: a.spot.toArray(), root: a.person.root.position.toArray(), scale: a.person.root.scale.x, scene: s.camp.root.children.length }); };
  window.page(''); window.when(0, false);
})();
