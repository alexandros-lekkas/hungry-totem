import { measureHeight, pictureHeight } from '../glass';
/** Draws the island and everyone on it. */
import { shining, wear } from './belt';
import { oneName, type NameBox } from './onename';
import { Gulp } from './gulp';
import * as THREE from 'three';
import { TILE_UNIFORMS, tilesReady } from './tiles';
import { lieAt } from './bridges';
import { calling } from './calling';
import { GONE, IN_BOAT, ON_GROUND, REACH, isPart, type PartKind, type Player, type World } from '../sim/game';
import { knotFor, marksOf, turnsOf } from '../sim/knots';
import { showKnot } from './knots';
import { BOAT, CAMP, LAMPS, LAVA, MAP, SIZE, clearLine, dist, landHeight, walled, CANNONS, ROPES, TABLES, type LooseKind } from '../sim/island';
import { MOON_WAY } from './mist';
import { WAKES } from '../sim/musket';
import { gunSparks } from './musket';
import { preyLamps } from './hunter';
import { Post, type Glow } from './post';
import { FOLK, folk } from './shade';
import { Effects } from './effects';
import { Eye, FRAME, type CameraPose, type Regard as Sight } from './camera';
import { Cutter, type Plane } from './cut';
import { Clues, GLOWING } from './clues';
import { Land, shapeOf } from './land';
import { makeBoat, makeItem, makeLantern, makeProp, makeTotem, showStuck, stuff, thingsReady, type Totem } from './models';
import { GLOW_MAP, makeSky, uncut } from './sky';
import { Stands } from './stands';
import { Gleam, left, lights } from './gleam';
import { Sea, paintFoam, swell } from './sea';
import { Creatures } from './creatures';
import { garland, gives } from '../garland';
import { Guises } from './guise';
import { HIMSELF, SUNK, posing } from '../sim/gimmick';
import { Call, Nook } from '../sim/nook';
import { Deal } from '../sim/weight';
import { thriftyScene } from './still';
import { speaking } from './motion';
import { Person, inFront, lookKey, makeBody, moodOf, sculptAhead } from './person';
import { Pose } from '../sim/move';
import { nearestTree, perchOf, trunkOf } from '../sim/trees';
import { Moorings } from './moorings';
import { Finale } from './finale';
import { berthOf } from './berth';
import { Rocking, nearby } from './rocking';
import { Stare } from './stare';
import { Regard, Tempter } from './tempter';
import { Fit } from './fit';
import { LIFT } from './lift';
import { PHONE, ULTRA, quality } from './quality';
import { SMOOTHED, onScreen } from './smooth';
import { settings } from '../settings';
import { HOLE, VEIL } from './skin';
import { FACED, PLAIN, PRONE, SEEN } from './surface';
import { mistHides, thrifty } from './thrift';
import { tread } from './tread';
import { NEST } from './surface';
import { warm, drained, rest, share } from './warm';
import { within } from './warm';
import { Dust } from './dust';
import { Flight } from './flight';
import { nightScene, type Night } from './twists';
import { SkyTable } from './skytable';
import { FogHorn } from './foghorn';
import { CannonScene } from './cannon';
import { mouthOf } from '../sim/shot';
import { VaultScene } from './vaults';
import { BalloonScene } from './balloon';
import { NooseScene } from './noose';
import { nooseOf } from '../sim/noose';
import { face, picture } from '../hud-icons';
import { leaving } from './firstperson';
import { Covered } from './covered';
import { Worn } from './worn';

/** Everything is lit for this. Colours of light below are as they look at exposure 1. */
const EXPOSURE = 1.6;
/** Milliseconds a match waits at most until everything is on the card. */
const SMOOTH = 20000;
const AWAY = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
/** Seconds somebody may keep their pose unseen or far off. */
const RESTED = 0.101;
const BACK = new THREE.Quaternion();
const NIGHT = new THREE.Color('#324660').multiplyScalar(0.68 / EXPOSURE);
const BLOOD = new THREE.Color('#33212f').multiplyScalar(0.6 / EXPOSURE);
const MOONLIT = new THREE.Color('#3d6690');
const MOON = new THREE.Color('#a4bbea');
const MOON_RED = new THREE.Color('#ea3420');
const HEAD = new THREE.Vector3();
const FILL = new THREE.Color('#566fa0');
const FILL_RED = new THREE.Color('#645a80');
const WARM = new THREE.Color('#ffb670');
const FIRE = new THREE.Color('#ff8a2c');
const SPIRIT = new THREE.Color('#9fb2d0');
const COLD = new THREE.Color('#9dbbe6');
const MAD = new THREE.Color('#ff2f14');
/** Its eyes on the ground before it. */
const STARES = new THREE.Color('#ffa23c');
const EMBER = new THREE.Color('#ff4218');

const AHEAD = new THREE.Vector3();
const NO_TURN = new THREE.Quaternion();
const MINE = new THREE.Vector3();

interface Spark {
  x: number;
  y: number;
  z: number;
  power: number;
  color?: THREE.Color;
  reach?: number;
  /** Which lamp it is, so its flicker stays its own. */
  flame?: number;
}

const propShapes = new Map<LooseKind, THREE.BufferGeometry>();
const propShape = (kind: LooseKind) => {
  let g = propShapes.get(kind);
  if (!g) propShapes.set(kind, (g = makeProp(kind)));
  g.userData.keep = true;
  return g;
};

/** Detail of the bodies, in metres. */
const FINE = PLAIN ? 0.036 : 0.026;

export type { CameraPose };

/** The chained can before you: the camera looks past your body, or nobody would see what their blows do to it. */
const chainedAt = (world: World, p: Player): Sight | undefined => {
  if (p.status !== 'up' || p.role === 'killer' || p.carry >= 0 || p.speed > 2.5) return undefined;
  const knot = p.speed < 2.5 && knotFor(world, p)?.item;
  if (knot) return { x: knot.x, y: knot.y + 0.35, z: knot.z, low: true, marks: marksOf(knot) };
  const can = world.items.find((i) => i.kind === 'fuel can' && i.stuck > 0 && i.holder === ON_GROUND && Math.hypot(i.x - p.x, i.z - p.z) < 2.1);
  return can && { x: can.x, y: can.y + 0.35, z: can.z, low: true };
};

const NOTHING: Plane[] = [];
const NEST_WAY = new THREE.Vector3();

export class View {
  private renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(60, 1, 0.06, 150);
  moon = new THREE.DirectionalLight(MOON, 0.55);
  ambient = new THREE.HemisphereLight(FILL, '#262430', 0.55);
  fog = new THREE.FogExp2(NIGHT, 0.02);
  lights: THREE.PointLight[] = [];
  readonly land = new Land();
  readonly creatures = new Creatures();
  private sky = makeSky();
  people: Person[] = [];
  /** Only a match needs these three. They are made with the island, or the buttons of the menu would wait for them. */
  private made: { sea?: Sea; boat?: THREE.Group; guises?: Guises } = {};
  private get sea(): Sea {
    if (!this.made.sea) this.scene.add((this.made.sea = new Sea()).mesh);
    return this.made.sea;
  }
  private moorings = new Moorings();
  private get boat(): THREE.Group {
    if (!this.made.boat) {
      this.made.boat = makeBoat();
      this.made.boat.rotation.order = 'YXZ';
      this.scene.add(this.made.boat, this.moorings.mesh);
    }
    return this.made.boat;
  }
  private get guises(): Guises {
    return (this.made.guises ??= new Guises());
  }
  lanterns: THREE.Object3D[] = [];
  private items: THREE.Object3D[] = [];
  /** What you had a picture ago, and which things lay about. */
  private was = { food: 9, hp: 9, powder: 9, belly: 999 };
  private lay: boolean[] = [];
  private props: THREE.Mesh[] = [];
  private glows: THREE.Sprite[] = [];
  private totem: Totem = makeTotem();
  private tempter = new Tempter();
  private fists = [new THREE.Vector3(), new THREE.Vector3()];
  private regard = new Regard();
  private vigil = new Stare();
  private ember = new THREE.Color();
  /** The totem swallows him (sim/meal.ts). */
  private gulp = new Gulp();
  private meal?: { x: number; z: number };
  private match = new THREE.Group();
  private names: THREE.Sprite[] = [];
  private called: string[] = [];
  private built = '';
  red = 0;
  /** How far a win has lit up the night, and a loss taken its colours. */
  private relief = 0;
  private loss = 0;
  private talk = 0;
  /** Seats of the people speaking right now. Voice chat fills it. */
  readonly talkers = new Set<number>();
  /** How loud each of them is, by seat. */
  readonly levels: number[] = [];
  /** For the first night: a lantern nobody holds yet, and its light. */
  lent?: Spark;
  lend(thing: THREE.Object3D): void {
    this.match.add(thing);
  }
  /** Where you look from: camera.ts. */
  readonly eye = new Eye(this.camera);
  private post?: Post;
  /** The same, also while the picture goes straight to the screen. */
  private passes?: Post;
  /** The settings board is open. */
  tuning = false;
  /** A real match, no chapter of How to play. Low has no drifting mist, and nobody clears the air by a click while hunted: that comes with the next match (begin). */
  hunted = false;
  /** Slow computers get less to draw instead of fewer frames. */
  private fit: Fit;
  private busy = 0;
  private glare: Glow[] = [];
  /** How often the boat has called. */
  private turn = 0;
  private dread = 0;
  private strain = 1;
  /** How far your own flame shrinks from the killer. */
  private cower = 0;
  /** How much your lamp has made room for what you carry, 0 to 1. */
  private laden = 0;
  private hunter = new THREE.Vector4();
  /** Which way the totem looks. */
  private gaze = new THREE.Vector3();
  /** The light in the killer's eyes, which reaches you before the rest does. */
  private stare = new Gleam();
  /** How much a lamp or fire lights him, 0 to 1. */
  private lit = 0;
  readonly effects = new Effects();
  private drawn = false;
  /** Walls between you and the camera are not drawn. */
  private cutter: Cutter;
  private clues = new Clues();
  private nook = new Nook();
  private call = new Call();
  /** The Junkman's button calls him (sim/nook.ts). */
  calls = false;
  /** Somebody's first match here: marks on the ground lead to the parts. */
  trails = false;
  /** What the killer hears. It goes onto the finished picture, or the mist would swallow it everywhere but on leaves. */
  readonly above = new THREE.Scene();
  private night?: Night;
  readonly flight = new Flight();
  readonly dust = new Dust();
  private vaults?: VaultScene;
  /** What the observatory has on its table, on islands that have one. */
  private table?: SkyTable;
  private horn?: FogHorn;
  cannon?: CannonScene;
  private balloon?: BalloonScene;
  private nooses?: NooseScene;
  private stands?: Stands;
  /** For stage.ts, which draws the sets behind the menus on the same canvas. */
  get tools() {
    const { renderer, post, moon, ambient, fog, fit } = this;
    return { renderer, post, moon, ambient, fog, fit };
  }

