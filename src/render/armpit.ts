/**
 * Keeps arms and body apart. Arms hang close to the body while a person is sculpted, and clay that touches melts into
 * one skin, which hangs between arm and ribs like a web once the arm goes up. So a narrow slot is left between them from
 * the armpit down, before there are any triangles, and both sides close by themselves.
 */
import type { Mould } from './mould';
import type { Frame, Part } from './outfits';
import { cos, sin } from '../sim/exact';
import { cut, type Shape, type V } from './sculpt';

const { abs, hypot, max, min } = Math;
const smooth = (from: number, to: number, x: number) => { const u = max(0, min(1, (x - from) / (to - from))); return u * u * (3 - 2 * u); };
const N = 40;
/** How far down the arm it goes: 1 is the elbow, 2 the hand. */
const LOW = 1.7;
/** Wide enough for the grid to see. */
const GAP = 0.018;
/** How little light the darkest place of a body gets, 0 to 1. */
const DARKEST = 0.5;
/** How much deeper the inner side of bare arms is. Legs half as much. */
const INSIDE = 0.36;

export function apart(parts: Part[], f: Frame, all: Shape): Shape[] {
  const [a, b, c] = [f.shoulder, f.elbow, f.hand];
  const long = hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const line = (t: number): V => {
    const [p, q, u] = t < 1 ? [a, b, t] : [b, c, t - 1];
    return [p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u, p[2] + (q[2] - p[2]) * u];
  };
  /** Towards the body and away from it, straight across the arm. */
  const across = (t: number): V => {
    const [p, q] = t < 1 ? [a, b] : [b, c];
    const l = hypot(q[0] - p[0], q[1] - p[1]);
    return [(q[1] - p[1]) / l, -(q[0] - p[0]) / l, 0];
  };
  // The arm's own roundness, read off its free side: how thick it is, and how far its middle lies beside the bone.
  const thick: number[] = [];
  const beside: number[] = [];
  const ahead: number[] = [];
  for (let i = 0; i <= N; i++) {
    const t = (i / N) * LOW;
    const [p, w] = [line(t), across(t)];
    // From outside inwards: a sleeve is hollow, and there is air between it and the arm.
    const way = (x: number, z: number) => { let d = 0.24; while (d > 0 && all(p[0] - w[0] * x * d, p[1] - w[1] * x * d, p[2] + z * d) > 0) d -= 0.002; return d; };
    const out = way(1, 0);
    const [front, back] = [way(0.5, 0.866), way(0.5, -0.866)];
    const slant = (front + back) / 2;
    const fore = max(-0.03, min(0.03, (front - back) / 1.732));
    ahead.push(fore);
    const off = max(-0.03, min(0.03, 2 * (out - slant)));
    beside.push(off);
    // Cuffs are no circles: the widest place counts, or the slot would bite into the sleeve.
    let wide = out - off;
    for (const angle of [0.5, 1.05, 1.4, 1.65]) for (const z of [1, -1]) {
      const [x, y] = [cos(angle), z * sin(angle)];
      const d = way(x, y);
      const r = hypot(d * x - off, d * y - fore);
      if (r < out - off + 0.022) wide = max(wide, r);
    }
    thick.push(wide);
  }
  // Below a cuff it narrows slowly, or the body would touch the cuff from below.
  thick.splice(0, N + 1, ...thick.map((_, i) => max(...thick.map((v, j) => v - 0.4 * max(0, abs(i - j) - 4) * (LOW / N) * long))));
  for (const list of [thick, beside, ahead]) for (let k = 0; k < 6; k++) list.forEach((_, i) => { list[i] = (list[max(0, i - 1)] + list[i] * 2 + list[min(N, i + 1)]) / 4; });
  // Short thick arms leave the body higher up, or half the sleeve would stay behind.
  const top = min(0.32, (thick[2] * 0.9) / long);

  const at = (list: number[], t: number) => { const u = min(N - 1e-6, (t / LOW) * N); const i = u | 0; return list[i] + (list[i + 1] - list[i]) * (u - i); };
  const place = (x: number, y: number, z: number): [t: number, r: number, inner: number] => {
    let [best, near, r, inner] = [0, 9, 9, 0];
    for (const [p, q, from] of [[a, b, 0], [b, c, 1]] as const) {
      const d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
      const u = max(0, min(1, ((x - p[0]) * d[0] + (y - p[1]) * d[1] + (z - p[2]) * d[2]) / (d[0] ** 2 + d[1] ** 2 + d[2] ** 2)));
      const off = [x - p[0] - d[0] * u, y - p[1] - d[1] * u, z - p[2] - d[2] * u];
      const l = hypot(off[0], off[1], off[2]);
      if (l >= near) continue;
      const w = across(from + 0.5);
      const by = at(beside, min(LOW, from + u));
      [best, near, r, inner] = [from + u, l, hypot(off[0] + w[0] * by, off[1] + w[1] * by, off[2] - at(ahead, min(LOW, from + u))), off[0] * w[0] + off[1] * w[1] + by];
    }
    return [best, r, inner];
  };

  /** Where a part goes round the arm: sleeves are hollow, but have cloth on the free side too. All other cloth stays out of the arm. */
  const around = (part: Part): number[] => { const list = thick.map((_, i) => {
    const t = (i / N) * LOW;
    const [p, w] = [line(t), across(t)];
    // Cuffs end at a slant, so front and back count as well.
    for (const angle of [0, 1.05, -1.05, 1.4, -1.4]) {
      const [u, v] = [cos(angle), sin(angle)];
      for (let d = 0; d < (angle ? thick[i] + 0.01 : 0.2); d += 0.004) if (part.shape(p[0] - w[0] * d * u, p[1] - w[1] * d * u, p[2] + d * v) < 0) return 1;
    }
    return 0;
  });
    // Towards the body a cuff may hang a little lower, and there it must stay whole too.
    const last = list.lastIndexOf(1);
    for (let i = last + 1; last >= 0 && i <= min(N, last + 4); i++) {
      const t = (i / N) * LOW;
      const [p, w] = [line(t), across(t)];
      let cloth = false;
      for (const angle of [1.9, 2.5, 3.14, -2.5, -1.9]) for (let d = thick[i] * 0.45; d < thick[i] - 0.004; d += 0.004) cloth ||= part.shape(p[0] - w[0] * d * cos(angle), p[1] - w[1] * d * cos(angle), p[2] + d * sin(angle)) < 0;
      if (!cloth) break;
      list[i] = 1;
    }
    return list.map((_, i) => max(...list.slice(max(0, i - 1), i + 2)));
  };
  const sleeves = parts.filter((q) => q.stuff !== 'skin' && q.on !== 'head' && q.on !== 'legs').map(around);
  const sleeved = thick.map((_, i) => (sleeves.some((l) => l[i]) ? 1 : 0));
  // The same without watches and bracelets.
  const covered = thick.map((_, i) => (sleeves.some((l) => l[i] && l.indexOf(1) < N * 0.6) ? 1 : 0));
  return parts.map((part) => {
    if (part.on === 'head' || part.on === 'legs') return part.shape;
    // A watch or a glove has nothing to keep apart.
    let trunk = false;
    for (let y = f.waist - 0.1; y < f.neck; y += 0.01) for (const z of [0, 0.08, 0.13, 0.16, 0.2, -0.13]) trunk ||= part.shape(0, y, z) < 0.004;
    if (!trunk) return part.shape;
    const holds = around(part);
    // Skin gives way further than the cloth over it, or the two would lie in one place and flicker.
    const deep = part.stuff === 'skin' ? 0.014 : 0;
    const bare = part.stuff === 'skin' ? 0.007 : 0;
    const slot: Shape = (px, y, z) => {
      const x = abs(px);
      const [t, r, inner] = place(x, y, z);
      if (t >= LOW || r > 0.3) return 0.1;
      // All of it is taken from the body, where nobody sees it.
      // Bare arms are not quite round: any closer and it shaves their front and back, which shows as a seam.
      const s = at(thick, t) + GAP / 2 + 0.001 + 0.005 * at(sleeved, t) + bare * (1 - at(covered, t));
      const ring = at(holds, t) > 0.5 ? max(s - r - deep * at(sleeved, t), r - s - deep) - GAP / 2 : r - s - GAP / 2;
      // Closed at the armpit. A wide coat reaches round the arm in front and behind, and so does the slot.
      return max(ring, (top - t) * long, -(0.6 - 0.4 * smooth(0.6, 0.95, t)) * r - inner, (t - LOW + 0.05) * long);
    };
    const both = cut(part.shape, slot);
    return (x, y, z) => { const d = part.shape(x, y, z); return d > 0.03 || y > a[1] || y < c[1] - 0.05 ? d : both(x, y, z); };
  });
}

