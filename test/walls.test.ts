import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ROOFS, SOLIDS, buildIsland, indexSolids, inlandAt, isBlocked, landHeight, setMovable, sizeFor, type Solid } from '../src/sim/island';
import { Pose, climbing, idleInput, movePlayer, tooHigh, type Input, type Mover, type Role } from '../src/sim/move';

/** Edges to hang from and walls to push off, on bare flat ground. The runner starts 3 m before the wall at z = 0 and goes to +z. */
let c = { x: 0, z: 0, h: 0 };
const box = (up: number, z = 0, more: Partial<Solid> = {}): Solid => ({ x: c.x, z: c.z + z + 1, y0: c.h - 1, y1: c.h + up, r: 0, hx: 4, hz: 1, sin: 0, cos: 1, bounce: 0, ...more });
const put = (...things: Solid[]) => { SOLIDS.length = 0; SOLIDS.push(...things); indexSolids(); };
const mover = (role: Role = 'survivor', how: Partial<Mover> = {}): Mover => ({
  x: c.x, z: c.z - 3, y: c.h, vx: 0, vy: 0, vz: 0, yaw: 0, aim: 0, stamina: 100, tired: false, rest: 0, speed: 0, stun: 0, status: 'up', role, hiding: -1, carry: -1,
  grip: -1, heldBy: -1, grounded: true, coyote: 0, buffer: 0, jumpHeld: false, face: 0, pose: 0, poseTime: 0, ledge: 0, limp: 0, q: [0, 0, 0, 1], fuse: 0, ...how,
});
/** What a player does: runs up, jumps at the wall, and `then` by ticks since the jump. */
function play(p: Mover, then: (since: number, p: Mover) => Partial<Input> = () => ({}), ticks = 150, each?: (since: number) => void, way = 0): number {
  let [jumped, high] = [-1, 0];
  for (let t = 0; t < ticks; t++) {
    if (jumped < 0 && p.z > c.z - 0.9) jumped = t;
    const since = jumped < 0 ? -1 : t - jumped;
    movePlayer(p, { ...idleInput(way), mx: Math.sin(way), mz: Math.cos(way), sprint: true, jump: since >= 0 && since < 18, ...(since > 0 ? then(since, p) : {}) }, 1 / 60, false, false);
    each?.(since);
    if (p.grounded) high = Math.max(high, p.y - c.h);
  }
  return high;
}
/** Jumps again at the top of the jump, against the wall, and steers away from it. */
const push = (since: number): Partial<Input> => (since < 20 ? {} : { jump: since < 40, mz: -1 });

beforeAll(() => {
  buildIsland(4001, 181);
  const flat = (x: number, z: number) => {
    for (let a = -5; a <= 5; a++) for (let b = -4; b <= 4; b++) if (Math.abs(landHeight(x + b, z + a) - landHeight(x, z)) > 0.12) return false;
    return inlandAt(x, z) > 12;
  };
  for (let x = -100; x < 100; x++) for (let z = -100; z < 100; z++) if (flat(x, z)) return void (c = { x, z, h: landHeight(x, z) });
  throw new Error('no flat ground');
});
beforeEach(() => setMovable([]));

describe('an edge', () => {
  it('is caught wherever the hands reach, up to 3 m, also askew, and not at 3.3 m', () => {
    for (const way of [0, 0.9, -0.9]) {
      put(box(3));
      expect(play(mover('survivor', { x: c.x - Math.tan(way) * 2.5 }), undefined, 150, undefined, way)).toBeCloseTo(3, 1);
    }
    put(box(3.3));
    expect(play(mover())).toBeLessThan(0.2);
  });
  it('is hung from for a moment, and pulling back lets go', () => {
    put(box(2.5));
    const p = mover();
    let hung = 0;
    play(p, undefined, 150, () => { if (p.pose === Pose.hang) hung++; });
    expect(hung).toBeGreaterThanOrEqual(10);
    expect(hung).toBeLessThanOrEqual(12);
    expect(play(mover(), (_, q) => (q.pose === Pose.hang ? { mz: -1 } : {}), 60)).toBeLessThan(0.2);
  });
  it('is reached by the killer wherever a survivor gets to, more slowly', () => {
    const time = (role: Role) => { const p = mover(role); let n = 0; play(p, undefined, 150, () => { if (climbing(p)) n++; }); return n; };
    put(box(3.75));
    expect(play(mover('killer'))).toBeCloseTo(3.75, 1);
    put(box(4.1));
    expect(play(mover('killer'))).toBeLessThan(0.2);
    put(box(2.4));
    expect(time('killer')).toBeGreaterThan(time('survivor') * 1.4);
  });
});

