import { pictureHeight } from '../glass';
/**
 * The last minute of a match and what comes right after it, on the island itself: nobody is moved to another place and
 * nobody is swapped for a copy. The match says who got away. From then on the people here only act it out: the ones
 * aboard run and leap into the boat and ride with it, the others stop at the end of the pier, and the camera swings
 * out over the water and turns back. When nobody got away, everybody gathers round the killer instead.
 */
import { rowedOff } from '../sim/twists';
import { basketAt, flew, placeIn } from '../sim/balloon';
import * as THREE from 'three';
import { calledOff, didWin, type Player, type World } from '../sim/game';
import { BOAT, CAMP, DECOR, SOLIDS, PIER, PIER_SIZE, alongPier, floorAt, gapTo, landHeight, pierPoint, solidsAt, walled } from '../sim/island';
import { Pose } from '../sim/move';
import { EMOTE_TIME, Emote } from '../sim/emotes';
import { FLARE } from '../sim/weight';
import { hide } from './thrift';
import { Motion, type Mood } from './motion';
import type { Person } from './person';
import type { Rocking } from './rocking';
import { swell } from './sea';
import './finale.css';

const { sin, cos, min, max, hypot, atan2, exp } = Math;
const CALM = matchMedia('(prefers-reduced-motion: reduce)').matches;
const ease = (rate: number, dt: number) => 1 - exp(-rate * dt);
const smooth = (t: number) => { const k = min(1, max(0, t)); return k * k * k * (k * (k * 6 - 15) + 10); };
const turnBy = (from: number, to: number) => atan2(sin(to - from), cos(to - from));

const LAMP = new THREE.Color('#ffb670');
const COLD = new THREE.Color('#8fb4ff');

/** What is on the screen besides the picture: nothing, who won, who was what, and then only that and how to go on. */
export type Beat = 'leap' | 'title' | 'roles' | 'quiet';
const BEATS: [Beat, number][] = [['quiet', 6.2], ['roles', 1.9], ['title', 0]];

/** The boat leaves in two pictures: how the rope tears and it goes, and then, from ahead of it, who is in it and what stays behind. */
const TITLE = 6.1;
/** How much longer than any other end that takes, in seconds: whatever follows waits for it. */
const LEAVES_LONGER = 3.9;
/** From letting go to the rope tearing, and from there to the second picture. */
const STRAIN = 0.45;
const PASSES = 1.95;
/** Whoever is aboard sees no cut: a little earlier the camera lets itself be taken along, and this is how long that takes. */
const CATCHES = 0.45;
const JOINS = 1.5;

/**
 * Places in the boat, measured from its middle: to the side, along to the bow, which way they face, and on a bench or standing.
 * Everybody 0.75 m from everybody else, 0.9 m from the mast, and nobody standing in a bench or in the tiller.
 * The best place is yours, the second row is for a full boat.
 */
interface Seat { x: number; z: number; turn: number; bench: boolean }
const SEATS: Seat[] = [
  { x: 0.1, z: 0.85, turn: 0.95, bench: false }, { x: 0.35, z: -1.61, turn: 0.95, bench: true }, { x: 0.35, z: -0.1, turn: 0.95, bench: true }, { x: -0.15, z: -0.84, turn: 0.95, bench: false },
  { x: -0.62, z: -0.05, turn: 1, bench: true }, { x: -0.6, z: -1.61, turn: 1, bench: true }, { x: -0.62, z: 0.75, turn: 1, bench: false },
];
/** The boards you stand on in the boat, and the benches over them. */
const FLOOR = -0.52;
const BENCH = 0.42;
/** The boat lies beside this part of the pier. */
const BERTH = PIER_SIZE.length - 4;
/** Until the motor starts, show each delivery on the plank facing the pier. Side, height of the model origin,
 * along the boat, turn. The propeller's lowest blade is 0.146 m above its origin. A second can sits on the middle bench. */
const CARGO: [number, number, number, number][] = [
  [0.63, -0.004, -1.04, -1.37], [0.63, -0.009, 0, -1.5], [0.63, -0.15, 1.04, -1.45], [-0.54, -0.15, -0.16, -1.25],
];
/** Where parts lie once the motor runs, out of the way of feet. */
const HOLD: [number, number][] = [[-0.5, -0.8], [0.55, -0.8], [-0.1, 0.62], [0.1, -2.5], [0, 1.25], [0, -0.75]];
/** At the end of the pier: how far out, how far to the side. The killer behind them has room for his shoulders. */
const EDGE: [number, number][] = [[23.3, -0.75], [23.2, 0.65], [22.2, -0.1], [21.9, -1.2], [21.8, 1.05], [20.9, -1.25], [20.7, 1.25]];
const LAST: [number, number] = [20, -0.95];
/** Round the killer: to the right of the picture, towards the camera, and how high ghosts float there. The first is yours. */
type Place = [right: number, near: number, up: number];
const ROUND: Place[] = [[1.5, 0.4, 0], [2.5, -0.6, 0], [-2.5, -0.6, 0], [-3.5, -1.0, 0], [3.6, -1.0, 0], [-1.5, -1.0, 0.9], [1.5, -1.2, 0.9], [-4.7, -1.2, 0], [4.8, -1.2, 0]];
/** In a narrow window they float over each other instead of standing in a row. */
const STACK: Place[] = [[0.95, 1.35, 0], [1.05, 1.2, 0.85], [1.6, -0.5, 1.75], [-1.6, -0.5, 1.75], [-2.6, -1.4, 0.2], [2.7, -1.4, 0.2], [0.9, -1.4, 3.3], [-0.95, 1.3, 0]];
/** Called off: everybody stands there alive, he among them. */
const LINE: Place[] = [[1.25, 0.7, 0], [-1.25, 0.7, 0], [2.3, 0.3, 0], [-2.3, 0.3, 0], [3.2, -0.2, 0], [-3.2, -0.2, 0], [4.1, -0.7, 0], [-4.1, -0.7, 0]];
const HUDDLE: Place[] = [[0.75, 1.5, 0], [-0.75, 1.5, 0], [1.3, 0.3, 0], [-1.3, 0.3, 0], [1.5, -1.1, 0], [-1.5, -1.1, 0], [0.6, -2.2, 0], [-0.6, -2.2, 0]];
/** Where else ghosts may float when a wall or a trunk stands before some of those places. */
const spare = (rights: number[], nears: number[], ups: number[]): Place[] => ups.flatMap((up) => rights.flatMap((right) => nears.flatMap((near): Place[] => [[right, near, up], [-right, near, up]])));
const MORE = spare([1.6, 2.6, 3.6, 4.6], [0.3, -0.8], [0, 0.95, 1.6]);
const HIGHER = spare([1, 1.6, 2.3], [1.2, -0.5, -1.4], [0, 0.9, 1.75, 2.6]);
/** How far from the killer the camera ends up. */
const AWAY = 5.6;
/** When the totem takes somebody out of the boat, once the camera is there to see it, how long it holds them up, and how long they fly. */
const PULL = 4.5;
const HELD = 0.65;
const FLIGHT = 0.8;
/** Where it comes up for them, behind the stern. */
const MAW = -5.3;

/** How far the leaves of each plant hang out to the side, m. */
const LEAVES: Record<string, number> = { thick: 1.8, blades: 1.35, fern: 1.35, flower: 1.2, bush: 1.1, reeds: 0.7 };

