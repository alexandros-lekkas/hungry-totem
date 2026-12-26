/** Fire, and what everybody's actions look like: dust, splashes, hits, sparkles, smoke. It only watches the match and never changes it. */
import { swallowing } from '../sim/meal';
import * as THREE from 'three';
import { berthOf } from './berth';
import type { Knock } from './rocking';
import { rowedOff } from '../sim/twists';
import { GONE, IN_BOAT, ON_GROUND, REACH, TRICKS, calledOff, didWin, isPart, type GameEvent, type Player, type World } from '../sim/game';
import { DECOR, FALLS, HIDING_SPOTS, LAVA, dist, floorHeight, landHeight, overhead, pavedAt } from '../sim/island';
import { HIMSELF, masked } from '../sim/gimmick';
import { perchOf, seatOf, trunkOf } from '../sim/trees';
import { Pose } from '../sim/move';
import { Particles, Shape, look, type Lamps, type Look } from './particles';
import { Firm, type Dial } from './dial';
import { Rope } from './rope';
import { swell } from './sea';
import { Splash } from './splash';
import { PLAIN } from './surface';
import { LANDS, LANDS_AT } from './firstperson';
import { CrackerPlay } from './crackers';
import { DrinkPlay } from './drink';
import { CoinPlay } from './coin';
import { HivePlay } from './hive';
import { GunSmoke } from './musket';
import { KegSmoke } from './powder';

// --- Fire -----------------------------------------------------------------------------------------

export interface FireSpot {
  x: number;
  y: number;
  z: number;
  size: number;
}

/** Every torch and campfire on this island. */
export const fireSpots = (): FireSpot[] => DECOR.flatMap((o) => (o.kind === 'torch' ? [{ x: o.x, y: o.y + 1.72 * o.scale, z: o.z, size: 0.55 }] : o.kind === 'bonfire' ? [{ x: o.x, y: o.y + 0.05, z: o.z, size: 1.05 * o.scale }] : []));

/** Fat, round tongues of flame that always face you. One draw for every fire on the island. */
export class Fires {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;

  constructor(spots: FireSpot[]) {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const spot: number[] = [];
    const shape: number[] = [];
    // Small tongues at the back, the big one, then small ones in front.
    const add = (s: FireSpot, x: number, y: number, z: number, wide: number, high: number, seed: number) => {
      spot.push(s.x + x * s.size, s.y + y * s.size, s.z + z * s.size);
      shape.push(wide * s.size, high * s.size, seed);
    };
    for (const s of spots) {
      const seed = Math.abs(s.x * 0.37 + s.z * 0.71) % 20;
      if (s.size > 0.7) {
        for (let i = 0; i < 6; i++) {
          const a = i * 1.047 + 0.5;
          add(s, Math.sin(a) * 0.3, 0.02, Math.cos(a) * 0.3, 0.52 + (i % 2) * 0.14, 0.62 + (i % 3) * 0.2, seed + i * 3.7);
        }
        add(s, 0, 0.12, 0, 0.98, 1.75, seed + 30);
      } else {
        add(s, -0.1, 0.12, 0.04, 0.46, 0.75, seed + 5);
        add(s, 0.1, 0.12, -0.04, 0.42, 0.62, seed + 9);
        add(s, 0, 0.08, 0, 0.7, 1.4, seed);
      }
    }
    g.setAttribute('spot', new THREE.InstancedBufferAttribute(new Float32Array(spot), 3));
    g.setAttribute('shape', new THREE.InstancedBufferAttribute(new Float32Array(shape), 3));
    g.instanceCount = shape.length / 3;
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: true,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), time: { value: 0 } },
      vertexShader: `
        #include <fog_pars_vertex>
        attribute vec3 spot, shape; varying vec2 at; varying float seed, near;
        void main() {
          at = position.xy * vec2(2.0, 1.25); seed = shape.z;
          vec3 side = normalize(vec3(viewMatrix[0][0], 0.0, viewMatrix[2][0]));
          vec3 p = spot + side * position.x * shape.x + vec3(0.0, at.y * shape.y, 0.0);
          vec4 mvPosition = viewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          // A flame at arm's length would stand flat across your whole view. As far as its foot is, so all of it goes together.
          near = smoothstep(0.8, 2.0, distance(cameraPosition.xz, spot.xz));
          #include <fog_vertex>
        }`,
      fragmentShader: `
        #include <common>
        #include <fog_pars_fragment>
        varying vec2 at; varying float seed, near; uniform float time;
        // How far inside a tongue of flame: fat below, one soft tip that whips about.
        float tongue(vec2 p, float wide, float high) {
          float y = p.y / high;
          float w = wide * sqrt(max(0.0, sin(3.1416 * pow(clamp(y, 0.0, 1.0), 0.52)))) * (1.0 - 0.45 * y);
          return y > 0.0 && y < 1.0 ? w - abs(p.x) : -1.0;
        }
        void main() {
          float t = time * 1.15 + seed * 3.1;
          float y = at.y;
          vec2 p = at;
          float loose = y * y;
          p.x += loose * (0.42 * sin(t * 4.3 - y * 4.5) + 0.2 * sin(t * 7.9 - y * 7.0 + seed));
          p.x += 0.07 * y * sin(y * 13.0 - t * 11.0);
          float reach = 0.88 + 0.1 * sin(t * 5.7) + 0.06 * sin(t * 9.1 + 1.0);
          float body = tongue(p, 0.74, reach);
          // A drop of flame lets go of the tip, rises and shrinks.
          float up = fract(t * 0.62);
          vec2 q = p - vec2(0.16 * sin(floor(t * 0.62) * 5.0), 0.74 + up * 0.46);
          float lick = 0.13 * (1.0 - up) * smoothstep(0.0, 0.2, up) - length(q * vec2(1.0, 0.62));
          float edge = max(body, lick * 1.4);
          float a = smoothstep(-0.02, 0.17, edge) * near;
          if (a < 0.01) discard;
          float mid = smoothstep(-0.12, 0.28, max(tongue(p - vec2(0.08 * y, 0.02), 0.55, reach * 0.72), lick - 0.03));
          float core = smoothstep(-0.13, 0.25, tongue(p - vec2(-0.18 * y, 0.03), 0.38, reach * 0.47));
          vec3 c = mix(vec3(0.59, 0.066, 0.003), vec3(1.09, 0.39, 0.012), mid);
          c = mix(c, vec3(1.82, 1.34, 0.48), core);
          vec3 hazed = vec3(0.0);
          #ifdef USE_FOG
          {
            gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
            #include <fog_fragment>
            hazed = gl_FragColor.rgb;
          }
          #endif
          gl_FragColor = vec4(c, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
          a *= mix(0.86, 1.0, mid) * smoothstep(0.0, 0.1, y);
          gl_FragColor = vec4(max(gl_FragColor.rgb - hazed, 0.0) * a, a * 0.8);
        }`,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
  }
}

// --- What each kind of particle looks like -----------------------------------------------------------

