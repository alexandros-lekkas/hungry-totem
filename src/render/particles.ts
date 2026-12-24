/**
 * Every puff, spark, drop and ring on the island, in one draw call. A particle is written once, when it
 * is born; the graphics card works out where it is after that. Nothing is made or thrown away while playing.
 */
import * as THREE from 'three';
import { MOON_WAY } from './mist';
import { veil } from './sky';
import { GRADE } from './shade';
import { PLAIN } from './surface';

/** What a particle looks like. The numbers are used by the shader. Smoke is a puff that is drawn after the mist, so it hides it. */
export const Shape = { puff: 0, glow: 1, drop: 2, ring: 3, leaf: 4, chip: 5, burst: 6, slash: 7, heart: 8, wisp: 9, bubble: 10, line: 11, foam: 12, sheet: 13, smoke: 14, dial: 15 } as const;

/** One kind of particle. Pairs are a lowest and a highest value. */
export interface Look {
  shape: number;
  color: THREE.Color;
  alpha: number;
  life: readonly [number, number];
  size: readonly [number, number];
  /** Size at the end, as a multiple of the size at the start. */
  grow: number;
  gravity: number;
  drag: number;
  /** 0 is a solid thing, 1 is pure light. For puffs: how brightly they are lit from below. */
  glow: number;
  /** How much the lamps around it light it up. */
  lit: number;
  spin: number;
  /** Drops and lines: length for each metre a second. Rings and foam: 1 keeps waves from cutting them. */
  stretch: number;
  /** How much the mist hides it: 1 like everything else, 0 not at all. */
  haze: number;
}

export function look(shape: number, color: string, more: Partial<Omit<Look, 'shape' | 'color'>> & { bright?: number } = {}): Look {
  const { bright = 1, ...rest } = more;
  return { shape, color: new THREE.Color(color).multiplyScalar(bright), alpha: 1, life: [0.5, 0.9], size: [0.1, 0.2], grow: 1, gravity: 0, drag: 0, glow: 0, lit: 1, spin: 0, stretch: 0, haze: 1, ...rest };
}

const ROOM = PLAIN ? 640 : 1500;
/** The first places are for things that follow somebody around. They are written again every frame. */
const HELD = 72;
const WIDE = 24;
const TAU = Math.PI * 2;

/** Lamps close by, as strength and colour, for lighting particles when they are born. */
export type Lamps = readonly THREE.PointLight[];

export class Particles {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private near: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private over: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private late = new THREE.Scene();
  /** When the last smoke will be gone. */
  private smokes = 0;
  /** Until when there is a wall of water somewhere. */
  private walls = 0;
  /** Seconds since the match began. */
  now = 0;
  lamps: Lamps = [];
  /** Light that is everywhere: from the mist and the moon. */
  readonly ambient = new THREE.Color(0.2, 0.27, 0.4);
  /** How many were born, for measuring. */
  born = 0;
  private data = new Float32Array(ROOM * WIDE);
  private buffer = new THREE.InstancedInterleavedBuffer(this.data, WIDE, 1);
  private next = HELD;
  private held = 0;
  private heldBefore = 0;
  private from = -1;
  private wrapped = false;
  private pinned = 0;
  private ranges = [{ start: 0, count: 0 }, { start: 0, count: 0 }, { start: 0, count: 0 }];
  private light = new THREE.Color();

