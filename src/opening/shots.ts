/**
 * Where the camera stands for the film of the island before a match. Pure sums over the island, so it can be tried on many.
 * It must never give anything away: no part, no person, not who the killer is nor which one. It names what everybody may know.
 */
import {
  BOAT, CAMP, DECOR, DOCK, LOCKS, PIER, PLACES, ROADS, dist, gapTo, landHeight, pierPoint, solidsAt, type Vec2,
} from '../sim/island';

export type At = [x: number, y: number, z: number];
export type ShotName = 'island' | 'boat' | 'hunter' | 'totem';
/** From one place to another while looking at one point, then at the next. `score`: how good the best place was, for the test. */
export interface Shot { name: ShotName; line: string; sec: number; from: [At, At]; to: [At, At]; fov: number; /** Upright: a wider lens, and so many times as far away. */ tall: number; back?: number; air: number; light: number; score: number; hidden: number; eyes?: At; /** How many looks at the eyes end in the sky. */ sky?: number; /** Where the totem stands for the film, on the ground, and which way it looks. */ idol?: { at: At; yaw: number }; moon: number }
/** What grows and is only drawn. */
export type Plant = Vec2 & { kind: string; scale: number };

const { hypot, sin, cos, atan2, max, min, abs, ceil, PI } = Math;
/** The way to the moon, along the ground (render/mist.ts). */
const MOON = atan2(-0.5, -0.76);
const off = (a: number, b: number) => abs(atan2(sin(a - b), cos(a - b)));

/** How far each plant of size 1 reaches from its stem, and between which heights: measured on the shapes in render/plants.ts. */
const BODY: Record<string, [reach: number, low: number, high: number][]> = {
  palm: [[0.5, 0, 3], [3.6, 2.7, 8]], tree: [[1.1, 0, 1], [0.5, 1, 2], [2.5, 1.9, 7]],
  // Some of these are drawn as the taller giant.
  jungle: [[1.9, 0, 1], [0.8, 1, 2.3], [5.1, 2.3, 13], [2, 13, 16]], giant: [[1.9, 0, 1], [0.8, 1, 2.8], [4.2, 2.8, 13], [2, 13, 16]],
  dead: [[2.3, 0, 2], [1.6, 2, 4]], bush: [[1.3, 0, 1.6]], flower: [[1.2, 0, 3]], thick: [[2, 0, 2.8]], fern: [[1.5, 0, 1.4]], blades: [[1, 0, 1]], reeds: [[0.8, 0, 2.6]],
  rock: [[1.3, 0, 1.2]], boulder: [[2.7, 0, 2.6]], shroom: [[0.3, 0, 0.3]], bones: [[0.5, 0, 0.3]], note: [[0.2, 0, 1.6]],
};
const OTHER: [number, number, number][] = [[1.3, 0, 2.6]];
const TREES = new Set(['palm', 'tree', 'jungle', 'giant']);
/** What is so dense that nothing shines through: trunks, bushes, rocks and the low crowns of small trees. The tall crowns are mostly air. */
const DENSE: Record<string, [reach: number, low: number, high: number][]> = {
  tree: [[0.4, 0, 2.6], [1.9, 2.4, 5.5]], jungle: [[1.1, 0, 1.2], [0.6, 1, 6]], giant: [[1.1, 0, 1.2], [0.6, 1, 6]],
  bush: [[1, 0, 1.4]], thick: [[1.5, 0, 2.4]], boulder: [[2.1, 0, 2.2]],
};
const FIRES = new Set(['torch', 'lamp', 'bonfire']);

export class Scout {
  /** `quick`: takes the first good place instead of looking for the best, for weak machines. */
  constructor(private plants: readonly Plant[] = [], private quick = false) {}

  /** What stands within `far` of a point. */
  private around(p: Vec2, far: number): Plant[] {
    return [...DECOR, ...this.plants].filter((o) => abs(o.x - p.x) < far && abs(o.z - p.z) < far);
  }

