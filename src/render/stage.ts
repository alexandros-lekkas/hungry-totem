import { pictureHeight } from '../glass';
/**
 * What you see behind the menu, the room, the results and the card that says who you are: small sets built from the
 * game's own models, people and light, drawn on the same canvas as the match. Nothing here knows more than the page does.
 */
import * as THREE from 'three';
import { KILLERS, LOOKS } from './outfits';
import { calledOff, type Player, type World } from '../sim/game';
import { album } from '../album';
import { PHOTO, framed, hangPhotos } from './photos';
import { standing } from '../sheets';
import { EMOTE_TIME, Emote } from '../sim/emotes';
import type { Omen } from './omens';
import { GLOW_MAP, makeSky } from './sky';
import { ASH_FALL, Fires, LANTERN } from './effects';
import { TURN, cut, homeOf, partOf, type At } from './home';
import { rand, surface } from './kit';
import { crafted } from './crafts';
import { shapeOf } from './land';
import { MOON_WAY } from './mist';
import { SCENERY, makeBoat, makeLantern, makeTotem, thingsReady, type Totem } from './models';
import { makePier } from './landmarks';
import { Particles, Shape, look } from './particles';
import { step as smooth } from './motion';
import { GROUND, WOOD_X, WORN } from './patterns';
import { garland } from '../garland';
import { lookKey } from './bodies';
import { Person, makeBody, type Mood } from './person';
import { isPlant, tuft } from './plants';
import { Governor } from 'three-speedrun';
import type { Glow } from './post';
import { LEVEL, quality } from './quality';
import { settings } from '../settings';
import { onScreen } from './smooth';
import { Sea, paintFoam } from './sea';
import { FOLK, folk } from './shade';
import { PLAIN, PRONE, WIND, rimmed } from './surface';
import { draws, shades, slim, whole } from './thrift';
import { breathe, warm } from './warm';
import type { View } from './view';
import type { DecorKind } from '../sim/island';

export type Show = 'menu' | 'lobby' | 'end' | 'card';
interface Shot {
  from: THREE.Vector3;
  to: THREE.Vector3;
  fov: number;
  /** How far the middle of the picture moves right and up, as part of the screen. */
  aside: number;
  up: number;
}

const CALM = matchMedia('(prefers-reduced-motion: reduce)').matches;
const WARM = new THREE.Color('#ffb670');
const COLD = new THREE.Color('#9fbcff');
const DEEP = new THREE.Color('#ff7a2c');
const glow = (color: string) => new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW_MAP, color, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
/** For the keg of a chaotic night and its fuse, in every picture anew. Nobody keeps it. */
const SPOT = new THREE.Vector3();
/** So many find a place at the fire with the computer players. A phone draws no more than a room usually has. */
const MOST = PLAIN ? 5 : 8;
/** Two friends stand close together on the left: whoever sits down with them does not sit behind them. */
const BESIDE = [1, 2, 4, 3, 5, 6];
const RED = new THREE.Color('#ea3420');
/** How the camp looks before a night of this kind: `red` moon, how dense and of which colour the mist, how bright the moon. */
interface Air { red: number; mist: number; tint: THREE.Color; moon: number; warm: number; stone: number }
const air = (tint = '#ffffff', a: Partial<Air> = {}): Air => ({ red: 0, mist: 1, moon: 1, warm: 1, stone: 1, ...a, tint: new THREE.Color(tint) });
const AIRS: Record<string, Air> = {
  plain: air(),
  chaos: air('#d0453a', { red: 1, mist: 1.15, moon: 1.5 }),
  boar: air('#d08a50', { mist: 1.25 }),
  // A clear night, to see what comes down.
  crate: air('#8fb4ff', { mist: 0.5, moon: 1.9 }),
  drums: air('#f0924a', { warm: 1.35, moon: 1.2 }),
  slides: air('#52c4b0', { moon: 1.5 }),
  mill: air('#c9b27a', { mist: 1.2, moon: 1.2 }),
  bells: air('#e0b04a', { warm: 1.25, moon: 1.4 }),
  // All the light there is comes from above.
  heads: air('#8fb8ff', { mist: 0.8, moon: 2.1, warm: 0.8 }),
};
/** Far outside every island, so nothing of the match is ever in the way. */
const FAR = 3000;
/** Which way the water lies. The camp has its own in home.ts. */
const SHORE = 0.36;
const { min, max, sin, cos, exp, hypot, atan2 } = Math;
const ease = (rate: number, dt: number) => 1 - exp(-rate * dt);

const EMBER = look(Shape.glow, '#ff7a24', { bright: 2.2, life: [1.4, 3.2], size: [0.014, 0.032], grow: 0.3, lit: 0, glow: 1, drag: 0.6, gravity: -0.35 });
const SMOKE = look(Shape.puff, '#5b5a63', { alpha: 0.16, life: [2.6, 4], size: [0.16, 0.26], grow: 4.6, drag: 0.3, gravity: -0.1, glow: 0.12 });
/** The fuse of a keg, as in powder.ts. */
const WICK = look(Shape.glow, '#ffdf9a', { bright: 1.8, life: [0.05, 0.08], size: [0.2, 0.26], grow: 0.6, glow: 1, lit: 0 });
const FIZZ = look(Shape.line, '#ffd98a', { bright: 1.5, life: [0.14, 0.32], size: [0.008, 0.015], drag: 3, gravity: 8, stretch: 0.35, glow: 1, lit: 0 });
const PUFF = look(Shape.puff, '#d8cbb6', { alpha: 0.42, life: [0.5, 1], size: [0.28, 0.45], grow: 2.4, drag: 1.6, gravity: -0.05, glow: 0.1 });
const FLY = look(Shape.glow, '#cfe873', { bright: 1.1, life: [3, 6], size: [0.022, 0.04], grow: 0.8, lit: 0, glow: 1, drag: 0.1 });

/** A place of its own. x goes right, z comes towards you. */
class Place {
  readonly root = new THREE.Group();
  private sin: number;
  private cos: number;
  constructor(private x: number, private z: number, readonly turn: number) {
    this.root.position.set(x, 0, z);
    this.root.rotation.y = turn;
    [this.sin, this.cos] = [Math.sin(turn), Math.cos(turn)];
  }
  out(x: number, y: number, z: number, to = new THREE.Vector3()): THREE.Vector3 {
    return to.set(this.x + x * this.cos + z * this.sin, y, this.z - x * this.sin + z * this.cos);
  }
}

/** Somebody on the set. Walks where told, looks about, and stands as people stand. */
export class Actor {
  readonly p: Player;
  readonly person: Person;
  readonly lamp?: THREE.Object3D;
  mood: Mood = { scared: 0 };
  goal: At;
  face = 0;
  speed = 1.9;
  shown = true;
  /** Whoever stands there until this one has been sent to the graphics card. */
  before?: Actor;
  private bored = 0;
  private x: number;
  private z: number;

  constructor(private place: Place, readonly key: string, at: At, face: number, lantern = false, private seed = Math.random() * 99) {
    const killer = key in KILLERS;
    this.p = {
      id: Math.floor(seed * 7), role: killer ? 'killer' : 'survivor', look: Number(key) || 0, status: 'up', x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, aim: 0, speed: 0, grounded: true, pose: 0, poseTime: 0, limp: 0,
      q: [0, 0, 0, 1], heldBy: -1, hiding: -1, carry: -1, grip: -1, stun: 0, windup: 0, swings: 0, stamina: 100, hold: 0, ledge: 0, food: 0, lantern, snared: 0, hp: 3, emote: 0, tilt: 0,
    } as unknown as Player;
    this.person = new Person(makeBody(key), killer);
    if (lantern && !killer) this.lamp = makeLantern();
    [this.x, this.z] = at;
    this.goal = at;
    this.face = face;
    this.p.yaw = this.p.aim = face + place.turn;
    place.out(this.x, 0, this.z, this.spot);
    Object.assign(this.p, { x: this.spot.x, z: this.spot.z });
  }
  readonly spot = new THREE.Vector3();
  get ready(): boolean { return this.person.ready; }
  get there(): boolean { return hypot(this.goal[0] - this.x, this.goal[1] - this.z) < 0.06; }
  /** Where it stands on the set. */
  get at(): At { return [this.x, this.z]; }
  jump(to: At, face = this.face): void {
    [this.x, this.z] = to;
    this.goal = to;
    this.face = face;
    this.p.yaw = face + this.place.turn;
  }

  update(dt: number, time: number, looks: THREE.Vector3[]): void {
    const { p } = this;
    const [dx, dz] = [this.goal[0] - this.x, this.goal[1] - this.z];
    const left = hypot(dx, dz);
    const top = left > 0.06 && this.ready ? min(this.speed, 0.5 + left * 2.2) : 0;
    p.speed += (top - p.speed) * ease(7, dt);
    let to = this.face + sin(time * 0.23 + this.seed) * 0.1;
    if (left > 0.06) {
      to = atan2(dx, dz);
      const go = min(left, p.speed * dt);
      this.x += (dx / left) * go;
      this.z += (dz / left) * go;
    } else p.speed = 0;
    const off = Math.atan2(sin(to + this.place.turn - p.yaw), cos(to + this.place.turn - p.yaw));
    p.yaw += off * ease(left > 0.06 ? 7 : 3.5, dt);
    p.aim = p.yaw;
    this.place.out(this.x, 0, this.z, this.spot);
    p.vx = sin(p.yaw) * p.speed;
    p.vz = cos(p.yaw) * p.speed;
    p.x = this.spot.x;
    p.z = this.spot.z;
    p.y = this.spot.y + this.lift;
    // A glance at the fire, at each other, up at the stone, and now and then at you.
    if (this.until > time) this.mood.look = this.fixed;
    else if (time > this.bored && looks.length) {
      this.bored = time + 1.8 + Math.random() * 4;
      this.mood.look = Math.random() < 0.18 ? undefined : looks[Math.floor(Math.random() * looks.length)];
    }
    // Everybody is busy with something, by turns.
    const turn = sin(time * 0.37 + this.seed * 3);
    const { habit } = this;
    p.hold = habit === 'warm' && this.there && (turn > -0.6 || time < this.until) ? 1 : 0;
    if (habit === 'talk') this.mood.act = turn > 0.93 ? 'win' : turn < -0.8 ? 'lose' : undefined;
    if (habit === 'cheer') this.mood.act = turn > 0.85 ? 'win' : undefined;
    if (habit === 'afraid') this.mood.scared = 0.35 + 0.3 * max(0, turn);
    const { alarm } = this;
    const mood: Mood = alarm ? { ...this.mood, look: alarm, act: undefined, scared: max(this.mood.scared, 0.3) } : this.mood;
    if (p.emote && (p.speed > 0.6 || time > this.enough)) p.emote = 0;
    if (mood.act === 'win' || p.emote) p.hold = 0;
    this.person.update(p, dt, time, mood);
    this.person.root.visible &&= this.shown;
    if (!this.lamp) return;
    this.lamp.visible = this.person.root.visible;
    this.lamp.position.copy(this.person.handAt);
    this.lamp.quaternion.copy(this.person.lampTurn);
  }
  /** What it looks at, and until when, before it looks about. */
  private fixed?: THREE.Vector3;
  private until = 0;
  /** Takes its place for the opening picture: as if it had stood there for a while. */
  pose(at: At, face: number, look: THREE.Vector3 | undefined, habit: Habit | undefined, emote: number, until: number): void {
    this.jump(at, face);
    Object.assign(this, { fixed: look, until, habit, alarm: undefined, bored: until, enough: until + 6 });
    this.mood.act = undefined;
    this.p.emote = emote;
  }
  lift = 0;
  habit?: Habit;
  /** Where that noise came from. */
  alarm?: THREE.Vector3;
  /** Until when an emote goes on. */
  private enough = 0;
  /** Those that have no end go on for a while, or until the same one is asked for again. */
  act(emote: number, time: number): void {
    const { p } = this;
    if (emote === Emote.own && !(this.key in KILLERS)) return;
    p.emote = emote === p.emote && EMOTE_TIME[emote] === Infinity ? 0 : emote;
    this.enough = time + Math.min(EMOTE_TIME[emote], 14);
  }
}
type Habit = 'warm' | 'talk' | 'afraid' | 'cheer';