const DUST = look(Shape.puff, '#9d8f80', { alpha: 0.46, life: [0.6, 1.15], size: [0.12, 0.21], grow: 3.3, drag: 3.2, gravity: -0.3 });
const SANDY = { ...DUST, color: new THREE.Color('#b3a58b') };
const ASHY = { ...DUST, color: new THREE.Color('#5c5552') };
const GREEN = { ...DUST, color: new THREE.Color('#74796a'), alpha: 0.3 };
const FAINT = { ...DUST, color: new THREE.Color('#a9a297'), alpha: 0.3 };
const GRAINS = look(Shape.drop, '#d2b684', { life: [0.35, 0.6], size: [0.016, 0.034], gravity: 13, drag: 0.6, stretch: 0.12 });
const GRASS = look(Shape.leaf, '#6c8238', { life: [0.6, 1.15], size: [0.05, 0.085], gravity: 7, drag: 2.2, spin: 7 });
const LEAF = look(Shape.leaf, '#4c6829', { life: [0.9, 1.7], size: [0.08, 0.14], gravity: 3.6, drag: 2.4, spin: 4 });
const CHIP = look(Shape.chip, '#b07b48', { life: [0.6, 1.1], size: [0.04, 0.085], gravity: 14, drag: 0.8, spin: 11 });
const SHELL = { ...CHIP, color: new THREE.Color('#7a5236') };
/** Dust that comes down between the boards when somebody walks upstairs. */
const SIFT = look(Shape.puff, '#b3a48c', { alpha: 0.42, life: [0.9, 1.5], size: [0.03, 0.06], grow: 3, drag: 2.2, gravity: 5 });
/** Cloth of a broken umbrella, and what held it. */
const TORN = ['#c8432f', '#efe2c4'].map((c) => look(Shape.chip, c, { life: [1.1, 2], size: [0.09, 0.2], gravity: 4.5, drag: 2.4, spin: 9 }));
const CRUMB = look(Shape.chip, '#f0dfb8', { life: [0.5, 0.9], size: [0.02, 0.042], gravity: 9, drag: 1, spin: 9 });
const DROP = look(Shape.drop, '#a9d4e6', { alpha: 0.9, life: [0.45, 0.8], size: [0.01, 0.026], gravity: 14, drag: 0.35, stretch: 0.5, lit: 0.75 });
const FOAM = look(Shape.puff, '#d3e6ee', { alpha: 0.55, life: [0.35, 0.62], size: [0.09, 0.17], grow: 2, drag: 1.2, gravity: 9, lit: 0.85 });
const THUMP = look(Shape.ring, '#d8cdb8', { alpha: 0.13, life: [0.32, 0.38], size: [0.45, 0.5], grow: 3.4, lit: 0.8 });
const POW = look(Shape.burst, '#ffa63c', { bright: 1.05, life: [0.17, 0.2], size: [0.42, 0.46], grow: 1.35, glow: 0.6, lit: 0 });
const SMACK = { ...POW, life: [0.2, 0.23], size: [0.52, 0.58] } as Look;
const SPARK = look(Shape.line, '#ffc65c', { bright: 1.3, life: [0.2, 0.36], size: [0.016, 0.028], drag: 4.5, gravity: 4, stretch: 0.75, glow: 1, lit: 0 });
const AIR = look(Shape.slash, '#cfe2f4', { alpha: 0.4, life: [0.2, 0.2], size: [0.85, 0.85], grow: 1.12, lit: 0.55, glow: 0.3 });
/** Over the killer (dial.ts): how long he is still out, and how long nothing puts him down. */
const OUT = look(Shape.dial, '#ffd25e', { bright: 1.5, size: [0.36, 0.36], lit: 0, haze: 0.3 });
const FIRM = { ...OUT, color: new THREE.Color('#a9d2f2').multiplyScalar(1.3), spin: 1 };
const DAZE = look(Shape.glow, '#c9d3e2', { bright: 0.75, alpha: 0.6, size: [0.035, 0.035], lit: 0, glow: 1 });
const DAZED = look(Shape.puff, '#a9adb8', { alpha: 0.42, life: [0.8, 1.3], size: [0.12, 0.2], grow: 2.6, drag: 1.4, gravity: -0.35 });
const MOTE = look(Shape.glow, '#ffc05a', { bright: 1.6, life: [0.5, 0.95], size: [0.045, 0.08], grow: 0.4, lit: 0, glow: 1, drag: 1.4, gravity: -0.8 });
const GLINT = look(Shape.glow, '#ffc05a', { bright: 1.7, life: [1.1, 1.7], size: [0.06, 0.1], grow: 0.4, lit: 0, glow: 1, drag: 0.35, gravity: -0.2 });
/** From how far one sees them, in metres. */
const GLINTS = 26;
const EMBER = look(Shape.glow, '#ff6410', { bright: 1.7, life: [1, 2.4], size: [0.022, 0.045], grow: 0.35, lit: 0, glow: 1, drag: 0.7, gravity: -0.5 });
const SMOKE = look(Shape.puff, '#5b5a63', { alpha: 0.2, life: [2.4, 3.6], size: [0.12, 0.2], grow: 5.5, drag: 0.35, gravity: -0.1, glow: 0.16 });
const SOOT = look(Shape.puff, '#7d7b84', { alpha: 0.5, life: [1, 1.8], size: [0.12, 0.2], grow: 4.2, drag: 1.6, gravity: -0.7 });
const STEAM = look(Shape.puff, '#d9dedb', { alpha: 0.42, life: [0.6, 1.1], size: [0.07, 0.12], grow: 3.6, drag: 2.6, gravity: -1.4 });
const CHATTER = look(Shape.puff, '#a79d92', { alpha: 0.12, life: [0.5, 0.8], size: [0.045, 0.07], grow: 2.8, drag: 2.6, gravity: -0.5, lit: 0.6 });
const DROOL = look(Shape.drop, '#93b878', { life: [0.6, 0.8], size: [0.008, 0.013], gravity: 9, stretch: 0.6, lit: 0.7 });
const RAGE = look(Shape.glow, '#ff2a12', { bright: 1.1, alpha: 0.5, size: [1.15, 1.15], lit: 0, glow: 1 });
const RAGE_RING = look(Shape.ring, '#ff4a2a', { bright: 1.1, alpha: 0.26, life: [0.8, 0.9], size: [0.4, 0.4], grow: 7, lit: 0, glow: 0.7 });
const HEART = look(Shape.heart, '#e8443a', { bright: 1.15, size: [0.2, 0.2], lit: 0.1 });
const LOVE = { ...HEART, life: [0.9, 1.3], size: [0.11, 0.16], grow: 1.3, drag: 0.6, gravity: -0.4 } as Look;
const COLD_RING = look(Shape.ring, '#9cd0ff', { alpha: 0.4, life: [0.7, 0.8], size: [0.5, 0.5], grow: 7, lit: 0, glow: 0.7 });
/** A sound that everybody hears, going out over the ground. */
const OUT_LOUD = look(Shape.ring, '#dfe3e6', { alpha: 0.2, life: [1.7, 1.7], size: [1, 1], grow: 11, lit: 0.45, glow: 0.35, stretch: 2 });
const CALL = look(Shape.ring, '#ff6a4c', { bright: 0.9, alpha: 0.6, size: [0.5, 0.5], lit: 0.1, glow: 0.4 });
const WISP = look(Shape.wisp, '#9cd0ff', { alpha: 0.24, life: [1, 1.7], size: [0.14, 0.24], grow: 1.6, lit: 0, glow: 0.6, drag: 1.2, gravity: -0.5 });
const BREATH = look(Shape.puff, '#8497b4', { alpha: 0.15, life: [1.2, 1.9], size: [0.13, 0.21], grow: 4, drag: 2, gravity: 0.1 });
const CREEP = look(Shape.puff, '#7288a2', { alpha: 0.34, life: [1.8, 2.9], size: [0.34, 0.55], grow: 2.3, drag: 1.3, gravity: -0.02 });
const BLUSH = new THREE.Color('#5a2430');
const RED_MIST = look(Shape.puff, '#7a2430', { alpha: 0.2, life: [2.4, 4], size: [0.8, 1.3], grow: 2.4, drag: 0.8, gravity: -0.06, lit: 0.5 });
const RED_WAVE = look(Shape.ring, '#ff3a22', { bright: 0.9, alpha: 0.34, life: [2.1, 2.1], size: [1.2, 1.2], grow: 24, lit: 0, glow: 0.8, stretch: 1 });
export const ASH_FALL = look(Shape.chip, '#a3a2ad', { alpha: 0.75, life: [4, 7], size: [0.022, 0.04], gravity: 0.5, drag: 1.1, spin: 1.6 });
const RED_EMBER = look(Shape.glow, '#ff3a10', { bright: 1.5, life: [3, 5], size: [0.026, 0.055], grow: 0.4, lit: 0, glow: 1, drag: 0.4, gravity: -0.05 });
export const LANTERN = look(Shape.glow, '#ffbe62', { bright: 1.3, life: [5, 8], size: [0.07, 0.15], grow: 0.7, lit: 0, glow: 1, drag: 0.15, gravity: -0.03 });
const PLUME = look(Shape.puff, '#352b32', { alpha: 0.5, life: [6.5, 9], size: [1, 1.7], grow: 4.6, drag: 0.16, gravity: -0.05, glow: 0.55, lit: 0.5, haze: 0.3 });
const BUBBLE = look(Shape.bubble, '#ff4d00', { bright: 0.75, life: [0.9, 1.2], size: [0.07, 0.13], grow: 4.2, lit: 0 });
const LAVA_DROP = look(Shape.drop, '#ff7a10', { bright: 0.75, life: [0.5, 0.8], size: [0.05, 0.1], gravity: 8, stretch: 0.14, lit: 0 });

const SPRAY = look(Shape.puff, '#a9bccd', { alpha: 0.07, life: [2.6, 4.4], size: [1.3, 2.1], grow: 2.2, drag: 0.5, gravity: -0.03, lit: 0.6 });

const FAR = 42;
const MANY = PLAIN ? 0.5 : 1;
const TAU = Math.PI * 2;
/** Where the hood ends and the cold breath comes out, and where a survivor's head is. */
const MOUTH = 1.6;
const rnd = (from: number, to: number) => from + Math.random() * (to - from);

/** What was true about somebody the last time we looked. */
interface Memory {
  grounded: boolean;
  fell: number;
  steps: number;
  foot: number;
  pose: number;
  hp: number;
  swings: number;
  status: Player['status'];
  limp: number;
  breath: number;
  trail: number;
}

/** What the effects need to see of the 3D scene. */
export interface Stage {
  people: readonly { root: THREE.Object3D; first: boolean; hookOut?: boolean; letGo?: THREE.Vector3; rake?(): void; weapon?: THREE.Mesh; handAt: THREE.Vector3; steps: number; cycle: number }[];
  items: readonly THREE.Object3D[];
  props: readonly THREE.Object3D[];
  boat: THREE.Object3D;
  camera: THREE.Camera;
  lights: Lamps;
  /** Seconds since the boat tore its ropes, below 0 before, and how fast it goes, 0 to 1. */
  leaves?: () => { gone: number; rush: number };
}

/** Bodies that feel a fist, theirs or their own (person.ts). */
type Feels = Stage['people'][number] & { takes?(x: number, z: number): void; lands?(): void };

/** Where something loose was a moment ago, to notice it bumping into something. */
interface Moving {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  quiet: number;
}

export class Effects {
  readonly dots = new Particles();
  private rope = new Rope();
  private firm = new Firm();
  private dial?: Dial;
  private hooked = -1;
  private hookedAt = -9;
  private gun = new GunSmoke(this.dots);
  readonly hives = new HivePlay(this.dots);
  readonly coins = new CoinPlay(this.dots);
  readonly drinks = new DrinkPlay(this.dots);
  readonly crackers = new CrackerPlay(this.dots);
  readonly kegs = new KegSmoke(this.dots);
  /** Everything that happens in water. */
  readonly water = new Splash(this.dots);
  readonly mesh = new THREE.Group().add(this.dots.mesh, this.rope.root, this.water.lens.mesh);
  private stage?: Stage;
  private memories: Memory[] = [];
  private holders: number[] = [];
  private moving: Moving[] = [];
  private looked = 0;
  /** Whose picture it is. */
  private eye = -1;
  /** Where water falls on this island. */
  waters = FALLS;
  private fires: FireSpot[] = [];
  private fireDue: number[] = [];
  private smokeDue: number[] = [];
  private red = false;
  private engine = 0;
  private running = 0;
  private hungry = 0;
  private left = -9;
  private over = false;
  private timers: Record<string, number> = {};
  private at = new THREE.Vector3();
  private time = 0;
  private dt = 0;

  begin(world: World, stage: Stage): void {
    this.stage = stage;
    this.dots.clear();
    this.rope.reset();
    this.dots.lamps = stage.lights;
    this.memories = world.players.map((p) => ({
      grounded: true, fell: 0, steps: 0, foot: 1, pose: p.pose, hp: p.hp, swings: p.swings, status: p.status, limp: 0, breath: Math.random() * 2, trail: 0,
    }));
    this.water.begin(world.players);
    this.gun.begin(world);
    this.kegs.begin();
    this.holders = world.items.map((i) => i.holder);
    this.fallen.clear();
    this.moving = [...world.props, ...world.items].map((o) => ({ x: o.x, y: o.y, z: o.z, vx: 0, vy: 0, vz: 0, quiet: 1 }));
    this.fires = fireSpots();
    this.waters = FALLS;
    this.fireDue = this.fires.map(() => Math.random());
    this.smokeDue = this.fires.map(() => Math.random());
    this.red = world.bloodMoon;
    this.blush(this.red);
    this.engine = world.engine;
    this.running = this.hungry = 0;
    this.left = -9;
    this.over = world.phase === 'over';
    this.timers = {};
  }