/**
 * The shade was worked out with hanging arms, so all that lies between arm and body is black. That shows as soon as the arm
 * goes up, so it is made lighter there. `f` is the finished frame and `m` a body that has its weights.
 */
export function airy(m: Mould, f: Frame): void {
  if (!m.skinIndex || !m.skinWeight) return;
  const [a, b, c] = [f.shoulder, f.elbow, f.hand];
  for (let i = 0; i < m.position.length / 3; i++) {
    const code = m.color[i * 4 + 3];
    const kind = Math.floor(code / 2);
    // Plain and glowing things keep no shade of their own (stuff.ts).
    if (kind < 1 || kind === 5) continue;
    // Nothing is quite black: necks behind a bag and soles come to light as well when somebody moves.
    let open = (code - kind * 2) / 1.875;
    open += 0.85 * max(0, DARKEST - open);
    m.color[i * 4 + 3] = kind * 2 + 1.875 * open;
    let [arm, head] = [0, 0];
    for (let k = 0; k < 4; k++) {
      const [bone, w] = [m.skinIndex[i * 4 + k], m.skinWeight[i * 4 + k]];
      if ((bone >= 3 && bone <= 6) || (bone >= 16 && bone <= 19)) arm += w;
      if (bone === 2 || bone === 14) head += w;
    }
    if (head > 0.5) continue;
    const [x, y, z] = [abs(m.position[i * 3]), m.position[i * 3 + 1], m.position[i * 3 + 2]];
    let [near, t, in_] = [9, 0, [0, 0]];
    for (const [p, q, from] of [[a, b, 0], [b, c, 1]] as const) {
      const d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
      const u = max(0, min(1, ((x - p[0]) * d[0] + (y - p[1]) * d[1] + (z - p[2]) * d[2]) / (d[0] ** 2 + d[1] ** 2 + d[2] ** 2)));
      const l = hypot(x - p[0] - d[0] * u, y - p[1] - d[1] * u, z - p[2] - d[2] * u);
      if (l < near) { const n = hypot(d[0], d[1]); [near, t, in_] = [l, from + u, [d[1] / n, -d[0] / n]]; }
    }
    const faces = (m.normal[i * 3] * (m.position[i * 3] < 0 ? -1 : 1) * in_[0] + m.normal[i * 3 + 1] * in_[1]) * (arm > 0.5 ? 1 : -1);
    const much = smooth(-0.5, 0.2, faces) * smooth(0.3, 0.2, near) * smooth(0, 0.12, t + (arm > 0.5 ? 0.12 : 0)) * smooth(2, 1.7, t);
    open += much * 0.85 * max(0, 0.72 - open);
    // Bare arms and legs are pale outside and deep and warm on the side that looks at the other one, as in the drawings.
    if (kind === 1) open *= 1 - INSIDE * (arm > 0.5 ? 1 : 0.5) * smooth(-0.15, 0.95, -m.normal[i * 3] * (m.position[i * 3] < 0 ? -1 : 1)) * smooth(0.05, 0.1, x);
    m.color[i * 4 + 3] = kind * 2 + 1.875 * open;
  }
}