  /** How many things stand between two points. What is nearer than `spare` to the second belongs to it. `lens`: so much air round the first. */
  between(list: readonly Plant[], a: At, b: At, spare: number, lens = 0.9): number {
    const [dx, dz] = [b[0] - a[0], b[2] - a[2]], long = hypot(dx, dz) || 1;
    let n = 0;
    for (const o of list) {
      if (hypot(o.x - b[0], o.z - b[2]) < spare) continue;
      const k = max(0, min(1, ((o.x - a[0]) * dx + (o.z - a[2]) * dz) / (long * long)));
      const d = hypot(o.x - a[0] - dx * k, o.z - a[2] - dz * k), y = a[1] + (b[1] - a[1]) * k - landHeight(o.x, o.z);
      const air = k * long < 2.5 ? lens : 0.1;
      if ((BODY[o.kind] ?? OTHER).some(([r, low, high]) => d < r * o.scale + air && y > low * o.scale - air && y < high * o.scale + air) && ++n > 3) return n;
    }
    for (let s = 0, step = long > 25 ? 1.2 : 0.6; s < long - spare; s += step) {
      const k = s / long, x = a[0] + dx * k, z = a[2] + dz * k, y = a[1] + (b[1] - a[1]) * k;
      if (landHeight(x, z) > y - 0.25) { n += 2; break; }
      if (solidsAt(x, z).some((o) => !o.thin && y > o.y0 - 0.2 && y < o.y1 + 0.2 && gapTo(o, x, z) < (s < 1 ? 0.8 : 0.15))) { n += 2; break; }
    }
    return n;
  }

  /** Whether something dark is close behind `eye`, seen from `a`: a trunk, a bush, low leaves or a slope. */
  private dark(list: readonly Plant[], a: At, eye: At): boolean {
    const far = hypot(eye[0] - a[0], eye[2] - a[2]), [dx, dy, dz] = [0, 1, 2].map((i) => (eye[i] - a[i]) / far);
    for (let k = 0.4; k < 10; k += 0.4) {
      const [x, y, z] = [eye[0] + dx * k, eye[1] + dy * k, eye[2] + dz * k];
      if (landHeight(x, z) > y) return true;
      if (list.some((o) => abs(o.x - x) < 14 && abs(o.z - z) < 14 && DENSE[o.kind].some(([r, low, high]) => { const h = y - landHeight(o.x, o.z); return h > low * o.scale && h < high * o.scale && hypot(o.x - x, o.z - z) < r * o.scale; }))) return true;
    }
    return false;
  }

  /** Of many places round something, the one it is seen best from: whole, with the moon behind it. */
  private best(subject: At, list: Plant[], o: { spare: number; ways: number[]; far: number[]; up: number[]; points: At[]; like?: (way: number, far: number) => number; sway?: number; push?: number }) {
    let best = { score: -1e9, hidden: 99, a: subject, b: subject, moon: 9 };
    const spot = (way: number, far: number, up: number): At => {
      const x = subject[0] + sin(way) * far, z = subject[2] + cos(way) * far;
      return [x, max(subject[1] + up, max(0, landHeight(x, z)) + 1), z];
    };
    for (const way of o.ways) for (const far of o.far) for (const up of o.up) {
      const moon = off(way + PI, MOON), sway = o.sway ?? 0.07;
      const like = -moon * 1.4 + (o.like?.(way, far) ?? 0);
      if (like < best.score) continue;
      const a = spot(way - sway, far, up), b = spot(way + sway, far * (1 - (o.push ?? 0.08)), up);
      let hidden = 0;
      for (const from of [a, b]) for (const to of o.points) hidden += this.between(list, from, to, o.spare);
      const score = like - hidden * 1.1;
      if (score > best.score) best = { score, hidden, a, b, moon };
    }
    return best;
  }

  /** All of it from over the sea, and down towards the locked house, or towards a landmark where there is none. */
  island(): Shot {
    const lock = LOCKS[0], places = PLACES.filter((p) => p !== DOCK && p !== CAMP && p.flat > 0);
    // Where leaves hide the house from every side, a landmark will do.
    const marks = lock ? [lock, ...places] : places;
    let best: Shot | undefined;
    for (const m of marks) {
      if (best && !best.hidden && (best.score > (this.quick ? -1.5 : 0.3) || marks[0] === lock)) break;
      const y = landHeight(m.x, m.z), s: At = [m.x, y + 2.2, m.z];
      // From up there only what is as high as a house stands in the way.
      const list = DECOR.filter((o) => abs(o.x - m.x) < 48 && abs(o.z - m.z) < 48);
      for (let i = 0; i < 27; i++) {
        // From the best side outwards, so that the first clear one ends the search.
        const way = MOON + PI + (i % 2 ? 1 : -1) * ceil(i / 2) * 0.12, moon = off(way + PI, MOON), front = 'r' in m ? off(way, m.turn) : 0;
        const like = -moon * 0.7 - max(0, front - 0.9) * 1.2;
        if (best && !best.hidden && like + (this.quick ? 0.5 : 2) < best.score) continue;
        // Out to where the sea begins and a little over it, but not so far that the house is lost.
        let shore = 20;
        while (shore < 90 && landHeight(m.x + sin(way) * shore, m.z + cos(way) * shore) > -0.4) shore += 4;
        const far = min(78, shore + 14);
        for (const [near, up] of [[24, 13], [21, 15], [19, 18], [14, 20]]) {
          const at = (d: number, h: number): At => [m.x + sin(way) * d, y + h, m.z + cos(way) * d];
          const a = at(far, 15 + far * 0.36), b = at(near, up), half = at((far + near) / 2, (15 + far * 0.36 + up) / 2);
          const spare = ('r' in m ? m.r : m.flat) * 0.7, first = this.between(list, b, s, spare), hidden = first && best ? first : first + this.between(list, half, s, spare);
          // A crown close by does not hide the house, but fills half the picture.
          const crowd = hidden ? 0 : list.filter((o) => TREES.has(o.kind) && hypot(o.x - b[0], o.z - b[2]) < 9 && (b[0] - o.x) * sin(way) + (b[2] - o.z) * cos(way) > -1 && landHeight(o.x, o.z) + 7 * o.scale > b[1] - 5).length;
          const score = like + (shore < 70 ? 0.6 : 0) - hidden * 3 - (up - 13) * 0.05 - min(3, crowd) * 0.4;
          if (!best || score > best.score) best = { name: 'island', line: 'Find the boat\'s parts.', sec: 2.4, from: [a, b], to: [[m.x - sin(way) * 34, y + 4, m.z - cos(way) * 34], s], fov: 50, tall: 66, air: 0.24, light: 1.5, score, hidden, moon };
        }
      }
    }
    return best!;
  }

