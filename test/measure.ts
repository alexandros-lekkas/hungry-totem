/**
 * What a blow looks like against what it does. Plays one chase over a real session (with a pretend line if a guest is in it), draws both bodies
 * from what each screen shows, and measures how near the head of the weapon comes to the runner.
 */
import * as THREE from 'three';
import { vi } from 'vitest';
import { Lobby, type LobbyEvents } from '../src/net/lobby';
import { HostSession, type Session } from '../src/net/session';
import { TICK, idleInput, type Input, type KillerLook, type Player } from '../src/sim/game';
import { LOOSE, isBlocked, landHeight, makeRng, setMovable } from '../src/sim/island';
import { POSED, posing } from '../src/sim/gimmick';
import { propSolids } from '../src/sim/props';
import { FakeNet } from './fakenet';
import { sameLuck } from './play';

const blank = (): unknown => new Proxy(() => undefined, { get: (_t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'data' ? new Uint8ClampedArray(4) : blank()), set: () => true, apply: () => blank() });
const g = globalThis as unknown as Record<string, unknown>;
g.location ??= { search: '', href: 'http://none/', origin: 'http://none' };
g.matchMedia ??= () => ({ matches: false, addEventListener() {} });
g.document ??= { createElement: () => ({ width: 1, height: 1, style: {}, getContext: blank, addEventListener() {} }), createElementNS: () => ({ style: {}, addEventListener() {} }), addEventListener() {}, body: { dataset: {} }, fonts: { load: async () => [] } };
/** The bodies come from their files, not over a network. */
const FILES = import.meta.glob<string>('../src/{people,hands,things}/*.bin', { query: '?url&inline', import: 'default' });
const get = globalThis.fetch;
g.fetch = async (url: string) => { const m = /\/((?:people|hands|things)\/[\w-]+\.bin)/.exec(String(url)); return get(m ? await FILES[`../src/${m[1]}`]() : url); };

const { Person, makeBody, bodiesReady } = await import('../src/render/person');
const { BURSTS } = await import('../src/render/junkmoves');
export const LOOKS: KillerLook[] = ['fisherman', 'clown', 'hermit', 'junkman'];
export async function bodies() {
  for (const k of [...LOOKS, '0']) makeBody(k);
  // Reading them takes as long as it takes.
  while (!bodiesReady()) await new Promise((r) => setTimeout(r, 5));
}

