/** Draws the island and everyone on it. */
import * as THREE from 'three';
import { GONE, IN_BOAT, ON_GROUND, isPart, type World } from '../sim/game';
import { CAMP, LAMPS, LAVA, MAP, SIZE, dist, landHeight, tight, under, walled, type LooseKind } from '../sim/island';
import { MOON_WAY } from './mist';
import { preyLamps } from './hunter';
import { Post, type Glow } from './post';
import { FOLK, folk } from './shade';
import { Effects } from './effects';
import { Clues } from './clues';
import { Land, shapeOf } from './land';
import { makeBoat, makeItem, makeLantern, makeProp, makeTotem, showStuck, stuff, thingsReady, type Totem } from './models';
import { GLOW_MAP, makeSky } from './sky';
import { Sea, swell } from './sea';
import { Creatures } from './creatures';
import { Person, inFront, lookKey, makeBody, moodOf, sculptAhead } from './person';
import { Emote } from '../sim/emotes';
import { Pose } from '../sim/move';
import { Finale } from './finale';
import { Fit } from './fit';
import { quality } from './quality';
import { PLAIN } from './surface';
import { mistHides, thrifty } from './thrift';
import { tread } from './tread';
import { breathe, warm } from './warm';
import { face, picture } from '../hud-icons';
import { leaving } from './firstperson';

/** Everything is lit for this. Colours of light below are as they look at exposure 1. */
const EXPOSURE = 1.6;
const NIGHT = new THREE.Color('#324660').multiplyScalar(0.68 / EXPOSURE);
const BLOOD = new THREE.Color('#33212f').multiplyScalar(0.6 / EXPOSURE);
const MOONLIT = new THREE.Color('#3d6690');
const MOON = new THREE.Color('#a4bbea');
const MOON_RED = new THREE.Color('#ea3420');
const FILL = new THREE.Color('#566fa0');
const FILL_RED = new THREE.Color('#645a80');
const WARM = new THREE.Color('#ffb670');
const FIRE = new THREE.Color('#ff8a2c');
const SPIRIT = new THREE.Color('#9fb2d0');
const MAD = new THREE.Color('#ff2f14');
const EMBER = new THREE.Color('#ff4218');
const CALM = matchMedia('(prefers-reduced-motion: reduce)').matches;

export interface CameraPose {
  yaw: number;
  pitch: number;
  first: boolean;
}
interface Spark {
  x: number;
  y: number;
  z: number;
  power: number;
  color?: THREE.Color;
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

export class View {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(60, 1, 0.06, 150);
  private moon = new THREE.DirectionalLight(MOON, 0.55);
  private ambient = new THREE.HemisphereLight(FILL, '#262430', 0.55);
  private fog = new THREE.FogExp2(NIGHT, 0.02);
  private lights: THREE.PointLight[] = [];
  private land = new Land();
  private sea = new Sea();
  readonly creatures = new Creatures();
  private sky = makeSky();
  private boat = makeBoat();
  private people: Person[] = [];
  private lanterns: THREE.Object3D[] = [];
  private items: THREE.Object3D[] = [];
  private props: THREE.Mesh[] = [];
  private glows: THREE.Sprite[] = [];
  private totem: Totem = makeTotem();
  private match = new THREE.Group();
  private names: THREE.Sprite[] = [];
  private built = '';
  private red = 0;
  /** How far a win has lit up the night, and a loss taken its colours. */
  private relief = 0;
  private loss = 0;
  private shake = 0;
  private talk = 0;
  /** Seats of the people speaking right now. Voice chat fills it. */
  readonly talkers = new Set<number>();
  /** For the first night: a lantern nobody holds yet, and its light. */
  lent?: Spark;
  lend(thing: THREE.Object3D): void {
    this.match.add(thing);
  }
  private eye = new THREE.Vector3();
  private zoom = 5;
  private post?: Post;
  /** Slow computers get less to draw instead of fewer frames. */
  private fit: Fit;
  private busy = 0;
  private glare: Glow[] = [];
  private dread = 0;
  private strain = 1;
  /** How far your own flame shrinks from the killer. */
  private cower = 0;
  private hunter = new THREE.Vector4();
  /** Which way the totem looks. */
  private gaze = new THREE.Vector3();
  /** The light in the killer's eyes, which reaches you before the rest does. */
  private stare = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW_MAP, color: '#fff0cf', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  readonly effects = new Effects();
  private clues = new Clues();
  /** For stage.ts, which draws the sets behind the menus on the same canvas. */
  get tools() {
    const { renderer, post, moon, ambient, fog } = this;
    return { renderer, post, moon, ambient, fog };
  }

  /** For interact.ts, which lights what can be used. */
  get touchables() {
    const { scene, items, props, people } = this;
    return { scene, items, props, people };
  }

  /** For pictures: look from one place at another instead of following the player. */
  still?: { from: [number, number, number]; to: [number, number, number]; fov?: number };