/** Where friends stand round the fire. The first ones get the best places. */
const SEATS: At[] = [[-1.7, -0.6], [1.3, -0.7], [2.6, -0.35], [-0.85, -2.4], [0.7, -2.5], [3.35, 0.1], [-2.9, -1.9], [-3.8, -0.4]];
/** More than five on an upright phone: one behind the other, as for a photograph, so that everybody is near and no name hangs before a face. */
const ROWS: At[] = [[-1.84, 0.74], [1.13, 0.74], [1.04, -0.8], [-1.13, -1.07], [0.1, -2.14], [-2.37, -2.15], [-1.11, -3.5], [1.89, -3.49]];
/** The camera for them looks down from higher up, over the heads of those in front. */
const ABOVE = { from: [0, 5.5, 6], to: [0, 0.9, -1.6] } as const;
/** Two alone stand side by side, not one at each end. */
const PAIR: At[] = [[-1.95, -0.5], [-0.72, -0.85]];
/** Where newcomers step into the light: behind the logs, but already in the picture on every window. */
const ENTRY: At = [3.1, -3.6];
/** The part of the window that no board covers, in pixels. `under`: the boards are below it, not beside it. */
interface Room { left: number; right: number; bottom: number; under: boolean }
/** On the lowest quality the camp stays as it is, whatever the host chooses. */
const LIVELY = LEVEL !== 'low';
function roomLeft(): Room {
  const room: Room = { left: 12, right: innerWidth - 12, bottom: pictureHeight(), under: innerWidth / pictureHeight() < 0.8 };
  const panel = [...document.querySelectorAll<HTMLElement>('.panel')].find((p) => p.getClientRects().length);
  if (!panel) return room;
  const [boards, all] = [[] as DOMRect[], [] as DOMRect[]];
  for (const e of panel.querySelectorAll<HTMLElement>(`h1, h2, .title, .btn, #tiles, #code, #lost, #tale${LIVELY ? ', #whom, #tonight' : ''}`)) {
    if (e.closest('.signs, #self') || !e.getClientRects().length) continue;
    all.push(e.getBoundingClientRect());
    if (e.tagName !== 'H1') boards.push(all[all.length - 1]);
  }
  if (!boards.length) return room;
  const [l, r] = [min(...boards.map((b) => b.left)), max(...boards.map((b) => b.right))];
  // On an upright phone a narrow column of boards still leaves nothing useful beside it: they stand above.
  room.under ||= (l + r) / 2 > innerWidth * 0.4;
  if (room.under) room.bottom = max(pictureHeight() * 0.4, min(...boards.map((b) => b.top)));
  else room.left = min(innerWidth * 0.66, max(...all.map((b) => b.right)) + 16);
  return room;
}
/** Where little room is left, they stand closer together. */
let tight = false;
const seatOf = ([x, z]: At): At => (tight ? [x * 0.78, z] : [x, z]);
const HABITS: (Habit | undefined)[] = ['cheer', 'warm', 'talk', 'afraid', 'talk', 'cheer', 'talk', 'afraid'];
/** The others in the menu, whoever of these is not you: who warms their hands, who sits, who has turned round. */
const CAST = ['5', '1', '3', '4'];
/** Everything about the opening picture is settled, chance included, so that it is the same as its photograph. */
const settled = <T>(seed: number, make: () => T): T => dice(seed)(make);
/** The same chance, for work done in several goes. */
function dice(seed: number): <T>(make: () => T) => T {
  let n = seed;
  return (make) => {
    const chance = Math.random;
    Math.random = () => rand(n++);
    try { return make(); } finally { Math.random = chance; }
  };
}
/** tools/still.mjs photographs the first moment. */
const HOLD = new URLSearchParams(location.search).has('hold');
/** Seconds the opening picture holds before people start to look about. */
const HELD = 4;
/** Where the killer may stand, always half behind something. */
const LAIRS: At[] = [[-3.95, -7], [-3.9, -5], [7.4, -5.6], [-2.6, -9.5]];
/** On a narrow picture there is less to hide in. */
const NEAR_LAIRS: At[] = [[-4, -7.4], [-3.5, -5], [-3, -8.6]];
const TREES: [DecorKind, number, number, number, number][] = [
  ['jungle', -10.4, -6.5, 1.0, 0.4], ['jungle', 8.6, -8.4, 1.05, 2.1], ['jungle', -16, -14, 1.2, 1], ['jungle', 14, -17, 1.25, 3], ['jungle', 5.4, -21, 1.3, 5],
  ['palm', 9.2, -5.2, 1.05, 2.6], ['palm', -8.4, -4.4, 0.95, 0.9], ['tree', -10.5, -5, 1.1, 2], ['tree', 10.8, -4.5, 1.1, 3.3],
  ['tent', 4.6, -3.0, 0.9, -0.75], ['bush', -3.6, -5.6, 1.2, 0], ['bush', 3.4, -5.4, 1.15, 2], ['bush', -7.2, -3.2, 1.3, 1], ['bush', 7.6, -2.4, 1.3, 4],
  ['fern', -4.6, -3.6, 1.3, 0], ['fern', 5.3, -4.6, 1.3, 1], ['fern', -2.7, -4.3, 1, 2], ['fern', 2.9, -4.2, 1, 3], ['flower', -5.3, -2.3, 1.1, 0], ['flower', 6.4, -1.2, 1.1, 2],
  ['rock', -3.4, -3.1, 0.8, 1], ['boulder', 7.4, -6.2, 0.9, 2], ['boulder', -6.2, -7.8, 0.9, 4], ['stump', -2.9, 0.75, 0.8, 0], ['bonfire', 0, 0, 0.74, 0],
  // Close to the camera, dark against the light.
  ['fern', -4.3, 5.6, 1.5, 0.5], ['bush', -5.2, 5.0, 1.2, 2], ['fern', 4.4, 5.8, 1.35, 1.5], ['bush', 5.3, 4.9, 1.1, 3],
];

const PACE = [1, 0.85, 0.72, 0.6, 0.5].map((size) => ({ size }));

export class Stage {
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(42, 1, 0.1, 150);
  private moon: THREE.DirectionalLight;
  private fog: THREE.FogExp2;
  private sky = makeSky();
  private lights: THREE.PointLight[] = [];
  private bits = new Particles();
  private camp = new Place(FAR, 0, TURN);
  private tufts = grass();
  private water = new Place(FAR, 700, SHORE);
  private totem?: Totem;
  private cast: Actor[] = [];
  private friends: Actor[] = [];
  private crew: Actor[] = [];
  private hunter?: Actor;
  private self?: Actor;
  private boat?: THREE.Group;
  private sea?: Sea;
  private fires?: Fires;
  private stare = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW_MAP, color: '#fff0cf', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  /** The two coals in its eyes, their glow, the glow in its mouth and the moonlit mist behind it. */
  private coals: THREE.Object3D[] = [];
  private embers = [0, 1].map(() => glow('#ff7a1c'));
  private maw = glow('#ff5a1c');
  private halo = glow('#7f9fd8');
  private fill: THREE.HemisphereLight;
  private air: { fill: number; moon: number; mist: THREE.Color };
  private now?: Show;
  private drawn?: Show;
  /** The opening picture has been shown, and since when on the page's clock. The camp's own clock starts there. */
  private opened = true;
  private zero = 0;
  /** Nothing heavy is left to do behind the menu, or somebody wants to see the scene now. */
  private rested = false;
  private waited = 0;
  private even = 0;
  private changed = false;
  /** Everything a match needs has been built and warmed up: from here nothing holds the page up any more. */
  settle(): void { this.rested = true; }
  private loaded = false;
  private afloat = false;
  private bright = 0;
  private clock = 0;
  private late = 0;
  private slow = 0;
  private skip = false;
  private sail = 0;
  private lair = { at: 0, until: 0, seen: 0, gone: true, first: true, over: 0 };
  private mouse = { x: 0.2, y: 0.1, seen: -99 };
  private gaze = { x: 0, y: 0 };
  private shot: Shot = { from: new THREE.Vector3(), to: new THREE.Vector3(), fov: 42, aside: 0, up: 0 };
  private cut = true;
  private glare: Glow[] = [];
  private exposure: number;
  /** Settles when the first set has been drawn, or could not be. */
  readonly ready: Promise<void>;
  private wake!: () => void;

  constructor(private view: View) {
    const { renderer, moon, ambient, fog } = view.tools;
    this.exposure = renderer.toneMappingExposure;
    this.ready = new Promise((done) => (this.wake = done));
    this.moon = moon.clone();
    this.moon.shadow = moon.shadow.clone();
    this.fog = fog.clone() as THREE.FogExp2;
    // Clear and dark close by. The mist belongs further back.
    this.fog.density = 0.015;
    this.fog.color.multiplyScalar(0.7);
    this.scene.fog = this.fog;
    this.stare.renderOrder = 4;
    this.sky.material.uniforms.moon.value = this.high;
    this.fill = ambient.clone();
    this.air = { fill: this.fill.intensity, moon: this.moon.intensity, mist: this.fog.color.clone() };
    this.scene.add(this.sky, this.fill, this.moon, this.moon.target, this.camp.root, this.water.root, this.bits.mesh, this.stare);
    // As many as in a match, so both use the same shaders.
    for (let i = 0; i < (PLAIN ? 3 : 6); i++) {
      const light = new THREE.PointLight(WARM, 0, 15, 1.7);
      this.lights.push(light);
      this.scene.add(light);
    }
    this.bits.lamps = this.lights;
    addEventListener('pointermove', (e) => {
      this.mouse = { x: e.clientX / innerWidth, y: e.clientY / pictureHeight(), seen: this.clock };
    }, { passive: true });
    void this.build();
  }

  // --- Sets ------------------------------------------------------------------------------------------

  private async build(): Promise<void> {
    performance.mark('stage: start');
    await thingsReady;
    performance.mark('stage: things here');
    const { camp } = this;
    // One thing at a time, with room for the page in between.
    camp.root.add(ground());
    await breathe();
    for (const list of sorted(TREES.filter((t) => !PLAIN || t[2] > -18))) {
      if (isPlant(list[0][0])) await crafted(list[0][0]);
      const plants = crowd(list[0][0], list);
      camp.root.add(plants);
      if (list[0][0] === 'fern') this.ferns = { mesh: plants, from: list.length - 2 };
      await breathe();
    }
    camp.root.add(this.tufts);
    await breathe();
    camp.root.add(...LOGS.map(bench));
    await breathe();
    for (let i = 0; i < 5; i++) {
      const mark = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW_MAP, color: '#ffc987', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
      mark.scale.set(0.85, 0.34, 1);
      mark.visible = false;
      this.free.push(mark);
      camp.root.add(mark);
    }
    this.totem = makeTotem();
    this.totem.root.traverse((o) => { if (o instanceof THREE.Bone && o.position.y > 0.6 && Math.abs(o.position.x) > 0.1) this.coals.push(o); });
    camp.root.add(this.totem.root);
    await breathe();
    // Moonlit mist far behind, so the stone and whoever walks there stand dark before it.
    this.halo.position.set(0.6, 3.5, -16);
    this.halo.scale.set(26, 15, 1);
    this.halo.renderOrder = 11;
    this.maw.scale.set(3.6, 1.7, 1);
    camp.root.add(this.halo);
    this.scene.add(this.maw, ...this.embers);
    const f = camp.out(0, 0.05, 0);
    this.fires = new Fires([{ x: f.x, y: f.y, z: f.z, size: 0.72 }]);
    this.scene.add(this.fires.mesh);
    for (const [i, key] of CAST.entries()) {
      await breathe();
      this.cast.push(this.enter(settled(Number(key) * 40, () => new Actor(camp, key, [i, -1], 0, i === 1, Number(key) + 0.3))));
    }
    await breathe();
    // What nobody will come back for.
    this.dropped.position.set(-1.15, 0.1, 0.75);
    this.dropped.rotation.set(0, 0.6, 1.35);
    const bag = crowd('suitcase', [['suitcase', -1.9, 0.1, 1, 0.7]]);
    this.left.add(this.dropped, bag);
    camp.root.add(this.left);
    this.haunted();
    this.loaded = true;
    performance.mark('stage: built');
  }

