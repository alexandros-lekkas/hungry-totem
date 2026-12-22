/** The island at night: layers that swell and thin out as you walk, and single sounds in the dark. */
import { DECOR, FALLS, STREAMS, clamp, dist, landHeight, pierPoint, type Vec2 } from '../sim/island';
import { fires, lavaAt, place, roofed, sea } from './ground';
import type { Mixer, Options, Playing, Spot } from './mixer';

const LAYERS = ['night', 'surf', 'lap', 'leaves', 'crickets', 'chorus', 'blood'] as const;
type Layer = (typeof LAYERS)[number];

export interface Mood {
  /** 0 to 1: how close the killer is. The insects notice first. */
  danger: number;
  blood: boolean;
  /** Someone hiding or lying down hears less of the world and more of themselves. */
  hushed: boolean;
}

/** One layer: the same take twice, started far apart, one for each ear. That is wide and costs one buffer. */
class Bed {
  private pair: Playing[] = [];
  level = 0;
  private side = 0;
  constructor(private mix: Mixer, readonly name: Layer) {}

  set(to: number, seconds: number, side = 0): void {
    if (!this.pair.length) {
      if (to < 0.015 || !this.mix.has(this.name)) return;
      this.pair = [this.mix.side(this.name, -0.75, 0), this.mix.side(this.name, 0.75, 4.3, 1)].filter((v) => v !== undefined);
      this.level = 0;
    }
    if (Math.abs(to - this.level) + Math.abs(side - this.side) * to < 0.015 && (to !== 0 || this.level === 0)) return;
    this.side = side;
    if (to === 0) {
      for (const v of this.pair) v.stop(seconds);
      this.pair = [];
    }
    this.level = to;
    this.pair.forEach((v, i) => v.fade(to * (1 + (i ? 0.45 : -0.45) * side), seconds));
  }

  stop(): void {
    for (const v of this.pair) v.stop(0.5);
    this.pair = [];
    this.level = 0;
  }
}

/** What each landmark sounds like: a sound that never stops, and ones that come now and then. */
const LANDMARKS: Record<string, { steady?: string; /** Big halls hum lower than small ones. */ rate?: number; now?: string[]; every?: number; high?: number }> = {
  Lighthouse: { steady: 'draft', rate: 0.75, now: ['groan', 'gull'], every: 13, high: 6 },
  'Fishing Village': { steady: 'ropes', now: ['creak', 'shutter', 'chain', 'creak'], every: 9, high: 2 },
  Circus: { steady: 'canvas', now: ['oldbox', 'creak', 'chain'], every: 15, high: 3 },
  'Old Hotel': { steady: 'draft', rate: 1.3, now: ['creak', 'shutter', 'creak', 'groan'], every: 8, high: 3 },
  'Radio Tower': { steady: 'hum', now: ['static', 'static', 'creak'], every: 8, high: 3 },
  Ruins: { steady: 'draft', now: ['prayer', 'drip', 'drip'], every: 11, high: 1 },
  'Palm Grove': { now: ['rustle', 'creak'], every: 9, high: 4 },
  Hospital: { steady: 'hum', rate: 1.2, now: ['drip', 'drip', 'shutter', 'creak'], every: 8, high: 2 },
  Volcano: { now: ['groan'], every: 14, high: 0 },
  Swamp: { steady: 'frogs', now: ['frog', 'swampy', 'frog', 'swampy', 'drip'], every: 3, high: 0 },
  'Beach Club': { steady: 'canvas', now: ['creak', 'gull', 'chain'], every: 13, high: 2 },
  'Giant Totem': { now: ['prayer', 'prayer', 'drip'], every: 13, high: 3 },
  Shipwreck: { steady: 'ropes', now: ['groan', 'creak', 'groan', 'chain'], every: 8, high: 1 },
  Campground: { steady: 'canvas', now: ['twig', 'rustle'], every: 10, high: 0 },
  Campfire: { now: ['twig', 'owl'], every: 14, high: 1 },
  Temple: { steady: 'draft', rate: 0.85, now: ['prayer', 'drip', 'groan'], every: 12, high: 2 },
  Chapel: { steady: 'draft', rate: 1.15, now: ['creak', 'prayer', 'shutter'], every: 11, high: 3 },
  Waterfall: { now: ['drip', 'frog', 'drip'], every: 7, high: 0 },
  'Old Dock': { steady: 'ropes', now: ['creak', 'chain', 'gull', 'creak'], every: 9, high: 1 },
};