  constructor() {
    const g = new THREE.InstancedBufferGeometry();
    // A few pieces above each other, so that a wall of water can bend.
    const rows = Array.from({ length: PLAIN ? 3 : 5 }, (_, i) => i);
    g.setAttribute('position', new THREE.Float32BufferAttribute([...rows, rows.length].flatMap((i) => [-1, (i / rows.length) * 2 - 1, 0, 1, (i / rows.length) * 2 - 1, 0]), 3));
    g.setIndex(rows.flatMap((i) => [i * 2, i * 2 + 1, i * 2 + 3, i * 2, i * 2 + 3, i * 2 + 2]));
    this.buffer.setUsage(THREE.DynamicDrawUsage);
    // Not every step is drawn. What is new waits until it has really been sent.
    this.buffer.onUploadCallback = () => {
      this.from = -1;
      this.wrapped = false;
      this.pinned = this.held;
    };
    ['born', 'move', 'form', 'tint', 'kind', 'rest'].forEach((name, i) => g.setAttribute(name, new THREE.InterleavedBufferAttribute(this.buffer, 4, i * 4)));
    g.instanceCount = ROOM;
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      // Light adds up and smoke covers, both in one go: the colour is multiplied by how solid it is beforehand.
      transparent: true, depthWrite: false, fog: true, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), now: { value: 0 }, moon: { value: MOON_WAY }, deep: { value: null }, air: { value: null }, mood: { value: new THREE.Vector3() }, reach: { value: new THREE.Vector3() } },
      vertexShader: VERTEX, fragmentShader: FRAGMENT,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
    // Mist is added later by how far away things are. Without this, a crown of water before the sky would drown in it.
    this.near = new THREE.Mesh(g, this.mesh.material.clone());
    this.near.material.uniforms = this.mesh.material.uniforms;
    this.near.material.defines = { NEAR: 1 };
    this.near.material.colorWrite = false;
    this.near.material.depthWrite = true;
    this.near.frustumCulled = false;
    this.near.renderOrder = 5;
    this.mesh.add(this.near);
    this.over = new THREE.Mesh(g, this.mesh.material.clone());
    this.over.material.uniforms = this.mesh.material.uniforms;
    this.over.material.defines = { OVER: 1 };
    // It brings the colours of the screen itself.
    this.over.material.depthTest = this.over.material.fog = this.over.material.toneMapped = false;
    this.over.frustumCulled = false;
    this.late.add(this.over);
    this.clear();
  }

  /** How deep the last picture was and the mist over it (post.ts), so that puffs fade where they meet things. Without them, edges stay hard. */
  fades(depth: THREE.Texture | null, air: THREE.Texture | null, camera: THREE.PerspectiveCamera): void {
    const { deep, air: mist, reach } = this.mesh.material.uniforms;
    deep.value = depth;
    mist.value = air;
    reach.value.set(camera.near, camera.far, depth ? 1 : 0);
    veil.deep.value = depth;
    veil.reach.value.copy(reach.value);
  }

  /** Before the match, or the first shot would stop the page while its smoke is prepared. */
  warm(renderer: THREE.WebGLRenderer, camera: THREE.Camera): Promise<unknown> {
    const was = renderer.getRenderTarget();
    renderer.setRenderTarget(null);
    const done = renderer.compileAsync(this.late, camera);
    renderer.setRenderTarget(was);
    return done;
  }

  /** Smoke, onto the finished picture. Drawn before the mist it would show on leaves and be gone between them. */
  smoke(renderer: THREE.WebGLRenderer, camera: THREE.Camera, dread: number, ghost: number): void {
    // Nearly always there is none.
    if (this.now > this.smokes || !this.mesh.material.uniforms.reach.value.z) return;
    this.mesh.material.uniforms.mood.value.set(renderer.toneMappingExposure, dread, ghost);
    renderer.autoClear = false;
    renderer.setRenderTarget(null);
    renderer.render(this.late, camera);
    renderer.autoClear = true;
  }

  clear(): void {
    this.data.fill(0);
    for (let i = 0; i < ROOM; i++) this.data[i * WIDE + 3] = -99;
    this.now = this.walls = this.smokes = 0;
    this.next = HELD;
    this.held = this.heldBefore = 0;
    this.from = 0;
    this.wrapped = true;
  }

  /** How much light falls here, kept in `light`. */
  private shine(x: number, y: number, z: number): THREE.Color {
    const c = this.light.copy(this.ambient);
    for (const l of this.lamps) {
      if (l.intensity <= 0) continue;
      const d = Math.hypot(l.position.x - x, l.position.y - y, l.position.z - z);
      if (d > 17) continue;
      const k = Math.min(0.55, (l.intensity * 0.15) / Math.max(0.6, d) ** 1.5) * (1 - (d / 17) ** 2);
      // Dust takes on less of the lamp's colour than its strength, or it looks like a flame itself.
      c.r += (l.color.r * 0.6 + 0.32) * k;
      c.g += (l.color.g * 0.6 + 0.32) * k;
      c.b += (l.color.b * 0.6 + 0.32) * k;
    }
    return c;
  }

  /** One new particle. `floor` is the height it will not fall below, `delay` how long until it appears. */
  spawn(l: Look, x: number, y: number, z: number, vx = 0, vy = 0, vz = 0, scale = 1, floor = -1e3, delay = 0, alpha = 1, life = l.life[0] + Math.random() * (l.life[1] - l.life[0]), angle = Math.random() * TAU): void {
    const slot = this.next;
    if (++this.next >= ROOM) {
      this.next = HELD;
      this.wrapped = true;
    }
    if (this.from < 0) this.from = slot;
    if (l.shape >= Shape.sheet) this.walls = Math.max(this.walls, this.now + delay + life);
    this.write(slot, l, x, y, z, vx, vy, vz, scale, floor, this.now + delay, life, alpha, angle);
    this.born++;
  }

  /** Something that follows someone. Call it again every frame. */
  pin(l: Look, x: number, y: number, z: number, scale = 1, alpha = 1, angle = 0, vx = 0, vy = 0, vz = 0): void {
    if (this.held >= HELD) return;
    // The mist must not lie over it as over what is far behind it.
    if (l.shape === Shape.dial) this.walls = Math.max(this.walls, this.now + 0.05);
    this.write(this.held++, l, x, y, z, vx, vy, vz, scale, -1e3, this.now - 0.5, 1, alpha, angle);
  }

  private write(slot: number, l: Look, x: number, y: number, z: number, vx: number, vy: number, vz: number, scale: number, floor: number, at: number, life: number, alpha: number, angle: number): void {
    const d = this.data;
    if (l.shape === Shape.smoke) this.smokes = Math.max(this.smokes, at + life);
    const c = l.lit > 0 ? this.shine(x, y, z) : this.light;
    const size = (l.size[0] + Math.random() * (l.size[1] - l.size[0]) * (at < this.now ? 0 : 1)) * scale;
    let i = slot * WIDE;
    d[i++] = x; d[i++] = y; d[i++] = z; d[i++] = at;
    d[i++] = vx; d[i++] = vy; d[i++] = vz; d[i++] = life;
    d[i++] = size; d[i++] = size * l.grow; d[i++] = l.gravity; d[i++] = l.drag;
    d[i++] = l.color.r * (1 + (c.r - 1) * l.lit); d[i++] = l.color.g * (1 + (c.g - 1) * l.lit); d[i++] = l.color.b * (1 + (c.b - 1) * l.lit); d[i++] = l.alpha * alpha;
    d[i++] = l.shape; d[i++] = angle; d[i++] = l.spin * (slot % 2 ? 1 : -1); d[i++] = (slot * 0.618) % 1;
    d[i++] = l.glow; d[i++] = floor; d[i++] = l.stretch; d[i] = l.haze;
  }

  /** Before anything is pinned this frame. */
  begin(dt: number): void {
    this.now += dt;
    this.held = 0;
  }

  /** Sends what is new to the graphics card. */
  end(): void {
    for (let i = this.held; i < this.heldBefore; i++) this.data[i * WIDE + 3] = -99;
    const list = this.buffer.updateRanges;
    list.length = 0;
    const add = (n: number, from: number, to: number) => {
      if (to <= from) return;
      this.ranges[n].start = from * WIDE;
      this.ranges[n].count = (to - from) * WIDE;
      list.push(this.ranges[n]);
    };
    this.pinned = Math.max(this.pinned, this.held);
    add(0, 0, this.pinned);
    if (this.from >= 0) {
      if (this.wrapped) add(1, HELD, this.next);
      add(2, this.from, this.wrapped ? ROOM : this.next);
    }
    this.heldBefore = this.held;
    if (list.length) this.buffer.needsUpdate = true;
    this.mesh.material.uniforms.now.value = this.now;
    this.near.visible = !PLAIN && this.now < this.walls;
  }
}