describe('whoever reaches the top pulls himself up', () => {
  const up = (high: number, how: Partial<Mover>, keys?: (since: number, p: Mover) => Partial<Input>) => { put(box(high)); return play(mover('survivor', how), keys); };
  it('out of breath, with something in one arm, after a short press, and with jump alone', () => {
    for (const high of [1.2, 1.9, 2.4, 2.8]) {
      expect(up(high, { tired: true, stamina: 5 }), `tired, ${high}`).toBeCloseTo(high, 1);
      expect(up(high, { carry: 0 }), `laden, ${high}`).toBeCloseTo(high, 1);
      expect(up(high, { z: c.z - 0.5 }, (s) => ({ mx: 0, mz: 0, jump: s < 50 })), `jump alone, ${high}`).toBeCloseTo(high, 1);
    }
    expect(up(2.2, {}, (s) => ({ jump: s < 5 }))).toBeCloseTo(2.2, 1);
    // Too heavy for one arm.
    expect(up(2.4, { carry: 0, load: 0.6 })).toBeLessThan(0.2);
  });
  it('and lets go for good by pulling back, also with jump held down', () => {
    expect(up(2.6, {}, (s) => (s < 45 ? {} : { mx: 0, mz: s < 50 ? -1 : 0, jump: true }))).toBeCloseTo(2.6, 1);
    let hung = 0;
    put(box(2.6));
    expect(play(mover(), (_, q) => (hung || q.pose === Pose.hang ? { mx: 0, mz: hung++ < 4 ? -1 : 0, jump: true } : {}), 70)).toBeLessThan(0.2);
    expect(hung).toBeGreaterThan(10);
  });
  it('but no hand goes through a wall to a shelf behind it', () => {
    const shelf = (high: number) => box(high, 0.18, { hz: 0.5, z: c.z + 0.68 });
    for (const high of [1.2, 1.9, 2.5]) {
      put(box(5, 0, { hz: 0.08, z: c.z + 0.08 }), shelf(high));
      let held = 0;
      const p = mover();
      play(p, undefined, 90, () => { if (climbing(p)) held++; });
      expect(held, `behind a wall, ${high}`).toBe(0);
      put(shelf(high));
      expect(play(mover()), `without the wall, ${high}`).toBeCloseTo(high, 1);
    }
  });
  it('in 0.65 to 0.95 seconds, more slowly when tired, and never by a jump of the body', () => {
    const time = (how: Partial<Mover>) => {
      put(box(2.8));
      const p = mover('survivor', how);
      let n = 0, was = { x: p.x, y: p.y, z: p.z }, most = 0;
      play(p, undefined, 170, () => {
        if (climbing(p)) { n++; most = Math.max(most, Math.hypot(p.x - was.x, p.y - was.y, p.z - was.z)); }
        was = { x: p.x, y: p.y, z: p.z };
      });
      expect(most).toBeLessThan(0.085);
      return n / 60;
    };
    const fresh = time({});
    expect(fresh).toBeGreaterThan(0.65);
    expect(fresh).toBeLessThan(0.95);
    expect(time({ tired: true, stamina: 5 })).toBeGreaterThan(fresh + 0.2);
  });
  it('and nobody running at something narrow is steered round it', () => {
    for (const high of [1.7, 2.1, 2.5]) for (const off of [0, 0.15, 0.25]) {
      put(box(high, 0, { hx: 0.4, hz: 0.4, z: c.z + 0.4 }));
      const p = mover('survivor', { x: c.x + off });
      let held = false;
      play(p, undefined, 60, () => { held ||= climbing(p); });
      expect(held, `${high}, ${off} aside`).toBe(true);
    }
  });
});

