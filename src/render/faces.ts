/**
 * What shows on a face for a moment. At rest everybody has the two blank ovals of the drawings and nothing else: that is
 * one mesh. A reaction reshapes the ovals and adds lids and a mouth in the skin of that person, a second mesh that is
 * there only while it lasts and only close by.
 *
 * `Feeling` decides from what everybody nearby can see or hear anyway: hits, falls, what is carried, who lies down.
 * It never asks who the traitor is, whether a tip was true, or for anything only one player is told (test/faces.test.ts).
 */
import * as THREE from 'three';
import { PART_KINDS, type Player, type World } from '../sim/game';
import { clamp, clearLine } from '../sim/island';
import { Pose, RUNS } from '../sim/move';
import { WAKES } from '../sim/musket';
import type { Body } from './bodies';
import { speaks } from './manners';
import type { Mood } from './motion';
import { skinned } from './skin';
import { finest } from './thrift';

const { abs, exp, floor, hypot, max, min, sin, sqrt, PI } = Math;

// --- What a face can do -------------------------------------------------------------------------------------

/**
 * Eyes: width and height against the drawing, upper and lower lid from 0 open to 1 shut, slant (above 0 sad, below 0
 * angry), arch of the line they shut in, and where the ovals slide to. Mouth, in units of half the way between the eyes:
 * half its width, how far it opens up and down, and its corners (above 0 up).
 */
const NAMES = ['wide', 'tall', 'lid', 'low', 'slant', 'arch', 'dx', 'dy', 'mouth', 'up', 'down', 'smile', 'teeth'] as const;
type Name = (typeof NAMES)[number];
export type Look = Record<Name, number>;
export const REST: Look = { wide: 1, tall: 1, lid: 0, low: 0, slant: 0, arch: 0, dx: 0, dy: 0, mouth: 0, up: 0, down: 0, smile: 0, teeth: 0 };
const face = (l: Partial<Look>): Look => ({ ...REST, ...l });

export const LOOKS_OF = {
  calm: face({}),
  // The killer in sight: first all of it, then only the eyes stay large.
  startled: face({ wide: 1.07, tall: 1.15, mouth: 0.24, up: 0.17, down: 0.24, dy: 0.04 }),
  afraid: face({ wide: 1.03, tall: 1.08, lid: 0.2, slant: 0.4, mouth: 0.34, up: 0.03, down: 0.04, smile: -0.25 }),
  scream: face({ wide: 1.08, tall: 1.2, lid: 0.12, slant: 0.42, mouth: 0.36, up: 0.27, down: 0.46, smile: -0.16 }),
  pain: face({ wide: 1.08, lid: 1, low: 1, slant: -0.45, arch: -0.1, mouth: 0.46, up: 0.07, down: 0.09, smile: -0.34 }),
  falling: face({ wide: 1.08, tall: 1.17, mouth: 0.31, up: 0.28, down: 0.42, dy: 0.05 }),
  tired: face({ lid: 0.5, low: 0.1, slant: 0.24, mouth: 0.28, up: 0.14, down: 0.2, dy: -0.04 }),
  cold: face({ lid: 1, low: 1, slant: 0.4, arch: -0.05, mouth: 0.26, up: 0.03, down: 0.05, smile: -0.2 }),
  heavy: face({ wide: 1.03, lid: 0.44, low: 0.14, slant: -0.28, mouth: 0.4, up: 0.035, down: 0.045, smile: -0.32 }),
  joy: face({ wide: 1.06, tall: 0.84, dy: 0.06, mouth: 0.48, up: 0.035, down: 0.2, smile: 0.34 }),
  smile: face({ wide: 1.03, tall: 0.9, dy: 0.04, mouth: 0.44, up: 0.025, down: 0.035, smile: 0.32 }),
  shock: face({ wide: 1.06, tall: 1.17, lid: 0.16, slant: 0.4, mouth: 0.22, up: 0.17, down: 0.25, dy: 0.04 }),
  relief: face({ lid: 1, low: 1, arch: -0.45, mouth: 0.44, up: 0.03, down: 0.06, smile: 0.32 }),
  doubt: face({ lid: 0.46, low: 0.26, slant: -0.12, dx: 0.3, mouth: 0.36, up: 0.03, down: 0.03, smile: -0.15 }),
  stern: face({ lid: 0.34, slant: -0.4, mouth: 0.36, up: 0.03, down: 0.03, smile: -0.08 }),
  sad: face({ lid: 0.42, slant: 0.7, dy: -0.08, mouth: 0.46, up: 0.04, down: 0.04, smile: -0.5 }),
  // Something is gone, and one of these did it.
  accuse: face({ wide: 1.06, tall: 1.12, lid: 0.3, slant: -0.42, mouth: 0.36, up: 0.12, down: 0.26, smile: -0.2 }),
  calling: face({ tall: 1.06, mouth: 0.33, up: 0.22, down: 0.28 }),
  shh: face({ wide: 1.05, tall: 1.05, lid: 0.26, low: 0.2, mouth: 0.15, up: 0.1, down: 0.1 }),
  cosy: face({ lid: 0.55, low: 0.15, arch: -0.2, mouth: 0.44, up: 0.03, down: 0.03, smile: 0.3 }),
  dazed: face({ lid: 0.5, low: 0.18, slant: 0.4, mouth: 0.3, up: 0.05, down: 0.12, smile: -0.2 }),
  // At the end of a match, by the fire: got away with it, and did not.
  proud: face({ lid: 0.3, low: 0.3, arch: -0.2, mouth: 0.5, up: 0.02, down: 0.08, smile: 0.4 }),
  caught: face({ wide: 1.14, tall: 1.36, slant: 0.35, lid: 0.1, dx: 0.5, mouth: 0.36, up: 0.05, down: 0.06, smile: -0.3 }),
  // Killers have eyes only.
  hunting: face({ wide: 1.04, tall: 0.96, lid: 0.3, low: 0.1, slant: -0.35 }),
  flare: face({ wide: 1.22, tall: 1.32 }),
  strike: face({ wide: 1.1, lid: 0.42, low: 0.22, slant: -0.6 }),
  dizzy: face({ lid: 0.4, low: 0.2, slant: 0.3 }),
} satisfies Record<string, Look>;
export type FeelingName = keyof typeof LOOKS_OF;

/** What a borrowed face slips into: a smile that is too wide, under eyes that never shut. */
export const GRIN: Look = face({ wide: 1.22, tall: 1.42, mouth: 2, up: 0.42, down: 0.8, smile: 0.38, teeth: 1 });