const VERTEX = `
  #include <common>
  #include <fog_pars_vertex>
  attribute vec4 born, move, form, tint, kind, rest;
  uniform float now;
  uniform vec3 moon, reach;
  varying vec2 at;
  varying vec4 color4;
  varying vec3 lightWay;
  varying float age, veil;
  varying vec2 self;
  flat varying vec4 what;
  flat varying vec2 shine;
  void main() {
    float t = now - born.w;
    age = t / move.w;
    if (age < 0.0 || age >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
    #ifdef NEAR
      if (int(kind.x + 0.5) != ${Shape.sheet} && int(kind.x + 0.5) != ${Shape.dial}) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
    #endif
    // With a mist (post.ts) smoke comes last. Without one it is a puff like the others.
    #ifdef OVER
      if (int(kind.x + 0.5) != ${Shape.smoke}) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
    #else
      if (reach.z > 0.5 && int(kind.x + 0.5) == ${Shape.smoke}) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
    #endif
    float facing = 1.0;
    at = position.xy;
    color4 = tint;
    what = kind;
    shine = rest.xw;
    float drag = form.w;
    float slow = exp(-drag * t);
    float way = drag > 0.001 ? (1.0 - slow) / drag : t;
    vec3 p = born.xyz + move.xyz * way;
    vec3 going = move.xyz * slow;
    float fell = drag > 0.001 ? (t - way) / drag : 0.5 * t * t;
    p.y -= form.z * fell;
    going.y -= form.z * way;
    float size = mix(form.x, form.y, 1.0 - (1.0 - age) * (1.0 - age));
    int shape = int(kind.x + 0.5);
    bool down = p.y < rest.y + size * 0.4;
    if (down) { p.y = rest.y + size * 0.4; going *= 0.0; }
    vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    vec2 q = position.xy;
    bool flat1 = shape == ${Shape.ring} || shape == ${Shape.foam};
    if (flat1) {
      p += vec3(q.x, 0.0, q.y) * size;
    } else if (shape == ${Shape.sheet}) {
      // One strip of a wall of water that stands in a circle. Its floor is the angle of its middle, the speed is how far
      // it opens, how high it goes and half the strip's angle. It shoots up, then falls outwards.
      float turn = rest.y + q.x * move.z;
      float up1 = q.y * 0.5 + 0.5;
      // Higher and wider on the side it was thrown to.
      float lean = 0.1 * cos(turn - kind.y);
      float open = move.x * (0.5 + 0.45 * age) * (1.0 + 0.4 * lean);
      // The foot runs outwards as well, until the wall lies down as a ring. Standing still it is a cup.
      float foot = move.x * pow(age, 0.7);
      float tall = move.y * sin(3.1416 * pow(age, 0.58)) * (1.0 + lean);
      // Steep at the foot, curling outwards at the top, more and more.
      float curl = 0.16 + 0.4 * smoothstep(0.15, 0.9, age);
      vec3 out1 = vec3(sin(turn), 0.0, cos(turn));
      p = born.xyz + out1 * (form.x + 0.8 * foot + open * pow(up1, 1.4));
      p.y += (up1 - curl * up1 * up1 * up1) * tall;
      at = vec2(turn, up1);
      // It is thin, so it goes where you look along it. Otherwise its edges look like glass or paper.
      facing = dot(normalize(cameraPosition - p), normalize(out1 * tall * (1.0 - 3.0 * curl * up1 * up1) - vec3(0.0, 1.4 * pow(up1, 0.4) * open + 0.001, 0.0)));
      // All strips of one wall are torn by the same pattern.
      what.w = fract(born.x * 3.17 + born.z * 1.73 + move.y * 0.7);
      // How high and how wide it stands now, so that the beads on its lip are round. Small walls have small beads.
      float big = (form.x + move.x) / 1.4;
      what.y = move.y * max(0.28, sin(3.1416 * pow(age, 0.58))) * 0.9 / big;
      what.z = (form.x + move.x * 0.15 + foot) * 0.85 / big;
    } else if (shape == ${Shape.drop} || shape == ${Shape.line}) {
      vec3 look = normalize(cameraPosition - p);
      // Close to your eyes a drop stays a drop and does not become a plate.
      if (shape == ${Shape.drop}) size *= clamp(length(cameraPosition - p) / 2.6, 0.22, 1.0);
      float speed = length(going);
      vec3 along = speed > 0.05 ? going / speed : up;
      vec3 side = cross(along, look);
      float l = length(side);
      side = l > 0.05 ? side / l : right;
      along = normalize(cross(look, side));
      if (down) p.y += size * 0.2;
      p += side * q.x * size + along * q.y * size * (1.0 + speed * rest.z * max(l, 0.25));
    } else {
      float a = kind.y + kind.z * t;
      if (shape == ${Shape.heart}) a = sin(t * 2.0 + kind.w * 6.0) * 0.16;
      if (shape == ${Shape.wisp}) a = sin(t * 1.3 + kind.w * 6.0) * 0.25;
      if (shape == ${Shape.puff} || shape == ${Shape.smoke} || shape == ${Shape.bubble} || shape == ${Shape.dial}) a = 0.0;
      q = mat2(cos(a), sin(a), -sin(a), cos(a)) * q;
      // Leaves and chips tumble.
      if (shape == ${Shape.leaf} || shape == ${Shape.chip}) q *= down ? vec2(1.0, 0.45) : vec2(1.0, 0.35 + 0.65 * abs(sin(t * 7.0 + kind.w * 9.0)));
      p += (right * q.x + up * q.y) * size;
    }
    vec4 mvPosition = viewMatrix * vec4(p, 1.0);
    self = vec2(-mvPosition.z, size);
    lightWay = (viewMatrix * vec4(normalize(moon + vec3(0.0, 0.8, 0.0)), 0.0)).xyz;
    // Nothing big may cover the view.
    veil = smoothstep(0.2 + size * 0.7, 0.6 + size * 2.6, -mvPosition.z);
    // Nor may a spark that drifts past your eyes turn into a disc.
    if (shape == ${Shape.glow} && size < 0.2) veil = smoothstep(0.2 + size * 5.0, 0.6 + size * 13.0, -mvPosition.z);
    // A wall of water is for others to see. Before your own eyes it is only a blot.
    if (shape == ${Shape.sheet}) {
      veil = smoothstep(1.8, 3.0, -mvPosition.z);
      // With its sign, so that it is nothing exactly where the wall turns away and not at the nearest corner.
      lightWay.x = facing;
    }
    gl_Position = projectionMatrix * mvPosition;
    if (flat1 && rest.z > 1.5) {
      // So wide that some of it lies behind the camera: only a depth that stays straight across it is not cut there.
      gl_Position.z -= 0.008;
      veil = 1.0;
    } else if (flat1 && rest.z > 0.5) {
      // As deep as if it were a little nearer, so no wave cuts through it.
      vec4 nearer = projectionMatrix * vec4(mvPosition.xy, min(mvPosition.z + 0.25, -0.12), 1.0);
      gl_Position.z = nearer.z / nearer.w * gl_Position.w;
      // Under your own eyes it would fill the picture.
      veil = shape == ${Shape.foam} ? smoothstep(2.2, 4.5, -mvPosition.z) : smoothstep(0.5, 1.4, -mvPosition.z);
    }
    // Far signs, such as the volcano's smoke, still show beyond the last thing that is drawn.
    if (rest.w < 0.9) gl_Position.z = min(gl_Position.z, gl_Position.w * 0.9999);
    #include <fog_vertex>
  }`;