  /** Which of them stands out there goes by who you are, so the photograph knows. In a room it is the one the host asked for. */
  private haunted(): void {
    const kinds = Object.keys(KILLERS), kind = (this.now === 'lobby' && this.rules.killer) || kinds[(Number(this.friends[0]?.key) || 0) % kinds.length];
    if (this.hunter?.key === kind) return;
    if (this.hunter) this.leave(this.hunter);
    this.hunter = this.enter(settled(7, () => new Actor(this.camp, kind, LAIRS[0], 0.3, false, 0.7)));
    this.hunter.shown = false;
  }
  private enter(a: Actor): Actor {
    this.scene.add(a.person.root);
    if (a.lamp) this.scene.add(a.lamp);
    return a;
  }
  private leave(a: Actor): void {
    this.scene.remove(a.person.root);
    a.person.dispose();
    if (a.lamp) this.scene.remove(a.lamp);
  }

  // --- What the page asks for --------------------------------------------------------------------------

  show(what?: Show): void {
    if (what === this.now) return;
    // From the menu to the room the camera walks over. Everything else is a new picture.
    if (!(this.now && what && this.camp && ['menu', 'lobby'].includes(this.now) && ['menu', 'lobby'].includes(what))) {
      this.cut = true;
      // The photograph hands over to the same picture, so that one is there at once.
      this.bright = what === 'menu' ? 1 : 0;
      if (what === 'menu') this.opened = false;
    }
    this.setting = undefined;
    this.now = what;
    if (!what) {
      this.below = undefined;
      this.view.share(1);
      this.pace = new Governor(this.pace.step, PACE, 1 / 50);
    } else this.view.share(PACE[this.pace.step].size);
    this.late = 0;
    delete document.body.dataset.finale;
    if (what !== 'end') this.here = undefined;
    if (this.here) {
      this.drawn = what;
      this.owed = 0;
      document.body.dataset.stage = 'end';
      document.body.dataset.finale = 'leap';
      return;
    }
    if (what !== this.drawn) this.flag();
  }

  /** The look one sees at a place round the fire: whoever was there before, until the new one is ready. */
  worn(i: number): number | undefined {
    return this.friends[i] && standing(this.friends[i]);
  }

  /** Everybody in the room, you first. Whoever is new walks in out of the dark. */
  setFriends(list: { look: number; name: string }[]): void {
    const keys = list.slice(0, SEATS.length).map((m) => String(((m.look % LOOKS) + LOOKS) % LOOKS));
    this.friends.slice(keys.length).forEach((a) => {
      if (a.before) this.leave(a.before);
      this.leave(a);
    });
    this.friends = keys.map((key, i) => {
      const old = this.friends[i];
      if (old?.key === key) return old;
      const live = this.opened && !!this.drawn;
      const known = this.rack.get(key);
      if (known && !i && live && this.now === 'menu') {
        this.rack.delete(key);
        this.seat(known, 0);
        known.shown = true;
        this.hang(old);
        return known;
      }
      if (old && !live) this.leave(old);
      const side = SEATS[i][0] < 0 ? -1 : 1;
      const from: At = old ? old.at : i ? seatOf([side * ENTRY[0], ENTRY[1] - rand(i) * 0.5]) : seatOf(SEATS[i]);
      const a = this.enter(settled(Number(key) * 40 + i, () => new Actor(this.camp, key, from, atan2(-SEATS[i][0], 1.7 - SEATS[i][1]), i % 2 === 0, Number(key) + 0.3)));
      // Nobody is shown half ready, and nothing waits for them.
      if (live) {
        a.shown = false;
        a.before = old?.shown ? old : old?.before;
        if (old && !old.shown) {
          old.before = undefined;
          this.leave(old);
        }
        void this.dress(a).then((done) => {
          if (a.before) this.leave(a.before);
          a.before = undefined;
          a.shown = done;
        });
      }
      if (!i && this.now === 'menu') {
        this.seat(a, 0);
        // The photograph shows somebody else now.
        if (!this.opened && this.drawn) this.rested = this.changed = true;
      }
      a.goal = SEATS[i];
      a.habit = HABITS[i];
      // Hello! The ones already here wave at whoever comes, one a little later than the other, and get a wave back.
      if (i && !old) {
        this.friends.forEach((b, n) => this.soon(b, Emote.wave, 0.5 + 0.3 * ((n * 2) % 5)));
        this.soon(a, Emote.wave, 3.8);
      }
      return a;
    });
    const who = garland.wearer(list);
    this.friends.forEach((a, i) => (a.person.wears = i === who));
  }

  /** The ones to the left and right of you in the row, ready to step in when an arrow is pressed. */
  private rack = new Map<string, Actor>();
  private wore?: string;
  private hang(a?: Actor): void {
    if (!a) return;
    if (a.before) this.leave(a.before);
    a.before = undefined;
    const twin = this.rack.get(a.key);
    if (twin && twin !== a) this.leave(twin);
    if (!a.shown) {
      this.rack.delete(a.key);
      return this.leave(a);
    }
    a.shown = a.person.root.visible = false;
    if (a.lamp) a.lamp.visible = false;
    this.rack.set(a.key, a);
    for (const [key, one] of this.rack) {
      if (this.rack.size <= 4) break;
      this.rack.delete(key);
      this.leave(one);
    }
  }
  /** Gets somebody onto the graphics card, a little at a time. */
  private async dress(a: Actor): Promise<boolean> {
    const here = () => a.person.root.parent === this.scene;
    a.person.root.visible = false;
    if (a.lamp) a.lamp.visible = false;
    while (!a.ready) {
      await new Promise((done) => setTimeout(done, 40));
      if (!here()) return false;
    }
    a.update(0.016, this.clock, []);
    await breathe();
    const { renderer, post } = this.view.tools;
    await warm(renderer, this.scene, this.camera, post?.scene, here);
    return here();
  }
  private racking?: Promise<void>;
  /** One after the other, while nobody presses anything. */
  private prepare(): Promise<void> {
    return (this.racking ??= (async () => {
      for (const step of [1, LOOKS - 1]) {
        const key = String((Number(this.friends[0]?.key) + step) % LOOKS);
        if (this.now !== 'menu' || !this.friends[0] || this.rack.has(key) || this.friends[0].key === key) continue;
        const a = this.enter(settled(Number(key) * 40, () => new Actor(this.camp, key, SEATS[0], 0, true, Number(key) + 0.3)));
        a.shown = false;
        if (!(await this.dress(a))) continue;
        if (this.rack.has(key) || this.friends[0]?.key === key) this.leave(a);
        else this.rack.set(key, a);
      }
    })().finally(() => (this.racking = undefined)));
  }

  /** Somebody's place in the opening picture. */
  private seat(a: Actor, i: number): void {
    const { at, face, look, habit, emote = 0 } = homeOf(innerWidth, pictureHeight()).people[i];
    a.pose(at, face, look && this.camp.out(...look), habit, emote, HELD + i * 0.8);
  }
  /** The opening picture as far as it has got. */
  private setting?: { all: Actor[]; steps: Generator<void>; by: ReturnType<typeof dice> };
  /**
   * Sets up the opening picture, the same every time: everybody has stood there for three seconds already. That is a lot of work,
   * and the photograph stands in front, so it takes several pictures. True once it is done; the next call begins anew.
   */
  private open(people: Actor[]): boolean {
    const all = this.hunter ? [...people, this.hunter] : people;
    const { setting: old } = this;
    const now = (this.setting = old && old.all.length === all.length && old.all.every((a, i) => a === all[i]) ? old : { all, steps: this.stood(people), by: dice(1) });
    const from = performance.now();
    do if (now.by(() => now.steps.next().done)) {
      this.setting = undefined;
      return true;
    } while (performance.now() - from < 6);
    return false;
  }
  private *stood(people: Actor[]): Generator<void> {
    this.lair = { at: 0, until: 11, seen: 0, gone: false, first: false, over: 0 };
    this.crack = { from: -99, next: 13, at: new THREE.Vector3() };
    this.plans = [];
    this.idle = 8;
    this.measured = 0;
    this.spark = 0;
    this.mouse.seen = -99;
    this.gaze = { x: 0, y: 0.35 };
    this.cut = true;
    const { killer, from } = homeOf(innerWidth, pictureHeight());
    this.mouse = { x: 0.7, y: 0.5, seen: -99 };
    people.forEach((a, i) => this.seat(a, i));
    this.stand();
    const { hunter } = this;
    if (hunter) {
      hunter.jump(killer.at, killer.face);
      hunter.shown = true;
      hunter.mood.look = this.camp.out(...from);
    }
    for (let t = -24; t < 0; t++) {
      for (const a of hunter ? [...people, hunter] : people) {
        a.update(0.125, t / 8, []);
        yield;
      }
      this.stone(0.125, t / 8);
    }
  }
  private plans: { a: Actor; emote: number; at: number }[] = [];
  private idle = 6;
  private soon(a: Actor, emote: number, wait: number): void {
    this.plans.push({ a, emote, at: this.clock + wait });
  }
  /** Small things people do by themselves. What you asked for with a key always goes first. */
  private moments(now: Show, people: Actor[], time: number): void {
    this.plans = this.plans.filter(({ a, emote, at }) => {
      if (time < at) return true;
      if (people.includes(a) && !a.p.emote) a.act(emote, time);
      return false;
    });
    if (now === 'card' || time < this.idle || !people.length) return;
    this.idle = time + 3.5 + Math.random() * 4;
    if (now === 'end') {
      if (!this.afloat) return;
      // Bye! And from the pier: wait, come back!
      const [first] = this.riders;
      const stay = people.filter((a) => a.p.role !== 'killer' && !this.riders.some((r) => r.a === a));
      if (first) this.soon(first.a, Emote.wave, 0);
      stay.forEach((a, i) => this.soon(a, i % 2 ? Emote.wave : Emote.come, 0.8 + i * 0.6));
      return;
    }
    // In the room your own body is yours.
    const who = people.slice(now === 'lobby' ? 1 : 0).filter((a) => a.there && !a.p.emote);
    const a = who[Math.floor(Math.random() * who.length)];
    const does = [Emote.thumb, Emote.come, Emote.wave, Emote.hush];
    if (a) this.soon(a, does[Math.floor(Math.random() * does.length)], 0);
  }

  /** The loading card: you, close by. Only ever your own body, which you are about to see anyway. */
  hero(key: string): void {
    if (this.self) this.leave(this.self);
    this.self = this.enter(new Actor(this.camp, key, [0, key in KILLERS ? 2.4 : 3.1], key in KILLERS ? 0.05 : 0.2, true));
  }

