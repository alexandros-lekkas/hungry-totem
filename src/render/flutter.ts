/** The two or three moths at each lantern somebody carries. They have a will and a weight of their own: they are drawn to the glass, not hung on the hand. */
import type { Vector3Like } from 'three';

/** From the hand down to the flame. */
export const GLASS = 0.3;
/** How close wings come to the flame, just off the glass. */
const TOUCH = 0.12;
/** Nobody has a moth in the chest. */
const BODY = 0.38;
const STEP = 1 / 60;

export interface Lantern {
  /** Whose it is. */
  id: number;
  /** The flame, in the world. */
  at: Vector3Like;
  lit: boolean;
  runs: boolean;
  /** Knocked about just now. */
  shaken: boolean;
  body: Vector3Like & { tall: number };
}
export interface Moth {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  /** Where it heads, and how wide it beats its wings: 0.15 folded, 1 in flight. */
  hx: number; hy: number; hz: number; beat: number;
  /** 0 to 1: how much of it is there. It comes and goes, it never pops. */
  shown: number;
  seed: number;
}
interface Swarm { moths: Moth[]; at: { x: number; y: number; z: number }; vx: number; vy: number; vz: number; wide: number; shock: number; seen: number }

const ease = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
const smooth = (t: number) => { const k = Math.min(1, Math.max(0, t)); return k * k * (3 - 2 * k); };

export class Flutter {
  private swarms = new Map<number, Swarm>();
  private now = 0;

  clear(): void {
    this.swarms.clear();
  }

  /** Some are still on their way out of sight. */
  busy(id: number, time: number): boolean {
    const s = this.swarms.get(id);
    return !!s && time - s.seen < 1 && s.moths.some((m) => m.shown > 0);
  }

  /** The moths at this lantern after `dt` more seconds. `hush` 0 to 1: they sit down on the glass and fold their wings. */
  step(l: Lantern, many: number, dt: number, time: number, hush: number): Moth[] {
    let s = this.swarms.get(l.id);
    // Far off for a while, or somebody came back from the dead elsewhere: they start anew.
    if (!s || time - s.seen > 1 || time < s.seen || Math.hypot(l.at.x - s.at.x, l.at.y - s.at.y, l.at.z - s.at.z) > 3) {
      s = { moths: [], at: { x: l.at.x, y: l.at.y, z: l.at.z }, vx: 0, vy: 0, vz: 0, wide: 1, shock: 0, seen: time };
      this.swarms.set(l.id, s);
    }
    s.seen = time;
    while (s.moths.length < many) {
      const seed = (l.id * 0.37 + s.moths.length * 0.31 + 0.11) % 1;
      s.moths.push({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, hx: 1, hy: 0, hz: 0, beat: 1, shown: 0, seed });
    }
    if (dt <= 0) return s.moths;
    // The same flight at 30 and at 144 pictures a second.
    const steps = Math.min(6, Math.max(1, Math.ceil(dt / STEP - 1e-3)));
    const h = Math.min(dt, 0.1) / steps;
    const from = { ...s.at };
    for (let i = 1; i <= steps; i++) {
      const k = i / steps;
      this.now = time - dt + dt * k;
      const at = { x: from.x + (l.at.x - from.x) * k, y: from.y + (l.at.y - from.y) * k, z: from.z + (l.at.z - from.z) * k };
      const soft = ease(7, h);
      s.vx += ((at.x - s.at.x) / h - s.vx) * soft;
      s.vy += ((at.y - s.at.y) / h - s.vy) * soft;
      s.vz += ((at.z - s.at.z) / h - s.vz) * soft;
      s.at = at;
      s.shock = l.shaken ? 1 : Math.max(0, s.shock - h / 1.2);
      const wide = 1 + (l.runs ? 0.7 : 0) + s.shock * 2.2;
      s.wide += (wide - s.wide) * ease(wide > s.wide ? 6 : 1.6, h);
      s.moths.forEach((m, n) => this.fly(m, n, s, l, h, hush));
    }
    return s.moths;
  }