interface Part {
  p: Player;
  how: 'run' | 'leap' | 'ride' | 'pulled' | 'walk' | 'drift' | 'stay';
  path: { x: number; z: number }[];
  wait: number;
  pace: number;
  /** Which way to face at the end of the path. */
  turn: number;
  mood: Mood;
  won: boolean;
  seat?: Seat;
  leap: { t: number; long: number; high: number; x: number; y: number; z: number };
  since: number;
  until: number;
  /** Round the killer: how high ghosts float there, from the sea. */
  up: number;
  /** Sat in the boat and was a ghost when it left: the totem has them out of it again. */
  owes: boolean;
}

export class Finale {
  /** The match is over and people act out how it ended. */
  on = false;
  /** Seconds since then. */
  t = 0;
  /** How far the boat has left the pier. */
  out = 0;
  /** 0 to 1: a new place comes up out of the dark. */
  bright = 1;
  /** Where to look for lamps. */
  readonly focus = { x: 0, z: 0 };
  /** Rank the lights around the passengers even when they are high above the island. */
  get lightCentre() { return this.basket ?? this.focus; }
  get lightHeight() { return this.basket?.y; }
  /** What moves with the boat. */
  readonly deck = new THREE.Group();
  boats = false;
  /** You are not aboard. */
  private stays = false;
  /** When the last survivor left by air, their picture belongs up there with them. */
  private basket?: { x: number; y: number; z: number; yaw: number };
  /** Seconds since the boat let go. */
  private away = 0;
  /** Seconds since its ropes tore: below 0 while they hold. */
  gone = -9;
  /** How hard it pulls at them, 0 to 1. */
  strain = 0;
  /** The second picture: the camera ahead of the boat looks back. */
  private behind = false;
  /** Somebody who was one of you is not aboard. */
  private missing = false;
  /** Only the one who sold you sails. */
  private sold = false;
  /** Who of those aboard looks back. */
  private last?: Part;
  private cast: Part[] = [];
  private world?: World;
  private persons: Person[] = [];
  private group?: THREE.Group;
  /** Called off: no joy and no gloom. */
  off = false;
  /** You won: the red night lets go and the moon comes through. */
  won = false;
  /** How everybody was a moment before it ended: the match itself forgets who had to be carried. */
  private before: Player['status'][] = [];
  private from = { at: new THREE.Vector3(), turn: new THREE.Quaternion(), fov: 60, high: 0 };
  private far = false;
  /** The way from the killer to the camera. */
  private side = 0;
  private stowed = 0;
  private was = 0;
  /** Where the camera is, to look into it. */
  private eye = { x: 0, y: 2, z: 0 };
  private readonly lens = new THREE.Vector3();
  /** Seconds since the motor caught. */
  private runs = 0;
  /** How strong its wake is, 0 to 1. */
  rush = 0;

  constructor() {
    this.deck.rotation.order = 'YXZ';
    // Whoever has seen enough goes straight on.
    for (const what of ['pointerdown', 'keydown']) addEventListener(what, () => { if (this.on && this.t > 1) this.asked = true; if (this.on && !this.held && this.t > (this.boats ? 1 : this.stands + 0.5)) this.hurried = true; });
  }
  private hurried = false;
  /** A show follows (src/show): it says who was what, and when it is over. */
  held = false;
  release(): void {
    this.held = false;
    // No show after all: the boat still leaves in peace, unless somebody has asked to go on.
    this.hurried = !this.boats || this.asked || this.t > this.stands;
  }
  private asked = false;
  /** Where this one is in the last picture: nowhere, if they lie further back in the mist. */
  spot(i: number): 'boat' | 'jetty' | undefined {
    const a = this.on ? this.cast[i] : undefined;
    if (!a || a.how === 'ride') return a && 'boat';
    const end = pierPoint(...EDGE[0]);
    // The killer may still be on his way there.
    const { x, z } = a.path.at(-1) ?? a.p;
    return Math.hypot(x - end.x, z - end.z) < 5 ? 'jetty' : undefined;
  }
  /** Whether the totem still pulls somebody out of the boat: that takes longer. */
  get pulls(): boolean { return this.boats && this.cast.some((a) => a.owes); }
  /** The red night holds on to them until the rope tears. */
  get waits(): boolean { return this.boats && !this.far && this.gone < 0.3; }
  /** 0 to 1: the mist opens behind them, so that whoever stays can be seen from far out. */
  get airs(): number { return this.on && this.boats ? (this.far ? 1 : smooth(this.gone / PASSES)) : 0; }
  /** How much longer than an end round the fire this one takes. */
  get longer(): number { return this.boats ? LEAVES_LONGER + (this.pulls ? 0.6 : 0) : 0; }
  /** When the camera has arrived, more or less. */
  private get stands(): number { return this.far ? 0.5 : this.boats ? TITLE + (this.pulls ? 0.6 : 0) : 2.4; }
  get beat(): Beat {
    if (this.hurried) return 'quiet';
    const since = this.t - this.stands;
    // With a show to come the words are there while the camera is still on its way.
    if (this.held) return since >= (this.boats ? 0 : -1.1) ? 'title' : 'leap';
    return BEATS.find(([, from]) => since >= (this.boats ? from * 0.6 : from))?.[0] ?? 'leap';
  }

  /** Call first in every frame. Gives the match as it should be drawn. */
  step(world: World, me: number, camera: THREE.PerspectiveCamera, people: Person[], group: THREE.Group, dt: number): World {
    this.stowed += ((world.engine >= 1 ? 1 : 0) - this.stowed) * ease(2, dt);
    if (world.phase !== 'over' || people.length !== world.players.length) {
      if (this.on) camera.clearViewOffset();
      this.on = false;
      this.t = this.out = this.away = 0;
      this.gone = -9;
      this.strain = 0;
      this.behind = false;
      this.bright = 1;
      this.before = world.players.map((p) => p.status);
      return world;
    }
    this.persons = people;
    if (!this.on) {
      // Whoever sailed in the last match is not in this one.
      for (const o of [...this.deck.children]) if (!people.some((p) => p.root === o)) this.deck.remove(o);
      group.add(this.deck);
      this.group = group;
      this.begin(world, me, camera);
    }
    this.t += dt;
    this.bright = min(1, this.bright + dt * 1.3);
    // It lets go when the last one jumps, but waits for nobody long.
    if (this.t > 0.55 && (this.t > 2 || !this.cast.some((a) => a.how === 'run'))) this.away += dt;
    const { away } = this;
    // It pulls at its ropes until they tear, and then it leaps: soon the pier lies far behind them.
    this.gone = away > 0 ? away - STRAIN : -9;
    const g = max(0, this.gone);
    this.strain = this.boats ? smooth(away / (STRAIN * 0.7)) : 0;
    this.behind = this.boats && (this.far || this.gone > PASSES - (this.stays ? 0 : CATCHES));
    if (this.boats) this.out = 0.14 * this.strain + (innerWidth < pictureHeight() ? 19 : this.stays ? 17 : 18) * ((g * g) / (g * g + 13)) + 4 * (1 - exp(-g / 25));
    this.cast.forEach((a) => this.act(a, dt));
    if (this.boats) Object.assign(this.focus, pierPoint(BERTH + this.out * 0.7, 2.4));
    return this.world!;
  }