  /** Who got away, and who did not. */
  results(world: World, me: number): void {
    this.crew.forEach((a) => this.leave(a));
    this.crew = [];
    // On the island itself, with the same people. The sets below are for pictures without a match.
    this.here = this.view.ending(world, me) ? { world, me } : undefined;
    [this.taken, this.shotAt] = [false, 0];
    if (this.here) return;
    const away = world.players.filter((p) => p.status === 'escaped').sort((a, b) => +(b.id === me) - +(a.id === me));
    const key = (p: Player) => (p.role === 'killer' ? lookKey(p, world.killerLook) : String(((p.look % LOOKS) + LOOKS) % LOOKS));
    const rest = world.players.filter((p) => p.status !== 'escaped');
    const add = (place: Place, p: Player, at: At, face: number, y = 0, lantern = false) => {
      const a = this.enter(new Actor(place, key(p), at, face, lantern));
      a.lift = y;
      if (p.status === 'ghost') a.p.status = 'ghost';
      a.p.id = p.id;
      this.crew.push(a);
      return a;
    };
    this.afloat = away.length > 0;
    this.sail = 0;
    this.idle = this.clock + 1.5;
    if (!this.afloat) {
      // Nobody left. The killer has the fire to himself, or shares it with the one who helped.
      for (const p of rest) {
        if (p.role === 'killer') add(this.camp, p, [2.7, -0.2], -0.4).mood = { scared: 0, act: 'win' };
        if (p.role === 'traitor') add(this.camp, p, [-1.55, -0.7], 0.5, 0, true).mood = { scared: 0, act: 'win' };
      }
      return;
    }
    this.harbour();
    this.riders = away.map((p, i) => ({ a: add(this.water, p, [0, 0], 0, 0, i === 1), seat: RIDE[i % RIDE.length] }));
    let n = 0;
    for (const p of rest) {
      const bad = p.role !== 'survivor';
      const spot: At = p.role === 'killer' ? [PIER_AT[0] + 0.1, PIER_AT[1] - 3.4] : [PIER_AT[0] + [-1.0, 0.95, -0.2, 0.4, -1.2, 1.2][n % 6], PIER_AT[1] - 0.8 - Math.floor(n++ / 2) * 1.0 - (n % 2) * 0.3];
      const a = add(this.water, p, spot, 0.05, 1.2, !bad && n === 1);
      a.mood = { scared: 0, act: 'lose' };
    }
  }
  private here?: { world: World; me: number };
  /** Evenings before this one, with somebody who is here now. */
  private photos?: THREE.Group;
  private hung = '';
  /** Call with the names of everybody else in the room. */
  remember(friends: string[]): void {
    const pictures = album.with(friends);
    const key = pictures.join();
    if (key === this.hung) return;
    this.hung = key;
    if (this.photos) {
      this.camp.root.remove(this.photos);
      this.photos.userData.dispose();
      this.photos = undefined;
    }
    if (pictures.length) this.camp.root.add((this.photos = hangPhotos(pictures)));
  }
  private shotAt = 0;
  private taken = false;
  /** The last picture has stood for a moment: this browser keeps a small one. Only right after drawing, before the page shows it. */
  private photograph({ world, me }: { world: World; me: number }): void {
    this.taken = true;
    const friends = world.players.filter((p, i) => i !== me && !p.bot).map((p) => p.name);
    if (!friends.length) return;
    const { view } = this;
    const at = new THREE.Vector3();
    const people = view.touchables.people.flatMap((p, i) => {
      if (view.finale.boats && !view.finale.spot(i)) return [];
      const { x, y, z } = p.root.getWorldPosition(at);
      const [feet, head] = [view.spot(x, y, z), view.spot(x, y + 1.9, z)];
      return feet.behind ? [] : [{ x: feet.x, head: head.y, feet: feet.y }];
    });
    const sheet = document.createElement('canvas');
    [sheet.width, sheet.height] = PHOTO;
    const { element } = view;
    const k = element.width / innerWidth;
    const [x, y, w, h] = framed(people, innerWidth, pictureHeight()).map((v) => v * k);
    sheet.getContext('2d')!.drawImage(element, x, y, w, h, 0, 0, ...PHOTO);
    album.add(friends, sheet.toDataURL('image/jpeg', 0.8), calledOff(world));
  }
  /** The end of a match goes on where it was. finale.ts moves people and camera, the boards come when the picture stands. */
  private goOn(dt: number, time: number): boolean {
    const { finale } = this.view;
    const { world, me } = this.here!;
    this.slow += ((dt > 1 / 40 ? 1 : 0) - this.slow) * min(1, dt);
    this.skip = !this.skip && finale.beat === 'quiet' && (PLAIN || this.slow > 0.6);
    this.owed += dt;
    if (this.skip) return true;
    this.view.render(world, me, { yaw: 0, pitch: 0, first: false }, min(0.1, this.owed), time);
    this.owed = 0;
    if (document.body.dataset.finale !== finale.beat) document.body.dataset.finale = finale.beat;
    // Whoever skipped everything is still on the way to the last picture.
    if (finale.beat === 'quiet' && finale.t > 7.5 && !this.taken) {
      this.shotAt ||= time + 0.6;
      if (time > this.shotAt) this.photograph(this.here!);
    }
    return true;
  }
  /** Which set stands there. */
  get showing(): Show | undefined { return this.now; }
  /** Somebody waves, or sits down: by place in the room, on the results by number. */
  emote(who: number, emote: number): string | undefined {
    if (this.now === 'end' && this.here) return void this.view.finale.emote(who, emote);
    const a = this.now === 'end' ? this.crew.find((b) => b.p.id === who) : this.friends[who];
    a?.act(emote, this.clock);
    return a?.key;
  }
  private riders: { a: Actor; seat: At }[] = [];
  private dropped = makeLantern();
  private left = new THREE.Group();
  /** A little warmth on the log where somebody could still sit. */
  private free: THREE.Sprite[] = [];

