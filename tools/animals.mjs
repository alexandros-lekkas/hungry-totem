/** Scenes of the animals, for fauna.mjs, which also films them. */
const help = `
  const c = window.game().view.creatures, me = t.world().players[0];
  const land = (x, z) => Math.max(0, window.game().land(x, z));
  const all = (kind) => c.animals.filter((a) => a.kind === kind);
  // Everyone else far away.
  t.world().players.slice(1).forEach((p, i) => t.put(p, 300 + i * 2, 300));
  t.world().killerWait = 600;
  me.pose = 0;
  c.dread = 0;
  const near = (kind, p) => all(kind).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z));
  /** The one with the most of its kind around it, in the open. */
  const crowd = (kind, r) => all(kind).map((a) => [a, all(kind).filter((b) => Math.hypot(a.x - b.x, a.z - b.z) < r).length - window.game().decor.filter((d) => Math.hypot(a.x - d.x, a.z - d.z) < 3).length * 1.2]).sort((a, b) => b[1] - a[1])[0][0];
  /** Camera at a height above the thing itself. */
  // The first look finds an angle with nothing in the way, and later ones keep it.
  let looked = false, turned = 0;
  const cam = (a, away, angle, up, at = 0.2, fov = 40) => {
    show(a, away, angle + turned, up, at, fov);
    if (looked) return;
    looked = true;
    fauna.run(0.1);
    turned = (free(a, away, up, at, angle) ?? angle) - angle;
    show(a, away, angle + turned, up, at, fov);
  };
  const show = (a, away, angle, up, at, fov) => { window.game().view.still = { from: [a.x + Math.sin(angle) * away, Math.max(a.y + up, land(a.x + Math.sin(angle) * away, a.z + Math.cos(angle) * away) + 0.3), a.z + Math.cos(angle) * away], to: [a.x, a.y + at, a.z], fov }; };
  /** You, some way off towards an angle. */
  const stand = (a, away, angle, more = {}) => t.put(me, a.x + Math.sin(angle) * away, a.z + Math.cos(angle) * away, angle + Math.PI, more);
  /** Whether a plant or rock stands close to the line from there to here. */
  const blocked = (a, x, z) => window.game().decor.some((d) => {
    const wide = { reeds: 0.55, fern: 0.9, flower: 0.9, bush: 1, boulder: 1.5, jungle: 1.5, tree: 0.8, palm: 0.5 }[d.kind] ?? 0.6;
    const [ux, uz] = [x - a.x, z - a.z], long = Math.hypot(ux, uz);
    const t = Math.max(0.12, Math.min(1.1, ((d.x - a.x) * ux + (d.z - a.z) * uz) / long / long));
    return Math.hypot(d.x - a.x - ux * t, d.z - a.z - uz * t) < wide * (d.scale ?? 1);
  });
  /** An angle to look at something from, with nothing in between. */
  const free = (a, away, up, at = 0, first = 0) => {
    for (let i = 0; i < 16; i++) {
      const w = first + (i % 2 ? -1 : 1) * Math.ceil(i / 2) * 0.39, [x, z] = [a.x + Math.sin(w) * away, a.z + Math.cos(w) * away];
      if (blocked(a, x, z)) continue;
      if (fauna.sees([x, Math.max(a.y + up, land(x, z) + 0.3), z], [a.x, a.y + at, a.z])) return w;
    }
  };
  const near2 = (a) => all(a.kind).filter((b) => Math.hypot(a.x - b.x, a.z - b.z) < 25);
  const seaward = (a) => Math.atan2(a.x, a.z);
  /** You walk along a line past or up to something: from a distance and angle, for so many metres, at a speed. */
  const go = (a, away, angle, turn, speed, stop = 99, more = {}) => {
    let [x, z] = [a.x + Math.sin(angle) * away, a.z + Math.cos(angle) * away];
    const way = angle + Math.PI + turn;
    const y = more.y;
    let left = stop;
    const step = () => {
      const on = left > 0;
      if (on) { x += Math.sin(way) * speed / 60; z += Math.cos(way) * speed / 60; left -= speed / 60; }
      t.put(me, x, z, way, { ...more, y: y ?? land(x, z), speed: on ? speed : 0, vx: on ? Math.sin(way) * speed : 0, vz: on ? Math.cos(way) * speed : 0 });
    };
    step();
    return setInterval(step, 16);
  };
  const killer = () => t.sim().killer;
  me.lantern = false;
`;
/** What to do first, how long to wait, and how many seconds to film. */
const scene = (body, wait = 1500, film = undefined, role = 'survivor') => [role, `(() => { ${help} ${body} })()`, wait, false, film];