/** What an animal says when it starts doing something. The scene moves them, this only watches. */
const CALLS: Record<string, [name: string, gain: number, also?: string]> = {
  'crab box': ['clack', 1], 'gull crouch': ['gull', 1, 'flap'], 'frog hop': ['plop', 0.3], 'fish hop': ['plop', 0.5], 'rat flee': ['peep', 1], 'rat stare': ['peep', 0.5],
  'bat burst': ['bat', 1, 'flap'], 'monkey pump': ['chatter', 0.9], 'owl fuss': ['hiss', 1], 'parrot jump': ['squawk', 1],
};
export interface Creature extends Vec2 { y: number; kind: string; state: string; fuss: number; stride: number }

const nearest = <T extends Vec2>(list: T[], p: Vec2): T | undefined => list.reduce<T | undefined>((best, q) => (!best || dist(q, p) < dist(best, p) ? q : best), undefined);

export class Ambience {
  private beds: Bed[];
  private burning: ReturnType<typeof fires> = [];
  private trees: Vec2[] = [];
  /** Sounds that stay in one place, by what makes them. */
  private steady = new Map<object | string, Playing>();
  private brooks: Spot[] = [];
  private wait = 0;
  private nextNear = 4;
  private nextFar = 9;
  private beastAt = -30;
  private wind = 0.5;
  private windTo = 0.5;
  private windWait = 0;
  private shore = 60;
  indoors = 0;
  private doing = new Map<Creature, string>();
  private called = new Map<string, number>();
  /** What is around right now, for the test page. */
  now = '';

  constructor(private mix: Mixer) {
    this.beds = LAYERS.map((n) => new Bed(mix, n));
  }

  /** Call when a match starts on a new island. */
  begin(): void {
    this.stop();
    this.burning = fires();
    this.brooks = STREAMS.flat();
    this.trees = DECOR.filter((d) => ['jungle', 'tree', 'palm'].includes(d.kind));
    this.nextNear = 3;
    this.nextFar = 7;
  }

  /** Call often with every animal on the island. */
  wild(all: Creature[]): void {
    const { ear, now } = this.mix;
    for (const a of all) {
      const doing = a.kind === 'owl' && a.fuss > 0.5 ? 'fuss' : a.kind === 'parrot' && a.stride > 0.05 ? 'jump' : a.state;
      const was = this.doing.get(a);
      if (was === doing) continue;
      this.doing.set(a, doing);
      const call = was && CALLS[`${a.kind} ${doing}`];
      // One of a kind at a time: a flock is one sound, not nine.
      if (!call || Math.hypot(a.x - ear.x, a.z - ear.z) > 40 || now - (this.called.get(a.kind) ?? -9) < 0.7) continue;
      this.called.set(a.kind, now);
      const at = { x: a.x, y: a.y, z: a.z };
      this.mix.play(call[0], { at, gain: call[1] });
      if (call[2]) this.mix.play(call[2], { at, wait: 0.12 });
    }
  }

  stop(): void {
    this.doing.clear();
    this.called.clear();
    for (const b of this.beds) b.stop();
    for (const v of this.steady.values()) v.stop(0.4);
    this.steady.clear();
  }