  // --- Small helpers -----------------------------------------------------------------------------

  /** True `rate` times a second, on average exactly, whatever the frame rate. */
  private often(name: string, rate: number): boolean {
    const t = (this.timers[name] ?? Math.random()) + this.dt * rate * MANY;
    this.timers[name] = t >= 1 ? Math.min(t - 1, 1) : t;
    return t >= 1;
  }

  /** Out in every direction from a point, like a crown. */
  private crown(l: Look, n: number, x: number, y: number, z: number, out: number, up: number, scale = 1, floor = -1e3, radius = 0.15): void {
    n = Math.ceil(n * MANY);
    const turn = Math.random() * TAU;
    for (let i = 0; i < n; i++) {
      const a = turn + (i / n) * TAU + rnd(-0.25, 0.25);
      const [s, c, k] = [Math.sin(a), Math.cos(a), rnd(0.65, 1.2)];
      this.dots.spawn(l, x + s * radius, y, z + c * radius, s * out * k, up * rnd(0.6, 1.25), c * out * k, scale, floor);
    }
  }

  private away(x: number, z: number): number {
    const c = this.stage!.camera.position;
    return Math.hypot(c.x - x, c.z - z);
  }

  /** What dust comes off the ground here. */
  private soil(x: number, y: number, z: number): { dust: Look; bits?: Look } {
    const h = landHeight(x, z);
    if (y > h + 0.2) return SOILS.boards;
    if (LAVA && Math.hypot(x - LAVA.x, z - LAVA.z) < 24) return SOILS.ash;
    if (h < 1.7) return SOILS.sand;
    return pavedAt(x, z) > 0.3 ? SOILS.path : SOILS.grass;
  }

  private sea(x: number, z: number): number {
    return swell(x, z, this.time);
  }

  /** Fists that have not landed yet: when, on whom and which way. `far`: your own, seen by yourself, and how far off. */
  private blows: { at: number; id: number; x: number; z: number; far: number }[] = [];
  /** A flash, flying sparks and a little dust where something hits. Never blood. */
  private smack(x: number, y: number, z: number, big: boolean): void {
    const c = this.stage!.camera.position;
    // Close to your eyes it is drawn smaller, so you still see who you hit.
    const near = Math.min(1, 0.2 + Math.hypot(c.x - x, c.y - y, c.z - z) * 0.1);
    this.dots.spawn(big ? SMACK : POW, x, y, z, 0, 0, 0, near);
    this.crown(SPARK, big ? 11 : 7, x, y, z, big ? 6.5 : 4.6, big ? 2.4 : 1.4, (big ? 1.25 : 1) * near);
    if (near > 0.6) this.crown(FAINT, big ? 5 : 3, x, y - 0.1, z, big ? 2.2 : 1.4, 0.8, (big ? 1.4 : 1) * near);
  }

  // --- Things that happen once ---------------------------------------------------------------------

  event(e: GameEvent, world: World): void {
    if (!this.stage) return;
    this.firm.event(e, world);
    this.coins.event(e, world, this.stage);
    this.drinks.event(e, world, this.stage);
    if (e.type === 'hook') {
      const thrower = this.stage.people[world.players.findIndex((p) => p.role === 'killer')];
      this.rope.fly({ x: e.tx, y: e.ty, z: e.tz }, e.hit >= 0, thrower?.first ? thrower.letGo : undefined);
      this.hooked = e.hit;
      this.hookedAt = this.time;
      if (e.hit < 0) this.bump(e.tx, e.ty, e.tz, undefined, 0.3);
    }
    if (e.type === 'shot') {
      this.gun.land(e);
      const q = world.players[e.hit];
      if (q && !this.stage.people[q.id]?.first) this.smack(e.tx, e.ty, e.tz, true);
    }
    if (e.type === 'blast') this.kegs.blast(e);
    if (e.type === 'ping' && e.why === 'yell') this.hungry = 10;
    if (e.type !== 'sound' || this.away(e.x, e.z) > FAR) return;
    const who = nearest(world.players, e.x, e.z, 1.2);
    const y = who?.y ?? landHeight(e.x, e.z);
    if (e.name === 'umbrellabreaks') {
      const [x, z] = [e.x + Math.sin(who?.aim ?? 0) * 0.8, e.z + Math.cos(who?.aim ?? 0) * 0.8];
      const some = (v: number) => (Math.random() - 0.5) * v;
      for (let i = 0; i < 22; i++) this.dots.spawn(i % 5 ? TORN[i % 2] : CHIP, x + some(0.7), y + 1.1 + some(0.8), z + some(0.7), some(7), 1 + Math.random() * 3.5, some(7), 1, y);
    }
    const tall = who?.role === 'killer' && !masked(who) ? 1.5 : 1;
    if (e.name === 'punch' || e.name === 'hit') {
      // On the side of the body that faces you, or the body would hide it.
      const cam = this.stage.camera.position;
      const d = Math.hypot(cam.x - e.x, cam.z - e.z) || 1;
      const out = Math.min(0.5 * tall, d * 0.4);
      const mine = who && this.stage.people[who.id]?.first;
      // The hook itself is what you should see coming, not a star beside it.
      if (mine && who.id === this.hooked && this.time - this.hookedAt < 0.15) return;
      // The dead look past their own body, so for them it also bursts over the head, with a cold ring on the ground.
      if (e.name === 'hit' && world.players[this.mine]?.status === 'ghost') {
        this.smack(e.x, y + 1.9 * tall, e.z, true);
        this.dots.spawn(COLD_RING, e.x, y + 0.2, e.z);
        if (who) this.struck = { id: who.id, at: this.time };
      }
      const self = world.players[this.mine];
      const own = e.name === 'punch' && !mine && self?.cooldown > 0 && !!this.stage.people[this.mine]?.first && Math.hypot(self.x - e.x, self.z - e.z) < 2.2;
      // Whoever is hit feels it when the fist is there. It comes from whoever stands nearest.
      const from = own ? self : e.name === 'punch' && who ? world.players.filter((p) => p !== who && p.status === 'up').sort((a, b) => Math.hypot(a.x - e.x, a.z - e.z) - Math.hypot(b.x - e.x, b.z - e.z))[0] : undefined;
      if (from && who) {
        const far = Math.hypot(e.x - from.x, e.z - from.z) || 1;
        this.blows.push({ at: this.time + LANDS, id: who.id, x: (e.x - from.x) / far, z: (e.z - from.z) / far, far: own ? Math.max(0.45, (d - out) * 0.72) : 0 });
      }
      // The star of your own fist waits for it, and bursts over its knuckles, clear of the body behind.
      if (!mine && !own) this.smack(e.x + ((cam.x - e.x) / d) * out, y + 1.2 * tall, e.z + ((cam.z - e.z) / d) * out, e.name === 'hit');
      else if (mine) {
        // You are the one hit: it bursts in front of your eyes, off to the side.
        cam.toArray(EYE);
        const way = this.stage.camera.getWorldDirection(this.at);
        this.smack(EYE[0] + way.x * 1.5 + way.z * 0.7, EYE[1] - 0.35, EYE[2] + way.z * 1.5 - way.x * 0.7, e.name === 'hit');
      }
    } else if (e.name === 'thud') {
      const o = nearest(world.props, e.x, e.z, 1);
      if (o) this.bump(o.x, o.y, o.z, o.kind === 'ball' ? undefined : CHIP, 1);
    } else if (e.name === 'eat') this.fed(world);
    else if (e.name === 'feast') {
      this.fed(world);
      // While it swallows him nothing flies before its mouth.
      if (!swallowing(world) && this.mouth(world)) this.crown(CRUMB, 20, this.at.x, this.at.y, this.at.z, 2.4, 3.4, 1.7);
      if (!swallowing(world)) for (const p of world.players) if (p.role !== 'killer' && p.status === 'up') for (let i = 0; i < 3; i++) this.dots.spawn(LOVE, p.x + rnd(-0.35, 0.35), p.y + 1.5, p.z + rnd(-0.35, 0.35), 0, rnd(0.7, 1.1), 0, 1, -1e3, 0.5 + i * 0.22);
    }
    else if (e.name === 'yell') this.scream(world);
    else if (e.name === 'shake' || e.name === 'creak') {
      const tree = HIDING_SPOTS.find((h) => h.kind === 'perch' && dist(h, e) < 0.5);
      if (!tree) return;
      const [hard, high, at] = [e.name === 'shake', seatOf(tree), trunkOf(tree)];
      // Out of the whole crown, and a few that come down late.
      for (const [n, up, wide] of hard ? [[24, 0.4, 0.9], [18, 1.5, 1.4], [10, 2.5, 0.8]] : [[5, 0.1, 0.4]]) this.crown(LEAF, n, at.x, high + up, at.z, hard ? 1.5 : 0.5, 0.7, hard ? 1.9 : 1.3, tree.y, wide);
      this.crown(CHIP, hard ? 7 : 4, hard ? at.x : tree.x, hard ? tree.y + 1.2 : high - 0.1, hard ? at.z : tree.z, 1.4, 1.2, 0.8, tree.y, 0.4);
    }
    else if (e.name === 'bounce') this.crown(FAINT, 6, e.x, y + 0.05, e.z, 1.8, 0.5);
    else if (e.name === 'hide' || e.name === 'rustle') {
      this.rustle(e.x, e.z);
      // The same sound goes with a trick: only a hand in a bush or a chest is this.
      const he = e.name === 'hide' && who?.role === 'killer' && who.trick < TRICKS[world.killerLook] - 0.2 ? this.stage.people[who.id] : undefined;
      if (he?.first) he.rake?.();
    }
    else if (e.name === 'cough') this.crown(STEAM, 2, e.x, y + 0.9, e.z, 0.5, 0.3, 0.7, -1e3, 0.3);
    else if (e.name === 'fit') {
      // It shakes the whole bush, and one sees how far it goes out: ring after ring, with the coughs.
      this.rustle(e.x, e.z);
      for (let i = 0; i < 3; i++) this.crown(STEAM, 4, e.x, y + 0.9, e.z, 1.1, 0.5, 1.2, -1e3, 0.35);
      for (const wait of [0, 0.46, 1.08]) this.dots.spawn(OUT_LOUD, e.x, y + 0.3, e.z, 0, 0, 0, 1, -1e3, wait);
    }
    else if (e.name === 'snap') {
      this.crown(DUST, 8, e.x, y + 0.08, e.z, 1.7, 0.6, 1, y, 0.4);
      this.crown(CHIP, 5, e.x, y + 0.1, e.z, 1.2, 2.4, 0.7, y);
    } else if (e.name === 'honk') this.crown(FAINT, 8, e.x, y + 0.8, e.z, 1.8, 0.8);
    else if (e.name === 'bite') {
      const k = this.mouth(world);
      if (k) this.smack(this.at.x, this.at.y, this.at.z, true);
    } else if (e.name === 'boo') {
      this.dots.spawn(COLD_RING, e.x, y + 0.2, e.z);
      this.crown(WISP, 9, e.x, y + 0.6, e.z, 2.4, 0.8, 1.2);
    } else if (e.name === 'rise') {
      // The dead come back: cold light gathers, then goes out.
      for (let i = 0; i < 14 * MANY; i++) {
        const a = Math.random() * TAU;
        this.dots.spawn(WISP, e.x + Math.sin(a) * 1.3, y + rnd(0, 1.4), e.z + Math.cos(a) * 1.3, -Math.sin(a) * 1.9, rnd(0.2, 0.7), -Math.cos(a) * 1.9, 1.3, -1e3, i * 0.03);
      }
      this.dots.spawn(COLD_RING, e.x, y + 0.1, e.z, 0, 0, 0, 1, -1e3, 0.5);
    }
  }