  private harbour(): void {
    if (this.boat) return;
    const { root } = this.water;
    this.boat = makeBoat();
    this.boat.rotation.order = 'YXZ';
    root.add(this.boat);
    const pier = makePier(18);
    pier.position.set(PIER_AT[0], 1.2, PIER_AT[1] - 18);
    root.add(pier);
    const shore: typeof TREES = [['jungle', -9, -34, 1.1, 0], ['jungle', 7, -36, 1.2, 2], ['jungle', -20, -38, 1.3, 4], ['jungle', 19, -38, 1.2, 1], ['palm', -4.5, -30, 1.1, 1], ['palm', 5, -31, 1, 3], ['palm', 12, -31, 1.15, 5], ['boulder', -9, -28, 1.3, 1], ['boulder', 9, -29, 1.1, 3]];
    for (const list of sorted(shore)) root.add(crowd(list[0][0], list));
    const hill = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 14, 0, Math.PI * 2, 0, Math.PI / 2), surface);
    paint(hill.geometry, '#33402a');
    hill.scale.set(46, 1.5, 14);
    hill.position.set(0, -0.4, -40);
    root.add(hill);
    for (const _ of paintFoam());
    this.sea = new Sea();
    this.sea.mesh.children[1].visible = false;
    // Deep water everywhere.
    const half = THREE.DataUtils.toHalfFloat;
    const bed = new THREE.DataTexture(new Uint16Array([half(-6.5), half(1), 0, half(1)]), 1, 1, THREE.RGBAFormat, THREE.HalfFloatType);
    bed.needsUpdate = true;
    const u = this.sea['uniforms'];
    u.bed.value = bed;
    u.edge.value = 1e5;
    this.scene.add(this.sea.mesh);
  }

  // --- Every frame ---------------------------------------------------------------------------------------

  private flag(): void {
    this.drawn = undefined;
    delete document.body.dataset.stage;
  }

  /** Whether the canvas shows the set that was asked for. */
  get covers(): boolean {
    return !!this.now && this.drawn === this.now;
  }

  /** Draws, and says whether it did. If not, the canvas belongs to the match. */
  render(dt: number, page: number): boolean {
    this.gap = dt;
    dt = max(dt, 0.0005);
    const { now } = this;
    if (now === 'end' && this.here) return this.goOn(dt, page);
    if (!now) this.rest(dt);
    if (!now || !this.loaded) return false;
    // Whoever left while lying on the ground: these plants stand again.
    PRONE.value = 0;
    const opening = now === 'menu' && !this.opened;
    if (opening) {
      this.zero = page;
      this.haunted();
    }
    const time = page - this.zero;
    if (opening && this.drawn === now) return this.handOver(page, dt);
    this.clock = time;
    const people = this.who(now);
    if (this.drawn !== now) {
      // Wait for bodies a little while, but not for ever on a slow line.
      this.late += dt;
      if (this.compiled !== undefined && !this.compiled) return false;
      if (this.late < 4 && (people.some((a) => !a.ready) || (opening && !this.hunter?.ready))) return false;
      if (this.compiled === undefined) {
        if (people.some((a) => a.person.fit()) || (opening && !this.open(people))) return false;
        this.compiled = false;
        performance.mark('stage: bodies here');
        this.step(now, people, 0.016, time);
        void this.compile().then(() => (this.compiled = true));
        return false;
      }
      if (opening && !this.open(people)) return false;
    }
    // Too many pixels for this machine: fewer. A hopeless one draws every other frame, so that the buttons still answer.
    if (!opening && this.pace.frame(dt, this.busy)) this.view.share(PACE[this.pace.step].size);
    this.slow += ((dt > 1 / 22 ? 1 : 0) - this.slow) * min(1, dt);
    this.skip = !this.skip && this.slow > 0.6;
    this.owed += dt;
    if (this.skip && !opening) return true;
    this.below?.();
    this.below = undefined;
    const began = performance.now();
    this.heed(dt);
    // On a slow computer they walk as fast as anywhere else.
    this.step(now, people, opening ? 0.016 : min(0.15, this.owed), time);
    this.owed = 0;
    this.draw(time);
    this.busy = (performance.now() - began) / 1000;
    if (this.drawn !== now) {
      this.drawn = now;
      this.compiled = undefined;
      this.wake();
      performance.mark('stage: drawn');
      [this.waited, this.even] = [0, 0];
      if (!opening || HOLD) requestAnimationFrame(() => { if (this.now === now) document.body.dataset.stage = now; });
    }
    return true;
  }
  /**
   * The photograph stands in front of the same picture, so there is no hurry: nothing is drawn until the page has done its heavy
   * work, and the scene comes forward when it runs without a stop.
   */
  private handOver(page: number, dt: number): boolean {
    if (HOLD) return true;
    this.waited += dt;
    const { below } = this;
    this.below = undefined;
    below?.();
    if (below || !(this.rested || this.waited > 40)) return true;
    // Your neighbours in the row first, or the first press of an arrow would stop the picture.
    if (!this.racked) {
      this.racked = true;
      this.dressing = true;
      void Promise.race([this.prepare(), new Promise((done) => setTimeout(done, 5000))]).finally(() => (this.dressing = false));
    }
    if (this.dressing && !this.changed) return true;
    if (this.changed) {
      const people = this.who('menu');
      if (!this.open(people)) return true;
      this.changed = false;
      this.step('menu', people, 0.016, 0);
    }
    this.even = dt < 0.09 ? this.even + 1 : this.even - 1;
    this.draw(0);
    // A machine that never runs evenly gets it all the same, after a while.
    if (this.even < 8 && ++this.tries < 90) return true;
    this.tries = 0;
    this.zero = page;
    this.owed = 0;
    this.opened = true;
    document.body.dataset.stage = 'menu';
    performance.mark('stage: live');
    return true;
  }
  private tries = 0;
  private racked = false;
  private dressing = false;
  private rackAt = 0;
  /** The menu looks after its own speed: what holds here says nothing about a match. */
  private pace = new Governor(0, PACE, 1 / 50);
  private busy = 0;
  /** Seconds since the last picture. */
  private gap = 0;
  /** Draws something else first, once, where nobody sees it: the graphics card then has it when it is needed. */
  under(draw: () => void): void {
    this.below = draw;
  }
  private below?: () => void;
  private owed = 0;
  private compiled?: boolean;

  private async compile(): Promise<void> {
    const { renderer, post } = this.view.tools;
    const all = Promise.all([warm(renderer, this.scene, this.camera, post?.scene), post?.compile()]).then(() => (this.now === 'menu' ? this.view.early() : undefined));
    await Promise.race([all, new Promise((done) => setTimeout(done, 15000))]);
  }

  private room: Room = roomLeft();
  private measured = 0;
  private size = 0;
  private probe = new THREE.PerspectiveCamera();
  /** Where the page hangs name signs, in CSS pixels: over heads (`y`), at the `feet`. In the room, empty places up to `seats` follow. */
  spots(seats = 0): { x: number; y: number; feet: number; id: number }[] {
    if (!this.now) return [];
    if (this.now === 'menu' || (this.now === 'lobby' && !this.covers)) {
      // Your sign hangs there before the 3D does, in a room as well: until its picture is there, the one of the home screen stands. On an upright screen it lies at your feet, or it would cover the stone.
      const home = homeOf(innerWidth, pictureHeight()), low = home.wide < home.high;
      const [x, z] = home.people[0].at, you = this.covers ? this.friends[0]?.p : undefined;
      if (!you) {
        const { cut } = this;
        this.cut = true;
        this.frame('menu', false, low, [], 0, 0);
        this.cut = this.now === 'lobby' && cut;
      }
      const on = (y: number) => (you ? new THREE.Vector3(you.x, you.y + y, you.z) : this.camp.out(x, y, z)).project(this.camera);
      const [head, feet] = [on(1.76), on(0)].map((v) => ({ x: (v.x / 2 + 0.5) * innerWidth, y: (0.5 - v.y / 2) * pictureHeight() }));
      return [low ? { x: feet.x, y: feet.y + 68, feet: feet.y + 68, id: 0 } : { ...head, feet: feet.y, id: 0 }];
    }
    if (this.now === 'end' && this.here) return this.view.finale.people.map((p) => {
      const [head, foot] = [p.y + this.view.finale.tall(p), p.y].map((y) => this.view.spot(p.x, y, p.z));
      return { x: head.x, y: head.y, feet: foot.y, id: p.id };
    });
    const at = (x: number, y: number, z: number) => { const v = new THREE.Vector3(x, y, z).project(this.camera); return [(v.x / 2 + 0.5) * innerWidth, (0.5 - v.y / 2) * pictureHeight()]; };
    const spot = ([x, y, z]: number[], tall: number, id: number) => { const [[sx, sy], [, feet]] = [at(x, y + tall, z), at(x, y, z)]; return { x: sx, y: sy, feet, id }; };
    const taken = (this.now === 'lobby' ? this.friends : this.who(this.now)).map((a) => spot([a.p.x, a.p.y, a.p.z], a.key in KILLERS ? 2.65 : 1.76, a.p.id));
    return this.now !== 'lobby' ? taken : [...taken, ...SEATS.slice(taken.length, seats).map(seatOf).map(([x, z]) => spot(this.camp.out(x, 0, z).toArray(), 1, -1))];
  }

  /** Side by side they would be too small for this window. */
  private get rows(): boolean { return this.now === 'lobby' && this.party > 5 && tight && this.room.under; }

  /** What everybody in the room knows about the next match. Nothing that gives a role away may ever come in here. */
  private rules: { night?: string; gentle?: boolean; island?: string; killer?: string } = {};
  private bots = 0;
  private air2 = air();
  /** The host has chosen: the camp answers at once. `bots`: so many computer players come along. The same again costs nothing. Says whether they sit at the fire: all of them, or none. */
  setRules(rules: { night?: string; gentle?: boolean; island?: string; killer?: string }, bots: number, people = this.friends.length): boolean {
    if (!LIVELY) return false;
    // Another one is asked for: whoever stands there goes soon.
    if (rules.killer !== this.rules.killer) this.lair.until = 0;
    this.rules = rules;
    this.bots = people + bots > MOST ? 0 : bots;
    const said = JSON.stringify([rules.night, rules.gentle, rules.island, rules.killer]);
    if (this.said && this.said !== said && this.now === 'lobby') this.flare = this.poof = 1;
    this.said = said;
    return this.bots === bots;
  }
  private said?: string;
  /** The fire leaps up when something is chosen, so that the eye goes there. */
  private flare = 0;
  private turn = 0;
  private poof = 0;
  private fizz = 0;
  /** On the home screen everything is as in its photograph. */
  private turnAir(room: boolean, dt: number): Air {
    const { air2: a, rules } = this;
    const to = (room && AIRS[rules.night ?? 'plain']) || AIRS.plain, calm = room && rules.gentle;
    const k = room ? ease(2.6, dt) : 1;
    const near = (is: number, want: number) => (k === 1 ? want : is + (want - is) * k);
    a.red = near(a.red, to.red);
    a.mist = near(a.mist, to.mist * (calm ? 0.6 : 1));
    a.moon = near(a.moon, to.moon);
    a.warm = near(a.warm, to.warm * (calm ? 1.3 : 1));
    a.stone = near(a.stone, room ? (rules.island === 'small' ? 0.82 : rules.island === 'large' ? 1.16 : 1) : 1);
    a.tint.lerp(to.tint, k);
    return a;
  }

  /** The computer players sit round the fire where nobody stands. The ones of the home screen are here already. */
  private aides: Actor[] = [];
  private hire(): void {
    const { friends, aides, cast } = this;
    const free = (key: string) => !friends.some((a) => a.key === key) && !aides.some((a) => a.key === key);
    const most = max(0, min(this.bots, MOST - friends.length));
    for (const a of aides.filter((a, i) => i >= most || friends.some((b) => b.key === a.key))) this.dismiss(a);
    for (const a of cast) if (aides.length < most && a.ready && free(a.key)) this.join(a);
    if (aides.length >= most || this.hiring || !this.covers) return;
    const key = Array.from({ length: LOOKS }, (_, i) => String(i)).find((k) => free(k) && !cast.some((a) => a.key === k));
    if (!key) return;
    this.hiring = true;
    const a = this.enter(new Actor(this.camp, key, ENTRY, 0, false, Number(key) + 0.3));
    a.shown = false;
    void this.dress(a).then((done) => {
      this.hiring = false;
      a.shown = true;
      if (done && this.now === 'lobby' && free(key) && aides.length < this.bots) this.join(a);
      else this.leave(a);
    });
  }
  private hiring = false;
  private join(a: Actor): void {
    const side = SEATS[min(SEATS.length - 1, this.friends.length + this.aides.length)][0] < 0 ? -1 : 1;
    // Whoever is in the picture already walks over from there.
    if (!this.near(a)) a.jump([side * ENTRY[0], ENTRY[1]], 0);
    a.habit = undefined;
    // They cost a weak machine less than friends do.
    if (PLAIN) a.person.root.traverse((o) => (o.castShadow = false));
    this.aides.push(a);
  }
  private near = (a: Actor) => a.person.root.visible && hypot(...a.at) < 5;
  private dismiss(a: Actor): void {
    this.aides.splice(this.aides.indexOf(a), 1);
    a.p.emote = 0;
    if (PLAIN) a.person.root.traverse((o) => (o.castShadow = true));
    if (!this.cast.includes(a)) this.leave(a);
  }
  private get party(): number { return this.friends.length + this.aides.length; }

  private who(now: Show): Actor[] {
    this.friends.forEach((a, i) => {
      a.goal = this.rows ? ROWS[i] : seatOf((this.friends.length === 2 ? PAIR : SEATS)[i]);
      if (this.rows) a.face = atan2(-ROWS[i][0], 5 - ROWS[i][1]);
    });
    if (now === 'lobby') {
      this.hire();
      this.aides.forEach((a, i) => {
        const n = this.friends.length + i;
        a.goal = this.rows ? ROWS[n] : seatOf(SEATS[this.friends.length === 2 ? BESIDE[i] : n]);
        a.face = atan2(-a.goal[0], 3 - a.goal[1]);
        // Behind others one would not see them sit.
        if (a.there && !a.p.emote && !this.rows) a.act(Emote.sit, this.clock);
      });
      return [...this.friends, ...this.aides];
    }
    while (this.aides.length) this.dismiss(this.aides[0]);
    if (now === 'menu') {
      // You, and three others who are not dressed like you.
      const you = this.friends.slice(0, 1);
      const rest = this.cast.filter((a) => a.key !== you[0]?.key).slice(0, 3);
      const { people } = homeOf(innerWidth, pictureHeight());
      [...you, ...rest].forEach((a, i) => {
        const { at, face, habit } = people[i];
        a.habit = habit;
        if (i && hypot(a.goal[0] - at[0], a.goal[1] - at[1]) > 1.5) a.jump(at, face);
        else a.goal = at;
        a.face = face;
      });
      return [...you, ...rest];
    }
    return now === 'card' ? (this.self ? [this.self] : []) : this.crew;
  }

  private step(now: Show, people: Actor[], dt: number, time: number): void {
    const sea = now === 'end' && this.afloat;
    const place = sea ? this.water : this.camp;
    this.camp.root.visible = !sea;
    this.water.root.visible = sea;
    // Behind a head the flame looks like a mistake.
    if (this.fires) this.fires.mesh.visible = !sea && now !== 'card';
    this.left.visible = now === 'end';
    this.free.forEach((mark, i) => {
      const [x, z] = seatOf(SEATS[i]);
      mark.visible = now === 'lobby' && i >= this.party;
      mark.position.set(x, 0.56, z - 0.42);
      mark.material.opacity = 0.34 + 0.14 * sin(time * 1.6 - i * 0.7);
    });
    if (this.sea) this.sea.mesh.visible = sea;
    this.bright = min(1, this.bright + dt * 1.1);
    WIND.value = time;
    // Boards come and go and windows change shape. Twice a second is soon enough to notice.
    if (this.cut || time > this.measured || this.size !== innerWidth * 1e4 + pictureHeight()) {
      this.measured = time + 0.5;
      this.size = innerWidth * 1e4 + pictureHeight();
      this.room = roomLeft();
      tight = (this.room.right - this.room.left) / this.room.bottom < 0.95;
    }
    const tall = innerWidth / pictureHeight() < 0.9;
    if (!sea) this.stand();
    if (this.photos) {
      // Seen from above, over many heads, only a strip of them would be left.
      this.photos.visible = now === 'lobby' && !this.rows;
      // Upright, the names hang higher, and there is room for the newest only. Beside the boards they are as large as leaves all of them free.
      const [l, r] = [-3.8, 0.05].map((x) => (place.out(x, 4.3, -1.4).project(this.camera).x / 2 + 0.5) * innerWidth);
      const k = tall || r <= l ? 1 : min(1, max(0.6, (r - this.room.left) / (r - l)));
      this.photos.scale.setScalar(k);
      this.photos.position.set(tall ? -0.12 : 0.05 * (1 - k), tall ? 1 : 4.8 * (1 - k), -1.4 * (1 - k));
    }
    const night = now === 'menu' || now === 'lobby';
    this.fog.density = night ? 0.022 : 0.015;
    this.fog.color.copy(this.air.mist).multiplyScalar(night ? 0.75 : 1);
    this.fill.intensity = this.air.fill * (night ? (tall ? 0.8 : 0.5) : 1);
    this.moon.intensity = this.air.moon * (night ? 1.6 : 1);
    if (this.rows) {
      this.fog.density = 0.012;
      this.fill.intensity = this.air.fill * 1.4;
    }
    const mood = this.turnAir(now === 'lobby', dt);
    this.fog.density *= mood.mist;
    this.fog.color.multiply(mood.tint);
    this.moon.intensity *= mood.moon;
    this.moon.color.copy((this.moonlight ??= this.moon.color.clone())).lerp(RED, mood.red).multiply(mood.tint);
    this.sky.material.uniforms.red.value = mood.red;
    this.foretell(now === 'lobby' ? this.rules.night : undefined, dt, time);
    this.halo.visible = this.maw.visible = night;
    for (const e of this.embers) e.visible = night;

    if (sea) this.float(dt, time);
    // Everybody not on this set is off.
    for (const a of [...this.cast, ...this.friends, ...this.crew, ...this.rack.values(), ...(this.self ? [this.self] : []), ...(this.hunter ? [this.hunter] : [])]) {
      if (people.includes(a) || a === this.hunter) continue;
      a.person.root.visible = false;
      if (a.lamp) a.lamp.visible = false;
    }
    const fire = place.out(0, 0.7, 0);
    const looks = sea ? [] : [fire, fire, place.out(0.5, 5.2, -7.5), ...people.map((a) => a.spot.clone().setY(1.3))];
    if (now === 'card') {
      looks.length = 0;
      if (this.self) this.self.mood.look = this.camera.position;
    }
    this.turn = (this.turn + 1) % 2;
    people.forEach((a, i) => {
      // A weak machine moves whoever only sits there in every other picture, by turns.
      const slow = PLAIN && a.there && this.aides.includes(a);
      if (!slow || i % 2 === this.turn) a.update(slow ? dt * 2 : dt, time, looks);
    });
    // Nobody sees him change: only while he is away.
    if (this.hunter && now === 'lobby' && this.lair.gone) this.haunted();
    if (this.hunter) this.haunt(this.hunter, now, dt, time);
    this.startle(sea ? [] : people, now, time);
    this.moments(now, people, time);
    this.stone(dt, time);
    this.frame(now, sea, tall, people, dt, time);
    if (now === 'menu') {
      this.shadeUnder(people);
      // A moment after you have changed, the next ones get ready.
      if (this.friends[0]?.key !== this.wore) [this.wore, this.rackAt] = [this.friends[0]?.key, time + 0.25];
      if (this.opened && this.rackAt && time > this.rackAt && !this.racking) {
        this.rackAt = 0;
        void this.prepare();
      }
    }
    if (night) this.smoulder(time);
    this.light(now, sea, place, people, time);
    this.sparks(sea, place, dt);
  }

  private moonlight?: THREE.Color;
  /** By name of the night. They are made when somebody first asks for one, and stay. */
  private omens = new Map<string, Omen | null>();
  /** Between the logs, or behind everybody in a crowd. Where somebody sits at the near end of the right log, further right. */
  private get beside(): [number, number, number] { return this.rows ? [-2.7, 0, -4] : [tight ? 1.8 : 2.2, 0, -2.15]; }
  private foretell(night: string | undefined, dt: number, time: number): void {
    if (night && AIRS[night] && !this.omens.has(night)) {
      this.omens.set(night, null);
      void import('./omens').then(({ OMENS }) => {
        const omen = OMENS[night]?.();
        if (!omen) return;
        omen.root.traverse((o) => (o.castShadow = false));
        const stand = new THREE.Group();
        stand.add(omen.root);
        stand.scale.setScalar(0.001);
        this.camp.root.add(stand);
        this.omens.set(night, { ...omen, root: stand });
      });
    }
    for (const [name, omen] of this.omens) {
      if (!omen) continue;
      const { root } = omen, size = root.scale.x + ((name === night ? 1 : 0.001) - root.scale.x) * (this.now === 'lobby' ? ease(7, dt) : 1);
      root.visible = size > 0.02;
      root.scale.setScalar(size);
      if (!root.visible) continue;
      // Between the logs, or behind everybody in a crowd.
      root.position.set(...this.beside);
      // A keg stands before everybody, where it hides nobody.
      omen.update(time, SPOT.set(this.rows ? -0.95 : tight ? -0.8 : -1.05, 0, this.rows ? 0.75 : 1.1).sub(root.position));
    }
  }

  /** The killer stands out there in the mist. Look away and he may be gone. */
  private haunt(a: Actor, now: Show, dt: number, time: number): void {
    const { lair } = this;
    const on = now === 'menu' || (now === 'lobby' && this.party < 7 && !this.rules.gentle && this.rules.night !== 'boar');
    if (!on || !a.ready) {
      a.shown = false;
      a.person.root.visible = false;
      return;
    }
    // In a room you stand further left than on the home screen, right before him: he moves over.
    const over = now === 'lobby' && !this.room.under ? 1.7 : 0;
    if (over !== lair.over && !lair.gone && a.at[0] < 0) a.goal = [a.at[0] + lair.over - over, a.at[1]];
    lair.over = over;
    const at = this.spotOf(a.spot.x, 1.6, a.spot.z);
    const watched = Math.abs(this.mouse.x - at) < 0.22;
    if (watched) lair.seen = time;
    if (lair.gone) {
      a.shown = false;
      if (time > lair.until && (!watched || lair.first)) {
        // Somebody always hears him come.
        this.crack.next = min(this.crack.next, time + 1.5);
        // The first time in the clearest place.
        const lairs = (this.room.right - this.room.left) / this.room.bottom < 1.5 && this.room.under ? NEAR_LAIRS : LAIRS;
        const next = lair.first ? 0 : (lair.at + 1 + Math.floor(Math.random() * (lairs.length - 1))) % lairs.length;
        lair.at = next;
        lair.gone = lair.first = false;
        lair.until = time + 9 + Math.random() * 12;
        const [x, z] = lairs[next];
        a.jump([x < 0 ? x - over : x, z], atan2(-x, 6 - z));
        a.shown = true;
      }
    } else if (time > lair.until && (!watched || time > lair.until + 10)) {
      // Seen the whole time, he takes his leave on foot.
      if (watched || time - lair.seen < 1.2) a.goal = [Math.sign(a.at[0]) * 15, -12];
      if (!watched || a.there) {
        lair.gone = true;
        lair.until = time + 3 + Math.random() * 5;
      }
    }
    a.mood.look = this.camera.position;
    a.update(dt, time, []);
  }

  /** Did you hear that? Now and then a branch cracks. One turns round, then the next. Then they laugh it off. */
  private startle(people: Actor[], now: Show, time: number): void {
    if (now !== 'menu' && now !== 'lobby') return;
    if (time > this.crack.next) {
      const side = Math.random() < 0.5 ? -1 : 1;
      const { hunter } = this;
      this.camp.out(side * 7, 1.4, -5, this.crack.at);
      // Sometimes there is somebody.
      if (hunter?.person.root.visible && Math.random() < 0.85) this.crack.at.set(hunter.p.x, 1.8, hunter.p.z);
      this.crack.from = time;
      this.crack.next = time + 14 + Math.random() * 14;
    }
    const since = time - this.crack.from;
    people.forEach((a, i) => {
      // Whoever kneels at the fire notices last.
      const mine = since - 0.25 * ((i * 2) % 5);
      a.alarm = mine > 0 && mine < 2.6 - (i % 3) * 0.4 ? this.crack.at : undefined;
    });
  }
  private crack = { from: -99, next: 9, at: new THREE.Vector3() };

  private spotOf(x: number, y: number, z: number): number {
    return new THREE.Vector3(x, y, z).project(this.camera).x / 2 + 0.5;
  }

  /** Where this moon stands. The one in a match has its own place. */
  private high = MOON_WAY.clone();
  /** The two nearest ferns: beside the picture on a wide screen, in its lower corners on an upright one. */
  private ferns?: { mesh: THREE.InstancedMesh; from: number; tall?: boolean };
  /** Puts stone and moon where the window wants them. */
  private stand(): void {
    if (!this.totem) return;
    const tall = innerWidth / pictureHeight() <= 1.1, { ferns } = this;
    if (ferns && ferns.tall !== tall) {
      ferns.tall = tall;
      const m = new THREE.Object3D();
      (tall ? [[-1.75, 3.6, 0.8, 0.5], [1.85, 3.3, 0.9, 1.5]] : [[-4.3, 5.6, 1.5, 0.5], [4.4, 5.8, 1.35, 1.5]]).forEach(([x, z, scale, turn], i) => {
        m.position.set(x, bump(x, z) - 0.05, z);
        m.rotation.y = turn;
        m.scale.setScalar(scale);
        m.updateMatrix();
        ferns.mesh.setMatrixAt(ferns.from + i, m.matrix);
      });
      ferns.mesh.instanceMatrix.needsUpdate = true;
    }
    const { moon, stone: { at, size, tilt, turn } } = homeOf(innerWidth, pictureHeight());
    const [right, up] = moon.map((a) => (a * Math.PI) / 180);
    this.camp.out(sin(right) * cos(up), sin(up), -cos(right) * cos(up), this.high).sub(this.camp.root.position).setY(sin(up));
    // Many people on an upright screen: larger, so that no name hangs in front of its eyes.
    const crowded = tall && this.now === 'lobby' && this.party > 5;
    this.totem.root.position.set(at[0] - (crowded ? 0.7 : 0), at[1], at[2] - (this.rows ? 1.4 : 0));
    this.totem.root.rotation.set(tilt, turn, 0, 'YXZ');
    this.totem.root.scale.setScalar((crowded ? size * 1.35 : size) * this.air2.stone);
  }
  /** What smoulders in it: larger than the coals themselves, so the sockets are full of it. */
  private smoulder(time: number): void {
    const { totem, embers, maw, camera } = this;
    if (!totem) return;
    totem.root.updateWorldMatrix(true, true);
    const size = totem.root.scale.x / 7.4;
    this.coals.forEach((c, i) => {
      c.getWorldPosition(embers[i].position).lerp(camera.position, 0.03);
      embers[i].scale.set(1.7 * size, 1.6 * size, 1);
      // Phones have no bloom to help.
      if (PLAIN) embers[i].scale.multiplyScalar(1.3);
      embers[i].material.opacity = (PLAIN ? 1 : 0.8) + 0.08 * sin(time * 1.3 + i) + 0.05 * sin(time * 3.7);
    });
    maw.position.set(0, 0.48, 0.34).applyMatrix4(totem.root.matrixWorld);
    maw.scale.set(3.6 * size, 1.7 * size, 1);
    maw.material.opacity = 0.22 + 0.05 * sin(time * 0.9);
    this.halo.material.opacity = 0.2;
  }
  /** The huge one. Its eyes come slowly after you. */
  private stone(dt: number, time: number): void {
    const { totem, mouse, gaze } = this;
    if (!totem || !this.camp.root.visible) return;
    totem.update({ belly: this.now === 'menu' || this.now === 'lobby' ? 26 : 62, talk: 0, bloodMoon: this.air2.red > 0.5 && !PLAIN, gaze }, dt, time);
    // First it stares straight ahead.
    if (this.now === 'menu' && time < HELD) return;
    const alone = time - mouse.seen > 7;
    const at = totem.root.getWorldPosition(new THREE.Vector3());
    const [mx, my] = alone ? [0.3 + 0.3 * sin(time * 0.19), 0.55 + 0.2 * sin(time * 0.13)] : [mouse.x, mouse.y];
    const x = max(-0.62, min(0.62, (mx - this.spotOf(at.x, 5.2, at.z)) * 1.25));
    const y = max(-0.3, min(0.42, (my - 0.3) * 0.7));
    gaze.x += (x - gaze.x) * ease(1.5, dt);
    gaze.y += (y - gaze.y) * ease(1.5, dt);
  }

  private float(dt: number, time: number): void {
    const { boat, sea } = this;
    if (!boat || !sea) return;
    // Quickly away from the pier, then ever slower, so it never quite leaves the picture.
    this.sail += dt;
    const out = CALM ? 7 : 8.5 * (1 - exp(-this.sail / 9)) + this.sail * 0.03;
    const [x, z] = [sin(HEADING) * out, cos(HEADING) * out];
    const bob = sin(time * 0.9) * 0.09 + sin(time * 0.57 + 1) * 0.07;
    boat.position.set(x, 0.62 + bob, z);
    boat.rotation.set(-0.03 + sin(time * 0.9 + 0.8) * 0.035, HEADING, sin(time * 0.7) * 0.05);
    this.ship.set(x, z);
    const [s, c] = [sin(HEADING), cos(HEADING)];
    for (const { a, seat } of this.riders) {
      const at: At = [x + seat[0] * c + seat[1] * s, z - seat[0] * s + seat[1] * c];
      a.jump(at, HEADING + (seat[0] > 0 ? -0.5 : 0.25) - seat[1] * 0.12);
      a.lift = 0.1 + bob + seat[1] * -sin(boat.rotation.x);
    }
    // The first one cheers now and then, the next ones look back at who is left.
    this.riders.forEach(({ a }, i) => (a.habit = i % 2 ? undefined : 'cheer'));
    const w = this.water.out(x, 0, z);
    sea['uniforms'].ship.value.set(w.x, w.z, sin(HEADING + SHORE), cos(HEADING + SHORE));
    // A short soft wake: seen from so low, the full one is a white carpet.
    sea['uniforms'].sailed.value = min(out, 0.5);
    sea.update(time, this.camera.position.x, this.camera.position.z, this.fog.color, this.moon.color, this.lights);
  }
  private ship = new THREE.Vector2();
  /** Which part of the home screen's whole picture the window shows: size, and where from the lower left. */
  private part = new THREE.Vector4(1, 1, 0, 0);

  private frame(now: Show, sea: boolean, tall: boolean, people: Actor[], dt: number, time: number): void {
    const place = sea ? this.water : this.camp;
    const big = !!this.self && this.self.key in KILLERS;
    const { room } = this;
    // The people to show: from left to right, how far away they stand, and what they stand on.
    const seats = SEATS.slice(0, max(5, this.party)).map((s) => seatOf(s)[0]);
    const [left, right, depth, floor] = sea ? [this.ship.x - 4.5, this.ship.x + 2.3, this.ship.y, 0.4]
      : now === 'lobby' ? [min(...seats) - 0.55, max(...seats) + (this.party > 5 ? 1.2 : 0.55), -0.6, 0]
        : now === 'end' ? [-2.4, 4.2, -0.8, 0] : [-2, 2, -0.6, 0];
    // As large as the free part of the window allows, but no larger than leaves the stone its place.
    const size = min((room.right - room.left) / (right - left), room.bottom * (sea ? 0.15 : 0.16));
    let far = sea ? 7.7 : 8.2;
    let lens = pictureHeight() / (2 * size * far);
    if (lens > 0.56) {
      // Rather further away than through a lens that bends everything.
      far = pictureHeight() / (2 * size * 0.56);
      lens = 0.56;
    }
    // From, to, lens on a wide screen and on a tall one, further back on a tall one.
    const wideAs = (2 * Math.atan(lens) * 180) / Math.PI;
    const [from, to, fov, long, back] = now === 'card'
      ? big ? [[0.3, 1.0, 7.8], [0, 1.65, 2.4], 36, 50, 1.4] : [[-0.25, 1.1, 7.1], [0, 1.0, 3.1], 33, 46, 0.3]
      : sea ? [[this.ship.x - 0.8, 1.6, this.ship.y + far], [this.ship.x - 0.05, 2.35, this.ship.y], wideAs, wideAs, 0]
        : [[0.3, 1.1, depth + far], [0.3, 1.1 + far * 0.2, depth - 0.4], wideAs, wideAs, 0];
    const drift = CALM ? 0 : now === 'card' ? 0.35 : 1;
    const near = CALM ? 0 : 0.25;
    if (now === 'menu') return this.aimHome(dt, time);
    const want = place.out(
      from[0] + sin(time * 0.11) * 0.42 * drift + (this.mouse.x - 0.5) * near, from[1] + sin(time * 0.083 + 1) * 0.12 * drift - (this.mouse.y - 0.5) * near * 0.4,
      from[2] + sin(time * 0.071 + 2) * 0.35 * drift + (tall ? back : 0),
    );
    const aim = place.out(to[0], to[1], to[2]);
    const goal = { fov: tall ? long : fov, aside: 0, up: tall ? 0.17 : 0 };
    if (now === 'card') goal.aside = room.left > 20 ? ((room.left + room.right) / 2 / innerWidth - 0.5) * 0.8 : tall ? 0 : min(0.16, max(0, (innerWidth / pictureHeight() - 1) * 0.21));
    else {
      // Slide the picture until they stand in the middle of the free part, just above its lower edge.
      const { probe } = this;
      place.out(from[0], from[1], from[2], probe.position);
      probe.lookAt(aim);
      probe.fov = goal.fov;
      probe.aspect = innerWidth / pictureHeight();
      probe.updateProjectionMatrix();
      probe.updateMatrixWorld();
      const at = place.out((left + right) / 2, floor, depth).project(probe);
      goal.aside = (room.left + (room.right - room.left) * (room.under ? 0.5 : 0.53)) / innerWidth - (at.x / 2 + 0.5);
      goal.up = 0.5 - at.y / 2 - (room.bottom - size * (sea ? 0.9 : 0.52)) / pictureHeight();
    }
    if (this.rows) {
      place.out(ABOVE.from[0] + sin(time * 0.11) * 0.2 * drift, ABOVE.from[1], ABOVE.from[2], want);
      place.out(...ABOVE.to, aim);
      Object.assign(goal, this.around(people));
    }
    const k = this.cut ? 1 : ease(sea ? 6 : 1.7, dt);
    this.cut = false;
    this.move(want, aim, goal, k);
    this.shadeUnder(people);
  }
  /** The lens from ABOVE that has everybody in the free part, with room for a name over the last ones. */
  private around(people: Actor[]): { fov: number; aside: number; up: number } {
    const { probe, room, camp } = this;
    camp.out(...ABOVE.from, probe.position);
    probe.lookAt(camp.out(...ABOVE.to));
    probe.fov = 60;
    probe.aspect = innerWidth / pictureHeight();
    probe.updateProjectionMatrix();
    probe.updateMatrixWorld();
    const all = new THREE.Box3();
    for (const { goal: [x, z] } of people) for (const [aside, y] of [[-0.5, 0], [0.5, 0], [0, 1.8]]) all.expandByPoint(camp.out(x + aside, y, z).project(probe));
    // The fire, down to its logs.
    all.expandByPoint(camp.out(0, 0, 0.15).project(probe));
    const [wide, high] = [((all.max.x - all.min.x) / 2) * innerWidth, ((all.max.y - all.min.y) / 2) * pictureHeight()];
    const [low, top] = [room.bottom - 22, 76];
    const size = min((room.right - room.left) / wide, max(120, low - top) / high);
    return {
      fov: (Math.atan(Math.tan(Math.PI / 6) / size) * 360) / Math.PI,
      aside: (room.left + room.right) / 2 / innerWidth - 0.5 - ((all.min.x + all.max.x) / 4) * size,
      up: 0.5 - (all.min.y / 2) * size - low / pictureHeight(),
    };
  }
  /** The whole picture of home.ts, cut to the window as its photograph is. It hangs still at first, then begins to sway. */
  private aimHome(dt: number, time: number): void {
    const home = homeOf(innerWidth, pictureHeight());
    const sway = CALM ? 0 : smooth(1, 7, time);
    const [x, y, z] = home.from;
    const want = this.camp.out(x + (sin(time * 0.11) * 0.34 + (this.mouse.x - 0.5) * 0.25) * sway, y + (sin(time * 0.083 + 1) * 0.08 - (this.mouse.y - 0.5) * 0.1) * sway, z + sin(time * 0.071 + 2) * 0.3 * sway);
    const k = this.cut ? 1 : ease(1.7, dt);
    this.cut = false;
    this.move(want, this.camp.out(...home.to), cut(home, innerWidth, pictureHeight()), k, partOf(home, innerWidth, pictureHeight()));
  }
  private move(want: THREE.Vector3, aim: THREE.Vector3, goal: { fov: number; aside: number; up: number }, k: number, [w, h, x, y] = [1, 1, 0, 0]): void {
    const { shot, camera } = this;
    shot.from.lerp(want, k);
    shot.to.lerp(aim, k);
    shot.fov += (goal.fov - shot.fov) * k;
    shot.aside += (goal.aside - shot.aside) * k;
    shot.up += (goal.up - shot.up) * k;
    this.part.lerp(new THREE.Vector4(w, h, x, y), k);
    camera.position.copy(shot.from);
    camera.lookAt(shot.to);
    camera.fov = shot.fov + this.wide;
    // Takes its shape from these numbers, so they must be the real ones.
    camera.setViewOffset(innerWidth, pictureHeight(), -shot.aside * innerWidth, shot.up * pictureHeight(), innerWidth, pictureHeight());
    camera.updateMatrixWorld();
  }
  /** The nearest people shade the ground. */
  private shadeUnder(people: Actor[]): void {
    const { camera } = this;
    const at = new THREE.Vector3();
    const list = [...people, ...(this.hunter ? [this.hunter] : [])].filter((a) => a.person.root.visible && a.p.status !== 'ghost').sort((a, b) => a.spot.distanceTo(camera.position) - b.spot.distanceTo(camera.position));
    for (let i = 0; i < FOLK; i++) {
      const a = list[i];
      if (a) at.set(a.p.x, a.p.y, a.p.z).applyMatrix4(camera.matrixWorldInverse).toArray(folk, i * 4);
      folk[i * 4 + 3] = a ? (a.key in KILLERS ? 2.5 : 1.65) : 0;
    }
  }

  private light(now: Show, sea: boolean, place: Place, people: Actor[], time: number): void {
    const centre = sea ? place.out(this.ship.x, 0, this.ship.y - 3) : place.out(0, 0, -2);
    this.moon.position.copy(centre).addScaledVector(MOON_WAY, 60);
    this.moon.target.position.copy(centre);
    this.moon.target.updateMatrixWorld();
    const list: { at: THREE.Vector3; power: number; cold?: boolean; deep?: boolean }[] = [];
    const night = now === 'menu' || now === 'lobby';
    if (sea) {
      const [s, c] = [sin(HEADING), cos(HEADING)];
      list.push({ at: place.out(this.ship.x + s * 2.3, 2.35, this.ship.y + c * 2.3), power: 13 });
      list.push({ at: place.out(PIER_AT[0] + 1.98, 2.9, PIER_AT[1] - 3.2), power: 14 }, { at: place.out(PIER_AT[0] + 1.98, 2.9, PIER_AT[1] - 10.4), power: 12 });
    } else {
      if (night) {
        // The fire; its light from below on the face of the stone; the moon round the edge of people, and of the stone.
        const [x, , z] = homeOf(innerWidth, pictureHeight()).stone.at;
        list.push({ at: place.out(0, 1.05, 0.9), power: 21 * this.air2.warm * (1 + this.flare * 1.1) }, { at: place.out(x - 1.2, 1.7, z + 4), power: 7, deep: true });
        list.push({ at: place.out(-3.2, 3.2, -3), power: 14, cold: true }, { at: place.out(x - 6.7, 6.5, z), power: 70, cold: true });
        // The fire does not reach the last row.
        if (this.rows) list.push({ at: place.out(0, 3.6, 2.6), power: 22 });
        // You are the brightest.
        if (now === 'menu') list.push({ at: people[0].spot.clone().add(new THREE.Vector3(0.9, 1.7, 1.7)), power: 5 });
      } else list.push({ at: place.out(0, 1.05, 0.12), power: 11.5 });
      // Firelight on the face of the stone.
      if (now === 'end') list.push({ at: place.out(-0.6, 1.1, -4.7), power: 13 });
      // Moonlight round the edge of the one who stayed.
      if (now === 'end') list.push({ at: place.out(4.0, 3.2, -1.7), power: 20, cold: true });
      // On the card a lamp stands beside the camera, and one behind for the edge.
      if (now === 'card') {
        const killer = !!this.self && this.self.key in KILLERS;
        // A killer is lit from behind and a little from below.
        if (killer) list.push({ at: place.out(2.2, 2.9, 1.1), power: 26 }, { at: place.out(-1.9, 0.35, 4.6), power: 6 }, { at: place.out(-2.3, 3.2, 1.0), power: 22, cold: true });
        else list.push({ at: place.out(-1.5, 1.7, 4.5), power: 5 }, { at: place.out(1.4, 2.2, 2.0), power: 7, cold: true });
      }
    }
    for (const a of people) if (a.lamp?.visible && !(PLAIN && this.aides.includes(a))) list.push({ at: a.person.handAt.clone().add(new THREE.Vector3(sin(a.p.yaw) * 0.25, 0.1, cos(a.p.yaw) * 0.25)), power: 3.2 });
    this.lights.forEach((l, i) => {
      // Five burn at most: the fire and the moon do the work.
      const s = i < 5 ? list[i] : undefined;
      l.intensity = s ? s.power * (1 + sin(time * 11 + i * 2) * 0.05 + sin(time * 23 + i) * 0.03 + (i || sea ? 0 : sin(time * 5.3) * 0.05)) : 0;
      l.color.copy(s?.cold ? COLD : s?.deep ? DEEP : WARM);
      if (s) l.position.copy(s.at);
    });
    this.glare = list.filter((l) => !l.cold).map(({ at, power }) => ({ x: at.x, y: at.y, z: at.z, color: WARM, tight: 0.6, power: power * 0.0009 }));
    const { haze, time: clock } = this.sky.material.uniforms;
    haze.value.copy(this.fog.color);
    clock.value = time;
    if (this.fires) this.fires.mesh.material.uniforms.time.value = time;

    // The light in the killer's eyes.
    const hunter = people.find((a) => a.key in KILLERS && a !== this.self) ?? this.hunter;
    this.stare.visible = false;
    const eyes = hunter?.person.root.visible ? hunter.person.root.getObjectByName('eyes') : undefined;
    if (!eyes) return;
    eyes.getWorldPosition(this.stare.position);
    const way = this.camera.position.clone().sub(this.stare.position);
    const d = way.length();
    const glow = min(1, max(0, (eyes.getWorldDirection(new THREE.Vector3()).dot(way.divideScalar(d)) - 0.1) * 2));
    this.stare.visible = glow > 0;
    this.stare.position.addScaledVector(way, 0.18);
    this.stare.scale.set(1, 0.7, 1).multiplyScalar(0.55 + d * 0.03);
    this.stare.material.opacity = glow * min(0.6, 0.12 + d * 0.022);
  }

  private spark = 0;
  private sparks(sea: boolean, place: Place, dt: number): void {
    const { bits } = this;
    bits.begin(dt);
    this.spark += dt;
    // Glints rise off the water round those who got away. Ash falls where nobody did.
    if (this.now === 'end' && Math.random() < dt * (sea ? 7 : 12)) {
      const g = place.out((Math.random() - 0.5) * 15, sea ? 0.2 : 2.5 + Math.random() * 2, 4 - Math.random() * 11);
      bits.spawn(sea ? LANTERN : ASH_FALL, g.x, g.y, g.z, sea ? 0.1 : 0.3, sea ? 0.45 : 0, 0);
    }
    const lit = !sea && this.omens.get(this.rules.night ?? '');
    if (lit && lit.fuse && lit.root.scale.x > 0.5) {
      const { x, y, z } = lit.fuse.getWorldPosition(SPOT), r = () => Math.random() - 0.5;
      bits.pin(WICK, x, y, z, 0.8 + 0.2 * sin(this.clock * 47));
      for (this.fizz += dt * 45; this.fizz > 1; this.fizz--) bits.spawn(FIZZ, x, y, z, r() * 2.4, 0.7 + Math.random() * 1.6, r() * 2.4);
    }
    this.flare *= exp(-dt * 3.2);
    if (!sea && this.poof) {
      this.poof = 0;
      const r = () => Math.random() - 0.5, f = place.out(0, 0.7, 0), [x, , z] = this.beside, g = place.out(x, 0.8, z + 0.5);
      for (let i = 0; i < 22; i++) bits.spawn(EMBER, f.x + r() * 0.5, f.y, f.z + r() * 0.5, r() * 2.2, 2 + Math.random() * 2, r() * 2.2);
      for (let i = 0; i < 9; i++) bits.spawn(PUFF, g.x + r(), g.y + r() * 1.1, g.z + r() * 0.6, r() * 1.6, 0.5 + r() * 0.6, r() * 1.6);
    }
    if (!sea && this.spark > 0.11) {
      this.spark = 0;
      const r = () => Math.random() - 0.5;
      const f = place.out(r() * 0.5, 0.5, r() * 0.5);
      bits.spawn(EMBER, f.x, f.y, f.z, r() * 0.7, 1.1 + Math.random() * 1.1, r() * 0.7);
      if (Math.random() < 0.22) bits.spawn(SMOKE, f.x, f.y + 1, f.z, r() * 0.2, 0.7, r() * 0.2);
      if (Math.random() < 0.13) {
        const g = place.out(r() * 13, 0.4 + Math.random() * 1.7, 3 - Math.random() * 8);
        bits.spawn(FLY, g.x, g.y, g.z, r() * 0.5, r() * 0.25, r() * 0.5);
      }
    }
    bits.end();
  }

  /** A match has a moon of its own, so this one's shadow goes after a while. The next picture here makes it anew. Not at once: what the menu began to prepare may still need it. */
  private rest(dt: number): void {
    const { shadow } = this.moon;
    this.gone = shadow.map ? this.gone + dt : 0;
    if (!shadow.map || this.gone < 10) return;
    shadow.map.dispose();
    shadow.map = null;
    this.gone = this.beat = 0;
  }
  private gone = 0;

  /** What somebody chose on the settings board shows here at once. */
  private heed(dt: number): void {
    if (this.chosen !== quality.chosen) {
      this.chosen = quality.chosen;
      this.view.tools.fit.resize();
      this.tufts.count = tuftsNow(this.tufts);
    }
    this.view.redress(this.scene, this.camera, this.view.tuning);
    this.wide += ((this.view.tuning ? settings.fov - 72 : 0) - this.wide) * ease(9, dt);
  }
  private chosen = 0;
  /** The field of view shows here only while the settings board is open: this picture is composed for its own. */
  private wide = 0;

  private draw(time: number): void {
    const { renderer, post, fit } = this.view.tools;
    const { scene, camera } = this;
    // What this picture takes tells how a match will run, before there is one.
    if (this.now === 'menu' && this.beat % (quality.asks ? 2 : 8) === 0) fit.clock((measured, exact) => {
      const s = exact ? measured : min(measured, max(this.gap, 0.004));
      this.pace.card(s);
      quality.menu(s, (innerWidth * pictureHeight() * fit.sharp ** 2) / 1e6);
    });
    renderer.toneMappingExposure = this.exposure * smooth(0, 1, this.bright) * 1.3 ** settings.light;
    renderer.info.reset();
    // People here move little, so their shadows may be a frame or two old. A new picture gets new ones.
    renderer.shadowMap.autoUpdate = this.drawn !== this.now || this.beat++ % max(3, quality.now.every) === 0;
    if (!post) onScreen(renderer, () => renderer.render(scene, camera));
    else {
      const h = this.hunter;
      const mist = new THREE.Vector4(h?.p.x ?? 0, 0.2, h?.p.z ?? 0, h?.person.root.visible ? 1 : 0);
      renderer.setRenderTarget(post.scene);
      renderer.render(scene, camera);
      // The camp is no part of the island, whose map would call it sea and leave out the soft shade.
      post.draw(camera, this.moon, this.glare, { mist: this.fog.color, time, red: 0, dread: 0, hunter: mist, fine: quality.now.fine, camp: !this.water.root.visible, part: this.part });
    }
    renderer.shadowMap.autoUpdate = true;
    renderer.toneMappingExposure = this.exposure;
  }
  private beat = 0;
}