  constructor(private canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: PLAIN, powerPreference: 'high-performance' });
    // Asked now, while the card has nothing to do. three.js asks at the first picture, and then waits for every shader before it.
    this.renderer.capabilities.getMaxAnisotropy();
    this.renderer.shadowMap.enabled = true;
    this.renderer.toneMapping = THREE.CustomToneMapping;
    this.renderer.toneMappingExposure = EXPOSURE;
    this.renderer.info.autoReset = false;
    if (!PLAIN) this.post = new Post(this.renderer);
    this.scene.fog = this.fog;
    this.moon.castShadow = true;
    this.moon.shadow.mapSize.setScalar(PLAIN ? 1024 : 2048);
    this.moon.shadow.bias = -0.0005;
    this.moon.shadow.normalBias = 0.05;
    Object.assign(this.moon.shadow.camera, { left: -26, right: 26, top: 26, bottom: -26, near: 1, far: 120 });
    this.boat.rotation.order = 'YXZ';
    this.stare.renderOrder = 4;
    this.scene.add(this.stare, this.sky, this.ambient, this.moon, this.moon.target, this.land.root, this.sea.mesh, this.match, this.boat, this.effects.mesh, this.creatures.root, this.clues.root);
    // The number of lights never changes, because that would rebuild every shader.
    for (let i = 0; i < (PLAIN ? 3 : 6); i++) {
      const light = new THREE.PointLight(WARM, 0, 7.5, 1.7);
      this.lights.push(light);
      this.scene.add(light);
    }
    sculptAhead(FINE);
    this.fit = new Fit(this.renderer, this.moon, this.post, canvas);
    this.resize();
    addEventListener('resize', () => this.resize());
  }

  private resize(): void {
    this.fit.resize();
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
  }

  private raising?: Promise<boolean>;

  private buildLand(): Promise<boolean> {
    const key = `${MAP}/${SIZE}`;
    if (this.built !== key || !this.raising) {
      this.built = key;
      this.raising = this.raise(key);
    }
    return this.raising;
  }

  private *pieces(): Generator<void, void> {
    yield* this.land.raise();
    yield;
    this.sea.build();
    yield;
    yield* this.creatures.raise(this.land.root, shapeOf);
    yield;
    this.post?.build();
  }

  /** Builds the island a few milliseconds at a time, so the page never freezes. False when another island took its place meanwhile. */
  private async raise(key: string): Promise<boolean> {
    let from = performance.now();
    for (const _ of this.pieces()) {
      if (performance.now() - from < 8) continue;
      await breathe();
      if (this.built !== key) return false;
      if (`${MAP}/${SIZE}` !== key) {
        this.built = '';
        return false;
      }
      from = performance.now();
    }
    return true;
  }

  /** Everyone in this match has a body to show. */
  get ready(): boolean {
    return this.people.every((p) => p.ready);
  }

  /** Build the people and things for a new match. */
  async begin(world: World, me: number): Promise<void> {
    await thingsReady;
    quality.between();
    if (!(await this.buildLand())) return;
    for (const p of this.people) p.dispose();
    empty(this.match);
    this.people = world.players.map((p) => new Person(makeBody(lookKey(p, world.killerLook), FINE), p.role === 'killer'));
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
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW_MAP, color: i.kind === 'totem' ? '#8fb088' : '#ffc466', transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
      halo.scale.setScalar(1.9);
      // After the sea, which would paint over it.
      halo.renderOrder = 4;
      halo.visible = false;
      return halo;
    });
    this.names = world.players.map((p) => nameTag(p.id === me ? '' : p.name, p.look));
    this.match.add(...this.people.map((p) => p.root), ...this.lanterns, ...this.items, ...this.props, ...this.glows, ...this.names);
    this.red = 0;
    this.eye.set(1e6, 0, 0);
    const { people: bodies, items, props, boat, camera, lights } = this;
    this.effects.begin(world, { people: bodies, items, props, boat, camera, lights });
    // Shaders depend on the finished bodies, and compile off to the side so the page never freezes.
    const { people } = this;
    while (people === this.people && !this.ready) await new Promise((done) => setTimeout(done, 30));
    if (people !== this.people) return;
    this.land.paint(this.renderer);
    // The same target as when playing, or every shader would be built twice.
    // Also what is drawn only when somebody dies, or the first death would stop the page.
    const spirit = this.people[0].spirit();
    this.match.add(spirit);
    await Promise.all([warm(this.renderer, this.scene, this.camera, this.post?.scene, () => people === this.people), this.post?.compile()]);
    spirit.removeFromParent();
  }

  /** Where a point in the world is on screen, in CSS pixels. */
  spot(x: number, y: number, z: number): { x: number; y: number; behind: boolean } {
    const v = new THREE.Vector3(x, y, z).applyMatrix4(this.camera.matrixWorldInverse);
    const behind = v.z > -0.1;
    v.applyMatrix4(this.camera.projectionMatrix);
    return { x: ((v.x + 1) / 2) * innerWidth, y: ((1 - v.y) / 2) * innerHeight, behind };
  }

  speak(): void {
    this.talk = 2.4;
  }

  bump(amount: number): void {
    this.shake = Math.max(this.shake, amount);
    for (const person of this.people) if (person?.first) person.jar();
  }

  /** Once it is over, people act out how it ended. */
  readonly finale = new Finale();

  /** For stage.ts: the match is over, and what comes now plays right here. False when this match was never drawn. */
  ending(world: World, me: number): boolean {
    if (!this.people.length || this.people.length !== world.players.length || !this.ready) return false;
    this.finale.step(world, me, this.camera, this.people, this.match, 0);
    return this.finale.on;
  }

  render(real: World, me: number, pose: CameraPose, dt: number, time: number): void {
    const { finale } = this;
    const world = finale.step(real, me, this.camera, this.people, this.match, dt);
    const mine = world.players[me];
    const began = performance.now();
    this.fit.update(dt, this.busy);
    // The red night lets go when it is over.
    this.red += ((world.bloodMoon && !finale.on ? 1 : 0) - this.red) * Math.min(1, dt * (finale.on ? 1.3 : 0.7));
    this.relief += ((finale.on && finale.won ? 1 : 0) - this.relief) * (finale.on ? Math.min(1, dt * 1.1) : 1);
    this.loss += ((finale.on && !finale.won ? 0.85 : 0) - this.loss) * (finale.on ? Math.min(1, dt * 1.1) : 1);
    this.moon.intensity = 0.55 * (1 + 0.8 * this.relief);
    this.ambient.intensity = 0.55 * (1 + 0.7 * this.relief);
    // Out at sea with everybody aboard the sky opens.
    const open = finale.boats ? this.relief : 0;
    this.fog.color.copy(NIGHT).lerp(BLOOD, this.red).lerp(MOONLIT, open * 0.62);
    this.fog.density = 0.016 + this.red * 0.004 - open * 0.004;
    this.moon.color.copy(MOON).lerp(MOON_RED, this.red);
    this.ambient.color.copy(FILL).lerp(FILL_RED, this.red);

    // Tumbling and hiding are easier to follow from outside.
    const outside = !!this.still || finale.on || !pose.first || !mine || mine.hiding >= 0 || mine.limp > 0 || mine.status === 'escaped' || mine.status === 'down' || mine.emote >= Emote.shiver;
    this.back += ((outside ? 1 : 0) - this.back) * (1 - Math.exp(-11 * dt));
    if (Math.abs((outside ? 1 : 0) - this.back) < 0.02) this.back = outside ? 1 : 0;
    // The camera first: what you hold hangs from it.
    this.placeCamera(world, me, pose, dt, time);
    if (!this.still) finale.shoot(this.camera, time);
    // The boat before the people, who may sit in it.
    finale.float(this.boat, real, dt, time);
    this.sea.sail(this.boat.position.x, this.boat.position.z, finale.out, finale.rush);
    // One name at a time: of the friend you look at.
    const off = (p: World['players'][number]) => Math.abs(Math.atan2(Math.sin(Math.atan2(p.x - mine.x, p.z - mine.z) - pose.yaw), Math.cos(Math.atan2(p.x - mine.x, p.z - mine.z) - pose.yaw)));
    const named = mine ? world.players.filter((p) => p !== mine && p.role !== 'killer' && p.status === 'up' && p.hiding < 0 && dist(p, mine) < 12 && off(p) < 0.3).sort((a, b) => off(a) - off(b))[0]?.id : undefined;
    world.players.forEach((p, i) => {
      const person = this.people[i];
      if (!person) return;
      person.view = this.camera;
      person.first = i === me && this.back < 0.25;
      if (i === me) person.snack = world.items.find((o) => o.holder === GONE && !o.fake && (o.kind === 'fish' || o.kind === 'coconut'))?.kind === 'fish' ? 'fish' : 'coconut';
      if (!finale.play(i, person, dt, time)) {
        const mood = moodOf(world, p, this.talk > 0);
        if (this.talkers.has(i) && p.role !== 'killer' && mood.scared < 0.5) mood.act ??= 'talk';
        person.update(p, dt, time, mood);
      }
      if (p.pose === Pose.swim && !person.first) person.root.position.y += swell(p.x, p.z, time) - this.effects.water.sunk(i);
      if (p.status === 'ghost' && mine?.status !== 'ghost' && world.phase !== 'over') person.root.visible = false;
      const tag = this.names[i];
      tag.visible = person.root.visible && !finale.on && i !== me && p.role !== 'killer' && !!mine && p.hiding < 0 && p.status === 'up' && dist(p, mine) < 12 && (i === named || this.talkers.has(i));
      if (tag.visible) {
        const d = Math.hypot(p.x - this.camera.position.x, p.z - this.camera.position.z);
        tag.material.opacity = Math.min(1, (12 - dist(p, mine!)) / 3, Math.max(0, d - 2.8) * 2);
        // Whoever stands right in front of you needs no name across your aim. The same size on the screen however far or near, and on small windows as well.
        tag.scale.set(1.75, 0.35, 1).multiplyScalar((d / 4.5) * Math.min(1.7, Math.max(1, 860 / innerHeight)));
        // A name is whole or not there: never cut by the edge of the window.
        const at = this.spot(p.x, p.y + 2.05, p.z);
        const half = Math.abs(this.spot(p.x + Math.cos(pose.yaw) * tag.scale.x * 0.5, p.y + 2.05, p.z - Math.sin(pose.yaw) * tag.scale.x * 0.5).x - at.x);
        if (at.behind || at.x - half < 4 || at.x + half > innerWidth - 4) tag.visible = false;
      }
      tag.position.set(p.x, p.y + (p.limp > 0 || p.status === 'down' ? 1.2 : 2.05), p.z);
      const lamp = this.lanterns[i];
      lamp.visible = person.root.visible && person.lampOut;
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
    this.placeItems(world, dt, time, mine?.role === 'killer');
    // Backed against a wall, the camera ends up in your own head. On its way between your eyes and behind you it passes your limbs.
    const moving = this.back < 1 ? 1.5 : 1;
    if (mine && !finale.on && this.back >= 0.25 && Math.hypot(this.eye.x - mine.x, this.eye.y - mine.y - 1.2, this.eye.z - mine.z) < (mine.role === 'killer' ? 2 : 1.25) * moving) {
      this.people[me].root.visible = this.lanterns[me].visible = false;
    }
    this.placeLights(world, me, time);

    if (this.still) {
      const { from, to, fov = 50 } = this.still;
      this.camera.position.set(...from);
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
      this.camera.lookAt(...to);
    }
    const cam = this.camera.position;
    tread(world.players, cam, dt);
    this.land.update(this.camera, mine ?? cam, time);
    this.sea.update(time, cam.x, cam.z, this.fog.color, this.moon.color, this.lights, world);
    const { haze, red, time: clock } = this.sky.material.uniforms;
    haze.value.copy(this.fog.color);
    red.value = this.red;
    clock.value = time;

    this.effects.update(finale.on && real.bloodMoon ? { ...real, bloodMoon: false } : real, me, dt, time, this.talk);
    this.clues.update(world, time);
    // The killer finds people, not parts.
    this.clues.root.visible = mine?.role !== 'killer';
    // No gull in front of the last picture, and no moths round the faces.
    this.creatures.root.visible = !finale.on || finale.t < 0.6;
    if (this.creatures.root.visible) this.creatures.update(world, me, this.camera, this.lanterns, dt, time);
    mistHides(this.match.children, this.camera, 78);
    this.finish(world, me, dt, time);
    this.busy = (performance.now() - began) / 1000;
  }

  /** Draws the picture, and what light does to the air in it. */
  private finish(world: World, me: number, dt: number, time: number): void {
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
    renderer.toneMappingExposure = EXPOSURE * this.strain * this.finale.bright;
    this.stare.visible = false;
    const eyes = seen && hunter !== mine && hunter!.status === 'up' ? this.people[hunter!.id].root.getObjectByName('eyes') : undefined;
    if (eyes) {
      eyes.getWorldPosition(this.stare.position);
      const to = camera.position.clone().sub(this.stare.position);
      const d = to.length();
      const facing = eyes.getWorldDirection(new THREE.Vector3()).dot(to.divideScalar(d));
      const glow = Math.min(1, Math.max(0, (facing - 0.3) * 2));
      this.stare.visible = glow > 0;
      this.stare.position.addScaledVector(to, 0.18);
      // Further off it spreads in the mist instead of shrinking to nothing.
      this.stare.scale.set(1, 0.7, 1).multiplyScalar(0.55 + d * 0.035);
      this.stare.material.opacity = glow * Math.min(0.75, Math.max(PLAIN ? 0.3 : 0, (d - 4) * 0.036)) * (1 + this.red * 0.8);
      this.stare.material.color.set('#fff0cf').lerp(MOON_RED, this.red * 0.2);
    }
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
    if (!post) return renderer.render(scene, camera);
    renderer.setRenderTarget(post.scene);
    renderer.render(scene, camera);
    post.draw(camera, this.moon, this.glare, { mist: this.fog.color, time, red: this.red, dread: this.dread, ghost: this.finale.on ? this.loss : mine?.status === 'ghost' ? 1 : 0, hunter: this.hunter, fine: quality.now.fine });
  }

  private placeItems(world: World, dt: number, time: number, hunting: boolean): void {
    this.talk = Math.max(0, this.talk - dt);
    const ease = 1 - Math.exp(-26 * dt);
    const turn = new THREE.Quaternion();
    // Physics and the network both move in steps, so things glide to where they should be.
    const glide = (obj: THREE.Object3D, o: { x: number; y: number; z: number; q: readonly number[] }) => {
      const far = Math.hypot(obj.position.x - o.x, obj.position.y - o.y, obj.position.z - o.z);
      const k = far > 3 ? 1 : ease;
      obj.position.x += (o.x - obj.position.x) * k;
      obj.position.y += (o.y - obj.position.y) * k;
      obj.position.z += (o.z - obj.position.z) * k;
      obj.quaternion.slerp(turn.set(o.q[0], o.q[1], o.q[2], o.q[3]), k);
    };
    world.props.forEach((o, i) => this.props[i] && glide(this.props[i], o.y < 0.4 && landHeight(o.x, o.z) < -0.3 ? { ...o, y: o.y + swell(o.x, o.z, time) } : o));
    let slot = 0;
    world.items.forEach((item, i) => {
      const obj = this.items[i];
      const glow = this.glows[i];
      const there = item.holder !== GONE && item.lost <= 0;
      // Food you throw leaves from where you held it.
      const thrower = there && !obj.visible && item.hot > 0.5 ? this.people[item.thrower] : undefined;
      if (thrower?.first) {
        obj.position.copy(thrower.snackAt);
        obj.scale.setScalar(0.5);
        inFront(obj, true);
      }
      obj.visible = there;
      // Out of your hands it grows back to its own size as it flies.
      obj.scale.setScalar(obj.scale.x + (1 - obj.scale.x) * (1 - Math.exp(-5 * dt)));
      const goes = item.holder === ON_GROUND && leaving(obj, item, !!this.people[item.thrower]?.first, dt);
      if (item.holder < 0) inFront(obj, false);
      if (isPart(item)) showStuck(obj, item.stuck, time);
      glow.visible = false;
      const holder = world.players[item.holder];
      if (holder) {
        // Hugged to the chest, where everyone can see who has what.
        this.people[item.holder].hold(obj, holder.yaw, item.kind);
        obj.visible = holder.hiding < 0;
      } else if (item.holder === IN_BOAT) {
        this.finale.stow(slot++, obj);
      } else {
        if (!goes) glide(obj, item);
        const special = item.kind === 'totem' || (isPart(item) && (!hunting || world.bloodMoon));
        glow.visible = special && obj.visible && !goes;
        (glow.material as THREE.SpriteMaterial).opacity = (0.3 + Math.sin(time * 2.4) * 0.1) * (item.kind === 'totem' ? Math.min(1, Math.max(0, glow.position.distanceTo(this.camera.position) / 8 - 0.6)) : 1);
        glow.position.copy(obj.position);
        glow.position.y += 0.55;
      }
    });
    this.totem.update({ belly: world.belly, talk: this.talk, bloodMoon: world.bloodMoon }, dt, time);
  }

  /** Which way your head leans, and how far it has sunk after a landing. */
  private sway = { lean: 0, dip: 0, sink: 0, fell: 0, yaw: 0 };

  private placeCamera(world: World, me: number, pose: CameraPose, dt: number, time: number): void {
    const cam = this.camera;
    const p = world.players[me];
    if (!p) return;
    const big = p.role === 'killer';
    const far = big ? 6.4 : 4.7;
    const low = p.limp > 0 || p.status === 'down' ? 0.8 : 0;
    // The camera circles a point just over your head, so you stand in the middle, a little below the dot.
    const want = new THREE.Vector3(p.x, p.y + (big ? 2.9 : 1.85) - low, p.z);
    const { pivot } = this;
    if (pivot.distanceTo(want) > 5) {
      pivot.copy(want);
      this.zoom = far;
    }
    // Side to side it stays right on you. Up and down it follows softly, so steps and hops do not shake it.
    pivot.x = want.x;
    pivot.z = want.z;
    pivot.y += (want.y - pivot.y) * (1 - Math.exp(-9 * dt));
    // Lying down, you see yourself from above instead of the floor.
    const tilt = p.status === 'down' ? Math.max(pose.pitch, 0.42) : pose.pitch;
    const flat = Math.cos(tilt);
    const fx = Math.sin(pose.yaw) * flat;
    const fz = Math.cos(pose.yaw) * flat;
    const fy = Math.sin(tilt);
    let reach = far;
    for (let d = 0.4; d < far; d += 0.15) {
      if (walled(pivot.x - fx * d, pivot.y + fy * d, pivot.z - fz * d, 0.22)) {
        reach = Math.max(0.5, d - 0.2);
        break;
      }
    }
    // In quickly, so walls never cut into view, and out slowly.
    this.zoom += (reach - this.zoom) * (1 - Math.exp((reach < this.zoom ? -20 : -2.5) * dt));
    this.eye.set(pivot.x - fx * this.zoom, pivot.y + fy * this.zoom, pivot.z - fz * this.zoom);
    // Through your own eyes: at eye height, a little in front of the neck.
    const flatOut = p.pose === Pose.dive || p.pose === Pose.slide || p.status === 'down';
    const high = flatOut ? 0.5 : p.pose === Pose.low ? 0.72 : p.pose === Pose.swim ? 1.36 + swell(p.x, p.z, time) : big ? 2.3 : 1.5;
    this.eyes += (high - this.eyes) * (1 - Math.exp(-12 * dt));
    this.stepped += (p.y - this.stepped) * (Math.abs(p.y - this.stepped) > 1 || !p.grounded ? 1 : 1 - Math.exp(-16 * dt));
    const walking = p.grounded && p.status === 'up' && !flatOut && !CALM ? Math.min(1, p.speed / 5) : 0;
    this.gait += (walking - this.gait) * (1 - Math.exp(-9 * dt));
    const { sway } = this;
    // A landing pushes you down and your knees bring you back.
    if (p.grounded && sway.fell < -2 && !CALM) sway.sink = Math.max(sway.sink, 0) + Math.min(1.7, -sway.fell * 0.16);
    sway.fell = p.grounded ? 0 : Math.min(sway.fell, p.vy);
    // In small steps: with a long frame a spring this stiff would swing further each time, without end.
    for (let left = dt; left > 1e-5; left -= 1 / 90) {
      const s = Math.min(left, 1 / 90);
      sway.sink += (-sway.dip * 150 - sway.sink * 19) * s;
      sway.dip += sway.sink * s;
    }
    const turned = Math.atan2(Math.sin(pose.yaw - sway.yaw), Math.cos(pose.yaw - sway.yaw)) / Math.max(dt, 0.004);
    sway.yaw = pose.yaw;
    const strafe = p.vx * Math.cos(pose.yaw) - p.vz * Math.sin(pose.yaw);
    const lean = CALM ? 0 : Math.max(-0.022, Math.min(0.022, strafe * 0.0022 + turned * 0.0016));
    sway.lean += (lean - sway.lean) * (1 - Math.exp(-7 * dt));
    // Two steps up and down for each sway from side to side, and slow breath when you stand.
    // Your own feet count them, so the sound, your view and what you hold agree. The weight sinks just after a foot lands.
    const step = (this.people[me]?.cycle ?? 0) * Math.PI * 2 - 0.35;
    const bounce = (Math.abs(Math.sin(step)) - 0.6) * (big ? 0.06 : 0.036) * this.gait + (CALM ? 0 : Math.sin(time * 1.5) * 0.006 * (1 - this.gait)) - sway.dip;
    const aside = Math.sin(step) * (big ? 0.035 : 0.018) * this.gait;
    // Swings, punches and throws move your view a little.
    const kick = CALM ? undefined : this.people[me]?.kick;
    let ahead = (big ? 0.42 : 0.27) + (kick?.ahead ?? 0);
    const own = new THREE.Vector3();
    // Leaning into a wall must not put your eyes through it.
    for (; ; ahead -= 0.07) {
      own.set(p.x + Math.sin(pose.yaw) * ahead + Math.cos(pose.yaw) * aside, this.stepped + this.eyes + bounce, p.z + Math.cos(pose.yaw) * ahead - Math.sin(pose.yaw) * aside);
      if (ahead <= 0 || !tight(own.x, own.y, own.z, 0.13)) break;
    }
    // Whoever stands nose to nose with you must not end up inside your head.
    const room = new THREE.Vector3();
    for (const o of world.players) {
      if (o === p || o.status !== 'up') continue;
      // Nearer than this only cloth, or a hat, would fill the picture.
      const need = o.role === 'killer' ? 1.55 : big ? 1.75 : 1.15;
      const [ox, oz] = [own.x - o.x, own.z - o.z];
      const d = Math.hypot(ox, oz);
      if (d >= need || d < 0.01 || Math.abs(own.y - o.y - 1.4) > 1.6) continue;
      // Friends at your side or back do not move your view, only one before your eyes.
      const before = -(ox * Math.sin(pose.yaw) + oz * Math.cos(pose.yaw)) / d;
      const push = (Math.min(need - d, 0.65) / d) * (o.role === 'killer' ? 1 : Math.max(0, Math.min(1, before * 2)));
      // The killer bends down to whoever is within his reach. Otherwise only a hat shows under the edge.
      if (big) room.y = Math.min(room.y, -0.45 * Math.max(0, Math.min(1, before * 2)) * Math.min(1, (need - d) / 0.6));
      room.x += ox * push;
      room.z += oz * push;
    }
    this.shy.lerp(room.clampLength(0, 0.65), 1 - Math.exp(-14 * dt));
    if (this.shy.lengthSq() > 1e-4 && !walled(own.x + this.shy.x, own.y, own.z + this.shy.z, 0.1)) own.add(this.shy);
    // Over hills it rises instead of coming closer, and over the heads of friends who walk behind you.
    const ground = Math.max(landHeight(this.eye.x, this.eye.z), landHeight(this.eye.x + fx, this.eye.z + fz)) + 0.95;
    // Guests on benches have hats and arms above what one bumps into.
    const hill = Math.max(0, ground - this.eye.y);
    // Guests on benches have hats and arms above what one bumps into.
    let rise = Math.max(0, under(this.eye.x, this.eye.y, this.eye.z, 1.2) + 1.1 - this.eye.y);
    for (const o of world.players) {
      if (o === p || (o.status !== 'up' && o.status !== 'down')) continue;
      const over = o.y + (o.status === 'down' ? 0.6 : o.role === 'killer' ? 2.7 : 1.75) + 0.4 - this.eye.y;
      const close = Math.max(0, Math.min(1, (2.2 - Math.hypot(this.eye.x - o.x, this.eye.z - o.z)) / 1.1));
      if (close > 0 && this.eye.y > o.y) rise = Math.max(rise, over * close * close * (3 - 2 * close));
    }
    // Not so high that you leave the picture yourself, and gently.
    rise = Math.min(rise, 1);
    if (rise > hill && walled(this.eye.x, this.eye.y + rise, this.eye.z, 0.15)) rise = 0;
    const goal = Math.max(hill, rise);
    this.lift += (goal - this.lift) * (1 - Math.exp((goal > hill ? -5 : -14) * dt));
    this.eye.y = Math.max(this.eye.y + this.lift, landHeight(this.eye.x, this.eye.z) + 0.7);
    this.eye.lerp(own, 1 - this.back);
    // Never under the ground or the sea, however you are thrown.
    const bed = landHeight(this.eye.x, this.eye.z);
    this.eye.y = Math.max(this.eye.y, bed < 0 ? 0.4 : bed + 0.2);
    // Running widens the view a touch.
    this.rush += ((p.speed > 5.6 && p.status === 'up' && !CALM ? 1 : 0) - this.rush) * (1 - Math.exp(-4 * dt));
    const fov = (cam.aspect < 1 ? 78 : 60 + 12 * (1 - this.back)) + this.rush * 4;
    if (Math.abs(cam.fov - fov) > 0.05) {
      cam.fov = fov;
      cam.updateProjectionMatrix();
    }
    this.shake = Math.max(0, this.shake - dt * 1.6);
    cam.position.copy(this.eye);
    const jolt = this.shake * this.shake * (CALM ? 0.03 : 0.1);
    cam.position.x += Math.sin(time * 41) * jolt;
    cam.position.y += Math.sin(time * 53 + 1) * jolt;
    cam.lookAt(this.eye.x + fx * 10, this.eye.y - fy * 10, this.eye.z + fz * 10);
    // Jumping into water takes your eyes under for a moment.
    cam.position.y -= this.effects.water.dip * (1 - this.back);
    if (kick) cam.rotateX(-kick.pitch);
    cam.rotateZ((sway.lean + (kick?.roll ?? 0) + Math.sin(step) * 0.0035 * this.gait) * (1 - this.back) + Math.sin(time * 37) * jolt * 0.25);
  }
  /** 0 through your own eyes, 1 from behind. */
  private back = 0;
  private eyes = 1.4;
  /** How far you lean back from whoever stands before you. */
  private shy = new THREE.Vector3();
  private pivot = new THREE.Vector3(1e6, 0, 0);
  private lift = 0;
  private stepped = 0;
  private gait = 0;
  private rush = 0;

  private placeLights(world: World, me: number, time: number): void {
    const { finale } = this;
    const centre = finale.on ? finale.focus : world.players[me] ?? CAMP;
    const y = Math.max(finale.on ? 0 : -99, landHeight(centre.x, centre.z));
    // Move in whole steps so shadow edges do not crawl.
    const x = Math.round(centre.x * 2) / 2;
    const z = Math.round(centre.z * 2) / 2;
    this.moon.position.set(x + MOON_WAY.x * 60, y + MOON_WAY.y * 60, z + MOON_WAY.z * 60);
    this.moon.target.position.set(x, y, z);

    this.totem.root.getWorldDirection(this.gaze).multiplyScalar(0.6);
    const sparks: Spark[] = [];
    for (const l of LAMPS) if (Math.abs(l.x - centre.x) < 34 && Math.abs(l.z - centre.z) < 34) sparks.push(l.x === CAMP.x && l.z === CAMP.z ? { ...l, power: 12.5, color: FIRE } : { ...l, power: 10 });
    world.players.forEach((p, i) => {
      if (!p.lantern || p.status !== 'up' || p.hiding >= 0 || p.role === 'killer') return;
      const h = this.people[i]?.handAt;
      // Your own shines from just above what you hold, on the side you see.
      const near = p.carry >= 0 ? -0.75 : 0.55;
      // It swings wider than the lantern does, so you see the light move on the ground.
      const lean = this.people[i]?.lean ?? { x: 0, z: 0 };
      if (h && i === me && this.back < 0.25) sparks.push(outOfWalls({ x: h.x + Math.sin(p.aim) * near + lean.x * 3, y: h.y + 0.75, z: h.z + Math.cos(p.aim) * near + lean.z * 3, power: (p.carry >= 0 ? 10 : 14.5) * (1 - 0.45 * this.cower) * (1 - 0.25 * this.red) }, p));
      else if (h) sparks.push(outOfWalls({ x: h.x + Math.sin(p.yaw) * 0.45, y: Math.max(h.y, p.y + 0.5) + (i === me ? 0.6 : 0.12), z: h.z + Math.cos(p.yaw) * 0.45, power: i === me ? 12 : 4.6 }, p));
    });
    // A dull light from above and one side, as if it drew the moon: it shows the planes of the stone and a little ground, and leaves the eyes dark.
    const idol = world.items.find((i) => i.kind === 'totem' && i.holder !== GONE && i.lost <= 0);
    const at = idol && this.totem.root.position;
    if (at) sparks.push({ x: at.x + this.gaze.x * 2.6 - this.gaze.z * 2, y: at.y + 1.7, z: at.z + this.gaze.z * 2.6 + this.gaze.x * 2, power: 9, color: world.bloodMoon || world.belly < 18 ? MAD : SPIRIT });
    if (this.lent) sparks.push(this.lent);
    sparks.push(...finale.lamps(world, time));
    const far = (s: Spark) => Math.hypot(s.x - centre.x, s.y - y - 1, s.z - centre.z);
    sparks.sort((a, b) => far(a) - far(b));
    this.lights.forEach((light, i) => {
      const s = sparks[i];
      light.intensity = s ? s.power * Math.min(1, Math.max(0, (32 - far(s)) / 10)) * (1 + Math.sin(time * 11 + i * 2) * 0.05 + Math.sin(time * 23 + i) * 0.03) : 0;
      if (s) {
        light.color.copy(s.color ?? WARM);
        light.position.set(s.x, s.y, s.z);
        // shade.ts knows the campfire by its reach.
        light.distance = s.color === FIRE ? 9 : 7.5;
      }
    });
    if (!this.post) return;
    // Mist glows round lamps much further off than they light the ground.
    const cam = this.camera.position;
    const away = (s: Spark) => Math.hypot(s.x - cam.x, s.y - cam.y, s.z - cam.z);
    // First what shows people the way: the boat, and signs over parts nearby.
    // For the killer: the people.
    const hunts = world.players[me]?.role === 'killer';
    const signs = [...this.clues.glows(cam, time).slice(0, hunts ? 1 : 9), ...preyLamps(world, me, (i) => this.people[i]?.handAt, cam, time)];
    const far2 = [...LAMPS.map((l) => ({ ...l, power: 14 })), ...sparks.filter((s) => s.power < 8 && !s.color && !hunts)].map((s) => ({ ...s, d: away(s) })).filter((s) => s.d < 75).sort((a, b) => a.d - b.d).slice(0, 9 - signs.length);
    this.glare = [...signs, ...far2.map((s) => ({ x: s.x, y: s.y, z: s.z, color: WARM, tight: 0.6, power: s.power * 0.0008 * Math.min(1, (75 - s.d) / 20) * Math.min(1, 0.15 + s.d / 5) }))];
    // The volcano shows red through the mist from anywhere, to find your way by.
    if (LAVA) this.glare.push({ x: LAVA.x, y: LAVA.y + 3, z: LAVA.z, color: EMBER, tight: 0.07, power: 0.05 * Math.min(1, Math.max(0, (Math.hypot(LAVA.x - cam.x, LAVA.z - cam.z) - 22) / 40)) * (1 + this.red * 0.6 + Math.sin(time * 0.7) * 0.12) });
  }

  /** For tests. */
  get stats() {
    return { ...this.renderer.info.render, sharp: this.renderer.getPixelRatio(), quality: quality.about };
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
  if (text) {
    const c = canvas.getContext('2d', { willReadFrequently: true })!;
    c.font = '400 31px Stranded, Cabin';
    const wide = Math.min(230, c.measureText(text).width);
    const left = 160 - (wide + 52) / 2;
    c.lineWidth = 7;
    c.lineJoin = 'round';
    c.strokeStyle = '#24161a';
    c.fillStyle = '#ffe9c4';
    c.strokeText(text, left + 52, 43, 230);
    c.fillText(text, left + 52, 43, 230);
    const image = picture(face(look));
    const draw = () => {
      c.save();
      c.beginPath();
      c.arc(left + 22, 32, 21, 0, 7);
      c.fillStyle = '#26364a';
      c.fill();
      c.clip();
      c.drawImage(image, left + 1, 11, 42, 42);
      c.restore();
      map.needsUpdate = true;
    };
    if (image.complete && image.naturalWidth) draw();
    else image.addEventListener('load', draw, { once: true });
  }
  // Dimmer than white, so names do not shine like lamps.
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, color: '#d8d8d8', depthWrite: false, transparent: true, fog: false }));
  sprite.scale.set(1.75, 0.35, 1);
  return sprite;
}