  /** After a duel both runs hang over them: they stand lower. On a phone held sideways it hangs beside them. */
  private under = 0;
  private begin(world: World, me: number, camera: THREE.PerspectiveCamera): void {
    const { players } = world;
    this.under = world.duel && pictureHeight() > 520 ? 0.15 : 0;
    this.on = true;
    this.hurried = this.asked = false;
    this.t = this.out = this.away = 0;
    this.from.at.copy(camera.position);
    this.from.turn.copy(camera.quaternion);
    this.from.fov = camera.fov;
    this.from.high = camera.view?.enabled ? camera.view.offsetY / camera.view.fullHeight : 0;
    const sailed = players.some((q) => q.status === 'escaped' && !flew(q));
    this.off = calledOff(world);
    this.cast = players.map((q, i) => {
      const p: Player = { ...q, q: [...q.q] as Player['q'], limp: 0, heldBy: -1, grip: -1, hiding: -1, windup: 0, stun: 0, snared: 0, hold: 0, emote: 0, vx: 0, vy: 0, vz: 0, speed: 0, pose: Pose.stand, grounded: true };
      if (this.before[i] === 'down' && p.status === 'escaped') p.status = 'down';
      return { p, how: 'stay', path: [], wait: 0, pace: 5.6, turn: p.yaw, mood: { scared: 0 }, won: !this.off && didWin(q, players, rowedOff(world)), leap: { t: 0, long: 0.55, high: 0.7, x: 0, y: 0, z: 0 }, since: 0, until: 0, up: 0,
        owes: sailed && q.role === 'traitor' && q.status === 'ghost' && this.before[i] !== 'ghost' && hypot(q.x - BOAT.x, q.z - BOAT.z) < 4 };
    });
    this.won = !!this.cast[me]?.won;
    const riders = this.cast.filter((a, i) => (players[i].status === 'escaped' && !flew(players[i])) || a.owes);
    // Whoever left by air is up there already, and stays there.
    const rest = this.cast.filter((a, i) => !riders.includes(a) && !flew(players[i]));
    this.boats = riders.length > 0 || (world.engine >= 1 && rest.some((a) => a.p.role !== 'killer' && a.p.status === 'up'));
    this.basket = !this.boats && flew(players[me]) && world.out?.left
      ? { ...basketAt(world.out, world.time), yaw: world.out.yaw } : undefined;
    if (this.basket && world.out) for (const { p } of this.cast) {
      if (flew(p)) Object.assign(p, placeIn(world.out, p.seat, world.time), { aim: this.basket.yaw, yaw: this.basket.yaw });
    }
    this.stays = players[me]?.status !== 'escaped' || flew(players[me]);
    if (this.boats) this.sail(riders, rest, me);
    else this.gather(rest, me, world.props);
    const mine = players[me];
    const { focus } = this;
    // Between two pictures nobody flies through the air: the first one of the boat is there at once.
    const crew = this.cast.filter((a) => a.p.role !== 'killer');
    this.missing = crew.some((a) => !a.seat);
    this.sold = this.boats && riders.length > 0 && riders.every((a) => a.p.role === 'traitor' && !a.owes);
    this.last = this.sold ? undefined : riders.filter((a) => !a.owes).sort((a, b) => a.seat!.z - b.seat!.z)[0];
    const away = !mine || hypot(camera.position.x - focus.x, camera.position.z - focus.z) > (this.boats ? 30 : 13);
    // Everybody sees it leave, wherever they were.
    this.far = CALM || away && !this.boats;
    this.bright = this.far || away ? 0 : 1;
    this.world = { ...world, players: this.cast.map((a) => a.p) };
  }

  // --- Who goes where ----------------------------------------------------------------------------------------

  private sail(riders: Part[], rest: Part[], me: number): void {
    Object.assign(this.focus, BOAT);
    const gap = (a: Part) => hypot(a.p.x - BOAT.x, a.p.z - BOAT.z);
    // You get the best place, whoever has the furthest to run leaps last.
    [...riders].sort((a, b) => +(b.p.id === me) - +(a.p.id === me)).forEach((a, i) => (a.seat = SEATS[i % SEATS.length]));
    riders.sort((a, b) => gap(a) - gap(b)).forEach((a, i) => {
      const { p } = a;
      p.status = 'up';
      // One lamp is enough, and hands are free to wave.
      p.lantern = false;
      const seat = a.seat!;
      // Whoever the match last saw far away has only just made it.
      if (gap(a) > 12) this.put(a, pierPoint(BERTH - 3 - i, i % 2 ? 0.6 : -0.4), PIER_SIZE.top);
      const wet = p.y < 0.8;
      a.how = 'run';
      a.pace = 6.4;
      a.wait = 0.05 + i * 0.24;
      a.path = wet ? [] : [pierPoint(BERTH + seat.z * 0.8, 1.45)];
      a.leap.long = wet ? 0.8 : 0.56;
      a.leap.high = wet ? 1.0 : 0.62;
    });
    let n = riders.some((a) => a.owes) ? 1 : 0;
    for (const a of rest.sort((q, r) => gap(q) - gap(r))) {
      const { p } = a;
      const killer = p.role === 'killer';
      const { out, side } = alongPier(p);
      const onPier = out > -1 && out < PIER_SIZE.length && Math.abs(side) < PIER_SIZE.halfWidth + 0.3 && p.y > 0.8;
      const [far, aside] = killer ? (rest.some((b) => b !== a && b.p.status !== 'ghost') ? LAST : EDGE[2]) : EDGE[n++ % EDGE.length];
      const goal = pierPoint(far, aside);
      a.turn = PIER.yaw + 0.12;
      if (p.status === 'ghost') {
        a.how = 'drift';
        a.pace = 3;
        a.path = [goal];
        if (gap(a) > 26) this.put(a, pierPoint(far - 9, aside * 2), PIER_SIZE.top);
        continue;
      }
      if (p.status === 'down') {
        // Where the camera sees them, and not in the mist behind everybody.
        if (!onPier) this.put(a, goal, PIER_SIZE.top);
        continue;
      }
      a.how = 'walk';
      a.pace = killer ? 3.1 : 5.4;
      a.path = [goal];
      // Whoever stays behind comes running down the pier a moment too late.
      if (killer ? !onPier || out < 15 : !CALM || !onPier) this.put(a, pierPoint(killer ? 16 : 12.6 - n * 1.1, aside * 0.5), PIER_SIZE.top);
    }
  }

  private put(a: Part, at: { x: number; z: number }, y: number): void {
    Object.assign(a.p, { x: at.x, y, z: at.z, yaw: PIER.yaw, aim: PIER.yaw });
    a.turn = PIER.yaw;
  }

  private gather(rest: Part[], me: number, props: World['props']): void {
    const killer = rest.find((a) => a.p.role === 'killer') ?? rest[0];
    const { p } = killer;
    p.status = 'up';
    p.y = floorAt(p.x, p.z, p.y, 0.3).y;
    Object.assign(this.focus, { x: p.x, z: p.z });
    const [cx, cz] = [this.from.at.x - p.x, this.from.at.z - p.z];
    // Through his own eyes: out in front of him, and round.
    const now = hypot(cx, cz) < 1.5 ? p.yaw : atan2(cx, cz);
    const traitor = !this.off && rest.some((a) => a.p.role === 'traitor');
    const many = rest.length - 1 - +traitor;
    // The shortest swing of the camera, where nothing stands in the way.
    const ways = Array.from({ length: 24 }, (_, i) => now + (i / 24) * Math.PI * 2)
      .map((a) => ({ a, score: this.open(p, a, props) - (hypot(cx, cz) < 13 ? Math.abs(turnBy(now, a)) * 1.3 : 0) })).sort((q, r) => r.score - q.score);
    // And where everybody can be seen. Hidden people only make it worse, so the first that beats all the rest will do.
    let found = this.places(p, ways[0].a, props, traitor, many);
    let best = ways[0].score - found.lost * 9;
    this.side = ways[0].a;
    for (const { a, score } of ways.slice(1)) {
      if (score <= best) break;
      const other = this.places(p, a, props, traitor, many);
      if (score - other.lost * 9 > best) [best, this.side, found] = [score - other.lost * 9, a, other];
    }
    const { sold, free, spot } = found;
    let n = 0;
    // You first: the place in front is the easiest to find.
    rest.sort((a, b) => +(b.p.id === me) - +(a.p.id === me));
    for (const a of rest) {
      a.turn = this.side;
      if (a === killer) continue;
      if (a.p.role === 'traitor' && !this.off) {
        a.p.status = 'up';
        a.how = 'walk';
        a.pace = 2.2;
        a.path = [spot(sold[0], sold[1])];
        if (hypot(a.p.x - p.x, a.p.z - p.z) > 7) this.set(a, spot(-4.6, -1.6));
        continue;
      }
      const [right, near, up] = free[n++ % free.length];
      a.p.status = this.off ? 'up' : 'ghost';
      a.how = this.off ? 'walk' : 'drift';
      a.pace = this.off ? 2.2 : 1.5;
      a.wait = 0.3 * n;
      const goal = spot(right, near);
      a.path = [goal];
      a.up = this.level(p, goal) + up;
      if (a.p.id !== me || hypot(a.p.x - p.x, a.p.z - p.z) > 6) this.set(a, spot(right * 1.7, near - 3.4));
    }
  }