// --- Parts of the sets ----------------------------------------------------------------------------------------

/** The end of the pier, which way the boat goes, and where people stand in it. */
const PIER_AT: At = [-1.9, -3.4];
const HEADING = 0.42;
const RIDE: At[] = [[0.1, 0.75], [-0.42, -0.35], [0.45, -0.75], [-0.3, -1.6], [0.35, -2.0], [-0.1, 1.35], [0.0, -1.1]];

function paint(g: THREE.BufferGeometry, color: string, kind = 0): void {
  const c = new THREE.Color(color);
  g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: g.attributes.position.count }, () => [c.r, c.g, c.b, kind]).flat(), 4));
}

function sorted(trees: typeof TREES): (typeof TREES)[] {
  const groups = new Map<string, typeof TREES>();
  for (const t of trees) {
    const key = t[0] + simple(t);
    groups.set(key, [...(groups.get(key) ?? []), t]);
  }
  return [...groups.values()];
}

/** Far trees, and all of them on weak machines, get the simple shape. */
const simple = ([kind, , z]: (typeof TREES)[number]) => ['jungle', 'palm', 'tree'].includes(kind) && (PLAIN || z < -12);

/** All of one kind and shape, drawn in one go. */
function crowd(kind: DecorKind, list: [DecorKind, number, number, number, number][]): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(shapeOf(kind, simple(list[0])), SCENERY[kind].material ?? surface, list.length);
  const m = new THREE.Object3D();
  list.forEach(([, x, z, scale, turn], i) => {
    m.position.set(x, bump(x, z) - 0.05, z);
    m.rotation.y = turn;
    m.scale.setScalar(scale);
    m.updateMatrix();
    mesh.setMatrixAt(i, m.matrix);
  });
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  mesh.castShadow = !['fern', 'flower'].includes(kind) && list.some(([, , z]) => z > -13);
  // No finer than anyone can see from where the camera stands.
  const g = mesh.geometry;
  const away = max(1, min(...list.map(([, x, z]) => hypot(x, z - 8))) - 2);
  slim(g);
  mesh.onBeforeRender = () => draws(g, away);
  mesh.onAfterRender = mesh.onAfterShadow = () => whole(g);
  mesh.onBeforeShadow = () => shades(g);
  const { index, userData: { shade } } = g;
  if (shade) {
    mesh.onBeforeShadow = () => g.setDrawRange(shade[0], shade[1]);
    mesh.onAfterShadow = () => g.setDrawRange(0, index!.count - shade[1]);
  }
  return mesh;
}