/** The furthest any part of a look may go, so nothing leaves the face. */
const MOST: Partial<Look> = { wide: 1.4, tall: 1.6, lid: 1, low: 1, slant: 0.85, dx: 0.6, dy: 0.2, mouth: 0.72, up: 0.36, down: 0.66, smile: 0.62 };
/** On a stage a face has to reach the last row: from 2.5 m on everything it does grows, most at 8 m. Close by it stays as it is. */
export function bold(l: Look, far: number): Look {
  const k = clamp((far - 2.5) / 5.5, 0, 1);
  if (k === 0) return l;
  const out = { ...l };
  for (const n of NAMES) {
    const off = (l[n] - REST[n]) * (1 + k * (n === 'mouth' || n === 'up' || n === 'down' ? 0.9 : n === 'lid' || n === 'low' ? 0.25 : 0.6));
    const most = MOST[n] === undefined ? Infinity : MOST[n]! - REST[n];
    // What is there already is never made less.
    const room = max(most, abs(l[n] - REST[n]));
    out[n] = REST[n] + clamp(off, -room, room);
  }
  return out;
}

/** What each emote looks like. In the order of their numbers, 1 first. */
const EMOTE_FACE: FeelingName[] = ['smile', 'stern', 'calling', 'shh', 'joy', 'cold', 'cosy', 'joy', 'flare'];
const STARES: ReadonlySet<FeelingName> = new Set(['startled', 'scream', 'falling', 'shock', 'flare', 'strike', 'pain']);
/** Seconds each passing reaction stays before it goes. */
const LASTS: Partial<Record<FeelingName, number>> = { startled: 1.5, pain: 0.5, scream: 1.0, joy: 1.9, shock: 1.8, accuse: 1.8, relief: 2.4, flare: 0.8, afraid: 1.2 };
/** What a person carries that is worth a smile, and what makes them strain. */
const PARTS: ReadonlySet<string | undefined> = new Set(PART_KINDS);
const HEAVY: ReadonlySet<string | undefined> = new Set(['battery']);
const NOISE = (t: number) => sin(t * 1.7) * sin(t * 2.9 + 1.3);

/** From what happens to one person to a look, moment by moment. No drawing in here, so tests can run it. */
export class Feeling {
  readonly now: Look = { ...REST };
  name: FeelingName = 'calm';
  /** How far a borrowed face has slipped, 0 to 1. */
  slip = 0;
  private left = 0;
  private then?: FeelingName;
  private hp = NaN;
  private status = '';
  private carry = -1;
  private seen = false;
  private saw = 0;
  private asked = 0;
  private clear = false;
  private air = 0;
  private wet = 0;
  private winded = 0;
  private loud = 0;
  private laid = new Set<number>();
  private known = false;
  private posed = 0;
  private emote = 0;
  private since = 0;

  constructor(private killer: boolean, private soft = 1, private key = '') {}

  private feel(name: FeelingName, then?: FeelingName): void {
    this.name = name;
    this.left = LASTS[name] ?? 1;
    this.then = then;
  }

  update(p: Player, mood: Mood, dt: number, time: number): Look {
    const passing = this.left > 0;
    this.left -= dt;
    if (passing && this.left <= 0) {
      if (this.then) this.feel(this.then);
      // Nobody goes from a scream to nothing.
      else if (this.name === 'scream') this.feel('afraid');
    }
    const lasting = this.killer ? this.hunter(p, mood, dt) : this.person(p, mood, dt);
    if (this.left <= 0) {
      if (this.name === 'falling' && lasting === 'calm') this.feel('afraid');
      else this.name = lasting;
    }
    this.known = true;
    this.hp = p.hp;
    this.status = p.status;
    this.carry = p.carry;
    this.shape(p, mood, dt, time);
    return this.now;
  }

  private person(p: Player, mood: Mood, dt: number): FeelingName {
    const world = mood.world;
    const speed = hypot(p.vx, p.vz);
    const up = p.status === 'up';
    this.air = p.grounded || !up || p.limp > 0 || p.pose === Pose.swim ? 0 : this.air + dt;
    this.wet = p.pose === Pose.swim ? min(this.wet + dt, 6) : max(0, this.wet - dt * 0.8);
    // Nobody is told how tired somebody else is, but everybody sees how long they have been running.
    this.winded = clamp(this.winded + dt * (speed > RUNS && up ? 1 : speed < 1 ? -1.6 : -0.5), 0, 9);

    if (this.known) {
      if (this.status === 'up' && p.status === 'down') this.feel('pain', 'dazed');
      else if (p.hp < this.hp && up) this.feel('pain', 'scream');
      else if (this.status === 'down' && up) this.feel('relief');
      else if (this.carry < 0 && p.carry >= 0 && PARTS.has(world?.items[p.carry]?.kind)) this.feel('joy');
    }
    // The body starts (startle.ts), and the face goes with it.
    if (mood.jolt && this.name !== 'pain' && this.name !== 'scream') this.feel(({ jump: 'startled', no: 'shock', cheer: 'joy', who: 'accuse' } as const)[mood.jolt]);
    if (mood.face) return mood.face;
    if (p.status === 'ghost') return mood.act === 'lose' ? 'sad' : 'calm';
    this.friends(p, world);
    if (p.heldBy >= 0) return 'afraid';
    if (p.status === 'down') return 'dazed';

    const danger = mood.scared > 0 && this.sees(p, mood, dt);
    if (danger && !this.seen && this.left <= 0) this.feel('startled');
    this.saw = danger ? 1.5 : this.saw - dt;
    this.seen = danger || this.saw > 0;
    if (danger && this.name !== 'pain' && mood.scared > 0.85 && up && (speed > 3 || p.snared > 0)) return 'scream';
    if (this.air > 0.42 && p.vy < -4) return 'falling';
    if (p.limp > 0) return 'pain';
    if (p.stun > 0.2) return 'dazed';
    if (danger) return 'afraid';
    if (p.emote) return EMOTE_FACE[p.emote - 1] ?? 'calm';
    if (mood.act === 'win') return 'joy';
    if (mood.act === 'lose') return 'sad';
    if (this.wet > 0.6) return 'cold';
    if (p.carry >= 0 && HEAVY.has(world?.items[p.carry]?.kind)) return 'heavy';
    if (p.grip >= 0) return 'heavy';
    if (this.winded > 5.5 || (this.winded > 2 && speed < RUNS)) return 'tired';
    // Whatever the stone says, true or not, people listen with half an eye on it.
    if (mood.act === 'talk' && mood.look && mood.loud === undefined) return 'doubt';
    return 'calm';
  }

