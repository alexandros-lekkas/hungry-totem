/**
 * Whole matches with a camera on every player, looked at in every frame: tools/eyes.mjs runs it.
 * Half the players are bots who play the game. The other half are put into tight places and stumble about there, looking everywhere.
 */
import * as THREE from 'three';
import { Bots } from '../src/sim/bots';
import { Game, TICK, idleInput, type Input, type Player, type World } from '../src/sim/game';
import { BLOCKS, BOAT, DECOR, FALLS, HIDING_SPOTS, LAMPS, PIER_SIZE, ROOFS, SPOTS, STREAMS, clearLine, floorAt, landHeight, makeRng, movable, pierPoint, sizeFor, slopeAt, solidsAt, type Solid } from '../src/sim/island';
import { physicsReady } from '../src/sim/physics';
import { Emote } from '../src/sim/emotes';
import { Pose } from '../src/sim/move';
import type { CameraPose, Eye as Real } from '../src/render/camera';
import { isCut } from '../src/render/cut';
import { swell } from '../src/render/sea';

const DBG = (globalThis as any).process?.env.EYE?.split(' ');
/** Moments to write down as they were, so a browser can draw them: TAKES='[{"map":3,"who":1,"view":"third","from":30,"to":32}]'. */
interface Take { map: number; who: number; view: string; from: number; to: number; frames?: unknown[] }
const TAKES: Take[] = JSON.parse((globalThis as any).process?.env.TAKES ?? '[]');
type Look = 'first' | 'third' | 'both';
export interface Fault { kind: string; map: number; who: number; role: string; view: Look; fps: number; at: number; how: number; state: string; pose: number[]; cam: number[]; what?: string }
export interface Report { map: number; frames: number; counts: Record<string, number>; worst: Record<string, Fault[]>; drift: Record<string, number[]>; states: Record<string, number>; takes: Take[]; hidden: number; third: number; breath: number; reach: number; seconds: number }

/** The picture starts 6 cm in front of the eye, and its corners are this far off. */
const NEAR = 0.1;

function gap(o: Solid, x: number, y: number, z: number): number {
  const [dx, dz] = [x - o.x, z - o.z];
  const up = Math.max(o.y0 - y, y - o.y1);
  let flat: number;
  if (o.r) flat = Math.hypot(dx, dz) - o.r;
  else {
    const ax = Math.abs(dx * o.cos - dz * o.sin) - o.hx;
    const az = Math.abs(dx * o.sin + dz * o.cos) - o.hz;
    flat = ax > 0 && az > 0 ? Math.hypot(ax, az) : Math.max(ax, az);
  }
  return up > 0 && flat > 0 ? Math.hypot(up, flat) : Math.max(up, flat);
}
const inRoof = (x: number, y: number, z: number) => ROOFS.find((r) => {
  const up = y - r.y;
  if (up < 0.04 || up > r.h) return false;
  const [dx, dz] = [x - r.x, z - r.z];
  const [s, c] = [Math.sin(r.turn), Math.cos(r.turn)];
  const [a, b] = [Math.abs(dx * c - dz * s), Math.abs(dx * s + dz * c)];
  // Its skin, about 0.15 m thick: under the slope there is an attic, which is air.
  return a < r.w / 2 && b < r.d / 2 && Math.abs(up - r.h * (1 - (2 * a) / r.w)) < 0.1;
});

const stateOf = (p: Player, w: World) => p.status !== 'up' ? (p.status === 'down' && p.heldBy >= 0 ? 'carried' : p.status) : p.hiding >= 0 ? 'hiding' : p.limp > 0 ? 'limp' : p.heldBy >= 0 ? 'held' : p.snared > 0 ? 'snared' : p.emote ? 'emote'
  : ['stand', 'dive', 'slide', 'rise', 'climb', 'swim', 'low'][p.pose] === 'stand' ? (!p.grounded ? 'air' : p.speed > 5 ? 'run' : p.speed > 0.5 ? 'walk' : 'still') : ['stand', 'dive', 'slide', 'rise', 'climb', 'swim', 'low'][p.pose] + (w ? '' : '');

const turn = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

interface Watch { eye: Real; cam: THREE.PerspectiveCamera; who: number; view: Look; fps: number; last?: { rel: number[]; cam: number[]; yaw: number; at: number; state: string; cut: number }; ways: number[]; wayAt: number; stuck?: number; lost?: number }