  /** The ground under somebody beside the killer, or in the air where it falls away. */
  private level(p: Player, at: { x: number; z: number }): number { return max(floorAt(at.x, at.z, p.y + 0.3, 0.3).y, landHeight(at.x, at.z), p.y - 0.6); }

  /** Can the camera at the end see somebody who stands here? Not through walls, trunks, loose things and hills. */
  private sees(eye: THREE.Vector3, at: { x: number; z: number }, y: number, props: World['props']): boolean {
    const [dx, dz] = [at.x - eye.x, at.z - eye.z];
    const far = hypot(dx, dz);
    // The head from both ends of the camera's sway, then a little to both sides of it, and the middle.
    for (const [sway, aside, up] of [[-0.3, 0, 1.05], [0.3, 0, 1.05], [0, -0.2, 1.05], [0, 0.2, 1.05], [0, -0.15, 0.5], [0, 0.15, 0.5]]) for (let d = 0.3; d < far - 0.2; d += 0.2) {
      const k = d / far;
      const off = sway * (1 - k) + aside * k;
      const [x, z, h] = [eye.x + dx * k + (dz / far) * off, eye.z + dz * k - (dx / far) * off, eye.y + (y + up - eye.y) * k];
      if (landHeight(x, z) > h) return false;
      // The roots of a big tree are wider than what stops you.
      if (solidsAt(x, z).some((o) => !o.thin && h > o.y0 && h < o.y1 && gapTo(o, x, z) < (o.r > 0.5 && o.y1 - o.y0 > 4 ? 0.45 : 0.05))) return false;
      if (props.some((o) => Math.abs(o.y - h) < 0.45 && hypot(o.x - x, o.z - z) < 0.45)) return false;
    }
    return true;
  }

  /** Who could stand where, seen from this side, and how many would be hidden. */
  private places(p: Player, side: number, props: World['props'], traitor: boolean, many: number): { sold: Place; free: Place[]; lost: number; spot: (right: number, near: number) => { x: number; z: number } } {
    const [s, c] = [sin(side), cos(side)];
    // To the right as the camera sees it, and towards it.
    const spot = (right: number, near: number) => ({ x: p.x + c * right + s * near, z: p.z - s * right + c * near });
    const eye = new THREE.Vector3(p.x + s * AWAY, 0, p.z + c * AWAY);
    eye.y = max(landHeight(eye.x, eye.z) + 0.6, p.y + 1.3);
    const tall = innerWidth < pictureHeight();
    const across = ([right, near]: readonly number[]) => (right * AWAY) / (AWAY - near);
    // The traitor stands beside him, not in a log.
    const beside: Place[] = tall ? [[-1.1, 0.7, 0], [-1.25, 0, 0], [-0.95, 1.4, 0], [1.1, 0.7, 0]] : [[-1.4, 0.45, 0], [-1.7, -0.2, 0], [-1.3, 1.2, 0], [-2.2, 0.3, 0], [1.5, 0.4, 0]];
    const wood = [...props, ...SOLIDS.filter((o) => o.y1 > p.y + 0.15 && o.y0 < p.y + 1.5 && hypot(o.hx, o.hz) < 3 && hypot(o.x - p.x, o.z - p.z) < 6)];
    const walks = (q: { x: number; z: number }) => Math.abs(floorAt(q.x, q.z, p.y + 0.3, 0.3).y - p.y) < 0.9;
    const stands = traitor ? beside.find((b) => { const q = spot(b[0], b[1]); return walks(q) && !wood.some((o) => hypot(o.x - q.x, o.z - q.z) < 1.1) && this.sees(eye, q, floorAt(q.x, q.z, p.y + 0.3, 0.3).y, props); }) : undefined;
    const sold = stands ?? beside[0];
    const taken: Place[] = traitor ? [sold] : [];
    const places = this.off ? (tall ? HUDDLE : LINE) : tall ? STACK : ROUND;
    const near = SOLIDS.filter((o) => hypot(o.x - p.x, o.z - p.z) < 7 + max(o.r, o.hx, o.hz));
    // Nobody in the fire or behind it, in a log, or behind anything or anybody else.
    const fits = (r: Place, room: number): boolean => {
      const [right, toward, up] = r;
      if (taken.some((o) => Math.abs(across(o) - across(r)) < 0.88 * room && Math.abs(o[2] - up) < (tall ? 1.5 : 1.1) * room)) return false;
      const q = spot(right, toward);
      const [dx, dz] = [CAMP.x - q.x, CAMP.z - q.z];
      const along = dx * s + dz * c;
      // From there to the camera, which stands in the middle.
      const aside = dx * c - dz * s + (right * along) / (AWAY - toward);
      // In a narrow window you may float in front of it: that place is the only one where you are easy to find.
      if (up < 0.8 && along > (tall && toward > 1 ? 0.2 : -1.6) && along < AWAY && Math.abs(aside) < 1.35 || up < 0.8 && hypot(dx, dz) < 1.5) return false;
      const floor = this.off ? floorAt(q.x, q.z, p.y + 0.3, 0.3).y : this.level(p, q);
      if (this.off ? !walks(q) : floor > p.y + 1.2) return false;
      const y = floor + up;
      if (near.some((o) => o.y1 > y + 0.15 && o.y0 < y + 1.5 && gapTo(o, q.x, q.z) < 0.3)) return false;
      if (up < 0.8 && props.some((o) => hypot(o.x - q.x, o.z - q.z) < 1.1)) return false;
      return this.sees(eye, q, y, props);
    };
    const free: Place[] = [];
    // Where there is little room they stand closer together, rather than behind a wall.
    for (const room of [1, 0.6]) for (const r of this.off ? places : [...places, ...(tall ? HIGHER : MORE)]) {
      if (free.length >= many) break;
      if (free.includes(r) || !fits(r, room)) continue;
      taken.push(r);
      free.push(r);
    }
    const lost = many - free.length + +(traitor && !stands) + (this.sees(eye, p, p.y + 0.9, props) ? 0 : 5);
    free.push(...places.filter((r) => !free.includes(r)));
    return { sold, free, lost, spot };
  }