  /** A friend goes down close by, in plain sight. */
  private friends(p: Player, world?: World): void {
    if (!world) return;
    for (const q of world.players) {
      if (q === p || q.id === p.id) continue;
      const lies = q.status === 'down';
      if (lies && !this.laid.has(q.id)) {
        this.laid.add(q.id);
        if (this.known && p.status === 'up' && this.name !== 'pain' && hypot(q.x - p.x, q.z - p.z) < 12 && clearLine(p, q)) this.feel('shock');
      } else if (!lies) this.laid.delete(q.id);
    }
  }

  /** Nothing stands between them and what they look at. Asked five times a second. */
  private sees(p: Player, mood: Mood, dt: number): boolean {
    if (!mood.world || !mood.look) return true;
    this.asked -= dt;
    if (this.asked <= 0) {
      this.asked = 0.2;
      this.clear = clearLine(p, mood.look);
    }
    return this.clear;
  }

  private hunter(p: Player, mood: Mood, dt: number): FeelingName {
    if (p.stun > 0) { this.left = 0; return p.stun > WAKES ? 'dizzy' : 'flare'; }
    const prey = !!mood.look && this.sees(p, mood, 1 / 60);
    if (prey && !this.seen && this.known) this.feel('flare');
    this.saw = prey ? 90 : this.saw - 1;
    this.seen = prey || this.saw > 0;
    if (p.windup > 0) { this.left = 0; return 'strike'; }
    // Late in a killer's emote comes the long stare.
    this.posed = p.emote ? this.posed + dt : 0;
    if (this.posed > 3.3) return 'flare';
    return prey ? 'hunting' : 'calm';
  }

  /** Eases towards the look of what is felt, and adds what never stands still: breath, shivers, glances, speech. */
  private shape(p: Player, mood: Mood, dt: number, time: number): void {
    const { now, name } = this;
    const want: Look = { ...LOOKS_OF[name] };
    const t = time + p.id * 1.37;
    if (name === 'tired') {
      const breath = 0.5 + 0.5 * sin(t * 6.4);
      want.up *= 0.6 + 0.6 * breath;
      want.down *= 0.5 + 0.7 * breath;
      want.lid += 0.08 * (1 - breath);
    } else if (name === 'cold') {
      // Screwed up against the water, with a look now and then to see where they swim.
      if (sin(t * 1.5) < -0.45) Object.assign(want, { lid: 0.42, low: 0.3 });
      want.down *= 1 + 0.7 * sin(time * 58);
      want.dx += 0.04 * sin(time * 47);
    } else if (name === 'heavy' || name === 'pain') want.dx += 0.025 * sin(time * 39);
    else if (name === 'scream') { const gust = 0.82 + 0.22 * sin(t * 3.7); want.up *= gust; want.down *= gust * (1 + 0.07 * sin(time * 31)); want.dx += 0.02 * sin(time * 43); }
    else if (name === 'afraid') {
      // The lip trembles, now more, now less.
      want.smile += 0.09 * sin(time * 23) * max(0, NOISE(t));
      want.slant += 0.06 * NOISE(t * 0.8);
      // Low in the leaves the eyes go from side to side.
      const low = p.pose === Pose.low || p.heldBy >= 0;
      want.dx += (low ? 0.4 : 0.16) * clamp(NOISE(floor(t * 2.6) * 7.3) * 3, -1, 1);
    } else if (name === 'joy') want.down *= 0.9 + 0.18 * sin(t * 9);
    else if (name === 'dizzy') { want.dx += 0.2 * sin(time * 7); want.dy += 0.16 * sin(time * 7 + PI / 2); }

    // Speech: as loud as it is heard, over whatever else the face is doing.
    this.since = p.emote === this.emote ? this.since + dt : 0;
    this.emote = p.emote;
    const says = this.killer ? 0 : max(mood.loud ?? 0, speaks(this.key, p.emote, this.since));
    this.loud += (says - this.loud) * (1 - exp(-(says > this.loud ? 38 : 20) * dt));
    if (this.loud > 0.04 && name !== 'pain' && name !== 'scream') {
      const round = 0.5 + 0.5 * NOISE(t * 5);
      want.mouth = max(want.mouth * 0.8, 0.3 + 0.16 * round);
      want.up = max(want.up * 0.4, 0.03) + this.loud * 0.16;
      want.down = max(want.down * 0.4, 0.03) + this.loud * (0.5 - 0.14 * round);
    }

    if (this.slip > 0) for (const n of NAMES) want[n] += (GRIN[n] - want[n]) * this.slip;

    // Shaking and speaking are fast; feelings come quickly and leave slowly.
    const quick = 1 - exp(-(name === 'pain' || name === 'cold' || this.loud > 0.04 ? 42 : name === 'calm' ? 4.5 : 17) * dt);
    // A mouth closes to a line as wide as it was, and then it is gone; it never shrinks to a dot.
    if (want.mouth === 0) {
      if (now.up + now.down > 0.045) want.mouth = now.mouth / this.soft;
      else now.mouth = 0;
    } else if (now.mouth < want.mouth * 0.7) now.mouth = want.mouth * 0.7 * this.soft;
    for (const n of NAMES) {
      const goal = REST[n] + (want[n] - REST[n]) * this.soft;
      now[n] += (goal - now[n]) * (n === 'dx' && name === 'afraid' ? 1 - exp(-30 * dt) : name === 'calm' && (n === 'up' || n === 'down') ? 1 - exp(-11 * dt) : quick);
      if (abs(now[n] - REST[n]) < 0.002 && want[n] === REST[n]) now[n] = REST[n];
    }
  }

  get resting(): boolean {
    return NAMES.every((n) => this.now[n] === REST[n]);
  }
}

// --- The surface of a face ------------------------------------------------------------------------------------

const [ACROSS, DOWN] = [44, 60];
/** The front of a head as a small map: how far forward it is and how it is painted. Seen from the head's bone. */
interface Chart {
  x: number; y0: number; y1: number;
  /** Forward, then the four numbers of the paint. */
  data: Float32Array;
  chin: number;
}
const charts = new WeakMap<THREE.BufferGeometry, Chart>();
/** When the last one was made ahead of time. */
let charted = -1;

/** The numbers of an attribute as they are meant, without a call for each. */
function numbers(a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute): ArrayLike<number> {
  if (!a.normalized && !(a instanceof THREE.InterleavedBufferAttribute)) return a.array;
  const out = new Float64Array(a.count * a.itemSize);
  for (let i = 0; i < a.count; i++) for (let k = 0; k < a.itemSize; k++) out[i * a.itemSize + k] = a.getComponent(i, k);
  return out;
}

