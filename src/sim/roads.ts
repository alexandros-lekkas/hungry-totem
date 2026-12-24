/** Finds ways for roads and trails over the finished ground: round hills and water, over bridges, and along older roads. */
import { hypot, noise } from './exact';

interface P {
  x: number;
  z: number;
}
const STEP = 3;

export class Router {
  private n: number;
  private cost: Float32Array;
  private far: Float32Array;
  private from: Int32Array;
  private made: Uint8Array;
  private rough: Float32Array;
  private heap: Int32Array;
  private rank: Float64Array;
  /** Which clearing each square is in, from 1. Only roads that start or end there may cross it. */
  private owner: Uint8Array;

  constructor(private edge: number) {
    const n = (this.n = Math.floor((edge * 2) / STEP) + 1);
    this.cost = new Float32Array(n * n);
    this.rough = new Float32Array(n * n);
    this.far = new Float32Array(n * n);
    this.from = new Int32Array(n * n);
    this.made = new Uint8Array(n * n);
    this.heap = new Int32Array(n * n * 8);
    this.rank = new Float64Array(n * n * 8);
    this.owner = new Uint8Array(n * n);
  }

  /** Before the first road, in steps. `height` and `price` are asked once for every three metres. A price of 0 or less means no way through. */
  *survey(height: (x: number, z: number) => number, price: (x: number, z: number) => number, wander: number): Generator<void, void> {
    const { n, edge } = this;
    for (let j = 0, at = 0; j < n; j++) for (let i = 0; i < n; i++, at++) {
      if (!i && j % 8 === 0) yield;
      const [x, z] = [i * STEP - edge, j * STEP - edge];
      const bumps = noise(x / 21 + wander, z / 21);
      const p = i && j && i < n - 1 && j < n - 1 ? price(x, z) : 0;
      this.rough[at] = height(x, z);
      // Uneven prices make roads wind.
      this.cost[at] = p > 0 ? p * (0.3 + bumps * bumps * 5 + noise(x / 7, z / 7 + wander) * 1.2) : 0;
    }
  }

  /** Keeps other people's roads out of a clearing. */
  own(p: P, r: number, id: number): void {
    const k = Math.ceil(r / STEP);
    const [ci, cj] = [Math.round((p.x + this.edge) / STEP), Math.round((p.z + this.edge) / STEP)];
    for (let j = Math.max(0, cj - k); j <= Math.min(this.n - 1, cj + k); j++) for (let i = Math.max(0, ci - k); i <= Math.min(this.n - 1, ci + k); i++) {
      if (hypot(i * STEP - this.edge - p.x, j * STEP - this.edge - p.z) < r) this.owner[j * this.n + i] = id;
    }
  }

  private cell(p: P): number {
    const i = Math.max(1, Math.min(this.n - 2, Math.round((p.x + this.edge) / STEP)));
    const j = Math.max(1, Math.min(this.n - 2, Math.round((p.z + this.edge) / STEP)));
    return j * this.n + i;
  }

  /** The cheapest way from a to b, or from a to any road when there is no b. */
  find(a: P, b?: P, steepest = 1.15): P[] {
    const { n, cost, far, from, made, rough, heap, rank, owner } = this;
    const start = this.cell(a);
    const end = b ? this.cell(b) : -1;
    const [mine, yours] = [owner[start], b ? owner[end] : 0];
    far.fill(1e9);
    far[start] = 0;
    from[start] = -1;
    heap[0] = start;
    rank[0] = 0;
    let size = 1;
    const steps = [1, -1, n, -n, n + 1, n - 1, -n + 1, -n - 1];
    const [ex, ez] = b ? [end % n, Math.floor(end / n)] : [0, 0];
    const guess = (c: number) => (b ? hypot((c % n) - ex, Math.floor(c / n) - ez) * STEP * 0.6 : 0);
    let found = -1;
    while (size) {
      const c = heap[0];
      const f = rank[0];
      size--;
      const lc = heap[size];
      const lf = rank[size];
      if (size) {
        let i = 0;
        for (;;) {
          let kid = i * 2 + 1;
          if (kid >= size) break;
          if (kid + 1 < size && rank[kid + 1] < rank[kid]) kid++;
          if (rank[kid] >= lf) break;
          heap[i] = heap[kid];
          rank[i] = rank[kid];
          i = kid;
        }
        heap[i] = lc;
        rank[i] = lf;
      }
      if (f > far[c] + guess(c) + 1e-3) continue;
      if (c === end || (!b && made[c] && c !== start)) {
        found = c;
        break;
      }
      for (let k = 0; k < 8; k++) {
        const to = c + steps[k];
        if (cost[to] <= 0 && to !== end) continue;
        const long = k < 4 ? STEP : STEP * 1.41421356;
        const slope = Math.abs(rough[to] - rough[c]) / long;
        if (slope > steepest && to !== end) continue;
        const g = far[c] + long * (owner[to] && owner[to] !== mine && owner[to] !== yours ? 14 : made[to] ? 0.35 : cost[to] + 0.2) * (1 + slope * slope * 14);
        if (g >= far[to]) continue;
        far[to] = g;
        from[to] = c;
        let i = size++;
        const r = g + guess(to);
        while (i > 0) {
          const up = (i - 1) >> 1;
          if (rank[up] <= r) break;
          heap[i] = heap[up];
          rank[i] = rank[up];
          i = up;
        }
        heap[i] = to;
        rank[i] = r;
      }
    }
    if (found < 0) return [];
    let line: P[] = [];
    for (let c = found; c >= 0; c = from[c]) {
      line.push({ x: (c % n) * STEP - this.edge, z: Math.floor(c / n) * STEP - this.edge });
      made[c] = 1;
    }
    line.reverse();
    line[0] = { x: a.x, z: a.z };
    if (b) line[line.length - 1] = { x: b.x, z: b.z };
    // Take the corners off, three times.
    for (let pass = 0; pass < 3; pass++) {
      const next: P[] = [line[0]];
      for (let i = 0; i < line.length - 1; i++) {
        const [p, q] = [line[i], line[i + 1]];
        if (i) next.push({ x: p.x * 0.75 + q.x * 0.25, z: p.z * 0.75 + q.z * 0.25 });
        if (i < line.length - 2) next.push({ x: p.x * 0.25 + q.x * 0.75, z: p.z * 0.25 + q.z * 0.75 });
      }
      next.push(line[line.length - 1]);
      line = pass === 2 ? next : even(next);
    }
    return even(line);
  }
}

/** The same line with a point about every 1.2 metres. */
function even(line: P[]): P[] {
  const out = [line[0]];
  let left = 1.2;
  for (let i = 1; i < line.length; i++) {
    let [ax, az] = [line[i - 1].x, line[i - 1].z];
    const b = line[i];
    let l = hypot(b.x - ax, b.z - az);
    while (l >= left) {
      ax += ((b.x - ax) * left) / l;
      az += ((b.z - az) * left) / l;
      out.push({ x: ax, z: az });
      l = hypot(b.x - ax, b.z - az);
      left = 1.2;
    }
    left -= l;
  }
  out.push(line[line.length - 1]);
  return out;
}