  private bump(x: number, y: number, z: number, bits: Look | undefined, force: number): void {
    const ground = landHeight(x, z);
    this.dots.spawn(POW, x, y, z, 0, 0, 0, 0.55 + force * 0.25, -1e3, 0, 0.7);
    this.crown(FAINT, 4 + force * 3, x, y, z, 1.3 + force * 0.5, 0.6, 0.9 + force * 0.4, ground);
    if (bits) this.crown(bits, 5 + force * 4, x, y, z, 1.8 + force, 2.6 + force, 1, ground);
  }

  /** Someone climbs into a hiding place, or out, or has a look inside. */
  private rustle(x: number, z: number): void {
    const spot = nearest(HIDING_SPOTS, x, z, 2.4);
    if (!spot) return;
    if (spot.kind === 'perch') return this.crown(LEAF, 9, spot.x, seatOf(spot) + 0.5, spot.z, 0.9, 0.5, 1, spot.y, 0.7);
    const bush = spot.kind === 'bush';
    const high = bush ? 0.8 : 1;
    if (bush) {
      this.crown(LEAF, 16, spot.x, spot.y + high, spot.z, 1.5, 2.4, 1.15, spot.y, 0.55);
      this.crown(GRASS, 8, spot.x, spot.y + 0.3, spot.z, 1.4, 1.8, 1, spot.y, 0.6);
    } else this.crown(FAINT, 9, spot.x, spot.y + high * 0.6, spot.z, 1.1, 0.7, 1.4, spot.y, 0.55);
    this.crown(this.soil(spot.x, spot.y, spot.z).dust, 6, spot.x, spot.y + 0.1, spot.z, 1.2, 0.3, 1, spot.y, 0.5);
  }

  /** The totem's mouth, in the world, kept in `at`. Returns how big it is drawn, or 0 when it is out of sight. */
  private mouth(world: World, y = 0.42, z = 0.36): number {
    const n = world.items.findIndex((i) => i.kind === 'totem');
    const obj = this.stage!.items[n];
    if (!obj?.visible) return 0;
    obj.updateMatrixWorld();
    obj.localToWorld(this.at.set(0, y, z));
    return obj.scale.x;
  }

  private fed(world: World): void {
    this.hungry = 0;
    const k = this.mouth(world);
    if (!k) return;
    const { x, y, z } = this.at;
    const floor = landHeight(x, z);
    for (let bite = 0; bite < 3; bite++) for (let i = 0; i < 5 * MANY; i++) this.dots.spawn(CRUMB, x, y, z, rnd(-1.3, 1.3), rnd(1, 2.4), rnd(-1.3, 1.3), 0.6 + k * 0.5, floor, bite * 0.17);
    this.crown(CHATTER, 5, x, y, z, 0.7, 0.5, 0.6 + k * 0.6);
    this.crown(MOTE, 6, x, y + 0.2 * k, z, 0.9, 1.3, 1, -1e3, 0.25 * k);
  }

  private scream(world: World): void {
    const k = this.mouth(world);
    if (!k) return;
    const { x, y, z } = this.at;
    this.crown(STEAM, 12, x, y, z, 2.6, 0.7, 0.7 + k * 0.7);
    this.dots.spawn(RAGE_RING, x, y - 0.1, z);
    for (let i = 0; i < 6 * MANY; i++) this.dots.spawn(DROOL, x, y, z, rnd(-1.4, 1.4), rnd(0.6, 2), rnd(-1.4, 1.4), 1.2, landHeight(x, z));
  }

  // --- Every frame -----------------------------------------------------------------------------------

  /** `talk` is above 0 while the totem speaks to you. */
  update(world: World, me: number, dt: number, time: number, talk: number): void {
    const { stage } = this;
    if (!stage || this.memories.length !== world.players.length) return;
    this.eye = me;
    this.dt = Math.min(dt, 0.1);
    this.time = time;
    this.dots.begin(this.dt);
    while (this.blows.length && this.blows[0].at <= time) {
      const { id, x, z, far } = this.blows.shift()!;
      (stage.people[id] as Feels | undefined)?.takes?.(x, z);
      if (!far) continue;
      const to = this.at.set(...LANDS_AT);
      // Upright the fist lands lower.
      if ((stage.camera as THREE.PerspectiveCamera).aspect < 1) to.y -= 0.036;
      to.setLength(far).applyMatrix4(stage.camera.matrixWorld);
      this.smack(to.x, to.y, to.z, true);
      (stage.people[this.mine] as Feels | undefined)?.lands?.();
    }
    this.water.tick(this.dt, time, stage.camera);
    this.burn();
    this.mine = me;
    this.under = world.players[me];
    this.killing = world.players[me]?.role === 'killer';
    // The clock stands still when it is over: nobody hangs a star over him then.
    this.dial = world.phase === 'over' ? undefined : this.firm.update(world);
    world.players.forEach((p, i) => this.person(p, i, world));
    const hunter = world.players.findIndex((p) => p.role === 'killer');
    const hand = stage.people[hunter]?.handAt;
    if (hand) {
      const he = stage.people[hunter]!;
      if (he.weapon && world.killerLook === 'fisherman') this.rope.wear(he.weapon);
      this.rope.update(hand, this.dt, time, world.players[this.hooked]);
      he.hookOut = this.rope.flying;
    }
    this.gun.update(world, stage, this.dt);
    this.hives.update(world, stage, this.dt);
    this.coins.update(world, stage, this.dt);
    this.drinks.update(world, stage, this.dt);
    this.crackers.update(world, stage, this.dt);
    if (world.kegs) this.kegs.update(world, stage, this.dt, time);
    this.things(world);
    this.totem(world, talk);
    this.knocked(world);
    this.sailing(world);
    this.volcano();
    this.falls();
    this.mood(world, me);
    this.dots.end();
  }

  private burn(): void {
    this.fires.forEach((f, i) => {
      const d = this.away(f.x, f.z);
      if (d > 48) return;
      const big = f.size > 0.7;
      const top = f.y + f.size * (big ? 1.1 : 0.9);
      this.fireDue[i] += this.dt * (big ? 9 : 2.2) * MANY;
      if (this.fireDue[i] >= 1) {
        this.fireDue[i] %= 1;
        this.dots.spawn(EMBER, f.x + rnd(-0.22, 0.22) * f.size, f.y + rnd(0.3, 0.9) * f.size, f.z + rnd(-0.22, 0.22) * f.size, rnd(-0.5, 0.5), rnd(0.9, 2.1), rnd(-0.5, 0.5), big ? 1 : 0.7);
      }
      this.smokeDue[i] += this.dt * (big ? 2.4 : 0.9) * MANY;
      if (this.smokeDue[i] >= 1) {
        this.smokeDue[i] %= 1;
        this.dots.spawn(SMOKE, f.x + rnd(-0.12, 0.12), top + rnd(0.15, 0.6) * f.size, f.z + rnd(-0.12, 0.12), rnd(-0.1, 0.25), rnd(0.75, 1.15), rnd(-0.15, 0.15), big ? 1.15 : 0.6, -1e3, 0, big ? 1 : 0.4); // A torch smokes one puff at a time: a disc if you can see it well.
      }
    });
  }