  /** 0 to 1: how far a plant that stands here has made way. No leaf hangs between the camera and anybody round the killer. */
  clears(x: number, z: number, kind: string, scale: number): number {
    const wide = LEAVES[kind];
    if (!this.on || this.boats || !wide) return 0;
    const { focus, side } = this;
    const [dx, dz] = [focus.x + sin(side) * AWAY - x, focus.z + cos(side) * AWAY - z];
    if (dx * dx + dz * dz > 150) return 0;
    const free = this.cast.some((a) => {
      const goal = a.path.at(-1) ?? a.p;
      const [gx, gz] = [goal.x - x, goal.z - z];
      // The nearest point of the line from the camera to them.
      const [lx, lz] = [gx - dx, gz - dz];
      const k = min(1, max(0, -(dx * lx + dz * lz) / (lx * lx + lz * lz)));
      return hypot(dx + lx * k, dz + lz * k) < wide * scale * 0.8 + (a.p.role === 'killer' ? 0.5 : 0.3);
    });
    return free ? this.cleared : 0;
  }
  /** The plants sink away while the camera is on its way. */
  get cleared(): number { return !this.on || this.boats ? 0 : this.far ? 1 : smooth(this.t / 0.8); }

  private set(a: Part, at: { x: number; z: number }): void {
    Object.assign(a.p, at, { y: landHeight(at.x, at.z), yaw: this.side, aim: this.side });
  }

  /** How free the view from here towards a direction is. */
  private open(p: Player, a: number, props: World['props']): number {
    const [s, c] = [sin(a), cos(a)];
    let score = 0;
    for (let d = 1; d < AWAY + 1; d += 0.5) {
      const [x, z] = [p.x + s * d, p.z + c * d];
      const land = landHeight(x, z);
      if (walled(x, p.y + 1.1, z, 0.4) || land > p.y + 0.7) { score -= (9 - d) * 1.2; break; }
      score -= Math.abs(land - p.y) * 0.08;
    }
    // Logs and stones right in front of the camera, or where people should be.
    for (const o of SOLIDS) {
      const [dx, dz] = [o.x - p.x, o.z - p.z];
      if (o.y1 < p.y + 0.2 || o.y0 > p.y + 1 || dx * dx + dz * dz > 90) continue;
      const [along, aside] = [dx * s + dz * c, Math.abs(dx * c - dz * s)];
      if (along > 0.4 && along < AWAY + 1 && aside < 1.2 + max(o.r, o.hx, o.hz)) score -= 2;
    }
    for (const o of props) {
      const [dx, dz] = [o.x - p.x, o.z - p.z];
      const [along, aside] = [dx * s + dz * c, Math.abs(dx * c - dz * s)];
      if (along > 0.6 && along < AWAY + 1.5) score -= 8 * min(1, max(0, (3 - aside) / 1.2));
    }
    // A fire in front of them hides half of them.
    for (const o of [CAMP, ...DECOR]) {
      const [dx, dz] = [o.x - p.x, o.z - p.z];
      const along = dx * s + dz * c;
      if (along > 0.6 && along < AWAY + 1 && Math.abs(dx * c - dz * s) < (o === CAMP ? 2.6 : 0.9) + along * 0.12) score -= o === CAMP ? 6 : 1.1;
      // Beside him it takes the place of two people.
      else if (o === CAMP && along > -1.8 && along <= 0.6 && Math.abs(dx * c - dz * s) < 3) score -= 4;
    }
    return score;
  }

  // --- Every frame -------------------------------------------------------------------------------------------

  private act(a: Part, dt: number): void {
    const { p } = a;
    a.wait -= dt;
    a.since += dt;
    const { t } = this;
    if (p.emote && (t > a.until || a.how === 'run' || a.how === 'leap')) p.emote = 0;
    if (this.basket && flew(p)) {
      a.mood.look = this.eye;
      a.mood.face = t < 1.4 ? 'relief' : 'smile';
      if (a.until === 0 && t > 1.2 + p.seat * 0.3) this.does(a, Emote.wave);
      return;
    }
    if (a.how === 'ride' && a.owes && t > PULL) Object.assign(a, { how: 'pulled', since: 0, leap: { ...a.leap, x: p.x, y: p.y, z: p.z } });
    if (a.how === 'pulled') return this.pulled(a);
    if (a.how === 'ride') {
      this.deck.localToWorld(V.set(a.seat!.x, FLOOR, a.seat!.z));
      Object.assign(p, { x: V.x, y: V.y, z: V.z, yaw: PIER.yaw + a.seat!.turn, aim: PIER.yaw + a.seat!.turn });
      const turn = sin(t * 0.9 + p.id * 2.4);
      const { gone, missing } = this;
      // Whoever lost sits still and looks at you: hanging their head, only a hat would be left of them. And nobody dances over the ones they left.
      a.mood.act = a.won && !missing && gone > PASSES + 1.1 && turn > 0.15 ? 'win' : undefined;
      // One look back at those who stay, by turns.
      const left = this.cast.find((b) => b.how === 'pulled') ?? this.cast.find((b) => b.how !== 'ride' && b.p.status !== 'ghost') ?? this.cast.find((b) => b.how !== 'ride');
      // First all of them, while the pier is near, then one, who cannot let go of it.
      const back = left && (left.how === 'pulled' || !this.sold && (gone < PASSES + 0.2 || a === this.last && gone < PASSES + 3.4));
      a.mood.look = back ? { x: left.p.x, y: left.p.y, z: left.p.z } : this.eye;
      // It is over: that takes a moment to reach the face.
      const late = gone - PASSES - 0.25 * (p.id % 3);
      a.mood.face = left?.how === 'pulled' ? 'shock' : this.sold ? (late > 1.2 ? 'proud' : 'stern') : gone < PASSES ? 'afraid' : !a.won ? 'sad' : late < 1.5 ? (a === this.last && missing ? 'sad' : 'relief') : missing ? (a === this.last && back ? 'sad' : 'cosy') : a.mood.act ? undefined : 'smile';
      // One goodbye from the stern, even on a boat that came away half empty.
      if (a === this.last && missing && !this.pulls && !a.until && late > 0.65) this.does(a, Emote.wave);
      if (a.won && !missing && turn < -0.5 && !p.emote && late > 1) this.does(a, Emote.wave);
      return;
    }
    if (a.how === 'leap') {
      const { leap } = a;
      leap.t = min(leap.long, leap.t + dt);
      const k = leap.t / leap.long;
      this.deck.localToWorld(V.set(a.seat!.x, FLOOR, a.seat!.z));
      const [x, z] = [leap.x + (V.x - leap.x) * k, leap.z + (V.z - leap.z) * k];
      p.vx = (V.x - leap.x) / leap.long;
      p.vz = (V.z - leap.z) / leap.long;
      p.vy = (V.y - leap.y + leap.high * 4 * (1 - 2 * k)) / leap.long;
      Object.assign(p, { x, z, y: leap.y + (V.y - leap.y) * k + leap.high * 4 * k * (1 - k), grounded: false });
      p.yaw += turnBy(p.yaw, k < 0.5 ? atan2(p.vx, p.vz) : PIER.yaw + a.seat!.turn) * ease(9, dt);
      p.aim = p.yaw;
      if (k >= 1) {
        a.how = 'ride';
        a.since = 0;
        Object.assign(p, { grounded: true, vx: 0, vy: 0, vz: 0, speed: 0 });
      }
      return;
    }
    const goal = a.path[0];
    if (a.wait > 0) return;
    if (!goal) {
      if (a.how === 'run') {
        a.how = 'leap';
        Object.assign(a.leap, { t: 0, x: p.x, y: p.y, z: p.z });
        return;
      }
      p.speed += (0 - p.speed) * ease(12, dt);
      if (p.speed < 0.05) p.speed = 0;
      this.end(a);
    } else {
      const [dx, dz] = [goal.x - p.x, goal.z - p.z];
      const left = hypot(dx, dz);
      const last = a.path.length === 1 && a.how !== 'run';
      const top = last ? min(a.pace, 0.7 + left * 2.4) : a.pace;
      p.speed += (top - p.speed) * ease(8, dt);
      const go = p.speed * dt;
      if (left <= max(go, 0.05)) a.path.shift();
      else {
        p.x += (dx / left) * go;
        p.z += (dz / left) * go;
        p.vx = (dx / left) * p.speed;
        p.vz = (dz / left) * p.speed;
        p.yaw += turnBy(p.yaw, a.how === 'drift' && left < 1.5 ? a.turn : atan2(dx, dz)) * ease(10, dt);
      }
    }
    if (!a.path.length && a.how !== 'run') {
      p.vx = sin(p.yaw) * p.speed;
      p.vz = cos(p.yaw) * p.speed;
      p.yaw += turnBy(p.yaw, a.turn) * ease(5, dt);
    }
    p.aim = p.yaw;
    const top = alongPier(p);
    const floor = a.how === 'drift' && this.boats ? PIER_SIZE.top : a.how === 'drift' ? max(landHeight(p.x, p.z), a.up) : floorAt(p.x, p.z, p.y, 0.3).y;
    p.y = this.boats && top.out > 0.6 && Math.abs(top.side) < PIER_SIZE.halfWidth ? PIER_SIZE.top : p.y + (max(floor, -0.4) - p.y) * ease(20, dt);
  }