/** Charts that are being made ahead, and how far they are. */
const begun = new WeakMap<THREE.BufferGeometry, { c: Chart; next: number; from: number; count: number }>();

/** With `slice` it works through that many corners of the list and comes back later, without an answer yet. */
function chartOf(g: THREE.BufferGeometry, neck: number, eyeY: number, unit: number, eyeH: number, slice: number): Chart | undefined;
function chartOf(g: THREE.BufferGeometry, neck: number, eyeY: number, unit: number, eyeH: number): Chart;
function chartOf(g: THREE.BufferGeometry, neck: number, eyeY: number, unit: number, eyeH: number, slice = Infinity): Chart | undefined {
  const old = charts.get(g);
  if (old) return old;
  const had = begun.get(g);
  const c: Chart = had?.c ?? { x: unit * 2.1, y0: 0.01, y1: eyeY + eyeH * 1.8, data: new Float32Array(ACROSS * DOWN * 5).fill(-1), chin: 0 };
  const index = g.index!;
  const [pos, col, list] = [numbers(g.getAttribute('position')), numbers(g.getAttribute('color')), index.array];
  const [wide, deepest] = [g.getAttribute('position').itemSize, g.getAttribute('color').itemSize];
  // Never the version for this distance: it changes between two slices.
  const { count, from: start } = had ?? finest(g);
  const px = (x: number) => ((x + c.x) / (2 * c.x)) * (ACROSS - 1);
  const py = (y: number) => ((y - c.y0) / (c.y1 - c.y0)) * (DOWN - 1);
  const [X, Y] = [[0, 0, 0], [0, 0, 0]];
  const first = had?.next ?? start;
  const end = min(start + count, first + slice);
  for (let i = first; i < end; i += 3) {
    const [a, b, d] = [list[i] * wide, list[i + 1] * wide, list[i + 2] * wide];
    if (pos[a + 2] < 0.02 || pos[a + 1] - neck < c.y0 - 0.05 || pos[a + 1] - neck > c.y1 + 0.05 || abs(pos[a]) > c.x + 0.05) continue;
    const [ca, cb, cd] = [list[i] * deepest, list[i + 1] * deepest, list[i + 2] * deepest];
    // Skin, or a beard. Not a brim or a pair of glasses in front of it.
    const kind = floor(col[ca + 3] * 0.5 + 0.02);
    if (kind !== 1 && kind !== 6) continue;
    X[0] = px(pos[a]); X[1] = px(pos[b]); X[2] = px(pos[d]);
    Y[0] = py(pos[a + 1] - neck); Y[1] = py(pos[b + 1] - neck); Y[2] = py(pos[d + 1] - neck);
    const area = (X[1] - X[0]) * (Y[2] - Y[0]) - (X[2] - X[0]) * (Y[1] - Y[0]);
    if (area <= 1e-6) continue;
    for (let y = max(0, Math.ceil(min(Y[0], Y[1], Y[2]))); y <= min(DOWN - 1, floor(max(Y[0], Y[1], Y[2]))); y++) {
      for (let x = max(0, Math.ceil(min(X[0], X[1], X[2]))); x <= min(ACROSS - 1, floor(max(X[0], X[1], X[2]))); x++) {
        const q = ((x - X[0]) * (Y[2] - Y[0]) - (X[2] - X[0]) * (y - Y[0])) / area;
        const r = ((X[1] - X[0]) * (y - Y[0]) - (x - X[0]) * (Y[1] - Y[0])) / area;
        const s = 1 - q - r;
        if (q < -1e-4 || r < -1e-4 || s < -1e-4) continue;
        const z = pos[a + 2] * s + pos[b + 2] * q + pos[d + 2] * r;
        const at = (y * ACROSS + x) * 5;
        if (z <= c.data[at]) continue;
        // Under the chin the neck is further back than any face.
        c.data[at] = z;
        for (let n = 0; n < 4; n++) c.data[at + 1 + n] = col[ca + n] * s + col[cb + n] * q + col[cd + n] * r;
        c.data[at + 4] = max(kind * 2, c.data[at + 4]);
      }
    }
  }
  if (end < start + count) return void begun.set(g, { c, next: end, from: start, count });
  begun.delete(g);
  // Holes take what lies nearest in their row, from the middle outwards, then from the row above.
  const mid = ACROSS >> 1;
  for (let y = DOWN - 1; y >= 0; y--) {
    for (let k = 0; k < ACROSS; k++) {
      const x = mid + (k % 2 ? -(k + 1) >> 1 : k >> 1);
      if (x < 0 || x >= ACROSS) continue;
      const at = (y * ACROSS + x) * 5;
      if (c.data[at] > 0) continue;
      const from = k > 1 ? at + (x < mid ? 5 : -5) : y < DOWN - 1 ? at + ACROSS * 5 : at;
      c.data.copyWithin(at, from, from + 5);
    }
  }
  const deep = (y: number) => c.data[(clamp(Math.round(py(y)), 0, DOWN - 1) * ACROSS + mid) * 5];
  let most = 0;
  for (let y = eyeY; y > c.y0; y -= 0.004) {
    most = max(most, deep(y));
    if (deep(y) < most - unit * 0.55) break;
    c.chin = y;
  }
  charts.set(g, c);
  return c;
}

const SPOT = new Float32Array(5);
function spot(c: Chart, x: number, y: number): Float32Array {
  const u = clamp(((x + c.x) / (2 * c.x)) * (ACROSS - 1), 0, ACROSS - 1.001);
  const v = clamp(((y - c.y0) / (c.y1 - c.y0)) * (DOWN - 1), 0, DOWN - 1.001);
  const [i, j] = [floor(u), floor(v)];
  const [a, b] = [u - i, v - j];
  const at = (j * ACROSS + i) * 5;
  const d = c.data;
  for (let n = 0; n < 5; n++) SPOT[n] = (d[at + n] * (1 - a) + d[at + 5 + n] * a) * (1 - b) + (d[at + ACROSS * 5 + n] * (1 - a) + d[at + ACROSS * 5 + 5 + n] * a) * b;
  return SPOT;
}

const SLOPE = [0, 0, 1];
const FLESH = [0, 0, 0, 0];
/** Which way the face looks at a point. */
function slope(c: Chart, x: number, y: number): void {
  const r = c.x * 0.1;
  const dx = (spot(c, x + r, y)[0] - spot(c, x - r, y)[0]) / (2 * r);
  const dy = (spot(c, x, y + r)[0] - spot(c, x, y - r)[0]) / (2 * r);
  const [a, b] = [clamp(dx, -0.7, 0.7), clamp(dy, -0.7, 0.7)];
  const long = hypot(a, b, 1);
  SLOPE[0] = -a / long; SLOPE[1] = -b / long; SLOPE[2] = 1 / long;
}