  private person(p: Player, i: number, world: World): void {
    const m = this.memories[i];
    const body = this.stage!.people[i];
    const near = this.away(p.x, p.z);
    const seen = near < FAR && !!body?.root.visible;
    const own = !!body?.first;
    // In a borrowed face he leaves no more behind than the friend he looks like.
    const big = p.role === 'killer' && !masked(p);
    const size = big ? 1.55 : 1;
    if (seen || own) {
      if (p.status === 'ghost') this.haunt(p, m, world);
      else {
        // Nobody in the boat stands in the water, however low its floor is.
        if (world.phase !== 'over' && !this.aboard(p)) this.water.watch(p, i, size, own, body.steps, body.cycle, this.dt);
        this.legs(p, m, size, own);
        // Nothing hangs in the air over a killer who is under water, among the leaves or in a friend's face.
        if (p.role !== 'killer' || (p.guise ?? HIMSELF) === HIMSELF) this.head(p, body, own, size);
      }
      if (p.status === 'down') this.downed(p, world, own);
      // Your own weapon draws its own trail.
      if (p.swings !== m.swings && big && !own) {
        const [s, c] = [Math.sin(p.aim), Math.cos(p.aim)];
        // No further out than the weapon itself, or a miss would look like a hit.
        this.dots.spawn(AIR, p.x + s * 1.1, p.y + 1.45, p.z + c * 1.1, s, -0.5, c);
      }
      if (p.swings !== m.swings && !big && !own && p.status === 'up') {
        // A small rush of air off the fist, also when it hits nothing. From your own eyes it would be spikes.
        const [s, c] = [Math.sin(p.aim), Math.cos(p.aim)];
        for (let i = 0; i < 3; i++) this.dots.spawn(RUSH, p.x + s * 0.8 + c * rnd(-0.25, 0.25), p.y + rnd(0.95, 1.3), p.z + c * 0.8 - s * rnd(-0.25, 0.25), s * 4, 0, c * 4, 0.9, -1e3, 0.05);
      }
      if (p.hp > m.hp && p.status === 'up' && m.status === 'up') this.crown(MOTE, 8, p.x + (own ? Math.sin(p.aim) * 0.9 : 0), p.y + 0.9, p.z + (own ? Math.cos(p.aim) * 0.9 : 0), 0.7, 1);
    }
    if (near < FAR && p.status !== m.status) {
      if (p.status === 'up' && m.status === 'down') {
        this.crown(MOTE, 14, p.x, p.y + 0.5, p.z, 1.8, 2, 1.4);
        this.dots.spawn(THUMP, p.x, p.y + 0.06, p.z, 0, 0, 0, 1.3);
      }
      // Everybody is told when somebody becomes a ghost, so everybody may see them go.
      if (p.status === 'ghost') for (let k = 0; k < 9; k++) this.dots.spawn(WISP, p.x + rnd(-0.3, 0.3), p.y + rnd(0, 0.7), p.z + rnd(-0.3, 0.3), rnd(-0.4, 0.4), rnd(0.9, 2.2), rnd(-0.4, 0.4), rnd(1, 2), -1e3, k * 0.06);
    }
    // Nor does anything rise from the water he swims under.
    if (big && (own || (p.guise ?? HIMSELF) === HIMSELF) && p.status === 'up' && p.limp <= 0 && seen && world.phase !== 'over' && (i !== this.eye || p.speed > 1)) this.cold(p, m, own, i === this.eye);
    m.grounded = p.grounded;
    m.pose = p.pose;
    m.hp = p.hp;
    m.swings = p.swings;
    m.status = p.status;
    m.limp = p.limp;
    m.fell = p.grounded ? 0 : Math.min(m.fell, p.vy);
  }

  private sheds = new Map<number, number>();
  /** Feet, belly and swimming. */
  private legs(p: Player, m: Memory, size: number, own: boolean): void {
    const { dt } = this;
    const tree = perchOf(p.hiding);
    if (tree) {
      // One leaf now and then says that somebody sits there; an empty tree drops none.
      this.sheds.set(p.id, (this.sheds.get(p.id) ?? 1.5) - dt);
      if (this.sheds.get(p.id)! > 0) return;
      this.sheds.set(p.id, rnd(2.2, 3.8));
      this.crown(LEAF, 2, tree.x, seatOf(tree) - 0.1, tree.z, 0.5, 0.2, 1.35, tree.y, 0.5);
      return;
    }
    if (p.hiding >= 0 || p.heldBy >= 0) return;
    const speed = Math.hypot(p.vx, p.vz);
    const [dx, dz] = speed > 0.3 ? [p.vx / speed, p.vz / speed] : [Math.sin(p.yaw), Math.cos(p.yaw)];
    // In the water `splash.ts` does everything.
    if (p.pose === Pose.swim || this.water.level(p.x, p.z) - p.y > 0.04 || (p.y < 0.9 && landHeight(p.x, p.z) < 0.3)) return;
    if (p.limp > 0) {
      // Rolling over the ground.
      if (speed > 2 && p.y - landHeight(p.x, p.z) < 0.6) this.scrape(p, m, dx, dz, speed * 0.6);
      if (m.limp <= 0) {
        const { dust } = this.soil(p.x, p.y, p.z);
        this.crown(dust, 5, p.x, p.y + 0.15, p.z, 1.5, 0.6, size);
        // A moment later the whole weight comes down.
        if (size > 1) for (let i = 0; i < 16 * MANY; i++) {
          const a = i * 2.4;
          this.dots.spawn(dust, p.x + Math.sin(a) * 0.9, p.y + 0.12, p.z + Math.cos(a) * 0.9, Math.sin(a) * rnd(1.6, 3), rnd(0.3, 0.8), Math.cos(a) * rnd(1.6, 3), 1.8, p.y, 0.5);
        }
      }
      return;
    }
    if (p.grounded && !m.grounded && m.fell < -3) {
      const force = Math.min(1.5, -m.fell / 11) * size;
      const { dust, bits } = this.soil(p.x, p.y, p.z);
      this.crown(dust, 6 + force * 6, p.x, p.y + 0.1, p.z, 1.6 + force * 1.7, 0.35, 0.8 + force * 0.5, p.y, 0.22 * size);
      if (bits) this.crown(bits, 3 + force * 5, p.x, p.y + 0.05, p.z, 1.5 + force, 1.6 + force, 1, p.y, 0.25 * size);
      // Out ahead of your own feet, where you can see it.
      if (own) for (let i = 0; i < (4 + force * 6) * MANY; i++) {
        const a = p.aim + rnd(-0.9, 0.9);
        this.dots.spawn(dust, p.x + Math.sin(a) * 1.1, p.y + 0.12, p.z + Math.cos(a) * 1.1, Math.sin(a) * (2 + force * 2), rnd(0.5, 1.3), Math.cos(a) * (2 + force * 2), 1.1 + force * 0.5, p.y);
        if (bits) this.dots.spawn(bits, p.x + Math.sin(a) * 1.1, p.y + 0.1, p.z + Math.cos(a) * 1.1, Math.sin(a) * 2, rnd(2, 3.6), Math.cos(a) * 2, 1.1, p.y);
      }
      if (force > 0.6) this.dots.spawn(THUMP, p.x, p.y + 0.06, p.z, 0, 0, 0, force);
    }
    // Pushing off.
    if (!p.grounded && m.grounded && p.vy > 3) this.crown(this.soil(p.x, p.y - p.vy * dt, p.z).dust, 4, p.x, p.y + 0.05, p.z, 0.9, 0.2, 0.75 * size, p.y - 0.1);
    if (p.pose === Pose.dive) {
      if (m.pose !== Pose.dive) this.crown(FAINT, 6, p.x - dx * 0.3, p.y + 0.4, p.z - dz * 0.3, 1, 0.3, 1.1);
      m.trail += dt * 26 * MANY;
      if (m.trail >= 1) {
        m.trail = 0;
        // Air rushing past, wide of the body so that it frames your own view too.
        const side = rnd(-1, 1) > 0 ? 1 : -1;
        const w = rnd(own ? 0.9 : 0.35, own ? 1.6 : 0.8) * side;
        this.dots.spawn(RUSH, p.x + dx * 0.9 + dz * w, p.y + rnd(0.1, 1), p.z + dz * 0.9 - dx * w, -dx * 5, 0, -dz * 5);
      }
      return;
    }
    if (p.pose === Pose.slide) return this.scrape(p, m, dx, dz, speed);
    if (!p.grounded || speed < 1.2) return;

    // Footsteps: one puff for every step, bigger when running.
    const run = Math.min(1, speed / (7 * (size > 1 ? 0.95 : 1))) ** 2;
    // Whenever a foot really comes down.
    const steps = this.stage!.people[p.id]?.steps ?? 0;
    if (steps === m.steps) return;
    m.steps = steps;
    m.foot = -m.foot;
    const x = p.x + dz * 0.13 * m.foot * size - dx * 0.1;
    const z = p.z - dx * 0.13 * m.foot * size - dz * 0.1;
    const { dust, bits } = this.soil(x, p.y, z);
    const n = Math.ceil((1 + run * 2.4) * MANY);
    // Your own steps are out of view, so throw them a little forward and keep them low.
    const back = own ? 0.3 : 0.9;
    for (let i = 0; i < n; i++) this.dots.spawn(dust, x + rnd(-0.07, 0.07), p.y + 0.07, z + rnd(-0.07, 0.07), -dx * back * run + rnd(-0.4, 0.4), rnd(0.25, 0.7), -dz * back * run + rnd(-0.4, 0.4), (0.55 + run * 0.55) * size, p.y);
    const me = own ? undefined : this.under;
    const boards = me && overhead(me, p);
    if (boards) {
      const floor = floorHeight(x, z, me.y + 0.5, 0.1);
      for (let i = 0; i < (3 + run * 5) * size * MANY; i++) this.dots.spawn(SIFT, x + rnd(-0.35, 0.35), boards.y0 - 0.04, z + rnd(-0.35, 0.35), rnd(-0.1, 0.1), rnd(-0.9, -0.2), rnd(-0.1, 0.1), rnd(0.7, 1.5), floor, rnd(0, 0.12));
      for (let i = 0; i < (1 + run * 2) * size * MANY; i++) this.dots.spawn(CRUMB, x + rnd(-0.3, 0.3), boards.y0 - 0.04, z + rnd(-0.3, 0.3), rnd(-0.2, 0.2), 0, rnd(-0.2, 0.2), 0.5, floor);
    }
    if (bits && run > 0.55) for (let i = 0; i < 3 * MANY; i++) this.dots.spawn(bits, x, p.y + 0.04, z, -dx * rnd(0.6, 2) + rnd(-0.6, 0.6), rnd(1.1, 2.4), -dz * rnd(0.6, 2) + rnd(-0.6, 0.6), 0.9, p.y);
  }