  /** The totem behind the boat while it takes what it is owed: where, how far up out of the water, and whether its mouth is open. */
  get due(): { x: number; z: number; yaw: number; up: number; maw: number } | undefined {
    if (!this.on || !this.boats || !this.cast.some((a) => a.owes)) return undefined;
    const since = this.t - PULL;
    const eaten = since - HELD - FLIGHT;
    const up = smooth((since + 1) / 0.9) * (1 - smooth((eaten - 0.7) / 1.1));
    if (up <= 0) return undefined;
    this.deck.localToWorld(V.set(0, 0, MAW));
    return { x: V.x, z: V.z, yaw: this.deck.rotation.y, up, maw: eaten < -0.05 ? 1 : 0 };
  }

  /** Up out of the boat as if by the collar, a moment in the air with everybody looking, and into its mouth. By weight. */
  private pulled(a: Part): void {
    const { p, leap, since } = a;
    a.mood.act = undefined;
    p.mark = FLARE;
    // Limp like something held up by the collar, and thrown.
    p.limp = 1;
    this.deck.localToWorld(V.set(a.seat!.x, FLOOR, a.seat!.z));
    const up = 2.1 * smooth(since / (HELD * 0.7));
    const k = min(1, max(0, (since - HELD) / FLIGHT));
    if (k <= 0) {
      Object.assign(p, { x: V.x, y: V.y + up, z: V.z, grounded: false, vx: 0, vz: 0, vy: 0 });
      Object.assign(leap, { x: p.x, y: p.y, z: p.z });
      return;
    }
    // Into the mouth that has come up behind the boat. What is left of them drifts back to the pier.
    this.deck.localToWorld(V.set(0, 0.85, MAW + 1.4));
    const y = leap.y + (V.y - leap.y) * k + 0.7 * 4 * k * (1 - k);
    Object.assign(p, { x: leap.x + (V.x - leap.x) * k, y, z: leap.z + (V.z - leap.z) * k, vy: k < 0.5 ? 3 : -5 });
    if (k < 1) return;
    const goal = pierPoint(...EDGE[0]);
    Object.assign(p, { status: 'ghost', mark: 0, limp: 0, grounded: true, vy: 0, speed: 0 });
    Object.assign(a, { how: 'drift', since: 0, wait: 0.35, pace: 4.2, path: [goal], turn: PIER.yaw + 0.12 });
  }

  /** They have come as far as they can. */
  private end(a: Part): void {
    const { p, mood } = a;
    const killer = p.role === 'killer';
    if (!this.boats) {
      mood.act = p.status === 'down' || this.off ? undefined : a.won ? 'win' : 'lose';
      return;
    }
    mood.look = { x: this.deck.position.x, y: this.deck.position.y, z: this.deck.position.z };
    const turn = sin(this.t * 0.7 + p.id * 1.9);
    mood.act = a.won ? 'win' : killer || turn > 0 ? 'lose' : undefined;
    // Wait! Come back!
    if (!killer && !a.won && p.status === 'up' && turn < -0.3 && !p.emote) this.does(a, p.id % 2 ? Emote.come : Emote.wave);
  }

  private does(a: Part, emote: number): void {
    a.p.emote = emote;
    a.until = this.t + min(EMOTE_TIME[emote], 8);
  }

  /** Somebody asks for an emote with a key. */
  emote(who: number, emote: number): void {
    const a = this.cast.find((b) => b.p.id === who);
    if (a) this.does(a, a.p.emote === emote ? 0 : emote);
  }

  /** Draws one person as they act now. False: they are as the match says. */
  play(i: number, person: Person, dt: number, time: number): boolean {
    const a = this.on ? this.cast[i] : undefined;
    if (!a) return false;
    const { p, mood } = a;
    if (a.how !== 'ride') {
      if (person.root.parent === this.deck) {
        this.group!.add(person.root);
        person.moved(p);
      }
      person.update(p, dt, time, mood);
      // The camera starts where your own head was.
      if (hypot(p.x - this.lens.x, p.z - this.lens.z) < (p.role === 'killer' ? 1.8 : 1.1)) person.root.visible = false;
      return true;
    }
    const seat = a.seat!;
    const q: Player = { ...p, x: seat.x, y: FLOOR, z: seat.z, yaw: seat.turn, aim: seat.turn };
    if (person.root.parent !== this.deck) {
      this.deck.add(person.root);
      // The mist may have hidden them where they were, and it does not look after the boat.
      hide(person.root, false);
      person.moved(q);
    }
    const look = mood.look && this.deck.worldToLocal(V.set(mood.look.x, mood.look.y ?? 0, mood.look.z));
    // The boards of the boat are flat, whatever lies under the sea there.
    const { ground } = Motion;
    Motion.ground = (_x, _z, y) => y;
    person.update(q, dt, time, { ...mood, look: look && { x: look.x, y: look.y, z: look.z }, bench: seat.bench ? BENCH : undefined });
    Motion.ground = ground;
    return true;
  }