// --- Drawing it ------------------------------------------------------------------------------------------------

export const SKIN = skinned(new THREE.MeshStandardMaterial({ vertexColors: true }));
/** Further off than this a face is two pale dots, and stays so. */
const NEAR = 15;
/** Half as deep as this, and turned out by this much, the eyes lie on the head. */
const [DEEP, OUT] = [0.016, 0.32];
const [COS, SIN] = [Math.cos(OUT), Math.sin(OUT)];

const ball = new THREE.SphereGeometry(1, 16, 12);
const BALL = ball.getAttribute('position');
const DOTS = BALL.count;

/** Lids: columns across an eye, and rows from the inside of the edge up over the eye and into the skin. */
const [COLS, ROWS] = [13, [-1, 0, 0.1, 0.35, 0.7, 1, 2]];
const LID = COLS * ROWS.length;
/** Mouth: steps round it, and rings: the dark inside, then the lip. */
const [ROUND, RINGS] = [28, [0, 0.5, 0.85, 1, 1, 2, 3]];
const LIPS = ROUND * RINGS.length;
const POINTS = LID * 4 + LIPS;

const skinIndex = (() => {
  const list: number[] = [];
  const quad = (a: number, b: number, c: number, d: number, turn: boolean) => (turn ? list.push(a, c, b, b, c, d) : list.push(a, b, c, b, d, c));
  for (let l = 0; l < 4; l++) for (let r = 0; r < ROWS.length - 1; r++) for (let c = 0; c < COLS - 1; c++) {
    const at = l * LID + r * COLS + c;
    // Upper lids grow upwards and lower ones down, so they are wound the other way round.
    quad(at, at + 1, at + COLS, at + COLS + 1, l % 2 === 1);
  }
  const lips = LID * 4;
  for (let r = 0; r < RINGS.length - 1; r++) {
    if (r === 3) continue;
    for (let i = 0; i < ROUND; i++) {
      const j = (i + 1) % ROUND;
      quad(lips + r * ROUND + i, lips + (r + 1) * ROUND + i, lips + r * ROUND + j, lips + (r + 1) * ROUND + j, false);
    }
  }
  return new THREE.BufferAttribute(new Uint16Array(list), 1);
})();

/** Where the mouth is between eyes and chin, 0 to 1. The bearded man's is under his moustache. */
const MOUTH_AT: Record<string, number> = { 7: 0.5, 6: 0.6, 3: 0.72 };
/** Small faces have mouths a little larger, or nobody could read them from a few steps away. */
const MOUTH_SIZE: Record<string, number> = { 0: 1.12, 1: 1.3, 2: 1.12, 4: 1.25, 7: 1.35 };
/** How far each killer's eyes may go: the clown's stay in the holes of his mask. */
const HELD_BACK: Record<string, number> = { clown: 0.45 };

/**
 * Working out one face takes a quarter of a millisecond, and when a part goes into the boat all of them change at once.
 * So one in every picture, whoever has waited longest. Close by nobody waits. `last`: when this one was worked out.
 */
let [picture, given, oldest, asks] = [NaN, false, Infinity, Infinity];
export function mayShape(last: number, time: number): boolean {
  if (time !== picture) [picture, given, oldest, asks] = [time, false, asks, Infinity];
  if (!given && last <= oldest) return (given = true);
  // Whoever just had their turn does not hold up the next picture.
  asks = min(asks, last);
  return false;
}

/** The eyes and what a reaction adds to them. Hangs from the head's bone. */
export class Face {
  /** The eyes alone. `view.ts` and `stage.ts` find them by this name. */
  readonly eyes = new THREE.Group();
  readonly feeling: Feeling;
  private ball: THREE.Mesh;
  private skin?: THREE.Mesh;
  private rest: THREE.BufferGeometry;
  private own?: THREE.BufferGeometry;
  private far = 99;
  private drawn = 0;
  private shaped = -1;
  private idle = true;
  /** What was last worked out: a look, how far away, and as a ghost or not. */
  private made?: { look: Look; far: number; ghost: boolean };
  private x: number; private w: number; private h: number; private y: number; private z: number;

  /** `height` is how far the eyes are above the bone they hang from, and `neck` how high that is. */
  constructor(private body: Body, white: THREE.Material, height: number, private neck: number, killer: boolean) {
    const e = body.outfit.eyes;
    const k = body.outfit.build?.head ?? 1;
    this.feeling = new Feeling(killer, HELD_BACK[body.key] ?? 1, body.key);
    [this.x, this.w, this.h, this.z] = [e.x * k, e.w * k, e.h * k, e.z * k];
    this.y = height;
    this.rest = body.geometry.userData.eyes ??= this.oval();
    this.rest.userData.keep = true;
    this.ball = new THREE.Mesh(this.rest, white);
    this.ball.onBeforeRender = (_r, _s, camera) => {
      const [a, b] = [camera.matrixWorld.elements, this.ball.matrixWorld.elements];
      this.far = hypot(a[12] - b[12], a[13] - b[13], a[14] - b[14]);
      this.drawn = 6;
    };
    this.eyes.add(this.ball);
    this.eyes.position.set(0, this.y, this.z);
    this.eyes.name = 'eyes';
    // For their glow: gleam.ts.
    this.eyes.userData.apart = this.x;
  }