export const ANIMALS = {
  crabs: scene('const a = crowd("crab", 6); const s = seaward(a); stand(a, 5.2, s + 2.6); cam(a, 3.2, s + 2.9, 1.2);', 1800),
  'crab-box': scene('const a = crowd("crab", 6); const s = seaward(a); Object.assign(a, a.home, { deep: 0 }); a.become("idle", 9); cam(a, 3, s + 2.75, 0.8, 0.3, 50); go(a, 6, s + 2.25, 0, 3, 4.4);', 60, 5),
  'crab-bolt': scene('const a = crowd("crab", 6); const s = seaward(a); Object.assign(a, a.home, { deep: 0 }); a.become("idle", 9); const eye = () => { cam(a, 3.2, s + 3.2, 1.1, 0.2, 50); setTimeout(eye, 16); }; eye(); go(a, 10, s + 2.6, 0.1, 6.5, 7.5);', 60, 4.5),
  'crab-lantern': scene('const a = crowd("crab", 6); const s = seaward(a); Object.assign(a, a.home, { deep: 0 }); a.become("idle", 9); me.lantern = true; cam(a, 2.6, s + 3.0, 0.7, 0.28, 46); stand(a, 2.9, s + 2.5);', 900, 3),
  bats: scene('const o = c.roosts.map((r) => [r, t.open(r.x, r.z, 3)]).sort((p, q) => Math.hypot(p[0].x - p[1].x, p[0].z - p[1].z) - Math.hypot(q[0].x - q[1].x, q[0].z - q[1].z))[0]; const [r, p] = o; const w = Math.atan2(r.x - p.x, r.z - p.z); c.hush = 99; go(p, 7, w + Math.PI, 0, 5.5, 5); t.aim(w, -0.12); setTimeout(() => c.burst(r, me), 450);', 60, 4.5),
  owl: scene('const a = all("owl").filter((o) => o.y - land(o.x, o.z) < 3.4)[0]; stand(a, 5, 0.9); cam(a, 2.6, 0.6, 0.5, 0.35);', 1600),
  'owl-roof': scene('const a = all("owl").filter((o) => o.y - land(o.x, o.z) > 4)[0]; stand(a, 9, a.yaw + 0.5); cam(a, 4, a.yaw + 0.4, 0.5, 0.35, 40);', 1600),
  'owl-turns': scene('const a = all("owl").filter((o) => o.y - land(o.x, o.z) < 3.4)[0]; cam(a, 2.4, a.yaw, 0.35, 0.38); let k = -2.4; const round = () => { stand(a, 6, a.yaw + k); k += 0.028; k < 4.4 && setTimeout(round, 16); }; round();', 500, 4.5),
  'owl-moods': scene('const a = all("owl").filter((o) => o.y - land(o.x, o.z) < 3.4)[0]; const w = a.yaw + 0.3; cam(a, 2.3, w, 0.3, 0.4); stand(a, 5, w + 0.5); setTimeout(() => { me.lantern = true; }, 900); setTimeout(() => { me.lantern = false; go(a, 8, w + 0.9, 0.5, 6.5, 8); }, 2600); setTimeout(() => { t.world().killerWait = 0; stand(a, 5, w + 0.4); t.put(killer(), a.x + 15, a.z); }, 5200); setTimeout(() => t.put(killer(), 300, 300), 7600);', 300, 9),
  parrot: scene('const a = all("parrot")[0] ?? all("owl")[1]; stand(a, 7, a.yaw + 0.5); cam(a, 2.3, a.yaw + 0.45, 0.4, 0.33);', 1500),
  'parrot-copies': scene('const a = all("parrot")[0] ?? all("owl")[1]; const w = a.yaw + 0.3; const up = { pose: 0 }; cam(a, 3, w - 0.3, 0.3, 0.3); const id = go(a, 7, w + 0.6, 1.6, 4, 5); setTimeout(() => { clearInterval(id); stand(a, 6, w, { pose: 6 }); }, 1900); setTimeout(() => stand(a, 6, w, up), 3100); const jump = () => { stand(a, 6, w, { grounded: false, vy: 3 }); setTimeout(() => stand(a, 6, w), 200); }; setTimeout(jump, 3700); setTimeout(jump, 4600);', 300, 5.5),
  frogs: scene('const a = crowd("frog", 5); a.yaw = 2.2; stand(a, 4.5, 2.4); cam(a, 2, 2.1, 0.75, 0.12);', 1500),
  'frog-hop': scene('const a = crowd("frog", 5); a.speed = 0; a.wait = 9; a.t = 0; cam(a, 3.4, 2.1, 1.1, 0.2); fauna.run(0.15); const w = free(a, 3.4, 1.1, 0.2, 2.1) ?? 2.1; cam(a, 3.4, w, 1.1, 0.2); a.become("idle", 9); go(a, 5, w + 0.6, 0, 3, 4);', 60, 4),
  'frog-hush': scene('const a = crowd("frog", 5); a.become("idle", 30); cam(a, 1.9, 2.1, 0.55, 0.13); fauna.run(0.15); const w = free(a, 1.9, 0.55, 0.13, 2.1) ?? 2.1; cam(a, 1.9, w, 0.55, 0.13); a.become("idle", 30); stand(a, 4.5, w + 0.3); me.lantern = true; setTimeout(() => { t.world().killerWait = 0; t.put(killer(), a.x + 15, a.z); }, 2800);', 900, 5),
  dragonflies: scene('let a, w; const first = near("dragonfly", window.game().places.find((p) => p.name === "Swamp") ?? me)[0]; cam(first.home, 4, 1, 1); fauna.run(0.15); for (const o of near2(first).filter((o) => all("dragonfly").filter((q) => Math.hypot(q.x - o.x, q.z - o.z) < 7).length > 1)) if ((w = free(o.home, 3.2, 0.3)) !== undefined) { a = o.home; break; } cam(a, 3.2, w, 0.3, 0); stand(a, 4.4, w + 0.5);', 1400, 5),
  // The pier from the beach, as somebody comes with a part: nobody there, then a friend walks out on it.
  'pier-asleep': scene('const far = window.game().pier(-200); t.put(me, far.x, far.z, 0); fauna.run(48); const g = window.game(), a = g.pier(-12, 1), b = g.pier(12); const y = land(a.x, a.z); t.put(me, a.x, a.z, 0); window.game().view.still = { from: [a.x, y + 2.2, a.z], to: [b.x, 4, b.z], fov: 60 };', 1500),
  'pier-far': scene('const far = window.game().pier(-200); t.put(me, far.x, far.z, 0); fauna.run(48); const g = window.game(), a = g.pier(-24, 0), b = g.pier(12); const y = land(a.x, a.z); t.put(me, a.x, a.z, 0); window.game().view.still = { from: [a.x, y + 2.2, a.z], to: [b.x, 5, b.z], fov: 60 }; const q = t.world().players[1]; let out = -4; setInterval(() => { out = Math.min(20, out + 3 / 60); const p = g.pier(out); t.put(q, p.x, p.z, 0, { y: 1.2, speed: out < 20 ? 3 : 0, pose: 0, status: "up" }); }, 16);', 1200, 9),
  'pier-gulls': scene('const far = window.game().pier(-200); t.put(me, far.x, far.z, 0); fauna.run(48); const g = window.game(), a = g.pier(-12, 1), b = g.pier(12); const y = land(a.x, a.z); t.put(me, a.x, a.z, 0); window.game().view.still = { from: [a.x, y + 2.2, a.z], to: [b.x, 5, b.z], fov: 60 }; const q = t.world().players[1]; let out = -4; setInterval(() => { out = Math.min(20, out + 3 / 60); const p = g.pier(out); t.put(q, p.x, p.z, 0, { y: 1.2, speed: out < 20 ? 3 : 0, pose: 0, status: "up" }); }, 16);', 1200, 9),
  'pier-near': scene('const far = window.game().pier(-200); t.put(me, far.x, far.z, 0); fauna.run(48); const g = window.game(); let out = -5; const step = () => { out += 3 / 60; const p = g.pier(out), e = g.pier(out - 4, 0.6), to = g.pier(out + 6); t.put(me, p.x, p.z, 0, { y: 1.2, speed: 3 }); window.game().view.still = { from: [e.x, 3.2, e.z], to: [to.x, 3, to.z], fov: 65 }; }; step(); setInterval(step, 16);', 900, 6),
  'pier-creep': scene('const far = window.game().pier(-200); t.put(me, far.x, far.z, 0); fauna.run(48); const g = window.game(); let out = -4; const step = () => { out += 1.6 / 60; const p = g.pier(out), e = g.pier(out - 2.5, 0.3), to = g.pier(out + 6); t.put(me, p.x, p.z, 0, { y: 1.2, speed: 1.6, pose: 6 }); window.game().view.still = { from: [e.x, 2.6, e.z], to: [to.x, 1.9, to.z], fov: 65 }; }; step(); setInterval(step, 16);', 900, 6),
  gulls: scene('const a = near("gull", t.place("dock")).filter((g) => g.home.y > 1.6)[0]; stand(a, 9, a.yaw); cam(a, 2.6, a.yaw + 0.7, 0.5, 0.2);', 1500),
  'gull-flies': scene('const a = near("gull", t.place("dock")).filter((g) => g.home.y > 1.6)[0]; Object.assign(a, a.home); a.become("idle"); const w = a.yaw + 0.9; cam(a, 5, w, 0.6, 0.7, 50); go(a, 9, w + 2.5, 0.1, 3, 7.4, { y: 1.2 });', 300, 6),
  rats: scene('const len = (a) => Math.hypot(a.from.x - a.to.x, a.from.z - a.to.z); const a = all("rat").sort((p, q) => len(q) - len(p))[0]; Object.assign(a, { speed: 0.35, way: 1 }); a.become("sniff", 2); const m = { x: a.from.x * 0.5 + a.to.x * 0.5, z: a.from.z * 0.5 + a.to.z * 0.5, y: a.from.y }; const p = t.places().slice().sort((p, q) => Math.hypot(p.x - m.x, p.z - m.z) - Math.hypot(q.x - m.x, q.z - m.z))[0]; const w = Math.atan2(p.x - m.x, p.z - m.z); const at = { x: a.from.x * 0.65 + a.to.x * 0.35, z: a.from.z * 0.65 + a.to.z * 0.35, y: a.from.y }; stand(m, 9, w, { y: a.from.y }); cam(at, 2.2, w + 0.2, 0.9, 0.12, 50); setTimeout(() => stand(at, 4.4, w + 0.6, { y: a.from.y }), 700); setTimeout(() => { me.lantern = true; }, 2300);', 300, 5),
  monkey: scene('let a, w; const pick = all("monkey").sort((p, q) => c.holds[q.way].next.length - c.holds[p.way].next.length)[0]; stand(pick, 6, 0); window.game().view.still = { from: [pick.x, land(pick.x, pick.z) + 2, pick.z + 6], to: [pick.x, pick.y, pick.z], fov: 60 }; fauna.run(0.15); const eye = (h, w) => { const [x, z] = [h.x + Math.sin(w) * 8, h.z + Math.cos(w) * 8]; return [x, land(x, z) + 1.7, z]; }; for (const m of near2(pick)) { const h = c.holds[m.way]; for (const n of h.next) { const k = c.holds[n]; for (let i = 0; i < 12 && !a; i++) { const e = eye({ x: (h.x + k.x) / 2, z: (h.z + k.z) / 2 }, i * 0.52); if (fauna.sees(e, [m.x, m.y + 0.3, m.z]) && fauna.sees(e, [k.x, k.y - k.long - 0.6, k.z])) [a, w] = [m, e]; } } if (a) break; } a.become("idle", 1.2); t.put(me, w[0], w[2], Math.atan2(a.x - w[0], a.z - w[2])); const look = () => { window.game().view.still = { from: w, to: [a.x, a.y + 0.6, a.z], fov: 114 * Math.atan(1.5 / Math.hypot(a.x - w[0], a.y - w[1], a.z - w[2])) }; setTimeout(look, 16); }; look();', 600, 6),
  fish: scene('const f = all("fish")[0]; const pier = window.game().pier; const p = pier(20, 0.4), q = pier(19, 6.5), e = pier(13, 5); t.put(me, p.x, p.z, Math.atan2(q.x - p.x, q.z - p.z), { y: 1.2 }); f.become("idle", 0.3); const wait = setInterval(() => { if (f.state === "idle" && f.t > 0.29) { f.from.set(q.x, -0.25, q.z); const to = pier(20.5, 7.5); f.to.set(to.x, -0.25, to.z); f.yaw = Math.atan2(to.x - q.x, to.z - q.z); f.speed = 1.5; c.marks.ripple(q.x, q.z, 1.1, 40.6); f.become("hop", 1.15); clearInterval(wait); } }, 5); window.game().view.still = { from: [e.x, 1.7, e.z], to: [q.x, 0.8, q.z], fov: 46 };', 200, 2.6),
  fishes: scene('const g = window.game(); const m = g.long * 0.66; const e = g.pier(m - 1, 2.4), q = g.pier(m + 1, 7); const p = g.pier(4); t.put(me, p.x, p.z, 0, { y: 1.2 }); g.view.still = { from: [e.x, 4.2, e.z], to: [q.x, 0, q.z], fov: 55 };', 900, 5),
  'fp-fireflies': scene('const s = c.motes.spots, k = c.motes.kinds; const list = []; for (let i = 0; i < k.length / 3; i++) if (k[i * 3] === 0) list.push({ x: s[i * 4], z: s[i * 4 + 2] }); const a = list.map((p) => [p, list.filter((q) => Math.hypot(p.x - q.x, p.z - q.z) < 6).length - window.game().decor.filter((d) => Math.hypot(d.x - p.x, d.z - p.z) < 9).length * 0.35]).sort((p, q) => q[1] - p[1])[0][0]; let [w, room] = [0, -1]; for (let v = 0; v < 6.28; v += 0.2) { let m = 9; for (const d of window.game().decor) { const [x, z] = [d.x - a.x, d.z - a.z]; const f = -(x * Math.sin(v) + z * Math.cos(v)); if (f > -3 && f < 10) m = Math.min(m, Math.abs(x * Math.cos(v) - z * Math.sin(v))); } if (m > room) [room, w] = [m, v]; } t.aim(w, 0); go(a, 9, w + Math.PI, 0, 4, 9); setTimeout(() => { t.world().killerWait = 0; t.put(killer(), a.x - Math.sin(w) * 18, a.z - Math.cos(w) * 18); }, 5200);', 1000, 6),
  'fp-eyes': scene('const s = c.motes.spots, k = c.motes.kinds; const list = []; for (let i = 0; i < k.length / 3; i++) if (k[i * 3] === 1) list.push({ x: s[i * 4], z: s[i * 4 + 2] }); const a = list.map((p) => [p, list.filter((q) => Math.hypot(p.x - q.x, p.z - q.z) < 14).length * 3 - window.game().decor.filter((d) => Math.hypot(d.x - p.x, d.z - p.z) < 10).length * 0.4]).sort((p, q) => q[1] - p[1])[0][0]; const o = t.open(a.x, a.z, 2.5); const w = Math.atan2(a.x - o.x, a.z - o.z); t.aim(w, 0.02); go(a, 17, w + Math.PI, 0, 3, 14);', 200, 5),
  moths: scene('const l = window.game().decor.find((d) => d.kind === "lamp"); const p = { x: l.x, y: l.y + 2.4, z: l.z }; stand(p, 4, l.turn); cam(p, 3, l.turn + 0.6, 0, 0.1);', 1500),
};