/** Logs to sit on, behind the places round the fire: middle, length, turn. */
const LOGS: [x: number, z: number, long: number, turn: number][] = [[1.8, -1.12, 2.5, -0.28], [0, -3.05, 2.9, 0.05]];
function bench([x, z, long, turn]: (typeof LOGS)[number], n: number): THREE.Mesh {
  const g = new THREE.CylinderGeometry(0.24, 0.27, long, 14, 7).rotateZ(Math.PI / 2);
  const { position: p, normal } = g.attributes;
  const color = new Float32Array(p.count * 4);
  const c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const [px, py, pz] = [p.getX(i), p.getY(i), p.getZ(i)];
    const end = Math.abs(normal.getX(i)) > 0.8;
    // Knobbly, worn flat on top by everyone who sat here.
    const k = 1 + 0.12 * sin(px * 3.1 + n * 2 + atan2(py, pz) * 2) + 0.07 * sin(px * 5.3 + n) - 0.09 * (px / long);
    p.setXYZ(i, px, min(0.19, py * k), pz * k);
    c.set(end ? '#8a6c4c' : py > 0.16 ? '#4e4032' : '#33291f').multiplyScalar(end && hypot(py, pz) > 0.2 ? 0.55 : 1);
    color.set([c.r, c.g, c.b, end ? WORN : WOOD_X], i * 4);
  }
  g.setAttribute('color', new THREE.BufferAttribute(color, 4));
  g.deleteAttribute('uv');
  g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, surface);
  mesh.position.set(x, 0.24, z);
  mesh.rotation.y = turn;
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