describe('off a wall', () => {
  const tall = () => box(6);
  it('reaches an edge that one jump does not', () => {
    const before = box(3.3, -4.4);
    put(tall(), before);
    // Alone at the low one from the other side: no.
    expect(play(mover('survivor', { z: c.z - 1.2 }), (s) => (s < 20 ? { mz: -1 } : { mz: -1, jump: false }))).toBeLessThan(0.2);
    expect(play(mover('survivor', { z: c.z - 1.2 }), push)).toBeCloseTo(3.3, 1);
  });
  it('goes up along the same wall for whoever presses on, and not to what no hand reaches', () => {
    const on = (since: number): Partial<Input> => (since < 20 ? {} : { jump: since < 40 });
    put(box(3.35));
    expect(play(mover(), on)).toBeCloseTo(3.35, 1);
    for (let at = 8; at < 40; at += 3) {
      put(box(3.9));
      expect(play(mover(), (s) => ({ jump: s < at - 2 || (s >= at && s < at + 20) }))).toBeLessThan(0.2);
    }
  });
  it('works once, and again after touching the ground', () => {
    put(tall(), box(6, -3.6));
    const p = mover('survivor', { z: c.z - 1 });
    let kicks = 0;
    let was = 0;
    const count = () => { if (p.pose === Pose.kick && was !== Pose.kick) kicks++; was = p.pose; };
    play(p, (s) => ({ mz: Math.floor(s / 25) % 2 ? -1 : 1, jump: s % 6 < 3 }), 58, count);
    expect(kicks).toBe(1);
    for (let t = 0; t < 60; t++) movePlayer(p, idleInput(0), 1 / 60, false, false);
    expect(p.ledge).toBe(0);
    p.z = c.z - 1;
    play(p, push, 50, count);
    expect(kicks).toBe(2);
  });
  it('takes breath, free hands, and a wall: no trunk, no post, no crate', () => {
    const kicked = (how: Partial<Mover>, role: Role = 'survivor', then = push) => { const p = mover(role, how); let yes = false; play(p, then, 80, () => { yes ||= p.pose === Pose.kick; }); return yes; };
    put(tall());
    expect(kicked({})).toBe(true);
    expect(kicked({ stamina: 5, tired: true })).toBe(false);
    expect(kicked({ carry: 0 })).toBe(false);
    expect(kicked({}, 'killer')).toBe(false);
    // Along the wall the same key is a dive.
    const p = mover('survivor', { z: c.z - 0.4 });
    let poses = '';
    play(p, (s) => ({ mx: 1, mz: 0, jump: s < 8 || (s > 12 && s < 20) }), 60, () => { poses += p.pose; });
    expect(poses).toContain(String(Pose.dive));
    expect(poses).not.toContain(String(Pose.kick));
    put(box(6, 0, { r: 0.6, hx: 0, hz: 0, z: c.z + 0.6 }));
    expect(kicked({})).toBe(false);
    put(box(6, 0, { hx: 0.15, hz: 0.15, z: c.z + 0.15 }));
    expect(kicked({})).toBe(false);
    put();
    setMovable([{ ...box(2.9, 0, { hx: 0.6, hz: 0.6, z: c.z + 0.6 }), id: 3 }]);
    expect(kicked({})).toBe(false);
  });
});

it('is the same for a guest, who gets rounded numbers', () => {
  const sent: Partial<Record<keyof Mover, number>> = { x: 1000, y: 1000, z: 1000, vx: 100, vy: 100, vz: 100, stamina: 100, poseTime: 100, ledge: 1000, coyote: 1000, buffer: 1000, rest: 100 };
  for (const [z, high, start] of [[-4.4, 3.3, 1.2], [-4.4, 6, 1.2], [-9, 1, 3]]) for (let k = 0; k < 8; k++) {
    put(box(k % 2 ? 6 : 2.5), box(high, z));
    const [a, b] = [0, 1].map(() => mover('survivor', { z: c.z - start - k * 0.031 }));
    play(a, k < 4 ? push : undefined, 110);
    let t = 0;
    play(b, k < 4 ? push : undefined, 110, () => { if (t++ % 3 === 0) for (const [f, n] of Object.entries(sent)) (b as unknown as Record<string, number>)[f] = Math.round((b as unknown as Record<string, number>)[f] * n) / n; });
    expect(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)).toBeLessThan(0.12);
    expect(b.pose).toBe(a.pose);
  }
});

it('is not found on a trunk any higher than before, or one would go from tree to tree', () => {
  /** In the air right before it, its top so far above the feet: do the hands find it? */
  const holds = (above: number, r: number, role: Role = 'survivor', high = 5) => {
    put(box(1.5 + above, 0, { r, hx: 0, hz: 0, z: c.z + r, y0: c.h + 1.5 + above - high }));
    const p = mover(role, { z: c.z - (role === 'killer' ? 0.53 : 0.36), y: c.h + 1.5, vz: 3, grounded: false, vy: -0.5 });
    let held = false;
    for (let t = 0; t < 4; t++) {
      movePlayer(p, { ...idleInput(0), mz: 1 }, 1 / 60, false, false);
      held ||= climbing(p);
    }
    return held;
  };
  expect(holds(1.15, 0.4)).toBe(true);
  expect(holds(1.35, 0.4)).toBe(false);
  // A thin post is none either. A barrel, a locker and a rock are no trunks, and the killer comes after you.
  expect(holds(1.35, 0.14, 'survivor', 3)).toBe(false);
  expect(holds(1.6, 0.45, 'survivor', 3)).toBe(true);
  expect(holds(1.35, 1.5)).toBe(true);
  expect(holds(1.6, 0.4, 'killer')).toBe(true);
});