  /** For interact.ts, which lights what can be used. */
  get touchables() {
    const { scene, items, props, people, names, land, camera } = this;
    return { scene, camera, items, props, people, names, solid: land.root, lock: (id: number) => this.vaults?.thing(id), noose: (id: number) => this.nooses?.thing(id) };
  }

  /** For pictures: look from one place at another instead of following the player. */
  still?: { from: [number, number, number]; to: [number, number, number]; fov?: number; /** For the reel, which writes names itself: how much brighter than in play. */ film?: number; /** The film before a match: how thick the mist is, 1 as in play. With it nobody is seen, nor anything that lies about. */ air?: number; /** Seen from far over the sea. */ far?: boolean; /** The totem, and it alone, set down somewhere. */ idol?: { at: [number, number, number]; yaw: number }; /** Somebody's, in the dark. Open from 0 to 1. */ eyes?: { at: [number, number, number]; open: number }; /** How far the boat is out. */ out?: number };

  constructor(private canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: SMOOTHED, powerPreference: 'high-performance' });
    // Asked now, while the card has nothing to do. three.js asks at the first picture, and then waits for every shader before it.
    this.renderer.capabilities.getMaxAnisotropy();
    // Before the first shader is made.
    this.cutter = new Cutter(this.renderer);
    this.scene.add(this.cutter.frames);
    // For public/playlog.js, which would ask while the card is busy.
    const gl = this.renderer.getContext();
    canvas.dataset.card = String(gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER));
    this.renderer.shadowMap.enabled = true;
    this.renderer.toneMapping = THREE.CustomToneMapping;
    this.renderer.toneMappingExposure = EXPOSURE;
    this.renderer.info.autoReset = false;
    if (!PLAIN) this.post = this.passes = new (LIFT.post ?? Post)(this.renderer);
    this.scene.fog = this.fog;
    this.moon.castShadow = true;
    this.moon.shadow.mapSize.setScalar(PLAIN ? 1024 : 2048);
    this.moon.shadow.bias = -0.0005;
    this.moon.shadow.normalBias = 0.05;
    Object.assign(this.moon.shadow.camera, { left: -26, right: 26, top: 26, bottom: -26, near: 1, far: 120 });
    thriftyScene(this.scene);
    this.scene.add(this.stare.mesh, this.sky, this.ambient, this.moon, this.moon.target, this.land.root, this.match, this.effects.mesh, this.creatures.root, this.clues.root, this.flight.root, this.dust.root);
    // The number of lights never changes, because that would rebuild every shader.
    for (let i = 0; i < (PLAIN ? 3 : 6); i++) {
      const light = new THREE.PointLight(WARM, 0, 7.5, 1.7);
      this.lights.push(light);
      this.scene.add(light);
    }
    LIFT.lamps?.(this);
    // Whoever I am, and who sits at the fire behind the menu (stage.ts).
    setTimeout(() => sculptAhead([...new Set([lookKey({ role: 'survivor', look: Number(localStorage.getItem('look')) || 0 }, 'clown'), '5', '3', '1', '4'])]));
    // Upload the texture array as soon as its pixels arrive. Otherwise the
    // first lobby draw pays for 10 MB of copies and mipmaps all at once.
    if (PHONE) void tilesReady.then(() => {
      const tiles = TILE_UNIFORMS.tiles.value;
      if (tiles.image.data && !this.renderer.getContext().isContextLost()) this.renderer.initTexture(tiles);
    });
    this.fit = new Fit(this.renderer, this.moon, this.post, canvas);
    this.resize();
    canvas.addEventListener('webglcontextlost', () => this.land.forget());
    canvas.addEventListener('webglcontextrestored', () => {
      // Also what was painted while there was no card, and later what was painted before bark and leaves were back.
      this.land.forget();
      void tilesReady.then(() => {
        this.land.forget();
        if (this.built) void this.land.paint(this.renderer);
      });
    });
    addEventListener('resize', () => this.resize());
  }

  /** The best moments play while the ending waits where it was. */
  reeling(on: boolean): void {
    if (on === !!this.ended) return;
    if (on) [this.ended, this.finale] = [this.finale, new Finale()];
    else [this.finale, this.ended] = [this.ended!, undefined];
    // The ending seats people inside the boat. In the film they stand where they stood in the match.
    if (on) this.match.add(...this.people.map((p) => p.root));
    this.camera.clearViewOffset();
  }
  private ended?: Finale;

  /** For a film: a picture of exactly this many pixels, whatever the window. Without, the window again. */
  frame(size?: [number, number]): void {
    this.fit.size = size;
    this.resize();
  }

  /** The sets behind the menus may draw fewer pixels than a match. */
  share(part: number): void {
    if (part === this.fit.share) return;
    this.fit.share = part;
    this.resize();
  }

  private resize(): void {
    this.fit.resize();
    const [w, h] = this.fit.size ?? [innerWidth, measureHeight()];
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  /**
   * Low goes straight to the screen, everything else through post.ts. Somebody chose the other way: its shaders are made off to the
   * side, and the picture goes on as it was until they are there. `ahead`: make them already, somebody may choose it soon. A page with
   * Ultra never changes over, it is loaded again.
   * Call it right before drawing: a new size wipes the screen.
   */
  redress(scene: THREE.Scene = this.scene, camera: THREE.PerspectiveCamera = this.camera, ahead = false): void {
    if (this.hunted) return;
    const right = quality.bare === !this.post;
    if (right && (!ahead || PHONE || ULTRA)) return;
    const bare = right !== quality.bare;
    if (this.other?.bare !== bare || this.other.scene !== scene) this.make(bare, scene, camera);
    if (right || !this.other!.ready) return;
    this.dress(this.dressFor(bare));
    // What it was until now is there as well.
    this.other = { bare: !bare, scene, ready: true };
  }
  /** The way of drawing that is not in use, and whether its shaders are there for this scene. */
  private other?: { bare: boolean; scene: THREE.Scene; ready: boolean };
  private make(bare: boolean, scene: THREE.Scene, camera: THREE.PerspectiveCamera): void {
    const mine = { bare, scene, ready: false };
    this.other = mine;
    const post = this.dressFor(bare);
    void Promise.all([warm(this.renderer, scene, camera, post?.scene, () => mine === this.other), post?.compile(), post && this.effects.dots.warm(this.renderer, camera)])
      .catch(() => undefined).then(() => (mine.ready = true));
  }
  private dressFor(bare: boolean): Post | undefined {
    if (bare) return undefined;
    if (!this.passes) {
      this.passes = new (LIFT.post ?? Post)(this.renderer);
      if (this.built) this.passes.build();
    }
    return this.passes;
  }
  private dress(post?: Post): void {
    if (post === this.post) return;
    this.post = this.fit.post = post;
    this.drawn = false;
    this.effects.dots.fades(null, null, this.camera);
    this.resize();
  }

  private raising?: Promise<boolean>;
  /** The island that stands in island.ts now, while nobody has a match on it yet. */
  async ahead(): Promise<void> {
    await thingsReady;
    await this.buildLand();
  }

  private buildLand(): Promise<boolean> {
    const key = `${MAP}/${SIZE}`;
    if (this.built !== key || !this.raising) {
      this.built = key;
      this.raising = this.raise(key);
    }
    return this.raising;
  }

  private worn = new Worn();

  private *pieces(): Generator<void | Promise<void>, void> {
    void this.sea;
    yield;
    void this.boat;
    yield;
    void this.guises;
    yield;
    yield* this.land.raise();
    yield;
    yield* paintFoam();
    yield* this.sea.raise();
    yield;
    yield* this.creatures.raise(this.land.root, shapeOf);
    yield;
    this.passes?.build();
  }

  /** Builds the island a few milliseconds at a time, so the page never freezes. False when another island took its place meanwhile. */
  private async raise(key: string): Promise<boolean> {
    this.worn.note(this.scene);
    let from = performance.now();
    for (const wait of this.pieces()) {
      if (wait) await wait;
      else if (performance.now() - from < share()) continue;
      await rest();
      if (this.built !== key) return false;
      if (`${MAP}/${SIZE}` !== key) {
        this.built = '';
        return false;
      }
      from = performance.now();
    }
    return true;
  }

  /** For stage.ts, before its first picture: what would stop the menu later. */
  async early(): Promise<void> {
    await this.land.early(this.renderer);
    await drained(this.renderer);
  }

  /** Everyone in this match has a body to show. */
  get ready(): boolean {
    return this.people.every((p) => p.ready);
  }

  /** Whoever has the garland wears it. Never the killer: flowers are for people. */
  adorn(world: World): void {
    const who = garland.wearer(world.players);
    this.people.forEach((q, i) => (q.wears = i === who && world.players[i].role !== 'killer'));
  }

  /** Build the people and things for a new match. `told` hears how much of it is done, 0 to 1. */
  async begin(world: World, me: number, told: (share: number) => void = () => undefined, most = SMOOTH): Promise<void> {
    await thingsReady;
    quality.between();
    // Nobody sees anything yet, and all shaders are still to come.
    this.other = undefined;
    this.dress(this.dressFor(quality.bare));
    if (!(await this.buildLand())) return;
    told(0.45);
    this.worn.note(this.scene);
    // First: whoever is being swallowed belongs to the match that goes.
    this.gulp.clear();
    for (const p of this.people) p.dispose();
    if (this.night) this.match.add(this.night.root);
    empty(this.match);
    this.people = world.players.map((p) => new Person(makeBody(lookKey(p, world.killerLook), FINE), p.role === 'killer'));
    this.adorn(world);
    this.lanterns = world.players.map(() => makeLantern());
    this.totem = makeTotem();
    this.items = world.items.map((i) => (i.kind === 'totem' ? this.totem.root : makeItem(i.kind)));
    this.props = world.props.map((o) => {
      const mesh = new THREE.Mesh(propShape(o.kind), stuff);
      thrifty(mesh);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.position.set(o.x, o.y, o.z);
      return mesh;
    });
    this.glows = world.items.map((i) => {
      const halo = new THREE.Sprite(uncut(new THREE.SpriteMaterial({ map: GLOW_MAP, color: i.kind === 'totem' ? '#a89c88' : '#ffc466', transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }), 0.9));
      halo.scale.setScalar(i.kind === 'totem' ? 2.4 : 1.9);
      // After the sea, which would paint over it.
      halo.renderOrder = 4;
      halo.visible = false;
      return halo;
    });
    this.names = world.players.map((p) => nameTag(p.id === me ? '' : p.name, p.look));
    this.called = world.players.map((p) => p.name);
    this.covers = world.players.map(() => new Covered(this.camera));
    this.match.add(...this.people.map((p) => p.root), ...this.lanterns, ...this.items, ...this.props, ...this.glows, ...this.names, ...this.covers.map((c) => c.plate));
    this.guises.begin();
    // Neither is the totem's other head, which comes up anywhere.
    this.tempter.begin();
    this.scene.add(this.gulp.root, this.gulp.eyes, this.tempter.root);
    this.vigil = new Stare();
    // Not in `match`: it lies at the middle of the island, and mistHides would take it away far from there.
    this.scene.add(this.guises.root);
    this.night = nightScene(world);
    // Not with the loose things, which the mist hides when their middle is far away: this moves about inside.
    if (this.night) this.scene.add(this.night.root);
    this.vaults?.dispose();
    this.vaults = new VaultScene(world);
    this.scene.add(this.vaults.root);
    this.table?.dispose();
    this.horn?.dispose();
    this.table = TABLES.length ? new SkyTable() : undefined;
    if (this.table) this.scene.add(this.table.root);
    this.horn = ROPES.length ? new FogHorn() : undefined;
    if (this.horn) this.scene.add(this.horn.root);
    this.cannon?.dispose();
    this.cannon = CANNONS.length ? new CannonScene() : undefined;
    if (this.cannon) this.scene.add(this.cannon.root, this.cannon.spot);
    this.balloon?.dispose();
    this.balloon = world.out && new BalloonScene(world.out);
    if (this.balloon) this.scene.add(this.balloon.root);
    this.nooses?.dispose();
    this.nooses = new NooseScene(world, landHeight);
    this.scene.add(this.nooses.root);
    this.stands = new Stands(this.land.halos);
    this.red = 0;
    this.eye.begin();
    this.anew(world);
    // Shaders depend on the finished bodies, and compile off to the side so the page never freezes.
    const { people } = this;
    while (people === this.people && !this.ready) await new Promise((done) => setTimeout(done, 30));
    for (const p of people) {
      if (people !== this.people) return;
      if (p.fit()) await rest();
    }
    if (people !== this.people) return;
    told(0.55);
    // All that follows only makes the first steps smooth. The others play already, so it may not take for ever.
    let late = false;
    const wanted = () => people === this.people && !late;
    // Also what is drawn only when somebody dies, or the first death would stop the page.
    const spirit = this.people[0].spirit();
    this.match.add(spirit);
    await within(most, this.smooth(wanted, told));
    late = true;
    spirit.removeFromParent();
    if (people === this.people) this.worn.free(this.scene, this.above);
    this.renderer.shadowMap.needsUpdate = true;
  }
  /** Shaders, pictures and shapes on their way to the card before anybody sees them. */
  private async smooth(wanted: () => boolean, told: (share: number) => void): Promise<void> {
    await this.land.paint(this.renderer);
    if (!wanted()) return;
    // The same target as when playing, or every shader would be built twice.
    await Promise.all([warm(this.renderer, this.scene, this.camera, this.post?.scene, wanted, (share) => told(0.55 + share * 0.4)), this.post?.compile(), this.post && this.effects.dots.warm(this.renderer, this.camera)]);
    if (!wanted()) return;
    await this.renderer.compileAsync(this.above, this.camera);
  }

  /** Another place or another time: no smoke or splash is left over from before. */
  anew(world: World): void {
    const { people, items, props, boat, camera, lights } = this;
    this.effects.begin(world, { people, items, props, boat, camera, lights, leaves: () => this.finale });
    if (!this.ended) return;
    // In the film: no puff for a face he already wore, and a boar that lies where it lay.
    this.guises.cut();
    this.gulp.clear();
    this.night?.update(world, camera, 3, 0);
  }

  /** Where a point in the world is on screen, in CSS pixels. */
  spot(x: number, y: number, z: number): { x: number; y: number; behind: boolean } {
    const v = new THREE.Vector3(x, y, z).applyMatrix4(this.camera.matrixWorldInverse);
    const behind = v.z > -0.1;
    v.applyMatrix4(this.camera.projectionMatrix);
    return { x: ((v.x + 1) / 2) * innerWidth, y: ((1 - v.y) / 2) * pictureHeight(), behind };
  }

  /** Where the totem has just begun to turn in somebody's arms, once. */
  ground(): { x: number; y: number; z: number } | undefined {
    const now = this.vigil.grinds && this.totem.root.visible;
    this.vigil.grinds = false;
    return now ? this.totem.root.position : undefined;
  }

  private supple?: { people: Person[]; steps?: Generator<boolean | void> };
  /** The totem has laughed, and three seconds later everybody may have to dance. Once a match, whatever comes of it: so it tells nothing. */
  limber(world: World, me: number): void {
    const { people } = this;
    if (this.supple?.people === people) return;
    const mine = world.players[me];
    const line = people.map((_, i) => i).sort((a, b) => dist(world.players[a], mine) - dist(world.players[b], mine));
    this.supple = { people, steps: (function* () { for (const i of line) yield* people[i].limber(world.players[i]); })() };
  }
  /** A few milliseconds of it in each picture. */
  private stretch(): void {
    const steps = this.supple?.people === this.people ? this.supple.steps : undefined;
    if (!steps) return;
    const from = performance.now();
    do {
      const { done, value } = steps.next();
      if (done) this.supple!.steps = undefined;
      if (done || value) return;
    } while (performance.now() - from < 4);
  }
  /** `aside`: it lies, and looks past whoever holds it. */
  speak(aside = false): void {
    this.regard.aside = aside;
    this.talk = 2.4;
  }

  /** The cannon went off at its mouth. */
  fired({ x, z }: { x: number; z: number }): void {
    const gun = CANNONS[0];
    if (gun) this.cannon?.bang(this.effects.dots, x, mouthOf(gun, 0).y, z);
  }

  bump(amount: number): void {
    this.eye.jolt(amount);
    for (const person of this.people) if (person?.first) person.jar();
  }

  /** How the boat gives way, knocks and bucks. */
  readonly rocking = new Rocking();
  /** Once it is over, people act out how it ended. */
  finale = new Finale();

  /** For stage.ts: the match is over, and what comes now plays right here. False when this match was never drawn. */
  ending(world: World, me: number): boolean {
    if (!this.people.length || this.people.length !== world.players.length || !this.ready) return false;
    this.finale.step(world, me, this.camera, this.people, this.match, 0);
    return this.finale.on;
  }

  /** The Junkman lies there: one thing more than there are in the match (sim/gimmick.ts), last in the list for as long as he does. */
  private lure(world: World, n: number): void {
    const item = world.items[n];
    const old = this.items[n];
    if (old && old.userData.lure !== item?.kind) {
      old.removeFromParent();
      this.glows[n].removeFromParent();
      this.glows[n].material.dispose();
      this.items.length = this.glows.length = n;
    }
    if (!item || this.items[n]) return;
    const obj = makeItem(item.kind);
    obj.userData.lure = item.kind;
    obj.position.set(item.x, item.y, item.z);
    // The same glow as over any part.
    const glow = this.glows[world.items.findIndex(isPart)].clone();
    glow.material = glow.material.clone();
    this.match.add((this.items[n] = obj), (this.glows[n] = glow));
  }

  render(eyes: World, me: number, pose: CameraPose, dt: number, time: number, real = eyes): void {
    dt = Math.max(dt, 0.0005);
    const { finale } = this;
    const world = finale.step(eyes, me, this.camera, this.people, this.match, dt);
    if (this.still?.out) finale.out = this.still.out;
    this.lure(world, real.items.length);
    this.guises.update(world, real, me, this.people, this.match, this.camera, this.eye.inside, dt, time);
    const hunting = real.players[me]?.role === 'killer';
    const mine = world.players[me];
    const began = performance.now();
    this.fit.update(dt, this.busy);
    // The red night lets go when it is over.
    this.red += ((world.bloodMoon && !finale.on ? 1 : 0) - this.red) * (this.still?.film ? 1 : Math.min(1, dt * (!finale.on ? 0.7 : finale.waits ? 0 : 1.3)));
    this.relief += ((finale.on && finale.won && !finale.waits ? 1 : 0) - this.relief) * (finale.on ? Math.min(1, dt * 1.1) : 1);
    this.loss += ((finale.on && !finale.won && !finale.off ? 0.85 : 0) - this.loss) * (finale.on ? Math.min(1, dt * 1.1) : 1);
    this.moon.intensity = 0.55 * (1 + 0.8 * this.relief) * (1 + 0.3 * this.red);
    // Red light is dark light: under the red moon there is more of it, or nobody sees where to run.
    this.ambient.intensity = 0.55 * (1 + 0.7 * this.relief) * (1 + 1.2 * this.red);
    // Out at sea with everybody aboard the sky opens.
    const open = finale.boats ? this.relief : 0;
    this.fog.color.copy(NIGHT).lerp(BLOOD, this.red).lerp(MOONLIT, open * 0.62);
    this.fog.density = (0.016 + this.red * 0.004 - open * 0.004 - finale.airs * 0.005) * (this.still?.air ?? 1);
    this.moon.color.copy(MOON).lerp(MOON_RED, this.red);
    this.ambient.color.copy(FILL).lerp(FILL_RED, this.red);

    const { maw } = this.guises;
    const { gulp } = this;
    gulp.step(world, this.totem.root, dt);
    maw.mouth = gulp.mouth;
    this.meal = gulp.watched(world, world.players[me]);
    this.eye.feast = !!this.meal && Math.hypot(this.meal.x - world.players[me].x, this.meal.z - world.players[me].z) < 4.5;
    if (maw.quake) this.eye.jolt(maw.quake);
    this.balloon?.seat(world);
    // The camera first: what you hold hangs from it.
    this.eye.regard = world.players[me] && (this.vaults?.regard(world, world.players[me]) ?? chainedAt(world, world.players[me]));
    this.eye.update(world, me, pose, this.people[me], this.effects.water.dip, dt, time, !!this.still || finale.on);
    if (!this.still) finale.shoot(this.camera, time);
    // The boat before the people, who may sit in it.
    this.rocking.step(real, this.boat, dt);
    finale.float(this.boat, real, dt, time, this.rocking);
    this.effects.knocks = this.rocking.knocks;
    if (mine && !hunting && !finale.on && !this.still) for (const k of this.rocking.knocks) this.eye.nudge(k.who === me ? k.force : k.force * 0.7 * nearby(mine, k.at, 9));
    this.moorings.update(this.boat, this.still?.out ? 9 : finale.gone, finale.on ? finale.strain : real.engine >= 1 && real.sailing > 0 ? 0.4 : 0);
    this.sea.sail(this.boat.position.x, this.boat.position.z, finale.out, finale.rush, undefined, this.boat);
    // One name at a time: of the friend you look at.
    const off = (p: World['players'][number]) => Math.abs(Math.atan2(Math.sin(Math.atan2(p.x - mine.x, p.z - mine.z) - pose.yaw), Math.cos(Math.atan2(p.x - mine.x, p.z - mine.z) - pose.yaw)));
    const named = mine ? world.players.filter((p) => p !== mine && p.role !== 'killer' && p.status === 'up' && p.hiding < 0 && dist(p, mine) < 12 && off(p) < 0.3).sort((a, b) => off(a) - off(b))[0]?.id : undefined;
    world.players.forEach((p, i) => {
      const person = this.people[i];
      if (!person) return;
      if (real.players[i]?.role === 'killer') p = this.guises.folding(real.players[i]) ?? p;
      person.view = this.camera;
      person.watched = !this.still;
      person.dark = !gives(p, world.phase);
      person.first = i === me && this.eye.inside;
      if (PLAIN && i !== me && !this.still && !finale.on && this.rests(p, i, dt)) return;
      if (i === me) person.snack = world.items.find((o) => o.holder === GONE && !o.fake && (o.kind === 'fish' || o.kind === 'coconut'))?.kind === 'fish' ? 'fish' : 'coconut';
      if (!finale.play(i, person, dt, time) && !gulp.play(p, person, dt, time)) {
        const mood = moodOf(world, p, this.talk > 0);
        mood.own = i === me && !this.still;
        if (this.talkers.has(i) && !this.still) speaking(mood, p, this.levels[i]);
        person.update(this.nooses?.pose(world, maw.pose(p)) ?? maw.pose(p), dt + (this.late[i]?.dt ?? 0), time, mood, this.late[i]?.n ? RESTED : undefined);
        this.nooses?.lift(world, p, person.root, person.handAt, person.root.scale.x, dt, time);
        if (CANNONS.length) this.cannon?.hold(p, person.root, person.handAt, person.root.scale.x, time);
        if (p.role === 'killer' && (maw.gone || posing(p))) person.root.visible = false;
      }
      if (p.role === 'killer') gulp.shine(person, !!this.meal, dt, time);
      this.late[i] = { dt: 0, n: 0, x: p.x, y: p.y, z: p.z };
      if (p.pose === Pose.swim && !person.first) {
        if (p.status === 'up' && p.guise !== SUNK) person.ride(p, time);
        else person.root.position.y += swell(p.x, p.z, time);
        person.root.position.y -= this.effects.water.sunk(i);
      }
      // Nothing of the Fisherman is above the water but his eyes. From behind himself he has to know where he is.
      if (p.guise === SUNK && !person.first) person.root.position.y = swell(p.x, p.z, time) - (i === me ? 1.45 : 1.82);
      if (i === me && p.role === 'killer') person.root.position.y -= this.guises.crouch;
      // It carries whoever stands in it.
      if (!finale.on && this.rocking.dip && p.grounded && berthOf(p)) person.root.position.y += this.rocking.dip;
      if (p.status === 'ghost' && mine?.status !== 'ghost' && world.phase !== 'over') person.root.visible = false;
      // Somebody goes by another name now.
      if (this.called[i] !== p.name && i !== me) {
        const { material } = this.names[i].removeFromParent();
        material.map!.dispose();
        material.dispose();
        this.match.add((this.names[i] = nameTag((this.called[i] = p.name), p.look)));
      }
      const tag = this.names[i];
      // A computer player has a machine where friends have their face. The killer is not told: it would say whom to go for.
      tag.userData.bot?.(p.bot && mine?.role !== 'killer');
      tag.visible = !this.still?.film && person.root.visible && !finale.on && i !== me && p.role !== 'killer' && !!p.name && !!mine && mine.deal !== Deal.asked && mine.deal !== Deal.left && p.hiding < 0 && p.status === 'up' && dist(p, mine) < 12 && (i === named || this.talkers.has(i));
      if (tag.visible) {
        const d = Math.hypot(p.x - this.camera.position.x, p.z - this.camera.position.z);
        tag.material.opacity = Math.min(1, (12 - dist(p, mine!)) / 3, Math.max(0, d - 2.8) * 2);
        // Whoever stands right in front of you needs no name across your aim. The same size on the screen however far or near, and on small windows as well.
        tag.scale.set(1.75, 0.35, 1).multiplyScalar((d / 4.5) * Math.min(1.7, Math.max(1, 860 / pictureHeight())) * (FRAME.wide ? Math.tan((this.camera.fov * Math.PI) / 360) / 0.81 : 1));
        // A name is whole or not there: never cut by the edge of the window.
        const at = this.spot(p.x, p.y + 2.05, p.z);
        const half = Math.abs(this.spot(p.x + Math.cos(pose.yaw) * tag.scale.x * 0.5, p.y + 2.05, p.z - Math.sin(pose.yaw) * tag.scale.x * 0.5).x - at.x);
        if (at.behind || at.x - half < 4 || at.x + half > innerWidth - 4) tag.visible = false;
        this.clearOfMe(i, mine, tag, at, half, d, dt);
      }
      tag.position.set(p.x, p.y + (p.limp > 0 || p.status === 'down' ? 1.2 : nooseOf(world, p) ? 3.3 : 2.05) + this.lift, p.z);
      this.lift = 0;
      // To the killer a name is whole, or not there: he reads it only where nothing at all covers it.
      const hunts = mine?.role === 'killer';
      const { plate } = this.covers[i];
      plate.position.copy(tag.position);
      plate.scale.set(tag.scale.x * (tag.userData.wide ?? 1), tag.scale.y * 0.6, 1);
      const whole = this.covers[i].whole(tag.visible && hunts, dt);
      if (hunts && !whole) tag.visible = false;
      const lamp = this.lanterns[i];
      lamp.visible = person.root.visible && person.lampOut && p.pose < Pose.barrel;
      inFront(lamp, person.first);
      lamp.position.copy(person.handAt);
      lamp.quaternion.copy(person.lampTurn);
      // Your flame cowers and leans away when the killer is close, also from behind.
      if (i !== me || p.role === 'killer') return;
      const k = world.players.find((q) => q.role === 'killer');
      const d = k && k.status === 'up' ? dist(k, p) : 99;
      const fear = Math.max(0, 1 - Math.max(0, d - 4) / 11);
      const blow = lamp.userData.blow as THREE.Vector3;
      blow.lerp(new THREE.Vector3(k ? p.x - k.x : 0, 0, k ? p.z - k.z : 0).multiplyScalar(fear / Math.max(d, 0.5)), 1 - Math.exp(-4 * dt));
      this.cower = blow.length() * (0.85 + 0.15 * Math.sin(time * 17) * Math.sin(time * 7.3));
    });
    this.partNames(world, pose.yaw);
    this.placeItems(world, me, dt, time, hunting, real);
    // Backed against a wall, the camera ends up in your own head.
    if (mine && !finale.on && !this.still?.film && this.eye.hidesMe(mine)) {
      this.people[me].root.visible = this.lanterns[me].visible = false;
    }
    // Nor do you want to see somebody else from within.
    if (!this.still && !finale.on) world.players.forEach((p, i) => { if (i !== me && this.eye.hides(mine, p)) this.people[i].root.visible = this.lanterns[i].visible = false; });
    this.laden += ((mine && mine.carry >= 0 ? 1 : 0) - this.laden) * (1 - Math.exp(-7 * dt));
    this.night?.update(world, this.camera, dt, time);
    this.flight.update(this.camera, time);
    this.dust.update(this.camera, time);
    this.stretch();
    this.vaults?.update(world, this.camera, dt, time, me);
    // The next island is built while this one is still in the picture, and it may have none of these.
    if (TABLES.length) this.table?.update(world, this.camera, dt, time);
    if (ROPES.length) this.horn?.update(world, this.camera, dt, time);
    if (CANNONS.length) this.cannon?.update(world, me, this.camera.position, this.effects.dots, dt, time);
    this.nooses?.update(world, this.camera.position);
    this.stands?.update(world, time, this.camera.position);
    if (this.still?.air) this.bare(this.still.idol);
    this.placeLights(world, me, time, dt);
    LIFT.light?.(this);

    if (this.still) {
      const { from, to, fov = 50 } = this.still;
      this.camera.position.set(...from);
      this.camera.fov = fov;
      this.camera.far = this.still.far && !PLAIN ? 330 : 150;
      this.camera.updateProjectionMatrix();
      this.camera.lookAt(...to);
    }
    // After the camera of a film: what is far away hangs where that one looks from.
    this.balloon?.update(world, this.camera, dt, time, this.still || finale.on || mine?.seat || this.camera.far > 150 ? 0 : this.fog.density);
    const cam = this.camera.position;
    tread(world.players, cam, dt);
    this.face(world, me, dt);
    if (this.still?.air) FACED.value.z = -1;
    // From high above it goes twenty metres a second, and nobody sees a leaf change.
    this.land.stride = this.still?.far || (PLAIN && this.still?.air) ? 4 : 0.8;
    this.land.update(this.camera, (!this.still?.air && mine) || cam, time, finale);
    // Up a tree its leaves part where you look out.
    const tree = mine && perchOf(mine.hiding);
    // While you fall out of it they stay out of your way too.
    this.parted = this.still ? 0 : Math.max(this.eye.outlook, this.parted - dt / 1.6);
    const near = tree ?? (this.parted > 0 ? undefined : nearestTree(cam));
    if (near) NEST.at.value.set(...Object.values(trunkOf(near)) as [number, number], 0.4);
    const ahead = this.camera.getWorldDirection(NEST_WAY);
    NEST.eye.value.set(ahead.x, ahead.y, ahead.z, Math.min(1, this.parted * 2));
    // The bush you hide in is what you see of yourself: it does not make way.
    if (mine && mine.hiding >= 0 && (!tree || mine.poseTime > 0.4) || this.parted > 0) SEEN.value.set(cam.x, cam.z);
    // Down there every leaf would be in your face.
    PRONE.value = this.still || finale.on ? 0 : this.eye.prone;
    this.sea.update(time, cam.x, cam.z, this.fog.color, this.moon.color, this.lights, world);
    const { haze, red, time: clock } = this.sky.material.uniforms;
    haze.value.copy(this.fog.color);
    red.value = this.red;
    clock.value = time;

    this.effects.update(finale.on && real.bloodMoon ? { ...real, bloodMoon: false } : real, me, dt, time, this.talk);
    this.clues.update(world, time, this.trails);
    const own = real.players[me];
    this.calls = own?.role === 'killer' && this.call.update(real, own, this.nook.update(real, own));
    // The killer finds people, not parts.
    this.clues.root.visible = !this.still?.film && (!hunting || posing(real.players[me]));
    // No gull in front of the last picture, and no moths round the faces.
    this.creatures.root.visible = !finale.on || finale.t < 0.6;
    if (this.creatures.root.visible) this.creatures.update(world, me, this.camera, this.lanterns, dt, time);
    mistHides(this.match.children, this.camera, this.still?.far ? 300 : 78);
    this.finish(world, me, dt, time);
    this.busy = (performance.now() - began) / 1000;
  }

  /** Seconds and pictures since each person last moved, and where they were. */
  private late: { dt: number; n: number; x: number; y: number; z: number }[] = [];
  /** For weak machines: nobody sees that people out of view, or small in the distance, keep their pose for a picture or two. True while this one does. */
  private rests(p: World['players'][number], i: number, dt: number): boolean {
    const late = this.late[i];
    if (!late || p.status !== 'up' || p.limp > 0 || p.pose === Pose.swim || (p.guise ?? -1) >= 0) return false;
    const { position: eye, quaternion, projectionMatrix } = this.camera;
    const at = AWAY.set(p.x - eye.x, p.y + 1 - eye.y, p.z - eye.z);
    const far = at.length();
    at.applyQuaternion(BACK.copy(quaternion).invert());
    // Wide enough for the longest arm and weapon.
    const shows = at.z < 3 && Math.abs(at.x) < Math.max(0, -at.z) / projectionMatrix.elements[0] + 3.5;
    const step = AWAY.set(p.x - late.x, p.y - late.y, p.z - late.z);
    const since = late.dt + dt;
    // In view the feet slide along for that one picture: the slower the machine, the further off it has to be. Close behind you their steps are heard, so they keep better time.
    if (step.lengthSq() > 1 || (shows ? late.n >= 1 || far < 16 || far < 480 * since || since > RESTED : since > (far < 16 && late.n ? 0.07 : RESTED))) return false;
    const person = this.people[i];
    person.root.position.add(step);
    person.handAt.add(step);
    this.lanterns[i].position.add(step);
    late.dt = since;
    late.n++;
    late.x = p.x;
    late.y = p.y;
    late.z = p.z;
    return true;
  }

  /** Who is drawn whole although a wall that is not drawn goes through them, and who is not drawn at all, each with what they hold. */
  private across(world: World, me: number, walls: readonly Plane[]): [THREE.Object3D[], THREE.Object3D[]] {
    const lists: [THREE.Object3D[], THREE.Object3D[]] = [[], []];
    if (walls.length) world.players.forEach((p, i) => {
      const person = this.people[i];
      // Whoever is carried goes with whoever carries them.
      const by = p.heldBy >= 0 ? p.heldBy : i;
      const shown = i === me || by === me || (!!person?.root.visible && this.eye.shows(world.players[me], world.players[by]));
      if (!person || (i !== me && !person.root.visible) || shown === undefined) return;
      const all = [person.root, this.lanterns[i], this.names[i], ...this.items.filter((_, k) => world.items[k]?.holder === i), ...(p.role === 'killer' ? [this.guises.root] : [])];
      lists[shown ? 0 : 1].push(...all.filter((o) => o?.visible));
    });
    return lists;
  }

  private parted = 0;

  /** For the film before a match: it shows the place, not who is where or what lies where. */
  private bare(idol?: { at: [number, number, number]; yaw: number }): void {
    for (const o of [...this.people.map((p) => p.root), ...this.lanterns, ...this.items, ...this.glows, ...this.names]) o.visible = false;
    if (!idol) return;
    const { root } = this.totem;
    root.visible = true;
    root.scale.setScalar(1);
    root.position.set(idol.at[0], idol.at[1], idol.at[2]);
    root.quaternion.setFromAxisAngle(UP, idol.yaw);
  }
  /** Two eyes in the mist, nobody's in particular. */
  private eyes?: THREE.Sprite[];
  private lurk(): void {
    const eyes = this.still?.eyes;
    if (!eyes && !this.eyes) return;
    this.eyes ??= [-1, 1].flatMap((side) => [0.2, 1].map((size) => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW_MAP, color: size < 0.5 ? '#fff4d8' : '#e8a24a', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
      s.userData = { side, size };
      this.scene.add(s);
      return s;
    }));
    for (const s of this.eyes) {
      const { side, size } = s.userData;
      if (!(s.visible = !!eyes && eyes.open > 0)) continue;
      const { elements: m } = this.camera.matrixWorld;
      s.position.set(eyes!.at[0] + m[0] * side * 0.17, eyes!.at[1], eyes!.at[2] + m[2] * side * 0.17);
      s.scale.set(size * 1.5, size * 1.2 * Math.max(0.12, eyes!.open), 1);
      s.material.opacity = (size < 0.5 ? 1 : 0.34) * eyes!.open;
    }
    if (!eyes) for (const s of this.eyes.splice(0)) { s.removeFromParent(); s.material.dispose(); }
    if (!this.eyes.length) this.eyes = undefined;
  }

  /** Draws the picture, and what light does to the air in it. */
  private finish(world: World, me: number, dt: number, time: number): void {
    if (!this.still && !this.fit.size) this.redress(this.scene, this.camera, this.tuning);
    const { renderer, scene, camera, post } = this;
    camera.updateMatrixWorld();
    const mine = world.players[me];
    const hunter = world.players.find((p) => p.role === 'killer');
    const seen = !!hunter && !!this.people[hunter.id]?.root.visible;
    const near = hunter && seen && mine && mine !== hunter && mine.status === 'up' && !this.still ? 1 - (dist(hunter, mine) - 3) / 13 : 0;
    this.dread += (Math.min(1, Math.max(0, near)) - this.dread) * (1 - Math.exp(-2.5 * dt));
    this.hunter.set(hunter?.x ?? 0, (hunter?.y ?? 0) + 0.2, hunter?.z ?? 0, seen && hunter !== mine ? 1 : 0);
    // Down or hidden your eyes get used to the dark, so there is still something to watch.
    const strain = mine?.status === 'down' ? 2.8 : mine && mine.hiding >= 0 ? 1.4 : 1;
    this.strain += (strain - this.strain) * (1 - Math.exp(-1.5 * dt));
    renderer.toneMappingExposure = EXPOSURE * (this.still?.film ?? this.strain * this.finale.bright) * 1.3 ** settings.light;
    this.lurk();
    // Under water the Fisherman has two lights of his own: guise.ts.
    const eyes = seen && hunter !== mine && hunter!.status === 'up' && hunter!.guise !== SUNK && !posing(hunter!) ? this.people[hunter!.id].root.getObjectByName('eyes') : undefined;
    // Where a wall is not drawn, it is your own head that must see him, not the camera behind the wall.
    if (eyes?.visible) this.stare.update(eyes, camera, renderer.domElement.height, mine && !this.still && this.eye.cuts.length ? HEAD.set(mine.x, mine.y + 1.4, mine.z) : camera.position, world.killerLook, hunter!.stun > WAKES ? 0 : 1, mine?.status === 'ghost', hunter!.speed, this.fog.density, this.red, dt, time);
    else this.stare.hide();
    // Whoever is nearest casts soft shadows from lamps.
    const at = new THREE.Vector3();
    const close = world.players.map((p, i) => ({ p, i, far: Math.hypot(p.x - camera.position.x, p.z - camera.position.z) }))
      .filter(({ p, i }) => this.people[i]?.root.visible && p.status !== 'ghost' && p.limp <= 0 && p.status === 'up').sort((a, b) => a.far - b.far);
    for (let k = 0; k < FOLK; k++) {
      const who = close[k]?.p;
      if (who) at.set(who.x, who.y, who.z).applyMatrix4(camera.matrixWorldInverse).toArray(folk, k * 4);
      folk[k * 4 + 3] = who ? (who.role === 'killer' ? 2.5 : 1.65) : 0;
    }
    renderer.info.reset();
    const walls = this.still || this.finale.on ? NOTHING : this.eye.cuts;
    const [whole, out] = this.across(world, me, walls);
    // Far off in the dark his body goes and two lights are left, for whoever is alive.
    const gone = seen && hunter !== mine && mine && mine.status !== 'ghost' && mine.status !== 'escaped' && !this.still && !this.finale.on
      ? 1 - left(Math.hypot(hunter!.x - camera.position.x, hunter!.y + 1 - camera.position.y, hunter!.z - camera.position.z), this.lit) : 0;
    this.hunter.w *= 1 - gone;
    const body = hunter && this.people[hunter.id];
    const draw = () => {
      body?.sink(1 - gone);
      for (const o of out) o.visible = false;
      this.cutter.draw(walls, camera, () => renderer.render(scene, camera), whole);
      for (const o of out) o.visible = true;
      // The same skin is worn in the menu.
      body?.sink(1);
    };
    if (!post) {
      onScreen(renderer, draw);
      return this.overlay();
    }
    // The picture before this one, one frame old: soft enough for smoke. Some headsets draw straight into it, and then it cannot be read.
    // With smoothed edges off (slow computers) that depth is part of the very picture being drawn: the browser then drops every spark, splash and puff.
    const read = this.drawn && post.scene.samples > 0 && !renderer.extensions.has('WEBGL_multisampled_render_to_texture');
    this.effects.dots.fades(read ? post.scene.depthTexture : null, read ? post.air.texture : null, camera);
    this.drawn = true;
    LIFT.mirror?.(renderer, scene, camera, this.sea.mesh, post.scene);
    renderer.setRenderTarget(post.scene);
    draw();
    post.draw(camera, this.moon, this.glare, { mist: this.fog.color, time, red: this.red, dread: this.dread, ghost: this.finale.on ? this.loss : mine?.status === 'ghost' ? 1 : 0, hunter: this.hunter, fine: quality.now.fine, walls });
    if (read) this.effects.dots.smoke(renderer, camera, this.dread, this.finale.on ? this.loss : mine?.status === 'ghost' ? 1 : 0);
    this.overlay();
  }

  /** How deep the finished picture is, for what is laid over it. None where the picture goes straight to the screen. */
  get depth(): THREE.Texture | null {
    return this.post && !this.renderer.extensions.has('WEBGL_multisampled_render_to_texture') ? this.post.scene.depthTexture : null;
  }

  private overlay(): void {
    if (!this.above.children.some((o) => o.visible)) return;
    const { renderer } = this;
    renderer.autoClear = false;
    renderer.setRenderTarget(null);
    renderer.render(this.above, this.camera);
    renderer.autoClear = true;
  }

  private placeItems(world: World, me: number, dt: number, time: number, hunting: boolean, real: World): void {
    this.talk = Math.max(0, this.talk - dt);
    const ease = 1 - Math.exp(-26 * dt);
    const turn = new THREE.Quaternion();
    // Physics and the network both move in steps, so things glide to where they should be.
    const glide = (obj: THREE.Object3D, o: { x: number; z: number; q: readonly number[] }, y: number) => {
      const [dx, dy, dz] = [obj.position.x - o.x, obj.position.y - y, obj.position.z - o.z];
      const far = Math.sqrt(dx * dx + dy * dy + dz * dz);
      const { quaternion: q } = obj;
      // It lies there already. A turn and its opposite are the same one.
      if (far < 1e-4 && Math.abs(q.x * o.q[0] + q.y * o.q[1] + q.z * o.q[2] + q.w * o.q[3]) > 1 - 1e-8) return;
      const k = far > 3 ? 1 : ease;
      obj.position.x += (o.x - obj.position.x) * k;
      obj.position.y += (y - obj.position.y) * k;
      obj.position.z += (o.z - obj.position.z) * k;
      obj.quaternion.slerp(turn.set(o.q[0], o.q[1], o.q[2], o.q[3]), k);
    };
    world.props.forEach((o, i) => this.props[i] && glide(this.props[i], o, o.y < 0.4 && landHeight(o.x, o.z) < -0.3 ? o.y + swell(o.x, o.z, time) : lieAt(o.x, o.z, o.y)));
    for (const p of world.players) if (p.grip >= 0 && this.props[p.grip]) this.people[p.id]?.heave(this.props[p.grip], world.props[p.grip].kind);
    // By what is true and not by what you may see: it must do the same on every screen, his too.
    const carried = world.items.find((i) => i.kind === 'totem')?.holder ?? -1;
    this.totem.root.getWorldDirection(AHEAD);
    this.vigil.step(this.finale.on ? world : real, carried, Math.atan2(AHEAD.x, AHEAD.z), dt);
    this.totem.root.userData.turned = this.vigil.off;
    const [mine, self] = [world.players[me], this.people[me]];
    // You fed it: the bite goes from your hand into its mouth.
    if (mine && self?.first && mine.food < this.was.food && world.belly > this.was.belly + 3) {
      const mouth = this.totem.root.localToWorld(new THREE.Vector3(0, 0.42, 0.36));
      if (mouth.distanceTo(self.root.position) < REACH + 1.5) self.pass(self.snack, self.snackAt, NO_TURN, mouth);
    }
    world.items.forEach((item, i) => {
      const obj = this.items[i];
      const glow = this.glows[i];
      const there = item.holder !== GONE && item.lost <= 0;
      // Small things you take go up into your hand. This one picture it is still drawn where it lay.
      const taken = item.holder === GONE && this.lay[i] && self?.first && obj.visible && (mine!.food > this.was.food || mine!.hp > this.was.hp || mine!.powder > this.was.powder) && obj.position.distanceTo(self.root.position) < REACH + 0.6;
      if (taken) self.pass(item.kind, obj.position, obj.quaternion);
      this.lay[i] = item.holder === ON_GROUND && item.lost <= 0;
      // Food you throw leaves from where you held it.
      const thrower = there && !obj.visible && item.hot > 0.5 ? this.people[item.thrower] : undefined;
      if (thrower?.first) {
        obj.position.copy(thrower.snackAt);
        obj.scale.setScalar(0.5);
        inFront(obj, true);
      }
      const sets = there && !obj.visible && item.kind === 'snare' && item.holder === ON_GROUND ? this.people[item.thrower] : undefined;
      if (sets?.first) {
        sets.fromBelow(obj);
        inFront(obj, true);
      }
      obj.visible = there;
      // Out of your hands it grows back to its own size as it flies.
      obj.scale.setScalar(obj.scale.x + (1 - obj.scale.x) * (1 - Math.exp(-5 * dt)));
      const goes = item.holder === ON_GROUND && leaving(obj, item, !!this.people[item.thrower]?.first, dt, item.kind === 'snare');
      if (item.holder < 0) inFront(obj, false);
      if (isPart(item)) {
        const knot = showKnot(obj, item, world, time);
        // Its chain falls off piece by piece, as the pointers turn to it.
        showStuck(obj, !knot ? item.stuck : item.kind === 'fuel can' ? turnsOf(item.stuck).filter(Boolean).length * 10 : 0, time, item.holder === ON_GROUND);
      }
      if (taken) obj.visible = true;
      glow.visible = false;
      const holder = world.players[item.holder];
      if (item.holder !== IN_BOAT) this.rocking.gone(i, item.holder);
      if (holder) {
        // Hugged to the chest, where everyone can see who has what.
        this.people[item.holder].hold(obj, holder.yaw, item.kind);
        obj.visible = holder.hiding < 0;
      } else if (item.holder === IN_BOAT) {
        AHEAD.copy(obj.position);
        turn.copy(obj.quaternion);
        // The parts come first in the island's item list. A later delivery must never move one already aboard.
        this.finale.stow(i, obj);
        this.rocking.fly(i, obj, AHEAD, turn, dt);
      } else {
        if (!goes) glide(obj, item, lieAt(item.x, item.z, item.y));
        const special = item.kind === 'totem' || (isPart(item) && (!hunting || world.bloodMoon));
        glow.visible = special && obj.visible && !goes;
        if (glow.visible && isPart(item)) glow.material.color.copy(GLOWING[item.kind as PartKind]);
        glow.position.copy(obj.position);
        glow.position.y += 0.55;
        // Pulse slowly in the distance. Up close leave the face clear.
        glow.material.opacity = item.kind === 'totem'
          ? (0.58 + 0.23 * Math.sin(time * 2.4)) * THREE.MathUtils.clamp(glow.position.distanceTo(this.camera.position) / 8 - 0.6, 0, 1)
          : 0.3 + Math.sin(time * 2.4) * 0.1;
      }
    });
    wear(world, this.people, this.items, this.effects.dots, this.camera, dt, time);
    if (mine) Object.assign(this.was, { food: mine.food, hp: mine.hp, powder: mine.powder, belly: world.belly });
    const n = world.items.findIndex((i) => i.kind === 'totem');
    const idol = world.items[n];
    // The weakest machines get the cards alone.
    this.tempter.update(world, me, quality.about.level === 'low' || this.finale.on || !!this.still?.film, dt, time, this.camera, this.people[me]?.fists(this.fists));
    const knock = this.tempter.knocked();
    if (knock) this.bump(knock);
    if (this.tempter.flinch && this.people[me] && !this.eye.inside) this.people[me].root.rotateX(-this.tempter.flinch);
    if (this.finale.due) this.tempter.take(this.finale.due, this.camera.position, dt, time);
    const near = idol && this.items[n]?.visible && idol.holder !== IN_BOAT && !this.finale.on ? this.regard.look(world, this.totem.root, idol.holder, this.talk > 0, time) : undefined;
    const { left, keen, goes } = this.vigil;
    const gapes = idol && !this.finale.on ? this.gulp.stone(world, this.totem.root, dt, time) : undefined;
    this.totem.update({ belly: world.belly, talk: this.talk, bloodMoon: world.bloodMoon, near: left === undefined ? near : { yaw: left, pitch: 0 }, speaks: true, keen, maw: gapes, moved: gapes ? 1 : goes ? 0.8 : 0 }, dt, time);
  }


  /**
   * From behind, no leaf hides whom you are about to strike, or him when he comes for you. Only close by and on the move:
   * who stands still behind a fern stays hidden.
   */
  private gone = false;
  private blow = 0;
  private open = false;
  private right = true;
  private now?: World['killerLook'];
  /** How far the name is lifted over the killer's own head, m: now, and gliding there. */
  private lift = 0;
  /** For each name, whether something is in front of it. */
  private covers: Covered[] = [];
  private lifts: number[] = [];
  /** Seen from behind the killer his own head must not stand before a name: there it hangs over the head. */
  private clearOfMe(i: number, mine: Player | undefined, tag: THREE.Sprite, at: { x: number; y: number }, half: number, d: number, dt: number): void {
    const bone = !this.eye.inside && mine?.role === 'killer' ? this.people[mine.id]?.root.getObjectByName('eyes')?.parent : undefined;
    let want = 0;
    if (bone) {
      bone.getWorldPosition(AHEAD);
      const near = Math.max(0.5, Math.hypot(AHEAD.x - this.camera.position.x, AHEAD.z - this.camera.position.z));
      const metre = this.spot(AHEAD.x, AHEAD.y, AHEAD.z).y - this.spot(AHEAD.x, AHEAD.y + 1, AHEAD.z).y;
      const head = this.spot(AHEAD.x, AHEAD.y + 0.5, AHEAD.z);
      if (near < d && Math.abs(head.x - at.x) < half + metre * 0.45) want = Math.max(0, Math.min(2.5, ((at.y - head.y) / metre) * (d / near) + tag.scale.y * 0.6));
    }
    const was = this.lifts[i] ?? want;
    this.lift = this.lifts[i] = was + (want - was) * (1 - Math.exp((want > was ? -28 : -7) * dt));
  }
  private hushed = new Set<number>();
  /** Friends in a row, one behind the other: one name on one spot. */
  private partNames(world: World, yaw: number): void {
    const list: NameBox[] = [];
    world.players.forEach(({ id }, i) => {
      const tag = this.names[i];
      if (!tag?.visible || tag.material.opacity < 0.15) return;
      const { x, y, z } = tag.position;
      const at = this.spot(x, y, z);
      const half = tag.scale.x * 0.5 * (tag.userData.wide ?? 1);
      const w = Math.abs(this.spot(x + Math.cos(yaw) * half, y, z - Math.sin(yaw) * half).x - at.x);
      list.push({ id, x: at.x, y: at.y, w, h: (w / half) * tag.scale.y * 0.3, far: Math.hypot(x - this.camera.position.x, z - this.camera.position.z) });
    });
    oneName(list, this.hushed);
    for (const id of this.hushed) this.names[id].visible = false;
  }
  /** Whoever the killer is after shows through his own back. */
  private seeThrough(p: Player | undefined, prey: Player | undefined, dt: number): void {
    const { camera } = this;
    const h = HOLE.value;
    const hunts = p?.role === 'killer' && !this.still && !this.finale.on && !this.eye.inside;
    if (hunts) camera.updateMatrixWorld();
    const at = hunts && prey && AHEAD.set(prey.x, prey.y + 0.85, prey.z).applyMatrix4(camera.matrixWorldInverse);
    const clear = !!at && at.z < -1 && clearLine(p!, prey!);
    // Between narrow walls he fades altogether. A coat with a window in it frightens nobody.
    this.gone = hunts && this.eye.pressed > (this.gone ? 0.5 : 0.95);
    // As he strikes you look at his own back: only a small window in it, never bitten in two.
    this.blow = p && p.windup > 0 ? 0.45 : Math.max(0, this.blow - dt);
    // The Clown lifts his hammer right between you and whom he hits. It is thin until it comes down.
    VEIL.value += ((hunts && p!.windup > 0.07 && this.blow > 0 && this.now === 'clown' && this.right && !this.open ? 0.45 : 0) - VEIL.value) * (1 - Math.exp(-30 * dt));
    if (VEIL.value < 0.02) VEIL.value = 0;
    // Standing beside his back the prey needs no window in it.
    const own = clear && MINE.set(p!.x, p!.y + 1.3, p!.z).applyMatrix4(camera.matrixWorldInverse);
    const apart = own ? Math.abs(at!.x / at!.z - own.x / own.z) + 0.6 / own.z + 0.26 / at!.z : -1;
    // The hammer is in his right hand: only in the way of whoever stands to the right of him.
    if (own) this.right = at!.x / at!.z < own.x / own.z;
    this.open = apart > (this.open ? -0.05 : -0.01);
    const want = this.gone ? 1.01 : clear && !this.open ? 0.86 : 0;
    if (want) {
      const k = h.w < 0.02 ? 1 : 1 - Math.exp(-12 * dt);
      const to = clear ? [at!.x / at!.z, at!.y / at!.z, (this.blow > 0 ? 0.63 : 1.15) / -at!.z] : [0, 0, 0.3];
      h.set(h.x + (to[0] - h.x) * k, h.y + (to[1] - h.y) * k, h.z + ((this.gone ? 9 : to[2]) - h.z) * k, h.w);
    }
    // Nor do his own eyes shine through from the front.
    const eyes = p && (want || h.w) ? this.people[p.id]?.root.getObjectByName('eyes') : undefined;
    if (eyes) eyes.visible = !want && h.w < 0.05;
    h.w += (want - h.w) * (1 - Math.exp(-10 * dt));
    if (h.w < 0.02 && !want) h.w = 0;
  }
  private face(world: World, me: number, dt: number): void {
    const p = world.players[me];
    const hunts = p?.role === 'killer';
    const near = !p || p.status === 'ghost' || this.eye.inside ? undefined : world.players.filter((q) => q !== p && (hunts ? q.status === 'up' : q.role === 'killer') && q.hiding < 0 && q.guise === HIMSELF && !(q.under > 0) && (q.speed > 2.5 || q.windup > 0 || Math.hypot(q.x - p.x, q.z - p.z) < (hunts ? 3.6 : 4.5)))
      .map((q) => ({ q, d: Math.hypot(q.x - p.x, q.z - p.z) })).filter(({ q, d }) => d < (hunts ? 5.5 : 9) && (q.x - p.x) * Math.sin(p.aim) + (q.z - p.z) * Math.cos(p.aim) > 0.5 * d).sort((a, b) => a.d - b.d)[0]?.q;
    this.now = world.killerLook;
    this.seeThrough(p, near, dt);
    const v = FACED.value;
    // Or the totem while it asks you, but he comes first.
    const keep = this.meal ?? near ?? this.tempter.stands;
    if (keep) {
      const k = v.z < 0.02 ? 1 : 1 - Math.exp(-14 * dt);
      v.x += (keep.x - v.x) * k;
      v.y += (keep.z - v.y) * k;
    }
    v.z += ((keep ? 1 : 0) - v.z) * (1 - Math.exp(-(keep ? 7 : 3) * dt));
    if (v.z < 0.01 && !keep) v.z = 0;
  }

  private placeLights(world: World, me: number, time: number, dt: number): void {
    const { finale } = this;
    const centre = this.still?.air ? { x: this.still.to[0], z: this.still.to[2] } : finale.on ? finale.lightCentre : world.players[me] ?? CAMP;
    const y = finale.on && !this.still?.air && finale.lightHeight !== undefined ? finale.lightHeight : Math.max(finale.on ? 0 : -99, landHeight(centre.x, centre.z));
    // Move in whole steps so shadow edges do not crawl.
    const x = Math.round(centre.x * 2) / 2;
    const z = Math.round(centre.z * 2) / 2;
    this.moon.position.set(x + MOON_WAY.x * 60, y + MOON_WAY.y * 60, z + MOON_WAY.z * 60);
    this.moon.target.position.set(x, y, z);

    this.totem.root.getWorldDirection(this.gaze).multiplyScalar(0.6);
    const sparks: Spark[] = [];
    LAMPS.forEach((l, flame) => {
      // Taken in long before it shines, or it would push another out as it comes.
      if (Math.abs(l.x - centre.x) < 46 && Math.abs(l.z - centre.z) < 46) sparks.push(l.x === CAMP.x && l.z === CAMP.z ? { ...l, power: 12.5, color: FIRE, flame } : { power: 10, ...l, flame });
    });
    world.players.forEach((p, i) => {
      if (this.still?.air || !p.lantern || p.status !== 'up' || p.hiding >= 0 || p.role === 'killer') return;
      const h = this.people[i]?.handAt;
      // Your own shines from just above what you hold, on the side you see.
      // A load is kept further from it, or it would glow; the light is stronger by as much. It moves over, never jumps.
      const near = 0.55 - 2.25 * this.laden;
      // It swings wider than the lantern does, so you see the light move on the ground.
      const lean = this.people[i]?.lean ?? { x: 0, z: 0 };
      if (h && i === me && this.eye.inside) sparks.push(outOfWalls({ x: h.x + Math.sin(p.aim) * near + lean.x * 3, y: h.y + 0.75 + 0.3 * this.laden, z: h.z + Math.cos(p.aim) * near + lean.z * 3, power: (14.5 + 2 * this.laden) * (1 - 0.45 * this.cower) * (1 - 0.25 * this.red) }, p));
      // From behind it goes before you, so you stand dark against what it shows.
      else if (h && i === me) sparks.push(outOfWalls({ x: h.x + Math.sin(p.yaw) * 0.8 + lean.x * 2, y: Math.max(h.y, p.y + 0.5) + 0.55, z: h.z + Math.cos(p.yaw) * 0.8 + lean.z * 2, power: 14 * (1 - 0.3 * this.cower) * (1 - 0.25 * this.red), flame: i }, p));
      else if (h) sparks.push(outOfWalls({ x: h.x + Math.sin(p.yaw) * 0.45, y: Math.max(h.y, p.y + 0.5) + 0.12, z: h.z + Math.cos(p.yaw) * 0.45, power: 4.6, flame: i }, p));
    });
    // A dull light from above and one side, as if it drew the moon: it shows the planes of the stone and a little ground, and leaves the eyes dark.
    const idol = world.items.find((i) => i.kind === 'totem' && i.holder !== GONE && i.lost <= 0);
    const at = idol && (!this.still?.air || this.still.idol) && this.totem.root.position;
    // With its eye on somebody the light goes before it on the ground, so you can tell which way from behind too.
    const { keen } = this.vigil;
    const [out, side] = [2.6 + 2.6 * keen, 2 - 2 * keen];
    if (at) sparks.push({ x: at.x + this.gaze.x * out - this.gaze.z * side, y: at.y + 1.7 - 0.5 * keen, z: at.z + this.gaze.z * out + this.gaze.x * side, power: 9 + 41 * keen, color: world.bloodMoon || world.belly < 18 ? MAD : this.ember.copy(SPIRIT).lerp(STARES, keen) });
    if (this.tempter.light.power > 0) sparks.push(this.tempter.light);
    // What a killer sees by: a cold light over his own shoulders, on his own screen only.
    const mine = world.players[me];
    if (mine?.role === 'killer' && mine.status === 'up' && !this.finale.on && !this.still?.air) {
      // The Hermit waits in the dark for somebody to come by: his light lies further out, on what he looks at.
      const waits = world.killerLook === 'hermit';
      const out = waits ? 6 : 1.2;
      sparks.push({ x: mine.x + Math.sin(mine.aim) * out, y: mine.y + (waits ? 4 : 3.6), z: mine.z + Math.cos(mine.aim) * out, power: landHeight(mine.x, mine.z) < 0 ? 4 : waits ? 34 : 10, color: COLD, reach: waits ? 18 : 11 });
    }
    const { struck } = this.effects;
    const lit = 1 - (time - struck.at) / 1.4;
    const hit = world.players[struck.id];
    if (hit && lit > 0 && mine?.status === 'ghost') {
      const [cx, cz] = [this.camera.position.x - hit.x, this.camera.position.z - hit.z];
      const d = Math.hypot(cx, cz) || 1;
      sparks.push({ x: hit.x + (cx / d) * 1.4, y: hit.y + 2.1, z: hit.z + (cz / d) * 1.4, power: 40 * Math.min(1, lit * 2), color: COLD, reach: 8 });
    }
    if (this.lent) sparks.push(this.lent);
    sparks.push(...gunSparks(world), ...this.effects.kegs.glare);
    sparks.push(...this.effects.crackers.glare);
    const toys = shining(world, time);
    sparks.push(...toys);
    sparks.push(...finale.lamps(world, time));
    if (this.night?.spark) sparks.push(this.night.spark);
    if (this.vaults) sparks.push(...this.vaults.sparks);
    if (this.table) sparks.push(...this.table.sparks);
    if (this.horn) sparks.push(...this.horn.sparks);
    if (this.cannon) sparks.push(...this.cannon.sparks);
    if (this.balloon) sparks.push(...this.balloon.sparks);
    // What shines on him, whether or not this machine has a light to spare for it.
    const him = world.players.find((p) => p.role === 'killer');
    this.lit = 0;
    if (him) for (const s of sparks) if (!s.color || s.color === FIRE) this.lit = Math.max(this.lit, lights(Math.hypot(s.x - him.x, s.y - him.y - 1, s.z - him.z)));
    const far = (s: Spark) => Math.hypot(s.x - centre.x, s.y - y - 1, s.z - centre.z);
    // Only so many shine at once. The strong ones come first, and each is dark by the time another takes its place, so none jumps on or off.
    const rank = (s: Spark) => far(s) * Math.sqrt(10 / Math.max(s.power, 1));
    sparks.sort((a, b) => rank(a) - rank(b));
    const next = sparks[this.lights.length];
    // Never further than where new ones come in, or the first to come would switch others off.
    const limit = Math.min(30, next ? rank(next) : 30);
    this.lights.forEach((light, i) => {
      const s = sparks[i];
      const flame = s?.flame ?? 0;
      light.intensity = s ? s.power * Math.min(1, Math.max(0, (32 - far(s)) / 10)) * Math.min(1, Math.max(0, limit - rank(s)) / Math.min(4, limit * 0.25)) * (1 + Math.sin(time * 11 + flame * 2) * 0.05 + Math.sin(time * 23 + flame) * 0.03) : 0;
      if (s) {
        light.color.copy(s.color ?? WARM);
        light.position.set(s.x, s.y, s.z);
        // shade.ts knows the campfire by its reach.
        light.distance = s.color === FIRE ? 9 : s.reach ?? 7.5;
      }
    });
    if (!this.post) return;
    // Mist glows round lamps much further off than they light the ground.
    const cam = this.camera.position;
    const away = (s: Spark) => Math.hypot(s.x - cam.x, s.y - cam.y, s.z - cam.z);
    // First what shows people the way: the boat, and signs over parts nearby.
    // For the killer: the people.
    const hunts = world.players[me]?.role === 'killer';
    // The boat needs a place of its own among the glows. There is room for ten.
    const goes = world.sailing > 0 && world.phase === 'play' && !finale.on;
    const room = goes ? 8 : 9;
    const signs = [...this.clues.glows(cam, time).slice(0, hunts ? 1 : room), ...(this.vaults?.glows ?? []), ...(this.table?.glows ?? []), ...preyLamps(world, me, (i) => this.people[i]?.handAt, cam, time)];
    const far2 = [...LAMPS.map((l) => ({ ...l, power: 1.4 * (l.power ?? 10) })), ...sparks.filter((s) => s.power < 8 && !s.color && !hunts)].map((s) => ({ ...s, d: away(s) })).filter((s) => s.d < 75).sort((a, b) => a.d - b.d);
    // Always the same number, or a sign that comes or goes would switch a lamp. Whatever is next to be left out has faded by then.
    const most = Math.max(0, Math.min(6, room - signs.length));
    const edge = Math.min(75, far2[most]?.d ?? 75);
    this.glare = [...signs, ...far2.slice(0, most).map((s) => ({ x: s.x, y: s.y, z: s.z, color: WARM, tight: 0.6, power: s.power * 0.0008 * Math.min(1, (75 - s.d) / 20) * Math.min(1, (edge - s.d) / Math.min(8, edge * 0.25)) * Math.min(1, 0.15 + s.d / 5) }))];
    // The engine runs: seen in the mist from far off. Faster as time runs out, never twice a second, and faint when you stand beside it.
    if (goes) {
      const hurry = 1 - Math.min(1, world.sailing / 25);
      this.turn += dt * (0.45 + 1.2 * hurry);
      this.glare.push({ x: BOAT.x, y: 4, z: BOAT.z, color: WARM, tight: 0.07, power: calling(this.turn, hurry) * Math.min(1, Math.hypot(BOAT.x - cam.x, BOAT.z - cam.z) / 30) });
    }
    for (const s of toys) if (s.mist > 0) this.glare.push({ x: s.x, y: s.y, z: s.z, color: s.color, tight: 0.09, power: s.mist });
    // The volcano shows red through the mist from anywhere, to find your way by.
    if (LAVA) this.glare.push({ x: LAVA.x, y: LAVA.y + 3, z: LAVA.z, color: EMBER, tight: 0.07, power: 0.05 * Math.min(1, Math.max(0, (Math.hypot(LAVA.x - cam.x, LAVA.z - cam.z) - 22) / 40)) * (1 + this.red * 0.6 + Math.sin(time * 0.7) * 0.12) });
  }

  /** For tests. */
  get stats() {
    return { ...this.renderer.info.render, sharp: this.fit.sharp, quality: quality.about };
  }

  get element(): HTMLCanvasElement {
    return this.canvas;
  }
}

