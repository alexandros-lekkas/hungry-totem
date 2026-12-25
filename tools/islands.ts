/** Draws islands from above and checks that they are fair. Run by islands.mjs, in Node and in browsers. */
import {
  BLOCKED, BLOCKS, BOAT, BRIDGES, CAMP, DECOR, DOCK, EDGE, FALLS, GRID, HEIGHTS, HELM, HIDING_SPOTS, LAMPS, LOOSE, PAVED, PIER_SIZE, PLACES, ROADS, SOLIDS, SPARE, SPOTS, STREAMS, TRAILS,
  buildIsland, dist, floorAt, isBlocked, landHeight, pavedAt, pierPoint, sizeFor, thicket, type Vec2, roofAt,
} from '../src/sim/island';
import { idleInput, movePlayer, type Mover } from '../src/sim/move';

export { buildIsland, sizeFor };

/** One number for everything the rules can see. */
export function hash(): string {
  let h = 2166136261;
  const f = new Float64Array(1);
  const b = new Uint32Array(f.buffer);
  const add = (v: number) => {
    f[0] = v;
    h = Math.imul(h ^ b[0], 16777619);
    h = Math.imul(h ^ b[1], 16777619);
  };
  HEIGHTS.forEach(add);
  PAVED.forEach(add);
  BLOCKED.forEach(add);
  for (const o of SOLIDS) [o.x, o.z, o.y0, o.y1, o.r, o.hx, o.hz, o.sin, o.cos, o.bounce].forEach(add);
  for (const o of [...DECOR, ...LOOSE, ...LAMPS, ...PLACES, ...SPARE]) [o.x, o.z].forEach(add);
  return (h >>> 0).toString(16);
}

const mover = (killer: boolean, x: number, z: number, y: number): Mover => ({
  x, z, y, vx: 0, vy: 0, vz: 0, yaw: 0, aim: 0, stamina: 100, tired: false, rest: 0, speed: 0, stun: 0, status: 'up', role: killer ? 'killer' : 'survivor',
  hiding: -1, carry: -1, grip: -1, heldBy: -1, grounded: true, coyote: 0, buffer: 0, jumpHeld: false, face: 0, pose: 0, poseTime: 0, ledge: 0, limp: 0, q: [0, 0, 0, 1], fuse: 0,
});

/** Walks and jumps out of a spot in eight directions. True when none of them gets anywhere. */
export function stuck(x: number, z: number, y: number, killer: boolean): boolean {
  for (let k = 0; k < 8; k++) {
    const p = mover(killer, x, z, y);
    const a = (k * Math.PI) / 4;
    for (let i = 0; i < 150; i++) {
      // Slides along walls, like a person feeling their way out.
      const b = a + Math.sin(i / 22) * 0.9;
      movePlayer(p, { ...idleInput(b), mx: Math.sin(b), mz: Math.cos(b), sprint: true, jump: i % 40 < 6 }, 1 / 60, false, false);
      if (Math.hypot(p.x - x, p.z - z) > 2.2) return false;
    }
  }
  return true;
}

export interface Report {
  bad: string[];
  stats: Record<string, number>;
}

const flood = (from: number, free: (at: number, to: number) => boolean) => {
  const seen = new Uint8Array(GRID * GRID);
  const queue = [from];
  seen[from] = 1;
  while (queue.length) {
    const at = queue.pop()!;
    const i = at % GRID;
    if (i < 1 || i > GRID - 2 || at < GRID || at >= GRID * (GRID - 1)) continue;
    for (const to of [at + 1, at - 1, at + GRID, at - GRID]) if (!seen[to] && free(at, to)) { seen[to] = 1; queue.push(to); }
  }
  return seen;
};