  /** `lid` is the blink, 1 open. */
  update(p: Player, mood: Mood, dt: number, time: number, lid: number, first: boolean, ghost: boolean): void {
    const { feeling, eyes, ball: mesh } = this;
    let look: Look = feeling.update(p, mood, dt, time);
    // Nobody blinks at what frightens them.
    if (STARES.has(feeling.name) || feeling.slip > 0.2) lid = max(lid, 1);
    eyes.visible = !first;
    // Its map takes some milliseconds: made now, a slice in every picture, and not in the one where somebody screams.
    if (this.body.ready && !this.body.outfit.eyes.glow && time !== charted && !charts.has(this.body.geometry)) {
      charted = time;
      chartOf(this.body.geometry, this.neck, this.y, this.x, this.h, 24000);
    }
    const idle = (feeling.resting && (lid > 0.97 || ghost)) || first || this.far > NEAR || this.drawn-- <= 0 || !this.body.ready;
    if (idle) {
      if (!this.idle) mesh.geometry = this.rest;
      if (this.skin) this.skin.visible = false;
      eyes.scale.y = lid;
      this.idle = true;
      this.made = undefined;
      return;
    }
    if (!this.own) this.make();
    this.idle = false;
    mesh.geometry = this.own!;
    // Close by, real lids do the blinking. A killer has none: his eyes float in the dark and only get narrow.
    const bare = ghost || this.body.outfit.eyes.glow;
    if (lid < 0.97 && !bare) look = { ...look, lid: max(look.lid, min(1, 1.06 - lid)), low: max(look.low, min(1, 1.06 - lid) ** 3), arch: look.arch - 0.45 * (1 - lid) };
    eyes.scale.y = bare ? lid : max(lid, 1);
    look = bold(look, this.far);
    // A ghost has no skin to make lids of, and cut without them its eyes look bitten: they stay whole and only get lower.
    if (ghost) look = { ...look, tall: look.tall * (1 - 0.4 * look.lid), lid: 0, low: 0, slant: 0 };
    if (this.same(look, ghost)) return;
    if (this.made && this.made.ghost === ghost && this.far > 2.5 && !mayShape(this.shaped, time)) return;
    this.shaped = time;
    // A copy: `look` may be the one that goes on changing.
    this.made = { look: { ...look }, far: this.far, ghost };
    this.stretch(look, ghost ? 0.6 : 1);
    const skin = this.skin;
    if (!skin) return;
    skin.visible = !ghost && (look.lid > 0.02 || look.low > 0.02 || look.mouth > 0.02);
    if (skin.visible) this.flesh(look);
  }

  /** Whether nobody could see a difference from what is there already: less than a small part of a pixel from this far. */
  private same(look: Look, ghost: boolean): boolean {
    const { made } = this;
    if (!made || made.ghost !== ghost || abs(made.far - this.far) > 0.1 * this.far) return false;
    const least = min(0.02, 0.003 * this.far);
    // What opens or shuts altogether is never left out: lids and mouth come and go there.
    for (const n of NAMES) if (abs(look[n] - made.look[n]) > least || (look[n] > 0.02) !== (made.look[n] > 0.02)) return false;
    return true;
  }

  /** For a portrait (portrait.ts): wears exactly this look, close by, whatever is felt. */
  show(look: Look): void {
    if (!this.own) this.make();
    this.made = undefined;
    this.far = 1;
    this.idle = false;
    this.ball.geometry = this.own!;
    this.eyes.visible = this.ball.visible = true;
    this.stretch(look, 1);
    if (!this.skin) return;
    this.skin.visible = look.lid > 0.02 || look.low > 0.02 || look.mouth > 0.02;
    this.skin.receiveShadow = false;
    if (this.skin.visible) this.flesh(look);
  }

  /** How far forward the skin is, beside (1: as far as an eye) and above the eyes. In the bone's own metres. */
  skinAt(across: number, over: number): { x: number; y: number; z: number } {
    const [x, y] = [across * this.x, this.y + over * this.x];
    return { x, y, z: spot(this.chart(), x, y)[0] };
  }

  /** The middle of the mouth, from the head's bone, in the bone's own metres. */
  lips(): { y: number; z: number } {
    const chart = this.chart();
    const y = this.y + (chart.chin - this.y) * (MOUTH_AT[this.body.key] ?? 0.58);
    return { y, z: spot(chart, 0, y)[0] };
  }

  /** Seen from well behind, the head hides the eyes: then they are neither drawn nor worked out. A killer's float in the dark. */
  turned(cam: THREE.Vector3 | undefined, head: ArrayLike<number>): void {
    let shows = true;
    if (cam && !this.body.outfit.eyes.glow) {
      const [x, y, z] = [cam.x - head[12], cam.y - head[13], cam.z - head[14]];
      shows = x * head[8] + y * head[9] + z * head[10] > -0.85 * hypot(x, y, z);
    }
    this.ball.visible = shows;
  }

  /** Gives back what only this face has. The ovals at rest belong to everybody with this look. */
  dispose(): void {
    this.ball.geometry = this.rest;
    this.own?.dispose();
    this.skin?.geometry.dispose();
    this.skin?.removeFromParent();
    this.own = this.skin = undefined;
  }