  /** The boat: it lies on the waves, pulls at its ropes when the motor runs, and leans back when it goes. */
  float(boat: THREE.Object3D, world: World, dt: number, time: number, rocks?: Rocking): number {
    const [s, c] = [sin(PIER.yaw), cos(PIER.yaw)];
    const { out } = this;
    // Before it leaves, the motor coughs, catches, and pulls at the ropes, harder and harder.
    // For a breath after the last turn nothing moves at all.
    const holds = !!rocks?.still;
    this.runs = world.engine >= 1 && !holds ? this.runs + dt : 0;
    const cough = world.engine > 0 && world.engine < 1 ? max(0, sin(time * 9)) ** 3 * 0.5 : this.runs > 0 ? exp(-this.runs * 1.6) : 0;
    const hurry = !this.on && world.sailing > 0 ? 1 - min(1, world.sailing / 12) : 0;
    const tug = hurry * (0.1 + 0.16 * max(0, sin(time * 2.6)) ** 2);
    const [x, z] = [BOAT.x + s * (out + tug), BOAT.z + c * (out + tug)];
    // Bow, stern and both sides each sit on their own bit of wave.
    const pitch = swell(x + s * 2, z + c * 2, time) - swell(x - s * 2, z - c * 2, time);
    const roll = swell(x + c, z - s, time) - swell(x - c, z + s, time);
    const afloat = swell(x, z, time) * 0.8;
    // Everybody who lands in it pushes it down a little.
    let [dip, tip] = [0, 0];
    for (const a of this.cast) if (this.on && a.how === 'ride' && a.since < 1.6) {
      const k = exp(-a.since * 3.2) * sin(a.since * 9);
      dip -= k * 0.09;
      tip -= k * a.seat!.x * 0.16;
    }
    if (rocks && !this.on) { dip += rocks.dip; tip += rocks.tip; }
    const [nod, surge] = rocks && !this.on ? [rocks.nod, rocks.surge] : [0, 0];
    // The bow comes up when the ropes tear, sinks back as it gains way, and claps on every wave after that.
    const g = this.on && this.boats && !CALM ? max(0, this.gone) : 0;
    const push = smooth(g / 0.55) * (0.115 * exp(-max(0, g - 0.9) * 0.75) + 0.04);
    const claps = smooth((g - 0.8) / 0.8) * this.rush;
    const taut = this.on && this.gone < 0 ? this.strain : 0;
    boat.position.set(x + s * surge, 0.6 + afloat + dip + push * 0.12 + claps * 0.05 * Math.abs(sin(out * 0.55)), z + c * surge);
    boat.rotation.set(-pitch * 0.2 - push - claps * 0.03 * sin(out * 1.1) - tug * 0.12 + taut * 0.03 + nod, PIER.yaw, roll * 0.4 + tip + 0.07 * exp(-g * 2.2) * sin(g * 8) + taut * 0.012 * sin(time * 31) + (world.engine > 0 && !holds ? sin(time * 40) * (0.006 + 0.007 * hurry + 0.03 * cough) : 0));
    const { deck } = this;
    deck.position.copy(boat.position);
    deck.rotation.copy(boat.rotation);
    deck.updateMatrix();
    deck.matrixWorld.copy(deck.matrix);
    // Its wake is as strong as it is fast.
    this.rush += ((this.on ? min(1, (out - this.was) / max(dt, 1e-3) / 3.5) : world.engine >= 1 ? 0.12 : 0) - this.rush) * ease(3, dt);
    this.was = out;
    return afloat;
  }

  /** Where the n-th part lies in the boat. */
  stow(n: number, obj: THREE.Object3D): void {
    const [x, z] = HOLD[n % HOLD.length];
    // They have done their work: from here on the picture belongs to the people.
    if (this.on && this.t > 0.8) obj.visible = false;
    const k = this.stowed;
    const [side, height, along, turn] = CARGO[n % CARGO.length];
    this.deck.localToWorld(obj.position.set(side + (x - side) * k, height + (FLOOR + 0.01 - height) * k, along + (z - along) * k));
    obj.quaternion.setFromRotationMatrix(this.deck.matrixWorld);
    obj.rotateY(turn * (1 - k));
  }

  /** The lamp on the mast burns once the motor does. Round the killer: moonlight from behind, and a little from below. */
  lamps(world: World, time: number): { x: number; y: number; z: number; power: number; color?: THREE.Color }[] {
    if (this.on && !this.boats) {
      // Move the existing pair of lights with the basket when the shot leaves the pier.
      const { x, z } = this.basket ?? this.focus;
      const yaw = this.basket?.yaw ?? this.side;
      const [s, c] = [sin(yaw), cos(yaw)];
      const y = this.basket?.y ?? this.cast.find((a) => a.p.role === 'killer')?.p.y ?? 0;
      const at = (right: number, up: number, near: number) => ({ x: x + c * right + s * near, y: y + up, z: z - s * right + c * near });
      const warm = this.basket ? at(-0.65, 2.1, 1.85) : at(-1.2, 1.2, 2.3);
      return [{ ...at(1.3, 2.9, -1.7), power: 22, color: COLD }, { ...warm, power: 13, color: LAMP }];
    }
    if (world.engine < 1 && !this.on) return [];
    const { x, y, z } = this.deck.localToWorld(new THREE.Vector3(0, 1.55, 2.25));
    // It swings on its hook, wilder the closer the end is.
    const wild = this.on ? 0.3 : 0.1 + 0.2 * (1 - min(1, world.sailing / 12));
    // On their faces, from where you look at them.
    const face = this.on ? this.deck.localToWorld(new THREE.Vector3(2.3, 1.5, 0.3)) : undefined;
    return [...(face ? [{ x: face.x, y: face.y, z: face.z, power: (this.sold ? 8 : 12) * min(1, this.t / 1.2), color: this.sold ? COLD : LAMP }, ...this.left()] : []), { x: x + sin(time * 2.7) * wild, y: y + 0.1 * cos(time * 5.4) * wild, z: z + sin(time * 2.3 + 1) * wild, power: 10 }];
  }

  /** Enough light on the killer to see how he takes it. */
  private left(): { x: number; y: number; z: number; power: number; color?: THREE.Color }[] {
    const p = this.cast.find((a) => a.p.role === 'killer')?.p;
    if (!p) return [];
    const [s, c] = [sin(PIER.yaw + 0.5), cos(PIER.yaw + 0.5)];
    return [{ x: p.x + s * 1.9, y: p.y + 2.1, z: p.z + c * 1.9, power: (this.behind ? 15 : 9) * min(1, this.t / 2), color: COLD }];
  }

  // --- The camera --------------------------------------------------------------------------------------------

  /** Turns the camera so far, and opens it so wide, that nobody is cut by the edge of the window. Those far behind only count when it costs little. */
  private fit(at: THREE.Vector3, to: THREE.Vector3, most: number): number {
    const way = atan2(to.x - at.x, to.z - at.z);
    const reach = (a: Part): [number, number] => {
      const goal = a.path.at(-1) ?? a.p;
      const [x, z] = a.seat && a.how !== 'pulled' && a.how !== 'drift' ? (this.deck.localToWorld(V.set(a.seat.x, 0, a.seat.z)), [V.x, V.z]) : [goal.x, goal.z];
      const [side, off] = [turnBy(way, atan2(x - at.x, z - at.z)), hypot(x - at.x, z - at.z)];
      const wide = (a.p.role === 'killer' ? 1.0 : 0.6) / max(off, 1);
      return [side - wide, side + wide];
    };
    const near = this.cast.filter((a) => !flew(a.p) && (!this.boats || a.seat)).map(reach);
    if (!near.length) return most;
    const open = (low: number, top: number) => min(most, (innerWidth * 0.485) / Math.tan(min(1.2, (top - low) / 2)));
    let [low, top] = [min(...near.map((r) => r[0])), max(...near.map((r) => r[1]))];
    const least = open(low, top) * 0.82;
    if (this.boats) for (const [a, b] of this.cast.filter((c) => !c.seat && c.p.status !== 'down').sort((c, d) => +(d.p.role === 'killer') - +(c.p.role === 'killer')).map(reach)) {
      if (open(min(low, a), max(top, b)) >= least) [low, top] = [min(low, a), max(top, b)];
    }
    // Whatever is left over goes to both sides.
    const turn = way + (low + top) / 2;
    const off = hypot(to.x - at.x, to.z - at.z);
    const k = 1;
    to.x += (at.x + sin(turn) * off - to.x) * k;
    to.z += (at.z + cos(turn) * off - to.z) * k;
    return open(low, top);
  }