export function check(map: number, players: number, deep: boolean): Report {
  buildIsland(map, sizeFor(players));
  const bad: string[] = [];
  const at = (x: number, z: number) => (Math.round(z + EDGE)) * GRID + Math.round(x + EDGE);
  for (const p of PLACES) {
    if (p.name !== 'Swamp' && landHeight(p.x, p.z) <= 0.5) bad.push(`${p.name} is wet`);
    for (const q of PLACES) if (p !== q && dist(p, q) <= 24) bad.push(`${p.name} is on top of ${q.name}`);
  }
  for (const p of [...PLACES, HELM, ...SPARE.filter((s) => s.kind !== 'Islet')] as (Vec2 & { name?: string; kind?: string })[]) {
    let near = false;
    for (let r = 0; r < 7 && !near; r += 0.5) for (let a = 0; a < 6.3 && !near; a += 0.4) near = !isBlocked(p.x + Math.cos(a) * r, p.z + Math.sin(a) * r);
    if (!near) bad.push(`cannot reach ${p.name ?? p.kind ?? 'the helm'}`);
  }
  for (let out = 0.1; out < PIER_SIZE.length; out += 0.5) {
    const p = pierPoint(out);
    const y = floorAt(p.x, p.z, 1.3, 0.3).y;
    if (y < 0.9 || y > 1.25) { bad.push(`pier at ${out.toFixed(1)} is ${y.toFixed(2)}`); break; }
  }
  if (landHeight(BOAT.x, BOAT.z) > -0.5) bad.push('boat aground');
  for (const o of [2, 6]) for (const f of [4, 10]) { const p = pierPoint(PIER_SIZE.length - 4 + f, o); if (landHeight(p.x, p.z) > -0.5) { bad.push('boat cannot leave'); break; } }

  // Anywhere you can get to by dropping or swimming, you can get back from by walking or swimming.
  const steep = (c: number) => Math.hypot(HEIGHTS[c + 1] - HEIGHTS[c - 1], HEIGHTS[c + GRID] - HEIGHTS[c - GRID]) / 2;
  const walls = new Uint8Array(GRID * GRID);
  for (const o of SOLIDS) {
    const r = (o.r || Math.hypot(o.hx, o.hz)) + 0.6;
    for (let z = Math.ceil(o.z - r); z <= o.z + r; z++) for (let x = Math.ceil(o.x - r); x <= o.x + r; x++) {
      const c = at(x, z);
      const h = HEIGHTS[c];
      if (o.y0 > h + 1.6 || o.y1 < h + 1.7) continue;
      const [dx, dz] = [x - o.x, z - o.z];
      const inside = o.r ? Math.hypot(dx, dz) < o.r + 0.3 : Math.abs(dx * o.cos - dz * o.sin) < o.hx + 0.3 && Math.abs(dx * o.sin + dz * o.cos) < o.hz + 0.3;
      if (inside) walls[c] = 1;
    }
  }
  const back = flood(at(CAMP.x + 3, CAMP.z), (from, to) => !walls[to] && (HEIGHTS[to] < -1 || steep(to) < 1.3 || HEIGHTS[to] > HEIGHTS[from] + 0.02));
  let traps = 0;
  let where = '';
  for (let c = GRID; c < walls.length - GRID; c++) {
    if (back[c] || walls[c] || HEIGHTS[c] < -1 || steep(c) >= 1.3) continue;
    traps++;
    where = `${(c % GRID) - EDGE},${Math.floor(c / GRID) - EDGE}`;
  }
  if (traps > 6) bad.push(`${traps} squares you cannot walk out of, near ${where}`);

  for (let c = 0; c < GRID; c++) for (const k of [c, c * GRID, (GRID - 1) * GRID + c, c * GRID + GRID - 1]) if (HEIGHTS[k] > -1) { bad.push('land at the edge of the map'); c = GRID; break; }
  // Roads that run into a building or a boulder, away from their own ends.
  const hits = new Set<string>();
  for (const line of [...ROADS, ...TRAILS]) for (const p of line.slice(4, -4)) {
    for (const o of SOLIDS) {
      if (o.y1 < landHeight(p.x, p.z) + 0.8 || o.y0 > landHeight(p.x, p.z) + 2 || o.y1 - o.y0 < 1 || Math.max(o.r, o.hx, o.hz) < 0.6) continue;
      const [dx, dz] = [p.x - o.x, p.z - o.z];
      if (Math.abs(dx) > 3 + o.r + o.hx + o.hz || Math.abs(dz) > 3 + o.r + o.hx + o.hz) continue;
      // A path may lead up to a fire and go on behind it.
      if (DECOR.some((d) => d.kind === 'bonfire' && d.x === o.x && d.z === o.z)) continue;
      if (o.r ? Math.hypot(dx, dz) < o.r : Math.abs(dx * o.cos - dz * o.sin) < o.hx && Math.abs(dx * o.sin + dz * o.cos) < o.hz) hits.add(DECOR.find((d) => d.x === o.x && d.z === o.z)?.kind ?? [...SPOTS].sort((a, b) => dist(a, o) - dist(b, o))[0].kind);
    }
  }
  if (hits.size) bad.push(`road into ${[...hits].join(', ')}`);
  const v = PLACES.find((p) => p.name === 'Volcano')!;
  if (!ROADS.some((l) => dist(l[0], v) < 14 || dist(l[l.length - 1], v) < 14)) bad.push('no road to the volcano');
  const under = SPARE.filter((o) => { let low = 99; let top = -99; for (let a = 0; a < 6.3; a += 0.5) for (const r of [1.5, 3]) { const h = landHeight(o.x + Math.cos(a) * r, o.z + Math.sin(a) * r); low = Math.min(low, h); top = Math.max(top, h); } return o.kind !== 'Islet' && top - low > 0.9; });
  if (under.length) bad.push(`uneven ground under ${under.map((o) => o.kind).join(', ')}`);

  let wedged = 0;
  if (deep) {
    let n = map * 7919 + 13;
    const rand = () => (n = (n * 16807) % 2147483647) / 2147483647;
    const spots: string[] = [];
    for (let i = 0; i < 260; i++) {
      // Close beside something solid, which is where people get stuck.
      const o = SOLIDS[Math.floor(rand() * SOLIDS.length)];
      const a = rand() * 6.28;
      const r = (o.r || Math.hypot(o.hx, o.hz)) + rand() * 1.2;
      const [x, z] = [o.x + Math.cos(a) * r, o.z + Math.sin(a) * r];
      if (landHeight(x, z) < -0.5) continue;
      for (const up of [0.3, 3.2]) for (const killer of [false, true]) {
        const y = floorAt(x, z, landHeight(x, z) + up, 0.3).y;
        // On top of something, with his head in the ceiling: nobody gets there.
        if (roofAt(x, z, y + 0.42, 0.3) < y + (killer ? 2.55 : 1.6)) continue;
        if (stuck(x, z, y, killer)) { wedged++; spots.push(`${killer ? 'killer' : 'person'} ${x.toFixed(1)},${z.toFixed(1)},${y.toFixed(1)}`); }
      }
    }
    if (wedged) bad.push(`stuck: ${spots.slice(0, 3).join(' | ')} (${wedged})`);
  }

  // How far apart things are, from a spread of walkable ground.
  let [count, hide, emptiest, lamp, thick, clear, high] = [0, 0, 0, 0, 0, 0, 0];
  for (let c = 0; c < BLOCKED.length; c += 37) {
    if (BLOCKED[c]) continue;
    const p = { x: (c % GRID) - EDGE, z: Math.floor(c / GRID) - EDGE };
    if (landHeight(p.x, p.z) < 0.4) continue;
    count++;
    hide += Math.min(...HIDING_SPOTS.map((h) => dist(h, p)));
    lamp += Math.min(...LAMPS.map((h) => dist(h, p)));
    emptiest = Math.max(emptiest, Math.min(...PLACES.map((q) => dist(p, q) - Math.max(q.flat, 12)), ...SPARE.map((q) => dist(p, q) - q.r), ...BRIDGES.map((q) => dist(p, q) - 6), ...FALLS.map((q) => dist(p, q) - 8)));
    thick += thicket(p.x, p.z) > 0.6 ? 1 : 0;
    clear += thicket(p.x, p.z) < 0.25 ? 1 : 0;
    high = Math.max(high, landHeight(p.x, p.z));
  }
  return {
    bad,
    stats: {
      places: PLACES.length, small: SPARE.length, bridges: BRIDGES.length, hides: HIDING_SPOTS.length, decor: DECOR.length, blocks: BLOCKS.length, solids: SOLIDS.length, lamps: LAMPS.length, loose: LOOSE.length,
      walkable: count * 37, toHide: hide / count, toLamp: lamp / count, emptiest, thick: thick / count, clear: clear / count, high,
    },
  };
}