  update(dt: number, ear: { x: number; y: number; z: number; yaw: number }, mood: Mood): void {
    this.windWait -= dt;
    if (this.windWait <= 0) { this.windWait = 5 + Math.random() * 9; this.windTo = 0.25 + Math.random() * 0.75; }
    this.wind += (this.windTo - this.wind) * Math.min(1, dt * 0.35);
    this.wait -= dt;
    if (this.wait <= 0) {
      this.wait = 0.25;
      this.layers(ear, mood);
      this.fixtures(ear);
    }
    this.nextNear -= dt;
    this.nextFar -= dt * (1 + 0.6 * mood.danger);
    if (this.nextNear <= 0) this.nearby(ear, mood);
    if (this.nextFar <= 0) this.faraway(ear, mood);
  }

  private layers(ear: { x: number; y: number; z: number; yaw: number }, { danger, blood, hushed }: Mood): void {
    this.indoors += (roofed(ear) - this.indoors) * 0.35;
    const water = sea(ear);
    const shore = (this.shore += (water.away - this.shore) * 0.25);
    // The sea is over there, so it is louder in that ear.
    const side = (-water.x * Math.cos(ear.yaw) + water.z * Math.sin(ear.yaw)) * clamp(shore / 6, 0, 1);
    const here = place(ear);
    const trees = clamp(this.trees.reduce((n, t) => n + (dist(t, ear) < 22 ? 1 : 0), 0) / 16, 0, 1);
    const inside = 1 - 0.4 * this.indoors;
    const calm = inside * (hushed ? 0.55 : 1);
    // Insects stop when something big walks past. You notice the silence before you know why.
    const scared = (1 - 0.9 * clamp(danger * 1.5, 0, 1)) * (blood ? 0.35 : 1);
    const beach = clamp(1 - (shore - 4) / 42, 0.05, 1) ** 1.5;
    const barren = here.name === 'Volcano' ? 1 - 0.85 * here.in : 1;
    const high = clamp((ear.y - 6) / 12, 0, 1);
    const want: Record<Layer, number> = {
      night: (0.8 + 0.35 * danger) * inside,
      surf: beach * calm * (1.05 + 0.45 * this.wind),
      lap: shore < 9 && landHeight(ear.x, ear.z) < 1.2 ? clamp((9 - shore) / 9, 0, 1) * calm : 0,
      leaves: (0.22 + 0.6 * trees + 0.35 * high) * (0.45 + 0.75 * this.wind) * calm * (1 - 0.35 * beach) * (here.in > 0.5 ? 0.63 : 1),
      crickets: (0.35 + 0.65 * (1 - beach)) * scared * barren * calm,
      chorus: (0.25 + 0.75 * trees + (here.name === 'Swamp' ? 0.5 * here.in : 0)) * (1 - 0.7 * beach) * scared * barren * calm,
      blood: blood ? 0.9 * inside : 0,
    };
    for (const b of this.beds) b.set(want[b.name], b.name === 'crickets' || b.name === 'chorus' ? 1.2 : 1.6, b.name === 'surf' || b.name === 'lap' ? side : 0);
    this.mix.space(this.indoors, 0.45 + 0.55 * trees);
    this.now = `${here.name} ${here.in.toFixed(1)} shore ${shore.toFixed(0)} trees ${trees.toFixed(1)} in ${this.indoors.toFixed(1)}`;
  }