/**
 * A lantern held out against a wall would shine from inside it, and the side you see would stay black.
 * So its light comes back towards whoever holds it, and gets weaker, until it hangs in free air.
 */
function outOfWalls(s: Spark, p: { x: number; z: number }): Spark {
  const inside = (x: number, z: number) => landHeight(x, z) > s.y - 0.3 || walled(x, s.y, z, 0.35);
  for (let t = 1; t > 0; t -= 0.25) {
    const [x, z] = [p.x + (s.x - p.x) * t, p.z + (s.z - p.z) * t];
    if (!inside(x, z)) return { ...s, x, z, power: s.power * (0.45 + 0.55 * t) };
  }
  // Right against it: a little behind your own back.
  return { ...s, x: p.x - (s.x - p.x) * 0.3, z: p.z - (s.z - p.z) * 0.3, power: s.power * 0.4 };
}

/** Takes everything out of a group and frees its graphics memory. */
function empty(group: THREE.Group): void {
  group.traverse((o) => {
    if (o instanceof THREE.Mesh && !o.geometry.userData.keep) o.geometry.dispose();
    if (o instanceof THREE.SkinnedMesh) o.skeleton.dispose();
    if (o instanceof THREE.Sprite && o.material.map !== GLOW_MAP) o.material.map?.dispose();
  });
  group.clear();
}

