/** Finds a clear place for a scene. Runs in the page. */
export const stage = () => {
  const g = window.game();
  /** Flat, open ground with trees behind it and the moon there if it can be. `at(side, near)`: to the right in the picture, and towards the camera. `run`: this far clear to both sides. */
  window.stage = ({ room = 3, away = 8, run = 0, wide = 0.62, fire = true, face = 0.55, free, turns = false }) => {
    const { land, decor, isle } = g, trees = decor.filter((d) => ['jungle', 'tree', 'palm', 'dead'].includes(d.kind)), camp = t.place('camp');
    // Every plant that is drawn, the undergrowth too, which the rules know nothing of.
    const kept = new Set(['shroom', 'bones', 'note', 'blades', 'bonfire', 'suitcase']);
    const tall = g.view.land.crowds.flatMap((c) => (kept.has(c.kind) ? [] : c.list.map((o) => ({ x: o.x, z: o.z, big: (o.scale ?? 1), kind: c.kind })))).concat(decor.filter((d) => !kept.has(d.kind)));
    // How far its leaves reach from where it stands.
    const REACH = { flower: 1.4, thick: 1.3, bush: 1.3, fern: 0.9, blades: 0.6, reeds: 0.6, giant: 1.6 };
    for (const d of tall) d.reach = (REACH[d.kind] ?? 0.7) * (d.big ?? d.scale ?? 1);
    let best, most = -1e9;
    for (let i = 0; i < 5200; i++) {
      const r = Math.sqrt((i * 0.618034) % 1) * 95, x = Math.sin(i * 2.39996) * r, z = Math.cos(i * 2.39996) * r, h = land(x, z);
      if (h < 0.9 || (!fire && Math.hypot(camp.x - x, camp.z - z) < 24) || isle.SPOTS.some((s) => Math.hypot(s.x - x, s.z - z) < 13) || decor.some((d) => Math.hypot(d.x - x, d.z - z) < room)) continue;
      for (const off of turns ? [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2, 1.7, -1.7, 2.3, -2.3, 3] : [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2]) {
        const a = face + off, at = (side, near) => ({ x: x + Math.sin(a) * near + Math.cos(a) * side, z: z + Math.cos(a) * near - Math.sin(a) * side });
        const flat = (o, by) => Math.abs(land(o.x, o.z) - h) < by;
        if (![[-3, 0], [3, 0], [0, 3], [0, -3], [-2, 3], [2, 3]].every(([p, q]) => flat(at(p, q), 0.3)) || !flat(at(0, away), 0.8)) continue;
        const l = at(0, away), m = at(-2, 1), n = at(2, 1), e = at(0, away - 2);
        if (!crew.clear(x, z, l.x, l.z, 1.6)) continue;
        // Nothing tall between us and them, all across the picture. `wide`: metres to each side for each metre away.
        let hidden = 0;
        for (const d of tall) {
          const dx = d.x - x, dz = d.z - z; if (dx * dx + dz * dz > (away + 4) ** 2) continue;
          const near = dx * Math.sin(a) + dz * Math.cos(a), across = dx * Math.cos(a) - dz * Math.sin(a), side = Math.abs(across), deep = away - near;
          // `free: [left, right, behind]`: no leaf at all reaches in there, nor between there and the lens.
          if (free) {
            const k = d.reach, low = d.kind === 'blades' || d.kind === 'fern', edge = Math.max(0.6, deep) * wide + k;
            if (near > free[2] - k && near < 1 + k && across > free[0] - k && across < free[1] + k) hidden += low ? 1.5 : 8;
            else if (near >= 1 + k && deep > -k && across > -edge && across < edge) hidden += low && near < 3 ? 1.5 : 8;
            continue;
          }
          // Before them, and anywhere right at the lens. Beside and just behind them nothing may grow through what stands there.
          if (deep > -1 && side < deep * wide + 1.2 && near > 0.9) hidden += 3; else if (Math.abs(near) < 1.3 && side < Math.max(room, run)) hidden += 2;
        }
        if (best && 16 - Math.abs(off) * (turns ? 1 : 3) - hidden < most) continue;
        if (run) { const [p, q] = [at(-run - 1.5, 0), at(run, 0)]; if (!crew.clear(p.x, p.z, q.x, q.z, 1.9)) continue; let last = h, ok = true; for (const w of [1, -1]) { last = h; for (let s = 1; ok && s <= run + 1; s++) { const v = land(at(w * s, 0).x, at(w * s, 0).z); ok = Math.abs(v - last) < 0.3 && v > 0.5; last = v; } } if (!ok) continue; }
        const green = trees.filter((d) => { const b = -((d.x - x) * Math.sin(a) + (d.z - z) * Math.cos(a)), s = Math.abs((d.x - x) * Math.cos(a) - (d.z - z) * Math.sin(a)); return b > 3 && b < 24 && s < 6 + b * 0.5; }).length;
        const score = Math.min(16, green) - Math.abs(off) * (turns ? 1 : 3) - hidden;
        if (score > most) { most = score; best = { x, z, a, green, run, hidden, at, see: (side, near, up) => { const o = at(side, near); return [o.x, Math.max(h + up, land(o.x, o.z) + 0.35), o.z]; } }; }
      }
    }
    if (!best) { if (run) return undefined; throw new Error('no stage'); }
    return best;
  };
};