type Drawn = InstanceType<typeof Person>;
const inner = (p: Drawn) => p as unknown as { weapon: THREE.Mesh; mesh: THREE.SkinnedMesh };
/** The end that hurts: points on it, from the fist, z along the handle. */
const heads = new Map<string, THREE.Vector3[]>();
/** His claw has grown on: the last `TIP` metres of it, seen from the elbow. */
const [ELBOW, TIP] = [6, 0.2];
function claw(person: Drawn): THREE.Vector3[] {
  let out = heads.get('claw');
  if (out) return out;
  const { mesh } = inner(person);
  const [pos, bone, much] = ['position', 'skinIndex', 'skinWeight'].map((n) => mesh.geometry.getAttribute(n));
  const all: THREE.Vector3[] = [];
  for (let i = 0; i < pos.count; i++) if ([0, 1, 2, 3].reduce((sum, c) => sum + (bone.getComponent(i, c) === ELBOW ? much.getComponent(i, c) : 0), 0) > 0.5) all.push(new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(mesh.skeleton.boneInverses[ELBOW]));
  const far = Math.min(...all.map((v) => v.y));
  const near = all.filter((v) => v.y < far + TIP);
  out = near.filter((_, i) => i % Math.ceil(near.length / 70) === 0);
  heads.set('claw', out);
  return out;
}
function head(look: string, weapon: THREE.Mesh) {
  let out = heads.get(look);
  if (out) return out;
  const pos = weapon.geometry.getAttribute('position');
  const all = Array.from({ length: pos.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(pos, i));
  const far = Math.max(...all.map((v) => v.z));
  const near = all.filter((v) => v.z > far - (look === 'fisherman' ? 0.36 : 0.36));
  out = near.filter((_, i) => i % Math.ceil(near.length / 70) === 0);
  heads.set(look, out);
  return out;
}
const P = new THREE.Vector3(), M = new THREE.Vector3();
let few: number[] | undefined;
function skin(person: Drawn): Float32Array {
  const { mesh } = inner(person);
  const n = mesh.geometry.getAttribute('position').count;
  few ??= Array.from({ length: 260 }, (_, i) => Math.floor((i * n) / 260));
  const out = new Float32Array(few.length * 3);
  mesh.skeleton.update();
  few.forEach((v, i) => { mesh.getVertexPosition(v, P); P.applyMatrix4(mesh.matrixWorld).toArray(out, i * 3); });
  return out;
}
/** Metres between the head of the weapon and the nearest skin. */
function gap(look: string, killer: Drawn, prey: Drawn): number {
  const { weapon } = inner(killer);
  killer.root.updateMatrixWorld(true); prey.root.updateMatrixWorld(true);
  const s = skin(prey);
  let best = 9;
  const held = weapon ?? inner(killer).mesh.skeleton.bones[ELBOW];
  for (const v of weapon ? head(look, weapon) : claw(killer)) {
    M.copy(v).applyMatrix4(held.matrixWorld);
    for (let i = 0; i < s.length; i += 3) best = Math.min(best, (s[i] - M.x) ** 2 + (s[i + 1] - M.y) ** 2 + (s[i + 2] - M.z) ** 2);
  }
  return Math.sqrt(best);
}

/** Room to run: from where, which way, how steep. */
export interface Lane { x: number; z: number; yaw: number; rise: number }
export function lanes(want: (rise: number) => boolean, long = 26): Lane[] {
  const out: Lane[] = [];
  for (let r = 10; r < 130; r += 3) for (let a = 0; a < 6.28; a += 0.21) for (let yaw = 0; yaw < 6.28; yaw += 0.4) {
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    const at = (m: number, side: number) => [x + Math.sin(yaw) * m + Math.cos(yaw) * side, z + Math.cos(yaw) * m - Math.sin(yaw) * side] as const;
    let ok = true, last = landHeight(x, z);
    const h0 = last;
    if (h0 < 0.8) continue;
    const mid = (landHeight(...at(20, 0)) - landHeight(...at(8, 0))) / 12;
    if (!want(mid)) continue;
    for (let m = 0; m <= long && ok; m += 1) {
      const h = landHeight(...at(m, 0));
      ok = h > 0.6 && Math.abs(h - last) < 0.75;
      last = h;
      for (let s = -4; s <= 4 && ok; s += 1) ok = !isBlocked(...at(m, s)) && !LOOSE.some((o) => Math.hypot(o.x - at(m, s)[0], o.z - at(m, s)[1]) < 1.2);
    }
    if (ok) { out.push({ x, z, yaw, rise: mid }); if (out.length > 3) return out; }
  }
  return out;
}

/** `map`: always this island, whatever luck the match before it has used up. */
export interface Net { delay: number; killer: 'host' | 'guest'; map?: number }
export interface Chase {
  look: KillerLook; lane: Lane;
  /** Metres between them at the start. */
  from: number;
  killerRuns: boolean;
  prey: 'runs' | 'walks' | 'stands' | 'turns' | 'cuts' | 'crosses' | 'comes';
  /** Third person bodies face where they go. */
  first?: boolean;
  /** Metres to the side at the start. */
  side?: number;
  /** He keeps looking ahead, wherever they are. */
  fixed?: boolean;
  /** And stands. */
  still?: boolean;
  /** The Junkman lies there as a part, and strikes so long after the start. */
  leaps?: number;
}
export interface Seen { near: number; at: number; shown: number }
export interface Blow { hit: boolean; swung: boolean; killer: Seen; prey: Seen; clicked: number; dist: number; ahead: number; far: number }

type Tab = { session?: Session; lobby?: Lobby };
export class Room {
  tabs: Tab[];
  host!: HostSession;
  k = 0; q = 0;
  private net: FakeNet;
  constructor(readonly how: Net) {
    // The first island is drawn while the room is made, so the luck must be the same from here on.
    sameLuck();
    this.net = new FakeNet({ delay: how.delay, jitter: 0 });
    this.tabs = ['Host', 'G1'].map((name, i) => {
      const tab: Tab = {};
      const on: LobbyEvents = { members: () => undefined, start: (s) => { tab.session = s; }, closed: () => undefined, waiting: () => undefined, keep: () => undefined };
      tab.lobby = new Lobby('ABCDE', i === 0, { name, look: 0 }, on, this.net.join(name), `key-${name}`, undefined, false);
      return tab;
    });
    this.run(1.5);
    for (let i = 0; i < 40; i++) {
      sameLuck(i + 1);
      if (how.map !== undefined) (this.tabs[0].lobby as unknown as { isle: number }).isle = how.map;
      this.tabs[0].lobby!.start(3);
      this.run(1.5);
      this.host = this.tabs[0].session as HostSession;
      this.k = this.host.game.killer!.id;
      const [h, one] = this.tabs.map((t) => t.session!.me);
      if (this.k === (how.killer === 'host' ? h : one)) { this.q = how.killer === 'host' ? one : h; break; }
    }
    if (this.k !== this.of(how.killer === 'host' ? 0 : 1).me) throw new Error('never the killer');
    (this.host as unknown as { bots: { think(p: Player): Input } }).bots.think = (p) => idleInput(p.aim);
  }
  of(i: number): Session { return this.tabs[i].session!; }
  step(keys: (id: number, s: Session) => Partial<Input> = () => ({})): void {
    this.tabs.forEach(({ session }) => {
      if (!session) return;
      if (session instanceof HostSession) setMovable(propSolids(session.game.world.props));
      const me = session.world.players[session.me];
      session.tick({ ...idleInput(me?.aim ?? 0), ...(me ? keys(session.me, session) : {}) });
      session.frame(1);
    });
    vi.advanceTimersByTime(TICK * 1000);
  }
  run(s: number, keys?: (id: number, s: Session) => Partial<Input>): void { for (let t = 0; t < s; t += TICK) this.step(keys); }

  blow(c: Chase): Blow {
    // Where in a step or a breath a body begins is luck too: up to 0.15 m at the head of the weapon.
    vi.spyOn(Math, 'random').mockImplementation(makeRng(1));
    const w = this.host.game.world;
    const [k, q] = [w.players[this.k], w.players[this.q]];
    const { lane } = c;
    const at = (m: number, side = 0) => { const x = lane.x + Math.sin(lane.yaw) * m + Math.cos(lane.yaw) * side, z = lane.z + Math.cos(lane.yaw) * m - Math.sin(lane.yaw) * side; return { x, z, y: landHeight(x, z) + 0.05 }; };
    Object.assign(w, { phase: 'play', killerWait: 0, killerLook: c.look, bloodMoon: false });
    const put = (p: Player, v: object, yaw: number) => Object.assign(p, { ...v, vx: 0, vy: 0, vz: 0, yaw, aim: yaw, status: 'up', hp: 3, stun: 0, limp: 0, safe: 0, cooldown: 0, windup: 0, stamina: 100, tired: false, rest: 0, carry: -1, grip: -1, heldBy: -1, hiding: -1, snared: 0, speed: 0, here: true, under: 0, guise: -1, food: 0, load: 1 });
    const back = c.prey === 'comes' ? Math.PI : c.prey === 'crosses' ? Math.PI / 2 : 0;
    const begin = c.prey === 'crosses' ? at(c.from + 6.5, -4) : c.prey === 'comes' ? at(c.from + 6) : at(c.from, c.side ?? 0);
    w.players.forEach((p) => { if (p !== k && p !== q) put(p, { x: lane.x + 60, z: lane.z + 60, y: 30 }, 0); });
    w.items.forEach((i) => { if (i.kind === 'totem') Object.assign(i, { x: 0, z: 0 }); });
    put(k, at(0), lane.yaw); put(q, begin, lane.yaw + back);
    (this.host.game as unknown as { prowl: { slow: number } }).prowl.slow = 0;
    this.run(0.7, (id) => ({ yaw: id === this.k ? lane.yaw : lane.yaw + back, first: true }));
    const dt = TICK;
    const draw = this.tabs.map((t) => ({ s: t.session!, k: new Person(makeBody(c.look), true), q: new Person(makeBody('0'), false) }));
    const trail: { x: number; z: number }[] = [];
    const seen = draw.map(() => ({ near: 9, at: 0, shown: 0 }));
    let clicked = -1, dist0 = 0, swings = k.swings, swung = false, far = 0, ahead = 0, t = 0, aim = lane.yaw;
    if (c.leaps !== undefined) { k.guise = POSED; this.run(0.4); }
    const out = draw.map(() => ({ lay: false, t: 9 }));
    const CLICK = c.leaps ?? (c.prey === 'comes' ? 0.35 : 0.9);
    const lies = () => c.leaps !== undefined && clicked < 0;
    let hit = false, after = 0;
    // Nobody falls, so the whole swing can be seen: whether it counted is only noted.
    const game = this.host.game as unknown as { hurt?: (p: Player, by: Player) => void };
    game.hurt = (p) => { hit ||= p === q; };
    const cut = c.prey === 'turns' ? 0.9 : c.prey === 'cuts' ? 1.02 : 9;
    for (; t < 2.6 && after < 0.55 + 2 * this.how.delay / 1000; t += dt) {
      if (swung) after += dt;
      this.step((id, s) => {
        const [me, him] = [s.world.players[this.k], s.world.players[this.q]];
        if (id === this.k) {
          trail.push({ x: him.x, z: him.z });
          // A person follows with the mouse a tenth of a second late.
          const o = trail[Math.max(0, trail.length - 7)];
          const d = Math.hypot(o.x - me.x, o.z - me.z);
          const to = Math.atan2(o.x - me.x, o.z - me.z);
          // After a leap people pass close by him: no hand turns a mouse faster than this, and nobody runs on into whom he already touches.
          const most = c.leaps === undefined ? 9 : 20 * TICK;
          if (d > 0.9 && !c.fixed) aim += Math.max(-most, Math.min(most, Math.atan2(Math.sin(to - aim), Math.cos(to - aim))));
          const there = c.leaps !== undefined && d < 0.9;
          const act = clicked < 0 && t >= CLICK;
          if (act) { clicked = t; dist0 = Math.hypot(him.x - me.x, him.z - me.z); }
          return { mx: c.still || there || lies() ? 0 : Math.sin(aim), mz: c.still || there || lies() ? 0 : Math.cos(aim), yaw: aim, sprint: c.killerRuns, first: c.first ?? false, act };
        }
        if (c.prey === 'stands') return { yaw: lane.yaw, first: false };
        let way = lane.yaw + back;
        // Turns hard as the blow begins, or just before it lands.
        if (t > cut) way += (c.prey === 'turns' ? 1.2 : 1.6) * Math.min(1, (t - cut) / 0.12);
        return { mx: Math.sin(way), mz: Math.cos(way), yaw: way, sprint: c.prey !== 'walks', first: false };
      });
      if (k.swings !== swings && !swung) { swung = true; far = Math.hypot(k.x - q.x, k.z - q.z); ahead = (Math.sin(k.aim) * (q.x - k.x) + Math.cos(k.aim) * (q.z - k.z)) / far; }
      draw.forEach((d, i) => {
        const [a, b] = [d.s.world.players[this.k], d.s.world.players[this.q]];
        const mood = { world: d.s.world } as never;
        // As guise.ts draws him bursting out.
        const o = out[i];
        if (o.lay && !posing(a)) { o.t = 0; d.k.motion.sprung = 0; }
        o.lay = posing(a);
        d.k.fold = (o.t += dt) < BURSTS ? { u: o.t / BURSTS, out: true, at: new THREE.Vector3(a.x, a.y + 0.12, a.z) } : undefined;
        d.k.update(a, dt, t, mood); d.q.update(b, dt, t, mood);
        const s = d.k as unknown as { motion: { swingTime(p: Player): number } };
        const when = s.motion.swingTime(a);
        // The part of the swing in which it comes down.
        if (clicked >= 0 && when > -0.05 && when < 0.16 && b.limp <= 0) { const n = gap(c.look, d.k, d.q); if (n < seen[i].near) seen[i] = { near: n, at: when, shown: Math.hypot(a.x - b.x, a.z - b.z) }; }
      });
    }
    delete game.hurt;
    draw.forEach((d) => { d.k.dispose(); d.q.dispose(); });
    this.run(1.2);
    const [mine, his] = this.how.killer === 'host' ? [0, 1] : [1, 0];
    return { hit, swung, killer: seen[mine], prey: seen[his], clicked, dist: dist0, ahead, far };
  }
}