  /** Sliding along on your belly: a plume to both sides. */
  private scrape(p: Player, m: Memory, dx: number, dz: number, speed: number): void {
    if (speed < 1) return;
    m.trail += this.dt * (8 + speed * 4) * MANY;
    const { dust, bits } = this.soil(p.x, p.y, p.z);
    while (m.trail >= 1) {
      m.trail -= 1;
      const side = Math.random() < 0.5 ? -1 : 1;
      const out = side * rnd(0.5, 1.5);
      const x = p.x + dz * side * 0.25 + dx * rnd(-0.4, 0.5);
      const z = p.z - dx * side * 0.25 + dz * rnd(-0.4, 0.5);
      this.dots.spawn(dust, x, p.y + 0.08, z, dx * speed * 0.35 + dz * out, rnd(0.4, 1), dz * speed * 0.35 - dx * out, 1.05, p.y);
      if (bits && Math.random() < 0.6) this.dots.spawn(bits, x, p.y + 0.06, z, dx * speed * 0.5 + dz * out * 1.6, rnd(1.4, 2.8), dz * speed * 0.5 - dx * out * 1.6, 1.1, p.y);
    }
  }

  /** Anyone who is knocked silly. */
  private head(p: Player, body: { root: THREE.Object3D }, own: boolean, size: number): void {
    if (p.role === 'killer') {
      // Hit in his borrowed face he must not give himself away. The shield is for the others.
      if (!own && this.dial && p.status === 'up' && !(this.dial.firm && (masked(p) || p.id === this.mine))) {
        const far = Math.max(1, this.away(p.x, p.z) / 9);
        // Upright over the middle of him, however he lies.
        this.dots.pin(this.dial.firm ? FIRM : OUT, p.x, p.y + (p.limp > 0 ? 1.75 : this.dial.firm ? 3 : 2.5) + 0.3 * (far - 1), p.z, far, 1, this.dial.share);
      }
      return;
    }
    if (own || p.status !== 'up' || (p.limp <= 0 && p.stun < 0.3)) return;
    body.root.updateMatrixWorld();
    // A friend who was shot sits on the ground, and sees more stars.
    const sits = p.stun > 0.3;
    const at = body.root.localToWorld(this.at.set(0, sits ? 0.86 : 1.42, 0));
    // Quiet: three pale specks that wander round, and dust that comes off now and then.
    const fade = Math.min(1, Math.max(p.limp, p.stun) * 2);
    for (let i = 0; i < 3; i++) {
      const a = this.dots.now * 2.6 + (i / 3) * TAU;
      this.dots.pin(DAZE, at.x + Math.sin(a) * 0.4 * size, at.y + (0.24 + Math.sin(a * 2 + i) * 0.07) * size, at.z + Math.cos(a) * 0.4 * size, (1 + 0.3 * Math.cos(a * 1.7)) * (sits ? 2 : 1), fade);
    }
    if (this.often('daze', 5)) this.dots.spawn(DAZED, at.x + rnd(-0.3, 0.3) * size, at.y + rnd(-0.1, 0.1), at.z + rnd(-0.3, 0.3) * size, rnd(-0.3, 0.3), rnd(0.2, 0.5), rnd(-0.3, 0.3), size);
  }

  private mine = 0;
  /** Where each heart is in its beat. */
  private beats: number[] = [];
  /** Whoever looks, for what falls from the ceiling. */
  private under?: Player;
  /** Whoever was struck last while you are dead, and when: view.ts lights them for a moment. */
  struck = { id: -1, at: -99 };
  /** A heart that beats over somebody who needs help, faster as time runs out. Small close by, and gone for whoever helps: they have the ring. */
  private downed(p: Player, world: World, own: boolean): void {
    const pace = 0.75 + (1 - Math.min(1, p.bleed / 40)) * 1.1;
    const beat = (this.beats[p.id] = ((this.beats[p.id] ?? 0) + this.dt * pace) % 1);
    const thump = Math.max(0, Math.sin(beat * 9)) * Math.exp(-beat * 5);
    const helper = world.players.find((q) => q !== p && q.status === 'up' && q.role !== 'killer' && q.hold > 0 && dist(p, q) < REACH + 0.4);
    const close = Math.min(1, Math.max(0.3, this.away(p.x, p.z) / 6));
    if (!own && helper?.id !== this.mine) this.dots.pin(HEART, p.x, p.y + 1.18 + (helper ? helper.hold * 0.06 : 0), p.z, (1 + thump * 0.45 + (helper ? helper.hold * 0.12 : 0)) * close, 1, Math.sin(this.dots.now * 1.6) * 0.1);
    // Held, not thrown, so that it is gone the moment they are helped or lost.
    if (p.heldBy < 0) this.dots.pin(CALL, p.x, p.y + 0.07, p.z, 0.8 + 1.9 * (1 - (1 - beat) ** 2), Math.min(1, beat * 9) * (1 - beat) ** 1.3);
    if (!helper) return;
    // Warmth winds up round the body while a friend helps.
    if (this.often(HELPS[p.id], 10 + helper.hold * 6)) {
      const a = this.dots.now * 5;
      for (const k of [0, Math.PI]) this.dots.spawn(MOTE, p.x + Math.sin(a + k) * 0.6, p.y + 0.1, p.z + Math.cos(a + k) * 0.6, Math.cos(a + k) * 1.1, 1.1, -Math.sin(a + k) * 1.1);
    }
  }

  private aboard(p: Player): boolean {
    // However high a wave has just lifted the boat.
    if (berthOf(p)) return true;
    const { x, y, z } = this.stage!.boat.worldToLocal(this.at.set(p.x, p.y, p.z));
    return Math.abs(x) < 1.2 && Math.abs(z) < 3 && y > -0.75;
  }

  private haunt(p: Player, m: Memory, world: World): void {
    // At the end they float elsewhere than the match says.
    if (!this.stage!.people[p.id].root.visible || world.phase === 'over') return;
    m.trail += this.dt * (3 + p.speed * 1.2) * MANY;
    if (m.trail < 1) return;
    m.trail = 0;
    this.dots.spawn(WISP, p.x + rnd(-0.25, 0.25), p.y + rnd(-0.1, 0.5), p.z + rnd(-0.25, 0.25), -p.vx * 0.15 + rnd(-0.2, 0.2), rnd(0.1, 0.5), -p.vz * 0.15 + rnd(-0.2, 0.2));
  }

  /** The killer brings the cold along: a breath now and then, and mist that crawls after the feet. */
  private cold(p: Player, m: Memory, own: boolean, mine: boolean): void {
    m.breath += this.dt;
    const [s, c] = [Math.sin(p.yaw), Math.cos(p.yaw)];
    // Not in his own picture: blue mist means somebody's steps there (echo.ts).
    if (m.breath > 2.3 && !mine) {
      m.breath = rnd(0, 0.3);
      // Your own breath is only a hint at the bottom of the view.
      const out = own ? 1.1 : 0.85;
      const y = p.y + (own ? 1.35 : MOUTH);
      // It leaves below the hood and blows off past one shoulder, so it covers neither his eyes nor his chest.
      const side = Math.random() < 0.5 ? -1 : 1;
      const wide = own ? 0.35 : 0.6;
      const thin = own || this.away(p.x, p.z) < 3 ? 0.5 : 1;
      for (let i = 0; i < (own ? 2 : 7) * MANY; i++) {
        const over = side * (own ? rnd(0.6, 1.3) : rnd(1.1, 2));
        this.dots.spawn(BREATH, p.x + s * out + c * side * wide, y, p.z + c * out - s * side * wide, s * 0.4 + c * over + p.vx * 0.9, own ? rnd(-0.6, -0.2) : rnd(-0.1, 0.25), c * 0.4 - s * over + p.vz * 0.9, rnd(0.8, 1.3) * (own ? 0.6 : 1), -1e3, i * 0.07, thin);
      }
    }
    // Not close to your eyes: there it only hides his legs.
    if (this.often('creep', 4 + p.speed) && p.pose !== Pose.swim && (own || this.away(p.x, p.z) > 8)) this.dots.spawn(CREEP, p.x + rnd(-0.7, 0.7), p.y + 0.22, p.z + rnd(-0.7, 0.7), rnd(-0.35, 0.35), 0.05, rnd(-0.35, 0.35), 1, p.y);
  }

  private things(world: World): void {
    const { stage } = this;
    this.lying(world);
    world.items.forEach((item, i) => {
      const was = this.holders[i];
      this.holders[i] = item.holder;
      if (was === item.holder) return;
      if (item.holder === ON_GROUND && was >= 0 && isPart(item)) this.fallen.set(i, this.time);
      else this.fallen.delete(i);
      const from = this.moving[world.props.length + i];
      // Into the boat: when it lands there (rocking.ts).
      if (item.holder === IN_BOAT) return;
      if (was === IN_BOAT) this.crown(SOOT, 8, ...this.motor(), 1.6, 1);
      else if (was === ON_GROUND && (item.holder >= 0 || item.holder === GONE)) {
        // Whoever stands closest took it.
        const who = world.players[item.holder] ?? nearest(world.players.filter((p) => p.status === 'up'), from.x, from.z, 3);
        if (who && this.away(from.x, from.z) < FAR) this.taken(from, who, stage!.people[who.id].first, isPart(item) || item.kind === 'totem');
      }
    });
    // Sudden stops, measured over a tenth of a second so that steps in the network do not count.
    this.looked += this.dt;
    if (this.looked < 0.1) return;
    const span = this.looked;
    this.looked = 0;
    const props = world.props.length;
    this.moving.forEach((o, i) => {
      const obj = i < props ? stage!.props[i] : stage!.items[i - props];
      if (!obj) return;
      const { x, y, z } = obj.position;
      const vx = (x - o.x) / span;
      const vy = (y - o.y) / span;
      const vz = (z - o.z) / span;
      const held = i < props ? world.players.some((p) => p.grip === i) : world.items[i - props].holder !== ON_GROUND;
      const jumped = Math.hypot(vx, vz) > 30;
      o.quiet += span;
      if (!held && !jumped && o.quiet > 0.25 && this.away(x, z) < 30) {
        const stopped = Math.max(vy > o.vy + 1.5 && o.vy < -2.4 ? vy - o.vy : 0, Math.hypot(o.vx, o.vz) - Math.hypot(vx, vz) > 2.2 ? Math.hypot(o.vx - vx, o.vz - vz) : 0);
        const top = this.water.level(x, z) + 0.1;
        const wet = y < top && o.y >= top;
        if (wet) this.water.enter(x, z, Math.min(1, 0.15 + Math.hypot(vx, vy, vz) * 0.05) * (i < props ? 1.2 : 0.7), vx * 0.3, vz * 0.3);
        else if (stopped > 2.4) {
          o.quiet = 0;
          const force = Math.min(1.4, stopped / 7);
          const small = i >= props;
          const kind = small ? world.items[i - props].kind : world.props[i].kind;
          const low = landHeight(x, z);
          const foot = y - low < 0.8 ? low + 0.06 : y - 0.2;
          this.crown(this.soil(x, y - 0.4, z).dust, 3 + force * 6, x, foot, z, 1 + force * 1.3, 0.35, (small ? 0.65 : 1) + force * 0.3, low, small ? 0.08 : 0.35);
          if (force > 0.45) {
            const bits = kind === 'coconut' ? SHELL : kind === 'crate' || kind === 'keg' || kind === 'powderkeg' || kind === 'log' ? CHIP : undefined;
            if (bits) this.crown(bits, 3 + force * 5, x, y, z, 1.5, 2.2 + force, small ? 0.7 : 1, low, 0.2);
            if (kind === 'coconut') this.crown(DROP, 4, x, y, z, 1.2, 1.8, 0.6, low);
          }
        }
      }
      if (held || jumped) o.vx = o.vy = o.vz = 0;
      else {
        o.vx = vx;
        o.vy = vy;
        o.vz = vz;
      }
      o.x = x;
      o.y = y;
      o.z = z;
    });
  }