export async function run(Eye: new (c: THREE.PerspectiveCamera) => Real, map: number, seconds = 150, seed = 1): Promise<Report> {
  await physicsReady;
  const N = 8;
  const game = new Game(Array.from({ length: N }, (_, i) => ({ name: `P${i}`, bot: true, look: i, wants: i === 0 || i === 7 ? (i === 0 ? 'killer' : 'survivor') : undefined })), seed, map, undefined, sizeFor(5));
  const bots = new Bots(game, seed);
  const w = game.world;
  Object.assign(w, { phase: 'play', killerWait: 0, time: 25 });
  const rng = makeRng(map * 31 + seed);
  const any = <T>(list: readonly T[]) => list[Math.floor(rng() * list.length)];
  const report: Report = { map, frames: 0, counts: {}, worst: {}, drift: {}, states: {}, takes: TAKES.filter((t) => t.map === map).map((t) => ({ ...t, frames: [] })), hidden: 0, third: 0, breath: 0, reach: 0, seconds: 0 };

  // --- People put into tight places ---
  const wild = [4, 5, 6, 7];
  const cuts = new Map<number, number>();
  const plan = new Map<number, { until: number; input: Partial<Input>; way: number; spin: number; move: boolean }>();
  const steep = Array.from({ length: 4000 }, () => ({ x: (rng() - 0.5) * 170, z: (rng() - 0.5) * 170 })).filter((p) => landHeight(p.x, p.z) > 1 && slopeAt(p.x, p.z) > 0.8);
  const wet = Array.from({ length: 6000 }, () => ({ x: (rng() - 0.5) * 230, z: (rng() - 0.5) * 230 })).filter((p) => landHeight(p.x, p.z) < -0.2 && landHeight(p.x, p.z) > -2.5);
  let round = 0;
  const place = (p: Player) => {
    const kind = (round++) % 9;
    let at: { x: number; z: number; y?: number };
    if (kind < 3) {
      // In a building, on one of its floors.
      const b = any(BLOCKS.filter((q) => q.hy < 0.35 && q.hx > 0.9 && q.hz > 0.9));
      at = b ? { x: b.x + (rng() - 0.5) * b.hx, z: b.z + (rng() - 0.5) * b.hz, y: b.y + b.hy + 0.02 } : any(SPOTS);
    } else if (kind === 3) at = any(steep) ?? any(SPOTS);
    else if (kind === 4) at = any(wet) ?? BOAT;
    else if (kind === 5) at = rng() < 0.4 ? { x: BOAT.x, z: BOAT.z, y: 0.8 } : { ...pierPoint(PIER_SIZE.length - 2 - rng() * 8, (rng() - 0.5) * 3), y: PIER_SIZE.top + 0.05 };
    else if (kind === 6) { const d = any(DECOR.filter((q) => ['jungle', 'tree', 'palm', 'rock', 'boulder'].includes(q.kind))); at = { x: d.x + 1.2, z: d.z + 0.6 }; }
    else if (kind === 7) { const lockers = HIDING_SPOTS.filter((q) => q.kind === 'locker'), h = any(round % 2 && lockers.length ? lockers : HIDING_SPOTS); at = { x: h.x + Math.sin(h.turn) * 0.9, z: h.z + Math.cos(h.turn) * 0.9, y: h.y + 0.1 }; }
    else { const f = FALLS[0] ?? STREAMS[0]?.[0] ?? any(SPOTS); at = { x: f.x + (rng() - 0.5) * 6, z: f.z + (rng() - 0.5) * 6 }; }
    const y = floorAt(at.x, at.z, at.y ?? landHeight(at.x, at.z) + 0.2, 0.3).y;
    Object.assign(p, { x: at.x, z: at.z, y, vx: 0, vy: 0, vz: 0, limp: 0, stun: 0, hiding: -1, grounded: y > -0.5, pose: Pose.stand, stamina: 100 });
    if (p.role !== 'killer' && p.status !== 'escaped') p.status = 'up';
    cuts.set(p.id, w.time);
    if (kind === 7) game.drive(p, { ...idleInput(p.aim), tapUse: true });
  };
  const stumble = (p: Player): Input => {
    const every = 7 + p.id * 0.6;
    if (Math.floor(w.time / every) !== Math.floor((w.time - TICK) / every)) place(p);
    let o = plan.get(p.id);
    if (!o || w.time > o.until) {
      const r = rng();
      o = { until: w.time + 0.35 + rng() * 1.1, way: rng() * 6.28, move: r > 0.2, spin: rng() < 0.25 ? (rng() - 0.5) * 22 : (rng() - 0.5) * 2.4,
        input: { sprint: rng() < 0.6, jump: rng() < 0.3, act: rng() < 0.15, emote: rng() < 0.04 ? any([Emote.shiver, 1, 2]) : 0 } };
      plan.set(p.id, o);
    }
    const yaw = p.aim + o.spin * TICK;
    const input = { ...idleInput(yaw), ...o.input, ...(o.move ? { mx: Math.sin(o.way), mz: Math.cos(o.way) } : {}), pitch: pitchOf(p.id, w.time), first: true };
    o.input = { ...o.input, act: false, emote: 0 };
    return input;
  };
  /** Up and down, now and then right up or right down. */
  const pitchOf = (id: number, t: number) => { const s = Math.sin(t * 0.7 + id * 2) + 0.4 * Math.sin(t * 1.9 + id); return id < 4 ? 0.05 + s * 0.12 : 0.15 + s * 0.7; };

  // --- Cameras ---
  const watches: Watch[] = [];
  const watch = (who: number, view: Look, fps: number) => {
    const cam = new THREE.PerspectiveCamera(60, 16 / 9, 0.06, 150);
    const eye = new Eye(cam);
    eye.begin();
    watches.push({ eye, cam, who, view, fps, ways: [], wayAt: 0 });
  };
  for (let i = 0; i < N; i++) for (const v of ['first', 'third', 'both'] as const) watch(i, v, 60);
  for (const i of [0, 1, 4, 5]) for (const fps of [15, 30, 144]) { watch(i, 'first', fps); watch(i, 'third', fps); }
  const clocks = new Map([15, 30, 60, 144].map((f) => [f, { n: 0, shown: undefined as World | undefined }]));
  const spots = new Map<string, number[]>();
  const steps = w.players.map(() => 0);

  const fault = (kind: string, s: Watch, p: Player, how: number, state: string, pose: CameraPose, what?: string) => {
    const k = `${s.view} ${kind}`;
    report.counts[k] = (report.counts[k] ?? 0) + 1;
    const list = (report.worst[k] ??= []);
    const c = s.cam.position;
    const f: Fault = { kind, map, who: p.id, role: p.role, view: s.view, fps: s.fps, at: +w.time.toFixed(2), how: +how.toFixed(3), state, pose: [p.x, p.y, p.z, pose.yaw, pose.pitch].map((v) => +v.toFixed(3)), cam: [c.x, c.y, c.z].map((v) => +v.toFixed(3)), what };
    // One of each moment, the worst ones.
    const near = list.findIndex((q) => q.who === f.who && Math.abs(q.at - f.at) < 1.5);
    if (near >= 0) { if (list[near].how < f.how) list[near] = f; } else list.push(f);
    list.sort((a, b) => b.how - a.how).splice(12);
  };

  const look = (s: Watch, shown: World, dt: number, time: number, yaws: number[]) => {
    const p = shown.players[s.who];
    const first = s.view === 'first' || (s.view === 'both' && Math.floor(time / 1.3 + s.who * 0.3) % 2 === 0);
    // As far as input.ts lets you look.
    const pitch = pitchOf(s.who, time);
    const pose = { yaw: yaws[s.who], pitch: s.view === 'third' ? Math.min(1.1, Math.max(-0.6, pitch)) : pitch, first };
    s.eye.update(shown, s.who, pose, { cycle: steps[s.who], kick: undefined } as never, 0, dt, time);
    s.cam.updateMatrixWorld();
    if (s.fps === 60) for (const t of report.takes) if (t.who === s.who && t.view === s.view && w.time >= t.from && w.time <= t.to) t.frames!.push({ time, ...pose, players: JSON.parse(JSON.stringify(shown.players)) });
    if (DBG && DBG[0] == `${s.who}` && DBG[1] === s.view && +DBG[2] === s.fps && w.time > +DBG[3] && w.time < +DBG[4]) console.log(w.time.toFixed(3), stateOf(p, shown), 'y', p.y.toFixed(2), 'back', (s.eye as any).back.toFixed(2), (s.eye as any).dbg);
    const c = s.cam.position;
    const state = stateOf(p, shown);
    report.frames++;
    if (s.fps === 60 && s.view === 'third') report.states[state] = (report.states[state] ?? 0) + 1;
    if (![c.x, c.y, c.z, s.cam.quaternion.x, s.cam.fov].every(Number.isFinite)) return fault('nan', s, p, 1, state, pose);
    // In something solid. Behind a wall that is not drawn there is nothing.
    const off = isCut(s.eye.cuts, c.x, c.y, c.z);
    if (!off) for (const list of [solidsAt(c.x, c.z), movable]) for (const o of list) {
      const g = gap(o, c.x, c.y, c.z);
      if (g < NEAR) fault(o.id !== undefined ? 'in a crate' : g < 0 ? 'inside something' : 'cuts something open', s, p, NEAR - g, state, pose, o.r ? `r ${o.r.toFixed(2)}` : `box ${(o.hx * 2).toFixed(1)}x${(o.y1 - o.y0).toFixed(1)}x${(o.hz * 2).toFixed(1)}`);
    }
    // A locker is drawn as a box, wider and higher than the post that stops people.
    if (!off) for (const h of HIDING_SPOTS) if (h.kind === 'locker' && Math.abs(c.x - h.x) < 1 && Math.abs(c.z - h.z) < 1) {
      const [dx, dz] = [c.x - h.x, c.z - h.z], [side, out] = [dx * Math.cos(h.turn) - dz * Math.sin(h.turn), dx * Math.sin(h.turn) + dz * Math.cos(h.turn)];
      if (Math.abs(side) < 0.57 && Math.abs(out) < 0.46 && c.y > h.y && c.y < h.y + 2.23) fault('in a locker', s, p, 1, state, pose, p.hiding >= 0 ? 'hiding' : '');
    }
    // Some roofs are only for show: whoever falls through one sees it from within for a moment.
    const falls = Array.from({ length: 28 }, (_, i) => i / 10).some((h) => inRoof(p.x, p.y + h, p.z));
    if (!off && !falls && inRoof(c.x, c.y, c.z)) fault('in a roof', s, p, 1, state, pose);
    const land = landHeight(c.x, c.z);
    if (!off && c.y < land + 0.1) fault('under the ground', s, p, land + 0.1 - c.y, state, pose);
    for (const line of STREAMS) for (let i = 1; i < line.length; i++) {
      const [a, b] = [line[i - 1], line[i]], [dx, dz] = [b.x - a.x, b.z - a.z];
      const k = Math.min(1, Math.max(0, ((c.x - a.x) * dx + (c.z - a.z) * dz) / (dx * dx + dz * dz || 1))), y = a.y + (b.y - a.y) * k;
      if (land < y && land > y - 1 && c.y < y + 0.05 && Math.hypot(c.x - a.x - dx * k, c.z - a.z - dz * k) < (a.w + (b.w - a.w) * k) / 2 - 0.1) { fault('under fresh water', s, p, y + 0.05 - c.y, state, pose); break; }
    }
    if (land < 0) { const sea = swell(c.x, c.z, time); if (c.y < sea + 0.08) fault('under the sea', s, p, sea + 0.08 - c.y, state, pose); }
    // Its light would fill the picture.
    if (s.view === 'third' && p.hiding < 0) for (const l of LAMPS) { const d = Math.hypot(c.x - l.x, c.y - l.y, c.z - l.z); if (d < 0.6) fault('right at a lamp', s, p, 0.6 - d, state, pose); }
    // In somebody.
    for (const q of shown.players) {
      if (q.hiding >= 0 || q.status === 'escaped' || (q.status === 'ghost' && p.status !== 'ghost')) continue;
      if (q === p && (s.eye.inside || s.eye.hidesMe(p))) continue;
      if (q !== p && s.eye.isIn?.(q)) continue;
      const big = q.role === 'killer';
      const flat = Math.hypot(c.x - q.x, c.z - q.z);
      const lying = q.limp > 0 || q.status === 'down' || q.pose === Pose.dive || q.pose === Pose.slide;
      const r = big ? 0.5 : 0.3;
      if (flat < r + 0.06 && c.y > q.y - 0.1 && c.y < q.y + (lying ? 0.5 : big ? 2.6 : 1.75)) fault(q === p ? 'in my own body' : 'in somebody', s, p, r + 0.06 - flat, state, pose, `${q.role} ${stateOf(q, shown)}`);
    }
    // What you play has to be in the picture, but for a glimpse.
    if (s.view === 'third' && s.fps === 60) {
      report.third++;
      if (s.eye.hidesMe(p)) report.hidden++;
      const v = new THREE.Vector3(p.x, p.y + (p.role === 'killer' ? 1.8 : 1.15), p.z).project(s.cam);
      if (Math.hypot(c.x - p.x, c.z - p.z) > (p.role === 'killer' ? 2.4 : 1.6) && pose.pitch > -0.25 && (Math.abs(v.x) > 0.8 || Math.abs(v.y) > 1.1 || v.z > 1)) { if (!s.eye.hidesMe(p) && p.hiding < 0) { s.lost = (s.lost ?? 0) + dt; if (s.lost > 0.4) fault('not in my own picture', s, p, s.lost, state, pose); } } else s.lost = 0;
      if (Math.hypot(c.x - p.x, c.z - p.z) > 1 && blocked(c, p, s.eye.cuts)) fault('something in between', s, p, 1, state, pose);
    }
    // How it moves against the body, turning left out.
    const [dx, dy, dz] = [c.x - p.x, c.y - p.y, c.z - p.z];
    const rel = [dx * Math.sin(pose.yaw) + dz * Math.cos(pose.yaw), dx * Math.cos(pose.yaw) - dz * Math.sin(pose.yaw), dy];
    const last = s.last;
    const cut = cuts.get(s.who) ?? 0;
    const sliding = s.view === 'both';
    if (last && last.cut === cut && w.time - cut > 0.1) {
      // The body itself may be put elsewhere, as when somebody gets up: then it counts how the camera moves.
      const step = Math.min(Math.hypot(rel[0] - last.rel[0], rel[1] - last.rel[1], rel[2] - last.rel[2]), Math.hypot(c.x - last.cam[0], c.y - last.cam[1], c.z - last.cam[2]));
      const most = (sliding ? 60 : s.view === 'first' && state === last.state && !((s.eye as any).back > 0) ? 14 : 34) * dt + 0.05;
      // Somebody my own hands put into a wall, or who is pulled up over an edge, has no way to go but through.
      const stuck = [0.6, 1, 1.4].some((h) => solidsAt(p.x, p.z).some((o) => gap(o, p.x, p.y + h * (p.role === 'killer' ? 1.6 : 1), p.z) < 0.12));
      if (stuck || falls) s.stuck = time;
      if (step > most && time - (s.stuck ?? -9) > 0.4) {
        // Would the place it had, seen from the body, now lie in or behind something solid? Then it had to come in at once, or see through a wall.
        const [b, a, h] = last.rel;
        const there = new THREE.Vector3(p.x + b * Math.sin(pose.yaw) + a * Math.cos(pose.yaw), p.y + h, p.z + b * Math.cos(pose.yaw) - a * Math.sin(pose.yaw));
        const head = [p.x, p.y + (p.status === 'down' || p.limp > 0 ? 0.5 : p.role === 'killer' ? 2.2 : 1.45), p.z];
        const forced = through(head, there, 0.3) || through(last.cam, c, 0.05);
        // Whirling round quicker than once a second, nobody can tell.
        const whirl = Math.abs(turn(last.yaw, pose.yaw)) / dt > 7;
        fault(forced ? 'cuts in front of a wall' : whirl ? 'jumps while whirling round' : 'jumps', s, p, step / dt, `${last.state} to ${state}`, pose);
      }
      // To and fro like a pump.
      const go = rel[0] - last.rel[0];
      if (s.view === 'third' && s.fps === 60) { report.breath += Math.abs(go); report.reach += -rel[0]; report.seconds += dt; }
      if (s.view === 'third' && Math.abs(go) > 0.02) {
        const way = Math.sign(go);
        if (s.ways.at(-1) !== way) { s.ways.push(way); if (s.ways.length > 5) { if (time - s.wayAt < 1.2) fault('pumps', s, p, 1.2 - time + s.wayAt, state, pose); s.ways = [way]; s.wayAt = time; } }
      } else if (time - s.wayAt > 1.2) { s.ways = []; s.wayAt = time; }
    }
    s.last = { rel, cam: [c.x, c.y, c.z], yaw: pose.yaw, at: time, state, cut };
    // The same moment at another rate of pictures.
    const tick = Math.round(time * 1e4);
    if (tick % 3333 < 2 && s.view !== 'both') {
      const key = `${s.who} ${s.view} ${Math.round(time * 3)}`;
      if (s.fps === 60) spots.set(key, [c.x, c.y, c.z, cut, time]);
      else if (time - cut > 1) (later).push([s, key, [c.x, c.y, c.z]]);
    }
  };
  const later: [Watch, string, number[]][] = [];
  const through = (a: number[], b: THREE.Vector3, pad: number) => {
    for (let i = 0; i <= 40; i++) {
      const [x, y, z] = [a[0] + ((b.x - a[0]) * i) / 40, a[1] + ((b.y - a[1]) * i) / 40, a[2] + ((b.z - a[2]) * i) / 40];
      if (landHeight(x, z) > y || inRoof(x, y, z) || solidsAt(x, z).some((o) => gap(o, x, y, z) < pad)) return true;
    }
    return false;
  };
  const blocked = (c: THREE.Vector3, p: Player, cuts: Real['cuts']) => {
    const to = new THREE.Vector3(p.x, p.y + (p.role === 'killer' ? 1.9 : 1.2), p.z);
    const n = 24;
    for (let i = 1; i < n; i++) {
      const [x, y, z] = [c.x + ((to.x - c.x) * i) / n, c.y + ((to.y - c.y) * i) / n, c.z + ((to.z - c.z) * i) / n];
      if (isCut(cuts, x, y, z)) continue;
      if (landHeight(x, z) > y) return true;
      if (solidsAt(x, z).some((o) => (o.r ? o.r > 0.9 : Math.max(o.hx, o.hz) > 0.8 && o.y1 - o.y0 > 0.8) && gap(o, x, y, z) < 0)) return true;
    }
    return false;
  };

  const frames = Math.round(seconds / TICK);
  for (let n = 0; n < frames; n++) {
    const before = w.players.map((p) => ({ x: p.x, y: p.y, z: p.z, yaw: p.yaw, aim: p.aim }));
    for (const p of w.players) game.drive(p, wild.includes(p.id) ? stumble(p) : bots.think(p));
    game.step();
    for (const e of game.events.splice(0)) bots.hear(e);
    for (const p of w.players) steps[p.id] += p.grounded ? (p.speed * TICK) / (p.speed > 5 ? 2.9 : 1.7) : 0;
    // Never the end: more to see that way.
    if (w.phase === 'over') { w.phase = 'play'; w.sailing = 0; for (const p of w.players) if (p.status === 'escaped' && n % 240 === 0) place(p); }
    for (const [fps, clock] of clocks) {
      while (clock.n / fps < (n + 1) * TICK - 1e-9) {
        const time = clock.n / fps;
        const alpha = (time - n * TICK) / TICK;
        const shown = { ...w, players: w.players.map((p, i) => {
          const b = before[i];
          if (Math.hypot(b.x - p.x, b.y - p.y, b.z - p.z) > 3) return { ...p };
          return { ...p, x: b.x + (p.x - b.x) * alpha, y: b.y + (p.y - b.y) * alpha, z: b.z + (p.z - b.z) * alpha, yaw: b.yaw + turn(b.yaw, p.yaw) * alpha };
        }) } as World;
        const yaws = w.players.map((p, i) => before[i].aim + turn(before[i].aim, p.aim) * alpha);
        for (const s of watches) if (s.fps === fps) look(s, shown, 1 / fps, time, yaws);
        clock.n++;
      }
    }
  }
  for (const [s, key, at] of later) {
    const ref = spots.get(key);
    if (ref) (report.drift[`${s.view} ${s.fps}`] ??= []).push(Math.hypot(at[0] - ref[0], at[1] - ref[1], at[2] - ref[2]));
  }
  game.physics.free();
  void clearLine;
  return report;
}