  private fly(m: Moth, n: number, s: Swarm, l: Lantern, h: number, hush: number): void {
    const t = this.now;
    const p = m.seed * 40;
    // Round and round, not evenly, and one of them the other way.
    const turn = (n % 2 ? -1 : 1) * (t * (2.1 + m.seed * 0.9) + 0.7 * Math.sin(t * 0.9 + p)) + p;
    // Now and then it bumps at the glass and is off again.
    const bump = smooth((Math.sin(t * (1.1 + m.seed * 0.5) + p * 1.7) - 0.86) / 0.12);
    const out = (0.27 + 0.07 * Math.sin(t * 1.3 + p) + 0.035 * Math.sin(t * 3.1 + p * 2)) * s.wide;
    const r = out + (TOUCH - out) * bump;
    const up = (0.03 + 0.11 * Math.sin(t * 1.15 + p * 1.3) + 0.03 * Math.sin(t * 3.7 + p)) * s.wide * (1 - bump * 0.7);
    // Its own place on the glass, for when the island holds its breath.
    const sit = hush * (l.runs ? 0 : 1);
    const a = p + n * 2.1;
    const tx = l.at.x, tz = l.at.z;
    const gx = s.at.x + Math.sin(turn) * r * (1 - sit) + Math.sin(a) * 0.1 * sit;
    const gy = s.at.y + up * (1 - sit) + (n * 0.035 - 0.03) * sit;
    const gz = s.at.z + Math.cos(turn) * r * (1 - sit) + Math.cos(a) * 0.1 * sit;
    if (m.shown <= 0) {
      if (!l.lit) return;
      // It comes in out of the dark.
      const far = 1.9;
      Object.assign(m, { x: s.at.x + (gx - s.at.x) * far, y: gy + 0.12, z: s.at.z + (gz - s.at.z) * far, vx: s.vx, vy: s.vy, vz: s.vz });
    }
    if (l.lit) {
      // It keeps up, but always a little late: later the faster you are.
      const pull = 70 + 330 * sit, brake = 13 + 24 * sit, keep = 0.6 + 0.4 * sit;
      m.vx += (pull * (gx - m.x) - brake * (m.vx - s.vx * keep)) * h;
      m.vy += (pull * (gy - m.y) - brake * (m.vy - s.vy * keep)) * h;
      m.vz += (pull * (gz - m.z) - brake * (m.vz - s.vz * keep)) * h;
    } else {
      // Nothing left to circle: each its own way, and up.
      const slow = 1 - ease(2.2, h);
      m.vx = m.vx * slow + Math.sin(p) * 1.6 * h;
      m.vy = m.vy * slow + 1.3 * h;
      m.vz = m.vz * slow + Math.cos(p) * 1.6 * h;
    }
    m.x += m.vx * h;
    m.y += m.vy * h;
    m.z += m.vz * h;
    // Round whoever carries it, never through.
    const [bx, bz] = [m.x - l.body.x, m.z - l.body.z];
    const d = Math.hypot(bx, bz);
    if (d < BODY && m.y > l.body.y - 0.1 && m.y < l.body.y + l.body.tall + 0.1) {
      const [nx, nz] = d > 0.02 ? [bx / d, bz / d] : [Math.sin(turn), Math.cos(turn)];
      const push = (BODY - d) * ease(24, h);
      m.x += nx * push;
      m.z += nz * push;
    }
    const lost = Math.hypot(m.x - tx, m.y - l.at.y, m.z - tz) > 2.4;
    m.shown = Math.min(1, Math.max(0, m.shown + (l.lit && !lost ? h / 0.35 : -h / 0.5)));
    // It looks where it flies, and round the lamp, not where you walk.
    const [wx, wy, wz] = [m.vx - s.vx * 0.7, m.vy - s.vy * 0.7, m.vz - s.vz * 0.7];
    const speed = Math.hypot(wx, wy, wz);
    const look = ease(9, h);
    const go = speed > 0.12 && sit < 0.5;
    m.hx += ((go ? wx / speed : 0) - m.hx) * (go || sit > 0.5 ? look : 0);
    m.hy += ((go ? wy / speed : 1) - m.hy) * (go || sit > 0.5 ? look : 0);
    m.hz += ((go ? wz / speed : 0) - m.hz) * (go || sit > 0.5 ? look : 0);
    m.beat += (1 - 0.85 * smooth(sit * 1.6 - 0.6) - m.beat) * ease(8, h);
  }
}