  /** The boat at its pier, from the water. */
  boat(): Shot {
    const s: At = [BOAT.x, 0.9, BOAT.z], end = pierPoint(22, 0), list = this.around(BOAT, 26);
    const b = this.best(s, list, {
      spare: 2.6, far: [8.5, 10, 11.5], up: [1.1, 2], push: 0.12,
      ways: Array.from({ length: 48 }, (_, i) => PIER.yaw + i * 0.131),
      points: [s, [end.x, 1.6, end.z], [BOAT.x, 1.9, BOAT.z]],
      // From the open water beside the boat: never with the pier in front of it, and never from over the land.
      like: (way) => { const x = s[0] + sin(way) * 10, z = s[2] + cos(way) * 10; return (this.beside([x, 0, z]) < 6 ? -40 : 0) - (landHeight(x, z) > -0.2 ? 3 : 0); },
    });
    return { name: 'boat', line: 'Escape the island.', sec: 1.8, from: [b.a, b.b], to: [[s[0], 1.5, s[2]], [s[0], 1.4, s[2]]], fov: 46, tall: 68, back: 1.35, air: 0.8, light: 1.45, score: b.score, hidden: b.hidden, moon: b.moon };
  }
  /** How far out from the middle of the pier, on the boat's side of it. */
  beside(p: At): number {
    const side = (x: number, z: number) => (x - PIER.x) * cos(PIER.yaw) - (z - PIER.z) * sin(PIER.yaw);
    return side(p[0], p[2]) * Math.sign(side(BOAT.x, BOAT.z));
  }