/** A face and a name. The same face stands for that person on the map and in the corner. */
function nameTag(text: string, look: number): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 64;
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  let shows: ((bot: boolean) => void) | undefined;
  let part = 1;
  if (text) {
    const c = canvas.getContext('2d', { willReadFrequently: true })!;
    c.font = '400 31px Stranded, Cabin';
    const wide = Math.min(230, c.measureText(text).width);
    const left = 160 - (wide + 52) / 2;
    part = (wide + 52) / 320;
    c.lineWidth = 7;
    c.lineJoin = 'round';
    c.strokeStyle = '#24161a';
    c.fillStyle = '#ffe9c4';
    c.strokeText(text, left + 52, 43, 230);
    c.fillText(text, left + 52, 43, 230);
    const image = picture(face(look));
    let bot = false;
    const draw = () => {
      c.save();
      c.beginPath();
      c.arc(left + 22, 32, 21, 0, 7);
      c.fillStyle = '#5a3a28';
      c.fill();
      c.clip();
      if (bot) {
        c.fillStyle = '#ffe9c4';
        c.fillRect(left + 20.5, 15, 3, 6);
        c.beginPath();
        c.roundRect(left + 9, 20, 26, 23, 6);
        c.fill();
        c.fillStyle = '#24161a';
        for (const x of [16.5, 27.5]) {
          c.beginPath();
          c.arc(left + x, 31, 3, 0, 7);
          c.fill();
        }
      } else if (image.complete && image.naturalWidth) c.drawImage(image, left + 1, 11, 42, 42);
      c.restore();
      // The rim of the signs (interact.css).
      c.lineWidth = 3;
      c.strokeStyle = '#a56d3e';
      c.beginPath();
      c.arc(left + 22, 32, 20.5, 0, 7);
      c.stroke();
      map.needsUpdate = true;
    };
    if (image.complete && image.naturalWidth) draw();
    else image.addEventListener('load', draw, { once: true });
    shows = (is) => { if (is !== bot) { bot = is; draw(); } };
  }
  // Dimmer than white, so names do not shine like lamps.
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, color: '#d8d8d8', depthWrite: false, transparent: true, fog: false }));
  sprite.userData.bot = shows;
  sprite.userData.wide = part;
  sprite.scale.set(1.75, 0.35, 1);
  return sprite;
}