  /** The two ovals as drawn. */
  private oval(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(DOTS * 6), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(DOTS * 6), 3));
    const round = ball.index!.array;
    g.setIndex(new THREE.BufferAttribute(Uint16Array.from({ length: round.length * 2 }, (_, i) => round[i % round.length] + (i < round.length ? 0 : DOTS)), 1));
    this.ovals(g, REST, 1);
    g.computeBoundingSphere();
    return g;
  }

  /** Makes the skin that moves before anybody looks, so that its shader is built with all the others. */
  ahead(skin = SKIN): void {
    if (this.own) return;
    this.make(skin);
    if (this.skin) this.skin.visible = false;
  }
  private make(skin = SKIN): void {
    const g = this.oval();
    g.boundingSphere!.radius *= 1.5;
    (g.getAttribute('position') as THREE.BufferAttribute).setUsage(THREE.DynamicDrawUsage);
    this.own = g;
    this.made = undefined;
    if (this.body.outfit.eyes.glow) return;
    const s = new THREE.BufferGeometry();
    for (const [name, size] of [['position', 3], ['normal', 3], ['color', 4]] as const) s.setAttribute(name, new THREE.BufferAttribute(new Float32Array(POINTS * size), size).setUsage(THREE.DynamicDrawUsage));
    s.setIndex(skinIndex);
    s.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, this.y, this.z), this.x * 4);
    this.skin = new THREE.Mesh(s, skin);
    this.skin.receiveShadow = true;
    this.eyes.parent!.add(this.skin);
  }

  private stretch(look: Look, much: number): void {
    this.ovals(this.own!, look, much);
    for (const n of ['position', 'normal']) this.own!.getAttribute(n).needsUpdate = true;
  }

  private ovals(g: THREE.BufferGeometry, look: Look, much: number): void {
    const [pos, nor] = [g.getAttribute('position').array, g.getAttribute('normal').array];
    const [w, h] = [this.w * (1 + (look.wide - 1) * much), this.h * (1 + (look.tall - 1) * much)];
    const [ox, oy] = [look.dx * this.w * much, look.dy * this.h * much];
    const flat = 1 - 0.6 * closed(look);
    const [left, right] = [this.follow(-1, ox, oy), this.follow(1, ox, oy)];
    // Stretched, an eye must not sink into the cheek.
    const cheek = g === this.own && this.skin && much === 1 ? this.chart() : undefined;
    let at = 0;
    for (const side of [-1, 1]) for (let i = 0; i < DOTS; i++, at += 3) {
      const x = BALL.getX(i);
      let y = BALL.getY(i);
      let z = BALL.getZ(i);
      const [top, bottom] = [upper(look, x, side), lower(look, x, side)];
      if (top - bottom < 0.08 || closed(look) > 0.85) z = -2;
      else {
        // What the lids leave open: the whole column is squeezed between them, so the mesh never folds.
        const rim = sqrt(max(0, 1 - x * x));
        const [hi, lo] = [clamp(top, -rim, rim), clamp(bottom, -rim, rim)];
        if (rim > 1e-3 && (hi < rim || lo > -rim)) {
          y = lo + ((y + rim) / (2 * rim)) * max(0, hi - lo);
          z = sqrt(max(0, 1 - x * x - y * y)) * (z < -1e-6 ? -1 : 1);
        }
      }
      const [px, pz] = [x * w, z * DEEP * flat];
      pos[at] = side * this.x + ox + px * COS + side * pz * SIN;
      pos[at + 1] = y * h + oy;
      pos[at + 2] = pz * COS - side * px * SIN + (side < 0 ? left : right);
      if (cheek && z >= -1e-6) pos[at + 2] = max(pos[at + 2], spot(cheek, pos[at], this.y + pos[at + 1])[0] - this.z + 0.0012);
      const [nx, ny, nz] = [x / w, y / h, z / DEEP];
      const long = hypot(nx, ny, nz) || 1;
      nor[at] = (nx * COS + side * nz * SIN) / long;
      nor[at + 1] = ny / long;
      nor[at + 2] = (nz * COS - side * nx * SIN) / long;
    }
  }

  private chart(): Chart {
    return chartOf(this.body.geometry, this.neck, this.y, this.x, this.h);
  }

  /** An eye that slides to one side goes round the head with it. A killer's float in the dark. */
  private follow(side: number, ox: number, oy: number): number {
    if (this.body.outfit.eyes.glow || (ox === 0 && oy === 0)) return 0;
    const chart = this.chart();
    const from = spot(chart, side * this.x, this.y)[0];
    return clamp(spot(chart, side * this.x + ox, this.y + oy)[0] - from, -0.02, 0.02) + 0.001;
  }

  /** Lids over the eyes, and the mouth, in the paint of the skin they lie on. */
  private flesh(look: Look): void {
    const g = this.skin!.geometry;
    const [pos, nor, col] = [g.getAttribute('position').array, g.getAttribute('normal').array, g.getAttribute('color').array];
    const chart = this.chart();
    const put = (n: number, x: number, y: number, z: number, nx: number, ny: number, nz: number, shade: number) => {
      const c = spot(chart, x, y);
      const long = hypot(nx, ny, nz) || 1;
      pos[n * 3] = x; pos[n * 3 + 1] = y; pos[n * 3 + 2] = z;
      nor[n * 3] = nx / long; nor[n * 3 + 1] = ny / long; nor[n * 3 + 2] = nz / long;
      col[n * 4] = c[1] * shade; col[n * 4 + 1] = c[2] * shade * (0.75 + 0.25 * shade); col[n * 4 + 2] = c[3] * shade * (0.75 + 0.25 * shade); col[n * 4 + 3] = c[4];
    };
    // Further off the head itself is drawn more simply, so all of this has to lie a little higher.
    const lift = 0.0014 + this.far * 0.0007;

    // --- Lids ---
    const [w, h, deep] = [this.w * look.wide * 1.07, this.h * look.tall * 1.05, (DEEP * 1.16 + lift * 0.5) * (1 - 0.8 * closed(look))];
    let n = 0;
    for (const side of [-1, 1]) for (const low of [false, true]) {
      const shut = low ? look.low : look.lid;
      // The clearest skin round this eye: right at it the paint is in the shade of the eye, which made lids look bruised.
      let best = -1;
      for (let k = 0; k < 8; k++) {
        const near = spot(chart, side * this.x + Math.cos(k * 0.785) * this.w * 1.7, this.y + sin(k * 0.785) * this.h * 1.45);
        const bright = near[1] + near[2] + near[3];
        if (near[4] < 2 || near[4] > 3.95 || bright <= best) continue;
        best = bright;
        for (let n = 0; n < 4; n++) FLESH[n] = near[n + 1];
      }
      FLESH[3] = 3.8;
      const slid = this.follow(side, look.dx * this.w, look.dy * this.h);
      for (const row of ROWS) for (let c = 0; c < COLS; c++, n++) {
        const x = sin(((c / (COLS - 1)) * 2 - 1) * (PI / 2));
        const rim = sqrt(max(0, 1 - x * x)) * (low ? -1 : 1);
        const [top, bottom] = [upper(look, x, side), lower(look, x, side)];
        const done = closed(look);
        // An open lid is folded away at the rim. Shut, the lower one leaves room for the line between them, and the inside of
        // the upper one fills it: a strip with a width of its own, or it would break into dots.
        const line = 0.09 * done * sqrt(max(0, 1 - x * x));
        const edge = low ? max(min(bottom, top) - line, rim) : min(max(top, -abs(rim)), rim);
        const y = edge + (rim - edge) * clamp(row, 0, 1) - (!low && row < 0 ? line * 1.15 : 0);
        let z = sqrt(max(0, 1 - x * x - y * y));
        if (row < 0) z *= low ? 0.62 : 0.62 + 0.36 * done;
        if (shut < 0.02) z = -0.45;
        const out = row > 1 ? 1.2 : 1;
        const [px, pz] = [x * w * out, z * deep];
        // The fold where two lids meet is the only line on the whole face.
        const shade = row < 0 ? 0.88 - 0.5 * done : row === 0 ? 0.88 - (low ? 0.1 : 0.25) * done : row < 0.2 ? 0.97 - 0.05 * done : 1;
        const [X, Y] = [side * this.x + look.dx * this.w + px * COS + side * pz * SIN, this.y + y * h * out + look.dy * this.h];
        let Z = this.z + slid + pz * COS - side * px * SIN;
        // Half shut, a lid keeps some roundness of its own: lit just like the face, the eye looked cut instead of closing.
        const melt = shut < 0.02 ? 1 : max(0.4, 0.8 * done, clamp(row, 0, 1) ** 2);
        slope(chart, X, Y);
        // Never over what grows there: a beard, a brow, a fringe.
        if (shut >= 0.02 && row >= 1) Z = min(spot(chart, X, Y)[0], this.z + slid - side * px * SIN) + (row > 1 ? -0.0025 : max(lift, 0.0022));
        else if (shut >= 0.02) Z = max(Z, spot(chart, X, Y)[0] + 0.0024);
        // Shut, both lie flat in the face, without a ring round them, and the upper one over the lower one.
        if (shut >= 0.02 && row <= 1) Z += (spot(chart, X, Y)[0] + 0.0026 - Z) * done;
        if (low && row <= 0) Z -= 0.0012 * done;
        const [ax, ay, az] = [(x / w) * COS + side * (max(z, 0.1) / deep) * SIN, (y / h) * 0.7, (max(z, 0.1) / deep) * COS - side * (x / w) * SIN];
        const m = (1 - melt) / (hypot(ax, ay, az) || 1);
        put(n, X, Y, Z, ax * m + SLOPE[0] * melt, ay * m + SLOPE[1] * melt, az * m + SLOPE[2] * melt, shade);
        for (let k = 0; k < 3; k++) col[n * 4 + k] = FLESH[k] * shade;
        col[n * 4 + 3] = FLESH[3];
      }
    }

    // --- Mouth ---
    const u = this.x;
    const my = this.y + (chart.chin - this.y) * (MOUTH_AT[this.body.key] ?? 0.58);
    // From ear to ear is as wide as it goes, on small faces too.
    const big = 1 + ((MOUTH_SIZE[this.body.key] ?? 1) - 1) * (1 - min(1, look.teeth));
    const [beard, gone] = [this.body.key === '7', look.mouth <= 0.02];
    const W = max(look.mouth, 0.001) * u * big;
    const there = clamp((look.up + look.down - 0.04) / 0.16, 0, 1);
    // The bearded man shows a lower lip under the dark, as drawn, or nobody could find his mouth.
    if (beard) look = { ...look, down: look.down + 0.13 };
    const [U, D] = [max(look.up, 0.016) * u * big, min(max(look.down, 0.016) * u * big, (my - chart.chin) * 0.86)];
    const bend = (c: number) => look.smile * W * (c * c - 0.4);
    for (const [r, ring] of RINGS.entries()) for (let i = 0; i < ROUND; i++, n++) {
      const a = (i / ROUND) * PI * 2;
      // Rounder than an egg: full at the bottom and at the corners.
      const [ca, sa] = [Math.cos(a), sin(a)];
      const [c, s] = [ca, Math.sign(sa) * abs(sa) ** 0.86];
      const t = min(ring, 1);
      const tall = s > 0 ? U : D;
      // Open, the jaw goes down and takes the corners in a little.
      let x = c * W * t * (1 - 0.07 * max(0, -s) * clamp(D / W, 0, 1));
      let y = my + bend(c * t) + s * tall * t;
      if (r < 4) {
        const z = spot(chart, x, y)[0] + (gone ? -0.03 : lift);
        put(n, x, y, z, 0, 0, 1, 1);
        // A hollow: black under the upper lip, and further down and out the light still finds a little warm red.
        const lit = (beard ? 0 : there) * clamp(t * 1.5 - 0.5, 0, 1) * clamp(0.35 - s * 0.75, 0, 1);
        // Shut it is a crease in the skin, not a stroke of ink.
        const crease = (1 - there) * (0.1 + 0.16 * t * t);
        const skin = spot(chart, x, y);
        col[n * 4] = 0.03 + 0.3 * lit + skin[1] ** 2 * crease; col[n * 4 + 1] = 0.01 + 0.075 * lit + skin[2] ** 2 * crease * 0.75; col[n * 4 + 2] = 0.009 + 0.06 * lit + skin[3] ** 2 * crease * 0.7; col[n * 4 + 3] = 0;
        // Two rows of teeth with gaps between, a dark line where they meet and dark lips round them, so they are read from far off.
        if (look.teeth > 0.02 && i % 3 && (r === 1 || r === 2)) {
          const white = min(1, look.teeth) * there;
          for (let k = 0; k < 3; k++) col[n * 4 + k] += ([1, 0.93, 0.76][k] - col[n * 4 + k]) * white;
        } else if (beard) {
          const lip = clamp((-s * t - 0.12 - 0.3 * there) * 3.5, 0, 1) * (0.3 - 0.16 * t ** 3);
          for (let k = 0; k < 3; k++) col[n * 4 + k] = col[n * 4 + k] * (1 - lip) + FLESH[k] ** 2 * lip;
        }
        continue;
      }
      // Its edge: skin that turns inwards, darker right at the dark, and nothing at all a finger further out.
      const [gx, gy] = [c / W, s / max(tall, W * 0.3)];
      const long = hypot(gx, gy) || 1;
      const off = [0, 0.045, 0.15][r - 4] * u * there;
      x += (gx / long) * off;
      y += (gy / long) * off;
      const z = spot(chart, x, y)[0] + (gone ? -0.03 : r < 6 ? lift : -0.0015);
      slope(chart, x, y);
      const tip = [-0.55, -0.2, 0][r - 4] * there;
      put(n, x, y, z, SLOPE[0] + (gx / long) * tip, SLOPE[1] + (gy / long) * tip, SLOPE[2], [0.72, 0.94, 1][r - 4]);
    }
    for (const name of ['position', 'normal', 'color']) g.getAttribute(name).needsUpdate = true;
  }
}