  /** Two eyes between the trees, down a road. Not his own place, nor his own eyes: nobody learns which one he is. */
  hunter(): Shot {
    let best: Omit<Shot, 'name' | 'line' | 'sec' | 'fov' | 'tall' | 'air' | 'light'> | undefined;
    const roads = ROADS.flatMap((r) => r.filter((_, i) => i % 7 === 3)).filter((p) => PLACES.every((q) => dist(p, q) > q.flat + 14) && landHeight(p.x, p.z) > 1);
    for (const p of roads) {
      if (best && best.score > (this.quick ? 2.4 : 3.4)) break;
      const trees = DECOR.filter((o) => TREES.has(o.kind) && abs(o.x - p.x) < 26 && abs(o.z - p.z) < 26);
      if (trees.length < 6) continue;
      const fires = DECOR.filter((o) => FIRES.has(o.kind) && abs(o.x - p.x) < 30 && abs(o.z - p.z) < 30);
      let list: Plant[] | undefined, dense: Plant[] | undefined;
      for (let i = 0; i < 9; i++) {
        const way = MOON + (i - 4) * 0.22, like = -abs(i - 4) * 0.3;
        if (best && like + 5 < best.score) continue;
        // Two small eyes are lost before a flame.
        if (fires.some((o) => (o.x - p.x) * sin(way) + (o.z - p.z) * cos(way) > 0 && abs((o.x - p.x) * cos(way) - (o.z - p.z) * sin(way)) < 1.5)) continue;
        for (const far of [7, 8.5, 6]) {
          const x = p.x + sin(way) * far, z = p.z + cos(way) * far, y = landHeight(x, z);
          const a: At = [p.x, landHeight(p.x, p.z) + 1.5, p.z], b: At = [p.x + sin(way) * 0.9, a[1], p.z + cos(way) * 0.9], eyes: At = [x, y + 1.95, z];
          if (y < 0.8 || abs(y - a[1] + 1.5) > 2.2) continue;
          // Nor in a hollow the moon does not reach.
          if ([3, 6, 9, 13].some((d) => landHeight(x + sin(MOON) * d, z + cos(MOON) * d) > y + 1.5 + d * 0.45)) continue;
          // Nor a trunk half in front of them, or right behind.
          const aside = (k: number): At => [x + cos(way) * k, eyes[1], z - sin(way) * k];
          if (trees.some((o) => hypot(o.x - x, o.z - z) < 1.5)) continue;
          // Trees round him and behind him, so that there is something to stand between.
          const wood = trees.filter((o) => { const k = (o.x - p.x) * sin(way) + (o.z - p.z) * cos(way), s = abs((o.x - p.x) * cos(way) - (o.z - p.z) * sin(way)); return k > far - 3 && k < far + 13 && s < 7 && hypot(o.x - x, o.z - z) > 1.2; }).length;
          // The best it can still be: most places are out before a line is drawn, or after the first.
          let score = like + min(5, wood * 0.8), hidden = 0, sky = 0;
          for (const [from, to, spare, lens] of [[a, eyes, 0.2, 1.7], [b, eyes, 0.2, 1.7], [a, aside(0.7), 0.2, 0.9], [a, aside(-0.7), 0.2, 0.9], [a, [x, y + 1.2, z], 0.8, 1.7]] as [At, At, number, number][]) {
            if (best && score <= best.score) break;
            const n = this.between((list ??= this.around(p, 14)), from, to, spare, lens);
            hidden += n;
            score -= n * 4;
          }
          // Against the sky they are two lamps. Before leaves or a trunk somebody is standing there.
          if (!best || score > best.score) for (const from of [a, b]) for (const side of [-0.25, 0.25]) if (!this.dark((dense ??= this.around(p, 26).filter((o) => o.kind in DENSE)), from, aside(side))) { sky++; score -= 4; }
          if (!best || score > best.score) best = { from: [a, b], to: [[x, y + 1.75, z], [x, y + 1.85, z]], score, hidden, sky, eyes, moon: off(way, MOON) };
        }
      }
    }
    return { name: 'hunter', line: 'One of you is the killer.', sec: 2, fov: 40, tall: 54, air: 1.15, light: 1.35, ...best! };
  }

  /**
   * The totem, close. Not where it lies: nobody shall learn that. It stands on the road the camera has just looked down, and what is
   * behind it is lost in the mist.
   */
  totem(road: Shot): Shot {
    const [p] = road.from, [e] = road.to, way = atan2(e[0] - p[0], e[2] - p[2]), list = this.around({ x: p[0], z: p[2] }, 14);
    let best: Shot | undefined;
    for (const out of [2.6, 0.6, 4]) for (const turn of [0, 0.3, -0.3, 0.6, -0.6, 1, -1]) {
      if (best && !best.hidden) return best;
      const x = p[0] + sin(way) * out, z = p[2] + cos(way) * out, y = landHeight(x, z), s: At = [x, y + 0.55, z];
      const eye = (w: number, d: number, up: number): At => { const [ex, ez] = [x - sin(w) * d, z - cos(w) * d]; return [ex, max(y + up, landHeight(ex, ez) + 0.35), ez]; };
      const a = eye(way + turn - 0.16, 2.9, 0.55), b = eye(way + turn + 0.1, 2.4, 0.65);
      const hidden = [a, b, eye(way + turn - 0.16, 3.8, 0.55)].reduce((n, c) => n + this.between(list, c, s, 0.45, 0.5) + this.between(list, c, [x, y + 0.85, z], 0.45, 0.5), 0);
      if (best && hidden >= best.hidden) continue;
      best = { name: 'totem', line: '', sec: 1.8, from: [a, b], to: [[x, y + 0.5, z], [x, y + 0.52, z]], fov: 36, tall: 50, back: 1.3, air: 5, light: 1.35, score: -hidden, hidden, idol: { at: [x, y, z], yaw: way + turn + PI }, moon: off(way + turn, MOON) };
    }
    return best!;
  }

  /** `short`: for whoever knows the game, only which island it is. */
  all(short = false): Shot[] {
    if (short) return [{ ...this.island(), line: '', sec: 1.7 }, { ...this.boat(), line: '', sec: 1.3 }];
    const eyes = this.hunter();
    return [this.boat(), this.island(), eyes, this.totem(eyes)];
  }
}