  /** A part that fell out of somebody's hands: embers rise from it, above any grass, thickest at first, and for as long as it lies. Not through walls, and nobody sees them from afar. */
  private lying(world: World): void {
    for (const [i, since] of this.fallen) {
      const { x, y, z } = this.stage!.items[i].position;
      const item = world.items[i];
      if (item.lost > 0 || this.killing || this.away(x, z) > GLINTS) continue;
      const fresh = this.time - since < 10;
      const top = Math.max(y, this.water.level(x, z));
      // From further off each one is larger, or nobody would see them in the mist.
      if (this.often(`lies${i}`, fresh ? 10 : 7)) this.dots.spawn(GLINT, x + rnd(-0.16, 0.16), top + 0.3, z + rnd(-0.16, 0.16), rnd(-0.05, 0.05), rnd(1.1, 1.7), rnd(-0.05, 0.05), (fresh ? 1.25 : 1.1) * Math.max(1, this.away(x, z) / 4.5));
    }
  }
  private fallen = new Map<number, number>();
  /** I am him. */
  private killing = false;

  /** Sparkles fly from where it lay into the hands that took it. */
  private taken(from: { x: number; y: number; z: number }, who: Player, own: boolean, special: boolean): void {
    const [tx, ty, tz] = own ? [who.x + Math.sin(who.aim) * 0.7, who.y + 1.15, who.z + Math.cos(who.aim) * 0.7] : [who.x, who.y + 0.9, who.z];
    const n = Math.ceil((special ? 18 : 10) * MANY);
    for (let i = 0; i < n; i++) {
      const [x, y, z] = [from.x + rnd(-0.22, 0.22), from.y + rnd(0.05, 0.4), from.z + rnd(-0.22, 0.22)];
      this.dots.spawn(PULL, x, y, z, (tx - x) * 2.6, (ty - y) * 2.6 + 0.9, (tz - z) * 2.6, special ? 1.35 : 1, -1e3, i * 0.018);
    }
    this.dots.spawn(THUMP, from.x, landHeight(from.x, from.z) + 0.08, from.z, 0, 0, 0, special ? 0.6 : 0.4);
    if (special) this.crown(MOTE, 8, from.x, from.y + 0.2, from.z, 0.9, 1.4);
  }

  private motor(): [number, number, number] {
    this.stage!.boat.updateMatrixWorld();
    const { x, y, z } = this.stage!.boat.localToWorld(this.at.set(0, 0.75, -2.95));
    return [x, y, z];
  }

  /** What the boat has just taken, set by view.ts before every update. */
  knocks: readonly Knock[] = [];
  private knocked(world: World): void {
    for (const { why, force, at } of this.knocks) {
      const { x, y, z } = at;
      if (this.away(x, z) > 60) continue;
      if (why === 'fit') {
        // Where the part lands, so that there is one place to look.
        // Beside your own back, if that stands before it.
        const cam = this.stage!.camera.position;
        const me = world.players[this.mine];
        const [fx, fz] = [x - cam.x, z - cam.z];
        const far = Math.hypot(fx, fz) || 1;
        const [bx, bz] = me ? [me.x - cam.x, me.z - cam.z] : [0, 0];
        const [before, off] = [(bx * fx + bz * fz) / far, (bx * -fz + bz * fx) / far];
        const aside = !this.stage!.people[this.mine]?.first && before > 0.5 && before < far && Math.abs(off) < 0.75 ? ((off + 0.5) * far) / before : 0;
        const [px, pz] = [x - (fz / far) * aside, z + (fx / far) * aside];
        this.dots.spawn(POW, px, y + 0.4, pz, 0, 0, 0, 1.4);
        this.crown(SPARK, 16, px, y + 0.3, pz, 3.4, 5, 1.25);
        this.crown(MOTE, 14, px, y + 0.3, pz, 1.6, 3, 1.4);
      } else if (why === 'land') this.crown(FAINT, 5 + force * 5, x, y + 0.06, z, 1.2 + force, 0.35, 0.8 + force * 0.4, y, 0.2);
      else {
        // It backfires as it catches.
        this.dots.spawn(POW, x, y + 0.35, z, 0, 0, 0, 1.3);
        this.crown(SPARK, 14, x, y + 0.3, z, 3.4, 4.2, 1.2);
        // One fat cough, straight up, and the water behind it goes white.
        for (let i = 0; i < 9 * MANY; i++) this.dots.spawn(SOOT, x + rnd(-0.12, 0.12), y + rnd(0, 0.15), z + rnd(-0.12, 0.12), rnd(-0.7, 0.7), rnd(1.6, 3.4), rnd(-0.7, 0.7), rnd(1.3, 2));
        const { x: sx, z: sz } = this.stage!.boat.localToWorld(this.at.set(0, 0, -3.5));
        const top = this.sea(sx, sz);
        this.crown(FOAM, 12, sx, top + 0.05, sz, 2, 1.4, 1.5, top - 0.1, 0.25);
        this.crown(DROP, 16, sx, top + 0.05, sz, 1.7, 3.6, 1.1, top - 0.1, 0.25);
      }
      if (why === 'start') continue;
      // The hull presses the water out on both sides.
      const { boat } = this.stage!;
      for (const side of [-1, 1]) for (let i = 0; i < (6 + force * 12) * MANY; i++) {
        const { x: hx, z: hz } = boat.localToWorld(this.at.set(side * 1.45, 0, rnd(-1.7, 1.7)));
        const top = this.sea(hx, hz);
        const [ox, oz] = [(hx - boat.position.x) * 0.5, (hz - boat.position.z) * 0.5];
        this.dots.spawn(i % 3 ? DROP : FOAM, hx, top + 0.04, hz, ox * rnd(0.8, 2.4), rnd(0.9, 1.8 + force * 1.4), oz * rnd(0.8, 2.4), 1.5, top - 0.1);
      }
    }
  }

  private sailing(world: World): void {
    // Everybody sees the engine turn over, whoever is pulling.
    if (world.engine > this.engine + 1e-4) this.running = 0.5;
    // It chokes: one black cloud, and then nothing.
    if (this.engine >= 1 && world.engine < 1 && world.phase === 'play' && !world.lesson) {
      this.crown(SOOT, 16, ...this.motor(), 1.4, 2.2, 1.6);
      this.running = 0;
    }
    this.engine = world.engine;
    this.running -= this.dt;
    const going = world.engine >= 1 && (world.sailing > 0 || world.phase === 'over');
    if (!going && this.running <= 0) return;
    const [x, y, z] = this.motor();
    if (this.away(x, z) > 60) return;
    const cough = going ? 1 : 0.35 + 0.65 * Math.max(0, Math.sin(this.time * 7));
    // Under way it hangs behind the motor as a trail.
    const speed = Math.max(0, (this.stage!.leaves?.().rush ?? 0) - 0.25);
    const { y: yaw } = this.stage!.boat.rotation;
    if (this.often('soot', going ? 11 : 16 * cough)) this.dots.spawn(SOOT, x + rnd(-0.1, 0.1), y, z + rnd(-0.1, 0.1), rnd(-0.4, 0.4) + Math.sin(yaw) * speed * 1.9, rnd(0.9, 1.7), rnd(-0.4, 0.4) + Math.cos(yaw) * speed * 1.9, going ? 0.85 + 1.1 * speed : 1.15);
    if (!going && this.often('spit', 5)) this.crown(SPARK, 3, x, y - 0.1, z, 2, 1.6, 0.8);
    if (!going) return;
    // The propeller churns up the water.
    const { x: sx, z: sz } = this.stage!.boat.localToWorld(this.at.set(0, 0, -3.5));
    const [bx, bz] = [sx - x, sz - z];
    const l = Math.hypot(bx, bz) || 1;
    const top = this.sea(sx, sz);
    if (this.often('churn', 22)) this.dots.spawn(FOAM, sx + rnd(-0.3, 0.3), top + 0.05, sz + rnd(-0.3, 0.3), (bx / l) * rnd(1.4, 3), rnd(0.5, 1.4), (bz / l) * rnd(1.4, 3), 1.15, top - 0.1);
    const { gone, rush } = this.stage!.leaves?.() ?? { gone: -9, rush: 0 };
    if (gone >= 0 && this.left < 0) {
      // Everything the motor has goes into the water, and what the ropes held in them flies out.
      this.crown(SOOT, 9, x, y, z, 1.3, 1.7, 1.5);
      this.crown(FOAM, 16, sx, top + 0.1, sz, 2.6, 2.6, 2, top - 0.1, 0.4);
      for (const ahead of [1.9, -2.2]) { const { x: rx, y: ry, z: rz } = this.stage!.boat.localToWorld(this.at.set(-1.2, 0.75, ahead)); this.crown(DROP, 12, rx, ry, rz, 1.5, 2.2, 1.2); }
    }
    this.left = gone;
    // The bow throws the sea to both sides.
    // Many small drops: puffs look like cotton wool, and before the dark hull like smudges. The hull hides the other side.
    if (rush > 0.25 && this.often('bow', 60 * rush)) {
      const s = this.stage!.boat.worldToLocal(this.at.copy(this.stage!.camera.position)).x < 0 ? -1 : 1;
      const { x: wx, z: wz } = this.stage!.boat.localToWorld(this.at.set(s * 0.8, 0, 2.2 + rnd(-0.9, 0.4)));
      const { x: ox, z: oz } = this.stage!.boat.localToWorld(this.at.set(s * 1.8, 0, 1.7));
      const [ax, az] = [ox - wx, oz - wz];
      for (let i = 0; i < 5; i++) {
        const out = rnd(1.6, 4.2);
        this.dots.spawn(DROP, wx, top + 0.08, wz, ax * out, rush * rnd(1.3, 3.6), az * out, rnd(0.3, 0.72), top - 0.1);
      }
    }
    if (rush > 0.4 && this.often('wash', 40 * rush)) this.dots.spawn(FOAM, sx + rnd(-0.5, 0.5), top + 0.14, sz + rnd(-0.5, 0.5), (bx / l) * rnd(1, 3.5), rnd(1, 2.2) * rush, (bz / l) * rnd(1, 3.5), 1.1, top - 0.1, 0, 0.6);
    if (this.often('spray', 26)) this.dots.spawn(DROP, sx, top + 0.05, sz, (bx / l) * rnd(1, 3) + rnd(-0.9, 0.9), rnd(1.6, 3.4), (bz / l) * rnd(1, 3) + rnd(-0.9, 0.9), 1, top - 0.1);
  }