/** 0 open, 1 shut. */
const closed = (l: Look) => clamp((l.lid + l.low - 1.2) / 0.6, 0, 1);
/** The line the lids shut in. `side` tells which end is the inner one. */
const line = (l: Look, x: number) => -0.12 + l.arch * (0.5 - x * x) * 0.8;
/** The slope of a sad or an angry lid. */
const tilt = (l: Look, x: number, side: number) => l.slant * -side * x * 0.6 * min(1, l.lid * 4) * (1 - 0.4 * l.lid);
/** How far down the upper lid is, and how far up the lower one, on an eye that reaches from -1 to 1. */
function upper(l: Look, x: number, side: number): number {
  const open = 1.12;
  const t = open + (line(l, x) - open) * l.lid + tilt(l, x, side);
  // Its edge bends round the ball of the eye.
  return min(t + 0.5 * (0.4 - x * x) * min(1, l.lid * 3) * (1 - l.lid), 1.12);
}
function lower(l: Look, x: number, side: number): number {
  // Shut, both follow one line.
  const b = -1.12 + (line(l, x) + 1.12) * l.low + tilt(l, x, side) * closed(l);
  const bow = l.arch > 0.2 ? 0.5 * (0.75 - x * x) : -0.6 * (0.4 - x * x);
  return min(b + bow * min(1, l.low * 3) * (1 - l.low), upper(l, x, side) - 0.01);
}