const FRAGMENT = `
  #include <common>
  #include <fog_pars_fragment>
  varying vec2 at;
  varying vec4 color4;
  varying vec3 lightWay;
  varying float age, veil;
  varying vec2 self;
  flat varying vec4 what;
  flat varying vec2 shine;
  float soft(float edge, float d) { return smoothstep(-edge, edge, d); }
  uniform highp sampler2D deep;
  uniform sampler2D air;
  uniform vec3 mood;
  #ifdef OVER
  ${GRADE}
  #endif
  uniform vec3 reach;
  float dice(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  /** Smooth random numbers from 0 to 1 round a circle that is cut into \`many\` parts. */
  float cells(float turn, float y, float many, float seed) {
    vec2 p = vec2(turn / 6.28319 * many, y);
    vec2 i = floor(p), f = p - i;
    f *= f * (3.0 - 2.0 * f);
    float l = mod(i.x, many) + floor(seed), r = mod(i.x + 1.0, many) + floor(seed);
    return mix(mix(dice(vec2(l, i.y)), dice(vec2(r, i.y)), f.x), mix(dice(vec2(l, i.y + 1.0)), dice(vec2(r, i.y + 1.0)), f.x), f.y);
  }
  void main() {
    int shape = int(what.x + 0.5);
    float behind = 0.0;
    float seed = what.w * 43.0;
    vec3 c = color4.rgb;
    float a = 0.0;
    float add = shine.x;
    float r = length(at);
    float out1 = 1.0 - smoothstep(0.55, 1.0, age);
    if (shape == ${Shape.puff} || shape == ${Shape.smoke}) {
      // A few round lumps melted together. It breaks up into them as it fades.
      float f = 0.0;
      vec2 n = vec2(0.0);
      for (int i = 0; i < 5; i++) {
        float k = float(i) * 1.2566 + seed + age * 0.7;
        float far = i == 0 ? 0.0 : 0.34 + 0.1 * sin(seed * 3.0 + float(i) * 2.0);
        float big = (i == 0 ? 0.62 : 0.4 + 0.12 * sin(seed + float(i) * 4.0)) * (1.0 - 0.3 * age);
        vec2 o = (at - vec2(cos(k), sin(k)) * far) / big;
        float w = max(0.0, 1.0 - dot(o, o));
        w *= w;
        f += w;
        n += o * w;
      }
      if (f < 0.002) discard;
      n /= f;
      vec3 bump = vec3(n * 0.85, sqrt(max(0.05, 1.0 - dot(n, n) * 0.72)));
      float bright = 0.62 + 0.5 * dot(normalize(bump), lightWay);
      c *= bright;
      c += vec3(1.7, 0.36, 0.05) * shine.x * pow(1.0 - age, 1.6) * smoothstep(0.75, -0.75, n.y + at.y * 0.5);
      float worn = smoothstep(0.35, 1.0, age);
      a = smoothstep(worn * 0.4, 0.75 + worn * 0.6, f) * smoothstep(0.0, 0.1, age) * (1.0 - worn * worn);
      if (reach.z > 0.5) {
        // Thinner towards whatever stands in it or behind it, so nothing cuts it like paper.
        float d = texelFetch(deep, min(ivec2(gl_FragCoord.xy), textureSize(deep, 0) - 1), 0).x;
        behind = reach.x * reach.y / (reach.y - d * (reach.y - reach.x));
        a *= smoothstep(0.0, clamp(self.y * 0.7, 0.06, 0.9), behind - self.x);
      }
      add = 0.0;
    } else if (shape == ${Shape.glow}) {
      float core = smoothstep(0.34, 0.2, r);
      a = core + pow(max(0.0, 1.0 - r), 3.0) * 0.5;
      c *= 1.0 + core;
      a *= smoothstep(0.0, 0.06, age) * out1;
    } else if (shape == ${Shape.drop}) {
      a = soft(0.08, 0.8 - r) * (1.0 - smoothstep(0.8, 1.0, age));
      c *= 0.5 + 1.0 * smoothstep(0.5, 0.12, length(at - vec2(-0.25, 0.3))) + 0.4 * smoothstep(0.45, 0.85, r);
    } else if (shape == ${Shape.line}) {
      float thin = (1.0 - at.y * at.y) * 0.8;
      a = soft(0.12, thin - abs(at.x)) * out1;
    } else if (shape == ${Shape.ring}) {
      // With a spin it is water: a little uneven, and gone in places.
      float water = step(0.5, abs(what.z));
      float turn = atan(at.y, at.x);
      r *= 1.0 + water * (0.045 * sin(turn * 3.0 + seed) + 0.025 * sin(turn * 5.0 - seed * 2.0) + 0.05);
      float wide = mix(0.16, 0.03, age);
      float line = 1.0 - smoothstep(wide * 0.35, wide, abs(r - (0.96 - wide)));
      float inner = smoothstep(0.35, 0.95, r) * step(r, 0.96 - wide) * 0.16;
      a = (line + inner) * (1.0 - age) * smoothstep(0.0, 0.05, age) * (1.0 - water * 0.75 * smoothstep(-0.2, 0.9, sin(turn * 2.0 + seed * 3.0) + 0.5 * sin(turn * 5.0 + seed)));
    } else if (shape == ${Shape.sheet}) {
      // A thin film with a thick rolled lip that grows round fingers, which come off as it falls. Dark as the sea at its foot.
      // Tried before: an outline makes it a flower or a glass, streaks and points make it ice, loose beads look stuck on.
      float bead = 0.0;
      vec2 slope = vec2(0.0);
      float k = floor(at.x / 6.28319 * 17.0);
      for (int i = -1; i < 2; i++) {
        float n = mod(k + float(i), 17.0) + floor(seed);
        float turn = (k + float(i) + 0.25 + 0.5 * dice(vec2(n, 1.0))) / 17.0 * 6.28319;
        float big = dice(vec2(n, 4.0));
        // Small and uneven, and drops before the wall lies down. Big ones look like petals or mittens.
        big = (0.05 + 0.085 * big * big) * (1.2 - 0.75 * age);
        vec2 o = vec2((at.x - turn) * what.z, (at.y - 0.46 - 0.27 * cells(turn, 0.0, 9.0, seed) - 0.2 * dice(vec2(n, 7.0)) * smoothstep(0.0, 0.6, age)) * what.y) / big;
        // Drawn out downwards, so it hangs together with the wall until late.
        if (o.y < 0.0) o.y *= 0.45 + 0.55 * smoothstep(0.35, 0.7, age);
        float w = max(0.0, 1.0 - dot(o, o));
        w *= w;
        bead += w;
        slope += o * w;
      }
      // Never low, or the lip would not reach where the wall curls and it would be a cup.
      float low = 0.43 + 0.27 * cells(at.x, 0.0, 9.0, seed) - at.y;
      // Round holes open in the film.
      float film = smoothstep(-0.03, 0.05, low) * smoothstep(0.0, 0.09,0.6 * cells(at.x, at.y * 1.3, 9.0, seed + 3.0) + 0.4 * cells(at.x, at.y * 2.4, 17.0, seed + 6.0) + 0.62 - 1.5 * age - 0.5 * at.y * age);
      float lip = low * what.y / (0.094 - 0.064 * age);
      float roll = max(0.0, 1.0 - lip * lip);
      // Only in pieces, fewer and fewer. A lip all the way round makes it a cup or a paper boat.
      roll *= roll * 0.8 * smoothstep(0.35, 0.6, cells(at.x, 0.5, 13.0, seed + 12.0) - 0.35 * age);
      bead += roll;
      slope.y -= lip * roll;
      float thick = smoothstep(0.1, 0.55, bead + 0.12 * film);
      // Light from above and a little from the left makes it round.
      float lit = clamp(0.5 + 0.5 * dot(slope / max(bead, 0.05), vec2(-0.35, 0.9)), 0.0, 1.0);
      float streak = cells(at.x + 0.2 * at.y, at.y * 1.2, 41.0, seed + 9.0);
      float top = 1.0 - smoothstep(0.0, 0.45, low);
      float foam = clamp(thick + (0.75 * top + 0.3 * age) * film * (0.5 + 0.8 * streak), 0.0, 1.0);
      // The film is a veil in streaks that gets denser towards its lip, so that lip and wall are one.
      // Lumps of water let the night through where the light does not hit them. Seen along itself the film would pile up to a spike.
      film *= smoothstep(0.1, 0.6, abs(lightWay.x));
      a = max(film * min(0.8, 0.18 + 0.55 * streak * streak + 0.6 * top * (0.4 + 0.6 * streak) * (1.0 - age)), thick * (0.42 + 0.4 * lit - 0.2 * age));
      a *= smoothstep(0.0, 0.2, at.y) * (1.0 - smoothstep(0.82, 1.0, age)) * smoothstep(0.02, 0.4, abs(lightWay.x));
      c = mix(mix(vec3(0.012, 0.034, 0.052), c * vec3(0.15, 0.43, 0.46) * (0.6 + 0.7 * streak), smoothstep(0.05, 0.75, at.y)), c * mix(vec3(0.27, 0.5, 0.53), vec3(1.0), lit), foam);
    } else if (shape == ${Shape.foam}) {
      // Round lumps that touch at first, then part and shrink.
      float f = 0.0;
      for (int i = 0; i < 9; i++) {
        float n = float(i);
        float k = n * 2.4 + seed;
        // No two patches alike: every lump has its own place and size.
        vec2 o = at - vec2(cos(k), sin(k)) * sqrt(n / 9.0) * (0.56 + 0.2 * sin(seed * 5.3 + n * 2.9));
        float big = (0.27 + 0.15 * sin(seed * 7.1 + n * 4.0)) * (1.0 - 0.6 * age);
        f += max(0.0, 1.0 - dot(o, o) / (big * big));
      }
      // Brighter at the rim than inside, like a film of bubbles.
      a = smoothstep(0.05, 0.6, f) * (0.45 + 0.55 * smoothstep(1.1, 0.35, f)) * smoothstep(0.0, 0.07, age) * (1.0 - smoothstep(0.35, 1.0, age));
    } else if (shape == ${Shape.leaf}) {
      float wide = 0.42 * sqrt(max(0.0, 1.0 - at.y * at.y)) * (1.0 - 0.35 * at.y);
      a = soft(0.05, wide - abs(at.x)) * out1;
      c *= 0.8 + 0.35 * step(0.0, at.x) + 0.3 * smoothstep(0.07, 0.0, abs(at.x));
    } else if (shape == ${Shape.chip}) {
      vec2 q = abs(at) - vec2(0.62, 0.3);
      float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 0.2;
      a = soft(0.05, -d) * out1;
      c *= 0.75 + 0.5 * smoothstep(-0.4, 0.5, at.y);
    } else if (shape == ${Shape.burst}) {
      // A chunky flash with long and short points. It snaps open, then its points shrink away.
      float k = atan(at.y, at.x) / 0.7854 + seed;
      float m = abs(fract(k) - 0.5) * 2.0;
      float tall = mix(0.66, 0.98, step(0.5, fract(floor(mod(k, 8.0)) * 0.5))) * mix(1.0, 0.78, fract(sin(floor(mod(k, 8.0)) * 7.3 + seed) * 43.7));
      float edge = mix(tall, 0.5, pow(m, 0.7)) * smoothstep(0.0, 0.16, age) * (1.0 - smoothstep(0.42, 1.0, age));
      // Nearly white, with a warm rim and a soft glow round it, so it is light and not a paper star.
      float star = soft(0.05, edge - r);
      float halo = pow(max(0.0, 1.0 - r), 2.0) * 0.55 * (1.0 - age);
      a = max(star, halo);
      c = mix(vec3(1.7, 1.5, 1.0), c, max(1.0 - star, smoothstep(0.55, 1.0, r / max(edge, 0.01) + age * 0.35)));
    } else if (shape == ${Shape.slash}) {
      // A sickle of moving air. It wipes along the way the hook went.
      vec2 q = at - vec2(0.0, -0.18);
      float k = atan(q.x, q.y) / 1.9;
      float wide = 0.2 * max(0.0, 1.0 - k * k);
      float d = length(q);
      a = smoothstep(0.0, 0.06, wide - abs(d - 0.8 + wide * 0.4)) * smoothstep(0.9, 0.3, d < 0.8 ? (0.8 - d) / max(wide, 0.01) : 0.0);
      float wipe = age * 2.6 - 1.0;
      a *= smoothstep(wipe - 0.9, wipe, k) * smoothstep(wipe + 0.55, wipe + 0.2, k) * out1;
    } else if (shape == ${Shape.heart}) {
      vec2 q = vec2(abs(at.x), at.y + 0.22) * 1.12;
      float d = q.x + q.y > 1.0 ? length(q - vec2(0.25, 0.75)) - 0.3536 : sqrt(min(dot(q - vec2(0.0, 1.0), q - vec2(0.0, 1.0)), dot(q - 0.5 * max(q.x + q.y, 0.0), q - 0.5 * max(q.x + q.y, 0.0)))) * sign(q.x - q.y);
      a = soft(0.04, 0.06 - d) * out1;
      c *= 0.7 + 0.35 * smoothstep(-0.7, 0.6, at.y) + 0.7 * smoothstep(0.2, 0.08, length(at - vec2(-0.32, 0.36)));
    } else if (shape == ${Shape.wisp}) {
      float bend = sin(at.y * 3.0 + age * 5.0 + seed) * 0.16 * (at.y + 1.0) * 0.5;
      float y = (at.y + 0.9) / 1.8;
      float wide = 0.42 * sqrt(max(0.0, sin(3.1416 * pow(clamp(y, 0.0, 1.0), 0.55)))) * (1.0 - y * 0.55);
      float d = wide - abs(at.x - bend);
      a = smoothstep(-0.02, 0.34, d) * smoothstep(0.0, 0.3, y) * smoothstep(0.0, 0.2, age) * out1 * smoothstep(1.0, 0.4, y);
      c *= 0.7 + 0.6 * smoothstep(0.05, 0.4, d);
    } else if (shape == ${Shape.dial}) {
      // The empty part is dark for the mist and has a thin rim for the night.
      // Its angle is how full the ring still is. With a spin there is a shield in it, otherwise a star.
      float full = step(1.0 - what.y, fract(atan(at.x, at.y) / 6.28319 + 1.0));
      float ring = soft(0.03, 0.15 - abs(r - 0.8));
      // Five points, straight from tip to notch.
      float k = abs(fract(atan(at.x, at.y) / 1.25664 + 0.5) - 0.5) * 1.25664;
      float star = (0.095 / (0.6 * sin(k) + 0.27 * sin(0.62832 - k)) - r) * 0.6;
      vec2 q = at * 1.05;
      float shield = min(0.4 * sqrt(clamp((q.y + 0.5) / 0.6, 0.0, 1.0)) - abs(q.x), min(0.42 + 0.1 * abs(q.x) - q.y, q.y + 0.5));
      float inner = soft(0.03, abs(what.z) > 0.5 ? shield : star);
      a = 0.97 * soft(0.03, 0.97 - r);
      c *= mix(0.012, 1.0, max(max(ring * mix(0.03, 1.0, full), 0.3 * soft(0.02, 0.035 - abs(r - 0.93))), inner));
    } else {
      a = soft(0.04, 0.9 - r) * (1.0 - smoothstep(0.86, 1.0, age));
      float dome = sqrt(max(0.0, 1.0 - r * r));
      c = mix(c * 1.7, c * 0.45, smoothstep(0.2, 0.95, dome)) + vec3(0.9, 0.6, 0.3) * smoothstep(0.24, 0.1, length(at - vec2(-0.3, 0.38)));
    }
    a *= color4.a * veil;
    #ifdef NEAR
      if (a < 0.55) discard;
      gl_FragColor = vec4(0.0);
      return;
    #endif
    if (a < 0.004) discard;
    vec3 hazed = vec3(0.0);
    if (add > 0.5) {
      // Light behind mist only gets weaker. It does not turn blue.
      gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
      #ifdef USE_FOG
      {
        #include <fog_fragment>
        hazed = gl_FragColor.rgb;
      }
      #endif
    }
    gl_FragColor = vec4(c, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    vec3 clear = gl_FragColor.rgb;
    #include <fog_fragment>
    gl_FragColor.rgb = mix(clear + hazed, gl_FragColor.rgb, shine.y);
    #ifdef OVER
      // Only the mist up to here lies over it. The mist was drawn smaller: take it from beside, where the same thing stands behind.
      vec2 wide = vec2(textureSize(deep, 0));
      vec4 all = vec4(0.0);
      float sure = 0.0;
      for (int i = 0; i < 9; i++) {
        vec2 q = clamp(gl_FragCoord.xy + 1.5 * vec2(float(i % 3 - 1), float(i / 3 - 1)), vec2(0.5), wide - 0.5);
        float z = texelFetch(deep, ivec2(q), 0).x;
        float k = 1.0 / (0.02 + abs(reach.x * reach.y / (reach.y - z * (reach.y - reach.x)) - behind) / behind);
        all += texture2D(air, q / wide) * k;
        sure += k;
      }
      all /= sure;
      float left = clamp(all.a, 0.02, 0.999);
      float mine = pow(left, clamp(self.x / behind, 0.0, 1.0));
      c = mine * c + all.rgb * (1.0 - mine) / (1.0 - left);
      // The last steps of post.ts.
      vec2 o = gl_FragCoord.xy / wide - 0.5;
      c *= 1.0 - smoothstep(0.12, 1.0, dot(o, o) * 2.0) * (0.32 + mood.y * 0.42);
      c = grade(c * mood.x);
      c = mix(c * 12.92, 1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
      c = min(mix(c, vec3(dot(c, vec3(0.213, 0.715, 0.072))), 0.65 * mood.z), 1.0);
      gl_FragColor = vec4(c * a, a);
      return;
    #endif
    gl_FragColor = vec4(max(gl_FragColor.rgb - hazed, 0.0) * a, a * (1.0 - add));
  }`;