  private totem(world: World, talk: number): void {
    this.hungry = Math.max(0, this.hungry - this.dt);
    const starving = this.hungry > 0 || world.bloodMoon;
    const k = this.mouth(world, 0.4, 0.4);
    if (!k || this.away(this.at.x, this.at.z) > 26) return;
    const { x, y, z } = this.at;
    const floor = landHeight(x, z);
    if (talk > 0 && this.often('chatter', 8)) this.dots.spawn(CHATTER, x, y, z, rnd(-0.5, 0.5), rnd(0.2, 0.7), rnd(-0.5, 0.5), 0.55 + k * 0.6);
    if (starving && this.often('drool', 2.5)) this.dots.spawn(DROOL, x + rnd(-0.08, 0.08) * k, y - 0.05 * k, z + rnd(-0.08, 0.08) * k, 0, 0, 0, 0.6 + k * 0.6, floor);
    if (!starving) return;
    // Two quick beats, then a rest.
    const beat = (this.dots.now * 0.9) % 1;
    const pulse = Math.exp(-beat * 6) + Math.exp(-Math.abs(beat - 0.28) * 9) * 0.7;
    this.mouth(world, 0.55, 0);
    const c = this.at;
    this.dots.pin(RAGE, c.x, c.y, c.z, k * (0.85 + pulse * 0.25), 0.25 + pulse * 0.75);
  }

  /** Spray where water falls. */
  private falls(): void {
    for (const f of this.waters) {
      if (this.away(f.x, f.z) > 40) continue;
      const [s, c] = [Math.sin(f.yaw), Math.cos(f.yaw)];
      const at = rnd(-0.5, 0.5) * f.w;
      const [x, z] = [f.x + c * at + s * 0.4, f.z - s * at + c * 0.4];
      // A wide soft bank that drifts off down the stream.
      const wide = rnd(-1.5, 1.5) * f.w;
      if (this.often('fall', 9)) this.dots.spawn(SPRAY, f.x + c * wide + s * rnd(0.3, 1.6), f.y0 + rnd(0.2, 0.6), f.z - s * wide + c * rnd(0.3, 1.6), s * rnd(0.5, 1.6) + rnd(-0.3, 0.3), rnd(0.15, 0.6), c * rnd(0.5, 1.6) + rnd(-0.3, 0.3));
      if (this.often('drops', 14)) this.dots.spawn(DROP, x, f.y0 + 0.1, z, s * rnd(0.3, 1.6) + rnd(-0.8, 0.8), rnd(1.2, 2.8), c * rnd(0.3, 1.6) + rnd(-0.8, 0.8), 0.9, f.y0 - 0.1);
    }
  }

  private volcano(): void {
    if (!LAVA) return;
    const d = this.away(LAVA.x, LAVA.z);
    if (d < 280 && this.often('plume', 2.2)) this.dots.spawn(PLUME, LAVA.x + rnd(-1.6, 1.6), LAVA.y + rnd(0.6, 1.8), LAVA.z + rnd(-1.6, 1.6), rnd(-0.2, 0.7), rnd(1.5, 2.4), rnd(-0.3, 0.4));
    if (d > 55) return;
    if (this.often('spatter', 5)) this.dots.spawn(EMBER, LAVA.x + rnd(-3, 3), LAVA.y - 0.09, LAVA.z + rnd(-3, 3), rnd(-0.6, 0.6), rnd(1.6, 3.6), rnd(-0.6, 0.6), 1.9);
    if (!this.often('bubble', 4)) return;
    const a = Math.random() * TAU;
    const r = Math.sqrt(Math.random()) * 3.5;
    const [x, z] = [LAVA.x + Math.sin(a) * r, LAVA.z + Math.cos(a) * r];
    this.dots.spawn(BUBBLE, x, LAVA.y - 0.24, z, 0, 0.1, 0);
    for (let i = 0; i < 5 * MANY; i++) this.dots.spawn(LAVA_DROP, x, LAVA.y - 0.04, z, rnd(-1.3, 1.3), rnd(1.6, 3.2), rnd(-1.3, 1.3), 1, LAVA.y - 0.3, 1);
  }

  /** In the red night the killer's cold is no longer blue. */
  private blush(red: boolean): void {
    BREATH.color.set('#8497b4').lerp(BLUSH, red ? 0.7 : 0);
    CREEP.color.set('#7288a2').lerp(BLUSH, red ? 0.7 : 0);
    // Water and dust too, or a splash is pale blue in a red night.
    if (red) this.dots.ambient.setRGB(0.44, 0.19, 0.2);
    else this.dots.ambient.setRGB(0.2, 0.27, 0.4);
  }

  /** The big moments: the blood moon, getting away, and not getting away. */
  private mood(world: World, me: number): void {
    const cam = this.stage!.camera.position;
    const ground = Math.max(0, landHeight(cam.x, cam.z));
    const mine = world.players[me];
    const around = (l: Look, low: number, high: number, vx: number, vy: number, vz: number, near = 2, far = 13) => {
      const a = Math.random() * TAU;
      const r = rnd(near, far);
      const [x, z] = [cam.x + Math.sin(a) * r, cam.z + Math.cos(a) * r];
      // The waves would cut a bank of mist off in a hard line.
      if (l.shape === Shape.puff && landHeight(x, z) < 0.3) return;
      this.dots.spawn(l, x, Math.max(0, landHeight(x, z)) + rnd(low, high), z, vx + rnd(-0.25, 0.25), vy * rnd(0.6, 1.3), vz + rnd(-0.25, 0.25));
    };
    if (world.bloodMoon && !this.red) {
      this.dots.spawn(RED_WAVE, cam.x, ground + 0.25, cam.z);
      for (let i = 0; i < 34 * MANY; i++) around(RED_MIST, 0.1, 0.5, 0, 0.35, 0, 4, 15);
      for (let i = 0; i < 70 * MANY; i++) around(RED_EMBER, 0, 1.6, 0, 1.6, 0);
    }
    if (world.bloodMoon !== this.red) this.blush(world.bloodMoon);
    this.red = world.bloodMoon;
    if (world.phase === 'over' && mine && !calledOff(world)) {
      const won = didWin(mine, world.players, rowedOff(world));
      if (!this.over) {
        if (won) for (let i = 0; i < 9 * MANY; i++) around(LANTERN, 0.2, 5, 0.1, 0.5, 0, 3, 16);
      }
      this.over = true;
      if (won && this.often('lanterns', 0.7)) around(LANTERN, 0, 2.5, 0.1, 0.5, 0, 4, 17);
      if (!won) {
        if (this.often('ash', 3)) around(ASH_FALL, 2.5, 5, 0.35, 0, 0.1, 1.5, 9);
      }
    } else if (world.bloodMoon) {
      if (this.often('red', 12)) around(RED_EMBER, 0, 3.4, 0.4, 0.4, 0.1, 2, 14);
    }
  }
}

const SOILS: Record<'boards' | 'ash' | 'sand' | 'path' | 'grass', { dust: Look; bits?: Look }> = {
  boards: { dust: FAINT }, ash: { dust: ASHY }, sand: { dust: SANDY, bits: GRAINS }, path: { dust: DUST }, grass: { dust: GREEN, bits: GRASS },
};
const RUSH = look(Shape.line, '#dbe8f2', { alpha: 0.15, life: [0.2, 0.3], size: [0.007, 0.011], stretch: 7, lit: 0.6, glow: 0.3 });
/** Slows down just as it reaches the hands. */
const PULL = look(Shape.glow, '#ffc661', { bright: 1.3, life: [0.42, 0.6], size: [0.045, 0.075], grow: 0.35, lit: 0, glow: 1, drag: 2.6, gravity: 1, spin: 6 });
const EYE = [0, 0, 0];
const HELPS = Array.from({ length: 8 }, (_, i) => `help${i}`);

function nearest<T extends { x: number; z: number }>(list: readonly T[], x: number, z: number, within: number): T | undefined {
  let best: T | undefined;
  for (const o of list) {
    const d = Math.hypot(o.x - x, o.z - z);
    if (d < within) [best, within] = [o, d];
  }
  return best;
}