it('gives nobody in a mask away: he hangs, climbs, reaches and pushes off like a friend', () => {
  const watch = (role: Role, guise: number, up: number, then?: typeof push) => {
    put(box(up));
    const p = mover(role, { guise });
    const poses: Record<number, number> = {};
    // How long each thing takes, and how high it leads.
    const high = play(p, then, 170, (since) => { if (since >= 0) poses[p.pose] = (poses[p.pose] ?? 0) + 1; });
    return { hang: poses[Pose.hang] ?? 0, climb: poses[Pose.climb] ?? 0, kick: poses[Pose.kick] ?? 0, high: high > up - 0.1 };
  };
  const friend = watch('survivor', -1, 2.6), masked = watch('killer', 3, 2.6), himself = watch('killer', -1, 2.6);
  expect(friend.high).toBe(true);
  expect(masked.high).toBe(true);
  expect(Math.abs(masked.hang - friend.hang)).toBeLessThan(2);
  expect(Math.abs(masked.climb - friend.climb)).toBeLessThan(4);
  expect(himself.hang).toBeGreaterThan(friend.hang + 9);
  expect(watch('killer', 3, 3.3).high).toBe(watch('survivor', -1, 3.3).high);
  expect(watch('killer', -1, 3.3).high).toBe(true);
  expect(watch('killer', 3, 6, push).kick).toBe(watch('survivor', -1, 6, push).kick);
  expect(watch('killer', 3, 6, push).kick).toBeGreaterThan(5);
});

it('takes two quick taps too, whenever the second comes', () => {
  put(box(3.3));
  for (const hold of [2, 6, 12]) for (const second of [8, 14, 20, 24]) {
    const p = mover('survivor', { z: c.z - 0.6 });
    let high = 0;
    for (let t = 0; t < 120; t++) {
      movePlayer(p, { ...idleInput(0), mz: 1, jump: t < Math.min(hold, second - 2) || (t >= second && t < second + hold) }, 1 / 60, false, false);
      if (p.grounded) high = Math.max(high, p.y - c.h);
    }
    expect(high, `held ${hold}, again after ${second}`).toBeGreaterThan(3.2);
  }
});

it('tells of the push only before an edge that needs it', () => {
  const told = (up: number, how: Partial<Mover> = {}, role: Role = 'survivor') => { put(box(up)); return tooHigh(mover(role, { z: c.z - 0.4, ...how })); };
  expect(told(3.25)).toBe(true);
  expect(told(2.95)).toBe(false);
  expect(told(3.6)).toBe(false);
  expect(told(3.25, { yaw: Math.PI })).toBe(false);
  expect(told(3.25, { carry: 0 })).toBe(false);
  expect(told(3.25, {}, 'killer')).toBe(false);
});

// Last, as it builds another island. Swamp, stall and Beach Club have low walls, and roofs that are only drawn.
it('nobody gets into a house over its wall, under the roof', () => {
  let tried = 0;
  for (const map of [3, 7, 11]) {
    buildIsland(map, sizeFor(8));
    for (const roof of ROOFS) {
      const [s, k] = [Math.sin(roof.turn), Math.cos(roof.turn)];
      const local = (p: Mover) => [(p.x - roof.x) * k - (p.z - roof.z) * s, (p.x - roof.x) * s + (p.z - roof.z) * k];
      for (const role of ['survivor', 'killer'] as const) for (const [nx, nz, far, half] of [[1, 0, roof.w, roof.d], [-1, 0, roof.w, roof.d], [0, 1, roof.d, roof.w], [0, -1, roof.d, roof.w]]) for (const off of [-0.3, 0, 0.3]) {
        const [lx, lz] = [nx * (far / 2 + 1.6) + nz * off * half, nz * (far / 2 + 1.6) + nx * off * half];
        const [x, z] = [roof.x + lx * k + lz * s, roof.z + lz * k - lx * s];
        const h = landHeight(x, z);
        if (roof.y - h > 3.7 || isBlocked(x, z)) continue;
        tried++;
        const p = mover(role, { x, z, y: h });
        const [mx, mz] = [-(nx * k + nz * s), -(nz * k - nx * s)];
        let up = false;
        for (let t = 0; t < 200; t++) {
          movePlayer(p, { ...idleInput(Math.atan2(mx, mz)), mx, mz, sprint: true, jump: t % 26 < 14 }, 1 / 60, false, false);
          const [a, b] = local(p);
          up ||= climbing(p) && p.ledge > roof.y - 0.6 && Math.abs(a) < roof.w / 2 && Math.abs(b) < roof.d / 2;
        }
        expect(up, `${role} on island ${map} at ${x.toFixed(1)}, ${z.toFixed(1)}`).toBe(false);
      }
    }
  }
  expect(tried).toBeGreaterThan(60);
});