  /** Fires, water, lava and old buildings stay where they are. Only the nearest ones play. */
  private fixtures(ear: Vec2): void {
    const want = new Map<object | string, [name: string, at: Spot, how?: Options]>();
    // One that already burns in your ear stays until another is clearly closer.
    const far = (f: (typeof this.burning)[number]) => (dist(f, ear) / f.big) * (this.steady.has(f) ? 0.8 : 1);
    const flames = this.burning.filter((f) => dist(f, ear) < 27).sort((a, b) => far(a) - far(b));
    for (const f of flames.slice(0, 2)) want.set(f, ['fire', f, { gain: f.big, rate: f.big < 1 ? 1.18 : 0.96 }]);
    const here = place(ear);
    const steady = here.in > 0 ? LANDMARKS[here.name]?.steady : undefined;
    if (steady) want.set(here.name, [steady, here.name === 'Old Dock' ? { ...pierPoint(12), y: 1 } : { x: here.x, z: here.z, y: landHeight(here.x, here.z) + 2 }, { rate: LANDMARKS[here.name].rate ?? 1 }]);
    const pool = lavaAt();
    if (pool && dist(pool, ear) < 60) want.set('lava', ['lava', pool]);
    const fall = nearest(FALLS, ear);
    if (fall && dist(fall, ear) < 60) want.set('falls', ['falls', { x: fall.x, z: fall.z, y: fall.y0 }]);
    // A brook is as long as it is, so what you hear is the bit of it beside you.
    const brook = nearest(this.brooks, ear);
    if (brook && dist(brook, ear) < 23) want.set('stream', ['stream', brook]);

    for (const [key, v] of this.steady) if (!want.has(key)) { v.stop(1); this.steady.delete(key); }
    for (const [key, [name, at, how]] of want) {
      const v = this.steady.get(key);
      if (v) { v.move(at); continue; }
      const made = this.mix.play(name, { at, from: Math.random() * 5, fadeIn: 1, ...how });
      if (!made) continue;
      this.steady.set(key, made);
      // A new place says hello soon.
      if (key === here.name) this.nextNear = Math.min(this.nextNear, 1.2);
    }
  }

  private around(ear: Vec2, near: number, far: number, up: number): { x: number; z: number; y: number } {
    const a = Math.random() * Math.PI * 2;
    const d = near + Math.random() * (far - near);
    const x = ear.x + Math.sin(a) * d;
    const z = ear.z + Math.cos(a) * d;
    return { x, z, y: Math.max(0, landHeight(x, z)) + up };
  }

  /** Something small, close enough to place. */
  private nearby(ear: Vec2 & { y: number }, mood: Mood): void {
    const here = place(ear);
    const own = here.in > 0.15 ? LANDMARKS[here.name] : undefined;
    this.nextNear = (own?.every ?? 6) * (0.6 + Math.random() * 0.9) * (mood.danger > 0.5 ? 1.5 : 1);
    let name = 'rustle';
    let at = this.around(ear, 5, 16, 0.5);
    if (own?.now) {
      name = own.now[Math.floor(Math.random() * own.now.length)];
      // From the place itself, a few steps either side of its middle.
      at = this.around(here, 0, 9, own.high ?? 0);
    } else if (this.shore < 14) name = Math.random() < 0.5 ? 'gull' : 'drip';
    else name = ['rustle', 'twig', 'frog', 'bat', 'rustle', 'creak', 'drip'][Math.floor(Math.random() * 7)];
    if (name === 'bat') at.y += 5;
    // Frogs and birds hold their breath as well.
    if (mood.danger > 0.45 && ['frog', 'gull', 'bat', 'owl'].includes(name)) return;
    this.mix.play(name, { at, gain: 0.7 + Math.random() * 0.4, rate: 0.93 + Math.random() * 0.14 });
  }

  /** Something you will never see. */
  private faraway(ear: Vec2, { danger, blood }: Mood): void {
    this.nextFar = (blood ? 11 : 14) * (0.6 + Math.random() * 0.9);
    // What you will never see stays strange only while it is rare, and it must not cover him.
    const beast = danger < 0.3 && this.mix.now - this.beastAt > (blood ? 30 : 60) && Math.random() < (blood ? 0.8 : 0.3);
    if (beast) this.beastAt = this.mix.now;
    const name = beast ? 'beast' : danger > 0.4 ? 'twig' : ['owl', 'owl', 'twig', 'shutter', 'gull'][Math.floor(Math.random() * 5)];
    const at = this.around(ear, name === 'twig' ? 9 : 34, name === 'twig' ? 20 : 45, 4);
    this.mix.play(name, { at, rate: 0.9 + Math.random() * 0.2 });
  }
}