/** Flat where people walk, uneven and rising further out. */
const bump = (x: number, z: number) => {
  const r = hypot(x, z * 0.9);
  return smooth(4.5, 10, r) * (sin(x * 0.55 + 1) * sin(z * 0.47) * 0.22 + 0.1) + smooth(14, 34, r) * 2.4;
};

function ground(): THREE.Mesh {
  const g = new THREE.PlaneGeometry(90, 90, 90, 90).rotateX(-Math.PI / 2);
  const pos = g.attributes.position;
  const color = new Float32Array(pos.count * 4);
  const soil = new Float32Array(pos.count * 4);
  const [c, grass, dry] = [new THREE.Color(), new THREE.Color('#36462a'), new THREE.Color('#4d5030')];
  for (let i = 0; i < pos.count; i++) {
    const [x, z] = [pos.getX(i), pos.getZ(i)];
    pos.setY(i, bump(x, z));
    const wave = sin(x * 0.9 + 2) * sin(z * 0.8) * 0.5 + 0.5;
    c.copy(grass).lerp(dry, wave * 0.7);
    // Trodden earth round the fire, and a path that leads up to the stone.
    const path = max(smooth(4.6, 2.6, hypot(x, z * 1.15) + wave), smooth(1.9, 0.7, Math.abs(x + sin(z * 0.5) * 0.5) + wave * 0.5) * smooth(2, -1, z), smooth(1.9, 0.8, Math.abs(x - 0.4)) * smooth(1, 4, z) * 0.9);
    color.set([c.r, c.g, c.b, GROUND], i * 4);
    // The last number says that no water stands here: a puddle would mirror every lamp at once.
    soil.set([path, 0, 0, 99], i * 4);
  }
  g.setAttribute('color', new THREE.BufferAttribute(color, 4));
  g.setAttribute('soil', new THREE.BufferAttribute(soil, 4));
  g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, rimmed(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }), 0.03, { land: true }));
  mesh.receiveShadow = true;
  // After what stands on it, so hidden ground costs nothing.
  mesh.renderOrder = 5;
  return mesh;
}

/** How many of them the chosen quality shows. They stand in no order, so any part of them is thinner everywhere. */
const tuftsNow = (mesh: THREE.InstancedMesh): number => (PLAIN ? mesh.userData.all : Math.round(mesh.userData.all * quality.now.grass));
function grass(): THREE.InstancedMesh {
  const n = PLAIN ? 260 : 850;
  const mesh = new THREE.InstancedMesh(tuft(PLAIN ? 5 : 8, 2), surface, n);
  const m = new THREE.Object3D();
  let count = 0;
  for (let i = 0; count < n && i < n * 4; i++) {
    const a = rand(i * 3 + 1) * Math.PI * 2;
    const r = 3.4 + rand(i * 3 + 2) * 13;
    // On a phone some stand close to the camera, where the picture would be empty.
    const near = PLAIN && i < 90;
    const [x, z] = near ? [(rand(i * 3 + 1) - 0.5) * 4.4, 3.3 + rand(i * 3 + 2) * 3.1] : [sin(a) * r, cos(a) * r];
    if (!near && (z > 5.5 || (Math.abs(x) < 1.4 && z < 0) || (Math.abs(x) < 1.6 && z > 0))) continue;
    m.position.set(x, bump(x, z), z);
    m.rotation.y = rand(i) * 9;
    m.scale.setScalar(0.45 + rand(i * 3) * 0.6);
    m.updateMatrix();
    mesh.setMatrixAt(count++, m.matrix);
  }
  mesh.userData.all = count;
  mesh.count = tuftsNow(mesh);
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  return mesh;
}
