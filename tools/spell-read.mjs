/**
 * Looks for what breaks the spell in the numbers spell.mjs wrote: a line a fault, worst first within its kind.
 *   node tools/spell-read.mjs NAME.jsonl nav.mjs 7
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const turn = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
const flat = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);

export function read(rows, nav, map, fps) {
  nav.buildIsland(map, nav.sizeFor(rows[0].people.length));
  const found = new Map();
  const say = (kind, size, t, text) => { const list = found.get(kind) ?? []; list.push({ size, t, text }); found.set(kind, list); };
  const dt = 1 / fps;
  for (let i = 1; i < rows.length; i++) {
    const [a, b] = [rows[i - 1], rows[i]];
    if (b.t <= a.t && b.phase === 'play') continue;
    if (b.took > 60 && b.took > 2.5 * a.took) say('slow frame', b.took, b.t, `${b.took} ms${b.programs > a.programs ? `, ${b.programs - a.programs} new programs` : ''}${b.textures > a.textures ? `, ${b.textures - a.textures} new textures` : ''}`);
    if (nav.walled(...b.cam, 0.02)) say('camera in a wall', 1, b.t, b.cam.join(' '));
    const step = Math.hypot(...b.cam.map((v, k) => v - a.cam[k]));
    if (step > 14 * dt && step > 1) say('camera jumps', step, b.t, `${step.toFixed(2)} m`);
    b.people.forEach((p, k) => {
      const q = a.people[k];
      if (!p.shown || !p.see || p.see > 28) return;
      const who = `${p.role === 'k' ? 'killer' : `person ${k}`} ${p.see.toFixed(0)} m off, ${p.status}${p.pose ? ` pose ${p.pose}` : ''}`;
      if (!q.shown && q.status === p.status && p.see < 25) say('person appears', 25 - p.see, b.t, `${who}, ${q.hiding >= 0 ? 'out of hiding' : 'from nowhere'}`);
      if (!q.shown) return;
      const moved = Math.hypot(...p.at.map((v, n) => v - q.at[n]));
      if (moved > 12 * dt && moved > 0.7) say('person jumps', moved, b.t, `${who}, ${moved.toFixed(2)} m`);
      const loose = p.limp > 0 || p.status !== 'up' || p.hiding >= 0 || p.held >= 0;
      if (loose) return;
      const spun = Math.abs(turn(q.yaw, p.yaw)) / dt;
      if (spun > 9 && p.speed < 1) say('spins on the spot', spun, b.t, `${who}, ${spun.toFixed(1)} rad/s`);
      if (nav.walled(p.at[0], p.at[1] + 0.9, p.at[2], 0)) say('person in a wall', 1, b.t, `${who} at ${p.at.join(' ')}`);
      if (nav.walled(...p.head, 0)) say('head in a wall', 1, b.t, who);
      if (p.ground && p.pose === 0) {
        const floor = nav.floorAt(p.p[0], p.p[2], p.p[1] + 0.4, 0.2).y;
        if (floor > -0.2) {
          const low = Math.min(p.feet[0][1], p.feet[1][1]) - floor;
          if (low > 0.32 && p.speed < 6) say('feet in the air', low, b.t, `${who}, ${low.toFixed(2)} m`);
          if (low < -0.12) say('feet in the ground', -low, b.t, `${who}, ${low.toFixed(2)} m`);
        }
        // The lower foot carries the weight, and must stay where it is.
        const k = p.feet[0][1] < p.feet[1][1] ? 0 : 1;
        const slid = flat(p.feet[k], q.feet[k]);
        if ((q.feet[0][1] < q.feet[1][1] ? 0 : 1) === k && slid > 0.09 && p.see < 15) say('foot slides', slid, b.t, `${who}, ${(slid * 100).toFixed(0)} cm in a frame at ${p.speed.toFixed(1)} m/s`);
      }
      b.people.forEach((o, n) => { if (n > k && o.shown && o.status === 'up' && !(o.limp > 0) && o.hiding < 0 && flat(o.at, p.at) < 0.42 && Math.abs(o.at[1] - p.at[1]) < 1) say('bodies in each other', 1 - flat(o.at, p.at), b.t, `${who} and ${n}, ${flat(o.at, p.at).toFixed(2)} m apart`); });
      if (k !== b.me && Math.hypot(...p.head.map((v, n) => v - b.cam[n])) < 0.55) say('camera in a head', 1, b.t, who);
    });
    for (const kind of ['items', 'props']) b[kind].forEach((o, k) => {
      const q = kind === 'items' ? a.items[k] : undefined;
      if (!o.shown || !o.see || o.see > 25) return;
      if (q && !q.shown) say('thing appears', 25 - o.see, b.t, `${o.kind} ${o.see.toFixed(0)} m off`);
      if (q && q.shown && q.holder === o.holder && o.holder === -1) { const m = Math.hypot(...o.at.map((v, n) => v - q.at[n])); if (m > 20 * dt) say('thing jumps', m, b.t, `${o.kind} ${m.toFixed(1)} m`); }
    });
    a.items.forEach((q, k) => { const o = b.items[k]; if (q.shown && q.see && q.see < 25 && !o.shown && q.holder === -1) say('thing vanishes', 25 - q.see, b.t, `${q.kind} ${q.see.toFixed(0)} m off`); });
    for (const o of b.beasts) {
      const q = a.beasts.find((c) => c.id === o.id);
      if (!q || o.see > 18) continue;
      const m = Math.hypot(...o.at.map((v, n) => v - q.at[n]));
      if (m > 14 * dt) say('animal jumps', m, b.t, `${o.kind} ${o.state} ${m.toFixed(1)} m`);
      const spun = Math.abs(turn(q.yaw, o.yaw)) / dt;
      if (spun > 9 && m / dt < 0.5) say('animal spins', spun, b.t, `${o.kind} ${o.state} ${spun.toFixed(0)} rad/s`);
    }
  }
  bots(rows, nav, fps, say);
  return [...found].sort((x, y) => y[1].length - x[1].length).map(([kind, list]) => {
    const worst = [...list].sort((x, y) => y.size - x.size).slice(0, 5);
    return `${kind}: ${list.length} frames\n${worst.map((f) => `    ${f.t.toFixed(1)}  ${f.text}`).join('\n')}`;
  });
}

/** What people never do: stand with the nose to a wall, all look the same way, walk in step, or keep dead still. */
function bots(rows, nav, fps, say) {
  const since = new Map();
  const hold = (key, on, i, long, tell) => {
    if (!on) return since.delete(key);
    if (!since.has(key)) since.set(key, i);
    if (i - since.get(key) === Math.round(long * fps)) tell();
  };
  rows.forEach((r, i) => {
    const seen = r.people.map((p, k) => ({ ...p, k })).filter((p) => p.shown && p.see && p.see < 25 && p.status === 'up' && !(p.limp > 0) && p.hiding < 0 && p.k !== r.me);
    for (let k = 0; k < r.people.length; k++) {
      const p = seen.find((o) => o.k === k);
      const nose = p && p.speed < 0.3 && nav.walled(p.at[0] + Math.sin(p.yaw) * 0.6, p.at[1] + 1.2, p.at[2] + Math.cos(p.yaw) * 0.6, 0.1);
      hold(`wall ${k}`, nose, i, 1.5, () => say('stares at a wall', 1, r.t, `${p.role === 'k' ? 'killer' : `person ${k}`} ${p.see.toFixed(0)} m off`));
      hold(`still ${k}`, p && p.speed < 0.1 && !p.emote, i, 5, () => say('stands still for 5 s', 1, r.t, `${p.role === 'k' ? 'killer' : `person ${k}`} ${p.see.toFixed(0)} m off`));
      for (const o of seen) if (p && o.k > k) hold(`pair ${k} ${o.k}`, p.speed > 1 && o.speed > 1 && Math.abs(p.speed - o.speed) < 0.15 && Math.abs(turn(p.yaw, o.yaw)) < 0.12 && flat(p.at, o.at) < 4, i, 2.5, () => say('walk side by side the same way', 1, r.t, `${k} and ${o.k}`));
    }
    hold('same', seen.length > 2 && seen.every((p) => p.speed < 0.3 && Math.abs(turn(p.yaw, seen[0].yaw)) < 0.3), i, 2, () => say('all look the same way', 1, r.t, `${seen.length} people`));
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [file, nav, map, fps = '15'] = process.argv.slice(2);
  console.log(read(readFileSync(file, 'utf8').trim().split('\n').map((l) => JSON.parse(l)), await import(resolve(nav)), Number(map), Number(fps)).join('\n'));
}