  shoot(camera: THREE.PerspectiveCamera, time: number): void {
    if (!this.on) return;
    const { t } = this;
    const [at, to] = [new THREE.Vector3(), new THREE.Vector3()];
    const drift = CALM ? 0 : 1;
    const tall = innerWidth < pictureHeight();
    if (this.basket) {
      const { x, y, z, yaw } = this.basket;
      const back = CALM ? 1 : smooth((t - 0.4) / 4.5);
      const turn = yaw + 0.18 * drift * (1 - 2 * back);
      const d = (tall ? 6 : 4) + 2.4 * back;
      camera.position.set(x + sin(turn) * d, y + 1.6 + back, z + cos(turn) * d);
      camera.lookAt(x, y + 1.45 + 0.38 * back, z);
      camera.fov = tall ? 55 : 44;
      camera.clearViewOffset();
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      this.lens.copy(camera.position);
      this.eye.x = camera.position.x;
      this.eye.y = camera.position.y;
      this.eye.z = camera.position.z;
      return;
    }
    const { from } = this;
    // How wide what matters is, seen from there, and where the middle of it stands in the window.
    let span: number;
    let high: number;
    const k = this.far || this.boats ? 1 : smooth((t - 0.2) / 2.8);
    if (this.boats && !this.far && (!this.behind || !this.stays)) this.leaves(camera, tall);
    if (this.boats && !this.behind) return;
    const joins = this.boats && !this.far && !this.stays ? smooth((this.gone - PASSES + CATCHES) / JOINS) : 1;
    START.position.copy(camera.position);
    START.quaternion.copy(camera.quaternion);
    START.fov = camera.fov;
    if (this.boats) {
      const o = BERTH + this.out;
      // Close to their faces first, and then slowly away from them, until there is mostly sea.
      const back = CALM ? 1 : smooth((this.gone - PASSES) / 5.5 + 0.12);
      const [ahead, side, up] = tall ? [4.2 + 0.9 * back, 7.2 + 1.6 * back, 2.3 + 0.9 * back] : [2.2 + 1.2 * back, 7.4 + 1.9 * back, 1.35 + 0.8 * back];
      const [sway, rise] = [sin(time * 0.13) * 0.35 * drift, sin(time * 0.6) * 0.05 * drift];
      const end = pierPoint(o + ahead + sway, side);
      const look = tall ? pierPoint(o - 2.0, 2.4) : pierPoint(o - 1.9, 2.8);
      at.set(end.x, up + rise, end.z);
      to.set(look.x, tall ? 1.3 : 1.25, look.z);
      [span, high] = tall ? [0.56, 0.52] : [0.95, 0.57];
      camera.position.copy(at);
    } else {
      const { x, z } = this.focus;
      const a = this.side + sin(time * 0.12) * 0.05 * drift;
      const y = this.cast.find((b) => b.p.role === 'killer')?.p.y ?? landHeight(x, z);
      at.set(x + sin(a) * AWAY, 0, z + cos(a) * AWAY);
      at.y = max(landHeight(at.x, at.z) + 0.6, y + 1.3);
      to.set(x, y + 1.3, z);
      [span, high] = [tall ? 0.6 : 1.2, (tall ? 0.58 : 0.6) + this.under];
      // Round him in an arc, never through him.
      const [rx, rz] = [from.at.x - x, from.at.z - z];
      const r = hypot(rx, rz);
      const turn = r < 1.5 ? a : atan2(rx, rz) + turnBy(atan2(rx, rz), a) * k;
      const far = r + (AWAY - r) * (r < AWAY ? 1 - (1 - k) ** 2 : k);
      // Out of his own eyes there is no round, only back.
      if (r < 1.5) camera.position.lerpVectors(from.at, at, k);
      else camera.position.set(x + sin(turn) * far, from.at.y + (at.y - from.at.y) * k, z + cos(turn) * far);
    }
    const f = this.fit(at, to, min(innerWidth / span, pictureHeight() * (this.boats ? 1.2 : 0.95)));
    const fov = (2 * Math.atan(pictureHeight() / 2 / f) * 180) / Math.PI;
    LOOK.position.copy(camera.position);
    LOOK.lookAt(to);
    // Straight from your eyes to those who leap, or to the killer.
    // Never upside down or over the ground on the way: only round and up or down.
    const w = this.far || this.boats ? 1 : smooth(t / 1.5);
    const [e, g] = [E1.setFromQuaternion(from.turn), E2.setFromQuaternion(LOOK.quaternion)];
    camera.quaternion.setFromEuler(E1.set(e.x + (g.x - e.x) * w, e.y + turnBy(e.y, g.y) * w, e.z * (1 - w)));
    Object.assign(this.eye, { x: at.x, y: at.y - 1.2, z: at.z });
    camera.fov = from.fov + (fov - from.fov) * k;
    if (joins < 1) {
      camera.position.lerpVectors(START.position, camera.position, joins);
      camera.quaternion.slerpQuaternions(START.quaternion, camera.quaternion.clone(), joins);
      camera.fov = START.fov + (fov - START.fov) * joins;
    }
    // The sky over them stays free for who won.
    camera.setViewOffset(innerWidth, pictureHeight(), 0, ((0.5 - high) * k + from.high * (1 - k)) * pictureHeight() * joins, innerWidth, pictureHeight());
    camera.updateMatrixWorld();
    this.lens.copy(camera.position);
  }

  /** The first picture: low over the water, where the boat comes past, or over the shoulders of those who stay. */
  private leaves(camera: THREE.PerspectiveCamera, tall: boolean): void {
    const { t, gone } = this;
    const g = max(0, gone);
    const spot = this.stays ? pierPoint(12.4 + 0.3 * t, -0.4) : pierPoint(BERTH + (tall ? 8.4 : 7.6) - 0.12 * t, tall ? 5.9 : 6.4);
    camera.position.set(spot.x, this.stays ? 4.2 - 0.08 * t : 1.05 + 0.06 * t, spot.z);
    // The jolt when the rope tears, and the wash when it comes by.
    const jolt = 0.05 * exp(-g * 5) * +(gone > 0) + 0.02 * exp(-((g - 1.7) ** 2) * 6);
    this.deck.localToWorld(V.set(jolt * sin(t * 47), this.stays ? 0.5 : 0.62 + jolt * sin(t * 61), this.stays ? -0.6 : 0.2));
    // Between the boat and those at the edge.
    if (this.stays) V.lerp(V1.set(pierPoint(23).x, 2, pierPoint(23).z), 0.4);
    LOOK.position.copy(camera.position);
    LOOK.lookAt(V);
    camera.quaternion.copy(LOOK.quaternion);
    camera.fov = this.stays ? (tall ? 68 : 46) - 2 * t : tall ? 60 : 42;
    camera.setViewOffset(innerWidth, pictureHeight(), 0, 0, innerWidth, pictureHeight());
    camera.updateMatrixWorld();
    Object.assign(this.eye, { x: camera.position.x, y: camera.position.y - 1.2, z: camera.position.z });
    this.lens.copy(camera.position);
  }

  /** For tools: sitting or standing in the boat. */
  riding(id: number): boolean { return this.cast.find((a) => a.p.id === id)?.how === 'ride'; }

  /** How high over somebody's feet their sign hangs: right over the head, wherever they hold it. */
  tall(p: Player): number {
    const neck = this.persons[p.id]?.root.getObjectByName('eyes')?.parent;
    if (!neck) return p.role === 'killer' ? 2.65 : 1.5;
    return neck.getWorldPosition(V).y - p.y + (p.role === 'killer' ? 0.75 : 0.62);
  }

  /** Everybody, where they stand now. */
  get people(): Player[] { return this.on ? this.cast.map((a) => a.p) : []; }
}
const E1 = new THREE.Euler(0, 0, 0, 'YXZ');
const E2 = new THREE.Euler(0, 0, 0, 'YXZ');
const V = new THREE.Vector3();
const V1 = new THREE.Vector3();
/** Where the camera would be if the boat had not taken it along. */
const START = new THREE.PerspectiveCamera();
/** A camera, because those look the other way than things do. */
const LOOK = new THREE.PerspectiveCamera();