/** The island from above, with names. */
export function draw(canvas: HTMLCanvasElement, map: number, players: number, px: number): void {
  buildIsland(map, sizeFor(players));
  const c = canvas.getContext('2d')!;
  canvas.width = canvas.height = px;
  const image = c.createImageData(px, px);
  const k = (EDGE * 2) / px;
  for (let i = 0; i < px * px; i++) {
    const [x, z] = [(i % px) * k - EDGE, Math.floor(i / px) * k - EDGE];
    const h = landHeight(x, z);
    const lit = clampTo((h - landHeight(x - 1.5, z - 1.5)) * 26, -60, 70);
    const t = thicket(x, z);
    let rgb = h < -3 ? [30, 62, 88] : h < 0 ? [54, 104, 124] : h < 1.5 ? [206, 184, 132] : [112 - t * 58 + h * 1.6, 138 - t * 44 + h, 74 - t * 30 + h * 1.4];
    if (h > 0) {
      const p = pavedAt(x, z);
      if (p > 0.2) rgb = rgb.map((v, n) => v + ([222, 192, 134][n] - v) * p);
      else if (isBlocked(x, z)) rgb = rgb.map((v) => v * 0.66);
    }
    image.data.set([...rgb.map((v) => v + (h > 0 ? lit : 0)), 255], i * 4);
  }
  c.putImageData(image, 0, 0);
  c.scale(px / (EDGE * 2), px / (EDGE * 2));
  c.translate(EDGE, EDGE);
  for (const s of STREAMS) for (const p of s) if (p.y > 0) { c.fillStyle = '#7fc4dc'; c.beginPath(); c.arc(p.x, p.z, p.w / 2, 0, 7); c.fill(); }
  const colors: Record<string, string> = { jungle: '#26401f', tree: '#36552a', palm: '#4f6a2e', dead: '#5a4c40', boulder: '#8b8680', rock: '#8b8680', bush: '#c0e04a', barrel: '#ffb13d', tent: '#ffb13d', locker: '#ffb13d', rowboat: '#8a5a34', plane: '#fff', fallen: '#6a4a30', arch: '#ddd', idol: '#ddd', pillar: '#ccc', grave: '#ddd' };
  for (const o of DECOR) {
    if (!colors[o.kind]) continue;
    c.fillStyle = colors[o.kind];
    c.beginPath();
    c.arc(o.x, o.z, { jungle: 2.6, tree: 1.8, palm: 1.4, boulder: 1.8, plane: 3, fallen: 2.6, arch: 2 }[o.kind as string] ?? 0.9, 0, 7);
    c.fill();
  }
  for (const b of BLOCKS) {
    c.save();
    c.translate(b.x, b.z);
    c.rotate(-b.turn);
    c.fillStyle = b.hy < 0.35 && b.hx * b.hz > 12 ? '#b9a27c' : b.color;
    if (b.y - landHeight(b.x, b.z) < 2.6) c.fillRect(-b.hx, -b.hz, b.hx * 2, b.hz * 2);
    c.restore();
  }
  c.fillStyle = '#fff3a0';
  for (const l of LAMPS) { c.beginPath(); c.arc(l.x, l.z, 0.9, 0, 7); c.fill(); }
  c.fillStyle = '#c4483c';
  c.beginPath(); c.arc(BOAT.x, BOAT.z, 3, 0, 7); c.fill();
  c.save(); c.translate(DOCK.x, DOCK.z);
  c.strokeStyle = '#6b4a2e'; c.lineWidth = 3.6; c.beginPath(); c.moveTo(0, 0); const e = pierPoint(PIER_SIZE.length); c.lineTo(e.x - DOCK.x, e.z - DOCK.z); c.stroke(); c.restore();
  c.textAlign = 'center';
  c.lineWidth = 2.4;
  c.strokeStyle = '#0009';
  const label = (text: string, p: Vec2, size: number, color: string) => { c.font = `700 ${size}px sans-serif`; c.fillStyle = color; c.strokeText(text, p.x, p.z); c.fillText(text, p.x, p.z); };
  for (const s of SPARE) label(s.kind, s, 7, '#d8f0ff');
  for (const p of PLACES) label(p.name, p, 11, '#fff');
  label(`${map} (${players})`, { x: -EDGE + 34, z: -EDGE + 18 }, 14, '#fff');
}
const clampTo = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
